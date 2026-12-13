import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useStore } from '../lib/store';
import { isConfigured } from '../lib/supabase';
import { formatDate } from '../lib/format';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} onCancel={onClose} aria-labelledby="modal-title">
      <div className="modal__head">
        <h2 id="modal-title">{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
          <X size={18} />
        </button>
      </div>
      <div className="modal__body">{children}</div>
    </dialog>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'success'; children: ReactNode }) {
  return (
    <div className={`notice notice--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Shows children only for signed-in visitors who may post; otherwise explains what is needed. */
export function RequireAuth({ action, children }: { action: string; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { session, signIn, suspendedUntil } = useStore();
  if (!isConfigured) return <p className="muted small">{t('auth.notConfigured')}</p>;
  if (!session)
    return (
      <div className="auth-gate">
        <p>{t('auth.needed', { action: t(`auth.${action}`) })}</p>
        <button type="button" className="btn btn--secondary" onClick={() => void signIn()}>
          <GitHubMark /> {t('auth.signIn')}
        </button>
      </div>
    );
  if (suspendedUntil) return <Notice kind="warn">{t('auth.suspended', { date: formatDate(suspendedUntil, i18n.language) })}</Notice>;
  return <>{children}</>;
}

export function GitHubMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export function Field({ label, hint, required, children, htmlFor }: { label: string; hint?: string; required?: boolean; children: ReactNode; htmlFor?: string }) {
  const { t } = useTranslation();
  return (
    <div className="field">
      <label htmlFor={htmlFor}>
        {label}
        {required && <span className="req" aria-label={t('contribute.required')}> *</span>}
      </label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}
