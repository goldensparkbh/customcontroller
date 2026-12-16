/** Cart item name in the shopper's language (new items store nameAr/nameEn; old ones only `name`). */
export function cartItemName(item, lang) {
  if (!item) return '';
  const own = lang === 'ar' ? item.nameAr : item.nameEn;
  if (own) return own;
  if (item.productKind === 'configurator' || item.parts) {
    const dict = (typeof window !== 'undefined' && window.__EZ_I18N__ && window.__EZ_I18N__[lang]) || {};
    if (dict.productName) return dict.productName;
  }
  return item.name || '';
}
