import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../lib/supabase';
import { usePlaceQuery } from '../lib/mapData';
import { useStore } from '../lib/store';
import { friendlyError } from '../lib/errors';
import { formatDate, safeUrl } from '../lib/format';
import { Field, Notice } from '../components/ui';
import type { ReportTarget, VerificationStatus } from '../lib/types';

interface ReportRow { id: string; target_type: ReportTarget; target_id: string; reason: string; details: string | null; created_at: string }
interface CorrectionRow { id: string; resource_id: string; field: string; suggested_value: string; source_url: string | null; created_at: string }
interface SuspensionRow { id: string; user_id: string; reason: string; ends_at: string; automatic: boolean }

const AUTHOR_COL: Record<ReportTarget, [string, string]> = {
  resource: ['resources', 'submitted_by'],
  organization: ['organizations', 'submitted_by'],
  review: ['reviews', 'user_id'],
  need: ['community_needs', 'user_id'],
  need_response: ['need_responses', 'user_id'],
};

function targetHref(type: ReportTarget, id: string, extra?: string | null) {
  if (type === 'resource') return `#/resource/${id}`;
  if (type === 'organization') return `#/org/${id}`;
  if (type === 'need') return `#/needs/${id}`;
  if (type === 'review' && extra) return `#/resource/${extra}`;
  if (type === 'need_response' && extra) return `#/needs/${extra}`;
  return null;
}

export default function Admin() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { isAdmin, resources, reload, displayNames, loadDisplayNames } = useStore();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRow[]>([]);
  const [suspensions, setSuspensions] = useState<SuspensionRow[]>([]);
  const [parents, setParents] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [statusForm, setStatusForm] = useState({ resource: '', status: 'verified' as VerificationStatus, url: '', note: '' });
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !isAdmin) return;
    const [rep, cor, sus] = await Promise.all([
      supabase.from('reports').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(200),
      supabase.from('corrections').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(200),
      supabase.from('suspensions').select('*').eq('lifted', false).gt('ends_at', new Date().toISOString()).order('ends_at'),
    ]);
    setReports((rep.data ?? []) as ReportRow[]);
    setCorrections((cor.data ?? []) as CorrectionRow[]);
    setSuspensions((sus.data ?? []) as SuspensionRow[]);
    void loadDisplayNames(((sus.data ?? []) as SuspensionRow[]).map((s) => s.user_id));
    // find the parent page for reported reviews / responses
    const reviewIds = ((rep.data ?? []) as ReportRow[]).filter((r) => r.target_type === 'review').map((r) => r.target_id);
    const respIds = ((rep.data ?? []) as ReportRow[]).filter((r) => r.target_type === 'need_response').map((r) => r.target_id);
    const p: Record<string, string> = {};
    if (reviewIds.length) (await supabase.from('reviews').select('id, resource_id').in('id', reviewIds)).data?.forEach((x) => (p[x.id] = x.resource_id));
    if (respIds.length) (await supabase.from('need_responses').select('id, need_id').in('id', respIds)).data?.forEach((x) => (p[x.id] = x.need_id));
    setParents(p);
  }, [isAdmin, loadDisplayNames]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    setMsg(null);
    const { error } = await fn();
    if (error) setMsg({ kind: 'error', text: friendlyError(error, t).message });
    else {
      setMsg({ kind: 'success', text: t('admin.done') });
      await load();
      await reload();
    }
  }

  async function suspendAuthor(rep: ReportRow) {
    if (!supabase) return;
    const [table, col] = AUTHOR_COL[rep.target_type];
    const { data } = await supabase.from(table).select(col).eq('id', rep.target_id).maybeSingle();
    const author = (data as Record<string, string> | null)?.[col];
    if (!author) return setMsg({ kind: 'error', text: t('errors.notFound') });
    const reason = prompt(t('admin.suspendReason'), rep.reason);
    if (!reason) return;
    await run(() => supabase!.rpc('admin_suspend', { p_user: author, p_reason: reason, p_days: 30 }));
  }

  const grouped = useMemo(() => {
    const m = new Map<string, ReportRow[]>();
    for (const r of reports) {
      const k = `${r.target_type}:${r.target_id}`;
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.values()].sort((a, b) => b.length - a.length);
  }, [reports]);

  const resourceOptions = useMemo(() => {
    const f = filter.toLowerCase();
    return resources.filter((r) => !f || r.title.toLowerCase().includes(f)).slice(0, 50);
  }, [resources, filter]);

  // hidden places are not in the store (places load by map area): ask the database
  const hiddenPlaces = usePlaceQuery(isAdmin ? 'admin:hidden' : null, (q) => q.eq('hidden', true).order('updated_at', { ascending: false }), 200);
  const hidden = [...resources.filter((r) => r.hidden), ...hiddenPlaces.rows];

  if (!isAdmin) return <div className="page page--narrow"><Notice kind="warn">{t('admin.notAdmin')}</Notice></div>;

  return (
    <div className="page admin">
      <h1>{t('admin.title')}</h1>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      <section className="panel">
        <h2>{t('admin.reports')}</h2>
        {grouped.length === 0 && <p className="muted">{t('admin.noReports')}</p>}
        <ul className="admin-list">
          {grouped.map((group) => {
            const first = group[0];
            const href = targetHref(first.target_type, first.target_id, parents[first.target_id]);
            return (
              <li key={first.target_id}>
                <div>
                  <strong>{first.target_type}</strong> · {href ? <a href={href}>{first.target_id.slice(0, 8)}</a> : first.target_id.slice(0, 8)} · {group.length}×
                  <div className="small">{group.map((r) => `${t(`report.reason_${r.reason}`)}${r.details ? ` — ${r.details}` : ''}`).join(' | ')}</div>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn--small btn--ghost" onClick={() => void run(() => supabase!.rpc('admin_set_hidden', { p_type: first.target_type, p_id: first.target_id, p_hidden: true }))}>{t('admin.hide')}</button>
                  <button type="button" className="btn btn--small btn--ghost" onClick={() => void run(() => supabase!.rpc('admin_set_hidden', { p_type: first.target_type, p_id: first.target_id, p_hidden: false }))}>{t('admin.unhide')}</button>
                  <button type="button" className="btn btn--small btn--ghost" onClick={() => void suspendAuthor(first)}>{t('admin.suspend')}</button>
                  <button type="button" className="btn btn--small" onClick={() => void run(async () => { for (const r of group) { const res = await supabase!.rpc('admin_resolve_report', { p_report: r.id, p_status: 'resolved' }); if (res.error) return res; } return { error: null }; })}>{t('admin.resolve')}</button>
                  <button type="button" className="btn btn--small btn--secondary" onClick={() => void run(async () => { for (const r of group) { const res = await supabase!.rpc('admin_resolve_report', { p_report: r.id, p_status: 'dismissed' }); if (res.error) return res; } return { error: null }; })}>{t('admin.dismiss')}</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="panel">
        <h2>{t('admin.setStatus')}</h2>
        <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => supabase!.rpc('admin_set_status', { p_resource: statusForm.resource, p_status: statusForm.status, p_evidence_url: statusForm.url.trim(), p_note: statusForm.note.trim() })); }}>
          <Field label={t('admin.resourceId')} htmlFor="adm-res">
            <input type="search" placeholder={t('filters.keywordPlaceholder')} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('filters.keyword')} />
            <select id="adm-res" required value={statusForm.resource} onChange={(e) => setStatusForm((s) => ({ ...s, resource: e.target.value }))}>
              <option value="">—</option>
              {resourceOptions.map((r) => <option key={r.id} value={r.id}>{r.title} ({t(`status.${r.verification_status}`)})</option>)}
            </select>
          </Field>
          <div className="grid-2">
            <Field label={t('filters.status')} htmlFor="adm-status">
              <select id="adm-status" value={statusForm.status} onChange={(e) => setStatusForm((s) => ({ ...s, status: e.target.value as VerificationStatus }))}>
                {(['verified', 'unverified', 'needs_review', 'people_sent'] as const).map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}
              </select>
            </Field>
            <Field label={t('admin.evidenceUrl')} htmlFor="adm-url">
              <input id="adm-url" type="url" placeholder="https://" value={statusForm.url} onChange={(e) => setStatusForm((s) => ({ ...s, url: e.target.value }))} />
            </Field>
          </div>
          <Field label={t('admin.note')} htmlFor="adm-note">
            <input id="adm-note" maxLength={500} value={statusForm.note} onChange={(e) => setStatusForm((s) => ({ ...s, note: e.target.value }))} />
          </Field>
          <div className="actions"><button type="submit" className="btn">{t('admin.save')}</button></div>
        </form>
      </section>

      <section className="panel">
        <h2>{t('admin.corrections')}</h2>
        {corrections.length === 0 && <p className="muted">{t('admin.noCorrections')}</p>}
        <ul className="admin-list">
          {corrections.map((c) => (
            <li key={c.id}>
              <div>
                <a href={`#/resource/${c.resource_id}`}>{resources.find((r) => r.id === c.resource_id)?.title ?? c.resource_id.slice(0, 8)}</a> · {t(`correction.field_${c.field}`)} · <span className="muted small">{formatDate(c.created_at, lang)}</span>
                <div className="small">{c.suggested_value}</div>
                {safeUrl(c.source_url) && <a className="small" href={safeUrl(c.source_url)!} target="_blank" rel="noopener noreferrer nofollow">{c.source_url}</a>}
              </div>
              <div className="actions">
                <button type="button" className="btn btn--small" onClick={() => void run(() => supabase!.rpc('admin_set_correction', { p_correction: c.id, p_status: 'applied' }))}>{t('admin.apply')}</button>
                <button type="button" className="btn btn--small btn--secondary" onClick={() => void run(() => supabase!.rpc('admin_set_correction', { p_correction: c.id, p_status: 'rejected' }))}>{t('admin.reject')}</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>{t('admin.suspensions')}</h2>
        {suspensions.length === 0 && <p className="muted">{t('admin.noSuspensions')}</p>}
        <ul className="admin-list">
          {suspensions.map((s) => (
            <li key={s.id}>
              <div>
                <strong>{displayNames[s.user_id] ?? s.user_id.slice(0, 8)}</strong> · {t('admin.until', { date: formatDate(s.ends_at, lang) })}{s.automatic ? ` · ${t('admin.automatic')}` : ''}
                <div className="small">{s.reason}</div>
              </div>
              <button type="button" className="btn btn--small btn--secondary" onClick={() => void run(() => supabase!.rpc('admin_lift_suspension', { p_user: s.user_id }))}>{t('admin.lift')}</button>
            </li>
          ))}
        </ul>
      </section>

      {hidden.length > 0 && (
        <section className="panel">
          <h2>{t('admin.hiddenItems')}</h2>
          <ul className="admin-list">
            {hidden.map((r) => (
              <li key={r.id}>
                <a href={`#/resource/${r.id}`}>{r.title}</a>
                <button type="button" className="btn btn--small btn--secondary" onClick={() => void run(() => supabase!.rpc('admin_set_hidden', { p_type: 'resource', p_id: r.id, p_hidden: false }))}>{t('admin.unhide')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
