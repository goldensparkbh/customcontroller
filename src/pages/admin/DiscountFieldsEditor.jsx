import React from 'react';
import { effectiveOptionPrice } from '../../lib/pricing.js';
import { adminAlign } from './adminUi.js';

/**
 * Discount fields stored on a configurator option, a part, or the base controller:
 * discountActive (boolean), discountType ('percent' | 'amount'), discountValue (number),
 * discountEndsAt (ISO date string or '').
 */
export const emptyDiscountForm = () => ({
    discountActive: false,
    discountType: 'percent',
    discountValue: '',
    discountEndsAt: ''
});

export function discountFormFromRecord(record = {}) {
    const ends = String(record?.discountEndsAt || '');
    return {
        discountActive: record?.discountActive === true,
        discountType: record?.discountType === 'amount' ? 'amount' : 'percent',
        discountValue: record?.discountValue != null && record.discountValue !== '' ? String(record.discountValue) : '',
        discountEndsAt: /^\d{4}-\d{2}-\d{2}/.test(ends) ? ends.slice(0, 10) : ''
    };
}

/** Payload for adminPatchDoc. Clearing the end date stores null. */
export function discountPayloadFromForm(form = {}) {
    const value = Number(form.discountValue);
    return {
        discountActive: Boolean(form.discountActive) && Number.isFinite(value) && value > 0,
        discountType: form.discountType === 'amount' ? 'amount' : 'percent',
        discountValue: Number.isFinite(value) && value > 0 ? (form.discountType === 'percent' ? Math.min(100, value) : value) : 0,
        discountEndsAt: form.discountEndsAt ? String(form.discountEndsAt).slice(0, 10) : null
    };
}

/** Short label such as "-15%" or "-2.000 BHD" when a discount is active now. */
export function describeActiveDiscount(record, isAr) {
    const r = effectiveOptionPrice({ ...record, sellPrice: 100 }, null);
    if (!r.discount) return '';
    return r.discount.type === 'percent'
        ? `-${r.discount.value}%`
        : `-${Number(r.discount.value).toFixed(3)} ${isAr ? 'د.ب' : 'BHD'}`;
}

const fieldStyle = {
    width: '100%',
    padding: '0.6rem 0.7rem',
    borderRadius: '8px',
    border: '1px solid var(--admin-border)',
    background: 'var(--admin-raised)',
    color: 'var(--admin-text)'
};

/**
 * @param {{ value: object, onChange: (next: object) => void, isAr: boolean, title?: string,
 *   hint?: string, previewPrice?: number|string }} props
 */
export default function DiscountFieldsEditor({ value, onChange, isAr, title, hint, previewPrice }) {
    const form = value || emptyDiscountForm();
    const patch = (key, next) => onChange({ ...form, [key]: next });
    const listPrice = Number(previewPrice);
    const preview = Number.isFinite(listPrice) && listPrice > 0
        ? effectiveOptionPrice({ sellPrice: listPrice, ...discountPayloadFromForm(form) }, null)
        : null;
    const expired = form.discountEndsAt && new Date(`${form.discountEndsAt}T23:59:59.999Z`).getTime() < Date.now();

    return (
        <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '1rem 1.1rem', display: 'grid', gap: '0.75rem', textAlign: adminAlign(isAr) }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div>
                    <div style={{ fontWeight: 700, color: 'var(--admin-text-strong)' }}>{title || (isAr ? 'الخصم' : 'Discount')}</div>
                    {hint ? <div style={{ fontSize: '0.82rem', color: 'var(--admin-muted)', marginTop: '0.2rem' }}>{hint}</div> : null}
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', color: 'var(--admin-text)' }}>
                    <input
                        type="checkbox"
                        checked={Boolean(form.discountActive)}
                        onChange={(e) => patch('discountActive', e.target.checked)}
                    />
                    {isAr ? 'تفعيل الخصم' : 'Discount active'}
                </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', opacity: form.discountActive ? 1 : 0.6 }}>
                <label style={{ display: 'grid', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--admin-text-secondary)' }}>{isAr ? 'نوع الخصم' : 'Type'}</span>
                    <select value={form.discountType} onChange={(e) => patch('discountType', e.target.value)} style={fieldStyle}>
                        <option value="percent">{isAr ? 'نسبة مئوية (%)' : 'Percent (%)'}</option>
                        <option value="amount">{isAr ? 'مبلغ ثابت (د.ب)' : 'Fixed amount (BHD)'}</option>
                    </select>
                </label>
                <label style={{ display: 'grid', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--admin-text-secondary)' }}>{isAr ? 'القيمة' : 'Value'}</span>
                    <input
                        type="number"
                        min="0"
                        max={form.discountType === 'percent' ? 100 : undefined}
                        step={form.discountType === 'percent' ? '1' : '0.001'}
                        value={form.discountValue}
                        onChange={(e) => patch('discountValue', e.target.value)}
                        placeholder={form.discountType === 'percent' ? '10' : '2.000'}
                        style={fieldStyle}
                    />
                </label>
                <label style={{ display: 'grid', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--admin-text-secondary)' }}>{isAr ? 'ينتهي في (اختياري)' : 'Ends on (optional)'}</span>
                    <input
                        type="date"
                        value={form.discountEndsAt || ''}
                        onChange={(e) => patch('discountEndsAt', e.target.value)}
                        style={fieldStyle}
                    />
                </label>
            </div>
            {expired ? (
                <div style={{ fontSize: '0.85rem', color: '#f85149' }}>{isAr ? 'تاريخ الانتهاء مضى، الخصم لن يُطبّق.' : 'End date has passed, the discount will not apply.'}</div>
            ) : null}
            {preview ? (
                <div style={{ fontSize: '0.88rem', color: 'var(--admin-muted)' }}>
                    {isAr ? 'السعر للعميل: ' : 'Customer price: '}
                    {preview.discount ? (
                        <>
                            <span style={{ textDecoration: 'line-through', marginInlineEnd: '0.4rem' }}>{preview.originalPrice.toFixed(3)}</span>
                            <strong style={{ color: '#3fb950' }}>{preview.price.toFixed(3)} {isAr ? 'د.ب' : 'BHD'}</strong>
                        </>
                    ) : (
                        <strong>{preview.originalPrice.toFixed(3)} {isAr ? 'د.ب' : 'BHD'}</strong>
                    )}
                </div>
            ) : null}
        </div>
    );
}
