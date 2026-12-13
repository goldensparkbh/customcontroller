import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCatalogOnce } from '../../lib/catalogOnce.js';
import { CC_PART_LABELS } from '../../i18n.cc.js';
import './exploded.css';

/*
 * "Anatomy" section: while the visitor scrolls, the controller tilts into an isometric view and its
 * real configurator layers (the same overlays the configurator stacks) lift apart, each with a label.
 * CSS 3D only, driven by two custom properties (--tilt, --ex) written from one rAF scroll handler.
 */
const FRONT = '/assets/controller.webp';

// bottom → top. `at` is where the label sits on the 16:11 frame (percent).
const PLAN = [
  { part: 'shell', name: 'Purple', at: [11, 56] },
  { part: 'trimpiece', name: 'Black', at: [50, 66] },
  { part: 'Triggers', name: 'Purple', second: true, at: [20, 4] },
  { part: 'Touch Pad', name: 'Black', at: [50, 13] },
  { part: 'Buttons', name: 'White', at: [84, 25] },
  { part: 'Sticks', name: 'Purple', at: [36, 41] },
  { part: 'PS Logo', name: 'White', at: [50, 45] },
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

function pickLayers(cat) {
  const parts = (cat && cat.parts) || [];
  return PLAN.map((step) => {
    const part = parts.find((p) => p.id === step.part);
    const opts = (part?.options || []).filter((o) => (o.type || 'color') !== 'premade' && o.image);
    const o = opts.find((x) => String(x.name || '').toLowerCase() === step.name.toLowerCase()) || opts[0];
    const src = o ? (step.second ? o.secondImage : o.image) : '';
    return src ? { ...step, src } : null;
  }).filter(Boolean);
}

function decode(src) {
  return new Promise((resolve) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(resolve);
    i.onerror = resolve;
    i.src = src;
  });
}

export default function Exploded({ t, lang }) {
  const secRef = useRef(null);
  const [layers, setLayers] = useState([]);
  const [isStatic, setStatic] = useState(false);

  // load the overlays only when the section is near, and never on data saver
  useEffect(() => {
    const el = secRef.current;
    if (!el) return undefined;
    const conn = navigator.connection;
    if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return undefined;
    let alive = true;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      getCatalogOnce().then((cat) => {
        const list = pickLayers(cat);
        return Promise.all(list.map((l) => decode(l.src))).then(() => { if (alive) setLayers(list); });
      }).catch(() => {});
    }, { rootMargin: '900px 0px' });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, []);

  // scroll → --tilt / --ex
  useEffect(() => {
    const el = secRef.current;
    if (!el) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setStatic(true);
      el.style.setProperty('--tilt', '1'); el.style.setProperty('--ex', '.85');
      return undefined;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const total = Math.max(1, r.height - window.innerHeight);
      const p = clamp01(-r.top / total);
      el.style.setProperty('--tilt', ease(clamp01((p - 0.02) / 0.34)).toFixed(4));
      el.style.setProperty('--ex', ease(clamp01((p - 0.2) / 0.55)).toFixed(4));
      el.style.setProperty('--p', p.toFixed(4));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
  }, []);

  const label = (id) => (CC_PART_LABELS[id] && CC_PART_LABELS[id][lang === 'ar' ? 'ar' : 'en']) || id;

  return (
    <section ref={secRef} className={`ex${isStatic ? ' ex--static' : ''}`} aria-labelledby="ex-title">
      <div className="ex-sticky">
        <div className="cc-container ex-grid">
          <div className="ex-copy">
            <p className="cc-kicker">{t('ccExKicker')}</p>
            <h2 id="ex-title" className="ex-title">{t('ccExTitleA')} <span className="cc-grad-text">{t('ccExTitleB')}</span></h2>
            <p className="cc-lead">{t('ccExSub')}</p>
            <ol className="ex-list">
              {PLAN.map((s, i) => (
                <li key={s.part} style={{ '--i': i }}><span className="ex-list__n">{String(i + 1).padStart(2, '0')}</span>{label(s.part)}</li>
              ))}
            </ol>
            <Link to="/configurator" className="cc-btn cc-btn--primary ex-cta">{t('ccHeroCta')}</Link>
          </div>

          <div className="ex-stage" aria-hidden="true">
            <div className="ex-stack">
              <div className="ex-layer ex-layer--base" style={{ '--i': 0 }}>
                <img src={FRONT} alt="" loading="lazy" decoding="async" />
              </div>
              {layers.map((l, i) => (
                <div key={l.part} className="ex-layer" style={{ '--i': i + 1 }}>
                  <img src={l.src} alt="" decoding="async" />
                </div>
              ))}
            </div>
            <div className="ex-floor" />
          </div>

          <ol className="ex-legend" aria-hidden="true">
            {PLAN.map((s, i) => (
              <li key={s.part} style={{ '--i': i }}><span>{String(i + 1).padStart(2, '0')}</span>{label(s.part)}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
