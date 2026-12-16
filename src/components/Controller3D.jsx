import React, { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import './controller3d.css';

/*
 * Lightweight "3D" controller stage - CSS 3D transforms only (no WebGL), so it stays fast on phones.
 *  - front/back faces with real backface culling and a flip
 *  - a stack of darkened silhouettes behind each face gives the controller thickness when it turns
 *  - mouse tilt (desktop), drag-to-rotate (touch + mouse), idle float, moving light sheen
 *  - honours prefers-reduced-motion
 *
 * Props:
 *  front, back: ReactNode - the face content (an <img> or a stack of layer images)
 *  silhouette: string - image used for the thickness layers (usually the bare front controller)
 *  flipped: boolean - controlled side; onFlipChange(next) fires when the user drags past 90°
 *  interactive: enable tilt/drag (default true)
 *  onTap(x, y) / onHover(x, y): pointer position on the picture, 0..1 (hover gets null on leave)
 *  float: idle floating animation (default true)
 */
const DEPTH_LAYERS = 6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const Controller3D = forwardRef(function Controller3D(
  { front, back, silhouette, flipped = false, onFlipChange, onTap, onHover, interactive = true, float = true, className = '', ariaLabel, children },
  ref
) {
  const stageRef = useRef(null);
  const bodyRef = useRef(null);
  const state = useRef({ ry: flipped ? 180 : 0, rx: 0, tRy: flipped ? 180 : 0, tRx: 0, lx: 50, ly: 30, raf: 0, dragging: false, startX: 0, startRy: 0, moved: false });
  const [reduced, setReduced] = useState(false);
  const cb = useRef({});
  cb.current = { onTap, onHover };

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  const paint = useCallback(() => {
    const s = state.current;
    const el = bodyRef.current;
    if (!el) return;
    el.style.setProperty('--ry', `${s.ry.toFixed(2)}deg`);
    el.style.setProperty('--rx', `${s.rx.toFixed(2)}deg`);
    el.style.setProperty('--lx', `${s.lx.toFixed(1)}%`);
    el.style.setProperty('--ly', `${s.ly.toFixed(1)}%`);
    // light that faces the viewer most when the face is square-on
    const facing = Math.abs(Math.cos((s.ry * Math.PI) / 180));
    el.style.setProperty('--facing', facing.toFixed(3));
  }, []);

  const tick = useCallback(() => {
    const s = state.current;
    const k = reduced ? 1 : 0.14;
    s.ry += (s.tRy - s.ry) * k;
    s.rx += (s.tRx - s.rx) * k;
    paint();
    if (Math.abs(s.tRy - s.ry) > 0.05 || Math.abs(s.tRx - s.rx) > 0.05) {
      s.raf = requestAnimationFrame(tick);
    } else {
      s.ry = s.tRy; s.rx = s.tRx; paint(); s.raf = 0;
    }
  }, [paint, reduced]);

  const kick = useCallback(() => {
    if (!state.current.raf) state.current.raf = requestAnimationFrame(tick);
  }, [tick]);

  // follow the controlled `flipped` prop
  useEffect(() => {
    const s = state.current;
    const base = flipped ? 180 : 0;
    // turn the short way from wherever we are
    const turns = Math.round((s.tRy - base) / 360);
    s.tRy = base + turns * 360;
    kick();
  }, [flipped, kick]);

  useEffect(() => () => cancelAnimationFrame(state.current.raf), []);

  useImperativeHandle(ref, () => ({
    spin() { state.current.tRy += 360; kick(); },
  }), [kick]);

  // ---- pointer interaction ----
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !interactive) return undefined;
    const s = state.current;
    const fine = window.matchMedia('(pointer: fine)').matches;

    const onMove = (e) => {
      const r = stage.getBoundingClientRect();
      const px = clamp((e.clientX - r.left) / r.width, 0, 1);
      const py = clamp((e.clientY - r.top) / r.height, 0, 1);
      s.lx = px * 100; s.ly = py * 100;
      if (s.dragging) {
        const dx = e.clientX - s.startX;
        if (Math.abs(dx) > 4) s.moved = true;
        s.tRy = s.startRy + dx * 0.45;
        s.tRx = clamp((0.5 - py) * 14, -10, 10);
      } else if (fine) {
        const base = Math.round(s.tRy / 180) * 180;
        s.tRy = base + (px - 0.5) * 22;
        s.tRx = (0.5 - py) * 14;
        cb.current.onHover?.(px, py);
      }
      kick();
    };
    const onLeave = () => {
      if (s.dragging) return;
      cb.current.onHover?.(null);
      s.tRy = Math.round(s.tRy / 180) * 180; s.tRx = 0; s.lx = 50; s.ly = 30;
      kick();
    };
    const onDown = (e) => {
      if (e.button != null && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('[data-no-drag]')) return;
      s.dragging = true; s.moved = false; s.startX = e.clientX; s.startRy = s.tRy;
      stage.setPointerCapture?.(e.pointerId);
      stage.classList.add('is-dragging');
    };
    const onUp = (e) => {
      if (!s.dragging) return;
      s.dragging = false;
      stage.releasePointerCapture?.(e.pointerId);
      stage.classList.remove('is-dragging');
      // snap to the nearest face
      const snapped = Math.round(s.tRy / 180) * 180;
      s.tRy = snapped; s.tRx = 0;
      const isBack = Math.abs(((snapped % 360) + 360) % 360) === 180;
      if (!s.moved && e.type === 'pointerup' && cb.current.onTap) {
        const r = stage.getBoundingClientRect();
        cb.current.onTap(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
      }
      if (s.moved && onFlipChange && isBack !== flipped) onFlipChange(isBack);
      kick();
    };

    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
    stage.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
      stage.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [interactive, kick, onFlipChange, flipped]);

  useEffect(() => { paint(); }, [paint]);

  const depth = Array.from({ length: DEPTH_LAYERS }, (_, i) => i + 1);

  return (
    <div
      ref={stageRef}
      className={`c3d ${float && !reduced ? 'c3d--float' : ''} ${interactive ? 'c3d--interactive' : ''} ${className}`}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
    >
      <div className="c3d__floor" aria-hidden="true" />
      <div className="c3d__bob">
        <div ref={bodyRef} className="c3d__body">
          {silhouette && depth.map((i) => (
            <span
              key={i}
              className="c3d__depth"
              aria-hidden="true"
              style={{ '--z': `${(5 - (i * 10) / (DEPTH_LAYERS + 1)).toFixed(2)}px`, '--mask': `url("${silhouette}")` }}
            />
          ))}
          <div className="c3d__face c3d__face--front">
            {front}
            <span className="c3d__sheen" aria-hidden="true" />
          </div>
          <div className="c3d__face c3d__face--back">
            {back}
            <span className="c3d__sheen" aria-hidden="true" />
          </div>
        </div>
      </div>
      {children}
    </div>
  );
});

export default Controller3D;
