import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { REPORT_REASONS, type ReportReason, type ReportTarget } from '../lib/types';
import { Field, Modal, Notice, RequireAuth } from './ui';

export function ReportDialog({ target, targetId, onClose, onReported }: { target: ReportTarget; targetId: string; onClose: () => void; onReported?: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<ReportReason>('misleading');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('reports').insert({ target_type: target, target_id: targetId, reason, details: details.trim() || null });
    setBusy(false);
    if (error) setError(friendlyError(error, t).message);
    else {
      setDone(true);
      onReported?.();
    }
  }

  return (
    <Modal title={t('report.title')} onClose={onClose}>
      <RequireAuth action="actionReport">
        {done ? (
          <>
            <Notice kind="success">{t('report.sent')}</Notice>
            <div className="actions"><button type="button" className="btn" onClick={onClose}>{t('common.close')}</button></div>
          </>
        ) : (
          <form onSubmit={submit} className="form">
            <fieldset className="radio-list">
              <legend>{t('report.reason')}</legend>
              {REPORT_REASONS.map((r) => (
                <label key={r} className="radio">
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                  {t(`report.reason_${r}`)}
                </label>
              ))}
            </fieldset>
            <Field label={t('report.details')} htmlFor="report-details">
              <textarea id="report-details" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
            </Field>
            <p className="hint">{t('report.help')}</p>
            {error && <Notice kind="error">{error}</Notice>}
            <div className="actions">
              <button type="button" className="btn btn--ghost" onClick={onClose}>{t('report.cancel')}</button>
              <button type="submit" className="btn" disabled={busy}>{t('report.send')}</button>
            </div>
          </form>
        )}
      </RequireAuth>
    </Modal>
  );
}

const CORRECTION_FIELDS = ['closed', 'hours', 'relocated', 'broken_link', 'eligibility', 'accessibility', 'dates', 'deadline', 'cost', 'location', 'contact', 'website', 'availability', 'title', 'description', 'other'] as const;

export function CorrectionDialog({ resourceId, onClose }: { resourceId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [field, setField] = useState<(typeof CORRECTION_FIELDS)[number]>('closed');
  const [value, setValue] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('corrections').insert({ resource_id: resourceId, field, suggested_value: value.trim(), source_url: source.trim() || null });
    setBusy(false);
    if (error) setError(friendlyError(error, t).message);
    else setDone(true);
  }

  return (
    <Modal title={t('correction.title')} onClose={onClose}>
      <RequireAuth action="actionCorrect">
        {done ? (
          <>
            <Notice kind="success">{t('correction.sent')}</Notice>
            <div className="actions"><button type="button" className="btn" onClick={onClose}>{t('common.close')}</button></div>
          </>
        ) : (
          <form onSubmit={submit} className="form">
            <Field label={t('correction.field')} htmlFor="corr-field">
              <select id="corr-field" value={field} onChange={(e) => setField(e.target.value as typeof field)}>
                {CORRECTION_FIELDS.map((f) => <option key={f} value={f}>{t(`correction.field_${f}`)}</option>)}
              </select>
            </Field>
            <Field label={t('correction.value')} htmlFor="corr-value" required>
              <textarea id="corr-value" rows={3} required minLength={2} maxLength={1500} value={value} onChange={(e) => setValue(e.target.value)} />
            </Field>
            <Field label={t('correction.source')} htmlFor="corr-source">
              <input id="corr-source" type="url" inputMode="url" placeholder="https://" value={source} onChange={(e) => setSource(e.target.value)} />
            </Field>
            {error && <Notice kind="error">{error}</Notice>}
            <div className="actions">
              <button type="button" className="btn btn--ghost" onClick={onClose}>{t('common.cancel')}</button>
              <button type="submit" className="btn" disabled={busy}>{t('correction.send')}</button>
            </div>
          </form>
        )}
      </RequireAuth>
    </Modal>
  );
}
