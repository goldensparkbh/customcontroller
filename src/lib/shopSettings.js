import { useEffect, useState } from 'react';

/*
 * Public shop numbers the storefront shows in disclaimers (base controller price, free-shipping
 * threshold). Read from GET /store-api/shop/settings; until that answers we use the defaults the
 * client asked for (27 BHD base, free shipping from 60 BHD). Cached for the session.
 */
export const DEFAULT_SHOP_SETTINGS = Object.freeze({ basePrice: 27, freeShippingThreshold: 60 });

let cache = null;
let inflight = null;

export function loadShopSettings() {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = fetch('/store-api/shop/settings', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((j) => {
      const base = Number(j && (j.basePrice ?? j.baseControllerPrice));
      const free = Number(j && j.freeShippingThreshold);
      cache = {
        ...DEFAULT_SHOP_SETTINGS,
        ...(j || {}),
        basePrice: Number.isFinite(base) && base > 0 ? base : DEFAULT_SHOP_SETTINGS.basePrice,
        freeShippingThreshold: Number.isFinite(free) && free >= 0 ? free : DEFAULT_SHOP_SETTINGS.freeShippingThreshold,
      };
      inflight = null;
      return cache;
    });
  return inflight;
}

export function useShopSettings() {
  const [settings, setSettings] = useState(cache || DEFAULT_SHOP_SETTINGS);
  useEffect(() => {
    let alive = true;
    loadShopSettings().then((s) => { if (alive) setSettings(s); });
    return () => { alive = false; };
  }, []);
  return settings;
}
