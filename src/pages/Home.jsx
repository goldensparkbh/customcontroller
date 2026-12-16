import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchArtistCatalog, fetchHomeBanners, fetchHomeReviews } from '../services/backendApi.js';
import { getBannerDurationMs } from '../lib/homeBanners.js';
import { useLang } from '../context/LangContext.jsx';
import { useCurrency } from '../context/CurrencyContext.jsx';
import { useShopSettings } from '../lib/shopSettings.js';
import { useSeo, SITE_URL } from '../lib/seo.js';
import { useReveal } from '../lib/useReveal.js';
import { addShopDesignToCart } from '../utils/shopCart.js';
import { getActiveDiscount, applyDiscount } from '../lib/pricing.js';
import Controller3D from '../components/Controller3D.jsx';
import { getCatalogOnce } from '../lib/catalogOnce.js';
import CtaLabel from '../components/CtaLabel.jsx';
import { stageSrc } from './configurator/partImages.js';
import './home/home.css';

const FRONT = '/assets/controller.webp';
const BACK = '/assets/controller_back5.webp';

/* ---------- icons ---------- */
function Icon({ name }) {
  const p = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (name) {
    case 'shield': return <svg {...p}><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" /><path d="m8.8 12 2.2 2.2 4.4-4.4" /></svg>;
    case 'truck': return <svg {...p}><path d="M3 6.5h11v9H3zM14 9.5h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.7" /><circle cx="17" cy="17.5" r="1.7" /></svg>;
    case 'lock': return <svg {...p}><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>;
    case 'hand': return <svg {...p}><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-6.5v-1a1.5 1.5 0 0 1 3 0V12m0-6a1.5 1.5 0 0 1 3 0v7.5a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.6-2.2L3.5 15a1.6 1.6 0 0 1 2.4-2.1L8 15" /></svg>;
    case 'magnet': return <svg {...p}><path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0V4Z" /><path d="M5 8h4M15 8h4" /></svg>;
    case 'eye': return <svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>;
    case 'layers': return <svg {...p}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>;
    case 'globe': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" /></svg>;
    case 'arrow': return <svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case 'chevL': return <svg {...p}><path d="m15 6-6 6 6 6" /></svg>;
    case 'chevR': return <svg {...p}><path d="m9 6 6 6-6 6" /></svg>;
    case 'plus': return <svg {...p}><path d="M12 5v14M5 12h14" /></svg>;
    case 'cart': return <svg {...p}><path d="M2.5 3.5h2.6l2.3 11a2 2 0 0 0 2 1.6h8.1a2 2 0 0 0 1.9-1.5l1.6-6.9H6" /><circle cx="10" cy="20" r="1.4" /><circle cx="17.5" cy="20" r="1.4" /></svg>;
    default: return null;
  }
}

/* ---------- banner slider ---------- */
const DESIGNED_SLIDES = [
  { id: 'tmr', image: '/assets/home-banners/home-banner-pro-quality.webp', a: 'ccBannerTmrA', b: 'ccBannerTmrB', link: '/configurator', cta: 'ccBannerTmrCta', pill: true },
  { id: 'design', image: '/assets/home-banners/home-banner-3d-customize.webp', a: 'ccBannerDesignA', b: 'ccBannerDesignB', sub: 'ccBannerDesignSub', link: '/configurator', cta: 'ccHeroCta' },
  { id: 'ready', image: '/assets/home-banners/home-banner-premade.webp', a: 'ccBannerReadyA', b: 'ccBannerReadyB', sub: 'ccBannerReadySub', link: '/artists', cta: 'ccHeroCtaAlt' },
  { id: 'ship', image: '/assets/home-banners/home-banner-checkout.webp', a: 'ccBannerShipA', b: 'ccBannerShipB', sub: 'ccBannerShipSub', link: '/configurator', cta: 'ccHeroCta' },
];

function BannerSlider({ t, lang, money, threshold }) {
  const [remote, setRemote] = useState(null);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef(null);

  useEffect(() => {
    let alive = true;
    fetchHomeBanners()
      .then((d) => {
        if (!alive) return;
        const list = Array.isArray(d && d[lang]) ? d[lang].filter((b) => b && b.enabled !== false && b.imageUrl) : [];
        setRemote(list);
      })
      .catch(() => alive && setRemote([]));
    return () => { alive = false; };
  }, [lang]);

  const slides = useMemo(() => {
    if (remote && remote.length) {
      return remote.map((b, n) => ({
        id: b.id || `r${n}`, image: b.imageUrl, title: b.title, subText: b.subtitle,
        link: b.linkUrl, ctaText: b.linkLabel, newTab: b.linkNewTab, duration: getBannerDurationMs(b),
      }));
    }
    return DESIGNED_SLIDES.map((s) => ({ ...s, duration: 5200 }));
  }, [remote]);

  const count = slides.length;
  const cur = slides[i % count];
  const go = (n) => setI(((n % count) + count) % count);

  useEffect(() => {
    if (paused || count < 2) return undefined;
    const id = window.setTimeout(() => go(i + 1), cur?.duration || 5000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, paused, count, cur]);

  const onTouchStart = (e) => { touch.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touch.current == null) return;
    const dx = e.changedTouches[0].clientX - touch.current;
    touch.current = null;
    if (Math.abs(dx) < 40) return;
    const forward = lang === 'ar' ? dx > 0 : dx < 0;
    go(i + (forward ? 1 : -1));
  };

  const renderCta = (s) => {
    const label = s.ctaText || (s.cta ? t(s.cta) : '');
    if (!label || !s.link) return null;
    if (/^https?:/i.test(s.link) || s.link.startsWith('#')) {
      return <a className="cc-btn cc-btn--primary hb-cta" href={s.link} target={s.newTab ? '_blank' : undefined} rel={s.newTab ? 'noopener noreferrer' : undefined}>{label}</a>;
    }
    return <Link className="cc-btn cc-btn--duo hb-cta" to={s.link}><CtaLabel>{label}</CtaLabel></Link>;
  };

  return (
    <section
      className="hb"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {slides.map((s, n) => (
        <div key={s.id} className={`hb-slide hb-slide--${s.id}${n === i ? ' is-on' : ''}`} aria-hidden={n !== i} role="group" aria-roledescription="slide">
          <img
            className="hb-img"
            src={s.image}
            alt=""
            loading={n === 0 ? 'eager' : 'lazy'}
            fetchpriority={n === 0 ? 'high' : 'low'}
            decoding="async"
          />
          <div className="hb-shade" />
          <div className="cc-container hb-copy">
            {s.a ? (
              <>
                <p className="hb-title">
                  <span className="hb-title__a">{t(s.a)}</span>
                  <span className={s.pill ? 'hb-pill' : 'hb-title__b'}>
                    {s.id === 'tmr'
                      ? t(s.b).split('TMR').flatMap((part, k, arr) => (k < arr.length - 1 ? [part, <b key={k}>TMR</b>] : [part]))
                      : t(s.b, { threshold: money(threshold) })}
                  </span>
                </p>
                {s.sub && <p className="hb-sub">{t(s.sub)}</p>}
              </>
            ) : (
              <>
                {s.title && <p className="hb-title"><span className="hb-title__a">{s.title}</span></p>}
                {s.subText && <p className="hb-sub">{s.subText}</p>}
              </>
            )}
            {n === i && renderCta(s)}
          </div>
        </div>
      ))}

      {count > 1 && (
        <>
          <button type="button" className="hb-arrow hb-arrow--prev" onClick={() => go(i - 1)} aria-label={t('ccBannerPrev')}><Icon name={lang === 'ar' ? 'chevR' : 'chevL'} /></button>
          <button type="button" className="hb-arrow hb-arrow--next" onClick={() => go(i + 1)} aria-label={t('ccBannerNext')}><Icon name={lang === 'ar' ? 'chevL' : 'chevR'} /></button>
          <div className="hb-dots">
            {slides.map((s, n) => (
              <button
                key={s.id}
                type="button"
                className={n === i ? 'is-on' : ''}
                onClick={() => go(n)}
                aria-label={t('ccBannerGo', { n: n + 1 })}
                aria-current={n === i}
              >
                {n === i && !paused && <span style={{ animationDuration: `${cur?.duration || 5000}ms` }} />}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/* ---------- hero 3D showcase: cycles real shell colours from the catalog ---------- */
function useShowcaseColors() {
  const [layers, setLayers] = useState([]);
  useEffect(() => {
    const conn = navigator.connection;
    if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return undefined;
    let alive = true;
    const run = () => getCatalogOnce().then((cat) => {
      if (!alive) return;
      const shell = (cat.parts || []).find((p) => p.id === 'shell');
      const picks = (shell?.options || [])
        .filter((o) => o.active !== false && o.image && (o.quantity == null || Number(o.quantity) > 0) && !/trans/i.test(o.name || ''))
        .slice(0, 6);
      // load them one by one, only show once decoded so the swap never flashes
      picks.forEach((o) => {
        const img = new Image();
        img.decoding = 'async';
        const src = stageSrc(o.image);
        img.src = src;
        (img.decode ? img.decode() : Promise.resolve()).then(() => {
          if (alive) setLayers((cur) => (cur.some((c) => c.id === o.id) ? cur : [...cur, { id: o.id, src, hex: o.hex, name: o.name }]));
        }).catch(() => {});
      });
    }).catch(() => {});
    const id = 'requestIdleCallback' in window ? window.requestIdleCallback(run, { timeout: 2500 }) : window.setTimeout(run, 1200);
    return () => {
      alive = false;
      if ('cancelIdleCallback' in window) window.cancelIdleCallback(id); else window.clearTimeout(id);
    };
  }, []);
  return layers;
}

function HeroShowcase({ t }) {
  const colors = useShowcaseColors();
  const [k, setK] = useState(-1);
  const ref = useRef(null);
  useEffect(() => {
    if (colors.length < 2) return undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;
    const id = window.setInterval(() => setK((v) => (v + 1) % colors.length), 2600);
    return () => window.clearInterval(id);
  }, [colors.length]);

  const front = (
    <>
      <img src={FRONT} alt="" draggable="false" fetchpriority="high" />
      {colors.map((c, n) => (
        <img key={c.id} src={c.src} alt="" draggable="false" className={`hh-layer${n === k ? ' is-on' : ''}`} />
      ))}
    </>
  );
  return (
    <div className="hh-stage">
      <Controller3D ref={ref} className="hh-c3d" front={front} back={<img src={BACK} alt="" draggable="false" loading="lazy" />} silhouette={FRONT} ariaLabel="PS5 controller" />
      <div className="hh-swatches" aria-hidden="true">
        {colors.map((c, n) => (
          <span key={c.id} className={n === k ? 'is-on' : ''} style={{ background: c.hex && /^#/.test(c.hex) && c.hex.toLowerCase() !== '#ffffff' ? c.hex : undefined }} />
        ))}
      </div>
      <p className="hh-tilt">{t('ccHeroTilt')}</p>
    </div>
  );
}

/* ---------- ready controllers ---------- */
function productPrice(p) {
  const original = Number(p.price) || 0;
  const d = getActiveDiscount(p);
  const price = d ? applyDiscount(original, d) : original;
  return { price, original, onSale: price < original };
}

function ReadySection({ t, lang, money }) {
  const [items, setItems] = useState(null);
  const [added, setAdded] = useState('');
  useEffect(() => {
    let alive = true;
    fetchArtistCatalog().then((d) => alive && setItems(Array.isArray(d) ? d : (Array.isArray(d?.products) ? d.products : []))).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, []);

  const add = (p) => {
    const { price } = productPrice(p);
    addShopDesignToCart({ ...p, price }, { lang });
    setAdded(p.id);
    window.setTimeout(() => setAdded(''), 1800);
  };

  return (
    <section className="cc-section hr" id="ready">
      <div className="cc-container">
        <div className="cc-section-head cc-reveal">
          <div>
            <p className="cc-kicker">{t('ccReadyKicker')}</p>
            <h2 className="cc-h2">{t('ccReadyTitle')}</h2>
            <p className="cc-lead">{t('ccReadySub')}</p>
          </div>
          <Link to="/artists" className="cc-btn cc-btn--ghost">{t('ccReadyAll')} <Icon name="arrow" /></Link>
        </div>

        {items === null ? (
          <div className="hr-grid">{[0, 1, 2].map((n) => <div key={n} className="hr-card hr-card--skel" />)}</div>
        ) : items.length === 0 ? (
          <p className="cc-lead">{t('ccReadyEmpty')}</p>
        ) : (
          <div className="hr-grid">
            {items.slice(0, 6).map((p, n) => {
              const name = lang === 'ar' ? (p.nameAr || p.nameEn) : (p.nameEn || p.nameAr);
              const artist = lang === 'ar' ? (p.artistAr || p.artistEn) : (p.artistEn || p.artistAr);
              const soldOut = p.quantity != null && Number(p.quantity) <= 0;
              const pr = productPrice(p);
              return (
                <article key={p.id} className="hr-card cc-reveal" data-delay={String(n % 3)}>
                  <Link to={`/artists/${encodeURIComponent(p.id)}`} className="hr-media" aria-label={name}>
                    <img src={p.image} alt={name} loading="lazy" decoding="async" />
                    {p.category === '1-of-1' && <span className="hr-badge">{t('ccReadyOneOfOne')}</span>}
                    {pr.onSale && <span className="hr-badge hr-badge--sale">−{Math.round((1 - pr.price / pr.original) * 100)}%</span>}
                  </Link>
                  <div className="hr-body">
                    <div>
                      <h3>{name}</h3>
                      {artist && <p className="hr-artist">{artist}</p>}
                    </div>
                    <div className="hr-row">
                      <p className="hr-price">
                        {pr.onSale && <s>{money(pr.original)}</s>}
                        <span>{money(pr.price)}</span>
                      </p>
                      <button type="button" className="cc-btn cc-btn--blue cc-btn--sm" disabled={soldOut} onClick={() => add(p)}>
                        {soldOut ? t('ccReadySoldOut') : added === p.id ? t('ccReadyAdded') : (<><Icon name="cart" /> {t('ccReadyAdd')}</>)}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- customer reviews (managed in the admin); the features block shows while there are none ---------- */
function Stars({ n, label }) {
  return (
    <span className="hv-stars" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((k) => (
        <svg key={k} viewBox="0 0 24 24" className={k <= n ? 'is-on' : ''} aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.8l-5.3 2.8 1-5.8L3.5 9.7l5.9-.9L12 3.5Z" /></svg>
      ))}
    </span>
  );
}

function ReviewsSection({ t, fallback }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let alive = true;
    fetchHomeReviews().then((d) => alive && setItems(Array.isArray(d?.items) ? d.items : [])).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, []);
  if (!items) return null;
  if (!items.length) return fallback;
  return (
    <section className="cc-section hv" id="reviews">
      <div className="cc-container">
        <p className="cc-kicker">{t('ccReviewsKicker')}</p>
        <h2 className="cc-h2">{t('ccReviewsTitle')}</h2>
        <ul className="hv-list">
          {items.map((r) => (
            <li key={r.id} className="cc-card hv-card">
              <Stars n={r.rating} label={t('ccReviewsRating', { n: r.rating })} />
              <p className="hv-text" dir="auto">{r.text}</p>
              <p className="hv-by"><strong dir="auto">{r.name}</strong>{r.city && <span dir="auto">{r.city}</span>}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- page ---------- */
export default function HomePage() {
  const { t, lang } = useLang();
  const { formatFromBhd } = useCurrency();
  const shop = useShopSettings();
  const root = useRef(null);
  const money = (v) => formatFromBhd(v);
  useReveal(root, [lang]);

  const faqs = [1, 2, 3, 4, 5].map((n) => ({
    q: t(`ccFaq${n}Q`),
    a: t(`ccFaq${n}A`, { price: money(shop.basePrice), threshold: money(shop.freeShippingThreshold) }),
  }));

  useSeo({
    title: lang === 'ar' ? 'أذرع PS5 مخصصة في البحرين' : 'Custom PS5 Controllers in Bahrain',
    description: lang === 'ar'
      ? `صمّم ذراع PS5 الخاصة فيك بمعاينة ثلاثية الأبعاد: هياكل وأزرار وأنالوج TMR بضمان سنة. يبدأ من ${shop.basePrice} د.ب وشحن مجاني فوق ${shop.freeShippingThreshold} د.ب.`
      : `Design your own PS5 controller with a live 3D preview: shells, buttons and TMR sticks with a 1-year warranty. From ${shop.basePrice} BHD, free shipping over ${shop.freeShippingThreshold} BHD.`,
    path: '/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [1, 2, 3, 4, 5].map((n) => ({
        '@type': 'Question',
        name: t(`ccFaq${n}Q`),
        acceptedAnswer: { '@type': 'Answer', text: t(`ccFaq${n}A`, { price: `${shop.basePrice} BHD`, threshold: `${shop.freeShippingThreshold} BHD` }) },
      })),
      url: `${SITE_URL}/`,
    },
  }, [lang, shop.basePrice, shop.freeShippingThreshold]);

  const trust = [
    { icon: 'shield', text: t('ccTrustWarranty') },
    { icon: 'truck', text: t('ccTrustShipping', { threshold: money(shop.freeShippingThreshold) }) },
    { icon: 'lock', text: t('ccTrustSecure') },
    { icon: 'hand', text: t('ccTrustHandmade') },
  ];
  const steps = [1, 2, 3, 4].map((n) => ({ n, title: t(`ccStep${n}T`), desc: t(`ccStep${n}D`) }));
  const why = [
    { icon: 'magnet', title: t('ccWhy1T'), desc: t('ccWhy1D') },
    { icon: 'eye', title: t('ccWhy2T'), desc: t('ccWhy2D') },
    { icon: 'layers', title: t('ccWhy3T'), desc: t('ccWhy3D') },
    { icon: 'globe', title: t('ccWhy4T'), desc: t('ccWhy4D') },
  ];

  return (
    <div className="home" ref={root}>
      <h1 className="cc-visually-hidden">{t('ccHeroTitleA')} {t('ccHeroTitleB')}</h1>
      <BannerSlider t={t} lang={lang} money={money} threshold={shop.freeShippingThreshold} />

      {/* craft: the mockup's "Craft your own custom PS5 controller" block, with a live 3D controller */}
      <section className="hh">
        <div className="cc-container hh-grid">
          <div className="hh-copy cc-reveal">
            <p className="cc-kicker">{t('ccHeroKicker')}</p>
            <h2 className="hh-title">{t('ccHeroTitleA')} <span className="cc-grad-text">{t('ccHeroTitleB')}</span></h2>
            <p className="cc-lead hh-lead">{t('ccHeroSub')}</p>
            <div className="hh-actions">
              <Link to="/configurator" className="cc-btn cc-btn--duo hh-cta"><CtaLabel>{t('ccHeroCta')}</CtaLabel></Link>
              <a href="#ready" className="cc-btn cc-btn--ghost">{t('ccHeroCtaAlt')}</a>
            </div>
            <p className="hh-from">{t('ccHeroFrom')} <strong>{money(shop.basePrice)}</strong></p>
          </div>
          <div className="cc-reveal" data-delay="1">
            <HeroShowcase t={t} />
          </div>
        </div>

        <ul className="cc-container hh-trust">
          {trust.map((x) => (
            <li key={x.icon}><Icon name={x.icon} /><span>{x.text}</span></li>
          ))}
        </ul>
      </section>

      <ReadySection t={t} lang={lang} money={money} />

      <section className="cc-section hs">
        <div className="cc-container">
          <div className="cc-reveal hs-head">
            <p className="cc-kicker">{t('ccStepsKicker')}</p>
            <h2 className="cc-h2">{t('ccStepsTitle')}</h2>
          </div>
          <ol className="hs-list">
            {steps.map((s) => (
              <li key={s.n} className="cc-reveal" data-delay={String(s.n - 1)}>
                <span className="hs-num">0{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <ReviewsSection
        t={t}
        fallback={(
          <section className="cc-section hw">
            <div className="cc-container hw-grid">
              <div>
                <p className="cc-kicker">{t('ccWhyKicker')}</p>
                <h2 className="cc-h2">{t('ccWhyTitle')}</h2>
              </div>
              <div className="hw-cards">
                {why.map((w, n) => (
                  <div key={w.icon} className="cc-card hw-card">
                    <span className="hw-icon"><Icon name={w.icon} /></span>
                    <h3>{w.title}</h3>
                    <p>{w.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      />

      <section className="cc-section hf" id="faq">
        <div className="cc-container hf-grid">
          <div className="cc-reveal">
            <p className="cc-kicker">{t('ccFaqKicker')}</p>
            <h2 className="cc-h2">{t('ccFaqTitle')}</h2>
          </div>
          <div className="hf-list">
            {faqs.map((f, n) => (
              <details key={n} className="hf-item cc-reveal" open={n === 0}>
                <summary>{f.q}<span aria-hidden="true"><Icon name="plus" /></span></summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="hc">
        <div className="cc-container hc-box cc-reveal">
          <div>
            <h2 className="cc-h2">{t('ccCtaTitle')}</h2>
            <p className="cc-lead">{t('ccCtaSub')}</p>
          </div>
          <Link to="/configurator" className="cc-btn cc-btn--duo"><CtaLabel>{t('ccHeroCta')}</CtaLabel></Link>
        </div>
      </section>
    </div>
  );
}
