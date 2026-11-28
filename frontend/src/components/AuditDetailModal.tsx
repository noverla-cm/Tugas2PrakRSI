import { useEffect, useRef, useState } from 'react';
import type { AuditLog } from '../lib/types';
import { auditLogService } from '../services/auditLogService';
import { ErrorState, Loading } from './States';

interface Props {
  id: number | null;
  onClose: () => void;
}

const KNOWN_META = ['role', 'ip_address', 'user_agent', 'result'];

function formatDate(iso: string | null) {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' });
}

// Modal detail: memanggil GET /audit-logs/:id lalu menampilkan metadata, ip_address, dan user_agent.
export function AuditDetailModal({ id, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [log, setLog] = useState<AuditLog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (id !== null && !d.open) d.showModal();
    if (id === null && d.open) d.close();
  }, [id]);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLog(null);
    auditLogService
      .getById(id)
      .then((res) => !cancelled && setLog(res))
      .catch((e) => !cancelled && setError(`${e.status ? `[${e.status}] ` : ''}${e.message}`))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [id, reload]);

  const meta = log?.metadata ?? null;
  const extra = meta ? Object.fromEntries(Object.entries(meta).filter(([k]) => !KNOWN_META.includes(k))) : {};

  return (
    <dialog ref={ref} className="dialog dialog-wide" aria-labelledby="audit-detail-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h3 id="audit-detail-title">Detail audit log {id !== null && `#${id}`}</h3>

      {loading && <Loading label="Memuat detail…" />}
      {!loading && error && <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />}

      {!loading && !error && log && (
        <>
          <dl className="detail-grid">
            <div><dt>Waktu</dt><dd>{formatDate(log.createdAt)}</dd></div>
            <div><dt>Aksi</dt><dd><span className="badge">{log.action}</span></dd></div>
            <div><dt>Pelaku</dt><dd>{log.userName ?? '-'} <small>(ID {log.userId})</small></dd></div>
            <div><dt>Email pelaku</dt><dd>{log.userEmail ?? '-'}</dd></div>
            <div><dt>Target</dt><dd>{log.targetTable} #{log.targetId}</dd></div>
            <div><dt>Role</dt><dd>{meta?.role ?? '-'}</dd></div>
            <div><dt>Hasil (result)</dt><dd>{meta?.result ?? '-'}</dd></div>
            <div><dt>IP address</dt><dd><code>{meta?.ip_address ?? '-'}</code></dd></div>
            <div className="span-2"><dt>User agent</dt><dd><code className="ua">{meta?.user_agent ?? '-'}</code></dd></div>
          </dl>

          <h4 className="sub">Metadata (JSON)</h4>
          <pre className="json" tabIndex={0}>{JSON.stringify(meta, null, 2) ?? 'null'}</pre>
          {Object.keys(extra).length > 0 && <p className="hint">Metadata tambahan menjelaskan perubahan data pada aksi ini.</p>}
        </>
      )}

      <div className="row-end">
        <button className="btn btn-solid" onClick={onClose}>Tutup</button>
      </div>
    </dialog>
  );
}
