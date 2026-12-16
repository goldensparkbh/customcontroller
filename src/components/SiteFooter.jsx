import React from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../context/LangContext.jsx';
import { BRAND } from '../lib/brand.js';

function Icon({ name }) {
  const p = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (name === 'ig') return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".6" fill="currentColor" /></svg>;
  if (name === 'wa') return <svg {...p}><path d="M20 11.6A8.4 8.4 0 0 1 7.6 19L3.5 20.5 5 16.6A8.4 8.4 0 1 1 20 11.6Z" /><path d="M9 8.6c.3 2.7 2.7 5.1 5.4 5.4l1.2-1.2 1.8.9c-.3 1.2-1.3 1.9-2.5 1.8-3.6-.4-6.4-3.2-6.8-6.8-.1-1.2.6-2.2 1.8-2.5l.9 1.8L9 8.6Z" /></svg>;
  return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>;
}

export default function SiteFooter() {
  const { t } = useLang();
  const year = new Date().getFullYear();
  return (
    <footer className="cc-footer" role="contentinfo">
      <div className="cc-container">
        <div className="cc-footer__grid">
          <div className="cc-footer__brand">
            <img src={BRAND.logo} alt={BRAND.name} width="170" height="36" loading="lazy" />
            <p>{t('ccFooterTagline')}</p>
            <div className="cc-footer__social" aria-label={t('ccFooterFollow')}>
              <a href={BRAND.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><Icon name="ig" /></a>
              <a href={BRAND.whatsapp} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><Icon name="wa" /></a>
              <a href={`mailto:${BRAND.email}`} aria-label="Email"><Icon name="mail" /></a>
            </div>
          </div>
          <nav aria-label={t('ccFooterShop')}>
            <h3>{t('ccFooterShop')}</h3>
            <ul>
              <li><Link to="/configurator">{t('navCustomize')}</Link></li>
              <li><Link to="/artists">{t('ccNavReady')}</Link></li>
              <li><Link to="/cart">{t('ccCart')}</Link></li>
            </ul>
          </nav>
          <nav aria-label={t('ccFooterHelp')}>
            <h3>{t('ccFooterHelp')}</h3>
            <ul>
              <li><Link to="/trackorder">{t('ccNavTrack')}</Link></li>
              <li><Link to="/contact">{t('navContactUs')}</Link></li>
              <li><a href={BRAND.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>
            </ul>
          </nav>
          <nav aria-label={t('ccFooterLegal')}>
            <h3>{t('ccFooterLegal')}</h3>
            <ul>
              <li><Link to="/terms">{t('footerTerms')}</Link></li>
              <li><Link to="/privacy">{t('footerPrivacy')}</Link></li>
              <li><Link to="/returns">{t('footerReturns')}</Link></li>
            </ul>
          </nav>
        </div>
        <div className="cc-footer__bottom">
          <span>{t('ccFooterRights', { year })}</span>
          <div className="cc-paymarks" aria-label={t('ccFooterPay')}>
            <span className="cc-paymark">VISA</span>
            <span className="cc-paymark">Mastercard</span>
            <span className="cc-paymark">{t('ccFooterTap')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
