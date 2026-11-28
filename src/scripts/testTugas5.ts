// Pengujian otomatis Tugas 5 (Audit Log). Jalankan SETELAH backend hidup dan db/06-audit-tugas5.sql dijalankan:
//   npm run test:tugas5
// Skrip memanggil API sungguhan lalu MEMBACA LANGSUNG tabel AUDIT_LOGS di SQL Server,
// sehingga membuktikan catatan audit benar-benar tersimpan di database (bukan hanya tampil di API/frontend).
// Catatan: audit bersifat append-only, jadi baris uji TIDAK bisa dihapus setelah pengujian.
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import mssql from 'mssql';

const BASE = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123';
const UA = 'Tugas5-Test-Agent/1.0';

async function main() {
const pool = await mssql.connect({
  server: process.env.DB_SERVER ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 1433),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === 'true',
  },
});

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 400) : '');
  }
}
function section(title: string) {
  console.log(`\n== ${title}`);
}

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': UA,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* bukan JSON */
  }
  return { status: res.status, json };
}

async function login(email: string) {
  const r = await call('POST', '/api/auth/login', undefined, { email, password: PASSWORD });
  return { token: r.json?.data?.token as string | undefined, user: r.json?.data?.user, status: r.status };
}

async function dbRows(query: string, params: Record<string, unknown> = {}) {
  const req = pool.request();
  for (const [k, v] of Object.entries(params)) req.input(k, v as any);
  return (await req.query(query)).recordset as any[];
}
const maxId = async () => (await dbRows('SELECT ISNULL(MAX(id),0) AS m FROM dbo.AUDIT_LOGS'))[0].m as number;
const meta = (row: any) => JSON.parse(row.metadata);

// ------------------------------------------------------------------ persiapan
const admin = await login('admin@kantin.test');
const owner = await login('tini@kantin.test');
const customer = await login('bagas@student.test');
if (!admin.token || !owner.token || !customer.token) {
  console.error('Login akun uji gagal. Jalankan "npm run seed:passwords" dan pastikan backend hidup.');
  process.exit(1);
}

section('1. LOGIN tercatat di database (role, ip_address, user_agent, result)');
{
  const rows = await dbRows(
    `SELECT TOP 1 * FROM dbo.AUDIT_LOGS WHERE user_id=@u AND action=N'LOGIN' ORDER BY id DESC`,
    { u: admin.user.id },
  );
  const row = rows[0];
  const m = row ? meta(row) : {};
  check('baris LOGIN ada di AUDIT_LOGS', !!row);
  check('target_table=USERS dan target_id=id user', row?.target_table === 'USERS' && row?.target_id === admin.user.id, row);
  check('metadata.role = admin', m.role === 'admin', m);
  check('metadata.ip_address terisi', typeof m.ip_address === 'string' && m.ip_address.length > 0, m);
  check('metadata.user_agent sesuai header request', m.user_agent === UA, m);
  check('metadata.result = success', m.result === 'success', m);
  check('tidak ada password/token di metadata', !/password|token|bearer/i.test(row?.metadata ?? ''), row?.metadata);
}

section('2. LOGIN gagal (password salah) tetap diaudit dengan result=failure');
{
  const before = await maxId();
  const r = await call('POST', '/api/auth/login', undefined, { email: 'admin@kantin.test', password: 'SalahTotal123' });
  check('respons 401', r.status === 401, r);
  const rows = await dbRows(`SELECT * FROM dbo.AUDIT_LOGS WHERE id > @b AND action=N'LOGIN'`, { b: before });
  check('1 baris LOGIN baru dengan result=failure', rows.length === 1 && meta(rows[0]).result === 'failure', rows);
}

section('3. LOGOUT tercatat di database');
{
  const before = await maxId();
  const r = await call('POST', '/api/auth/logout', admin.token);
  check('POST /auth/logout 200', r.status === 200, r);
  const rows = await dbRows(`SELECT * FROM dbo.AUDIT_LOGS WHERE id > @b AND action=N'LOGOUT'`, { b: before });
  const m = rows[0] ? meta(rows[0]) : {};
  check('1 baris LOGOUT baru', rows.length === 1, rows);
  check('user_id=target_id=id admin, target_table=USERS', rows[0]?.user_id === admin.user.id && rows[0]?.target_id === admin.user.id && rows[0]?.target_table === 'USERS', rows[0]);
  check('metadata berisi role, ip_address, user_agent, result', m.role === 'admin' && !!m.ip_address && m.user_agent === UA && m.result === 'success', m);

  const noToken = await call('POST', '/api/auth/logout');
  check('logout tanpa token -> 401', noToken.status === 401, noToken);
}

section('4. Audit LOGOUT gagal -> logout tetap berhasil (best-effort)');
{
  // Token sah secara tanda tangan, tetapi user 999999 tidak ada -> INSERT audit melanggar FK dan gagal.
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    check('JWT_SECRET tersedia di .env', false);
  } else {
    const ghost = jwt.sign({ userId: 999999, role: 'customer' }, secret, { expiresIn: '5m' });
    const before = await maxId();
    const r = await call('POST', '/api/auth/logout', ghost);
    check('logout tetap 200 walau audit gagal', r.status === 200, r);
    check('tidak ada baris audit baru', (await maxId()) === before);
  }
}

section('5. Akses endpoint audit: 401 / 403');
for (const [label, path] of [['list', '/api/audit-logs'], ['detail', '/api/audit-logs/1']] as const) {
  check(`${label}: tanpa token -> 401`, (await call('GET', path)).status === 401);
  check(`${label}: owner -> 403`, (await call('GET', path, owner.token)).status === 403);
  check(`${label}: customer -> 403`, (await call('GET', path, customer.token)).status === 403);
}
check('POST /audit-logs tidak tersedia (audit hanya ditulis backend)', [404, 405].includes((await call('POST', '/api/audit-logs', admin.token, { action: 'X' })).status));

section('6. GET /api/audit-logs: bentuk respons, urutan, pagination');
{
  const r = await call('GET', '/api/audit-logs?pageSize=5', admin.token);
  const d = r.json?.data;
  check('200 dan bentuk { status, data: { items, pagination } }', r.status === 200 && r.json?.status === 'success' && Array.isArray(d?.items) && !!d?.pagination, r);
  const it = d?.items?.[0];
  check('item memuat userName & userEmail (join USERS)', !!it?.userName && !!it?.userEmail, it);
  check('metadata berupa objek', typeof it?.metadata === 'object', it);
  const sorted = (d?.items ?? []).every((x: any, i: number, a: any[]) => {
    if (i === 0) return true;
    const prev = new Date(a[i - 1].createdAt).getTime();
    const cur = new Date(x.createdAt).getTime();
    return prev > cur || (prev === cur && a[i - 1].id > x.id);
  });
  check('urut created_at DESC lalu id DESC', sorted, d?.items);
  const total = (await dbRows('SELECT COUNT(*) AS c FROM dbo.AUDIT_LOGS'))[0].c as number;
  check('pagination.total = jumlah baris di database', d?.pagination?.total === total, d?.pagination);
  check('totalPages = ceil(total/pageSize)', d?.pagination?.totalPages === Math.ceil(total / 5), d?.pagination);
  const p2 = await call('GET', '/api/audit-logs?pageSize=5&page=2', admin.token);
  const ids1 = new Set((d?.items ?? []).map((x: any) => x.id));
  check('halaman 2 berisi data berbeda dari halaman 1', (p2.json?.data?.items ?? []).every((x: any) => !ids1.has(x.id)));
  const def = await call('GET', '/api/audit-logs', admin.token);
  check('default page=1 pageSize=20', def.json?.data?.pagination?.page === 1 && def.json?.data?.pagination?.pageSize === 20, def.json?.data?.pagination);
}

section('7. GET /api/audit-logs/:id');
{
  const list = await call('GET', '/api/audit-logs?pageSize=1', admin.token);
  const first = list.json?.data?.items?.[0];
  const r = await call('GET', `/api/audit-logs/${first.id}`, admin.token);
  check('200 dan satu objek', r.status === 200 && r.json?.data?.id === first.id, r);
  check('bentuk sama dengan item daftar (termasuk userName/userEmail)', JSON.stringify(r.json?.data) === JSON.stringify(first), { detail: r.json?.data, first });
  check('ID tidak ada -> 404', (await call('GET', '/api/audit-logs/2147483647', admin.token)).status === 404);
  check('ID bukan angka -> 400', (await call('GET', '/api/audit-logs/abc', admin.token)).status === 400);
  check('ID 0 -> 400', (await call('GET', '/api/audit-logs/0', admin.token)).status === 400);
}

section('8. Filter targetId, userId, action, targetTable, from/to');
{
  const uid = admin.user.id;
  const r1 = await call('GET', `/api/audit-logs?userId=${uid}&pageSize=100`, admin.token);
  const dbCount1 = (await dbRows('SELECT COUNT(*) AS c FROM dbo.AUDIT_LOGS WHERE user_id=@u', { u: uid }))[0].c;
  check('userId: semua item milik user tsb', (r1.json?.data?.items ?? []).every((x: any) => x.userId === uid) && r1.json?.data?.pagination?.total === dbCount1, r1.json?.data?.pagination);

  const r2 = await call('GET', `/api/audit-logs?targetTable=USERS&targetId=${uid}&pageSize=100`, admin.token);
  const dbCount2 = (await dbRows("SELECT COUNT(*) AS c FROM dbo.AUDIT_LOGS WHERE target_table=N'USERS' AND target_id=@t", { t: uid }))[0].c;
  check('targetTable+targetId: sesuai database', (r2.json?.data?.items ?? []).every((x: any) => x.targetId === uid && x.targetTable === 'USERS') && r2.json?.data?.pagination?.total === dbCount2, r2.json?.data?.pagination);

  const r3 = await call('GET', `/api/audit-logs?targetId=${uid}&userId=${uid}&action=LOGOUT&pageSize=100`, admin.token);
  check('gabungan filter (AND)', (r3.json?.data?.items ?? []).every((x: any) => x.action === 'LOGOUT' && x.userId === uid && x.targetId === uid), r3.json?.data?.items);

  const r4 = await call('GET', '/api/audit-logs?userId=999999', admin.token);
  check('filter tanpa hasil -> items kosong, total 0, totalPages 0', r4.status === 200 && r4.json?.data?.items?.length === 0 && r4.json?.data?.pagination?.total === 0 && r4.json?.data?.pagination?.totalPages === 0, r4.json);

  const today = new Date().toISOString().slice(0, 10);
  const r5 = await call('GET', `/api/audit-logs?from=${today}&to=${today}&pageSize=100`, admin.token);
  const dbCount5 = (await dbRows('SELECT COUNT(*) AS c FROM dbo.AUDIT_LOGS WHERE CAST(created_at AS DATE) = CAST(SYSUTCDATETIME() AS DATE)'))[0].c;
  check('from=to=hari ini (UTC, inklusif)', r5.status === 200 && r5.json?.data?.pagination?.total === dbCount5, r5.json?.data?.pagination);
}

section('9. Validasi query -> 400 dengan format { status, message, errors:[{field,message}] }');
{
  const bad = [
    'page=0', 'page=-1', 'page=abc', 'pageSize=0', 'pageSize=101', 'pageSize=-5',
    'targetId=0', 'targetId=-1', 'targetId=1.5', 'targetId=abc', 'userId=0', 'userId=x',
    'from=2026-02-30', 'to=2026-13-01', 'from=2026-1-1', 'from=bukan-tanggal',
    'from=2026-03-02&to=2026-03-01', 'foo=bar', `action=${'A'.repeat(51)}`, `targetTable=${'T'.repeat(51)}`,
  ];
  for (const q of bad) {
    const r = await call('GET', `/api/audit-logs?${q}`, admin.token);
    const shape = r.json?.status === 'error' && typeof r.json?.message === 'string' && Array.isArray(r.json?.errors) && r.json.errors.every((e: any) => 'field' in e && 'message' in e);
    check(`?${q.length > 40 ? q.slice(0, 40) + '…' : q} -> 400`, r.status === 400 && shape, r);
  }
  check('?pageSize=100 -> 200', (await call('GET', '/api/audit-logs?pageSize=100', admin.token)).status === 200);
  check('?from=2024-02-29 (kabisat) -> 200', (await call('GET', '/api/audit-logs?from=2024-02-29', admin.token)).status === 200);
}

section('10. Database menolak UPDATE dan DELETE langsung (append-only)');
{
  const anyId = (await dbRows('SELECT TOP 1 id FROM dbo.AUDIT_LOGS ORDER BY id'))[0].id as number;
  const countBefore = (await dbRows('SELECT COUNT(*) AS c FROM dbo.AUDIT_LOGS'))[0].c;
  let upd = '';
  let del = '';
  try { await dbRows("UPDATE dbo.AUDIT_LOGS SET action=N'DIUBAH' WHERE id=@i", { i: anyId }); } catch (e: any) { upd = e.message; }
  try { await dbRows('DELETE FROM dbo.AUDIT_LOGS WHERE id=@i', { i: anyId }); } catch (e: any) { del = e.message; }
  console.log(`        UPDATE ditolak: ${upd}`);
  console.log(`        DELETE ditolak: ${del}`);
  check('UPDATE ditolak (trigger / permission)', upd !== '');
  check('DELETE ditolak (trigger / permission)', del !== '');
  check('data tidak berubah', (await dbRows('SELECT COUNT(*) AS c FROM dbo.AUDIT_LOGS'))[0].c === countBefore && (await dbRows('SELECT action FROM dbo.AUDIT_LOGS WHERE id=@i', { i: anyId }))[0].action !== 'DIUBAH');
}

section('11. Baseline audit MENU masih berjalan (transaksi yang sama)');
{
  const before = await maxId();
  const c = await call('POST', '/api/menu-items', admin.token, { stallId: 1, name: 'Menu Uji Audit T5', price: 12345 });
  check('POST /menu-items 201', c.status === 201, c);
  const mid = c.json?.data?.id as number;
  const u = await call('PUT', `/api/menu-items/${mid}`, admin.token, { price: 15000 });
  check('PUT /menu-items/:id 200', u.status === 200, u);
  const d = await call('DELETE', `/api/menu-items/${mid}`, admin.token);
  check('DELETE /menu-items/:id 200', d.status === 200, d);
  const rows = await dbRows("SELECT * FROM dbo.AUDIT_LOGS WHERE id > @b AND target_table=N'MENU_ITEMS' AND target_id=@t ORDER BY id", { t: mid, b: before });
  check('CREATE_MENU, UPDATE_MENU, DELETE_MENU tersimpan berurutan', rows.map((x) => x.action).join(',') === 'CREATE_MENU,UPDATE_MENU,DELETE_MENU', rows.map((x) => x.action));
  check('pelaku = admin dan metadata memuat ip_address/user_agent', rows.length === 3 && rows.every((x) => x.user_id === admin.user.id && meta(x).user_agent === UA && !!meta(x).ip_address));
  check('UPDATE_MENU mencatat perubahan harga', meta(rows[1] ?? { metadata: '{}' }).changes?.price?.to === 15000, rows[1]?.metadata);

  const b2 = await maxId();
  const fail = await call('POST', '/api/menu-items', admin.token, { stallId: 999999, name: 'Tidak Ada', price: 1 });
  check('mutasi gagal (warung tidak ada) -> 404 dan TIDAK ada audit', fail.status === 404 && (await maxId()) === b2, fail);
  const forbidden = await call('POST', '/api/menu-items', customer.token, { stallId: 1, name: 'X', price: 1 });
  check('customer -> 403 dan tidak ada audit', forbidden.status === 403 && (await maxId()) === b2);
}

section('12. BONUS: audit STALLS dan REVIEWS');
{
  const before = await maxId();
  const cs = await call('POST', '/api/stalls', admin.token, { name: 'Warung Uji Audit T5', category: 'Uji' });
  check('POST /stalls 201', cs.status === 201, cs);
  const sid = cs.json?.data?.id as number;
  const us = await call('PUT', `/api/stalls/${sid}`, admin.token, { location: 'Kantin Uji' });
  check('PUT /stalls/:id 200', us.status === 200, us);
  const cr = await call('POST', '/api/reviews', customer.token, { stallId: sid, rating: 4, comment: 'uji audit' });
  check('POST /reviews 201', cr.status === 201, cr);
  const rid = cr.json?.data?.id as number;
  const dr = await call('DELETE', `/api/reviews/${rid}`, admin.token);
  check('DELETE /reviews/:id 200', dr.status === 200, dr);
  const ds = await call('DELETE', `/api/stalls/${sid}`, admin.token);
  check('DELETE /stalls/:id 200', ds.status === 200, ds);
  const rows = await dbRows("SELECT action, target_table, target_id, user_id FROM dbo.AUDIT_LOGS WHERE id > @b AND action IN (N'CREATE_STALL',N'UPDATE_STALL',N'CREATE_REVIEW',N'DELETE_REVIEW',N'DELETE_STALL') ORDER BY id", { b: before });
  check('urutan audit: CREATE_STALL, UPDATE_STALL, CREATE_REVIEW, DELETE_REVIEW, DELETE_STALL', rows.map((x) => x.action).join(',') === 'CREATE_STALL,UPDATE_STALL,CREATE_REVIEW,DELETE_REVIEW,DELETE_STALL', rows);
  check('target_id sesuai (stall / review)', rows[0]?.target_id === sid && rows[2]?.target_id === rid, rows);
  check('pelaku CREATE_REVIEW = customer', rows[2]?.user_id === customer.user.id, rows[2]);
}

section('13. Tidak ada rahasia di audit log');
{
  const bad = await dbRows("SELECT id FROM dbo.AUDIT_LOGS WHERE metadata LIKE '%password%' OR metadata LIKE '%token%' OR metadata LIKE '%cookie%' OR metadata LIKE '%Bearer %'");
  check('tidak ada baris yang memuat password/token/cookie', bad.length === 0, bad);
}

console.log(`\nHasil: ${passed} lulus, ${failed} gagal.`);
await pool.close();
process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Pengujian berhenti karena error:', error);
  process.exit(1);
});
