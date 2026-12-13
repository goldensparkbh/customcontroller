"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const pricing = require("../lib/pricing.cjs");
const orderPricing = require("../lib/orderPricing.cjs");

const NOW = new Date("2026-12-06T12:00:00Z");

test("option without discount keeps its sell price", () => {
  const r = pricing.effectiveOptionPrice({ sellPrice: 5, price: 9 }, {}, NOW);
  assert.deepEqual(r, { price: 5, originalPrice: 5, discount: null });
});

test("option falls back to price when sellPrice is missing", () => {
  assert.equal(pricing.effectiveOptionPrice({ price: "4.5" }, null, NOW).price, 4.5);
  assert.equal(pricing.effectiveOptionPrice({}, null, NOW).price, 0);
});

test("percent discount on option, rounded to fils", () => {
  const r = pricing.effectiveOptionPrice(
    { sellPrice: 7.5, discountType: "percent", discountValue: 15, discountActive: true },
    {},
    NOW
  );
  assert.equal(r.price, 6.375);
  assert.equal(r.originalPrice, 7.5);
  assert.equal(r.discount.type, "percent");
  assert.equal(r.discount.value, 15);
  assert.equal(r.discount.source, "option");
});

test("amount discount never goes below zero", () => {
  const r = pricing.effectiveOptionPrice(
    { sellPrice: 3, discountType: "amount", discountValue: 10, discountActive: true },
    {},
    NOW
  );
  assert.equal(r.price, 0);
  assert.equal(r.originalPrice, 3);
});

test("inactive, zero or expired discounts are ignored", () => {
  const base = { sellPrice: 10, discountType: "percent", discountValue: 20 };
  assert.equal(pricing.effectiveOptionPrice({ ...base, discountActive: false }, {}, NOW).discount, null);
  assert.equal(pricing.effectiveOptionPrice({ ...base, discountActive: true, discountValue: 0 }, {}, NOW).discount, null);
  assert.equal(
    pricing.effectiveOptionPrice({ ...base, discountActive: true, discountEndsAt: "2026-12-01T00:00:00Z" }, {}, NOW).discount,
    null
  );
  assert.equal(
    pricing.effectiveOptionPrice({ ...base, discountActive: true, discountEndsAt: "2026-12-31" }, {}, NOW).price,
    8
  );
});

test("date-only end date lasts the whole day (UTC)", () => {
  const opt = { sellPrice: 10, discountType: "amount", discountValue: 1, discountActive: true, discountEndsAt: "2026-12-06" };
  assert.equal(pricing.effectiveOptionPrice(opt, {}, new Date("2026-12-06T23:00:00Z")).price, 9);
  assert.equal(pricing.effectiveOptionPrice(opt, {}, new Date("2026-12-07T00:00:01Z")).price, 10);
});

test("part discount applies unless the option has its own active discount", () => {
  const part = { discountType: "percent", discountValue: 50, discountActive: true };
  const plain = pricing.effectiveOptionPrice({ sellPrice: 8 }, part, NOW);
  assert.equal(plain.price, 4);
  assert.equal(plain.discount.source, "part");

  const own = pricing.effectiveOptionPrice(
    { sellPrice: 8, discountType: "amount", discountValue: 1, discountActive: true },
    part,
    NOW
  );
  assert.equal(own.price, 7);
  assert.equal(own.discount.source, "option");

  const ownInactive = pricing.effectiveOptionPrice(
    { sellPrice: 8, discountType: "amount", discountValue: 1, discountActive: false },
    part,
    NOW
  );
  assert.equal(ownInactive.price, 4);
});

test("free option stays free and reports no discount", () => {
  const r = pricing.effectiveOptionPrice({ sellPrice: 0 }, { discountType: "percent", discountValue: 10, discountActive: true }, NOW);
  assert.deepEqual(r, { price: 0, originalPrice: 0, discount: null });
});

test("base controller price and discount", () => {
  assert.equal(pricing.effectiveBasePrice({ basePrice: 30 }, NOW).price, 30);
  assert.equal(pricing.effectiveBasePrice({ sellPrice: 25 }, NOW).price, 25);
  const r = pricing.effectiveBasePrice({ basePrice: 30, discountType: "amount", discountValue: 5, discountActive: true }, NOW);
  assert.equal(r.price, 25);
  assert.equal(r.originalPrice, 30);
  assert.equal(r.discount.source, "base");
});

test("free shipping threshold", () => {
  assert.equal(pricing.FREE_SHIPPING_THRESHOLD_BHD_DEFAULT, 60);
  assert.equal(pricing.qualifiesForFreeShipping(59.999, 60), false);
  assert.equal(pricing.qualifiesForFreeShipping(60, 60), true);
  assert.equal(pricing.qualifiesForFreeShipping(75), true);
  assert.equal(pricing.qualifiesForFreeShipping(75, 0), false);
  assert.equal(pricing.qualifiesForFreeShipping(75, ""), true);
  assert.equal(pricing.resolveFreeShippingThreshold(undefined), 60);
  assert.equal(pricing.resolveFreeShippingThreshold("45.5"), 45.5);
  assert.equal(pricing.resolveFreeShippingThreshold(-1), 0);
});

test("shipping cost mirrors checkout rules plus free shipping", () => {
  assert.equal(pricing.computeShippingBhd({ country: "BH", shippingMethod: "delivery", itemsCount: 1, subtotal: 20 }), 2);
  assert.equal(pricing.computeShippingBhd({ country: "BH", shippingMethod: "pickup", itemsCount: 1, subtotal: 20 }), 0);
  assert.equal(pricing.computeShippingBhd({ country: "SA", shippingMethod: "international", itemsCount: 3, subtotal: 20 }), 10);
  assert.equal(pricing.computeShippingBhd({ country: "SA", shippingMethod: "international", itemsCount: 3, subtotal: 60 }), 0);
  assert.equal(pricing.computeShippingBhd({ country: "BH", shippingMethod: "delivery", itemsCount: 1, subtotal: 80, threshold: 0 }), 2);
});

test("ESM twin (src/lib/pricing.js) gives identical results", async () => {
  const esm = await import(pathToFileURL(path.join(__dirname, "..", "..", "src", "lib", "pricing.js")).href);
  const cases = [
    [{ sellPrice: 7.5, discountType: "percent", discountValue: 15, discountActive: true }, {}],
    [{ sellPrice: 8 }, { discountType: "percent", discountValue: 33.333, discountActive: true }],
    [{ price: 12.345, discountType: "amount", discountValue: 2, discountActive: "true", discountEndsAt: "2027-01-01" }, null],
    [{ sellPrice: 5, discountType: "fixed", discountValue: 1, discountActive: true, discountEndsAt: "2026-01-01" }, {}]
  ];
  for (const [opt, part] of cases) {
    assert.deepEqual(esm.effectiveOptionPrice(opt, part, NOW), pricing.effectiveOptionPrice(opt, part, NOW));
  }
  const base = { basePrice: 30, discountType: "percent", discountValue: 10, discountActive: true };
  assert.deepEqual(esm.effectiveBasePrice(base, NOW), pricing.effectiveBasePrice(base, NOW));
  assert.equal(esm.FREE_SHIPPING_THRESHOLD_BHD_DEFAULT, pricing.FREE_SHIPPING_THRESHOLD_BHD_DEFAULT);
  for (const [s, t] of [[59.99, 60], [60, 60], [10, 0], [70, undefined]]) {
    assert.equal(esm.qualifiesForFreeShipping(s, t), pricing.qualifiesForFreeShipping(s, t));
  }
  assert.deepEqual(Object.keys(esm).sort(), Object.keys(pricing).sort());
});

/* ---------------------------------------------------------------------------------------- */

function fakeDb(docs) {
  return {
    doc(p) {
      return {
        async get() {
          const data = docs[p];
          return { exists: data !== undefined, data: () => data };
        }
      };
    }
  };
}

const DOCS = {
  "configurator_settings/general": { basePrice: 30, discountType: "amount", discountValue: 5, discountActive: true },
  "admin_settings/general": { freeShippingThreshold: 60 },
  "configurator_parts/shell": { title: "Shell", discountType: "percent", discountValue: 10, discountActive: true },
  "configurator_parts/shell/options/red": { name: "Red", sellPrice: 10 },
  "configurator_parts/sticks": { title: "Sticks" },
  "configurator_parts/sticks/options/tmr": { name: "TMR", sellPrice: 6, discountType: "amount", discountValue: 1, discountActive: true },
  "artist_products/a1": { nameEn: "Art", sellPrice: 40 }
};

function configuratorLine(extra = {}) {
  return {
    name: "Custom",
    quantity: 1,
    parts: {
      shell: { color: { key: "red", price: 10 }, options: [] },
      sticks: { color: null, options: [{ key: "tmr", price: 6 }] }
    },
    ...extra
  };
}

test("server quote recomputes configurator lines with discounts", async () => {
  /* base 30-5=25, red 10-10%=9, tmr 6-1=5 => 39 */
  const q = await orderPricing.computeServerQuote(fakeDb(DOCS), {
    cart: [configuratorLine({ unitPrice: 39 })],
    country: "BH",
    shippingMethod: "delivery",
    shippingCost: 2,
    total: 41
  }, { now: NOW });
  assert.equal(q.lines[0].serverUnitPrice, 39);
  assert.equal(q.subtotal, 39);
  assert.equal(q.shippingCost, 2);
  assert.equal(q.total, 41);
  assert.equal(q.status, "ok");
});

test("server quote flags a tampered unit price", async () => {
  const q = await orderPricing.computeServerQuote(fakeDb(DOCS), {
    cart: [configuratorLine({ unitPrice: 1 })],
    country: "BH",
    shippingMethod: "delivery",
    shippingCost: 2,
    total: 3
  }, { now: NOW });
  assert.equal(q.status, "mismatch");
  assert.ok(q.mismatches.some((m) => m.type === "line" && m.server === 39));
  assert.ok(q.mismatches.some((m) => m.type === "total" && m.server === 41));
});

test("own-controller line has no base price", async () => {
  const q = await orderPricing.computeServerQuote(fakeDb(DOCS), {
    cart: [configuratorLine({ unitPrice: 14, customerOwnController: true, skipBaseController: true })],
    country: "BH",
    shippingMethod: "pickup",
    shippingCost: 0,
    total: 14
  }, { now: NOW });
  assert.equal(q.lines[0].serverUnitPrice, 14);
  assert.equal(q.status, "ok");
});

test("artist line with upgrades and free shipping over the threshold", async () => {
  const q = await orderPricing.computeServerQuote(fakeDb(DOCS), {
    cart: [{
      name: "Art",
      quantity: 2,
      unitPrice: 48,
      productKind: "artist",
      inventoryDocPath: "artist_products/a1",
      config: { Artist: "X", "Mouse Clicks": "BHD 8.000" }
    }],
    country: "BH",
    shippingMethod: "delivery",
    shippingCost: 0,
    total: 96
  }, { now: NOW });
  assert.equal(q.lines[0].serverUnitPrice, 48);
  assert.equal(q.subtotal, 96);
  assert.equal(q.shippingCost, 0);
  assert.equal(q.freeShipping, true);
  assert.equal(q.status, "ok");
});

test("unknown option key makes the line unverifiable", async () => {
  const line = configuratorLine({ unitPrice: 30 });
  line.parts.shell.color = { key: "ghost", price: 0 };
  line.parts.sticks.options = [];
  const q = await orderPricing.computeServerQuote(fakeDb(DOCS), {
    cart: [line],
    country: "BH",
    shippingMethod: "pickup",
    shippingCost: 0,
    total: 25
  }, { now: NOW });
  assert.equal(q.lines[0].verifiable, false);
  assert.ok(q.lines[0].notes.includes("unknown_option:shell/ghost"));
});
