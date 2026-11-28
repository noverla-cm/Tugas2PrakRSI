import { api, toApiError } from '../lib/api';
import type { AuditLog, AuditLogPage, AuditLogQuery } from '../lib/types';

export const auditLogService = {
  // GET /audit-logs (admin) dengan filter dan pagination dari backend.
  async list(query: AuditLogQuery): Promise<AuditLogPage> {
    try {
      const params: Record<string, string | number> = { page: query.page, pageSize: query.pageSize };
      for (const key of ['action', 'targetTable', 'targetId', 'userId', 'from', 'to'] as const) {
        const value = query[key];
        if (value) params[key] = value;
      }
      const { data } = await api.get('/audit-logs', { params });
      return data.data as AuditLogPage;
    } catch (e) {
      throw toApiError(e);
    }
  },

  // GET /audit-logs/:id (admin) untuk modal detail.
  async getById(id: number): Promise<AuditLog> {
    try {
      const { data } = await api.get(`/audit-logs/${id}`);
      return data.data as AuditLog;
    } catch (e) {
      throw toApiError(e);
    }
  },
};
