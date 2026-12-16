export const HOME_REVIEWS_PATH = 'admin_settings/home_reviews';

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function clampRating(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 5;
}

export function normalizeReviews(list) {
  return (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object').map((r, i) => ({
    id: str(r.id, 60) || `r${i}_${Date.now().toString(36)}`,
    name: str(r.name, 60),
    city: str(r.city, 60),
    text: str(r.text, 600),
    rating: clampRating(r.rating),
    enabled: r.enabled !== false,
  }));
}
