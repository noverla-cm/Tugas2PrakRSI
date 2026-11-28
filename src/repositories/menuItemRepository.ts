import { eq } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { menuItems, stalls } from '../db/schema.ts';
import { writeAudit } from './auditLogRepository.ts';
import { buildAuditMetadata, diffFields, type AuditContext } from '../utils/auditContext.ts';

export interface CreateMenuItemInput {
  stallId: number;
  name: string;
  price: number;
  isAvailable?: boolean;
}

export class MenuItemRepository {
  // JOIN ke STALLS supaya response ikut menampilkan nama warung.
  async findAllWithStall() {
    const db = await getDb();
    return db
      .select({
        id: menuItems.id,
        stallId: menuItems.stallId,
        name: menuItems.name,
        price: menuItems.price,
        isAvailable: menuItems.isAvailable,
        stallName: stalls.name,
      })
      .from(menuItems)
      .leftJoin(stalls, eq(menuItems.stallId, stalls.id));
  }

  async findByStallId(stallId: number) {
    const db = await getDb();
    return db.select().from(menuItems).where(eq(menuItems.stallId, stallId));
  }

  async findById(id: number) {
    const db = await getDb();
    const rows = await db.select().from(menuItems).where(eq(menuItems.id, id));
    return rows[0];
  }

  // Mutasi + audit dalam SATU transaksi: jika audit gagal ditulis, perubahan data ikut di-rollback.
  async create(input: CreateMenuItemInput, audit: AuditContext) {
    const db = await getDb();

    return db.transaction(async (tx) => {
      const rows = await tx
        .insert(menuItems)
        .output()
        .values({
          stallId: input.stallId,
          name: input.name,
          price: input.price,
          isAvailable: input.isAvailable ?? true,
        });
      const row = rows[0];
      if (!row) return undefined;

      await writeAudit(tx, {
        userId: audit.userId,
        action: 'CREATE_MENU',
        targetTable: 'MENU_ITEMS',
        targetId: row.id,
        metadata: buildAuditMetadata(audit, {
          after: { stallId: row.stallId, name: row.name, price: row.price, isAvailable: Boolean(row.isAvailable) },
        }),
      });
      return row;
    });
  }

  async update(id: number, input: Partial<CreateMenuItemInput>, audit: AuditContext) {
    const db = await getDb();

    return db.transaction(async (tx) => {
      const before = (await tx.select().from(menuItems).where(eq(menuItems.id, id)))[0];
      if (!before) return undefined;

      const rows = await tx
        .update(menuItems)
        .set({
          ...(input.stallId !== undefined ? { stallId: input.stallId } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.price !== undefined ? { price: input.price } : {}),
          ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
        })
        .where(eq(menuItems.id, id))
        .output();
      const row = rows[0];
      if (!row) return undefined;

      await writeAudit(tx, {
        userId: audit.userId,
        action: 'UPDATE_MENU',
        targetTable: 'MENU_ITEMS',
        targetId: row.id,
        metadata: buildAuditMetadata(audit, {
          changes: diffFields(
            { ...before, isAvailable: Boolean(before.isAvailable) },
            { ...row, isAvailable: Boolean(row.isAvailable) },
            ['stallId', 'name', 'price', 'isAvailable'],
          ),
        }),
      });
      return row;
    });
  }

  async remove(id: number, audit: AuditContext) {
    const db = await getDb();

    return db.transaction(async (tx) => {
      const rows = await tx.delete(menuItems).where(eq(menuItems.id, id)).output();
      const row = rows[0];
      if (!row) return undefined;

      await writeAudit(tx, {
        userId: audit.userId,
        action: 'DELETE_MENU',
        targetTable: 'MENU_ITEMS',
        targetId: row.id,
        metadata: buildAuditMetadata(audit, {
          before: { stallId: row.stallId, name: row.name, price: row.price, isAvailable: Boolean(row.isAvailable) },
        }),
      });
      return row;
    });
  }
}
