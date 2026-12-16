import { useEffect } from 'react';

/*
 * Per-route <title>, description, canonical, Open Graph and JSON-LD.
 * index.html carries the static defaults (for crawlers that do not run JS); this keeps
 * them right as the visitor navigates the single-page app.
 */
export const SITE_URL = 'https://customcontroller.co';
export const SITE_NAME = 'Custom Controller';

function setMeta(attr, key, content) {
  if (content == null) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setLink(rel, href, extra = {}) {
  const sel = `link[rel="${rel}"]${extra.hreflang ? `[hreflang="${extra.hreflang}"]` : ''}`;
  let el = document.head.querySelector(sel);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (extra.hreflang) el.setAttribute('hreflang', extra.hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

/**
 * @param {{ title?: string, description?: string, path?: string, image?: string, jsonLd?: object | object[], noindex?: boolean }} opts
 */
export function useSeo(opts, deps = []) {
  useEffect(() => {
    if (!opts) return undefined; // the page sets its own SEO
    const { title, description, path, image, jsonLd, noindex } = opts;
    const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} — Custom PS5 Controllers in Bahrain`;
    document.title = fullTitle;
    const url = `${SITE_URL}${path || window.location.pathname}`;
    setMeta('name', 'description', description);
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    setMeta('property', 'og:title', fullTitle);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:url', url);
    if (image) setMeta('property', 'og:image', image.startsWith('http') ? image : `${SITE_URL}${image}`);
    setMeta('name', 'twitter:title', fullTitle);
    setMeta('name', 'twitter:description', description);
    setLink('canonical', url);

    const id = 'cc-route-jsonld';
    document.getElementById(id)?.remove();
    if (jsonLd) {
      const s = document.createElement('script');
      s.type = 'application/ld+json';
      s.id = id;
      s.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(s);
    }
    return () => { document.getElementById(id)?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
