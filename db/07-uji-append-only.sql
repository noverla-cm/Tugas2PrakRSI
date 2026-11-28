-- Bukti pengujian append-only (untuk laporan). Jalankan di SSMS setelah db/06-audit-tugas5.sql.
-- Setiap percobaan UPDATE / DELETE langsung HARUS ditolak dan menampilkan pesan trigger.
-- Percobaan ini tidak mengubah data apa pun karena ditolak oleh trigger.
USE review_kantin;
GO

PRINT '=== 1. Isi AUDIT_LOGS sebelum percobaan ===';
SELECT TOP 5 id, user_id, action, target_table, target_id, created_at FROM dbo.AUDIT_LOGS ORDER BY id DESC;
GO

PRINT '=== 2. Percobaan UPDATE (harus gagal) ===';
BEGIN TRY
    UPDATE dbo.AUDIT_LOGS SET action = N'DIUBAH' WHERE id = (SELECT MIN(id) FROM dbo.AUDIT_LOGS);
    PRINT 'GAGAL: UPDATE berhasil dijalankan (seharusnya ditolak).';
END TRY
BEGIN CATCH
    PRINT 'DITOLAK -> ' + CAST(ERROR_NUMBER() AS VARCHAR(10)) + ': ' + ERROR_MESSAGE();
END CATCH
GO

PRINT '=== 3. Percobaan DELETE (harus gagal) ===';
BEGIN TRY
    DELETE FROM dbo.AUDIT_LOGS WHERE id = (SELECT MIN(id) FROM dbo.AUDIT_LOGS);
    PRINT 'GAGAL: DELETE berhasil dijalankan (seharusnya ditolak).';
END TRY
BEGIN CATCH
    PRINT 'DITOLAK -> ' + CAST(ERROR_NUMBER() AS VARCHAR(10)) + ': ' + ERROR_MESSAGE();
END CATCH
GO

PRINT '=== 4. Isi AUDIT_LOGS sesudah percobaan (jumlah baris sama, data tidak berubah) ===';
SELECT COUNT(*) AS jumlah_baris FROM dbo.AUDIT_LOGS;
SELECT TOP 5 id, user_id, action, target_table, target_id, created_at FROM dbo.AUDIT_LOGS ORDER BY id DESC;
GO
