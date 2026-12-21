#!/usr/bin/env node
// Chép dữ liệu 6 database từ PostgreSQL (bản khôi phục trong Docker ở máy) sang MariaDB rồi đối chiếu từng bảng.
//
//   node BE/tools/pg-to-mariadb/pg-to-mariadb.mjs copy   [--pg-container phucvi-postgres] [--report <tệp.md>]
//   node BE/tools/pg-to-mariadb/pg-to-mariadb.mjs verify [--pg-container phucvi-postgres] [--report <tệp.md>]
//
// Đích: MariaDB ở máy, đọc từ biến môi trường <SERVICE>_DATABASE_URL (mặc định mysql://root:mariadb@127.0.0.1:3307/<x>_db).
// Database đích phải đã chạy `prisma migrate deploy` (đủ bảng). `copy` xóa dữ liệu cũ trong các bảng đích trước khi chép
// (kể cả 5 ngưỡng mặc định do migration customer chèn), nên chỉ chạy được với MariaDB ở máy (localhost), trừ khi thêm --allow-remote.
// Nguồn: đọc bằng psql trong container Postgres (không cần cài thư viện Postgres), chỉ đọc.
//
// Đối chiếu (`verify`, cũng chạy ngay sau `copy`): mỗi bảng so số dòng, tổng các cột BIGINT (tiền), số dòng theo `status`
// (nếu có) và mã băm từng dòng (mọi cột, đã chuẩn hóa kiểu). Giờ so tới mili giây vì MariaDB lưu DATETIME(3)
// (Postgres lưu tới micro giây; phần dưới mili giây bị cắt khi chép).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const servicesDir = path.resolve(here, '../../services');
const require = createRequire(import.meta.url);

/** Mỗi service: database, các schema Postgres và tên bảng khác nhau giữa hai bên (affiliate gộp 2 schema vào một database). */
const SERVICES = [
  { svc: 'user', schemas: ['user'] },
  { svc: 'catalog', schemas: ['catalog'] },
  { svc: 'ordering', schemas: ['ordering'] },
  { svc: 'customer', schemas: ['customer'] },
  { svc: 'affiliate', schemas: ['affiliate', 'commission'], rename: { 'commission.outbox_events': 'commission_outbox_events' } },
  { svc: 'tracking', schemas: ['tracking'] },
];
const BATCH = 200;

// ───────────────────────── Tham số dòng lệnh ─────────────────────────
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const flag = (name) => args.includes(`--${name}`);
const PG_CONTAINER = opt('pg-container', 'phucvi-postgres');
const REPORT = opt('report');
if (!['copy', 'verify'].includes(cmd)) {
  console.error('Dùng: pg-to-mariadb.mjs copy|verify [--pg-container <tên>] [--report <tệp.md>] [--allow-remote]');
  process.exit(2);
}

// ───────────────────────── Postgres (qua psql trong container) ─────────────────────────
function psql(db, sql) {
  return new Promise((resolve, reject) => {
    const p = spawn('docker', ['exec', '-i', PG_CONTAINER, 'sh', '-c', `psql -U "$POSTGRES_USER" -d ${db} -At -v ON_ERROR_STOP=1`], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = []; const err = [];
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out).toString('utf8')) : reject(new Error(`psql ${db}: ${Buffer.concat(err).toString('utf8').trim()}`))));
    p.stdin.end(`SET TIME ZONE 'UTC';\n${sql}\n`);
  });
}
const lines = (text) => text.split('\n').filter((l) => l !== '' && l !== 'SET');

/** Bảng và cột (theo thứ tự) của các schema; bỏ bảng lịch sử migration của Prisma. */
async function pgTables(db, schemas) {
  const list = schemas.map((s) => `'${s}'`).join(', ');
  const rows = lines(await psql(db, `SELECT table_schema || '|' || table_name || '|' || column_name || '|' || data_type || '|' || udt_name
    FROM information_schema.columns WHERE table_schema IN (${list}) AND table_name <> '_prisma_migrations'
    ORDER BY table_schema, table_name, ordinal_position;`));
  const tables = new Map();
  for (const r of rows) {
    const [schema, table, column, dataType, udt] = r.split('|');
    const key = `${schema}.${table}`;
    if (!tables.has(key)) tables.set(key, { schema, table, columns: [] });
    tables.get(key).columns.push({ name: column, kind: kindOf(dataType, udt) });
  }
  return [...tables.values()];
}

function kindOf(dataType, udt) {
  if (dataType === 'ARRAY' || udt === 'jsonb' || udt === 'json') return 'json';
  if (udt === 'timestamptz' || udt === 'timestamp') return 'datetime';
  if (udt === 'date') return 'date';
  if (udt === 'int8') return 'bigint';
  if (udt === 'int2' || udt === 'int4') return 'int';
  if (udt === 'bool') return 'bool';
  if (udt === 'uuid' || udt === 'text' || udt === 'varchar' || udt === 'bpchar') return 'text';
  if (dataType === 'USER-DEFINED') return 'text'; // enum Postgres cũ (nếu còn)
  throw new Error(`Chưa hỗ trợ kiểu cột ${dataType}/${udt}`);
}

async function pgRows(db, t) {
  const text = await psql(db, `SELECT row_to_json(x)::text FROM "${t.schema}"."${t.table}" x;`);
  return lines(text).map((l) => JSON.parse(l));
}

// ───────────────────────── MariaDB (qua Prisma client của service) ─────────────────────────
function mariaUrl(svc) {
  return process.env[`${svc.toUpperCase()}_DATABASE_URL`] ?? `mysql://root:mariadb@127.0.0.1:3307/${svc}_db`;
}
function mariaClient(svc) {
  const url = mariaUrl(svc);
  if (!url.startsWith('mysql://')) throw new Error(`${svc}: địa chỉ đích không phải mysql://`);
  const host = new URL(url).hostname;
  if (cmd === 'copy' && !['127.0.0.1', 'localhost', '::1'].includes(host) && !flag('allow-remote')) {
    throw new Error(`${svc}: đích ${host} không phải máy này; copy xóa dữ liệu đích nên chỉ chạy với MariaDB ở máy (thêm --allow-remote nếu chắc chắn)`);
  }
  const { PrismaClient } = require(path.join(servicesDir, svc, 'generated', 'client'));
  return new PrismaClient({ datasources: { db: { url } } });
}
const mariaTable = (svcDef, t) => svcDef.rename?.[`${t.schema}.${t.table}`] ?? t.table;
const q = (name) => `\`${name}\``;

// ───────────────────────── Chuẩn hóa giá trị (cho cả ghi lẫn so sánh) ─────────────────────────
const pad = (n, w = 2) => String(n).padStart(w, '0');
/** Giờ UTC dạng 'YYYY-MM-DD HH:MM:SS.mmm' (cắt phần dưới mili giây). */
function sqlDateTime(v) {
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error(`Giờ không hợp lệ: ${v}`);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`;
}
function sqlDate(v) {
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  return String(v).slice(0, 10);
}
/** JSON với khóa sắp xếp, để so sánh không phụ thuộc thứ tự khóa (jsonb của Postgres tự sắp xếp khóa). */
function canonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** Giá trị ghi vào MariaDB từ một dòng Postgres (row_to_json). */
function toMaria(kind, v) {
  if (v === null || v === undefined) return null;
  switch (kind) {
    case 'json': return JSON.stringify(v);
    case 'datetime': return sqlDateTime(v);
    case 'date': return sqlDate(v);
    case 'bigint': if (!Number.isSafeInteger(v)) throw new Error(`Số BIGINT vượt giới hạn an toàn: ${v}`); return String(v);
    case 'bool': return v ? 1 : 0;
    default: return v;
  }
}

/**
 * Dạng chuẩn để so sánh (chuỗi), cùng cách cho hai bên. JSON: Postgres (row_to_json) đã giải mã sẵn;
 * MariaDB đọc dạng văn bản (CAST) nên phải parse.
 */
function norm(kind, v, side = 'pg') {
  if (v === null || v === undefined) return null;
  switch (kind) {
    case 'json': return canonicalJson(side === 'maria' ? JSON.parse(v) : v);
    case 'datetime': return sqlDateTime(v);
    case 'date': return sqlDate(v);
    case 'bigint': case 'int': return String(typeof v === 'object' ? v.toString() : v);
    case 'bool': return v === true || v === 1 || v === 1n || v === '1' ? '1' : '0';
    default: return String(v);
  }
}

// ───────────────────────── Chép ─────────────────────────
async function copyService(svcDef) {
  const db = `${svcDef.svc}_db`;
  const tables = await pgTables(db, svcDef.schemas);
  const prisma = mariaClient(svcDef.svc);
  try {
    const data = [];
    for (const t of tables) data.push({ t, rows: await pgRows(db, t) });
    // Một transaction cho cả database: tắt kiểm tra khóa ngoại để không phải xếp thứ tự bảng; lỗi thì không chép gì.
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      for (const { t } of data) await tx.$executeRawUnsafe(`DELETE FROM ${q(mariaTable(svcDef, t))}`);
      for (const { t, rows } of data) {
        const cols = t.columns.map((c) => q(c.name)).join(', ');
        for (let i = 0; i < rows.length; i += BATCH) {
          const chunk = rows.slice(i, i + BATCH);
          const placeholders = chunk.map(() => `(${t.columns.map(() => '?').join(', ')})`).join(', ');
          const values = chunk.flatMap((r) => t.columns.map((c) => toMaria(c.kind, r[c.name])));
          await tx.$executeRawUnsafe(`INSERT INTO ${q(mariaTable(svcDef, t))} (${cols}) VALUES ${placeholders}`, ...values);
        }
        console.log(`  ${db}.${mariaTable(svcDef, t)}: ${rows.length} dòng`);
      }
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    }, { timeout: 600_000, maxWait: 30_000 });
  } finally {
    await prisma.$disconnect();
  }
}

// ───────────────────────── Đối chiếu ─────────────────────────
function summarize(t, rows, side) {
  const byId = new Map();
  const sums = {};
  const statuses = {};
  const bigCols = t.columns.filter((c) => c.kind === 'bigint').map((c) => c.name);
  const hasStatus = t.columns.some((c) => c.name === 'status');
  const keyCol = t.columns.some((c) => c.name === 'id') ? 'id' : t.columns[0].name;
  for (const r of rows) {
    const values = t.columns.map((c) => norm(c.kind, r[c.name], side));
    const hash = createHash('sha256').update(JSON.stringify(values)).digest('hex');
    byId.set(String(r[keyCol]), { hash, values });
    for (const c of bigCols) if (r[c] !== null && r[c] !== undefined) sums[c] = (sums[c] ?? 0n) + BigInt(norm('bigint', r[c]));
    if (hasStatus) { const s = norm('int', r.status); statuses[s] = (statuses[s] ?? 0) + 1; }
  }
  const all = createHash('sha256').update([...byId.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, v]) => v.hash).join('')).digest('hex');
  return { side, count: rows.length, byId, sums, statuses, all };
}

async function verifyService(svcDef) {
  const db = `${svcDef.svc}_db`;
  const tables = await pgTables(db, svcDef.schemas);
  const prisma = mariaClient(svcDef.svc);
  const results = [];
  try {
    for (const t of tables) {
      const name = mariaTable(svcDef, t);
      const pg = summarize(t, await pgRows(db, t), 'pg');
      // Cột JSON đọc dạng văn bản gốc (CAST): Prisma tự giải mã JSON nên chuỗi JSON như "Vietcombank" sẽ không phân biệt được với văn bản.
      const cols = t.columns.map((c) => (c.kind === 'json' ? `CAST(${q(c.name)} AS CHAR) AS ${q(c.name)}` : q(c.name))).join(', ');
      const maria = summarize(t, await prisma.$queryRawUnsafe(`SELECT ${cols} FROM ${q(name)}`), 'maria');
      const problems = [];
      if (pg.count !== maria.count) problems.push(`số dòng ${pg.count} ≠ ${maria.count}`);
      for (const c of Object.keys({ ...pg.sums, ...maria.sums })) if ((pg.sums[c] ?? 0n) !== (maria.sums[c] ?? 0n)) problems.push(`tổng ${c} ${pg.sums[c] ?? 0n} ≠ ${maria.sums[c] ?? 0n}`);
      if (canonicalJson(pg.statuses) !== canonicalJson(maria.statuses)) problems.push(`đếm theo status ${canonicalJson(pg.statuses)} ≠ ${canonicalJson(maria.statuses)}`);
      if (pg.all !== maria.all) {
        let shown = 0;
        for (const [id, v] of pg.byId) {
          const m = maria.byId.get(id);
          if (!m) { problems.push(`thiếu dòng ${id}`); } else if (m.hash !== v.hash) {
            const cols2 = t.columns.filter((c, i) => v.values[i] !== m.values[i]).map((c) => c.name);
            problems.push(`dòng ${id} lệch ở cột ${cols2.join(', ')}`);
          } else continue;
          if (++shown >= 5) { problems.push('…'); break; }
        }
        for (const id of maria.byId.keys()) if (!pg.byId.has(id)) { problems.push(`thừa dòng ${id}`); break; }
      }
      results.push({ db, table: name, count: pg.count, sums: pg.sums, ok: problems.length === 0, problems });
    }
  } finally {
    await prisma.$disconnect();
  }
  return results;
}

function report(results) {
  const ok = results.filter((r) => r.ok).length;
  const out = [`# Đối chiếu PostgreSQL → MariaDB (${new Date().toISOString()})`, '', `Khớp ${ok}/${results.length} bảng.`, '',
    '| Database | Bảng | Số dòng | Tổng cột tiền | Kết quả |', '|---|---|---:|---|---|'];
  for (const r of results) {
    const sums = Object.entries(r.sums).map(([c, v]) => `${c}=${v}`).join(', ') || '-';
    out.push(`| ${r.db} | ${r.table} | ${r.count} | ${sums} | ${r.ok ? 'Khớp' : `LỆCH: ${r.problems.join('; ')}`} |`);
  }
  return { text: out.join('\n'), allOk: ok === results.length };
}

// ───────────────────────── Chạy ─────────────────────────
try {
  if (cmd === 'copy') {
    for (const s of SERVICES) { console.log(`Chép ${s.svc}_db`); await copyService(s); }
  }
  const results = [];
  for (const s of SERVICES) results.push(...(await verifyService(s)));
  const { text, allOk } = report(results);
  console.log(`\n${text}`);
  if (REPORT) writeFileSync(REPORT, `${text}\n`);
  process.exit(allOk ? 0 : 1);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(2);
}
