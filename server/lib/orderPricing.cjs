"use strict";

/*
 * Server-side price check for storefront carts.
 *
 * Recomputes every cart line from the database (base controller + selected configurator
 * options with discounts, artist products + upgrades, normal items), shipping (with free
 * shipping) and the discount code, and compares it with what the browser sent.
 *
 * Mode (env PRICE_VERIFICATION_MODE):
 *   off     - do nothing
 *   log     - (default) compute, log mismatches and store them on the order as `pricingCheck`
 *   enforce - additionally refuse Tap charges / unpaid orders whose total does not match
 */

const {
  roundBhd,
  effectiveOptionPrice,
  effectiveBasePrice,
  resolveFreeShippingThreshold,
  qualifiesForFreeShipping,
  computeShippingBhd
} = require("./pricing.cjs");

const LINE_TOLERANCE_BHD = 0.005;
const TOTAL_TOLERANCE_BHD = 0.01;

/*
 * Artist shop upgrades. KEEP IN SYNC with SHOP_UPGRADES in src/data/artists.js
 * (the storefront hard-codes them; they are not in the database).
 */
const SHOP_UPGRADES = [
  { id: "mouse-clicks", price: 8, nameEn: "Mouse Clicks", nameAr: "نقرات الماوس" },
  { id: "xl-battery", price: 7, nameEn: "XL Battery", nameAr: "بطارية XL" },
  { id: "tmr-analog", price: 19, nameEn: "TMR Analog", nameAr: "أنالوج TMR" }
];

function getPriceVerificationMode() {
  const raw = String(process.env.PRICE_VERIFICATION_MODE || "log").trim().toLowerCase();
  return raw === "off" || raw === "enforce" ? raw : "log";
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function lineQuantity(item) {
  const q = num(item && item.quantity, 1);
  return q > 0 ? Math.floor(q) : 1;
}

function clientUnitPrice(item) {
  if (!item) return 0;
  if (item.unitPrice != null) return num(item.unitPrice, 0);
  return num(item.total, 0);
}

function createDocCache(db) {
  const cache = new Map();
  return async function getDoc(path) {
    if (!path) return null;
    if (cache.has(path)) return cache.get(path);
    const promise = db.doc(path).get().then((snap) => (snap.exists ? (snap.data() || {}) : null));
    cache.set(path, promise);
    return promise;
  };
}

function isConfiguratorLine(item) {
  return Boolean(item && item.parts && typeof item.parts === "object" && !Array.isArray(item.parts));
}

function isArtistLine(item) {
  const p = String((item && item.inventoryDocPath) || "");
  return (item && item.productKind === "artist") || p.startsWith("artist_products/");
}

function upgradesForArtistLine(item) {
  if (Array.isArray(item.upgradeIds)) {
    return SHOP_UPGRADES.filter((u) => item.upgradeIds.includes(u.id));
  }
  /* Legacy lines only carry the upgrade label as a key of `config` (see src/utils/shopCart.js). */
  const keys = item.config && typeof item.config === "object" ? Object.keys(item.config) : [];
  return SHOP_UPGRADES.filter((u) => keys.includes(u.nameEn) || keys.includes(u.nameAr));
}

async function priceConfiguratorLine(item, ctx) {
  const notes = [];
  let verifiable = true;
  const ownController = Boolean(item.customerOwnController || item.skipBaseController);
  const base = ownController ? { price: 0, originalPrice: 0, discount: null } : effectiveBasePrice(ctx.baseSettings, ctx.now);
  let unit = base.price;
  const components = [{ kind: "base", price: base.price, originalPrice: base.originalPrice, discount: base.discount }];

  for (const [partId, state] of Object.entries(item.parts || {})) {
    if (!state || typeof state !== "object") continue;
    const part = await ctx.getDoc(`configurator_parts/${partId}`);
    const selections = [];
    if (state.color && state.color.key) selections.push({ kind: "color", sel: state.color });
    const opts = Array.isArray(state.options) ? state.options : (state.option ? [state.option] : []);
    const seen = new Set();
    opts.forEach((o) => {
      if (!o || !o.key || seen.has(o.key)) return;
      seen.add(o.key);
      selections.push({ kind: "option", sel: o });
    });

    for (const { kind, sel } of selections) {
      const key = String(sel.key);
      const option = key.includes("/") ? null : await ctx.getDoc(`configurator_parts/${partId}/options/${key}`);
      if (!option) {
        const fallback = num(sel.price, 0);
        /* An unknown key cannot be priced from the DB; only the legacy "standard" placeholder at 0 is fine. */
        if (fallback > 0 || key !== "standard") {
          verifiable = false;
          notes.push(`unknown_option:${partId}/${key}`);
        }
        unit += fallback;
        components.push({ kind, partId, key, price: fallback, unresolved: true });
        continue;
      }
      const priced = effectiveOptionPrice(option, part, ctx.now);
      unit += priced.price;
      components.push({ kind, partId, key, price: priced.price, originalPrice: priced.originalPrice, discount: priced.discount });
    }
  }

  return { kind: "configurator", unitPrice: roundBhd(unit), verifiable, notes, components };
}

async function priceArtistLine(item, ctx) {
  const notes = [];
  let path = String(item.inventoryDocPath || "");
  if (!path.startsWith("artist_products/") && item.productId) path = `artist_products/${item.productId}`;
  const doc = path ? await ctx.getDoc(path) : null;
  if (!doc) {
    return { kind: "artist", unitPrice: clientUnitPrice(item), verifiable: false, notes: [`unknown_product:${path || "?"}`], components: [] };
  }
  const basePrice = num(doc.sellPrice != null ? doc.sellPrice : doc.price, 0);
  const upgrades = upgradesForArtistLine(item);
  const unit = basePrice + upgrades.reduce((sum, u) => sum + u.price, 0);
  return {
    kind: "artist",
    unitPrice: roundBhd(unit),
    verifiable: true,
    notes,
    components: [{ kind: "product", path, price: basePrice }, ...upgrades.map((u) => ({ kind: "upgrade", id: u.id, price: u.price }))]
  };
}

async function priceNormalLine(item, ctx) {
  const path = String(item.inventoryDocPath || "");
  const doc = path.startsWith("items/") ? await ctx.getDoc(path) : null;
  if (!doc) {
    return { kind: "other", unitPrice: clientUnitPrice(item), verifiable: false, notes: ["unknown_item"], components: [] };
  }
  const price = num(doc.sellPrice, 0) || num(doc.price, 0);
  return { kind: "item", unitPrice: roundBhd(price), verifiable: true, notes: [], components: [{ kind: "item", path, price }] };
}

async function priceLine(item, ctx) {
  if (isConfiguratorLine(item)) return priceConfiguratorLine(item, ctx);
  if (isArtistLine(item)) return priceArtistLine(item, ctx);
  return priceNormalLine(item, ctx);
}

/**
 * @param {object} db Firestore-shaped db (PgFirestore)
 * @param {object} body storefront order payload (createOrder / Tap body.order)
 * @param {{ now?: Date, adminSettings?: object, validateDiscount?: Function }} [opts]
 */
async function computeServerQuote(db, body, opts = {}) {
  const now = opts.now || new Date();
  const getDoc = createDocCache(db);
  const baseSettings = (await getDoc("configurator_settings/general")) || {};
  const adminSettings = opts.adminSettings || (await getDoc("admin_settings/general")) || {};
  const ctx = { now, getDoc, baseSettings };

  const items = Array.isArray(body && body.cart) ? body.cart : [];
  const lines = [];
  let subtotal = 0;
  let clientSubtotal = 0;
  let itemsCount = 0;
  let verifiable = items.length > 0;

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] || {};
    const quantity = lineQuantity(item);
    const priced = await priceLine(item, ctx);
    const client = roundBhd(clientUnitPrice(item));
    const ok = Math.abs(priced.unitPrice - client) <= LINE_TOLERANCE_BHD;
    if (!priced.verifiable) verifiable = false;
    subtotal += priced.unitPrice * quantity;
    clientSubtotal += client * quantity;
    itemsCount += quantity;
    lines.push({
      index,
      kind: priced.kind,
      name: item.name || "",
      quantity,
      clientUnitPrice: client,
      serverUnitPrice: priced.unitPrice,
      ok,
      verifiable: priced.verifiable,
      notes: priced.notes,
      components: priced.components
    });
  }

  subtotal = roundBhd(subtotal);
  const freeShippingThreshold = resolveFreeShippingThreshold(adminSettings.freeShippingThreshold);
  const shippingMethod = body.shippingMethod || (body.shippingType === "pickup" ? "pickup" : "delivery");
  const shippingCost = computeShippingBhd({
    country: body.country,
    shippingMethod,
    itemsCount,
    subtotal,
    threshold: freeShippingThreshold,
    localCheckout: body.localCheckout
  });

  let discountAmount = 0;
  let discountError = "";
  if (typeof opts.validateDiscount === "function" && body.discountCode) {
    const res = await opts.validateDiscount(db, body.discountCode, { subtotal, shippingCost });
    if (res && res.ok) discountAmount = num(res.discountAmount, 0);
    else discountError = (res && res.error) || "discount_invalid";
  }

  const total = roundBhd(Math.max(0, subtotal + shippingCost - discountAmount));
  const clientTotal = roundBhd(num(body.total, 0));
  const mismatches = [];
  lines.forEach((l) => {
    if (!l.ok) mismatches.push({ type: "line", index: l.index, client: l.clientUnitPrice, server: l.serverUnitPrice });
  });
  const clientShipping = roundBhd(num(body.shippingCost, 0));
  if (Math.abs(clientShipping - shippingCost) > LINE_TOLERANCE_BHD) {
    mismatches.push({ type: "shipping", client: clientShipping, server: shippingCost });
  }
  if (Math.abs(clientTotal - total) > TOTAL_TOLERANCE_BHD) {
    mismatches.push({ type: "total", client: clientTotal, server: total });
  }

  return {
    currency: "BHD",
    lines,
    subtotal,
    clientSubtotal: roundBhd(clientSubtotal),
    itemsCount,
    shippingCost,
    freeShippingThreshold,
    freeShipping: qualifiesForFreeShipping(subtotal, freeShippingThreshold),
    discountCode: String(body.discountCode || "").trim().toUpperCase(),
    discountAmount: roundBhd(discountAmount),
    discountError,
    total,
    clientTotal,
    verifiable,
    status: mismatches.length ? "mismatch" : (verifiable ? "ok" : "unverifiable"),
    mismatches
  };
}

/** Compact form stored on the order document. */
function summarizeQuoteForOrder(quote, mode) {
  return {
    mode,
    status: quote.status,
    checkedAt: new Date().toISOString(),
    serverSubtotal: quote.subtotal,
    serverShipping: quote.shippingCost,
    serverDiscount: quote.discountAmount,
    serverTotal: quote.total,
    clientTotal: quote.clientTotal,
    mismatches: quote.mismatches.slice(0, 20),
    lineNotes: quote.lines.filter((l) => l.notes.length).map((l) => ({ index: l.index, notes: l.notes })).slice(0, 20)
  };
}

/** Strip per-component internals for the public quote endpoint. */
function publicQuote(quote) {
  return {
    currency: quote.currency,
    subtotal: quote.subtotal,
    shippingCost: quote.shippingCost,
    freeShipping: quote.freeShipping,
    freeShippingThreshold: quote.freeShippingThreshold,
    discountCode: quote.discountCode,
    discountAmount: quote.discountAmount,
    discountError: quote.discountError,
    total: quote.total,
    status: quote.status,
    lines: quote.lines.map((l) => ({
      index: l.index,
      quantity: l.quantity,
      unitPrice: l.serverUnitPrice,
      clientUnitPrice: l.clientUnitPrice,
      ok: l.ok,
      verifiable: l.verifiable,
      components: l.components.map((c) => ({
        kind: c.kind,
        partId: c.partId,
        key: c.key,
        id: c.id,
        price: c.price,
        originalPrice: c.originalPrice,
        discount: c.discount || null
      }))
    }))
  };
}

module.exports = {
  SHOP_UPGRADES,
  LINE_TOLERANCE_BHD,
  TOTAL_TOLERANCE_BHD,
  getPriceVerificationMode,
  computeServerQuote,
  summarizeQuoteForOrder,
  publicQuote
};
