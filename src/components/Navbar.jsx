import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { adminMe } from '../services/backendApi.js';
import { readCartCount } from '../utils/shopCart.js';
import { useCurrency } from '../context/CurrencyContext.jsx';
import { useLang } from '../context/LangContext.jsx';
import { CURRENCIES } from '../lib/currencies.js';
import { BRAND } from '../lib/brand.js';
import Flag from './Flag.jsx';

const NAV_ITEMS = [
  { to: '/', key: 'navHome', end: true },
  { to: '/configurator', key: 'navCustomize' },
  { to: '/artists', key: 'ccNavReady' },
  { to: '/contact', key: 'navContactUs' },
];

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 3.5h2.6l2.3 11a2 2 0 0 0 2 1.6h8.1a2 2 0 0 0 1.9-1.5l1.6-6.9H6" />
      <circle cx="10" cy="20" r="1.4" /><circle cx="17.5" cy="20" r="1.4" />
    </svg>
  );
}

export function CurrencyPill({ className = '' }) {
  const { currency, setCurrency, ratesLoading } = useCurrency();
  const { t } = useLang();
  return (
    <label className={`cc-pill cc-currency ${className}`}>
      <Flag code={currency} />
      <span>{currency}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ width: 14, height: 14, opacity: 0.7 }}><path d="m6 9 6 6 6-6" /></svg>
      <select
        aria-label={t('ccCurrency')}
        value={currency}
        disabled={ratesLoading}
        onChange={(e) => setCurrency(e.target.value)}
      >
        {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
      </select>
    </label>
  );
}

const Navbar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, lang, toggleLang } = useLang();
  const [isAdmin, setIsAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  const [cartCount, setCartCount] = useState(readCartCount);

  useEffect(() => {
    let alive = true;
    adminMe().then((j) => { if (alive) setIsAdmin(Boolean(j && j.ok && j.email)); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    setOpen(false);
    setCartCount(readCartCount());
  }, [location.pathname]);

  useEffect(() => {
    const sync = () => setCartCount(readCartCount());
    window.addEventListener('ez-cart-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('ez-cart-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to));

  return (
    <>
      <a className="cc-skip" href="#cc-main">{t('ccSkip')}</a>
      <header className="cc-nav">
        <div className="cc-nav__inner">
          <Link to="/" className="cc-nav__logo" aria-label={BRAND.name}>
            <img src={BRAND.logo} alt={BRAND.name} width="161" height="34" />
          </Link>

          <nav className="cc-nav__links" aria-label="Main">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={Boolean(item.end)} className={`cc-nav__link${isActive(item) ? ' is-active' : ''}`}>
                {t(item.key)}
              </NavLink>
            ))}
          </nav>

          <div className="cc-nav__actions">
            <CurrencyPill className="cc-hide-sm" />
            <button type="button" className="cc-pill cc-hide-sm" onClick={toggleLang} aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}>
              <GlobeIcon />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
            {isAdmin && (
              <button type="button" className="cc-pill cc-hide-sm" onClick={() => navigate('/pos')}>POS</button>
            )}
            <Link to="/cart" className="cc-pill cc-cart-btn" aria-label={`${t('ccCart')} (${cartCount})`}>
              <CartIcon />
              {cartCount > 0 && <span key={cartCount} className="cc-cart-badge">{cartCount}</span>}
            </Link>
            <button
              type="button"
              className="cc-pill cc-burger"
              aria-label={t('ccMenu')}
              aria-expanded={open}
              aria-controls="cc-drawer"
              onClick={() => setOpen((v) => !v)}
            >
              <span />
            </button>
          </div>
        </div>
      </header>

      <div id="cc-drawer" className={`cc-drawer${open ? ' is-open' : ''}`} aria-hidden={!open}>
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={Boolean(item.end)} className={isActive(item) ? 'is-active' : ''} tabIndex={open ? 0 : -1}>
            {t(item.key)}
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" style={{ transform: lang === 'ar' ? 'scaleX(-1)' : 'none' }} aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </NavLink>
        ))}
        <NavLink to="/trackorder" tabIndex={open ? 0 : -1}>{t('ccNavTrack')}</NavLink>
        <div className="cc-drawer__row">
          <CurrencyPill />
          <button type="button" className="cc-pill" onClick={toggleLang} tabIndex={open ? 0 : -1}>
            <GlobeIcon />
            <span>{t('ccLangLabel')}</span>
          </button>
        </div>
      </div>
    </>
  );
};

export default Navbar;
