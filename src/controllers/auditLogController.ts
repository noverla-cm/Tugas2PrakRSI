import type { Request, Response } from 'express';
import { AuditLogService } from '../services/auditLogService.ts';

export class AuditLogController {
  constructor(private auditLogService: AuditLogService = new AuditLogService()) {}

  // Detail error hanya dicatat di log server; respons API tidak membocorkan informasi internal.
  private handleError(res: Response, error: unknown): Response {
    if (error instanceof Error && error.message === 'AUDIT_LOG_NOT_FOUND') {
      return res.status(404).json({
        status: 'fail',
        message: 'Audit log tidak ditemukan',
      });
    }

    console.error(error);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server',
    });
  }

  // GET /audit-logs — query sudah divalidasi Zod oleh middleware validate().
  getLogs = async (req: Request, res: Response): Promise<Response> => {
    try {
      const data = await this.auditLogService.getLogs(res.locals.validated.query);
      return res.status(200).json({ status: 'success', data });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // GET /audit-logs/:id
  getLogById = async (req: Request, res: Response): Promise<Response> => {
    try {
      const { id } = res.locals.validated.params;
      const data = await this.auditLogService.getLogById(id);
      return res.status(200).json({ status: 'success', data });
    } catch (error) {
      return this.handleError(res, error);
    }
  };
}
