
import {
  StallRepository,
  type CreateStallInput,
  type FindAllParams,
} from '../repositories/stallRepository.ts';
import type { StallResponseDto } from '../dtos/stallDto.ts';
import type { AuditContext } from '../utils/auditContext.ts';

type StallRow = NonNullable<Awaited<ReturnType<StallRepository['findById']>>>;

type StallInput = Omit<CreateStallInput, 'ownerId'>;

export class StallService {
  constructor(private stallRepository: StallRepository = new StallRepository()) {}

  private toDto(row: StallRow): StallResponseDto {
    const avgRating = Number(row.avgRating);

    return {
      id: row.id,
      ownerId: row.ownerId,
      name: row.name,
      category: row.category,
      location: row.location,
      description: row.description,
      avgRating,
      reviewCount: row.reviewCount,
      isPopular: avgRating >= 4.7,
    };
  }

  async getAllStalls(params: FindAllParams) {
    const { rows, total } = await this.stallRepository.findAll(params);
    return { data: rows.map((row) => this.toDto(row)), total };
  }

  async getStallById(id: number): Promise<StallResponseDto> {
    const row = await this.stallRepository.findById(id);

    if (!row) throw new Error('STALL_NOT_FOUND');

    return this.toDto(row);
  }

  async createStall(
    input: StallInput,
    audit: AuditContext
  ): Promise<StallResponseDto> {
    // Pemilik warung = pengguna yang sedang login (dari JWT).
    const row = await this.stallRepository.create({
      ...input,
      ownerId: audit.userId,
    }, audit);

    if (!row) throw new Error('STALL_CREATION_FAILED');

    return this.toDto(row);
  }

  async updateStall(
    id: number,
    input: StallInput,
    audit: AuditContext
  ): Promise<StallResponseDto> {
    const { userId, role } = audit;
    const existingStall = await this.stallRepository.findById(id);

    if (!existingStall) throw new Error('STALL_NOT_FOUND');

    if (role !== 'admin' && existingStall.ownerId !== userId) {
      throw new Error('FORBIDDEN_STALL_ACCESS');
    }

    const row = await this.stallRepository.update(id, input, audit);

    if (!row) throw new Error('STALL_NOT_FOUND');

    return this.toDto(row);
  }

  async deleteStall(id: number, audit: AuditContext): Promise<StallResponseDto> {
    const row = await this.stallRepository.remove(id, audit);

    if (!row) throw new Error('STALL_NOT_FOUND');

    return this.toDto(row);
  }
}
