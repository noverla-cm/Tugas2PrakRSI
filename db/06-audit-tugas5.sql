-- =====================================================================================
-- Tugas 5 - Audit Log: penyesuaian tabel, indeks, dan proteksi append-only di level database.
-- Jalankan di SSMS sebagai admin (sa / dbo) SETELAH 02-schema.sql dan 03-seed-full.sql.
-- Aman dijalankan berulang (idempotent).
--
-- Isi skrip:
--   1. created_at AUDIT_LOGS memakai waktu UTC (SYSUTCDATETIME), supaya cocok dengan format
--      ISO "...Z" pada respons API dan filter tanggal.
--   2. Indeks untuk filter userId, targetTable+targetId, action, dan pengurutan created_at.
--   3. Trigger INSTEAD OF UPDATE, DELETE yang menolak perubahan data (append-only).
--   4. DENY UPDATE/DELETE/ALTER pada AUDIT_LOGS untuk login aplikasi (hak akses = INSERT + SELECT).
--
-- Kolom lain (id, user_id, action, target_table, target_id, metadata, created_at) sudah memadai:
-- ip_address, user_agent, role, dan result disimpan di kolom metadata (JSON).
-- =====================================================================================
USE review_kantin;
GO

-- Nama user database yang dipakai aplikasi (sama dengan DB_USER di .env).
-- Default 'verla' mengikuti db/01-create-login-tugas2.sql. Ganti bila Anda memakai nama lain.
DECLARE @app_user SYSNAME = N'verla';

-- ---------------------------------------------------------------- 1. created_at -> UTC
DECLARE @df SYSNAME, @def NVARCHAR(MAX);
SELECT @df = dc.name, @def = dc.definition
FROM sys.default_constraints dc
JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
WHERE dc.parent_object_id = OBJECT_ID('dbo.AUDIT_LOGS') AND c.name = 'created_at';

IF @df IS NULL OR @def NOT LIKE '%sysutcdatetime%'
BEGIN
    IF @df IS NOT NULL EXEC (N'ALTER TABLE dbo.AUDIT_LOGS DROP CONSTRAINT ' + N'[' + @df + N']');
    ALTER TABLE dbo.AUDIT_LOGS
        ADD CONSTRAINT DF_AUDIT_LOGS_created_at DEFAULT SYSUTCDATETIME() FOR created_at;
    PRINT 'created_at AUDIT_LOGS sekarang default SYSUTCDATETIME() (UTC).';
END
ELSE PRINT 'created_at sudah memakai SYSUTCDATETIME(), dilewati.';

-- ---------------------------------------------------------------- 2. Indeks
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_created_at' AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_created_at ON dbo.AUDIT_LOGS (created_at DESC, id DESC);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_user_id' AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_user_id ON dbo.AUDIT_LOGS (user_id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_target' AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_target ON dbo.AUDIT_LOGS (target_table, target_id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_action' AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_action ON dbo.AUDIT_LOGS (action);
PRINT 'Indeks AUDIT_LOGS siap.';

-- ---------------------------------------------------------------- 4. Permission (login aplikasi)
IF DATABASE_PRINCIPAL_ID(@app_user) IS NOT NULL
BEGIN
    DECLARE @deny NVARCHAR(MAX) =
        N'DENY UPDATE, DELETE, ALTER ON dbo.AUDIT_LOGS TO ' + QUOTENAME(@app_user) + N';';
    EXEC (@deny);
    PRINT 'DENY UPDATE, DELETE, ALTER pada AUDIT_LOGS diterapkan untuk user: ' + @app_user;
END
ELSE PRINT 'PERINGATAN: user database ' + @app_user + ' tidak ditemukan. Ubah @app_user lalu jalankan ulang skrip ini.';
GO

-- ---------------------------------------------------------------- 3. Trigger append-only
-- (CREATE TRIGGER harus berada di awal batch, karena itu dipisah dengan GO)
CREATE OR ALTER TRIGGER dbo.TR_AUDIT_LOGS_AppendOnly
ON dbo.AUDIT_LOGS
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    THROW 50010, 'AUDIT_LOGS bersifat append-only.', 1;
END;
GO

-- ---------------------------------------------------------------- Verifikasi
PRINT '--- Trigger pada AUDIT_LOGS ---';
SELECT t.name AS nama_trigger, t.is_instead_of_trigger, t.is_disabled
FROM sys.triggers t
WHERE t.parent_id = OBJECT_ID('dbo.AUDIT_LOGS');

PRINT '--- Permission eksplisit pada AUDIT_LOGS ---';
SELECT USER_NAME(p.grantee_principal_id) AS principal, p.permission_name, p.state_desc
FROM sys.database_permissions p
WHERE p.major_id = OBJECT_ID('dbo.AUDIT_LOGS')
ORDER BY principal, p.permission_name;
GO
