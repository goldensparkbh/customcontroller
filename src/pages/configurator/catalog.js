/*
 * Configurator catalog: normalisation, labels and pricing.
 * Mirrors the legacy public/configurator-logic.js rules (see docs/configurator-spec.md).
 */
import { CC_PART_LABELS } from '../../i18n.cc.js';
import { buildInventoryPayload } from '../admin/inventoryPricing';
import { effectiveOptionPrice, effectiveBasePrice, applyDiscount as sharedApply } from '../../lib/pricing.js';

/* ---------- Part labels (real catalog ids) ---------- */
export const PART_LABELS = CC_PART_LABELS;

/* Display order of the part tiles (mockup order). Unknown parts go last, in catalog order. */
const TILE_ORDER = ['shell', 'trimpiece', 'Buttons', 'Touch Pad', 'PS Logo', 'Sticks', 'Triggers', 'backshell', 'Kit', 'Upgardes', 'Upgrades'];

export function partLabel(part, lang) {
  if (!part) return '';
  const own = lang === 'ar' ? part.titleAr : part.titleEn;
  if (own) return own;
  const map = PART_LABELS[part.id];
  return (map && map[lang]) || part.title || part.id;
}

/* ---------- Option names: DB stores one language; translate the common ones ---------- */
const WORDS_AR = {
  black: 'أسود', white: 'أبيض', red: 'أحمر', green: 'أخضر', pink: 'وردي', purple: 'بنفسجي', yellow: 'أصفر',
  gold: 'ذهبي', charcoal: 'فحمي', crimson: 'قرمزي', 'sky blue': 'أزرق سماوي', 'royal blue': 'أزرق ملكي', blue: 'أزرق',
  'carbon fiber': 'كاربون فايبر', 'original black': 'أسود أصلي', 'original white': 'أبيض أصلي',
  'matte sky blue': 'أزرق سماوي مطفي', 'vibrant purple': 'بنفسجي فاقع',
};
const EXACT = {
  'عادي': { en: 'Standard' },
  'ازرار اضافية': { en: 'Extra back buttons' },
  'انالوق عادي': { en: 'Standard sticks' },
  'انالوق TMR': { en: 'TMR sticks' },
  'إكستندرز': { en: 'Extenders' },
  'إزالة الهزازات': { en: 'Remove vibration motors' },
  'كلكّات الماوس': { en: 'Mouse-click buttons' },
  'بطارية (2000mAh ) XL': { en: 'XL battery (2000 mAh)' },
  'بطارية XXL (2650 mAh)': { en: 'XXL battery (2650 mAh)' },
  'Anti-Slip Grip': { ar: 'مقبض مانع للانزلاق' },
  'Anti-Slip Grip 2': { ar: 'مقبض مانع للانزلاق 2' },
  'Changeable Heights': { ar: 'أنالوج بارتفاعات متغيّرة' },
  'RGB Buttons': { ar: 'أزرار RGB' },
  'Classic Edtion': { en: 'Classic Edition', ar: 'الإصدار الكلاسيكي' },
};
const isArabic = (s) => /[؀-ۿ]/.test(s);

export function optionLabel(opt, lang) {
  if (!opt) return '';
  const own = lang === 'ar' ? opt.nameAr : opt.nameEn;
  if (own) return own;
  const name = String(opt.name || '').trim();
  const exact = EXACT[name];
  if (exact && exact[lang]) return exact[lang];
  if (lang === 'ar' && !isArabic(name) && opt.type !== 'premade') {
    const low = name.toLowerCase();
    const trans = /^transparent\s+/i.test(name);
    const core = trans ? low.replace(/^transparent\s+/, '') : low;
    const w = WORDS_AR[core];
    if (w) return trans ? `${w} شفاف` : w;
  }
  return name;
}

/* ---------- Discounts: shared rules in src/lib/pricing.js (server has the same twin) ---------- */
export function applyDiscount(price, discount) { return sharedApply(price, discount); }

/** { price, originalPrice, discount } for an option, honouring an option or part level discount. */
export function priceOf(opt, part, now = new Date()) {
  return effectiveOptionPrice(opt, part, now);
}

/* ---------- Catalog normalisation ---------- */
const normalizeOption = (raw) => ({
  id: raw.id,
  ...raw,
  ...buildInventoryPayload(raw.inventoryDetails, {
    purchasePrice: raw.purchasePrice ?? 0,
    sellPrice: raw.sellPrice ?? raw.price ?? 0,
  }, { quantity: raw.quantity ?? 0 }),
});

function classify(part, raw) {
  const type = String(raw.type || 'color').toLowerCase();
  const isPremade = type === 'premade';
  const nameLow = String(raw.name || '').toLowerCase();
  const isGamemode = !isPremade && (type === 'gamemode' || nameLow.includes('gamemode') || nameLow.includes('performance'));
  const isCustom = type === 'custom';
  const qtyRaw = raw.quantity;
  const qty = qtyRaw === null || qtyRaw === undefined || qtyRaw === '' ? null : Number(qtyRaw);
  return {
    key: raw.id,
    id: raw.id,
    valName: raw.name || '',
    name: raw.name || '',
    nameAr: raw.nameAr || '',
    nameEn: raw.nameEn || '',
    hex: raw.hex || raw.name,
    price: Number(raw.sellPrice ?? raw.price) || 0,
    qty: Number.isFinite(qty) ? qty : null,
    type: isPremade ? 'premade' : (isGamemode ? 'gamemode' : 'color'),
    rawType: type,
    isGamemode,
    isPremade,
    isCustom,
    image: raw.image || '',
    secondImage: raw.secondImage || '',
    icon: raw.icon || ((isGamemode || isPremade) && raw.image ? raw.image : null),
    isTransparent: nameLow.includes('trans'),
    affectedParts: Array.isArray(raw.affectedParts) && raw.affectedParts.length ? raw.affectedParts : (isPremade ? null : [part.id]),
    allowsMultiple: Boolean(raw.allowsMultiple),
    exclusiveGroup: raw.exclusiveGroup ? String(raw.exclusiveGroup) : null,
    disablesColors: Boolean(raw.disablesColors),
    incompatibleWith: Array.isArray(raw.incompatibleWith) ? raw.incompatibleWith : [],
    priority: Number(raw.priority) || (isPremade ? -10 : 1),
    discountActive: raw.discountActive,
    discountType: raw.discountType,
    discountValue: raw.discountValue,
    discountEndsAt: raw.discountEndsAt,
    discountStartsAt: raw.discountStartsAt,
  };
}

export const isOut = (entry) => entry && entry.qty !== null && entry.qty <= 0;

/**
 * @returns {{ parts: object[], partsById: Record<string, object>, basePrice: number, baseQty: number|null, baseDiscount: object|null }}
 */
export function normalizeCatalog(catalog, { ownControllerMode = false } = {}) {
  const partsIn = Array.isArray(catalog && catalog.parts) ? catalog.parts : [];
  const parts = partsIn.map((p, index) => {
    const isPremadePart = p.componentType === 'premade';
    const opts = (p.options || []).map(normalizeOption).filter((o) => o.active !== false);
    const colors = [];
    const options = [];
    opts.forEach((raw) => {
      const e = classify(p, raw);
      if (isPremadePart && !e.isPremade) return;
      if (!isPremadePart && e.isPremade) return;
      if (e.isPremade || e.isGamemode) options.push(e); else colors.push(e);
    });
    return {
      id: p.id,
      index,
      title: p.title || p.id,
      titleAr: p.titleAr || '',
      titleEn: p.titleEn || '',
      icon: p.icon || '',
      side: p.side === 'back' ? 'back' : 'front',
      priority: Number(p.priority) || 1,
      isPremade: isPremadePart,
      hidden: Boolean(p.hiddenUI),
      colors,
      options,
      discountActive: p.discountActive,
      discountType: p.discountType,
      discountValue: p.discountValue,
      discountEndsAt: p.discountEndsAt,
      discountStartsAt: p.discountStartsAt,
    };
  }).filter((p) => !p.hidden && (p.colors.length || p.options.length));

  parts.sort((a, b) => {
    const ia = TILE_ORDER.indexOf(a.id); const ib = TILE_ORDER.indexOf(b.id);
    return (ia < 0 ? 99 + a.index : ia) - (ib < 0 ? 99 + b.index : ib);
  });

  const partsById = Object.fromEntries(parts.map((p) => [p.id, p]));
  const base = effectiveBasePrice({ basePrice: catalog && catalog.basePrice, ...((catalog && catalog.baseDiscount) || {}) });
  const rawBase = base.originalPrice;
  const basePrice = ownControllerMode ? 0 : base.price;
  const baseQty = ownControllerMode ? null : (catalog && catalog.baseQuantity != null ? Number(catalog.baseQuantity) : null);
  return {
    parts,
    partsById,
    basePrice,
    baseOriginalPrice: ownControllerMode ? 0 : rawBase,
    baseQty,
    baseLowStock: Number(catalog && catalog.baseControllerLowStockThreshold),
  };
}
