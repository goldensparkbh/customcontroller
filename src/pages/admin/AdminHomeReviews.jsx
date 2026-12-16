import React, { useCallback, useEffect, useState } from 'react';
import LoadingState from '../../components/LoadingState.jsx';
import { adminGetDoc, adminPatchDoc } from '../../services/backendApi.js';
import { HOME_REVIEWS_PATH, normalizeReviews } from '../../lib/homeReviews.js';
import { i18n } from '../../i18n';
import AdminPanel from './components/AdminPanel.jsx';

const field = {
  width: '100%', boxSizing: 'border-box', padding: '0.75rem 0.85rem', borderRadius: '8px',
  border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text)',
};
const box = {
  background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: '10px',
  padding: '1.25rem 1.5rem', display: 'grid', gap: '1rem',
};
const btn = {
  padding: '0.45rem 0.75rem', borderRadius: '8px', border: '1px solid var(--admin-border-strong)',
  background: 'var(--admin-hover)', color: 'var(--admin-text)', cursor: 'pointer', fontSize: '0.82rem',
};
const primary = { ...btn, background: 'var(--button-primary-bg)', color: 'var(--button-primary-text)', border: 'none', fontWeight: 700 };
const label = { display: 'grid', gap: '0.35rem' };

export default function AdminHomeReviews({ lang = 'ar' }) {
  const t = useCallback((key) => i18n[lang]?.admin?.homeReviews?.[key] || key, [lang]);
  const [rows, setRows] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    setRows(null);
    setLoadFailed(false);
    try {
      const snap = await adminGetDoc(HOME_REVIEWS_PATH);
      const data = snap?.data && typeof snap.data === 'object' ? snap.data : snap || {};
      setRows(normalizeReviews(data.items));
    } catch (error) {
      // no document yet = no reviews; any other failure must not end in an empty list being saved
      if (/404|not.?found/i.test(String(error?.message || error))) setRows([]);
      else { console.error(error); setLoadFailed(true); }
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const patch = (id, key, value) => setRows((list) => list.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  const move = (index, delta) => setRows((list) => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    return next;
  });
  const add = () => setRows((list) => [...list, ...normalizeReviews([{ id: `r_${Date.now().toString(36)}` }])]);
  const remove = (id) => { if (window.confirm(t('deleteConfirm'))) setRows((list) => list.filter((r) => r.id !== id)); };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await adminPatchDoc(HOME_REVIEWS_PATH, { items: normalizeReviews(rows), updatedAt: new Date().toISOString() });
      setMessage({ ok: true, text: t('saved') });
    } catch (error) {
      console.error(error);
      setMessage({ ok: false, text: t('saveError') });
    } finally {
      setSaving(false);
    }
  };

  if (loadFailed) {
    return (
      <AdminPanel>
        <div style={box}><p style={{ margin: 0 }}>{t('loadError')}</p><div><button type="button" style={btn} onClick={load}>{t('retry')}</button></div></div>
      </AdminPanel>
    );
  }
  if (!rows) return <LoadingState message={t('loading')} />;

  return (
    <AdminPanel>
      <div style={{ display: 'grid', gap: '1rem' }}>
        <p style={{ margin: 0, opacity: 0.82, lineHeight: 1.6 }}>{t('blurb')}</p>
        {message && (
          <div role="status" style={{ padding: '0.75rem 1rem', borderRadius: '8px', border: `1px solid ${message.ok ? 'rgba(47,159,255,0.35)' : 'rgba(232,72,106,0.45)'}`, background: message.ok ? 'rgba(47,159,255,0.12)' : 'rgba(232,72,106,0.12)' }}>
            {message.text}
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          <button type="button" style={btn} onClick={add}>{t('add')}</button>
          <button type="button" style={primary} onClick={save} disabled={saving}>{saving ? t('saving') : t('save')}</button>
        </div>
        {!rows.length && <div style={box}><p style={{ margin: 0 }}>{t('empty')}</p></div>}
        {rows.map((r, i) => (
          <div key={r.id} style={box}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{t('item')} {i + 1}</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                  <input type="checkbox" checked={r.enabled} onChange={(e) => patch(r.id, 'enabled', e.target.checked)} />
                  {t('enabled')}
                </label>
                <button type="button" style={btn} onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('up')}>↑</button>
                <button type="button" style={btn} onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={t('down')}>↓</button>
                <button type="button" style={btn} onClick={() => remove(r.id)}>{t('delete')}</button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.85rem' }}>
              <label style={label}><span>{t('name')}</span><input style={field} maxLength={60} value={r.name} onChange={(e) => patch(r.id, 'name', e.target.value)} /></label>
              <label style={label}><span>{t('city')}</span><input style={field} maxLength={60} value={r.city} onChange={(e) => patch(r.id, 'city', e.target.value)} /></label>
              <label style={label}><span>{t('rating')}</span>
                <select style={field} value={r.rating} onChange={(e) => patch(r.id, 'rating', Number(e.target.value))}>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}
                </select>
              </label>
            </div>
            <label style={label}><span>{t('text')}</span><textarea dir="auto" maxLength={600} style={{ ...field, minHeight: '90px', resize: 'vertical' }} value={r.text} onChange={(e) => patch(r.id, 'text', e.target.value)} /></label>
          </div>
        ))}
      </div>
    </AdminPanel>
  );
}
