import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Globe, LogOut, Menu, Shield, X } from 'lucide-react';
import { LANGUAGES, setLanguage } from '../i18n';
import { useStore } from '../lib/store';
import { isConfigured } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { GitHubMark } from './ui';

export default function Header() {
  const { t, i18n } = useTranslation();
  const { session, profile, signIn, signOut, isAdmin, setDisplayName } = useStore();
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const location = useLocation();
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setAccount(false);
  }, [location.pathname]);

  useEffect(() => {
    if (profile) setName(profile.display_name);
  }, [profile]);

  useEffect(() => {
    if (!account) return;
    const close = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccount(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [account]);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await setDisplayName(name.trim());
      setMsg(t('auth.saved'));
    } catch (err) {
      setMsg(friendlyError(err, t).message);
    }
  }

  const links = [
    ['/', 'nav.explore'],
    ['/discover', 'nav.discover'],
    ['/remote', 'nav.remote'],
    ['/community', 'nav.community'],
    ['/missing', 'nav.missing'],
    ['/contribute', 'nav.contribute'],
  ] as const;

  return (
    <header className="header">
      <a href="#main" className="skip-link">{t('app.skip')}</a>
      <div className="header__inner">
        <a href="#/" className="brand" aria-label="LocalLink">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#0f766e" /><circle cx="11" cy="16" r="5" fill="none" stroke="#fff" strokeWidth="2.5" /><circle cx="21" cy="16" r="5" fill="none" stroke="#fff" strokeWidth="2.5" /></svg>
          <span>LocalLink</span>
        </a>
        <nav className={`nav${open ? ' nav--open' : ''}`} aria-label="Main">
          {links.map(([to, key]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'nav__link nav__link--active' : 'nav__link')}>
              {t(key)}
            </NavLink>
          ))}
          <NavLink to="/about" className={({ isActive }) => (isActive ? 'nav__link nav__link--active nav__link--minor' : 'nav__link nav__link--minor')}>
            {t('nav.about')}
          </NavLink>
        </nav>
        <div className="header__right">
          <label className="lang">
            <Globe size={16} aria-hidden />
            <span className="sr-only">{t('nav.language')}</span>
            <select value={i18n.language} onChange={(e) => void setLanguage(e.target.value)} aria-label={t('nav.language')}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </label>
          {isConfigured && !session && (
            <button type="button" className="btn btn--small btn--dark" onClick={() => void signIn()}>
              <GitHubMark size={14} /> <span className="hide-sm">{t('auth.signIn')}</span>
            </button>
          )}
          {session && (
            <div className="account" ref={accountRef}>
              <button type="button" className="avatar" aria-expanded={account} onClick={() => setAccount((v) => !v)} title={profile?.display_name}>
                {(profile?.display_name ?? '?').slice(0, 1).toUpperCase()}
              </button>
              {account && (
                <div className="account__menu" role="menu">
                  <p className="small muted">{t('auth.signedInAs', { name: profile?.display_name ?? '' })}</p>
                  <form onSubmit={saveName} className="form form--tight">
                    <label htmlFor="display-name" className="small">{t('auth.displayName')}</label>
                    <div className="search-row">
                      <input id="display-name" value={name} onChange={(e) => setName(e.target.value)} minLength={1} maxLength={40} required />
                      <button type="submit" className="btn btn--small">{t('auth.save')}</button>
                    </div>
                    <p className="hint">{msg ?? t('auth.displayNameHelp')}</p>
                  </form>
                  {isAdmin && (
                    <a className="menu-item" href="#/admin"><Shield size={15} /> {t('nav.admin')}</a>
                  )}
                  <button type="button" className="menu-item" onClick={() => void signOut()}><LogOut size={15} className="flip-rtl" /> {t('auth.signOut')}</button>
                </div>
              )}
            </div>
          )}
          <button type="button" className="icon-btn menu-btn" aria-expanded={open} aria-label={t('nav.menu')} onClick={() => setOpen((v) => !v)}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}
