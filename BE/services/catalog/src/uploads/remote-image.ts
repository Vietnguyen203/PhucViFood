import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { LookupFunction } from 'node:net';

/**
 * Tải ảnh từ link ngoài về server (để lưu như ảnh tải lên, tránh link ảnh hết hạn như ảnh Facebook).
 * Chống SSRF: chỉ http(s), cổng mặc định, mọi địa chỉ IP phân giải ra (kể cả sau chuyển hướng) phải là IP công khai;
 * kiểm IP ngay lúc kết nối (lookup riêng) nên không bị đổi DNS giữa chừng.
 */

const PRIVATE = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) PRIVATE.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) PRIVATE.addSubnet(net, prefix, 'ipv6');

/** IP có phải địa chỉ công khai trên Internet không (chặn mạng nội bộ, loopback, link-local, multicast...). */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !PRIVATE.check(ip, 'ipv4');
  if (family !== 6) return false;
  const lower = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped) return isPublicAddress(mapped[1]);
  if (lower.startsWith('::ffff:')) return false; // dạng hex của IPv4 ánh xạ: không cần hỗ trợ
  return !PRIVATE.check(lower, 'ipv6');
}

export class RemoteImageError extends Error {}

/** Kiểm link trước khi tải: http(s), không kèm tài khoản, cổng mặc định, nếu là IP thì phải công khai. Trả URL đã phân tích. */
export function parseRemoteUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new RemoteImageError('Đường dẫn không hợp lệ'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RemoteImageError('Chỉ nhận link http:// hoặc https://');
  if (url.username || url.password) throw new RemoteImageError('Link không được kèm tên đăng nhập');
  if (url.port && !['80', '443'].includes(url.port)) throw new RemoteImageError('Link phải dùng cổng mặc định');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) throw new RemoteImageError('Không tải ảnh từ địa chỉ nội bộ');
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new RemoteImageError('Không tải ảnh từ địa chỉ nội bộ');
  return url;
}

/** Phân giải tên miền rồi chặn nếu có bất kỳ IP nào không công khai. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses: LookupAddress[]) => {
    if (err) return callback(err, '', 0);
    const list = addresses ?? [];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new Error('Không tải ảnh từ địa chỉ nội bộ'), { code: 'EBLOCKED' }), '', 0);
    }
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export interface FetchedImage { body: Buffer; contentType: string }

export interface FetchOptions { maxBytes: number; timeoutMs?: number; maxRedirects?: number }

/** Một lượt GET (không tự theo chuyển hướng). */
function getOnce(url: URL, maxBytes: number, signal: AbortSignal): Promise<{ status: number; location?: string; body?: Buffer; contentType: string }> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.get(url, {
      lookup: safeLookup,
      signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; PhucViImageImport/1.0)', accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' },
    }, (res) => {
      const status = res.statusCode ?? 0;
      const contentType = String(res.headers['content-type'] ?? '');
      if (status >= 300 && status < 400) {
        res.resume();
        return resolve({ status, location: res.headers.location, contentType });
      }
      if (status !== 200) { res.resume(); return resolve({ status, contentType }); }
      const declared = Number(res.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) { res.destroy(); return reject(tooBig(maxBytes)); }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > maxBytes) { res.destroy(); reject(tooBig(maxBytes)); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve({ status, body: Buffer.concat(chunks), contentType }));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

const tooBig = (max: number) => new RemoteImageError(`Ảnh lớn hơn ${Math.floor(max / 1024)} KB: hãy tải ảnh về máy rồi bấm "Thêm ảnh từ máy" (hệ thống tự nén)`);

/** Tải ảnh từ link (theo tối đa 3 lần chuyển hướng, mỗi lần đều kiểm lại link). Lỗi trả RemoteImageError với câu dễ hiểu. */
export async function fetchRemoteImage(raw: string, { maxBytes, timeoutMs = 15_000, maxRedirects = 3 }: FetchOptions): Promise<FetchedImage> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = parseRemoteUrl(raw);
  for (let hop = 0; ; hop++) {
    let r;
    try {
      r = await getOnce(url, maxBytes, signal);
    } catch (e) {
      if (e instanceof RemoteImageError) throw e;
      const code = (e as { code?: string; name?: string }).code ?? (e as { name?: string }).name;
      if (code === 'EBLOCKED') throw new RemoteImageError('Không tải ảnh từ địa chỉ nội bộ');
      if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') throw new RemoteImageError('Không tìm thấy trang chứa ảnh (sai tên miền?)');
      if (code === 'AbortError' || code === 'TimeoutError' || code === 'ABORT_ERR') throw new RemoteImageError('Tải ảnh quá lâu, hãy thử lại hoặc tải ảnh về máy');
      throw new RemoteImageError('Không kết nối được tới nơi chứa ảnh');
    }
    if (r.location !== undefined) {
      if (hop >= maxRedirects) throw new RemoteImageError('Link chuyển hướng quá nhiều lần');
      url = parseRemoteUrl(new URL(r.location, url).toString());
      continue;
    }
    if (r.status === 403 || r.status === 410) throw new RemoteImageError('Nơi chứa ảnh không cho tải (link có thể đã hết hạn)');
    if (r.status === 404) throw new RemoteImageError('Không còn ảnh ở link này (404)');
    if (r.status !== 200 || !r.body) throw new RemoteImageError(`Nơi chứa ảnh trả lỗi ${r.status}`);
    return { body: r.body, contentType: r.contentType };
  }
}
