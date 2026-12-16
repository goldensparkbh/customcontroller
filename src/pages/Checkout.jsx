import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { i18n } from '../i18n.js';
import { useLang } from '../context/LangContext.jsx';
import { useShopSettings } from '../lib/shopSettings.js';
import { computeShippingBhd, SHIPPING_RATES_BHD } from '../lib/pricing.js';
import { useSeo } from '../lib/seo.js';
import { cartItemName } from '../utils/cartItemName.js';
import '../styles/cc-shop.css';
import { LoadingInline } from '../components/LoadingState.jsx';
import ItemCustomizationSummary from '../components/ItemCustomizationSummary.jsx';
import { useCurrency } from '../context/CurrencyContext.jsx';
import { useCheckoutCountry } from '../context/CheckoutCountryContext.jsx';
import CheckoutCountrySelect from '../components/CheckoutCountrySelect.jsx';

const PreviewStack = ({ layers, fallbackSrc }) => (
  <div className="cs-thumb">
    {Array.isArray(layers) && layers.length > 0 ? (
      layers.map((layer, idx) => (
        <img
          key={`${layer.src || 'layer'}-${idx}`}
          src={layer.src}
          alt=""
          loading="lazy"
          style={{ opacity: layer.opacity == null ? 1 : layer.opacity, zIndex: layer.zIndex == null ? idx : layer.zIndex }}
        />
      ))
    ) : (
      <img src={fallbackSrc || "/assets/controller.webp"} alt="" loading="lazy" />
    )}
  </div>
);

const Field = ({ label, required, children, className = '' }) => (
  <label className={`cs-field ${className}`}>
    <span>{String(label || '').replace(/\s*\*\s*$/, '')}{required ? ' *' : ''}</span>
    {children}
  </label>
);

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

const getTapPublicKey = () => String(import.meta.env.VITE_TAP_PUBLIC_KEY || '').trim();

function buildTapChargeBody(orderData, origin) {
  const customerName = orderData.fullName || 'Guest';
  const [firstName, ...restName] = customerName.split(/\s+/).filter(Boolean);
  const lastName = restName.join(' ') || firstName || '.';
  const postUrl = origin.includes('localhost')
    ? 'http://localhost:5001/ps5-controller/us-central1/tapWebhook'
    : undefined;

  return {
    amount: orderData.total,
    currency: orderData.currency || 'BHD',
    customer: {
      first_name: firstName || 'Customer',
      last_name: lastName,
      email: orderData.email || 'customer@example.com',
      phone: {
        country_code: orderData.phonePrefix || '973',
        number: String(orderData.phone || '').replace(/\D/g, '') || '00000000'
      }
    },
    redirect_url: `${origin}/payment/success`,
    post_url: postUrl,
    public_key: getTapPublicKey()
  };
}

function getOrCreateAbandonSessionId() {
  try {
    let s = localStorage.getItem('ezAbandonSession');
    if (!s) {
      s = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ez_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('ezAbandonSession', s);
    }
    return s;
  } catch {
    return `ez_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

const CheckoutPage = () => {
  const formRef = useRef(null);
  const { formatFromBhd, chargeNote } = useCurrency();
  const { country, phonePrefix: countryPhonePrefix, setCountry } = useCheckoutCountry();
  const { lang } = useLang();
  const shop = useShopSettings();
  const [formError, setFormError] = useState('');
  const [cartItems, setCartItems] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem('ezCart') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  });
  const [abandonSessionId] = useState(() => getOrCreateAbandonSessionId());
  const [discountInput, setDiscountInput] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [discountLoading, setDiscountLoading] = useState(false);
  const [discountMessage, setDiscountMessage] = useState('');

  // Form State
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    phonePrefix: '973',
    phone: '',
    email: '',
    staffCode: '',
    shippingType: 'delivery',
    city: '',
    state: '',
    saudiUnifiedAddress: '',
    address: '',
    blockNumber: '',
    roadNumber: '',
    houseBuildingNumber: '',
    flat: '',
    agree: false
  });

  const [loadingAction, setLoadingAction] = useState('');

  useEffect(() => {
    document.body.classList.add('checkout-page-active');
    return () => {
      document.body.classList.remove('checkout-page-active');
    };
  }, []);

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      phonePrefix: countryPhonePrefix
    }));
  }, [country, countryPhonePrefix]);

  const t = (key, vars) => {
    let v = (i18n[lang] && i18n[lang][key]) ? i18n[lang][key] : key;
    if (vars) Object.entries(vars).forEach(([k, val]) => { v = v.split(`{${k}}`).join(String(val)); });
    return v;
  };
  useSeo({ title: lang === 'ar' ? 'إتمام الطلب' : 'Checkout', path: '/checkout', noindex: true }, [lang]);

  // Calculation Logic
  const isLocalCheckout = cartItems.some((item) => item && item.localCheckout);
  const itemsCount = cartItems.reduce((acc, item) => acc + (item.quantity || 1), 0);
  const subtotal = cartItems.reduce((acc, item) => acc + ((item.unitPrice || item.total || 0) * (item.quantity || 1)), 0);

  const isBahrain = isLocalCheckout || country === 'BH';
  const isSaudi = country === 'SA';
  const requiresAddress = isBahrain ? formData.shippingType === 'delivery' : true;

  /* same rules as the server (src/lib/pricing.js ⇄ server/lib/pricing.cjs), including free shipping */
  const freeThreshold = Number(shop.freeShippingThreshold) || 0;
  const shippingCost = computeShippingBhd({
    country,
    shippingMethod: isBahrain ? formData.shippingType : 'international',
    itemsCount,
    subtotal,
    threshold: freeThreshold,
    localCheckout: isLocalCheckout,
  });
  const freeShipping = freeThreshold > 0 && subtotal >= freeThreshold;
  const freeLeft = Math.max(0, freeThreshold - subtotal);

  const discountAmount = appliedDiscount && Number(appliedDiscount.amount) > 0 ? Number(appliedDiscount.amount) : 0;
  const totalDue = Math.max(0, subtotal + shippingCost - discountAmount);
  const isLoading = loadingAction !== '';

  const cartFingerprint = JSON.stringify(
    (cartItems || []).map((i) => ({
      k: i.cartKey || i.id || i.name,
      q: i.quantity || 1,
      u: i.unitPrice ?? i.total ?? 0
    }))
  );

  useEffect(() => {
    setAppliedDiscount(null);
    setDiscountMessage('');
  }, [cartFingerprint, formData.shippingType, country]);
  useEffect(() => {
    if (!isLocalCheckout) return;
    setCountry('BH');
    setFormData((prev) => ({ ...prev, phonePrefix: '973' }));
  }, [isLocalCheckout, setCountry]);

  const shippingOptions = useMemo(() => {
    const deliveryFee = freeShipping ? (lang === 'ar' ? 'مجاني' : 'Free') : formatFromBhd(SHIPPING_RATES_BHD.bahrainDelivery);
    const intlPerPair = formatFromBhd(SHIPPING_RATES_BHD.internationalPerPair);
    if (isBahrain) {
      return [
        {
          value: 'delivery',
          label: `${t('shippingBahrainDelivery')} (${deliveryFee})`
        },
        {
          value: 'pickup',
          label: t('shippingBahrainPickup') || (lang === 'ar' ? 'استلام من المتجر (مجاني)' : 'Store pickup (Free)')
        }
      ];
    }
    return [
      {
        value: 'delivery',
        label:
          lang === 'ar'
            ? `شحن دولي (${intlPerPair} لكل زوج)`
            : `International shipping (${intlPerPair} per pair)`
      }
    ];
  }, [formatFromBhd, isBahrain, lang, t, freeShipping]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const buildOrderData = () => {
    const composedAddress = [
      isSaudi && formData.saudiUnifiedAddress ? `Unified Address ${formData.saudiUnifiedAddress}` : '',
      isLocalCheckout ? '' : formData.address,
      formData.blockNumber ? `Block ${formData.blockNumber}` : '',
      formData.roadNumber ? `Road ${formData.roadNumber}` : '',
      formData.houseBuildingNumber ? `House/Building ${formData.houseBuildingNumber}` : '',
      formData.flat ? `Flat ${formData.flat}` : ''
    ].filter(Boolean).join(', ');

    // Final inventory stock validation before proceeding
    const stockUsage = new Map();
    cartItems.forEach(item => {
      const itemQty = item.quantity || 1;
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
        // Options
        const opts = Array.isArray(partState.options) ? partState.options : (partState.option ? [partState.option] : []);
        opts.forEach(o => {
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

    const limitedItems = [];
    for (const info of stockUsage.values()) {
      if (info.used > info.stock) {
        limitedItems.push(`${info.displayName} [${info.stock} available]`);
      }
    }

    if (limitedItems.length > 0) {
      const msg = (lang === 'ar')
        ? `عذرًا ، لا يمكن إكمال الطلب. هناك كمية محدودة متاحة للمواد التالية:\n- ${limitedItems.join('\n- ')}`
        : `Sorry, cannot complete the order. The following items have limited availability and exceed stock limits:\n- ${limitedItems.join('\n- ')}`;
      setFormError(msg);
      throw new Error("stock_limit_reached");
    }

    const orderData = {
      ...formData,
      country,
      subtotal,
      shippingCost,
      total: totalDue,
      currency: 'BHD',
      currencyPrefix: 'BHD ',
      itemsCount,
      cart: cartItems,
      fullName: `${formData.firstName} ${formData.lastName}`.trim(),
      phoneFull: `+${formData.phonePrefix}${formData.phone}`,
      shippingMethod: isBahrain ? formData.shippingType : 'international',
      addressLine1: composedAddress,
      abandonSessionId,
      discountCode: appliedDiscount?.code || '',
      discountAmount: discountAmount || 0,
      localCheckout: isLocalCheckout,
      staffCode: formData.staffCode
    };

    if (!requiresAddress) {
      orderData.addressLine1 = 'Store Pickup';
      orderData.address = 'Store Pickup';
      orderData.city = 'Manama';
      orderData.state = '';
      orderData.saudiUnifiedAddress = '';
      orderData.blockNumber = '';
      orderData.roadNumber = '';
      orderData.houseBuildingNumber = '';
      orderData.flat = '';
    }

    return orderData;
  };

  const handleApplyDiscount = async () => {
    const code = discountInput.trim();
    if (!code) return;
    setDiscountLoading(true);
    setDiscountMessage('');
    try {
      const payload = {
        code,
        cart: cartItems,
        subtotal,
        shippingCost,
        total: subtotal + shippingCost
      };
      const res = await fetch('/api/discount/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setAppliedDiscount(null);
        setDiscountMessage(t('discountInvalid') || data?.error || 'Invalid code');
        return;
      }
      setAppliedDiscount({ code: data.code, amount: data.discountAmount });
      setDiscountMessage(t('discountApplied') || 'Discount applied');
    } catch (err) {
      console.error(err);
      setAppliedDiscount(null);
      setDiscountMessage(t('discountInvalid') || 'Invalid code');
    } finally {
      setDiscountLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!formRef.current?.reportValidity()) return;
    if (cartItems.length === 0) { setFormError(t('alertNoItems') || 'Cart is empty'); return; }

    const tapPk = getTapPublicKey();
    if (!isLocalCheckout && !tapPk) {
      setFormError(t('tapPublicKeyMissing'));
      return;
    }

    if (isLocalCheckout && !String(formData.staffCode || '').trim()) {
      setFormError(t('staffCodeRequired'));
      return;
    }

    setLoadingAction('payment');

    try {
      const orderData = buildOrderData();
      localStorage.removeItem('ezOrderResult');
      localStorage.setItem('ezOrderDraft', JSON.stringify(orderData));

      if (isLocalCheckout) {
        const response = await fetch('/api/inStoreOrder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...orderData,
            staffCode: formData.staffCode,
            employeePassword: formData.staffCode,
            source: 'in_store_local',
            customerOwnController: false
          })
        });
        const result = await parseJsonSafe(response);
        if (!response.ok || !result?.success) {
          const errCode = result && result.error;
          const message =
            errCode === 'invalid_password' ? (t('employeePasswordInvalid') || t('staffCodeRequired')) :
            errCode === 'password_not_configured' ? (t('employeePasswordMissing')) :
            (result?.error || result?.message || t('orderFailed') || 'Order failed');
          throw new Error(message);
        }
        localStorage.setItem('ezOrderResult', JSON.stringify({
          success: true,
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          total: result.total,
          staffName: result.staffName
        }));
        localStorage.removeItem('ezCart');
        localStorage.removeItem('ezOrderDraft');
        window.location.href = '/order-success';
        return;
      }

      if (!(Number(orderData.total) > 0)) {
        throw new Error('Invalid order total');
      }

      const response = await fetch('/api/tap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        /* `order` lets the server re-price the cart before charging (see docs/backend-changes.md) */
        body: JSON.stringify({ ...buildTapChargeBody(orderData, window.location.origin), order: orderData })
      });
      const result = await parseJsonSafe(response);

      if (!response.ok) {
        throw new Error((result && (result.error || result.detail || result.message)) || `HTTP ${response.status}`);
      }

      if (!result?.transaction?.url) {
        throw new Error('No payment URL received');
      }

      fetch('/api/abandonedCart/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderData)
      }).catch(() => {});

      window.location.href = result.transaction.url;
    } catch (err) {
      console.error(err);
      if (err.message !== 'stock_limit_reached') {
        setFormError(`${t('paymentStartFailed') || 'Failed to start payment'}${err.message ? `: ${err.message}` : ''}`);
      }
      setLoadingAction('');
    }
  };

  // nothing to pay for: send the visitor back to the cart (no 2 BD shipping-only order)
  if (!cartItems.length && !loadingAction) return <Navigate to="/cart" replace />;

  return (
    <div className="cs-page cc-container">
      <header className="cs-head">
        <p className="cc-kicker">{lang === 'ar' ? 'الدفع الآمن' : 'Secure checkout'}</p>
        <h1 className="cc-h2">{t('formTitle') || 'Customer & Payment Details'}</h1>
      </header>

      <div className="cs-layout">
        <form className="cs-card cs-form" ref={formRef} onSubmit={handleSubmit} noValidate={false}>
          {!isLocalCheckout && (
            <div className="cs-field">
              <span>{String(t('countryLabel') || 'Country').replace(/\s*\*\s*$/, '')} *</span>
              <CheckoutCountrySelect variant="form" />
            </div>
          )}

          {isBahrain && (
            <fieldset className="cs-ship">
              <legend>{t('shippingMethodLabel') || 'Shipping Method'}</legend>
              <div className="cs-ship__opts" role="radiogroup">
                {shippingOptions.map((option) => {
                  const isActive = formData.shippingType === option.value;
                  return (
                    <label key={option.value} className={`cs-ship__opt${isActive ? ' is-on' : ''}`}>
                      <input type="radio" name="shippingType" value={option.value} checked={isActive} onChange={handleChange} />
                      <span>{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="cs-grid2">
            <Field label={t('firstNameLabel') || 'First Name'} required>
              <input name="firstName" value={formData.firstName} onChange={handleChange} required autoComplete="given-name" />
            </Field>
            <Field label={t('lastNameLabel') || 'Last Name'} required>
              <input name="lastName" value={formData.lastName} onChange={handleChange} required autoComplete="family-name" />
            </Field>
          </div>

          <div className="cs-phone">
            <Field label={t('phonePrefixLabel') || 'Code'} required>
              {isLocalCheckout ? (
                <input name="phonePrefix" value="973" readOnly />
              ) : (
                <select name="phonePrefix" value={formData.phonePrefix} onChange={handleChange}>
                  <option value="973">+973 (BH)</option>
                  <option value="966">+966 (SA)</option>
                  <option value="971">+971 (AE)</option>
                  <option value="965">+965 (KW)</option>
                  <option value="968">+968 (OM)</option>
                  <option value="974">+974 (QA)</option>
                  <option value="20">+20 (EG)</option>
                  <option value="962">+962 (JO)</option>
                </select>
              )}
            </Field>
            <Field label={t('phoneLabel') || 'Phone'} required>
              <input name="phone" value={formData.phone} onChange={handleChange} required type="tel" inputMode="numeric" autoComplete="tel-national" dir="ltr" />
            </Field>
          </div>

          <Field label={t('emailOptionalLabel') || t('emailLabel') || 'Email'} required={!isLocalCheckout}>
            <input name="email" value={formData.email} onChange={handleChange} type="email" required={!isLocalCheckout} autoComplete="email" dir="ltr" />
          </Field>

          {requiresAddress && (
            <div className="cs-address">
              {isSaudi && (
                <Field label={t('saudiUnifiedAddressLabel') || 'الرجاء وضع العنوان الموحد'} required>
                  <input name="saudiUnifiedAddress" value={formData.saudiUnifiedAddress} onChange={handleChange} required={isSaudi} />
                </Field>
              )}
              <div className="cs-grid2">
                <Field label={t('cityLabel') || 'City'} required>
                  <input name="city" value={formData.city} onChange={handleChange} required autoComplete="address-level2" />
                </Field>
                {!isLocalCheckout && (
                  <Field label={t('stateLabel') || 'State'} required>
                    <input name="state" value={formData.state} onChange={handleChange} required autoComplete="address-level1" />
                  </Field>
                )}
              </div>
              {!isLocalCheckout && (
                <Field label={t('addressLabel') || 'Address'} required>
                  <input name="address" value={formData.address} onChange={handleChange} required autoComplete="street-address" />
                </Field>
              )}
              <div className="cs-grid2">
                <Field label={t('blockNumberLabel') || 'Block Number'} required>
                  <input name="blockNumber" value={formData.blockNumber} onChange={handleChange} required inputMode="numeric" />
                </Field>
                <Field label={t('roadNumberLabel') || 'Road Number'} required>
                  <input name="roadNumber" value={formData.roadNumber} onChange={handleChange} required inputMode="numeric" />
                </Field>
              </div>
              <div className="cs-grid2">
                <Field label={t('houseBuildingNumberLabel') || 'House/Building Number'} required>
                  <input name="houseBuildingNumber" value={formData.houseBuildingNumber} onChange={handleChange} required />
                </Field>
                <Field label={t('flatLabel') || 'Flat'}>
                  <input name="flat" value={formData.flat} onChange={handleChange} />
                </Field>
              </div>
            </div>
          )}

          {isLocalCheckout && (
            <Field label={t('staffCodeLabel')} required>
              <input name="staffCode" value={formData.staffCode} onChange={handleChange} type="password" required autoComplete="off" />
            </Field>
          )}

          <label className="cs-agree" htmlFor="agreeCb">
            <input type="checkbox" name="agree" checked={formData.agree} onChange={handleChange} required id="agreeCb" />
            <span>
              {t('ccTermsAgreePrefix')}{' '}
              <Link to="/terms" target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>{t('ccTermsAgreeLink')}</Link>
              {t('ccTermsAgreeSuffix') && t('ccTermsAgreeSuffix') !== 'ccTermsAgreeSuffix' ? ` ${t('ccTermsAgreeSuffix')}` : ''}
            </span>
          </label>

          {formError && <p className="cs-error" role="alert">{formError}</p>}

          <button type="submit" className="cc-btn cc-btn--primary cs-submit" disabled={isLoading}>
            {loadingAction === 'payment'
              ? <LoadingInline label={t('paymentProcessing') || 'Processing...'} />
              : (isLocalCheckout ? (t('payInStoreBtn') || 'Pay in shop') : (t('placeOrderBtn') || 'Place Order'))}
          </button>
          {!isLocalCheckout && (
            <p className="cs-secure">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
              {lang === 'ar' ? 'الدفع يتم عبر بوابة Tap الآمنة. ما نحتفظ ببيانات بطاقتك.' : 'Payment is processed by Tap’s secure gateway. We never store your card details.'}
            </p>
          )}
        </form>

        <aside className="cs-card cs-summary">
          <h2>{t('summaryTitle') || 'Order Summary'}</h2>

          {cartItems.length === 0 ? (
            <p className="cs-muted">{t('summaryEmpty') || 'Cart is empty.'}</p>
          ) : (
            <ul className="cs-items">
              {cartItems.map((item, idx) => (
                <li key={idx} className="cs-item">
                  <PreviewStack layers={item.previewFrontLayers} fallbackSrc={item.previewFront || "/assets/controller.webp"} />
                  <div className="cs-item__body">
                    <div className="cs-item__row">
                      <strong>{cartItemName(item, lang)} <span className="cs-muted">× {item.quantity || 1}</span></strong>
                      <span>{formatFromBhd((item.unitPrice || item.total || 0) * (item.quantity || 1))}</span>
                    </div>
                    <details className="cs-item__details">
                      <summary>{String(t('itemDetailsHeading') || 'Details').replace(/[:：]\s*$/, '')}</summary>
                      <ItemCustomizationSummary item={item} lang={lang} compact hideHeading />
                    </details>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!isLocalCheckout && freeThreshold > 0 && (
            <div className={`cc-note ${freeShipping ? 'cc-note--green' : ''} cs-free`}>
              <div style={{ flex: 1 }}>
                <div>{freeShipping ? t('ccFreeShipUnlocked') : t('ccFreeShipProgress', { amount: formatFromBhd(freeLeft) })}</div>
                {!freeShipping && <div className="cc-progress" aria-hidden="true"><span style={{ width: `${Math.min(100, (subtotal / freeThreshold) * 100)}%` }} /></div>}
              </div>
            </div>
          )}

          <dl className="cs-totals">
            <div><dt>{t('itemsCountLabel')}</dt><dd>{itemsCount}</dd></div>
            <div><dt>{t('subtotalLabel')}</dt><dd>{formatFromBhd(subtotal)}</dd></div>
            <div>
              <dt>{t('shippingLabel')}</dt>
              <dd>{shippingCost === 0 && freeShipping ? <span className="cs-free-tag">{lang === 'ar' ? 'مجاني' : 'Free'}</span> : formatFromBhd(shippingCost)}</dd>
            </div>
            {discountAmount > 0 && (
              <div className="cs-green"><dt>{t('discountLabel') || 'Discount'}</dt><dd>-{formatFromBhd(discountAmount)}</dd></div>
            )}
          </dl>

          <div className="cs-code">
            <label htmlFor="cs-code">{t('discountCodeLabel') || 'Discount code'}</label>
            <div>
              <input id="cs-code" type="text" value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} placeholder={t('discountCodePlaceholder') || ''} autoComplete="off" />
              <button type="button" className="cc-btn cc-btn--ghost cc-btn--sm" onClick={handleApplyDiscount} disabled={discountLoading || !discountInput.trim()}>
                {discountLoading ? '…' : (t('discountApply') || 'Apply')}
              </button>
            </div>
            {discountMessage && <p className={appliedDiscount ? 'cs-green' : 'cs-red'}>{discountMessage}</p>}
          </div>

          <div className="cs-total">
            <span>{t('totalDueLabel')}</span>
            <strong>{formatFromBhd(totalDue)}</strong>
          </div>
          {chargeNote ? <p className="cs-muted cs-small">{chargeNote}</p> : null}
        </aside>
      </div>
    </div>
  );
};

export default CheckoutPage;
