import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOut, priceOf } from './catalog.js';
import { stageSrc } from './partImages.js';

/*
 * Selection state + rules of the legacy configurator (docs/configurator-spec.md §2, §3, §6.1),
 * persisted in the same localStorage shape (ps5Config / ps5ConfigOwn).
 */

export const BASE_FRONT = '/assets/controller.webp';
export const BASE_BACK = '/assets/controller_back5.webp';

const Z_PREMADE = 8;
const zColor = (part) => 100 + part.priority * 10;
const zOption = (part) => 100 + part.priority * 10 + 5;

function readSaved(key) {
  try {
    const j = JSON.parse(localStorage.getItem(key) || 'null');
    if (!j || typeof j !== 'object') return null;
    const optionState = {};
    Object.entries(j.optionState || {}).forEach(([k, v]) => {
      optionState[k] = Array.isArray(v) ? v : (v ? [v] : []);
    });
    return { configState: j.configState || {}, optionState, currentSide: j.currentSide === 'back' ? 'back' : 'front' };
  } catch {
    return null;
  }
}

/* Share links: ?build=<base64url json {c:{part:opt}, o:{part:[opt]}}> */
export function encodeBuild(colorByPart, optionsByPart) {
  const c = Object.fromEntries(Object.entries(colorByPart).filter(([, v]) => v));
  const o = Object.fromEntries(Object.entries(optionsByPart).filter(([, v]) => v && v.length));
  const json = JSON.stringify({ c, o });
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeBuild(s) {
  try {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    const j = JSON.parse(decodeURIComponent(escape(atob(b64))));
    return { configState: j.c || {}, optionState: j.o || {} };
  } catch {
    return null;
  }
}

export function useConfigurator(cat, { storageKey, sharedBuild }) {
  const { parts, partsById } = cat;

  const initial = useMemo(() => {
    const fromShare = sharedBuild ? decodeBuild(sharedBuild) : null;
    const saved = fromShare || readSaved(storageKey) || { configState: {}, optionState: {}, currentSide: 'front' };
    const colorByPart = {};
    const optionsByPart = {};
    parts.forEach((p) => {
      const cId = saved.configState[p.id];
      const c = cId ? p.colors.find((e) => e.id === cId) : null;
      colorByPart[p.id] = c && !isOut(c) ? c.id : null;
      const oIds = saved.optionState[p.id] || [];
      optionsByPart[p.id] = oIds.filter((id) => {
        const e = p.options.find((x) => x.id === id);
        return e && !isOut(e);
      });
    });
    return { colorByPart, optionsByPart, side: saved.currentSide || 'front' };
  }, [parts, storageKey, sharedBuild]);

  const [colorByPart, setColorByPart] = useState(initial.colorByPart);
  const [optionsByPart, setOptionsByPart] = useState(initial.optionsByPart);
  const [side, setSide] = useState(initial.side);
  const [selectedPartId, setSelectedPartId] = useState(null);
  const [lastChange, setLastChange] = useState(0);

  // persist (same shape as the legacy script)
  const saveTimer = useRef(0);
  useEffect(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({
          configState: colorByPart,
          optionState: optionsByPart,
          selectedPartId: selectedPartId || 'shell',
          currentPanel: 'options',
          currentSide: side,
        }));
      } catch { /* quota */ }
    }, 150);
    return () => window.clearTimeout(saveTimer.current);
  }, [colorByPart, optionsByPart, selectedPartId, side, storageKey]);

  const colorsHidden = useCallback((partId) => {
    const p = partsById[partId];
    if (!p) return false;
    return (optionsByPart[partId] || []).some((id) => p.options.find((o) => o.id === id)?.disablesColors);
  }, [optionsByPart, partsById]);

  const selectPart = useCallback((partId) => {
    setSelectedPartId(partId);
    const p = partsById[partId];
    if (p && !p.isPremade) setSide(p.side);
  }, [partsById]);

  const applyColor = useCallback((partId, entry) => {
    if (entry && isOut(entry)) return;
    setColorByPart((prev) => ({ ...prev, [partId]: entry ? entry.id : null }));
    setLastChange(Date.now());
  }, []);

  const applyOption = useCallback((partId, entry) => {
    const part = partsById[partId];
    if (!part || !entry || isOut(entry)) return;
    const current = optionsByPart[partId] || [];
    const selected = current.includes(entry.id);

    if (selected) {
      setOptionsByPart((prev) => ({ ...prev, [partId]: current.filter((id) => id !== entry.id) }));
      setLastChange(Date.now());
      return;
    }

    if (part.isPremade) {
      // one design at a time; it resets the regular parts it covers
      const covered = entry.affectedParts && entry.affectedParts.length ? entry.affectedParts : parts.filter((p) => !p.isPremade).map((p) => p.id);
      setOptionsByPart((prev) => {
        const next = { ...prev, [partId]: [entry.id] };
        covered.forEach((pid) => { if (partsById[pid] && !partsById[pid].isPremade) next[pid] = []; });
        return next;
      });
      setColorByPart((prev) => {
        const next = { ...prev };
        covered.forEach((pid) => { if (partsById[pid] && !partsById[pid].isPremade) next[pid] = null; });
        return next;
      });
      setLastChange(Date.now());
      return;
    }

    const byId = (id) => part.options.find((o) => o.id === id);
    const isPlain = (e) => e && !e.exclusiveGroup && !e.allowsMultiple;
    let next = current.filter((id) => {
      const e = byId(id);
      if (!e) return false;
      if (entry.exclusiveGroup && !entry.allowsMultiple && e.exclusiveGroup === entry.exclusiveGroup) return false;
      if (entry.incompatibleWith.includes(id)) return false;
      if (e.incompatibleWith.includes(entry.id)) return false;
      if (isPlain(entry) && isPlain(e)) return false;
      return true;
    });
    next = [...next, entry.id];
    setOptionsByPart((prev) => ({ ...prev, [partId]: next }));
    if (entry.disablesColors) setColorByPart((prev) => ({ ...prev, [partId]: null }));
    setLastChange(Date.now());
  }, [optionsByPart, parts, partsById]);

  const clearPart = useCallback((partId) => {
    setColorByPart((prev) => ({ ...prev, [partId]: null }));
    setOptionsByPart((prev) => ({ ...prev, [partId]: [] }));
    setLastChange(Date.now());
  }, []);

  /* Apply a whole build at once (themes, "surprise me"). colors/options are { partId: id | [ids] };
     parts not listed are cleared unless keep includes them. */
  const applyBuild = useCallback(({ colors = {}, options = {}, keep = [] } = {}) => {
    setColorByPart((prev) => {
      const next = {};
      parts.forEach((p) => {
        if (keep.includes(p.id)) { next[p.id] = prev[p.id] || null; return; }
        const id = colors[p.id];
        const e = id ? p.colors.find((x) => x.id === id) : null;
        next[p.id] = e && !isOut(e) ? e.id : null;
      });
      return next;
    });
    setOptionsByPart((prev) => {
      const next = {};
      parts.forEach((p) => {
        if (keep.includes(p.id)) { next[p.id] = prev[p.id] || []; return; }
        next[p.id] = (options[p.id] || []).filter((id) => { const e = p.options.find((x) => x.id === id); return e && !isOut(e); });
      });
      return next;
    });
    setLastChange(Date.now());
  }, [parts]);

  // ---- undo / redo: snapshots of the two selection maps ----
  const hist = useRef({ past: [], future: [], last: { c: initial.colorByPart, o: initial.optionsByPart }, skip: false });
  const [histVer, setHistVer] = useState(0);
  useEffect(() => {
    const h = hist.current;
    if (h.last.c === colorByPart && h.last.o === optionsByPart) return;
    if (h.skip) { h.skip = false; h.last = { c: colorByPart, o: optionsByPart }; return; }
    h.past.push(h.last);
    if (h.past.length > 60) h.past.shift();
    h.future = [];
    h.last = { c: colorByPart, o: optionsByPart };
    setHistVer((v) => v + 1);
  }, [colorByPart, optionsByPart]);
  const travel = useCallback((from, to) => {
    const h = hist.current;
    if (!h[from].length) return;
    h[to].push(h.last);
    const snap = h[from].pop();
    h.skip = true;
    setColorByPart(snap.c);
    setOptionsByPart(snap.o);
    setLastChange(Date.now());
    setHistVer((v) => v + 1);
  }, []);
  const undo = useCallback(() => travel('past', 'future'), [travel]);
  const redo = useCallback(() => travel('future', 'past'), [travel]);
  const canUndo = histVer >= 0 && hist.current.past.length > 0;
  const canRedo = histVer >= 0 && hist.current.future.length > 0;

  const resetAll = useCallback(() => {
    const c = {}; const o = {};
    parts.forEach((p) => { c[p.id] = null; o[p.id] = []; });
    setColorByPart(c); setOptionsByPart(o);
    setLastChange(Date.now());
  }, [parts]);

  // ---- derived: selections, layers, totals ----
  const selection = useMemo(() => parts.map((p) => {
    const color = colorByPart[p.id] ? p.colors.find((e) => e.id === colorByPart[p.id]) || null : null;
    const options = (optionsByPart[p.id] || [])
      .map((id) => p.options.find((e) => e.id === id))
      .filter((e) => e && !isOut(e));
    return { part: p, color: color && !isOut(color) ? color : null, options };
  }), [parts, colorByPart, optionsByPart]);

  const layers = useMemo(() => {
    const front = [{ src: BASE_FRONT, zIndex: 1, key: 'base-f', order: -1 }];
    const back = [{ src: BASE_BACK, zIndex: 1, key: 'base-b', order: -1 }];
    const faceOf = (s) => (s === 'back' ? back : front);
    const other = (s) => (s === 'back' ? 'front' : 'back');

    selection.forEach(({ part, color, options }) => {
      if (part.isPremade) {
        const active = [...options].sort((a, b) => a.priority - b.priority).pop();
        if (active) {
          if (active.image) front.push({ src: active.image, zIndex: Z_PREMADE, key: `pm-f-${active.id}`, order: part.index, partId: part.id });
          if (active.secondImage) back.push({ src: active.secondImage, zIndex: Z_PREMADE, key: `pm-b-${active.id}`, order: part.index, partId: part.id });
        }
        return;
      }
      if (color) {
        if (color.image) faceOf(part.side).push({ src: color.image, zIndex: zColor(part), key: `c-${part.id}-m`, order: part.index, partId: part.id, main: true });
        if (color.secondImage) faceOf(other(part.side)).push({ src: color.secondImage, zIndex: zColor(part), key: `c-${part.id}-o`, order: part.index, partId: part.id });
      }
      const sorted = [...options].sort((a, b) => a.priority - b.priority);
      const mainOpt = [...sorted].reverse().find((e) => e.image);
      const oppOpt = [...sorted].reverse().find((e) => e.secondImage);
      if (mainOpt) faceOf(part.side).push({ src: mainOpt.image, zIndex: zOption(part), key: `o-${part.id}-m`, order: part.index, partId: part.id, main: true });
      if (oppOpt) faceOf(other(part.side)).push({ src: oppOpt.secondImage, zIndex: zOption(part), key: `o-${part.id}-o`, order: part.index, partId: part.id });
    });

    const sort = (a, b) => (a.zIndex - b.zIndex) || (a.order - b.order);
    return { front: front.sort(sort), back: back.sort(sort) };
  }, [selection]);

  const totals = useMemo(() => {
    let parts = 0;
    let saved = 0;
    selection.forEach(({ part, color, options }) => {
      if (color) { const p = priceOf(color, part); parts += p.price; saved += p.originalPrice - p.price; }
      options.forEach((o) => { const p = priceOf(o, part); parts += p.price; saved += p.originalPrice - p.price; });
    });
    const base = cat.basePrice;
    const baseSaved = Math.max(0, (cat.baseOriginalPrice || 0) - base);
    const round = (n) => Math.round(n * 1000) / 1000;
    return { base, parts: round(parts), total: round(base + parts), saved: round(saved + baseSaved) };
  }, [selection, cat.basePrice, cat.baseOriginalPrice]);

  const hasCustomization = useMemo(
    () => selection.some(({ color, options }) => color || options.some((o) => o.key !== 'standard')),
    [selection]
  );

  const shareCode = useMemo(() => encodeBuild(colorByPart, optionsByPart), [colorByPart, optionsByPart]);

  return {
    colorByPart, optionsByPart, side, setSide, selectedPartId, selectPart, setSelectedPartId,
    applyColor, applyOption, clearPart, resetAll, colorsHidden, applyBuild, undo, redo, canUndo, canRedo,
    selection, layers, totals, hasCustomization, shareCode, lastChange,
  };
}

/* ---------- Cart item (identical shape to the legacy script, §4.2) ---------- */
const cloneEntry = (e, part) => e && ({
  key: e.key, id: e.id, valName: e.valName, name: e.name, hex: e.hex,
  price: priceOf(e, part).price, originalPrice: e.price,
  qty: e.qty, type: e.type, isGamemode: e.isGamemode, isPremade: e.isPremade, isCustom: e.isCustom,
  image: e.image, secondImage: e.secondImage, icon: e.icon, isTransparent: e.isTransparent,
  affectedParts: e.affectedParts, allowsMultiple: e.allowsMultiple, exclusiveGroup: e.exclusiveGroup,
  disablesColors: e.disablesColors, incompatibleWith: e.incompatibleWith, priority: e.priority,
});

export function buildCartItem({ selection, layers, totals, names, ownControllerMode, localMode }) {
  const partsOut = {};
  selection.forEach(({ part, color, options }) => {
    const topMain = [...layers.front, ...layers.back].filter((l) => l.partId === part.id && l.main).pop();
    partsOut[part.id] = {
      color: cloneEntry(color, part) || null,
      option: options[0] ? cloneEntry(options[0], part) : null,
      options: options.map((o) => cloneEntry(o, part)),
      renderImage: topMain ? topMain.src : null,
      transparency: Boolean(color && color.isTransparent),
    };
  });
  const toPreview = (list) => list.map((l) => ({ src: l.src, opacity: 1, zIndex: l.zIndex }));
  return {
    id: Date.now(),
    name: names.current,
    nameAr: names.ar,
    nameEn: names.en,
    total: totals.total,
    unitPrice: totals.total,
    quantity: 1,
    parts: partsOut,
    previewFrontLayers: toPreview(layers.front),
    previewBackLayers: toPreview(layers.back),
    previewFront: '',
    previewBack: '',
    customerOwnController: ownControllerMode,
    skipBaseController: ownControllerMode,
    localCheckout: localMode,
    productKind: 'configurator',
  };
}

/* JPEG preview for cart/admin (583×384 like the legacy canvas). Fails soft when the CDN blocks CORS. */
export async function renderPreviewJpeg(layerList) {
  const W = 583; const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#141829';
  ctx.fillRect(0, 0, W, H);
  const load = (src) => new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  const imgs = await Promise.all(layerList.map((l) => load(stageSrc(l.src))));
  // a missing layer would give a wrong picture (e.g. a plain white controller): no picture is better
  if (imgs.some((img) => !img)) return '';
  imgs.forEach((img) => {
    const s = Math.min(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * s; const h = img.naturalHeight * s;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  });
  try {
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return '';
  }
}
