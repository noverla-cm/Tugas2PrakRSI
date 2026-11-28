import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { auditLogs, users } from '../db/schema.ts';
import { redactSensitive } from '../utils/auditContext.ts';

export interface AuditEntry {
  userId: number;
  action: string; // <ACTION>_<ENTITY>, mis. CREATE_MENU; atau LOGIN / LOGOUT
  targetTable: string;
  targetId: number;
  metadata: Record<string, unknown>;
}

export interface AuditFilter {
  action?: string;
  targetTable?: string;
  targetId?: number;
  userId?: number;
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
}

// Satu-satunya pintu penulisan audit. `executor` adalah koneksi db biasa (login/logout, best-effort)
// atau `tx` dari db.transaction (mutasi data), sehingga audit ikut commit/rollback bersama datanya.
// Bertipe any karena tipe transaksi Drizzle bersifat generik dan panjang.
export async function writeAudit(executor: any, entry: AuditEntry): Promise<void> {
  await executor.insert(auditLogs).values({
    userId: entry.userId,
    action: entry.action,
    targetTable: entry.targetTable,
    targetId: entry.targetId,
    metadata: JSON.stringify(redactSensitive(entry.metadata)),
  });
}

const selectFields = {
  id: auditLogs.id,
  userId: auditLogs.userId,
  action: auditLogs.action,
  targetTable: auditLogs.targetTable,
  targetId: auditLogs.targetId,
  metadata: auditLogs.metadata,
  createdAt: auditLogs.createdAt,
  userName: users.name,
  userEmail: users.email,
};

function buildWhere(filter: AuditFilter): SQL | undefined {
  const conditions: SQL[] = [];
  if (filter.action !== undefined) conditions.push(eq(auditLogs.action, filter.action));
  if (filter.targetTable !== undefined) conditions.push(eq(auditLogs.targetTable, filter.targetTable));
  if (filter.targetId !== undefined) conditions.push(eq(auditLogs.targetId, filter.targetId));
  if (filter.userId !== undefined) conditions.push(eq(auditLogs.userId, filter.userId));
  // Batas hari inklusif (hari UTC): dibandingkan sebagai DATE, aman untuk 9999-12-31.
  if (filter.from !== undefined) {
    conditions.push(sql`CAST(${auditLogs.createdAt} AS DATE) >= CAST(${filter.from} AS DATE)`);
  }
  if (filter.to !== undefined) {
    conditions.push(sql`CAST(${auditLogs.createdAt} AS DATE) <= CAST(${filter.to} AS DATE)`);
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

export class AuditLogRepository {
  // Filter, urutan, dan pagination dikerjakan di database (OFFSET ... FETCH NEXT).
  // userName & userEmail diambil dari USERS lewat JOIN saat data dibaca (tidak disimpan di AUDIT_LOGS).
  async findPage(filter: AuditFilter, page: number, pageSize: number) {
    const db = await getDb();
    const where = buildWhere(filter);
    const offset = (page - 1) * pageSize;

    const rows = await db
      .select(selectFields)
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(where)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .offset(offset)
      .fetch(pageSize);

    // Total dihitung dari baris yang lolos filter, bukan seluruh isi tabel.
    const totals = await db.select({ total: count() }).from(auditLogs).where(where);

    return { rows, total: Number(totals[0]?.total ?? 0) };
  }

  async findById(id: number) {
    const db = await getDb();
    const rows = await db
      .select(selectFields)
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(eq(auditLogs.id, id));
    return rows[0];
  }

  // Penulisan audit di luar transaksi data (best-effort), dipakai LOGIN dan LOGOUT.
  async append(entry: AuditEntry): Promise<void> {
    const db = await getDb();
    await writeAudit(db, entry);
  }
}
