import { AuditLogRepository, type AuditEntry } from '../repositories/auditLogRepository.ts';
import type {
  AuditLogListDto,
  AuditLogResponseDto,
  ListAuditLogsQuery,
} from '../dtos/auditLogDto.ts';

// metadata disimpan sebagai teks JSON; dikembalikan ke klien sebagai objek.
// Data lama yang bukan JSON objek dibungkus agar bentuk respons tetap konsisten.
export function parseMetadata(raw: string | null): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    return { value: parsed };
  } catch {
    return { raw };
  }
}

export class AuditLogService {
  constructor(private auditLogRepository: AuditLogRepository = new AuditLogRepository()) {}

  private toDto(row: any): AuditLogResponseDto {
    return {
      id: row.id,
      userId: row.userId,
      userName: row.userName ?? null,
      userEmail: row.userEmail ?? null,
      action: row.action,
      targetTable: row.targetTable,
      targetId: row.targetId,
      metadata: parseMetadata(row.metadata),
      createdAt: row.createdAt,
    };
  }

  async getLogs(query: ListAuditLogsQuery): Promise<AuditLogListDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const { page: _p, pageSize: _s, ...filter } = query;

    const { rows, total } = await this.auditLogRepository.findPage(filter, page, pageSize);

    return {
      items: rows.map((row) => this.toDto(row)),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async getLogById(id: number): Promise<AuditLogResponseDto> {
    const row = await this.auditLogRepository.findById(id);
    if (!row) throw new Error('AUDIT_LOG_NOT_FOUND');
    return this.toDto(row);
  }

  // Best-effort: kegagalan hanya dicatat di log server dan TIDAK dilempar ke pemanggil.
  // Dipakai LOGIN/LOGOUT agar gagal audit tidak menggagalkan autentikasi.
  async recordBestEffort(entry: AuditEntry): Promise<boolean> {
    try {
      await this.auditLogRepository.append(entry);
      return true;
    } catch (error) {
      console.error(
        `[audit] Gagal menulis audit ${entry.action} (user ${entry.userId}):`,
        error instanceof Error ? error.message : error,
      );
      return false;
    }
  }
}
