import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { fetchConfiguratorCatalog } from '../services/backendApi.js';
import { bootstrapGeoPreferences } from '../lib/geoPreferences.js';
import { useCurrency } from '../context/CurrencyContext.jsx';
import { useLang } from '../context/LangContext.jsx';
import { useShopSettings } from '../lib/shopSettings.js';
import { useSeo } from '../lib/seo.js';
import Controller3D from '../components/Controller3D.jsx';
import { normalizeCatalog, partLabel, optionLabel, priceOf, isOut } from './configurator/catalog.js';
import { useConfigurator, buildCartItem, renderPreviewJpeg, BASE_FRONT } from './configurator/useConfigurator.js';
import { LOOKS, HOTSPOTS, buildLook, surpriseBuild, entryHex } from './configurator/looks.js';
import './configurator/configurator.css';

/* ---------------- small pieces ---------------- */

function Icon({ name, ...rest }) {
  const p = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...rest };
  switch (name) {
    case 'flip': return <svg {...p}><path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6" /><path d="M17.5 2.8v3.9h-3.9M6.5 21.2v-3.9h3.9" /></svg>;
    case 'reset': return <svg {...p}><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" /><path d="M3.5 4v4.5H8" /></svg>;
    case 'cart': return <svg {...p}><path d="M2.5 3.5h2.6l2.3 11a2 2 0 0 0 2 1.6h8.1a2 2 0 0 0 1.9-1.5l1.6-6.9H6" /><circle cx="10" cy="20" r="1.4" /><circle cx="17.5" cy="20" r="1.4" /></svg>;
    case 'chev': return <svg {...p}><path d="m9 6 6 6-6 6" /></svg>;
    case 'back': return <svg {...p}><path d="m15 6-6 6 6 6" /></svg>;
    case 'check': return <svg {...p}><path d="m5 12.5 4.2 4.2L19 7" /></svg>;
    case 'info': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6v.1" /></svg>;
    case 'truck': return <svg {...p}><path d="M3 6.5h11v9H3zM14 9.5h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.7" /><circle cx="17" cy="17.5" r="1.7" /></svg>;
    case 'share': return <svg {...p}><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></svg>;
    case 'none': return <svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="m6 18 12-12" /></svg>;
    case 'x': return <svg {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>;
    case 'dice': return <svg {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" /><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" /><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" /><circle cx="8.5" cy="15.5" r="1.1" fill="currentColor" /><circle cx="12" cy="12" r="1.1" fill="currentColor" /></svg>;
    case 'undo': return <svg {...p}><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>;
    case 'redo': return <svg {...p}><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>;
    case 'list': return <svg {...p}><path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle cx="4.5" cy="6.5" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="17.5" r="1" fill="currentColor" /></svg>;
    case 'palette': return <svg {...p}><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.8 1.9-1.7 0-1.3-1.2-1.6-1.2-2.8 0-1 .8-1.6 1.8-1.6h2.1a3.9 3.9 0 0 0 3.9-3.9c0-3.9-3.8-7-8.5-7z" /><circle cx="7.8" cy="11.5" r="1.1" fill="currentColor" /><circle cx="10.5" cy="7.6" r="1.1" fill="currentColor" /><circle cx="15" cy="8" r="1.1" fill="currentColor" /></svg>;
    case 'plus': return <svg {...p}><path d="M12 5v14M5 12h14" /></svg>;
    default: return null;
  }
}

function hexLuma(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

const preloaded = new Set();
function preload(srcs) {
  const run = () => srcs.forEach((src) => {
    if (!src || preloaded.has(src)) return;
    preloaded.add(src);
    const i = new Image(); i.decoding = 'async'; i.src = src;
  });
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 1500 }); else window.setTimeout(run, 200);
}

/* Keep the last fully loaded stack on screen until every image of the new one is ready,
   so a theme or a textured shell swaps in one clean step instead of half-loaded. */
const loadedSrc = new Set();
function loadImg(src) {
  if (!src || loadedSrc.has(src)) return Promise.resolve();
  return new Promise((resolve) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => { (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => { loadedSrc.add(src); resolve(); }); };
    i.onerror = () => { loadedSrc.add(src); resolve(); };
    i.src = src;
  });
}
function useSettledLayers(list) {
  const [shown, setShown] = useState(list);
  const [loading, setLoading] = useState(false);
  const key = list.map((l) => `${l.src}@${l.zIndex}`).join('|');
  const latest = useRef(list);
  latest.current = list;
  useEffect(() => {
    let alive = true;
    const pending = latest.current.filter((l) => !loadedSrc.has(l.src));
    if (!pending.length) { setShown(latest.current); setLoading(false); return undefined; }
    setLoading(true);
    const done = () => { if (alive) { setShown(latest.current); setLoading(false); } };
    const timer = window.setTimeout(done, 7000);
    Promise.all(pending.map((l) => loadImg(l.src))).then(() => { window.clearTimeout(timer); done(); });
    return () => { alive = false; window.clearTimeout(timer); };
  }, [key]);
  return [shown, loading];
}

const buzz = () => { try { navigator.vibrate?.(8); } catch { /* not supported */ } };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* total that counts to its new value instead of jumping */
function AnimatedMoney({ value, format }) {
  const [shown, setShown] = useState(value);
  const cur = useRef(value);
  useEffect(() => {
    const a = cur.current; const b = value;
    if (a === b || reducedMotion()) { cur.current = b; setShown(b); return undefined; }
    const start = performance.now();
    let raf = 0;
    const step = (now) => {
      const k = Math.min(1, (now - start) / 480);
      const v = a + (b - a) * (1 - (1 - k) ** 3);
      cur.current = v; setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(Math.round(shown * 1000) / 1000)}</>;
}

/* fly a picture of the build into the navbar cart */
function flyToCart(src) {
  const from = document.querySelector('.cfg-c3d')?.getBoundingClientRect();
  const target = Array.from(document.querySelectorAll('.cc-cart-btn')).find((el) => el.getBoundingClientRect().width > 0);
  const to = target?.getBoundingClientRect();
  if (!from || !to || reducedMotion() || !Element.prototype.animate) return Promise.resolve();
  const img = document.createElement('img');
  img.src = src; img.alt = ''; img.className = 'cfg-fly';
  Object.assign(img.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.appendChild(img);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const anim = img.animate([
    { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 70}px) scale(.42) rotate(-8deg)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(.05) rotate(-20deg)`, opacity: 0.3 },
  ], { duration: 850, easing: 'cubic-bezier(.55,0,.25,1)' });
  return anim.finished.then(() => img.remove(), () => img.remove());
}

/* ---------------- main page ---------------- */

const ConfiguratorPage = () => {
  const location = useLocation();
  const ownControllerMode = location.pathname.startsWith('/configurator/own-controller');
  const localMode = location.pathname === '/local';
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { bootstrapGeoPreferences({ force: true }).catch(() => {}); }, []);

  useEffect(() => {
    let alive = true;
    fetchConfiguratorCatalog()
      .then((j) => { if (alive) setRaw(j); })
      .catch((e) => { if (alive) setError(String(e.message || e)); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    document.body.classList.add('cc-cfg-active');
    return () => document.body.classList.remove('cc-cfg-active');
  }, []);

  const cat = useMemo(() => (raw ? normalizeCatalog(raw, { ownControllerMode }) : null), [raw, ownControllerMode]);

  if (error) return <div className="cc-loader"><p>{error}</p></div>;
  if (!cat) return <div className="cc-loader" role="status"><div className="cc-loader__ring" /></div>;
  return <Configurator cat={cat} ownControllerMode={ownControllerMode} localMode={localMode} />;
};

function Configurator({ cat, ownControllerMode, localMode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, lang } = useLang();
  const { formatFromBhd } = useCurrency();
  const shop = useShopSettings();
  const sharedBuild = useMemo(() => new URLSearchParams(location.search).get('build'), [location.search]);
  const storageKey = ownControllerMode ? 'ps5ConfigOwn' : 'ps5Config';
  const cfg = useConfigurator(cat, { storageKey, sharedBuild });
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [staffOpen, setStaffOpen] = useState(false);
  const [showBaseNote, setShowBaseNote] = useState(() => sessionStorage.getItem('cc_base_note') !== '0');
  const [specsOpen, setSpecsOpen] = useState(false);
  const [added, setAdded] = useState(null);
  const stageRef = useRef(null);
  const money = useCallback((bhd) => formatFromBhd(bhd), [formatFromBhd]);
  const [frontShown, frontLoading] = useSettledLayers(cfg.layers.front);
  const [backShown, backLoading] = useSettledLayers(cfg.layers.back);
  const layersLoading = cfg.side === 'back' ? backLoading : frontLoading;
  const preloadLook = useCallback((colors) => {
    Object.entries(colors).forEach(([pid, id]) => {
      const e = cat.partsById[pid]?.colors.find((c) => c.id === id);
      if (e) { loadImg(e.image); loadImg(e.secondImage); }
    });
  }, [cat.partsById]);

  // the parts a customer can change, for the "x of y" progress
  const customizable = useMemo(() => cat.parts.filter((p) => !p.isPremade && p.colors.length), [cat.parts]);
  const doneCount = useMemo(() => customizable.filter((p) => {
    const sel = cfg.selection.find((x) => x.part.id === p.id);
    return sel && (sel.color || sel.options.some((o) => o.key !== 'standard'));
  }).length, [customizable, cfg.selection]);
  const premadeOn = cfg.selection.some((x) => x.part.isPremade && x.options.length);

  const applyLook = useCallback((colors, name) => {
    const options = {};
    cat.parts.forEach((p) => { options[p.id] = p.isPremade ? [] : (cfg.optionsByPart[p.id] || []); });
    cfg.applyBuild({ colors, options });
    cfg.setSide('front');
    stageRef.current?.spin?.();
    buzz();
    if (name) setToast({ text: t('ccCfgLookApplied', { name }) });
  }, [cat.parts, cfg, t]);
  const surprise = useCallback(() => {
    applyLook(surpriseBuild(cat));
    setToast({ text: t('ccCfgSurprised'), ms: 3200 });
  }, [applyLook, cat, t]);

  // keyboard: Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z or Ctrl+Y redo, F flips
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.target?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) cfg.redo(); else cfg.undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); cfg.redo(); }
      else if (!mod && !e.altKey && e.key.toLowerCase() === 'f') cfg.setSide(cfg.side === 'back' ? 'front' : 'back');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cfg]);

  useSeo({
    title: lang === 'ar' ? 'صمّم ذراع PS5 الخاصة فيك' : 'Design your custom PS5 controller',
    description: lang === 'ar'
      ? `اختر الهيكل والأزرار والأنالوج والتريقرات وشوف ذراعك مباشرة. السعر الأساسي ${cat.basePrice} د.ب.`
      : `Pick shells, buttons, TMR sticks and triggers and preview your PS5 controller live. Base price ${cat.basePrice} BHD.`,
    path: '/configurator',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Custom PS5 DualSense Controller',
      brand: { '@type': 'Brand', name: 'Custom Controller' },
      image: 'https://customcontroller.co/assets/controller.webp',
      description: 'Build-to-order PS5 controller with custom shells, buttons, TMR analog sticks and triggers.',
      offers: { '@type': 'Offer', priceCurrency: 'BHD', price: String(cat.basePrice || shop.basePrice), availability: 'https://schema.org/InStock', url: 'https://customcontroller.co/configurator' },
    },
  }, [lang, cat.basePrice]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const on = () => setIsMobile(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  // mobile always has a part open; desktop starts on the parts grid like the mockup
  useEffect(() => {
    if (isMobile && !cfg.selectedPartId && cat.parts[0]) cfg.setSelectedPartId(cat.parts[0].id);
  }, [isMobile, cfg, cat.parts]);

  // warm up the selected part's overlays so swaps are instant
  useEffect(() => {
    const p = cat.partsById[cfg.selectedPartId];
    if (!p) return;
    preload([...p.colors, ...p.options].flatMap((e) => [e.image, e.secondImage, e.icon]).filter(Boolean));
  }, [cfg.selectedPartId, cat.partsById]);

  useEffect(() => { preload(cat.parts.map((p) => p.icon)); }, [cat.parts]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(null), toast.ms || 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const baseOut = cat.baseQty !== null && cat.baseQty <= 0;
  const freeLeft = Math.max(0, shop.freeShippingThreshold - cfg.totals.total);
  const freePct = shop.freeShippingThreshold > 0 ? Math.min(100, (cfg.totals.total / shop.freeShippingThreshold) * 100) : 100;

  const selectedPart = cat.partsById[cfg.selectedPartId] || null;
  const partIndex = selectedPart ? cat.parts.findIndex((p) => p.id === selectedPart.id) : -1;
  const goNext = () => {
    const next = cat.parts[partIndex + 1];
    if (next) cfg.selectPart(next.id); else cfg.setSelectedPartId(isMobile ? cat.parts[0].id : null);
  };

  const names = {
    ar: (window.__EZ_I18N__?.ar?.productName) || 'متحكم PS5 مخصّص',
    en: (window.__EZ_I18N__?.en?.productName) || 'Custom PS5 Controller',
  };

  const track = (event, payload) => {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', event, payload);
      if (typeof window.fbq === 'function' && event === 'add_to_cart') window.fbq('track', 'AddToCart', { value: payload.value, currency: 'BHD' });
    } catch { /* analytics must never break checkout */ }
  };

  const withPreviews = async (item) => {
    const timeout = (ms) => new Promise((r) => setTimeout(() => r(''), ms));
    const [f, b] = await Promise.all([
      Promise.race([renderPreviewJpeg(item.previewFrontLayers), timeout(3500)]),
      Promise.race([renderPreviewJpeg(item.previewBackLayers), timeout(3500)]),
    ]);
    return { ...item, previewFront: f || '', previewBack: b || '' };
  };

  const addToCart = async () => {
    if (baseOut) { setToast({ text: t('ccCfgOutOfStockBase') }); return; }
    if (!cfg.hasCustomization) { setToast({ text: t('alertNone') }); return; }
    if (ownControllerMode) { setStaffOpen(true); return; }
    setBusy(true);
    let item = buildCartItem({ ...cfg, names: { ...names, current: names[lang] }, ownControllerMode, localMode });
    item = await withPreviews(item);
    try {
      const cart = JSON.parse(localStorage.getItem('ezCart') || '[]');
      cart.push(item);
      try {
        localStorage.setItem('ezCart', JSON.stringify(cart));
      } catch {
        cart[cart.length - 1] = { ...item, previewFront: '', previewBack: '' };
        localStorage.setItem('ezCart', JSON.stringify(cart));
      }
      track('add_to_cart', { currency: 'BHD', value: item.total, items: [{ item_name: names.en, price: item.total, quantity: 1 }] });
      await flyToCart(item.previewFront || BASE_FRONT);
      window.dispatchEvent(new Event('ez-cart-change'));
      buzz();
      setAdded({ item, count: cart.reduce((n, it) => n + (Number(it.quantity) || 1), 0), front: frontShown, back: backShown });
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/configurator?build=${cfg.shareCode}`;
    try {
      if (navigator.share && isMobile) { await navigator.share({ title: 'Custom Controller', url }); return; }
      await navigator.clipboard.writeText(url);
      setToast({ text: t('ccCfgCopied') });
    } catch { /* user cancelled */ }
  };

  const faceImgs = (list) => list.map((l) => (
    <img key={`${l.key}-${l.src}`} src={l.src} alt="" style={{ zIndex: l.zIndex }} className="cfg-layer" draggable="false" decoding="async" />
  ));

  const hotspots = (list) => (premadeOn ? null : list.filter((h) => cat.partsById[h.part]).map((h) => {
    const part = cat.partsById[h.part];
    return (
      <button
        key={h.part}
        type="button"
        data-no-drag=""
        className={`cfg-hot${cfg.selectedPartId === h.part ? ' is-active' : ''}${h.x > 60 ? ' is-end' : ''}`}
        style={{ left: `${h.x}%`, top: `${h.y}%` }}
        onClick={() => { cfg.selectPart(h.part); buzz(); }}
        aria-label={partLabel(part, lang)}
      >
        <span className="cfg-hot__label">{partLabel(part, lang)}</span>
      </button>
    );
  }));

  const stage = (
    <section className="cfg-stage" aria-label={t('ccCfgTitle')}>
      <span className={`cfg-loading${layersLoading ? ' is-on' : ''}`} role="status" aria-hidden={!layersLoading}><span /></span>
      <Controller3D
        ref={stageRef}
        className="cfg-c3d"
        front={<>{faceImgs(frontShown)}{hotspots(HOTSPOTS.front)}</>}
        back={<>{faceImgs(backShown)}{hotspots(HOTSPOTS.back)}</>}
        silhouette={BASE_FRONT}
        flipped={cfg.side === 'back'}
        onFlipChange={(isBack) => cfg.setSide(isBack ? 'back' : 'front')}
        float={!isMobile}
        ariaLabel={cfg.side === 'back' ? t('ccCfgBack') : t('ccCfgFront')}
      />
      <div className="cfg-stage__tools">
        <button type="button" className="cfg-flip" onClick={() => cfg.setSide(cfg.side === 'back' ? 'front' : 'back')}>
          <Icon name="flip" />
          <span>{t('ccCfgFlip')}</span>
        </button>
        <button type="button" className="cfg-flip cfg-surprise" onClick={surprise}>
          <Icon name="dice" />
          <span>{t('ccCfgSurprise')}</span>
        </button>
        <span className="cfg-history">
          <button type="button" className="cfg-icon-btn" onClick={cfg.undo} disabled={!cfg.canUndo} aria-label={t('ccCfgUndo')} title={`${t('ccCfgUndo')} (Ctrl+Z)`}><Icon name="undo" /></button>
          <button type="button" className="cfg-icon-btn" onClick={cfg.redo} disabled={!cfg.canRedo} aria-label={t('ccCfgRedo')} title={t('ccCfgRedo')}><Icon name="redo" /></button>
        </span>
      </div>
      {!isMobile && <span className="cfg-hint">{premadeOn ? t('ccCfgDragHint') : t('ccCfgTapHint')}</span>}
    </section>
  );

  const summaryBar = (
    <div className="cfg-bar">
      <button type="button" className="cfg-bar__total" onClick={() => setSpecsOpen(true)} aria-haspopup="dialog">
        <span className="cfg-bar__label">
          {t('ccCfgTotal')}
          <span className="cfg-ring" style={{ '--p': customizable.length ? doneCount / customizable.length : 0 }} aria-hidden="true" />
          <span className="cfg-bar__prog">{t('ccCfgProgress', { done: doneCount, all: customizable.length })}</span>
        </span>
        <span className="cfg-bar__amount"><AnimatedMoney value={cfg.totals.total} format={money} /></span>
        <span className="cc-visually-hidden" aria-live="polite">{money(cfg.totals.total)}</span>
        {cfg.totals.saved > 0 && <span className="cfg-bar__saved">{t('ccCfgSave', { amount: money(cfg.totals.saved) })}</span>}
      </button>
      <button type="button" className="cfg-bar__reset cfg-bar__specs" onClick={() => setSpecsOpen(true)} aria-label={t('ccCfgSpecs')}>
        <Icon name="list" /><span>{t('ccCfgSpecs')}</span>
      </button>
      <button type="button" className="cfg-bar__reset" onClick={cfg.resetAll} aria-label={t('ccCfgReset')}>
        <Icon name="reset" /><span>{t('ccCfgReset')}</span>
      </button>
      <button type="button" className="cc-btn cc-btn--blue cfg-bar__add" onClick={addToCart} disabled={busy || baseOut}>
        <Icon name="cart" />
        <span>{busy ? t('ccCfgAdding') : (ownControllerMode ? t('inStorePlaceOrder') : t('ccCfgAdd'))}</span>
      </button>
    </div>
  );

  return (
    <div className={`cfg ${isMobile ? 'cfg--mobile' : ''}`} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <h1 className="cc-visually-hidden">{t('ccCfgTitle')}</h1>
      <div className="cfg__left">
        {stage}
        {!isMobile && summaryBar}
      </div>

      <div className="cfg__right">
        {(showBaseNote || ownControllerMode) && (
          <div className="cc-note cfg-base-note">
            <Icon name="info" />
            <span>{ownControllerMode ? t('ccCfgOwnController') : t('ccBaseDisclaimer', { price: money(cat.baseOriginalPrice || shop.basePrice) })}</span>
            {!ownControllerMode && (
              <button type="button" className="cfg-note-x" aria-label="×" onClick={() => { setShowBaseNote(false); sessionStorage.setItem('cc_base_note', '0'); }}>
                <Icon name="x" />
              </button>
            )}
          </div>
        )}

        {isMobile && (
          <PartChips parts={cat.parts} cfg={cfg} lang={lang} t={t} />
        )}

        {cfg.selectedPartId === '__looks' ? (
          <LooksPanel
            t={t}
            lang={lang}
            isMobile={isMobile}
            onBack={() => cfg.setSelectedPartId(null)}
            onSurprise={surprise}
            onApply={(look) => applyLook(buildLook(look, cat), lang === 'ar' ? look.ar : look.en)}
            onPeek={(look) => preloadLook(buildLook(look, cat))}
          />
        ) : selectedPart ? (
          <OptionPanel
            key={selectedPart.id}
            part={selectedPart}
            cfg={cfg}
            lang={lang}
            t={t}
            money={money}
            isMobile={isMobile}
            onBack={() => cfg.setSelectedPartId(null)}
            onNext={goNext}
            isLast={partIndex === cat.parts.length - 1}
          />
        ) : (
          <PartsGrid parts={cat.parts} cfg={cfg} lang={lang} t={t} onLooks={() => cfg.setSelectedPartId('__looks')} />
        )}

        <div className="cfg-extras">
          {!ownControllerMode && !localMode && (
            <div className={`cc-note ${freeLeft <= 0 ? 'cc-note--green' : ''}`}>
              <Icon name="truck" />
              <div style={{ flex: 1 }}>
                <div>{freeLeft <= 0 ? t('ccFreeShipUnlocked') : t('ccFreeShipDisclaimer', { threshold: money(shop.freeShippingThreshold) })}</div>
                {freeLeft > 0 && <div className="cc-progress" aria-hidden="true"><span style={{ width: `${freePct}%` }} /></div>}
              </div>
            </div>
          )}
          <button type="button" className="cfg-share" onClick={share}>
            <Icon name="share" /> {t('ccCfgShare')}
          </button>
        </div>
      </div>

      {isMobile && summaryBar}

      {toast && <div className="cc-toast" role="status">{toast.text}</div>}
      {specsOpen && (
        <SpecSheet
          cfg={cfg}
          cat={cat}
          lang={lang}
          t={t}
          money={money}
          onClose={() => setSpecsOpen(false)}
          onEdit={(id) => { setSpecsOpen(false); cfg.selectPart(id); }}
        />
      )}
      {added && (
        <AddedDrawer
          added={added}
          t={t}
          money={money}
          onClose={() => setAdded(null)}
          onCheckout={() => navigate('/checkout')}
          onCart={() => navigate('/cart')}
          onAnother={() => { setAdded(null); cfg.resetAll(); cfg.setSelectedPartId(isMobile ? cat.parts[0]?.id : null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
        />
      )}
      {staffOpen && (
        <StaffModal
          t={t}
          onClose={() => setStaffOpen(false)}
          onDone={() => { setStaffOpen(false); cfg.resetAll(); setToast({ text: t('inStoreOrderPlaced'), ms: 4000 }); }}
          buildItem={() => withPreviews(buildCartItem({ ...cfg, names: { ...names, current: names[lang] }, ownControllerMode, localMode }))}
        />
      )}
    </div>
  );
}

/* ---------------- parts grid (desktop) ---------------- */

function currentSummary(part, cfg, lang, t) {
  const sel = cfg.selection.find((s) => s.part.id === part.id);
  if (!sel) return { label: t('ccCfgNone'), hex: null };
  if (sel.color) return { label: optionLabel(sel.color, lang), hex: sel.color.hex, icon: sel.color.isCustom ? sel.color.icon : null };
  if (sel.options.length) {
    const names = sel.options.map((o) => optionLabel(o, lang));
    return { label: names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0], img: sel.options[0].icon };
  }
  return { label: t('ccCfgNone'), hex: null };
}

function LookThumb({ dots }) {
  const [main, accent, third] = dots;
  return (
    <svg className="cfg-look__thumb" viewBox="0 0 64 40" aria-hidden="true">
      <path d="M14 3h36c6 0 9 4 11 10l3 17c1 6-5 9-9 5l-7-7H16l-7 7c-4 4-10 1-9-5l3-17C5 7 8 3 14 3z" fill={main} stroke="rgba(255,255,255,.22)" strokeWidth=".8" />
      <path d="M20 23h24l3 5H17z" fill={third} opacity=".9" />
      <path d="M23 3h18v8.5c0 1.2-1 2-2.2 2H25.2c-1.2 0-2.2-.8-2.2-2z" fill={third} stroke="rgba(0,0,0,.25)" strokeWidth=".6" />
      <circle cx="24.5" cy="19" r="3.4" fill={accent} /><circle cx="39.5" cy="19" r="3.4" fill={accent} />
      <circle cx="50" cy="9.5" r="1.7" fill={accent} /><circle cx="54" cy="13" r="1.7" fill={accent} /><circle cx="46" cy="13" r="1.7" fill={accent} /><circle cx="50" cy="16.5" r="1.7" fill={accent} />
      <path d="M12 11h4v-3h3v3h4v3h-4v3h-3v-3h-4z" fill={accent} />
    </svg>
  );
}

function LooksPanel({ t, lang, isMobile, onBack, onSurprise, onApply, onPeek }) {
  return (
    <section className="cfg-panel cfg-looks" aria-labelledby="cfg-looks-title">
      <header className="cfg-panel__head">
        {!isMobile && (
          <button type="button" className="cfg-panel__back" onClick={onBack} aria-label={t('ccCfgBackToParts')}>
            <Icon name="back" />
          </button>
        )}
        <span className="cfg-panel__icon cfg-panel__icon--looks"><Icon name="palette" /></span>
        <div>
          <h2 id="cfg-looks-title">{t('ccCfgLooks')}</h2>
          <p>{t('ccCfgLooksSub')}</p>
        </div>
      </header>
      <div className="cfg-panel__body">
        <div className="cfg-looks__grid">
          <button type="button" className="cfg-look cfg-look--surprise" onClick={onSurprise}>
            <span className="cfg-look__dice"><Icon name="dice" /></span>
            <span className="cfg-look__name">{t('ccCfgSurprise')}</span>
          </button>
          {LOOKS.map((l, i) => (
            <button key={l.id} type="button" className="cfg-look" style={{ '--i': i, '--look': l.dots[0], '--look2': l.dots[1] }} onPointerEnter={() => onPeek(l)} onPointerDown={() => onPeek(l)} onClick={() => onApply(l)}>
              <LookThumb dots={l.dots} />
              <span className="cfg-look__name">{lang === 'ar' ? l.ar : l.en}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function PartsGrid({ parts, cfg, lang, t, onLooks }) {
  return (
    <div className="cfg-grid" role="list">
      <button type="button" role="listitem" className="cfg-tile cfg-tile--looks" onClick={onLooks}>
        <span className="cfg-tile__looks">
          {LOOKS.slice(0, 4).map((l) => <LookThumb key={l.id} dots={l.dots} />)}
        </span>
        <span className="cfg-tile__body">
          <span className="cfg-tile__title">{t('ccCfgLooks')}</span>
          <span className="cfg-tile__value"><span>{t('ccCfgLooksSub')}</span></span>
        </span>
        <Icon name="chev" className="cfg-tile__chev" />
      </button>
      {parts.map((p, i) => {
        const s = currentSummary(p, cfg, lang, t);
        const changed = s.label !== t('ccCfgNone');
        return (
          <button
            key={p.id}
            type="button"
            role="listitem"
            className={`cfg-tile${changed ? ' is-set' : ''}`}
            style={{ '--i': i }}
            onClick={() => cfg.selectPart(p.id)}
          >
            <span className="cfg-tile__icon">{p.icon ? <img src={p.icon} alt="" loading="lazy" decoding="async" /> : null}</span>
            <span className="cfg-tile__body">
              <span className="cfg-tile__title">{partLabel(p, lang)}</span>
              <span className="cfg-tile__value">
                <span className="cfg-dot" style={s.hex ? { background: s.hex } : (s.img ? { backgroundImage: `url("${s.img}")` } : undefined)} data-empty={!s.hex && !s.img} />
                <span>{s.label}</span>
              </span>
            </span>
            <Icon name="chev" className="cfg-tile__chev" />
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- parts chips (mobile) ---------------- */

function PartChips({ parts, cfg, lang, t }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current?.querySelector('.is-active');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [cfg.selectedPartId]);
  return (
    <div className="cfg-chips" ref={ref} role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={cfg.selectedPartId === '__looks'}
        className={`cfg-chip cfg-chip--looks${cfg.selectedPartId === '__looks' ? ' is-active' : ''}`}
        onClick={() => cfg.setSelectedPartId('__looks')}
      >
        <Icon name="palette" />
        <span>{t('ccCfgLooks')}</span>
      </button>
      {parts.map((p) => {
        const sel = cfg.selection.find((s) => s.part.id === p.id);
        const set = sel && (sel.color || sel.options.length);
        return (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={cfg.selectedPartId === p.id}
            className={`cfg-chip${cfg.selectedPartId === p.id ? ' is-active' : ''}${set ? ' is-set' : ''}`}
            onClick={() => cfg.selectPart(p.id)}
          >
            {p.icon && <img src={p.icon} alt="" loading="lazy" decoding="async" />}
            <span>{partLabel(p, lang)}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- option panel ---------------- */

function PriceTag({ entry, part, money, t, inside }) {
  if (isOut(entry)) return <span className="cfg-price is-out">{t('ccCfgSoldOut')}</span>;
  const p = priceOf(entry, part);
  if (p.originalPrice <= 0) return inside ? null : <span className="cfg-price">{t('ccCfgFree')}</span>;
  return (
    <span className="cfg-price">
      {p.discount && <s>{money(p.originalPrice)}</s>}
      <span>+{money(p.price)}</span>
    </span>
  );
}

function Swatch({ entry, part, active, onPick, lang, money, t }) {
  const out = isOut(entry);
  const light = hexLuma(entry.hex) > 0.62;
  const p = priceOf(entry, part);
  const style = entry.isCustom && entry.icon
    ? { backgroundImage: `url("${entry.icon}")`, backgroundColor: entry.hex }
    : { backgroundColor: entry.hex };
  return (
    <button
      type="button"
      className={`cfg-sw${active ? ' is-active' : ''}${out ? ' is-out' : ''}${entry.isTransparent ? ' is-trans' : ''}${light ? ' is-light' : ''}`}
      onClick={() => onPick(entry)}
      onPointerEnter={() => preload([entry.image, entry.secondImage])}
      aria-pressed={active}
      aria-disabled={out}
      title={out ? t('ccCfgSoldOut') : optionLabel(entry, lang)}
    >
      <span className="cfg-sw__dot" style={style}>
        {active ? <Icon name="check" className="cfg-sw__check" /> : (
          !out && p.originalPrice > 0 && (
            <span className="cfg-sw__price">
              +{Number(p.price).toFixed(p.price % 1 ? 1 : 0)}
              {p.discount && <i className="cfg-sw__sale" aria-hidden="true">%</i>}
            </span>
          )
        )}
      </span>
      <span className="cfg-sw__name">{optionLabel(entry, lang)}</span>
      <span className="cfg-sw__sub"><PriceTag entry={entry} part={part} money={money} t={t} inside /></span>
    </button>
  );
}

function OptionCard({ entry, part, active, incompatible, onPick, lang, money, t, premade }) {
  const out = isOut(entry);
  return (
    <button
      type="button"
      className={`cfg-opt${premade ? ' cfg-opt--premade' : ''}${active ? ' is-active' : ''}${out ? ' is-out' : ''}${incompatible ? ' is-incompat' : ''}`}
      onClick={() => onPick(entry)}
      onPointerEnter={() => preload([entry.image, entry.secondImage])}
      aria-pressed={active}
      aria-disabled={out}
    >
      <span className="cfg-opt__img">{entry.icon ? <img src={entry.icon} alt="" loading="lazy" decoding="async" /> : <Icon name="check" />}</span>
      <span className="cfg-opt__name">{optionLabel(entry, lang)}</span>
      <PriceTag entry={entry} part={part} money={money} t={t} />
      {active && <span className="cfg-opt__tick"><Icon name="check" /></span>}
    </button>
  );
}

function OptionPanel({ part, cfg, lang, t, money, isMobile, onBack, onNext, isLast }) {
  const colorId = cfg.colorByPart[part.id];
  const optIds = cfg.optionsByPart[part.id] || [];
  const hideColors = cfg.colorsHidden(part.id);
  const solids = part.colors.filter((c) => !c.isTransparent);
  const trans = part.colors.filter((c) => c.isTransparent);
  const selectedOpts = part.options.filter((o) => optIds.includes(o.id));
  const incompatible = (o) => !optIds.includes(o.id) && selectedOpts.some((s) => s.incompatibleWith.includes(o.id) || o.incompatibleWith.includes(s.id));
  const pickColor = (e) => { buzz(); cfg.applyColor(part.id, e); };
  const pickOpt = (e) => { buzz(); cfg.applyOption(part.id, e); };

  const NoneSwatch = (
    <button type="button" className={`cfg-sw cfg-sw--none${!colorId ? ' is-active' : ''}`} onClick={() => pickColor(null)} aria-pressed={!colorId}>
      <span className="cfg-sw__dot"><Icon name="none" /></span>
      <span className="cfg-sw__name">{t('ccCfgNone')}</span>
      <span className="cfg-sw__sub" />
    </button>
  );

  return (
    <section className="cfg-panel" aria-labelledby={`cfg-panel-${part.index}`}>
      <header className="cfg-panel__head">
        {!isMobile && (
          <button type="button" className="cfg-panel__back" onClick={onBack} aria-label={t('ccCfgBackToParts')}>
            <Icon name="back" />
          </button>
        )}
        <span className="cfg-panel__icon">{part.icon && <img src={part.icon} alt="" />}</span>
        <div>
          <h2 id={`cfg-panel-${part.index}`}>{partLabel(part, lang)}</h2>
          {!part.isPremade && <p>{t('ccCfgChooseColor', { part: partLabel(part, lang) })}</p>}
        </div>
      </header>

      <div className="cfg-panel__body">
        {part.options.length > 0 && (
          <div className="cfg-group">
            <h3>{part.isPremade ? partLabel(part, lang) : t('ccCfgOther')}</h3>
            <div className={part.isPremade ? 'cfg-premade-grid' : 'cfg-opt-grid'}>
              {part.isPremade && (
                <button type="button" className={`cfg-opt cfg-opt--premade cfg-opt--clear${!optIds.length ? ' is-active' : ''}`} onClick={() => cfg.clearPart(part.id)}>
                  <span className="cfg-opt__img"><Icon name="none" /></span>
                  <span className="cfg-opt__name">{t('ccCfgNone')}</span>
                </button>
              )}
              {part.options.map((o) => (
                <OptionCard
                  key={o.id}
                  entry={o}
                  part={part}
                  premade={part.isPremade}
                  active={optIds.includes(o.id)}
                  incompatible={incompatible(o)}
                  onPick={pickOpt}
                  lang={lang}
                  money={money}
                  t={t}
                />
              ))}
            </div>
          </div>
        )}

        {!hideColors && part.colors.length > 0 && (
          <>
            {solids.length > 0 && (
              <div className="cfg-group">
                <h3>{t('ccCfgSolid')}</h3>
                <div className="cfg-sw-grid">
                  {NoneSwatch}
                  {solids.map((c) => (
                    <Swatch key={c.id} entry={c} part={part} active={colorId === c.id} onPick={pickColor} lang={lang} money={money} t={t} />
                  ))}
                </div>
              </div>
            )}
            {trans.length > 0 && (
              <div className="cfg-group">
                <h3>{t('ccCfgTransparent')}</h3>
                <div className="cfg-sw-grid">
                  {!solids.length && NoneSwatch}
                  {trans.map((c) => (
                    <Swatch key={c.id} entry={c} part={part} active={colorId === c.id} onPick={pickColor} lang={lang} money={money} t={t} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="cfg-panel__foot">
        <button type="button" className="cc-btn cc-btn--blue cfg-continue" onClick={onNext}>
          <span>{isLast ? t('ccCfgDone') : t('ccCfgContinue')}</span>
          <Icon name="chev" />
        </button>
      </footer>
    </section>
  );
}

/* ---------------- build spec sheet ---------------- */

function SpecSheet({ cfg, cat, lang, t, money, onClose, onEdit }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const rows = [];
  cfg.selection.forEach(({ part, color, options }) => {
    if (color) rows.push({ part, entry: color });
    options.filter((o) => o.key !== 'standard').forEach((o) => rows.push({ part, entry: o }));
  });
  return (
    <div className="cfg-sheet" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cfg-sheet__card" role="dialog" aria-modal="true" aria-labelledby="cfg-specs-title" tabIndex={-1} ref={ref}>
        <header className="cfg-sheet__head">
          <h2 id="cfg-specs-title">{t('ccCfgSpecs')}</h2>
          <button type="button" className="cfg-icon-btn" onClick={onClose} aria-label={t('ccCfgClose')}><Icon name="x" /></button>
        </header>
        <ul className="cfg-specs">
          <li className="cfg-spec cfg-spec--base">
            <span className="cfg-spec__dot" style={{ backgroundImage: `url("${BASE_FRONT}")` }} />
            <span className="cfg-spec__body"><strong>{t('ccCfgSpecsBase')}</strong><span>PS5 DualSense</span></span>
            <span className="cfg-spec__price">{money(cat.basePrice)}</span>
          </li>
          {rows.map(({ part, entry }) => {
            const p = priceOf(entry, part);
            const hex = entryHex(entry);
            return (
              <li key={`${part.id}-${entry.id}`}>
                <button type="button" className="cfg-spec" onClick={() => onEdit(part.id)}>
                  <span className="cfg-spec__dot" style={entry.icon ? { backgroundImage: `url("${entry.icon}")`, backgroundColor: hex || undefined } : { backgroundColor: hex || '#334' }} />
                  <span className="cfg-spec__body"><strong>{partLabel(part, lang)}</strong><span>{optionLabel(entry, lang)}</span></span>
                  <span className="cfg-spec__price">{p.price > 0 ? `+${money(p.price)}` : t('ccCfgFree')}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <footer className="cfg-sheet__total">
          <span>{t('ccCfgTotal')}</span>
          <strong>{money(cfg.totals.total)}</strong>
        </footer>
      </div>
    </div>
  );
}

/* ---------------- added-to-cart drawer ---------------- */

function AddedDrawer({ added, t, money, onClose, onCheckout, onCart, onAnother }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const { item, count, front = [], back = [] } = added;
  const stack = (list, cls) => (
    <span className={`cfg-added__stack ${cls || ''}`}>
      {list.map((l) => <img key={`${l.key}-${l.src}`} src={l.src} alt="" style={{ zIndex: l.zIndex }} />)}
    </span>
  );
  return (
    <div className="cfg-sheet cfg-sheet--drawer" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cfg-sheet__card cfg-added" role="dialog" aria-modal="true" aria-labelledby="cfg-added-title" tabIndex={-1} ref={ref}>
        <header className="cfg-sheet__head">
          <h2 id="cfg-added-title"><span className="cfg-added__tick"><Icon name="check" /></span>{t('ccCfgAdded')}</h2>
          <button type="button" className="cfg-icon-btn" onClick={onClose} aria-label={t('ccCfgClose')}><Icon name="x" /></button>
        </header>
        <div className="cfg-added__preview">
          {front.length ? stack(front) : (item.previewFront ? <img src={item.previewFront} alt="" /> : stack([{ key: 'b', src: BASE_FRONT, zIndex: 1 }]))}
          {back.length ? stack(back, 'cfg-added__back') : (item.previewBack ? <img src={item.previewBack} alt="" className="cfg-added__back" /> : null)}
        </div>
        <div className="cfg-added__row">
          <span>{t('ccCfgCartCount', { count })}</span>
          <strong>{money(item.total)}</strong>
        </div>
        <div className="cfg-added__actions">
          <button type="button" className="cc-btn cc-btn--blue" onClick={onCheckout}>{t('ccCfgCheckoutNow')}</button>
          <button type="button" className="cc-btn cc-btn--ghost" onClick={onCart}>{t('ccCfgViewCart')}</button>
          <button type="button" className="cfg-added__another" onClick={onAnother}><Icon name="plus" /> {t('ccCfgDesignAnother')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- in-store (own controller) staff modal ---------------- */

function StaffModal({ t, onClose, onDone, buildItem }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 30); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!code.trim()) { setErr(t('employeePasswordRequired')); return; }
    setBusy(true); setErr('');
    try {
      const item = await buildItem();
      const res = await fetch('/api/inStoreOrder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeePassword: code, staffCode: code, source: 'in_store_own_controller',
          cart: [item], subtotal: item.total, shippingCost: 0, total: item.total, currency: 'BHD',
          firstName: 'Walk-in', lastName: 'Own controller', shippingMethod: 'store_pickup', country: 'BH', city: 'Manama',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const map = { invalid_password: 'employeePasswordInvalid', password_not_configured: 'employeePasswordMissing' };
        setErr(map[data.error] ? t(map[data.error]) : (data.error || data.message || t('orderFailed')));
        return;
      }
      onDone();
    } catch {
      setErr(t('orderFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cfg-modal" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="cfg-modal__card" role="dialog" aria-modal="true" aria-labelledby="cfg-staff-title" onSubmit={submit}>
        <h2 id="cfg-staff-title">{t('employeePasswordLabel')}</h2>
        <input ref={inputRef} type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('employeePasswordPlaceholder')} />
        {err && <p className="cfg-modal__err" role="alert">{err}</p>}
        <div className="cfg-modal__actions">
          <button type="button" className="cc-btn cc-btn--ghost cc-btn--sm" onClick={onClose}>{t('employeePasswordCancel')}</button>
          <button type="submit" className="cc-btn cc-btn--blue cc-btn--sm" disabled={busy}>{busy ? '…' : t('employeePasswordSubmit')}</button>
        </div>
      </form>
    </div>
  );
}

export default ConfiguratorPage;
