import type { Request } from 'express';

export type AuditRole = 'admin' | 'owner' | 'customer';

// Konteks pelaku untuk audit. userId dan role berasal dari hasil autentikasi (JWT),
// ipAddress dan userAgent berasal dari HTTP request. Tidak pernah dari body.
export interface AuditContext {
  userId: number;
  role: AuditRole;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export function getRequestMeta(req: Request): RequestMeta {
  const ip = req.ip ?? req.socket?.remoteAddress ?? null;
  const ua = req.headers['user-agent'];
  return {
    ipAddress: ip ? String(ip).slice(0, 64) : null,
    userAgent: typeof ua === 'string' && ua.length > 0 ? ua.slice(0, 255) : null,
  };
}

// Mengembalikan null jika request belum terautentikasi.
export function getAuditContext(req: Request): AuditContext | null {
  if (!req.authUser) return null;
  return {
    userId: req.authUser.userId,
    role: req.authUser.role,
    ...getRequestMeta(req),
  };
}

// Kunci yang tidak boleh masuk audit log (password, token, cookie, dsb).
const SENSITIVE_KEY = /pass(word)?|token|secret|cookie|authorization|hash/i;

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(k)) continue;
      out[k] = redactSensitive(v);
    }
    return out;
  }
  return value;
}

// Metadata standar: role, ip_address, user_agent, result (+ data tambahan per aksi).
export function buildAuditMetadata(
  ctx: { role: string } & RequestMeta,
  extra: Record<string, unknown> = {},
  result: 'success' | 'failure' = 'success',
): Record<string, unknown> {
  return {
    role: ctx.role,
    ip_address: ctx.ipAddress,
    user_agent: ctx.userAgent,
    result,
    ...(redactSensitive(extra) as Record<string, unknown>),
  };
}

// Teks panjang dipotong agar metadata audit tetap ringkas.
function clip(value: unknown): unknown {
  return typeof value === 'string' && value.length > 200 ? value.slice(0, 200) + '…' : value;
}

// Selisih field sebelum/sesudah, hanya untuk key yang diberikan.
export function diffFields(
  before: Record<string, any>,
  after: Record<string, any>,
  keys: string[],
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of keys) {
    if (before[key] !== after[key]) changes[key] = { from: clip(before[key]), to: clip(after[key]) };
  }
  return changes;
}
