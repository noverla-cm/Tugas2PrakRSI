import { z } from 'zod';

export interface AuditLogResponseDto {
  id: number;
  userId: number;
  userName: string | null;
  userEmail: string | null;
  action: string;
  targetTable: string;
  targetId: number;
  metadata: Record<string, unknown> | null;
  createdAt: Date | null;
}

export interface AuditLogListDto {
  items: AuditLogResponseDto[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

const MAX_INT = 2147483647;
const MAX_PAGE = 1_000_000;

// Bilangan bulat positif dari query string ("1", "25"). Menolak "abc", "1.5", "1e2", "-1", "", array.
function intParam(label: string, min: number, max: number, rangeMessage: string) {
  return z
    .string({ error: `${label} harus berupa bilangan bulat` })
    .regex(/^\d+$/, `${label} harus berupa bilangan bulat positif`)
    .transform(Number)
    .pipe(
      z
        .number()
        .int()
        .min(min, rangeMessage)
        .max(max, rangeMessage),
    );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Tanggal harus benar-benar ada di kalender (mis. 2026-02-30 ditolak).
export function isRealCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return true; // format salah sudah dilaporkan oleh regex
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  if (y < 1) return false;
  const date = new Date(Date.UTC(2000, 0, 1));
  date.setUTCFullYear(y, m - 1, d);
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function dateParam(label: string) {
  return z
    .string({ error: `${label} harus berupa tanggal YYYY-MM-DD` })
    .regex(DATE_RE, `${label} harus berformat YYYY-MM-DD`)
    .refine(isRealCalendarDate, `${label} bukan tanggal yang ada di kalender`);
}

function textParam(label: string) {
  return z
    .string({ error: `${label} harus berupa teks` })
    .min(1, `${label} tidak boleh kosong`)
    .max(50, `${label} maksimal 50 karakter`);
}

// Validasi query GET /audit-logs. Parameter di luar daftar ditolak (400).
export const listAuditLogsQuerySchema = z
  .object({
    page: intParam('page', 1, MAX_PAGE, 'page minimal 1').optional(),
    pageSize: intParam('pageSize', 1, 100, 'pageSize harus antara 1 sampai 100').optional(),
    action: textParam('action').optional(),
    targetTable: textParam('targetTable').optional(),
    targetId: intParam('targetId', 1, MAX_INT, 'targetId harus bilangan bulat positif').optional(),
    userId: intParam('userId', 1, MAX_INT, 'userId harus bilangan bulat positif').optional(),
    from: dateParam('from').optional(),
    to: dateParam('to').optional(),
  })
  .catchall(z.unknown().refine(() => false, { message: 'Parameter tidak dikenal' }))
  .superRefine((q, ctx) => {
    const from = q.from as string | undefined;
    const to = q.to as string | undefined;
    if (from && to && DATE_RE.test(from) && DATE_RE.test(to) && from > to) {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'from tidak boleh lebih besar dari to',
      });
    }
  });

export interface ListAuditLogsQuery {
  page?: number;
  pageSize?: number;
  action?: string;
  targetTable?: string;
  targetId?: number;
  userId?: number;
  from?: string;
  to?: string;
}

// Validasi path parameter /audit-logs/:id.
export const auditLogIdSchema = z.object({
  id: intParam('id', 1, MAX_INT, 'id harus bilangan bulat positif'),
});
