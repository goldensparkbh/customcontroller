import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { i18n } from '../i18n.js';
import { useLang } from '../context/LangContext.jsx';
import { useShopSettings } from '../lib/shopSettings.js';
import { useSeo } from '../lib/seo.js';
import { cartItemName } from '../utils/cartItemName.js';
import '../styles/cc-shop.css';
import ItemCustomizationSummary from '../components/ItemCustomizationSummary.jsx';
import { useCurrency } from '../context/CurrencyContext.jsx';

const PreviewStack = ({ layers, fallbackSrc, alt }) => (
  <div className="ct-preview">
    {Array.isArray(layers) && layers.length > 0 ? (
      layers.map((layer, idx) => (
        <img
          key={`${layer.src || 'layer'}-${idx}`}
          src={layer.src}
          alt={idx === 0 ? alt : ''}
          loading="lazy"
          decoding="async"
          style={{ opacity: layer.opacity == null ? 1 : layer.opacity, zIndex: layer.zIndex == null ? idx : layer.zIndex }}
        />
      ))
    ) : (
      <img src={fallbackSrc || "/assets/controller.webp"} alt={alt} loading="lazy" decoding="async" />
    )}
  </div>
);

const CartPage = () => {
  const navigate = useNavigate();
  const { formatFromBhd, chargeNote } = useCurrency();
  const { lang } = useLang();
  const shop = useShopSettings();
  const [cartItems, setCartItems] = useState([]);
  const [paymentBanner, setPaymentBanner] = useState('');
  const [notice, setNotice] = useState('');
  useSeo({ title: lang === 'ar' ? 'سلة المشتريات' : 'Your cart', path: '/cart', noindex: true }, [lang]);
  const alert = (msg) => setNotice(msg);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('ezPaymentFailure');
      if (!raw) return;
      sessionStorage.removeItem('ezPaymentFailure');
      const parsed = JSON.parse(raw);
      const code = parsed && parsed.code ? String(parsed.code) : 'generic';
      const navLang = localStorage.getItem('ez_lang') || 'ar';
      const tr = (key) => (i18n[navLang] && i18n[navLang][key]) || (i18n.en && i18n.en[key]) || key;
      const keyMap = {
        missing_id: 'paymentFailMissingId',
        declined: 'paymentFailDeclined',
        generic: 'paymentFailGeneric'
      };
      setPaymentBanner(tr(keyMap[code] || 'paymentFailGeneric'));
    } catch (e) {
      try {
        sessionStorage.removeItem('ezPaymentFailure');
      } catch (_) {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    document.body.classList.add('cart-page-active');

    const loadCart = () => {
      try {
        const raw = localStorage.getItem("ezCart");
        if (raw) {
          setCartItems(JSON.parse(raw));
        }
      } catch (e) {
        console.error(e);
      }
    };
    loadCart();

    return () => {
      document.body.classList.remove('cart-page-active');
    };
  }, []);

  const t = (key) => (i18n[lang] && i18n[lang][key]) ? i18n[lang][key] : key;

  const handleRemove = (index) => {
    const newCart = [...cartItems];
    newCart.splice(index, 1);
    setCartItems(newCart);
    localStorage.setItem("ezCart", JSON.stringify(newCart));
    window.dispatchEvent(new Event('ez-cart-change'));
  };

  const handleQuantityChange = (index, delta) => {
    if (delta <= 0 && (cartItems[index].quantity || 1) <= 1) return;

    const newCart = JSON.parse(JSON.stringify(cartItems));
    const targetItem = newCart[index];
    const newQty = (targetItem.quantity || 1) + delta;

    if (delta > 0) {
      const target = cartItems[index];
      const artistStock = target.stockQty != null ? Number(target.stockQty) : null;
      if (target.productKind === 'artist' && Number.isFinite(artistStock) && newQty > artistStock) {
        const msg = lang === 'ar'
          ? `عذرًا، الكمية المتاحة لهذا التصميم هي ${artistStock}.`
          : `Sorry, only ${artistStock} of this design are available.`;
        alert(msg);
        return;
      }

      // 1. Aggregate required stock across all items in the cart
      const stockUsage = new Map();
      newCart.forEach((item, idx) => {
        const itemQty = idx === index ? newQty : (item.quantity || 1);
        if (!item.parts) return;

        Object.entries(item.parts).forEach(([partId, partState]) => {
          const partLabel = (i18n[lang]?.parts && i18n[lang].parts[partId]) || partId;

          // Color
          if (partState.color?.id || partState.color?.key) {
            const key = `configurator_parts/${partId}/options/${partState.color.id || partState.color.key}`;
            const stock = partState.color.qty != null ? partState.color.qty : 999;
            const optionName = partState.color.valName || partState.color.name || "";
            const displayName = `${partLabel}: ${optionName}`;
            const existing = stockUsage.get(key) || { used: 0, stock, displayName };
            existing.used += itemQty;
            stockUsage.set(key, existing);
          }
          // Options (plural array and legacy singular)
          const opts = Array.isArray(partState.options) ? partState.options : (partState.option ? [partState.option] : []);
          opts.forEach((o) => {
             const key = `configurator_parts/${partId}/options/${o.id || o.key}`;
             const stock = o.qty != null ? o.qty : 999;
             const optionName = o.valName || o.name || "";
             const displayName = `${partLabel} (${optionName})`;
             const existing = stockUsage.get(key) || { used: 0, stock, displayName };
             existing.used += itemQty;
             stockUsage.set(key, existing);
          });
        });
      });

      // 2. Validate against available stock
      const limitedItems = [];
      for (const [key, info] of stockUsage.entries()) {
        if (info.used > info.stock) {
          limitedItems.push(`${info.displayName} [${info.stock} available]`);
        }
      }

      if (limitedItems.length > 0) {
        const msg = (lang === 'ar')
          ? `عذرًا ، لا يمكن إضافة المزيد من هذا المنتج. هناك كمية محدودة متاحة للمواد التالية:\n- ${limitedItems.join('\n- ')}`
          : `Sorry, you cannot increase the quantity. The following items have limited availability:\n- ${limitedItems.join('\n- ')}`;
        alert(msg);
        return;
      }
    }

    targetItem.quantity = newQty;
    setNotice('');
    setCartItems(newCart);
    localStorage.setItem("ezCart", JSON.stringify(newCart));
    window.dispatchEvent(new Event('ez-cart-change'));
  };

  const totals = cartItems.reduce((acc, item) => {
    const qty = item.quantity || 1;
    acc.count += qty;
    acc.sum += (item.unitPrice || item.total || 0) * qty;
    return acc;
  }, { count: 0, sum: 0 });

  const threshold = Number(shop.freeShippingThreshold) || 0;
  const freeLeft = Math.max(0, threshold - totals.sum);
  const tv = (key, vars) => {
    let v = t(key);
    Object.entries(vars || {}).forEach(([k, val]) => { v = v.split(`{${k}}`).join(String(val)); });
    return v;
  };
  const isLocal = cartItems.some((i) => i && i.localCheckout);

  return (
    <div className="cs-page cc-container">
      <header className="cs-head">
        <h1 className="cc-h2">{t('cartTitle') || 'Your Cart'}</h1>
      </header>

      {paymentBanner && (
        <div className="cs-alert" role="alert">
          <span>{paymentBanner}</span>
          <button type="button" onClick={() => setPaymentBanner('')} aria-label={lang === 'ar' ? 'إغلاق' : 'Dismiss'}>×</button>
        </div>
      )}

      {cartItems.length === 0 ? (
        <div className="cs-card ct-empty">
          <img src="/assets/controller.webp" alt="" loading="lazy" />
          <p>{t('cartEmpty') || 'Your cart is empty.'}</p>
          <div className="ct-empty__actions">
            <Link to="/configurator" className="cc-btn cc-btn--primary">{t('ccHeroCta')}</Link>
            <Link to="/artists" className="cc-btn cc-btn--ghost">{t('ccHeroCtaAlt')}</Link>
          </div>
        </div>
      ) : (
        <div className="cs-layout">
          <div className="ct-items">
            {notice && <p className="cs-error" role="alert" style={{ whiteSpace: 'pre-line' }}>{notice}</p>}
            {cartItems.map((item, idx) => (
              <article key={item.id || idx} className="cs-card ct-item">
                <div className="ct-item__media">
                  {item.preview ? (
                    <div className="ct-preview" dangerouslySetInnerHTML={{ __html: item.preview }} />
                  ) : (
                    <>
                      <PreviewStack layers={item.previewFrontLayers} fallbackSrc={item.previewFront || "/assets/controller.webp"} alt={lang === 'ar' ? 'من الأمام' : 'Front'} />
                      {(item.previewBackLayers?.length > 0 || item.previewBack) && (
                        <PreviewStack layers={item.previewBackLayers} fallbackSrc={item.previewBack} alt={lang === 'ar' ? 'من الخلف' : 'Back'} />
                      )}
                    </>
                  )}
                </div>
                <div className="ct-item__body">
                  <div className="ct-item__top">
                    <h2>{cartItemName(item, lang)}</h2>
                    <strong className="ct-item__price">{formatFromBhd((item.unitPrice || item.total || 0) * (item.quantity || 1))}</strong>
                  </div>
                  <details className="cs-item__details" open={cartItems.length === 1}>
                    <summary>{String(t('itemDetailsHeading') || 'Details').replace(/[:：]\s*$/, '')}</summary>
                    <ItemCustomizationSummary item={item} lang={lang} hideHeading />
                  </details>
                  <div className="ct-item__actions">
                    <div className="ct-qty" role="group" aria-label={lang === 'ar' ? 'الكمية' : 'Quantity'}>
                      <button type="button" onClick={() => handleQuantityChange(idx, -1)} aria-label="-" disabled={(item.quantity || 1) <= 1}>−</button>
                      <span aria-live="polite">{item.quantity || 1}</span>
                      <button type="button" onClick={() => handleQuantityChange(idx, 1)} aria-label="+">+</button>
                    </div>
                    <button type="button" className="ct-remove" onClick={() => handleRemove(idx)}>
                      {t('itemRemove') || 'Remove'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <aside className="cs-card cs-summary">
            <h2>{t('summaryTitle') || 'Summary'}</h2>
            {!isLocal && threshold > 0 && (
              <div className={`cc-note ${freeLeft <= 0 ? 'cc-note--green' : ''} cs-free`}>
                <div style={{ flex: 1 }}>
                  <div>{freeLeft <= 0 ? t('ccFreeShipUnlocked') : tv('ccFreeShipProgress', { amount: formatFromBhd(freeLeft) })}</div>
                  {freeLeft > 0 && <div className="cc-progress" aria-hidden="true"><span style={{ width: `${Math.min(100, (totals.sum / threshold) * 100)}%` }} /></div>}
                </div>
              </div>
            )}
            <dl className="cs-totals">
              <div><dt>{t('itemsCountLabel')}</dt><dd>{totals.count}</dd></div>
              <div><dt>{t('subtotalLabel')}</dt><dd>{formatFromBhd(totals.sum)}</dd></div>
            </dl>
            <div className="cs-total">
              <span>{t('totalLabelBold')}</span>
              <strong>{formatFromBhd(totals.sum)}</strong>
            </div>
            {chargeNote ? <p className="cs-muted cs-small">{chargeNote}</p> : null}
            <button type="button" onClick={() => navigate('/checkout')} className="cc-btn cc-btn--primary cs-submit" disabled={cartItems.length === 0}>
              {t('checkoutCta')}
            </button>
            <Link to="/configurator" className="ct-more">{lang === 'ar' ? '+ صمّم ذراع ثانية' : '+ Design another controller'}</Link>
          </aside>
        </div>
      )}
    </div>
  );
};

export default CartPage;
