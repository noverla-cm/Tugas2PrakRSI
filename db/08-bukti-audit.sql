-- Kueri bukti "audit tersimpan di database" (untuk laporan). Jalankan di SSMS setelah pengujian.
USE review_kantin;
GO

-- 20 catatan terbaru beserta nama & email user (join USERS, sama seperti API).
SELECT TOP 20 a.id, a.user_id, u.name AS user_name, u.email AS user_email,
       a.action, a.target_table, a.target_id, a.metadata, a.created_at
FROM dbo.AUDIT_LOGS a
LEFT JOIN dbo.USERS u ON u.id = a.user_id
ORDER BY a.created_at DESC, a.id DESC;
GO

-- Hanya LOGIN / LOGOUT, dengan ip_address, user_agent, result dibongkar dari JSON metadata.
SELECT TOP 20 a.id, a.user_id, a.action, a.target_table, a.target_id,
       JSON_VALUE(a.metadata, '$.role')       AS role,
       JSON_VALUE(a.metadata, '$.ip_address') AS ip_address,
       JSON_VALUE(a.metadata, '$.user_agent') AS user_agent,
       JSON_VALUE(a.metadata, '$.result')     AS result,
       a.created_at
FROM dbo.AUDIT_LOGS a
WHERE a.action IN (N'LOGIN', N'LOGOUT')
ORDER BY a.created_at DESC, a.id DESC;
GO

-- Pastikan tidak ada password/token/cookie yang tersimpan di audit log (harus 0 baris).
SELECT id, action, metadata
FROM dbo.AUDIT_LOGS
WHERE metadata LIKE '%password%' OR metadata LIKE '%token%' OR metadata LIKE '%cookie%' OR metadata LIKE '%Bearer %';
GO
