// Bộ theo dõi: mỗi phút hỏi sức khỏe hệ thống qua gateway, gửi thư tới ALERT_EMAIL khi sập và khi hồi phục;
// mỗi giờ xem bản sao lưu gần nhất, quá 36 giờ chưa có bản mới thì báo một lần.
// Chạy thành container riêng "watchdog" (docker-compose), dùng chung image với gateway.
// Không thay được theo dõi từ bên ngoài: máy tắt hoặc mất mạng thì chính bộ này cũng tắt (xem BE/docs/deploy.md).
import { readFileSync } from 'node:fs';
import { createMailer, readMailConfig, sendSafely } from '@phucvi/shared-library/mail';
import { backupStale, INITIAL_STATE, step, summarizeHealth, type Alert, type Check } from './watch';

const env = process.env;
const url = env.WATCH_URL ?? 'http://gateway:3000/api/health/services';
const intervalMs = Math.max(10_000, Number(env.WATCH_INTERVAL_MS ?? 60_000));
const threshold = Math.max(1, Number(env.WATCH_FAILURES ?? 3));
const alertTo = (env.ALERT_EMAIL ?? '').trim();
const backupFile = env.WATCH_BACKUP_FILE ?? '/backups/LAST_OK';

const problems: string[] = [];
const mail = readMailConfig(env, problems);
if (problems.length) console.warn(`[watchdog] cấu hình thư có vấn đề, chỉ ghi log: ${problems.join('; ')}`);
const mailer = problems.length ? null : createMailer(mail);

function notify(a: { subject: string; text: string }): void {
  console.log(`[watchdog] ${a.subject}\n${a.text}`);
  if (!alertTo || !mailer) return;
  const html = `<pre style="font:14px/1.5 sans-serif;white-space:pre-wrap">${a.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  void sendSafely(mailer, { to: alertTo, subject: a.subject, text: a.text, html }, (e) => console.error(`[watchdog] không gửi được thư: ${e instanceof Error ? e.message : e}`));
}

async function check(): Promise<Check> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    let body: unknown = null;
    try { body = await res.json(); } catch { /* thân không phải JSON */ }
    return summarizeHealth(res.status, body);
  } catch (e) {
    return summarizeHealth(null, null, e instanceof Error ? e.message : String(e));
  }
}

let state = INITIAL_STATE;
async function tick(): Promise<void> {
  const r = step(state, await check(), Date.now(), threshold);
  state = r.state;
  if (r.alert) notify(r.alert as Alert);
}

let backupAlerted = false;
function checkBackup(): void {
  let last: string | null = null;
  try { last = readFileSync(backupFile, 'utf8'); } catch { /* chưa có bản nào */ }
  const stale = backupStale(last, Date.now());
  if (stale && !backupAlerted) {
    notify({ subject: '[Phúc Vị] Sao lưu database đã quá hạn', text: `Bản sao lưu gần nhất: ${last?.trim() || 'chưa có'}.\nQuá 36 giờ chưa có bản mới. Xem log container backup (pnpm stack:logs) hoặc sao lưu ngay: pnpm stack:backup` });
    backupAlerted = true;
  } else if (!stale) {
    backupAlerted = false;
  }
}

console.log(`[watchdog] theo dõi ${url} mỗi ${intervalMs / 1000} giây, báo sau ${threshold} lần lỗi liên tiếp, gửi thư tới ${alertTo || '(chưa đặt ALERT_EMAIL, chỉ ghi log)'}`);
void tick();
setInterval(() => void tick(), intervalMs);
setTimeout(checkBackup, 5 * 60_000); // chờ container backup kịp chạy bản đầu sau khi khởi động
setInterval(checkBackup, 3_600_000);
