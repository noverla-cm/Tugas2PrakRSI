import { Router } from 'express';
import { AuditLogController } from '../controllers/auditLogController.ts';
import { authenticate, authorize } from '../middlewares/auth.ts';
import { validate } from '../middlewares/validate.ts';
import { auditLogIdSchema, listAuditLogsQuerySchema } from '../dtos/auditLogDto.ts';

const auditLogRouter = Router();
const auditLogController = new AuditLogController();

// Audit log bersifat append-only dan hanya ditulis oleh backend.
// Karena itu hanya ada endpoint baca (GET); tidak ada POST/PUT/DELETE.
// Urutan middleware: authenticate (401) -> authorize admin (403) -> validate (400).

// GET /audit-logs — hanya admin yang sudah login
auditLogRouter.get(
  '/',
  authenticate,
  authorize('admin'),
  validate(listAuditLogsQuerySchema, 'query'),
  (req, res) => {
    // #swagger.tags = ['Audit Logs']
    // #swagger.summary = 'Melihat daftar audit log (filter + pagination)'
    // #swagger.description = 'Hanya admin. Semua filter digabung dengan AND. Urutan created_at DESC lalu id DESC. Parameter yang tidak dikenal ditolak 400.'
    // #swagger.security = [{ "BearerAuth": [] }]
    // #swagger.parameters['page'] = { in: 'query', description: 'Nomor halaman, minimal 1 (default 1)', type: 'integer' }
    // #swagger.parameters['pageSize'] = { in: 'query', description: 'Jumlah data per halaman, 1-100 (default 20)', type: 'integer' }
    // #swagger.parameters['action'] = { in: 'query', description: 'Aksi persis, maks 50 karakter (mis. LOGIN, CREATE_MENU)', type: 'string' }
    // #swagger.parameters['targetTable'] = { in: 'query', description: 'Tabel target persis, maks 50 karakter (mis. USERS)', type: 'string' }
    // #swagger.parameters['targetId'] = { in: 'query', description: 'ID target, bilangan bulat positif', type: 'integer' }
    // #swagger.parameters['userId'] = { in: 'query', description: 'ID pelaku, bilangan bulat positif', type: 'integer' }
    // #swagger.parameters['from'] = { in: 'query', description: 'Batas awal hari (inklusif), YYYY-MM-DD', type: 'string' }
    // #swagger.parameters['to'] = { in: 'query', description: 'Batas akhir hari (inklusif), YYYY-MM-DD', type: 'string' }
    // #swagger.responses[200] = { description: 'Daftar audit log { items, pagination }' }
    // #swagger.responses[400] = { description: 'Parameter query tidak valid' }
    // #swagger.responses[401] = { description: 'Token tidak valid atau tidak diberikan' }
    // #swagger.responses[403] = { description: 'Hanya admin yang dapat mengakses endpoint ini' }

    return auditLogController.getLogs(req, res);
  }
);

// GET /audit-logs/:id — hanya admin yang sudah login
auditLogRouter.get(
  '/:id',
  authenticate,
  authorize('admin'),
  validate(auditLogIdSchema, 'params'),
  (req, res) => {
    // #swagger.tags = ['Audit Logs']
    // #swagger.summary = 'Melihat detail satu audit log'
    // #swagger.description = 'Hanya admin. Termasuk userName dan userEmail (join USERS), metadata, ip_address, dan user_agent.'
    // #swagger.security = [{ "BearerAuth": [] }]
    // #swagger.parameters['id'] = { in: 'path', name: 'id', required: true, type: 'integer' }
    // #swagger.responses[200] = { description: 'Satu catatan audit log' }
    // #swagger.responses[400] = { description: 'ID tidak valid' }
    // #swagger.responses[401] = { description: 'Token tidak valid atau tidak diberikan' }
    // #swagger.responses[403] = { description: 'Hanya admin yang dapat mengakses endpoint ini' }
    // #swagger.responses[404] = { description: 'Audit log tidak ditemukan' }

    return auditLogController.getLogById(req, res);
  }
);

export { auditLogRouter };
