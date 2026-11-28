import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuditDetailModal } from '../components/AuditDetailModal';
import { EmptyState, ErrorState, Loading } from '../components/States';
import type { AuditLogPage as AuditLogPageData } from '../lib/types';
import { auditLogService } from '../services/auditLogService';

const PAGE_SIZES = [10, 20, 50, 100];
const ACTIONS = ['LOGIN', 'LOGOUT', 'CREATE_MENU', 'UPDATE_MENU', 'DELETE_MENU', 'CREATE_STALL', 'UPDATE_STALL', 'DELETE_STALL', 'CREATE_REVIEW', 'DELETE_REVIEW'];
const FILTER_KEYS = ['userId', 'targetId', 'action', 'targetTable', 'from', 'to'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
type Filters = Record<FilterKey, string>;

const positiveInt = (v: string) => /^\d+$/.test(v) && Number(v) >= 1;

// Validasi ringan di sisi klien; backend tetap memvalidasi ulang (Zod).
function validate(f: Filters): Partial<Record<FilterKey, string>> {
  const e: Partial<Record<FilterKey, string>> = {};
  if (f.userId && !positiveInt(f.userId)) e.userId = 'Harus bilangan bulat positif.';
  if (f.targetId && !positiveInt(f.targetId)) e.targetId = 'Harus bilangan bulat positif.';
  if (f.from && f.to && f.from > f.to) e.from = 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.';
  return e;
}

function formatDate(iso: string | null) {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' });
}

export default function AuditLogPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSizeRaw = Number(params.get('pageSize'));
  const pageSize = PAGE_SIZES.includes(pageSizeRaw) ? pageSizeRaw : 20;
  const applied: Filters = {
    userId: params.get('userId') ?? '',
    targetId: params.get('targetId') ?? '',
    action: params.get('action') ?? '',
    targetTable: params.get('targetTable') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };

  const [draft, setDraft] = useState<Filters>(applied);
  const [clientErrors, setClientErrors] = useState<Partial<Record<FilterKey, string>>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [data, setData] = useState<AuditLogPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [detailId, setDetailId] = useState<number | null>(null);

  const appliedKey = FILTER_KEYS.map((k) => applied[k]).join('|');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setServerErrors({});
    auditLogService
      .list({ page, pageSize, ...applied })
      .then((res) => !cancelled && setData(res))
      .catch((e) => {
        if (cancelled) return;
        setData(null);
        setError(`${e.status ? `[${e.status}] ` : ''}${e.message}`);
        setServerErrors(e.fieldErrors ?? {});
      })
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, appliedKey, reload]);

  const update = useCallback((next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p, { replace: true });
  }, [params, setParams]);

  const apply = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = Object.fromEntries(FILTER_KEYS.map((k) => [k, draft[k].trim()])) as Filters;
    const errs = validate(trimmed);
    setClientErrors(errs);
    if (Object.keys(errs).length > 0) return;
    update({ ...trimmed, page: '' });
  };

  const reset = () => {
    const empty = Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])) as Filters;
    setDraft(empty);
    setClientErrors({});
    update({ ...empty, page: '' });
  };

  const hasFilter = FILTER_KEYS.some((k) => applied[k] !== '');
  const fieldError = (k: FilterKey) => clientErrors[k] ?? serverErrors[k];
  const pg = data?.pagination;

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Audit log</h1>
          <p className="lead">Riwayat aktivitas sistem yang dicatat backend. Data bersifat append-only dan hanya dapat dilihat admin.</p>
        </div>
      </div>

      <form className="toolbar audit-filters" onSubmit={apply} role="search" noValidate>
        <label className={fieldError('userId') ? 'field-error' : ''}>
          <span>User ID (pelaku)</span>
          <input inputMode="numeric" value={draft.userId} onChange={(e) => setDraft({ ...draft, userId: e.target.value })} placeholder="Contoh: 1" />
          {fieldError('userId') && <em>{fieldError('userId')}</em>}
        </label>
        <label className={fieldError('targetId') ? 'field-error' : ''}>
          <span>Target ID</span>
          <input inputMode="numeric" value={draft.targetId} onChange={(e) => setDraft({ ...draft, targetId: e.target.value })} placeholder="Contoh: 1" />
          {fieldError('targetId') && <em>{fieldError('targetId')}</em>}
        </label>
        <label className={fieldError('action') ? 'field-error' : ''}>
          <span>Aksi</span>
          <input list="aksi-audit" maxLength={50} value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} placeholder="Semua aksi" />
          <datalist id="aksi-audit">{ACTIONS.map((a) => <option key={a} value={a} />)}</datalist>
          {fieldError('action') && <em>{fieldError('action')}</em>}
        </label>
        <label className={fieldError('targetTable') ? 'field-error' : ''}>
          <span>Tabel target</span>
          <select value={draft.targetTable} onChange={(e) => setDraft({ ...draft, targetTable: e.target.value })}>
            <option value="">Semua tabel</option>
            {['USERS', 'STALLS', 'MENU_ITEMS', 'REVIEWS', 'LIKES', 'FLAGS'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          {fieldError('targetTable') && <em>{fieldError('targetTable')}</em>}
        </label>
        <label className={fieldError('from') ? 'field-error' : ''}>
          <span>Dari tanggal</span>
          <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          {fieldError('from') && <em>{fieldError('from')}</em>}
        </label>
        <label className={fieldError('to') ? 'field-error' : ''}>
          <span>Sampai tanggal</span>
          <input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          {fieldError('to') && <em>{fieldError('to')}</em>}
        </label>
        <div className="filter-actions">
          <button type="submit" className="btn btn-solid">Terapkan</button>
          {(hasFilter || FILTER_KEYS.some((k) => draft[k])) && <button type="button" className="btn btn-ghost" onClick={reset}>Hapus filter</button>}
        </div>
      </form>

      {loading && <Loading label="Memuat audit log…" />}
      {!loading && error && <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />}
      {!loading && !error && data && data.items.length === 0 && (
        <EmptyState
          title={hasFilter ? 'Tidak ada audit log yang cocok' : 'Belum ada audit log'}
          hint={hasFilter ? 'Ubah atau hapus filter untuk melihat data lain.' : 'Aktivitas login, logout, dan perubahan data akan muncul di sini.'}
        />
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th><th>Waktu</th><th>Pelaku</th><th>Aksi</th><th>Target</th><th>IP address</th><th></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((log) => (
                  <tr key={log.id}>
                    <td>{log.id}</td>
                    <td>{formatDate(log.createdAt)}</td>
                    <td>
                      <strong>{log.userName ?? '-'}</strong>
                      <small className="sub-line">{log.userEmail ?? ''} · ID {log.userId}</small>
                    </td>
                    <td><span className="badge">{log.action}</span></td>
                    <td>{log.targetTable} #{log.targetId}</td>
                    <td><code>{log.metadata?.ip_address ?? '-'}</code></td>
                    <td><button className="btn btn-sm" onClick={() => setDetailId(log.id)}>Detail</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav className="pager" aria-label="Halaman audit log">
            <button className="btn" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>Sebelumnya</button>
            <span>Halaman {pg!.page} dari {Math.max(1, pg!.totalPages)} ({pg!.total} catatan)</span>
            <button className="btn" disabled={page >= pg!.totalPages} onClick={() => update({ page: String(page + 1) })}>Berikutnya</button>
            <label className="page-size">
              <span>Per halaman</span>
              <select value={pageSize} onChange={(e) => update({ pageSize: e.target.value, page: '' })}>
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </nav>
        </>
      )}

      {!loading && !error && data && data.items.length === 0 && page > 1 && (
        <div className="pager"><button className="btn" onClick={() => update({ page: '' })}>Kembali ke halaman 1</button></div>
      )}

      <AuditDetailModal id={detailId} onClose={() => setDetailId(null)} />
    </section>
  );
}
