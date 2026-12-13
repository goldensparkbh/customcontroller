/*
 * Shared pricing rules (browser / storefront copy, ESM, no React).
 *
 * KEEP IN SYNC with server/lib/pricing.cjs (the server CommonJS twin). The logic must be
 * identical; server/test/pricing.test.cjs loads both files and checks they agree.
 *
 * All money values are BHD with 3 decimals (fils).
 */

const FREE_SHIPPING_THRESHOLD_BHD_DEFAULT = 60;

/* Storefront shipping rates (mirrors src/pages/Checkout.jsx). */
const SHIPPING_RATES_BHD = Object.freeze({
  bahrainDelivery: 2,
  bahrainPickup: 0,
  internationalPerPair: 5
});

function toNumber(value, fallback = 0) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string" && value.trim() === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function roundBhd(value) {
  const n = toNumber(value, 0);
  return Math.round((n + (n >= 0 ? Number.EPSILON : -Number.EPSILON)) * 1000) / 1000;
}

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "object") {
    if (typeof value.toDate === "function") return parseDate(value.toDate());
    const seconds = value.seconds != null ? value.seconds : value._seconds;
    if (seconds != null) return parseDate(new Date(Number(seconds) * 1000));
    return null;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  /* A bare date ("2026-12-31") means the discount runs through the end of that day (UTC). */
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isTruthyFlag(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

/**
 * Returns the active discount configured on a record ({ discountType, discountValue,
 * discountActive, discountEndsAt, discountStartsAt? }) or null.
 */
function getActiveDiscount(record, now = new Date()) {
  if (!record || typeof record !== "object") return null;
  if (!isTruthyFlag(record.discountActive)) return null;
  const rawType = String(record.discountType || "").trim().toLowerCase();
  const type = rawType === "percent" ? "percent" : (rawType === "amount" || rawType === "fixed" ? "amount" : null);
  if (!type) return null;
  let value = toNumber(record.discountValue, 0);
  if (!(value > 0)) return null;
  if (type === "percent") value = Math.min(100, value);
  const at = parseDate(now) || new Date();
  const endsAt = parseDate(record.discountEndsAt);
  if (endsAt && at.getTime() > endsAt.getTime()) return null;
  const startsAt = parseDate(record.discountStartsAt);
  if (startsAt && at.getTime() < startsAt.getTime()) return null;
  return { type, value, endsAt: endsAt ? endsAt.toISOString() : null };
}

function applyDiscount(price, discount) {
  const base = roundBhd(price);
  if (!discount || !(base > 0)) return base;
  if (discount.type === "percent") return roundBhd(Math.max(0, base * (1 - discount.value / 100)));
  return roundBhd(Math.max(0, base - discount.value));
}

function buildPriceResult(originalPrice, discount, source) {
  const original = roundBhd(Math.max(0, originalPrice));
  if (!discount || !(original > 0)) return { price: original, originalPrice: original, discount: null };
  const price = applyDiscount(original, discount);
  if (!(price < original)) return { price: original, originalPrice: original, discount: null };
  return {
    price,
    originalPrice: original,
    discount: { type: discount.type, value: discount.value, source, endsAt: discount.endsAt }
  };
}

/** List price of a configurator option (same rule as public/configurator-logic.js). */
function getOptionListPrice(option) {
  if (!option || typeof option !== "object") return 0;
  return toNumber(option.sellPrice != null ? option.sellPrice : option.price, 0);
}

/**
 * Effective price of a configurator option. The option's own active discount wins;
 * otherwise the part-level discount applies.
 * @returns {{ price:number, originalPrice:number, discount: null | { type:'percent'|'amount', value:number, source:'option'|'part', endsAt:string|null } }}
 */
function effectiveOptionPrice(option, part, now = new Date()) {
  const own = getActiveDiscount(option, now);
  if (own) return buildPriceResult(getOptionListPrice(option), own, "option");
  const partDiscount = getActiveDiscount(part, now);
  return buildPriceResult(getOptionListPrice(option), partDiscount, "part");
}

/** List price of the base controller (same rule as GET /store-api/configurator/catalog). */
function getBaseListPrice(settings) {
  if (!settings || typeof settings !== "object") return 0;
  return toNumber(settings.basePrice, 0) || toNumber(settings.sellPrice, 0) || 0;
}

/** Effective base controller price from `configurator_settings/general`. */
function effectiveBasePrice(settings, now = new Date()) {
  return buildPriceResult(getBaseListPrice(settings), getActiveDiscount(settings, now), "base");
}

/** Threshold from admin settings; null/'' -> default 60, 0 or negative -> feature off. */
function resolveFreeShippingThreshold(value) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return FREE_SHIPPING_THRESHOLD_BHD_DEFAULT;
  }
  const n = toNumber(value, FREE_SHIPPING_THRESHOLD_BHD_DEFAULT);
  return n > 0 ? roundBhd(n) : 0;
}

function qualifiesForFreeShipping(subtotalBhd, threshold = FREE_SHIPPING_THRESHOLD_BHD_DEFAULT) {
  const t = resolveFreeShippingThreshold(threshold);
  if (!(t > 0)) return false;
  return roundBhd(subtotalBhd) >= t;
}

/**
 * Shipping cost in BHD, same rules as the storefront checkout plus free shipping.
 * Bahrain (or in-store "local" checkout): pickup 0, delivery 2. Elsewhere: 5 per pair of items.
 */
function computeShippingBhd({ country, shippingMethod, itemsCount, subtotal, threshold, localCheckout } = {}) {
  const method = String(shippingMethod || "").toLowerCase();
  const isBahrain = Boolean(localCheckout) || String(country || "").toUpperCase() === "BH";
  let cost;
  if (isBahrain) {
    cost = method === "pickup" ? SHIPPING_RATES_BHD.bahrainPickup : SHIPPING_RATES_BHD.bahrainDelivery;
  } else {
    const count = Math.max(0, Math.floor(toNumber(itemsCount, 0)));
    cost = Math.ceil(count / 2) * SHIPPING_RATES_BHD.internationalPerPair;
  }
  if (cost > 0 && qualifiesForFreeShipping(subtotal, threshold)) return 0;
  return roundBhd(cost);
}

export {
  FREE_SHIPPING_THRESHOLD_BHD_DEFAULT,
  SHIPPING_RATES_BHD,
  roundBhd,
  parseDate,
  getActiveDiscount,
  applyDiscount,
  getOptionListPrice,
  getBaseListPrice,
  effectiveOptionPrice,
  effectiveBasePrice,
  resolveFreeShippingThreshold,
  qualifiesForFreeShipping,
  computeShippingBhd
};
