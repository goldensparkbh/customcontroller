import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getOrderNumber, padNumericString } from './recordNumbers';
import { adminBatch, adminDeleteDoc, adminGetDoc, adminPatchDoc, adminSendTrackingEmail } from '../../services/backendApi.js';
import { getOrderTotal, loadOrders } from './adminOrderData.js';
import LoadingState from '../../components/LoadingState.jsx';
import ShippingAddressDisplay from '../../components/ShippingAddressDisplay.jsx';
import ItemCustomizationSummary from '../../components/ItemCustomizationSummary.jsx';
import { i18n } from '../../i18n';
import { adminAlign } from './adminUi.js';
import {
    WHATSAPP_BODY_FONT_STACK,
    WHATSAPP_TEMPLATE_TAGS,
    applyWhatsAppTemplateBody,
    buildWhatsAppTemplateContext,
    loadWhatsAppTemplates
} from './whatsappTemplates';

const LIST_COLUMNS = '1.1fr 1.25fr 0.8fr 0.95fr 0.9fr 0.9fr';
const CHECKBOX_COL_WIDTH = '44px';
const FIRESTORE_BATCH_DELETE_LIMIT = 450;
const ORDER_STATUS_OPTIONS = ['Paid', 'On Going', 'Completed', 'Shipped', 'Canceled'];
const ORDER_URGENCY_OPTIONS = ['Normal', 'Urgent', 'Very Urgent'];
const PAYMENT_STATUS_OPTIONS = ['Pending', 'Paid', 'Failed', 'Refunded'];

const editInputStyle = {
    width: '100%',
    padding: '0.55rem 0.65rem',
    borderRadius: '6px',
    border: '1px solid var(--admin-border-strong)',
    background: 'var(--admin-hover-alt)',
    color: 'var(--admin-text)',
    font: 'inherit'
};

const buildEditFormFromOrder = (order) => {
    const customer = order?.customer || {};
    const shipping = order?.shipping || {};
    return {
        firstName: customer.firstName || customer.first_name || '',
        lastName: customer.lastName || customer.last_name || '',
        email: customer.email || '',
        phone: customer.phone || '',
        shippingMethod: shipping.method || '',
        country: shipping.country || '',
        city: shipping.city || '',
        state: shipping.state || '',
        addressLine: shipping.addressLine || shipping.address || '',
        blockNumber: shipping.blockNumber || '',
        roadNumber: shipping.roadNumber || '',
        houseBuildingNumber: shipping.houseBuildingNumber || '',
        flat: shipping.flat || '',
        paymentStatus: order?.paymentStatus || 'Pending',
        total: String(order?.total ?? ''),
        adminNotes: order?.adminNotes || ''
    };
};

const getItemLineTotal = (item) => {
    const qty = item?.quantity || 1;
    const unit = item?.unitPrice ?? item?.total ?? 0;
    return Number(unit) * qty;
};

const getCustomerName = (order) => {
    const customer = order?.customer || {};
    return [customer.first_name || customer.firstName, customer.last_name || customer.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() || 'N/A';
};

const getPaymentMethod = (order) => order?.payment_method || order?.paymentMethod || 'tap';
const getPaymentStatus = (order) => order?.paymentStatus || 'Pending';
const getPaymentReference = (order) =>
    order?.staffName ||
    order?.paymentReference ||
    order?.paymentDetails?.staffName ||
    order?.paymentDetails?.reference?.payment ||
    order?.paymentDetails?.reference?.transaction ||
    order?.paymentDetails?.id ||
    '';
const getDiscountCode = (order) => String(order?.discountCode || '').trim().toUpperCase();
const getDiscountAmount = (order) => Number(order?.discountAmount || 0);
const orderUsedDiscount = (order) => Boolean(getDiscountCode(order) || getDiscountAmount(order) > 0);
const getOrderNumberLabel = (order) => `#${padNumericString(getOrderNumber(order), 6)}`;
const getTrackingNumber = (order) => order?.shipping?.trackingNumber || '';
const getInventorySyncStatus = (order) => String(order?.inventorySyncStatus || '').trim();
const getInventorySyncError = (order) => String(order?.inventorySyncError || '').trim();
const getInventoryAdjustments = (order) => Array.isArray(order?.inventoryAdjustments) ? order.inventoryAdjustments : [];
const normalizeWhatsAppPhone = (phone) => String(phone || '').replace(/\D/g, '');

/**
 * Synchronous copy so we can open WhatsApp in the same click (popup blockers + async clipboard break that).
 * URL ?text= often corrupts emoji () for long Arabic messages in WhatsApp.
 */
function copyPlainTextToClipboardSync(text) {
    const value = String(text ?? '').normalize('NFC');
    try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, value.length);
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    } catch {
        return false;
    }
}
const normalizeOrderUrgency = (urgency) => {
    const normalized = String(urgency || '').trim().toLowerCase();
    if (normalized === 'urgent') return 'Urgent';
    if (normalized === 'very urgent' || normalized === 'veryurgent') return 'Very Urgent';
    return 'Normal';
};
const normalizeOrderStatus = (status, order) => {
    const normalized = String(status || '').trim().toLowerCase();
    if (normalized === 'paid') return 'Paid';
    if (normalized === 'on going' || normalized === 'ongoing' || normalized === 'in progress') return 'On Going';
    if (normalized === 'completed') return 'Completed';
    if (normalized === 'shipped') return 'Shipped';
    if (normalized === 'canceled' || normalized === 'cancelled') return 'Canceled';
    if (normalized === 'confirmed') return 'Paid';
    if (normalized === 'pending') return order?.paymentStatus === 'Paid' ? 'Paid' : 'On Going';
    return ORDER_STATUS_OPTIONS.includes(status) ? status : 'On Going';
};
const getUrgencyBadgeStyle = (urgency) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '92px',
    padding: '0.3rem 0.55rem',
    borderRadius: '999px',
    fontSize: '0.78rem',
    fontWeight: 700,
    background:
        normalizeOrderUrgency(urgency) === 'Very Urgent' ? '#ef4444' :
            normalizeOrderUrgency(urgency) === 'Urgent' ? '#f97316' : '#64748b',
    color: '#f8fafc'
});

const getFirstPreviewLinks = (order, origin) => {
    const baseUrl = String(origin || '').replace(/\/$/, '');
    if (!baseUrl) return null;
    const items = Array.isArray(order?.items) ? order.items : [];
    const itemIndex = items.findIndex((item) => item?.previewFront || item?.previewBack);
    if (itemIndex < 0) return null;

    const selectedItem = items[itemIndex];
    return {
        front: selectedItem?.previewFront ? `${baseUrl}/api/orderPreview?orderId=${encodeURIComponent(order.id)}&itemIndex=${itemIndex}&side=front` : '',
        back: selectedItem?.previewBack ? `${baseUrl}/api/orderPreview?orderId=${encodeURIComponent(order.id)}&itemIndex=${itemIndex}&side=back` : ''
    };
};

const formatDate = (value) => {
    if (!value) return 'N/A';
    if (typeof value?.toDate === 'function') return value.toDate().toLocaleString();
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleString();
};

const getStatusBadgeStyle = (status) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '88px',
    padding: '0.3rem 0.55rem',
    borderRadius: '999px',
    fontSize: '0.78rem',
    fontWeight: 700,
    background:
        normalizeOrderStatus(status) === 'Completed' ? '#4ade80' :
            normalizeOrderStatus(status) === 'Shipped' ? '#3b82f6' :
                normalizeOrderStatus(status) === 'Paid' ? '#facc15' :
                    normalizeOrderStatus(status) === 'Canceled' ? '#ef4444' : '#f97316',
    color: '#081018'
});

const getInventorySyncBadgeStyle = (status) => {
    const normalized = String(status || '').trim().toLowerCase();
    const palette = {
        completed: { background: 'rgba(34,197,94,0.18)', border: '1px solid rgba(34,197,94,0.35)', color: '#86efac' },
        failed: { background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5' },
        skipped_unpaid: { background: 'rgba(148,163,184,0.12)', border: '1px solid rgba(148,163,184,0.28)', color: '#cbd5e1' },
        not_required: { background: 'rgba(148,163,184,0.12)', border: '1px solid rgba(148,163,184,0.28)', color: '#cbd5e1' },
        not_required_lower: { background: 'rgba(148,163,184,0.12)', border: '1px solid rgba(148,163,184,0.28)', color: '#cbd5e1' }
    };
    const key = normalized === 'not required' ? 'not_required' : normalized;
    const theme = palette[key] || { background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.28)', color: '#fdba74' };
    return {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.28rem 0.55rem',
        borderRadius: '999px',
        fontSize: '0.76rem',
        fontWeight: 800,
        letterSpacing: '0.03em',
        ...theme
    };
};

const getInventorySyncLabel = (status, isAr) => {
    const normalized = String(status || '').trim();
    if (!normalized) return isAr ? 'غير معروف' : 'Unknown';
    if (normalized === 'completed') return isAr ? 'تم الخصم' : 'Deducted';
    if (normalized === 'failed') return isAr ? 'فشل الخصم' : 'Failed';
    if (normalized === 'skipped_unpaid') return isAr ? 'لم يتم (غير مدفوع)' : 'Skipped (Unpaid)';
    if (normalized === 'not_required') return isAr ? 'لا حاجة' : 'Not required';
    return normalized;
};

const sectionCardStyle = {
    background: 'var(--admin-surface)',
    border: '1px solid var(--admin-border)',
    borderRadius: '10px',
    overflow: 'hidden'
};

const ORDER_STAT_ACCENT = {
    all: '#58a6ff',
    Paid: '#facc15',
    'On Going': '#f97316',
    Completed: '#4ade80',
    Shipped: '#3b82f6',
    Canceled: '#ef4444'
};

function buildOrderStats(orderList = []) {
    const byStatus = Object.fromEntries(ORDER_STATUS_OPTIONS.map((status) => [status, 0]));
    let totalRevenue = 0;

    orderList.forEach((order) => {
        const status = normalizeOrderStatus(order.status, order);
        if (Object.prototype.hasOwnProperty.call(byStatus, status)) {
            byStatus[status] += 1;
        } else {
            byStatus['On Going'] += 1;
        }
        totalRevenue += getOrderTotal(order);
    });

    return {
        total: orderList.length,
        byStatus,
        totalRevenue
    };
}

const listCellBase = {
    minWidth: 0
};

const PreviewStack = ({ layers, fallbackSrc, alt }) => (
    <div
        style={{
            position: 'relative',
            aspectRatio: '1.5',
            background: 'var(--admin-preview-bg)',
            borderRadius: '8px',
            overflow: 'hidden',
            border: '1px solid rgba(255,255,255,0.1)'
        }}
    >
        {Array.isArray(layers) && layers.length > 0 ? (
            layers.map((layer, idx) => (
                <img
                    key={`${layer?.src || 'layer'}-${idx}`}
                    src={layer?.src}
                    alt={idx === 0 ? alt : ''}
                    style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        opacity: layer?.opacity == null ? 1 : layer.opacity,
                        zIndex: layer?.zIndex == null ? idx : layer.zIndex,
                        pointerEvents: 'none'
                    }}
                />
            ))
        ) : (
            <img
                src={fallbackSrc || '/assets/controller.png'}
                alt={alt}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
        )}
    </div>
);

const PreviewPanel = ({ label, children }) => (
    <div style={{ display: 'grid', gap: '0.35rem' }}>
        <div style={{ fontSize: '0.74rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {label}
        </div>
        {children}
    </div>
);

const ItemPreview = ({ item }) => {
    if (item?.preview) {
        return (
            <PreviewPanel label="Preview">
                <div
                    style={{
                        position: 'relative',
                        aspectRatio: '1.5',
                        background: 'var(--admin-preview-bg)',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        border: '1px solid rgba(255,255,255,0.1)'
                    }}
                    dangerouslySetInnerHTML={{ __html: item.preview }}
                />
            </PreviewPanel>
        );
    }

    return (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
            <PreviewPanel label="Front">
                <PreviewStack
                    layers={item?.previewFrontLayers}
                    fallbackSrc={item?.previewFront || '/assets/controller.png'}
                    alt="Front"
                />
            </PreviewPanel>
            {(item?.previewBackLayers?.length > 0 || item?.previewBack) && (
                <PreviewPanel label="Back">
                    <PreviewStack
                        layers={item?.previewBackLayers}
                        fallbackSrc={item?.previewBack}
                        alt="Back"
                    />
                </PreviewPanel>
            )}
        </div>
    );
};

const DetailField = ({ label, value, isAr }) => {
    const align = adminAlign(isAr);
    return (
        <div style={{ display: 'grid', gap: '0.2rem', textAlign: align }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {label}
            </div>
            <div style={{ color: 'var(--admin-text)', lineHeight: 1.45 }}>{value || 'N/A'}</div>
        </div>
    );
};

const EditField = ({ label, value, onChange, isAr, type = 'text', as = 'input', rows = 3 }) => {
    const align = adminAlign(isAr);
    const sharedProps = {
        value,
        onChange,
        style: { ...editInputStyle, textAlign: align }
    };
    return (
        <div style={{ display: 'grid', gap: '0.35rem', textAlign: align }}>
            <label style={{ fontSize: '0.72rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {label}
            </label>
            {as === 'textarea' ? (
                <textarea {...sharedProps} rows={rows} />
            ) : (
                <input {...sharedProps} type={type} />
            )}
        </div>
    );
};

const DetailActionField = ({ label, value, helperText, onClick, disabled, isAr }) => {
    const align = adminAlign(isAr);
    return (
        <div style={{ display: 'grid', gap: '0.2rem', textAlign: align }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {label}
            </div>
            <button
                type="button"
                onClick={onClick}
                disabled={disabled}
                style={{
                    padding: 0,
                    border: 'none',
                    background: 'transparent',
                    color: disabled ? 'var(--admin-muted)' : '#58a6ff',
                    lineHeight: 1.45,
                    textAlign: align,
                    font: 'inherit',
                    cursor: disabled ? 'not-allowed' : 'pointer'
                }}
            >
                {value || 'N/A'}
            </button>
            <div style={{ fontSize: '0.76rem', color: 'var(--admin-muted)' }}>
                {helperText}
            </div>
        </div>
    );
};

async function deleteOrderDocuments(orderIds) {
    const ids = [...new Set(orderIds.map(String).filter(Boolean))];
    for (let i = 0; i < ids.length; i += FIRESTORE_BATCH_DELETE_LIMIT) {
        const chunk = ids.slice(i, i + FIRESTORE_BATCH_DELETE_LIMIT);
        await adminBatch({ deletes: chunk.map((id) => `orders/${id}`) });
    }
}

const AdminOrders = ({ lang = 'ar' }) => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedOrderId, setSelectedOrderId] = useState('');
    const [detailOpen, setDetailOpen] = useState(false);
    const [detailStatus, setDetailStatus] = useState('Paid');
    const [detailUrgency, setDetailUrgency] = useState('Normal');
    const [detailTrackingNumber, setDetailTrackingNumber] = useState('');
    const [orderEditMode, setOrderEditMode] = useState(false);
    const [editForm, setEditForm] = useState(() => buildEditFormFromOrder(null));
    const [whatsAppOpen, setWhatsAppOpen] = useState(false);
    const [whatsAppSendHint, setWhatsAppSendHint] = useState(null);
    const [selectedTemplateKey, setSelectedTemplateKey] = useState('controller_ready');
    const [waTemplateDefs, setWaTemplateDefs] = useState([]);
    const [waTemplatesLoading, setWaTemplatesLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [paymentFilter, setPaymentFilter] = useState('all');
    const [urgencyFilter, setUrgencyFilter] = useState('all');
    const [saving, setSaving] = useState(false);
    const [trackingEmailBusy, setTrackingEmailBusy] = useState(false);
    const [trackingEmailNote, setTrackingEmailNote] = useState('');
    const [selectedOrderIds, setSelectedOrderIds] = useState(() => new Set());
    const [deletingOrders, setDeletingOrders] = useState(false);
    const selectAllCheckboxRef = useRef(null);

    const isAr = lang === 'ar';
    const listCellStyle = useMemo(() => ({ ...listCellBase, textAlign: adminAlign(isAr) }), [isAr]);
    const t = (path) => {
        const keys = path.split('.');
        let result = i18n[lang];
        if (!result) return path;
        for (const key of keys) {
            result = result[key];
            if (!result) return path;
        }
        return result || path;
    };

    const getStatusLabelText = (status) => {
        const normalized = normalizeOrderStatus(status);
        if (normalized === 'Paid') return isAr ? 'مدفوع' : 'Paid';
        if (normalized === 'On Going') return isAr ? 'قيد التنفيذ' : 'On Going';
        if (normalized === 'Completed') return isAr ? 'مكتمل' : 'Completed';
        if (normalized === 'Shipped') return isAr ? 'تم الشحن' : 'Shipped';
        if (normalized === 'Canceled') return isAr ? 'ملغي' : 'Canceled';
        return status;
    };

    const getUrgencyLabelText = (urgency) => {
        const normalized = normalizeOrderUrgency(urgency);
        if (normalized === 'Very Urgent') return isAr ? 'عاجل جداً' : 'Very Urgent';
        if (normalized === 'Urgent') return isAr ? 'عاجل' : 'Urgent';
        return isAr ? 'عادي' : 'Normal';
    };

    const fetchOrders = async () => {
        setLoading(true);
        try {
            const ordersList = await loadOrders();
            setOrders(ordersList);
            setSelectedOrderId((current) => (
                ordersList.some((order) => order.id === current) ? current : ''
            ));
        } catch (error) {
            console.error('Error fetching orders: ', error);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchOrders();
    }, []);

    useEffect(() => {
        if (!whatsAppOpen) return undefined;
        let cancelled = false;
        (async () => {
            try {
                setWaTemplatesLoading(true);
                const list = await loadWhatsAppTemplates();
                if (cancelled) return;
                setWaTemplateDefs(list);
                setSelectedTemplateKey((prev) => {
                    if (list.some((t) => t.id === prev)) return prev;
                    const preferred = list.find((t) => t.id === 'controller_ready');
                    return (preferred || list[0])?.id || prev;
                });
            } catch (error) {
                console.error('Failed to load WhatsApp templates', error);
                if (!cancelled) {
                    alert(isAr ? 'تعذر تحميل قوالب واتساب' : 'Failed to load WhatsApp templates');
                }
            } finally {
                if (!cancelled) setWaTemplatesLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [whatsAppOpen, isAr]);

    const selectedOrder = useMemo(
        () => orders.find((order) => order.id === selectedOrderId) || null,
        [orders, selectedOrderId]
    );

    const paymentStatusOptions = useMemo(() => {
        const values = new Set(['Paid', 'Pending', 'Failed']);
        orders.forEach((order) => {
            const paymentStatus = String(getPaymentStatus(order) || '').trim();
            if (paymentStatus) values.add(paymentStatus);
        });
        return Array.from(values);
    }, [orders]);

    const filteredOrders = useMemo(() => {
        const queryValue = searchTerm.trim().toLowerCase();
        return orders.filter((order) => {
            const normalizedStatus = normalizeOrderStatus(order.status, order);
            const normalizedUrgency = normalizeOrderUrgency(order.urgency);
            const normalizedPaymentStatus = String(getPaymentStatus(order) || 'Pending').trim();

            if (statusFilter !== 'all' && normalizedStatus !== statusFilter) return false;
            if (paymentFilter !== 'all' && normalizedPaymentStatus !== paymentFilter) return false;
            if (urgencyFilter !== 'all' && normalizedUrgency !== urgencyFilter) return false;
            if (!queryValue) return true;

            const searchableText = [
                getOrderNumberLabel(order),
                getCustomerName(order),
                order.customer?.email,
                order.customer?.phone,
                getPaymentReference(order),
                getTrackingNumber(order),
                normalizedStatus,
                normalizedUrgency,
                normalizedPaymentStatus
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            return searchableText.includes(queryValue);
        });
    }, [orders, paymentFilter, searchTerm, statusFilter, urgencyFilter]);

    const orderStats = useMemo(() => buildOrderStats(orders), [orders]);
    const filteredStats = useMemo(() => buildOrderStats(filteredOrders), [filteredOrders]);

    const hasActiveFilters =
        statusFilter !== 'all' ||
        paymentFilter !== 'all' ||
        urgencyFilter !== 'all' ||
        searchTerm.trim().length > 0;

    const filteredOrderIds = useMemo(() => filteredOrders.map((o) => o.id), [filteredOrders]);
    const allFilteredSelected = filteredOrderIds.length > 0 && filteredOrderIds.every((id) => selectedOrderIds.has(id));
    const someFilteredSelected = filteredOrderIds.some((id) => selectedOrderIds.has(id)) && !allFilteredSelected;

    useEffect(() => {
        const el = selectAllCheckboxRef.current;
        if (el) el.indeterminate = someFilteredSelected;
    }, [someFilteredSelected]);

    const customerPhoneDigits = useMemo(
        () => normalizeWhatsAppPhone(selectedOrder?.customer?.phone),
        [selectedOrder]
    );

    const waTemplateContext = useMemo(
        () => buildWhatsAppTemplateContext(
            selectedOrder,
            detailTrackingNumber.trim(),
            typeof window !== 'undefined' ? window.location.origin : ''
        ),
        [detailTrackingNumber, selectedOrder]
    );

    const whatsAppTemplates = useMemo(() => {
        if (!waTemplateContext) return [];
        return waTemplateDefs.map((def) => ({
            key: def.id,
            label: def.label,
            message: applyWhatsAppTemplateBody(def.body, waTemplateContext)
        }));
    }, [waTemplateContext, waTemplateDefs]);

    const selectedWhatsAppTemplate = useMemo(() => {
        if (!whatsAppTemplates.length) return null;
        return whatsAppTemplates.find((template) => template.key === selectedTemplateKey) || whatsAppTemplates[0];
    }, [selectedTemplateKey, whatsAppTemplates]);

    const previewLinks = useMemo(
        () => getFirstPreviewLinks(selectedOrder, typeof window !== 'undefined' ? window.location.origin : ''),
        [selectedOrder]
    );

    const hasOrderChanges = useMemo(() => {
        if (!selectedOrder) return false;
        const baseChanges =
            detailStatus !== normalizeOrderStatus(selectedOrder.status, selectedOrder) ||
            detailUrgency !== normalizeOrderUrgency(selectedOrder.urgency) ||
            detailTrackingNumber.trim() !== getTrackingNumber(selectedOrder).trim();
        if (!orderEditMode) return baseChanges;
        const original = buildEditFormFromOrder(selectedOrder);
        const editChanged = Object.keys(original).some((key) => String(editForm[key] ?? '').trim() !== String(original[key] ?? '').trim());
        return baseChanges || editChanged;
    }, [selectedOrder, detailStatus, detailUrgency, detailTrackingNumber, orderEditMode, editForm]);

    useEffect(() => {
        setDetailStatus(normalizeOrderStatus(selectedOrder?.status, selectedOrder));
        setDetailUrgency(normalizeOrderUrgency(selectedOrder?.urgency));
        setDetailTrackingNumber(getTrackingNumber(selectedOrder));
        setEditForm(buildEditFormFromOrder(selectedOrder));
        setOrderEditMode(false);
        setWhatsAppOpen(false);
        setSelectedTemplateKey('controller_ready');
    }, [selectedOrder]);

    useEffect(() => {
        setTrackingEmailNote('');
    }, [selectedOrder?.id]);

    useEffect(() => {
        if (!detailOpen) return undefined;

        const previousOverflow = document.body.style.overflow;
        const handleKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            if (whatsAppOpen) {
                setWhatsAppOpen(false);
                return;
            }
            setDetailOpen(false);
        };

        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [detailOpen, whatsAppOpen]);

    const openOrderDetails = (orderId) => {
        setSelectedOrderId(orderId);
        setDetailOpen(true);
    };

    const closeOrderDetails = () => {
        setWhatsAppOpen(false);
        setOrderEditMode(false);
        setDetailOpen(false);
    };

    const patchEditField = (key, value) => {
        setEditForm((current) => ({ ...current, [key]: value }));
    };

    const handleStatusSave = async () => {
        if (!selectedOrder || saving || !hasOrderChanges) return;

        setSaving(true);
        try {
            const trackingNumber = detailTrackingNumber.trim();
            const updatedAt = new Date().toISOString();
            const patch = {
                status: detailStatus,
                urgency: detailUrgency,
                updatedAt,
                shipping: {
                    ...(selectedOrder.shipping || {}),
                    trackingNumber
                }
            };

            if (orderEditMode) {
                patch.customer = {
                    ...(selectedOrder.customer || {}),
                    firstName: editForm.firstName.trim(),
                    lastName: editForm.lastName.trim(),
                    first_name: editForm.firstName.trim(),
                    last_name: editForm.lastName.trim(),
                    email: editForm.email.trim(),
                    phone: editForm.phone.trim()
                };
                patch.shipping = {
                    ...(selectedOrder.shipping || {}),
                    method: editForm.shippingMethod.trim(),
                    country: editForm.country.trim(),
                    city: editForm.city.trim(),
                    state: editForm.state.trim(),
                    addressLine: editForm.addressLine.trim(),
                    address: editForm.addressLine.trim(),
                    blockNumber: editForm.blockNumber.trim(),
                    roadNumber: editForm.roadNumber.trim(),
                    houseBuildingNumber: editForm.houseBuildingNumber.trim(),
                    flat: editForm.flat.trim(),
                    trackingNumber
                };
                patch.paymentStatus = editForm.paymentStatus.trim() || getPaymentStatus(selectedOrder);
                const nextTotal = Number(editForm.total);
                if (Number.isFinite(nextTotal)) patch.total = nextTotal;
                patch.adminNotes = editForm.adminNotes.trim();
            }

            await adminPatchDoc(`orders/${selectedOrder.id}`, patch);

            setOrders((current) => current.map((order) => (
                order.id === selectedOrder.id
                    ? {
                        ...order,
                        ...patch,
                        customer: patch.customer || order.customer,
                        shipping: patch.shipping || order.shipping
                    }
                    : order
            )));
            setOrderEditMode(false);
            if (trackingNumber && trackingNumber !== getTrackingNumber(selectedOrder)) {
                setTrackingEmailNote(isAr ? 'سيتم إرسال بريد التتبع للعميل تلقائياً.' : 'The tracking email is being sent to the customer.');
                const savedOrderId = selectedOrder.id;
                window.setTimeout(() => refreshOrderFromServer(savedOrderId), 4000);
            }
        } catch (error) {
            console.error('Error updating status', error);
            alert('Failed to update status');
        } finally {
            setSaving(false);
        }
    };

    const refreshOrderFromServer = async (orderId) => {
        try {
            const fresh = await adminGetDoc(`orders/${orderId}`);
            if (!fresh || typeof fresh !== 'object') return;
            setOrders((current) => current.map((order) => (
                order.id === orderId
                    ? { ...order, trackingEmail: fresh.trackingEmail, trackingEmailSentFor: fresh.trackingEmailSentFor }
                    : order
            )));
        } catch (error) {
            console.warn('Could not refresh order', error);
        }
    };

    const handleSendTrackingEmail = async () => {
        if (!selectedOrder || trackingEmailBusy) return;
        if (!getTrackingNumber(selectedOrder)) {
            alert(isAr ? 'احفظ رقم التتبع أولاً.' : 'Save a tracking number first.');
            return;
        }
        setTrackingEmailBusy(true);
        setTrackingEmailNote('');
        try {
            const result = await adminSendTrackingEmail(selectedOrder.id, { force: true });
            setTrackingEmailNote(result?.status === 'sent'
                ? (isAr ? `تم الإرسال إلى ${result.to}` : `Sent to ${result.to}`)
                : `${isAr ? 'لم يتم الإرسال' : 'Not sent'}: ${result?.status || ''} ${result?.error || ''}`.trim());
            await refreshOrderFromServer(selectedOrder.id);
        } catch (error) {
            console.error('Tracking email failed', error);
            setTrackingEmailNote(isAr ? 'فشل إرسال بريد التتبع.' : 'Failed to send the tracking email.');
        } finally {
            setTrackingEmailBusy(false);
        }
    };

    const openWhatsAppModal = () => {
        if (!customerPhoneDigits) {
            alert('Customer phone number is missing or invalid.');
            return;
        }
        setWhatsAppOpen(true);
    };

    const closeWhatsAppModal = () => {
        setWhatsAppOpen(false);
        setWhatsAppSendHint(null);
    };

    const handleSendWhatsApp = () => {
        if (!customerPhoneDigits || !selectedWhatsAppTemplate?.message) {
            alert(isAr ? 'الرسالة غير جاهزة.' : 'WhatsApp message is not ready.');
            return;
        }

        const message = String(selectedWhatsAppTemplate.message).normalize('NFC');
        const waChatUrl = `https://wa.me/${customerPhoneDigits}`;

        if (copyPlainTextToClipboardSync(message)) {
            const w = window.open(waChatUrl, '_blank', 'noopener,noreferrer');
            if (!w) {
                alert(
                    isAr
                        ? 'المتصفح منع فتح واتساب. اسمح بالنوافذ المنبثقة. الرسالة منسوخة — الصقها يدوياً في محادثة واتساب.'
                        : 'Pop-up blocked. The message is copied — open WhatsApp and paste, or allow pop-ups and try again.'
                );
            }
            setWhatsAppSendHint('paste');
            return;
        }

        window.open(`${waChatUrl}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
        setWhatsAppSendHint('url_fallback');
    };

    const handleResetFilters = () => {
        setSearchTerm('');
        setStatusFilter('all');
        setPaymentFilter('all');
        setUrgencyFilter('all');
    };

    const toggleOrderSelected = (orderId) => {
        setSelectedOrderIds((prev) => {
            const next = new Set(prev);
            if (next.has(orderId)) next.delete(orderId);
            else next.add(orderId);
            return next;
        });
    };

    const handleSelectAllFilteredChange = () => {
        setSelectedOrderIds((prev) => {
            const next = new Set(prev);
            const fids = filteredOrderIds;
            const allSel = fids.length > 0 && fids.every((id) => next.has(id));
            if (allSel) {
                fids.forEach((id) => next.delete(id));
            } else {
                fids.forEach((id) => next.add(id));
            }
            return next;
        });
    };

    const clearOrderSelection = () => setSelectedOrderIds(new Set());

    const removeOrdersFromState = (ids) => {
        const idSet = new Set(ids);
        setOrders((current) => current.filter((o) => !idSet.has(o.id)));
        setSelectedOrderIds((prev) => {
            const next = new Set(prev);
            ids.forEach((id) => next.delete(id));
            return next;
        });
        if (idSet.has(selectedOrderId)) {
            setSelectedOrderId('');
            setDetailOpen(false);
            setWhatsAppOpen(false);
        }
    };

    const handleBulkDeleteOrders = async () => {
        const ids = Array.from(selectedOrderIds).filter((id) => orders.some((o) => o.id === id));
        if (!ids.length) return;
        const confirmMsg = isAr
            ? `حذف ${ids.length} طلب(ات) نهائياً؟ لا يمكن التراجع. سيتم استرجاع المخزون تلقائياً إن وُجد خصم سابق.`
            : `Permanently delete ${ids.length} order(s)? This cannot be undone. Inventory will be restored automatically for orders that had stock deducted.`;
        if (!window.confirm(confirmMsg)) return;
        setDeletingOrders(true);
        try {
            await deleteOrderDocuments(ids);
            removeOrdersFromState(ids);
        } catch (err) {
            console.error(err);
            alert(isAr ? `فشل الحذف: ${err.message}` : `Delete failed: ${err.message}`);
        } finally {
            setDeletingOrders(false);
        }
    };

    const handleSingleDeleteOrder = async () => {
        if (!selectedOrder || deletingOrders) return;
        const id = selectedOrder.id;
        const confirmMsg = isAr
            ? `حذف الطلب ${getOrderNumberLabel(selectedOrder)} نهائياً؟ سيتم استرجاع المخزون إن وُجد خصم.`
            : `Permanently delete order ${getOrderNumberLabel(selectedOrder)}? Inventory will be restored if stock was deducted.`;
        if (!window.confirm(confirmMsg)) return;
        setDeletingOrders(true);
        try {
            await adminDeleteDoc(`orders/${id}`);
            removeOrdersFromState([id]);
        } catch (err) {
            console.error(err);
            alert(isAr ? `فشل الحذف: ${err.message}` : `Delete failed: ${err.message}`);
        } finally {
            setDeletingOrders(false);
        }
    };

    if (loading) return <LoadingState message={isAr ? "جاري تحميل الطلبات..." : "Loading orders..."} minHeight="32vh" />;

    const handleStatusCardClick = (statusKey) => {
        if (statusKey === 'all') {
            setStatusFilter('all');
            return;
        }
        setStatusFilter((current) => (current === statusKey ? 'all' : statusKey));
    };

    const renderStatCard = (key, label, value, options = {}) => {
        const { subtitle, accent, active, onClick } = options;
        const accentColor = accent || ORDER_STAT_ACCENT[key] || 'var(--admin-text)';
        const isButton = typeof onClick === 'function';

        const cardBody = (
            <>
                <div style={{ fontSize: '0.74rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {label}
                </div>
                <div style={{ fontSize: '1.45rem', fontWeight: 800, color: accentColor, lineHeight: 1.1, marginTop: '0.35rem' }}>
                    {value}
                </div>
                {subtitle ? (
                    <div style={{ fontSize: '0.72rem', color: 'var(--admin-muted-dim)', marginTop: '0.35rem' }}>{subtitle}</div>
                ) : null}
            </>
        );

        const cardStyle = {
            background: active ? 'rgba(88,166,255,0.08)' : 'var(--admin-raised)',
            borderRadius: '10px',
            padding: '0.85rem 1rem',
            border: `1px solid ${active ? accentColor : 'var(--admin-border)'}`,
            textAlign: adminAlign(isAr),
            width: '100%',
            display: 'grid',
            gap: 0
        };

        if (!isButton) {
            return (
                <div key={key} style={cardStyle}>
                    {cardBody}
                </div>
            );
        }

        return (
            <button
                key={key}
                type="button"
                onClick={onClick}
                style={{
                    ...cardStyle,
                    cursor: 'pointer',
                    color: 'inherit',
                    font: 'inherit'
                }}
            >
                {cardBody}
            </button>
        );
    };

    return (
        <div>
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: '0.75rem',
                    marginBottom: '1.25rem'
                }}
            >
                {renderStatCard('all', isAr ? 'إجمالي الطلبات' : 'Total orders', orderStats.total, {
                    accent: ORDER_STAT_ACCENT.all,
                    active: statusFilter === 'all',
                    subtitle: hasActiveFilters
                        ? (isAr
                            ? `${filteredStats.total} مطابق للفلتر · ${orderStats.totalRevenue.toFixed(2)} BHD`
                            : `${filteredStats.total} matching filters · ${orderStats.totalRevenue.toFixed(2)} BHD revenue`)
                        : (isAr
                            ? `${orderStats.totalRevenue.toFixed(2)} BHD إجمالي المبيعات`
                            : `${orderStats.totalRevenue.toFixed(2)} BHD total revenue`),
                    onClick: () => handleStatusCardClick('all')
                })}
                {ORDER_STATUS_OPTIONS.map((status) =>
                    renderStatCard(status, getStatusLabelText(status), orderStats.byStatus[status] || 0, {
                        accent: ORDER_STAT_ACCENT[status],
                        active: statusFilter === status,
                        onClick: () => handleStatusCardClick(status)
                    })
                )}
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(220px, 1.6fr) repeat(3, minmax(160px, 0.8fr)) auto',
                    gap: '0.75rem',
                    alignItems: 'end',
                    marginBottom: '1rem'
                }}
            >
                <div style={{ display: 'grid', gap: '0.35rem', textAlign: adminAlign(isAr) }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        {isAr ? "بحث" : "Search"}
                    </div>
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        placeholder={isAr ? "بحث برقم الطلب، العميل، الهاتف، التتبع..." : "Search by order, customer, phone, tracking, payment ref"}
                        style={{
                            padding: '0.72rem 0.8rem',
                            borderRadius: '8px',
                            border: '1px solid var(--admin-border)',
                            background: 'var(--admin-raised)',
                            color: 'var(--admin-text)'
                        }}
                    />
                </div>

                <div style={{ display: 'grid', gap: '0.35rem', textAlign: adminAlign(isAr) }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        {isAr ? "الحالة" : "Status"}
                    </div>
                    <select
                        value={statusFilter}
                        onChange={(event) => setStatusFilter(event.target.value)}
                        style={{
                            padding: '0.72rem 0.8rem',
                            borderRadius: '8px',
                            border: '1px solid var(--admin-border)',
                            background: 'var(--admin-raised)',
                            color: 'var(--admin-text)'
                        }}
                    >
                        <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
                        {ORDER_STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>{getStatusLabelText(status)}</option>
                        ))}
                    </select>
                </div>

                <div style={{ display: 'grid', gap: '0.35rem', textAlign: adminAlign(isAr) }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        {isAr ? "الدفع" : "Payment"}
                    </div>
                    <select
                        value={paymentFilter}
                        onChange={(event) => setPaymentFilter(event.target.value)}
                        style={{
                            padding: '0.72rem 0.8rem',
                            borderRadius: '8px',
                            border: '1px solid var(--admin-border)',
                            background: 'var(--admin-raised)',
                            color: 'var(--admin-text)'
                        }}
                    >
                        <option value="all">{isAr ? "جميع المدفوعات" : "All Payments"}</option>
                        {paymentStatusOptions.map((status) => (
                            <option key={status} value={status}>{status}</option>
                        ))}
                    </select>
                </div>

                <div style={{ display: 'grid', gap: '0.35rem', textAlign: adminAlign(isAr) }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        {isAr ? "الأهمية" : "Urgency"}
                    </div>
                    <select
                        value={urgencyFilter}
                        onChange={(event) => setUrgencyFilter(event.target.value)}
                        style={{
                            padding: '0.72rem 0.8rem',
                            borderRadius: '8px',
                            border: '1px solid var(--admin-border)',
                            background: 'var(--admin-raised)',
                            color: 'var(--admin-text)'
                        }}
                    >
                        <option value="all">{isAr ? "جميع الأهميات" : "All Urgency"}</option>
                        {ORDER_URGENCY_OPTIONS.map((urgency) => (
                            <option key={urgency} value={urgency}>{getUrgencyLabelText(urgency)}</option>
                        ))}
                    </select>
                </div>

                <button
                    type="button"
                    onClick={handleResetFilters}
                    style={{
                        padding: '0.72rem 0.95rem',
                        borderRadius: '8px',
                        border: '1px solid var(--admin-border-strong)',
                        background: 'var(--admin-hover-alt)',
                        color: 'var(--admin-text)',
                        cursor: 'pointer'
                    }}
                >
                    {isAr ? "إعادة ضبط" : "Reset"}
                </button>
            </div>

            {selectedOrderIds.size > 0 && (
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                        alignItems: 'center',
                        marginBottom: '0.75rem',
                        padding: '0.75rem 1rem',
                        background: 'var(--admin-surface)',
                        border: '1px solid var(--admin-border)',
                        borderRadius: '10px'
                    }}
                >
                    <span style={{ color: 'var(--admin-text)', fontWeight: 600 }}>
                        {isAr ? `${selectedOrderIds.size} طلب محدد` : `${selectedOrderIds.size} order(s) selected`}
                    </span>
                    <button
                        type="button"
                        onClick={handleBulkDeleteOrders}
                        disabled={deletingOrders}
                        style={{
                            padding: '0.55rem 0.95rem',
                            borderRadius: '8px',
                            border: '1px solid rgba(239,68,68,0.45)',
                            background: deletingOrders ? '#1f2937' : 'rgba(127,29,29,0.35)',
                            color: '#fecaca',
                            fontWeight: 700,
                            cursor: deletingOrders ? 'not-allowed' : 'pointer'
                        }}
                    >
                        {deletingOrders
                            ? (isAr ? 'جاري الحذف...' : 'Deleting...')
                            : (isAr ? 'حذف المحدد' : 'Delete selected')}
                    </button>
                    <button
                        type="button"
                        onClick={clearOrderSelection}
                        disabled={deletingOrders}
                        style={{
                            padding: '0.55rem 0.85rem',
                            borderRadius: '8px',
                            border: '1px solid var(--admin-border-strong)',
                            background: 'var(--admin-raised)',
                            color: 'var(--admin-text)',
                            cursor: deletingOrders ? 'not-allowed' : 'pointer'
                        }}
                    >
                        {isAr ? 'إلغاء التحديد' : 'Clear selection'}
                    </button>
                </div>
            )}

            <section className="admin-oracle-list">
                <div className="admin-oracle-list__header-row">
                    <div className="admin-oracle-list__checkbox-col">
                        <input
                            ref={selectAllCheckboxRef}
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={handleSelectAllFilteredChange}
                            disabled={deletingOrders || filteredOrders.length === 0}
                            title={isAr ? 'تحديد الكل في القائمة الحالية' : 'Select all in current list'}
                            aria-label={isAr ? 'تحديد الكل' : 'Select all'}
                        />
                    </div>
                    <div
                        className="admin-oracle-list__header-grid"
                        style={{
                            gridTemplateColumns: LIST_COLUMNS,
                            textAlign: adminAlign(isAr)
                        }}
                    >
                        <div style={listCellStyle}>{isAr ? "الطلب" : "Order"}</div>
                        <div style={listCellStyle}>{isAr ? "العميل" : "Customer"}</div>
                        <div style={listCellStyle}>{isAr ? "الإجمالي" : "Total"}</div>
                        <div style={listCellStyle}>{isAr ? "الدفع" : "Payment"}</div>
                        <div style={listCellStyle}>{isAr ? "الأهمية" : "Urgency"}</div>
                        <div style={listCellStyle}>{isAr ? "الحالة" : "Status"}</div>
                    </div>
                </div>

                <div className="admin-oracle-list__body" style={{ display: 'grid' }}>
                    {filteredOrders.map((order) => {
                        const isSelected = detailOpen && order.id === selectedOrderId;
                        return (
                            <div
                                key={order.id}
                                className={`admin-oracle-list__body-row${isSelected ? ' admin-oracle-list__body-row--selected' : ''}`}
                            >
                                <div
                                    className="admin-oracle-list__checkbox-col"
                                    onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => e.stopPropagation()}
                                >
                                    <input
                                        type="checkbox"
                                        checked={selectedOrderIds.has(order.id)}
                                        onChange={() => toggleOrderSelected(order.id)}
                                        disabled={deletingOrders}
                                        onClick={(e) => e.stopPropagation()}
                                        aria-label={isAr ? 'تحديد الطلب' : 'Select order'}
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => openOrderDetails(order.id)}
                                    disabled={deletingOrders}
                                    className="admin-oracle-list__row-btn"
                                    style={{
                                        flex: 1,
                                        gridTemplateColumns: LIST_COLUMNS,
                                        textAlign: adminAlign(isAr),
                                        borderTop: 'none'
                                    }}
                                >
                                    <div style={listCellStyle}>
                                        <div style={{ fontFamily: 'Consolas, monospace', fontSize: '0.82rem' }}>
                                            {getOrderNumberLabel(order)}
                                        </div>
                                        <div style={{ fontSize: '0.76rem', color: 'var(--admin-muted)', marginTop: '0.2rem' }}>
                                            {formatDate(order.createdAt)}
                                        </div>
                                    </div>

                                    <div style={listCellStyle}>
                                        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {getCustomerName(order)}
                                        </div>
                                        <div style={{ fontSize: '0.76rem', color: 'var(--admin-muted)', marginTop: '0.2rem' }}>
                                            {(order.items || []).length} {isAr ? "عنصر" : "item(s)"}
                                        </div>
                                    </div>

                                    <div style={{ ...listCellStyle, fontWeight: 700 }}>
                                        {Number(order.total || 0).toFixed(2)} {order.currency || 'BHD'}
                                        {orderUsedDiscount(order) ? (
                                            <div style={{ fontSize: '0.72rem', color: '#fbbf24', marginTop: '0.2rem', fontWeight: 700 }}>
                                                {isAr ? 'رمز خصم' : 'Discount'}{getDiscountCode(order) ? `: ${getDiscountCode(order)}` : ''}
                                            </div>
                                        ) : null}
                                    </div>

                                    <div style={listCellStyle}>
                                        <div>{getPaymentMethod(order)}</div>
                                        <div style={{ fontSize: '0.76rem', color: 'var(--admin-muted)', marginTop: '0.2rem' }}>
                                            {getPaymentStatus(order)}
                                            {order.staffName ? ` · ${order.staffName}` : ''}
                                        </div>
                                    </div>

                                    <div style={listCellStyle}>
                                        <span style={getUrgencyBadgeStyle(order.urgency)}>
                                            {getUrgencyLabelText(order.urgency)}
                                        </span>
                                    </div>

                                    <div style={listCellStyle}>
                                        <span style={getStatusBadgeStyle(order.status || 'Paid')}>
                                            {getStatusLabelText(order.status)}
                                        </span>
                                    </div>
                                </button>
                            </div>
                        );
                    })}

                    {filteredOrders.length === 0 && (
                        <div
                            style={{
                                padding: '1.25rem 1rem',
                                color: 'var(--admin-muted)',
                                borderTop: '1px solid rgba(255,255,255,0.05)'
                            }}
                        >
                            {orders.length === 0
                                ? (isAr ? "لم يتم العثور على طلبات في النظام." : "No orders found.")
                                : (isAr ? "لا توجد طلبات تطابق الفلتر الحالي." : "No orders match the current filters.")}
                        </div>
                    )}
                </div>
            </section>

            {detailOpen && selectedOrder && (
                <div
                    onClick={closeOrderDetails}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'var(--admin-overlay-soft)',
                        backdropFilter: 'blur(6px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '2rem',
                        zIndex: 1200
                    }}
                >
                    <div
                        onClick={(event) => event.stopPropagation()}
                        style={{
                            width: 'min(1180px, 100%)',
                            maxHeight: '90vh',
                            overflowY: 'auto',
                            background: 'var(--admin-surface)',
                            border: '1px solid var(--admin-border)',
                            borderRadius: '14px',
                            boxShadow: '0 24px 80px rgba(0,0,0,0.45)'
                        }}
                    >
                        <div
                            style={{
                                position: 'sticky',
                                top: 0,
                                zIndex: 1,
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '1rem',
                                flexWrap: 'wrap',
                                padding: '1.25rem 1.5rem',
                                borderBottom: '1px solid var(--admin-border)',
                                background: 'var(--admin-surface)'
                            }}
                        >
                            <div style={{ textAlign: adminAlign(isAr) }}>
                                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--admin-text)' }}>
                                    {isAr ? "تفاصيل الطلب" : "Order Details"}
                                </div>
                                <div style={{ marginTop: '0.3rem', fontFamily: 'Consolas, monospace', color: 'var(--admin-muted)' }}>
                                    {getOrderNumberLabel(selectedOrder)}
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <span style={getStatusBadgeStyle(selectedOrder.status || 'Paid')}>
                                    {getStatusLabelText(selectedOrder.status)}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setOrderEditMode((current) => !current)}
                                    disabled={deletingOrders}
                                    style={{
                                        padding: '0.55rem 0.8rem',
                                        borderRadius: '6px',
                                        border: '1px solid var(--admin-border-strong)',
                                        background: orderEditMode ? 'rgba(56,189,248,0.15)' : 'var(--admin-raised)',
                                        color: 'var(--admin-text)',
                                        cursor: deletingOrders ? 'not-allowed' : 'pointer',
                                        fontWeight: 700
                                    }}
                                >
                                    {orderEditMode ? (isAr ? 'إلغاء التعديل' : 'Cancel Edit') : (isAr ? 'تعديل الطلب' : 'Edit Order')}
                                </button>
                                <button
                                    type="button"
                                    onClick={fetchOrders}
                                    disabled={deletingOrders}
                                    style={{
                                        padding: '0.55rem 0.8rem',
                                        borderRadius: '6px',
                                        border: '1px solid var(--admin-border-strong)',
                                        background: 'var(--admin-raised)',
                                        color: 'var(--admin-text)',
                                        cursor: deletingOrders ? 'not-allowed' : 'pointer',
                                        opacity: deletingOrders ? 0.6 : 1
                                    }}
                                >
                                    {isAr ? "تحديث" : "Refresh"}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSingleDeleteOrder}
                                    disabled={deletingOrders}
                                    style={{
                                        padding: '0.55rem 0.8rem',
                                        borderRadius: '6px',
                                        border: '1px solid rgba(239,68,68,0.45)',
                                        background: 'rgba(127,29,29,0.25)',
                                        color: '#fecaca',
                                        fontWeight: 700,
                                        cursor: deletingOrders ? 'not-allowed' : 'pointer'
                                    }}
                                >
                                    {deletingOrders ? (isAr ? 'جاري الحذف...' : 'Deleting...') : (isAr ? 'حذف الطلب' : 'Delete order')}
                                </button>
                                <button
                                    type="button"
                                    onClick={closeOrderDetails}
                                    disabled={deletingOrders}
                                    style={{
                                        padding: '0.55rem 0.8rem',
                                        borderRadius: '6px',
                                        border: '1px solid var(--admin-border-strong)',
                                        background: 'var(--admin-raised)',
                                        color: 'var(--admin-text)',
                                        cursor: deletingOrders ? 'not-allowed' : 'pointer',
                                        opacity: deletingOrders ? 0.6 : 1
                                    }}
                                >
                                    {isAr ? "إغلاق" : "Close"}
                                </button>
                            </div>
                        </div>

                        <div style={{ display: 'grid', gap: '1rem', padding: '1.25rem 1.5rem', textAlign: adminAlign(isAr) }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
                                <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '0.9rem', textAlign: adminAlign(isAr) }}>
                                    {orderEditMode ? (
                                        <>
                                            <EditField isAr={isAr} label={isAr ? 'الاسم الأول' : 'First name'} value={editForm.firstName} onChange={(e) => patchEditField('firstName', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'اسم العائلة' : 'Last name'} value={editForm.lastName} onChange={(e) => patchEditField('lastName', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'البريد الإلكتروني' : 'Email'} value={editForm.email} onChange={(e) => patchEditField('email', e.target.value)} type="email" />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'الهاتف' : 'Phone'} value={editForm.phone} onChange={(e) => patchEditField('phone', e.target.value)} />
                                        </>
                                    ) : (
                                        <>
                                            <DetailField isAr={isAr} label={isAr ? "العميل" : "Customer"} value={getCustomerName(selectedOrder)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailField isAr={isAr} label={isAr ? "البريد الإلكتروني" : "Email"} value={selectedOrder.customer?.email} />
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailActionField
                                                label={isAr ? "الهاتف" : "Phone"}
                                                value={selectedOrder.customer?.phone}
                                                helperText={isAr ? "انقر لاختيار قالب واتساب وإرساله." : "Click to choose a WhatsApp template and send it."}
                                                onClick={openWhatsAppModal}
                                                disabled={!customerPhoneDigits}
                                                isAr={isAr}
                                            />
                                        </>
                                    )}
                                </div>

                                <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '0.9rem', textAlign: adminAlign(isAr) }}>
                                    {orderEditMode ? (
                                        <>
                                            <EditField isAr={isAr} label={isAr ? 'طريقة الشحن' : 'Shipping method'} value={editForm.shippingMethod} onChange={(e) => patchEditField('shippingMethod', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'الدولة' : 'Country'} value={editForm.country} onChange={(e) => patchEditField('country', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'المدينة' : 'City'} value={editForm.city} onChange={(e) => patchEditField('city', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'المنطقة' : 'State / Province'} value={editForm.state} onChange={(e) => patchEditField('state', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'العنوان' : 'Address'} value={editForm.addressLine} onChange={(e) => patchEditField('addressLine', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'المجمع' : 'Block'} value={editForm.blockNumber} onChange={(e) => patchEditField('blockNumber', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'الطريق' : 'Road'} value={editForm.roadNumber} onChange={(e) => patchEditField('roadNumber', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'المبنى' : 'House / Building'} value={editForm.houseBuildingNumber} onChange={(e) => patchEditField('houseBuildingNumber', e.target.value)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <EditField isAr={isAr} label={isAr ? 'الشقة' : 'Flat'} value={editForm.flat} onChange={(e) => patchEditField('flat', e.target.value)} />
                                        </>
                                    ) : (
                                        <>
                                            <DetailField isAr={isAr} label={isAr ? "طريقة الشحن" : "Shipping Method"} value={selectedOrder.shipping?.method} />
                                            <div style={{ height: '0.75rem' }} />
                                            <div style={{ fontSize: '0.72rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.35rem', textAlign: adminAlign(isAr) }}>
                                                {isAr ? 'عنوان الشحن' : 'Shipping address'}
                                            </div>
                                            <ShippingAddressDisplay shipping={selectedOrder.shipping} lang={lang} isAr={isAr} />
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailField isAr={isAr} label={isAr ? "رقم الشحنة" : "Shipping Number"} value={getTrackingNumber(selectedOrder)} />
                                        </>
                                    )}
                                </div>

                                <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '0.9rem', textAlign: adminAlign(isAr) }}>
                                    {orderEditMode ? (
                                        <>
                                            <DetailField isAr={isAr} label={isAr ? "طريقة الدفع" : "Payment Method"} value={getPaymentMethod(selectedOrder)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <div style={{ display: 'grid', gap: '0.35rem', textAlign: adminAlign(isAr) }}>
                                                <label style={{ fontSize: '0.72rem', color: 'var(--admin-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                                                    {isAr ? 'حالة الدفع' : 'Payment Status'}
                                                </label>
                                                <select value={editForm.paymentStatus} onChange={(e) => patchEditField('paymentStatus', e.target.value)} style={{ ...editInputStyle, textAlign: adminAlign(isAr) }}>
                                                    {PAYMENT_STATUS_OPTIONS.map((status) => (
                                                        <option key={status} value={status}>{status}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailField isAr={isAr} label={isAr ? "المرجع" : "Reference"} value={getPaymentReference(selectedOrder)} />
                                        </>
                                    ) : (
                                        <>
                                            <DetailField isAr={isAr} label={isAr ? "طريقة الدفع" : "Payment Method"} value={getPaymentMethod(selectedOrder)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailField isAr={isAr} label={isAr ? "حالة الدفع" : "Payment Status"} value={getPaymentStatus(selectedOrder)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailField isAr={isAr} label={isAr ? "المرجع" : "Reference"} value={getPaymentReference(selectedOrder)} />
                                            <div style={{ height: '0.75rem' }} />
                                            <DetailField isAr={isAr} label={isAr ? "الموظف" : "Staff"} value={selectedOrder.staffName || selectedOrder.paymentDetails?.staffName} />
                                        </>
                                    )}
                                </div>

                                <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '0.9rem', textAlign: adminAlign(isAr) }}>
                                    <DetailField isAr={isAr} label={isAr ? "أنشئ في" : "Created"} value={formatDate(selectedOrder.createdAt)} />
                                    <div style={{ height: '0.75rem' }} />
                                    {orderEditMode ? (
                                        <EditField isAr={isAr} label={isAr ? 'الإجمالي' : 'Total'} value={editForm.total} onChange={(e) => patchEditField('total', e.target.value)} type="number" />
                                    ) : (
                                        <DetailField
                                            isAr={isAr}
                                            label={isAr ? "الإجمالي" : "Total"}
                                            value={`${Number(selectedOrder.total || 0).toFixed(2)} ${selectedOrder.currency || 'BHD'}`}
                                        />
                                    )}
                                    {orderUsedDiscount(selectedOrder) ? (
                                        <>
                                            <div style={{ height: '0.75rem' }} />
                                            <div
                                                style={{
                                                    padding: '0.7rem 0.8rem',
                                                    borderRadius: '8px',
                                                    border: '1px solid rgba(251, 191, 36, 0.45)',
                                                    background: 'rgba(251, 191, 36, 0.12)',
                                                    color: '#fde68a'
                                                }}
                                            >
                                                <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.25rem' }}>
                                                    {isAr ? 'ملاحظة: استخدم رمز خصم' : 'Note: Discount code used'}
                                                </div>
                                                <div style={{ fontWeight: 700 }}>
                                                    {getDiscountCode(selectedOrder) || (isAr ? 'رمز خصم' : 'Discount')}
                                                    {getDiscountAmount(selectedOrder) > 0
                                                        ? ` — −${getDiscountAmount(selectedOrder).toFixed(3)} ${selectedOrder.currency || 'BHD'}`
                                                        : ''}
                                                </div>
                                            </div>
                                        </>
                                    ) : null}
                                    <div style={{ height: '0.75rem' }} />
                                    <DetailField
                                        isAr={isAr}
                                        label={isAr ? "العناصر" : "Items"}
                                        value={`${(selectedOrder.items || []).length} ${isAr ? "عنصر" : "item(s)"}`}
                                    />
                                    <div style={{ height: '0.75rem' }} />
                                    {orderEditMode ? (
                                        <EditField isAr={isAr} label={isAr ? 'ملاحظات الإدارة' : 'Admin notes'} value={editForm.adminNotes} onChange={(e) => patchEditField('adminNotes', e.target.value)} as="textarea" rows={3} />
                                    ) : (
                                        <>
                                            <DetailField
                                                isAr={isAr}
                                                label={isAr ? "الأهمية" : "Urgency"}
                                                value={getUrgencyLabelText(selectedOrder.urgency)}
                                            />
                                            {selectedOrder.adminNotes ? (
                                                <>
                                                    <div style={{ height: '0.75rem' }} />
                                                    <DetailField isAr={isAr} label={isAr ? 'ملاحظات الإدارة' : 'Admin notes'} value={selectedOrder.adminNotes} />
                                                </>
                                            ) : null}
                                        </>
                                    )}
                                </div>
                            </div>

                            <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '1rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                    <div style={{ fontWeight: 800, color: 'var(--admin-text)' }}>
                                        {isAr ? 'المخزون (خصم العناصر)' : 'Inventory (Stock Deduction)'}
                                    </div>
                                    <span style={getInventorySyncBadgeStyle(getInventorySyncStatus(selectedOrder))}>
                                        {getInventorySyncLabel(getInventorySyncStatus(selectedOrder), isAr)}
                                    </span>
                                </div>

                                <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
                                        <div style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '0.9rem' }}>
                                            <DetailField
                                                isAr={isAr}
                                                label={isAr ? 'حالة المزامنة' : 'Sync Status'}
                                                value={getInventorySyncStatus(selectedOrder) || (isAr ? 'غير متوفر' : 'N/A')}
                                            />
                                            <div style={{ height: '0.6rem' }} />
                                            <DetailField
                                                isAr={isAr}
                                                label={isAr ? 'عدد الحركات' : 'Adjustments'}
                                                value={String(getInventoryAdjustments(selectedOrder).length)}
                                            />
                                        </div>
                                        <div style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '0.9rem' }}>
                                            <DetailField
                                                isAr={isAr}
                                                label={isAr ? 'ملاحظة / خطأ' : 'Note / Error'}
                                                value={getInventorySyncError(selectedOrder) || (isAr ? 'لا يوجد' : 'None')}
                                            />
                                        </div>
                                    </div>

                                    {getInventoryAdjustments(selectedOrder).length > 0 && (
                                        <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', overflow: 'hidden' }}>
                                            <div
                                                style={{
                                                    display: 'grid',
                                                    gridTemplateColumns: 'minmax(220px, 2.2fr) 0.7fr 0.7fr 0.9fr',
                                                    gap: '0.75rem',
                                                    padding: '0.75rem 0.9rem',
                                                    background: '#0b1220',
                                                    color: 'var(--admin-muted)',
                                                    fontSize: '0.72rem',
                                                    textTransform: 'uppercase',
                                                    letterSpacing: '0.08em',
                                                    textAlign: adminAlign(isAr)
                                                }}
                                            >
                                                <div>{isAr ? 'المسار / الصنف' : 'Path / Item'}</div>
                                                <div>{isAr ? 'الطلب' : 'Requested'}</div>
                                                <div>{isAr ? 'الخصم' : 'Deducted'}</div>
                                                <div>{isAr ? 'المتبقي' : 'Remaining'}</div>
                                            </div>
                                            <div style={{ display: 'grid' }}>
                                                {getInventoryAdjustments(selectedOrder).map((row, idx) => (
                                                    <div
                                                        key={`${row?.path || 'inv'}-${idx}`}
                                                        style={{
                                                            display: 'grid',
                                                            gridTemplateColumns: 'minmax(220px, 2.2fr) 0.7fr 0.7fr 0.9fr',
                                                            gap: '0.75rem',
                                                            padding: '0.8rem 0.9rem',
                                                            borderTop: '1px solid rgba(255,255,255,0.06)',
                                                            background: 'transparent',
                                                            color: 'var(--admin-text)',
                                                            fontFamily: 'inherit',
                                                            textAlign: adminAlign(isAr)
                                                        }}
                                                    >
                                                        <div style={{ minWidth: 0 }}>
                                                            <div style={{ fontFamily: 'Consolas, monospace', fontSize: '0.82rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                                {row?.path || 'N/A'}
                                                            </div>
                                                            <div style={{ fontSize: '0.76rem', color: 'var(--admin-muted)', marginTop: '0.2rem' }}>
                                                                {row?.sourceType || ''}
                                                            </div>
                                                        </div>
                                                        <div style={{ fontFamily: 'Consolas, monospace' }}>{String(row?.quantity ?? '')}</div>
                                                        <div style={{ fontFamily: 'Consolas, monospace', color: Number(row?.deducted || 0) > 0 ? '#86efac' : '#cbd5e1' }}>
                                                            {String(row?.deducted ?? '')}
                                                        </div>
                                                        <div style={{ fontFamily: 'Consolas, monospace' }}>{String(row?.remaining ?? '')}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {getInventoryAdjustments(selectedOrder).length === 0 && (
                                        <div style={{ color: 'var(--admin-muted)' }}>
                                            {isAr
                                                ? 'لا توجد حركات مخزون مسجلة لهذا الطلب.'
                                                : 'No inventory movements recorded for this order.'}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '1rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                    <div>
                                        <div style={{ fontWeight: 700, color: 'var(--admin-text)' }}>{orderEditMode ? (isAr ? 'حفظ التعديلات' : 'Save Order Changes') : (isAr ? "تحديث الحالة" : "Update Status")}</div>
                                    </div>

                                    <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                        <select
                                            value={detailStatus}
                                            onChange={(event) => setDetailStatus(event.target.value)}
                                            style={{
                                                minWidth: '180px',
                                                padding: '0.6rem 0.7rem',
                                                borderRadius: '6px',
                                                border: '1px solid var(--admin-border-strong)',
                                                background: 'var(--admin-hover-alt)',
                                                color: 'var(--admin-text)'
                                            }}
                                        >
                                            {ORDER_STATUS_OPTIONS.map((status) => (
                                                <option key={status} value={status}>{getStatusLabelText(status)}</option>
                                            ))}
                                        </select>

                                        <select
                                            value={detailUrgency}
                                            onChange={(event) => setDetailUrgency(event.target.value)}
                                            style={{
                                                minWidth: '170px',
                                                padding: '0.6rem 0.7rem',
                                                borderRadius: '6px',
                                                border: '1px solid var(--admin-border-strong)',
                                                background: 'var(--admin-hover-alt)',
                                                color: 'var(--admin-text)'
                                            }}
                                        >
                                            {ORDER_URGENCY_OPTIONS.map((urgency) => (
                                                <option key={urgency} value={urgency}>{getUrgencyLabelText(urgency)}</option>
                                            ))}
                                        </select>

                                        <input
                                            type="text"
                                            value={detailTrackingNumber}
                                            onChange={(event) => setDetailTrackingNumber(event.target.value)}
                                            placeholder={t('admin.orders.tracking')}
                                            style={{
                                                minWidth: '220px',
                                                padding: '0.6rem 0.7rem',
                                                borderRadius: '6px',
                                                border: '1px solid var(--admin-border-strong)',
                                                background: 'var(--admin-hover-alt)',
                                                color: 'var(--admin-text)'
                                            }}
                                        />

                                        <button
                                            type="button"
                                            onClick={handleStatusSave}
                                            disabled={saving || !hasOrderChanges}
                                            style={{
                                                padding: '0.62rem 1rem',
                                                borderRadius: '6px',
                                                border: 'none',
                                                background: '#238636',
                                                color: 'var(--admin-on-primary)',
                                                fontWeight: 700,
                                                cursor: saving ? 'not-allowed' : 'pointer',
                                                opacity: saving || !hasOrderChanges ? 0.6 : 1
                                            }}
                                        >
                                            {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ التغييرات' : 'Save Changes')}
                                        </button>
                                    </div>
                                </div>
                                <div style={{ marginTop: '0.85rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.88rem', color: 'var(--admin-muted)' }}>
                                    <div>
                                        {selectedOrder.trackingEmail?.status === 'sent'
                                            ? (isAr
                                                ? `بريد التتبع أُرسل (${selectedOrder.trackingEmail.trackingNumber}) إلى ${selectedOrder.trackingEmail.to}${selectedOrder.trackingEmail.sentAt ? ` · ${new Date(selectedOrder.trackingEmail.sentAt).toLocaleString()}` : ''}`
                                                : `Tracking email sent (${selectedOrder.trackingEmail.trackingNumber}) to ${selectedOrder.trackingEmail.to}${selectedOrder.trackingEmail.sentAt ? ` · ${new Date(selectedOrder.trackingEmail.sentAt).toLocaleString()}` : ''}`)
                                            : selectedOrder.trackingEmail?.status
                                                ? <span style={{ color: '#f0883e' }}>{isAr ? 'بريد التتبع: ' : 'Tracking email: '}{selectedOrder.trackingEmail.status}{selectedOrder.trackingEmail.error ? ` (${selectedOrder.trackingEmail.error})` : ''}</span>
                                                : (isAr ? 'لم يُرسل بريد تتبع بعد.' : 'No tracking email sent yet.')}
                                        {trackingEmailNote ? <div style={{ marginTop: '0.3rem', color: 'var(--admin-text)' }}>{trackingEmailNote}</div> : null}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleSendTrackingEmail}
                                        disabled={trackingEmailBusy || !getTrackingNumber(selectedOrder)}
                                        style={{
                                            padding: '0.5rem 0.9rem',
                                            borderRadius: '6px',
                                            border: '1px solid var(--admin-border-strong)',
                                            background: 'transparent',
                                            color: 'var(--admin-text)',
                                            fontWeight: 600,
                                            cursor: trackingEmailBusy ? 'wait' : 'pointer',
                                            opacity: trackingEmailBusy || !getTrackingNumber(selectedOrder) ? 0.55 : 1
                                        }}
                                    >
                                        {trackingEmailBusy
                                            ? (isAr ? 'جاري الإرسال...' : 'Sending...')
                                            : (selectedOrder.trackingEmail?.status === 'sent'
                                                ? (isAr ? 'إعادة إرسال بريد التتبع' : 'Resend tracking email')
                                                : (isAr ? 'إرسال بريد التتبع' : 'Send tracking email'))}
                                    </button>
                                </div>
                                {(selectedOrder.priceReviewRequired || selectedOrder.amountCheck || selectedOrder.pricingCheck?.status === 'mismatch') ? (
                                    <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid rgba(248,81,73,0.4)', background: 'rgba(248,81,73,0.08)', color: '#f85149', fontSize: '0.85rem' }}>
                                        {isAr ? 'تنبيه أسعار: ' : 'Price check: '}
                                        {selectedOrder.amountCheck
                                            ? (isAr
                                                ? `العميل دفع ${selectedOrder.amountCheck.clientTotal} والشحن كان مجانياً (الفرق ${selectedOrder.amountCheck.difference}).`
                                                : `Customer paid ${selectedOrder.amountCheck.clientTotal} although shipping was free (difference ${selectedOrder.amountCheck.difference}).`)
                                            : (isAr
                                                ? `السعر المحسوب في الخادم ${selectedOrder.pricingCheck?.serverTotal} والمرسل من المتصفح ${selectedOrder.pricingCheck?.clientTotal}.`
                                                : `Server price ${selectedOrder.pricingCheck?.serverTotal}, browser sent ${selectedOrder.pricingCheck?.clientTotal}.`)}
                                    </div>
                                ) : null}
                            </div>

                            <div style={{ display: 'grid', gap: '0.9rem' }}>
                                <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--admin-text)' }}>{isAr ? "عناصر الطلب" : "Order Items"}</div>

                                {(selectedOrder.items || []).map((item, idx) => (
                                    <div
                                        key={`${selectedOrder.id}-${idx}`}
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: 'minmax(240px, 280px) minmax(0, 1fr)',
                                            gap: '1rem',
                                            background: 'var(--admin-raised)',
                                            border: '1px solid var(--admin-border)',
                                            borderRadius: '10px',
                                            padding: '1rem'
                                        }}
                                    >
                                        <ItemPreview item={item} />

                                        <div style={{ display: 'grid', gap: '0.55rem', color: '#d6d9e0' }}>
                                            <div style={{ fontSize: '1rem', fontWeight: 700 }}>
                                                {item.name || 'Controller'}
                                            </div>
                                            <DetailField isAr={isAr} label={isAr ? "الكمية" : "Quantity"} value={String(item.quantity || 1)} />
                                            <DetailField isAr={isAr} label={isAr ? "مجموع السطر" : "Line Total"} value={`${getItemLineTotal(item).toFixed(2)} BHD`} />
                                            <ItemCustomizationSummary item={item} lang={lang} compact />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {detailOpen && selectedOrder && whatsAppOpen && (
                <div
                    onClick={closeWhatsAppModal}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'var(--admin-overlay-soft)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 'clamp(1rem, 4vw, 2rem)',
                        zIndex: 1250
                    }}
                >
                    <div
                        onClick={(event) => event.stopPropagation()}
                        role="dialog"
                        aria-modal="true"
                        aria-label={isAr ? 'رسالة واتساب' : 'WhatsApp message'}
                        style={{
                            width: 'min(640px, 100%)',
                            maxHeight: 'min(90vh, 820px)',
                            overflowY: 'auto',
                            background: 'var(--admin-surface)',
                            border: '1px solid var(--admin-border)',
                            borderRadius: '16px',
                            boxShadow: '0 24px 80px rgba(0,0,0,0.5)',
                            padding: 'clamp(1.25rem, 3vw, 2rem)'
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: '1.25rem',
                                alignItems: 'flex-start',
                                flexWrap: 'wrap',
                                marginBottom: '1.5rem'
                            }}
                        >
                            <div style={{ flex: '1 1 200px' }}>
                                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--admin-text)', lineHeight: 1.3 }}>
                                    {isAr ? 'رسالة واتساب' : 'WhatsApp message'}
                                </div>
                                <div style={{ fontSize: '0.95rem', color: 'var(--admin-muted)', marginTop: '0.5rem', lineHeight: 1.45 }}>
                                    {selectedOrder.customer?.phone || 'N/A'}
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={closeWhatsAppModal}
                                style={{
                                    padding: '0.6rem 1rem',
                                    borderRadius: '8px',
                                    border: '1px solid var(--admin-border-strong)',
                                    background: 'var(--admin-raised)',
                                    color: 'var(--admin-text)',
                                    cursor: 'pointer',
                                    fontWeight: 600
                                }}
                            >
                                {isAr ? 'إغلاق' : 'Close'}
                            </button>
                        </div>

                        <div style={{ display: 'grid', gap: '1.5rem' }}>
                            {waTemplatesLoading && (
                                <div style={{ color: 'var(--admin-muted)', fontSize: '1rem', padding: '0.5rem 0' }}>
                                    {isAr ? 'جاري تحميل القوالب…' : 'Loading templates…'}
                                </div>
                            )}

                            {!waTemplatesLoading && whatsAppTemplates.length === 0 && (
                                <div style={{ color: '#f85149', fontSize: '0.95rem', lineHeight: 1.5 }}>
                                    {isAr
                                        ? 'لا توجد قوالب. أضفها من الإعدادات ← قسم قوالب واتساب.'
                                        : 'No templates yet. Add them under Settings → WhatsApp templates.'}
                                </div>
                            )}

                            {!waTemplatesLoading && whatsAppTemplates.length > 0 && (
                                <label style={{ display: 'grid', gap: '0.5rem' }}>
                                    <span
                                        style={{
                                            fontSize: '0.8rem',
                                            color: 'var(--admin-muted)',
                                            fontWeight: 600,
                                            textAlign: adminAlign(isAr)
                                        }}
                                    >
                                        {isAr ? 'اختر القالب' : 'Choose template'}
                                    </span>
                                    <select
                                        value={selectedWhatsAppTemplate?.key || ''}
                                        onChange={(e) => {
                                            setSelectedTemplateKey(e.target.value);
                                            setWhatsAppSendHint(null);
                                        }}
                                        style={{
                                            padding: '0.85rem 1rem',
                                            borderRadius: '10px',
                                            border: '1px solid var(--admin-border)',
                                            background: 'var(--admin-raised)',
                                            color: 'var(--admin-text)',
                                            fontSize: '1rem',
                                            textAlign: adminAlign(isAr)
                                        }}
                                    >
                                        {whatsAppTemplates.map((template) => (
                                            <option key={template.key} value={template.key}>
                                                {template.label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}

                            <p
                                style={{
                                    margin: 0,
                                    fontSize: '0.88rem',
                                    color: 'var(--admin-muted)',
                                    lineHeight: 1.55,
                                    textAlign: adminAlign(isAr)
                                }}
                            >
                                {isAr
                                    ? 'لتعديل القوالب أو الوسوم، افتح تبويب الإعدادات وانتقل إلى قسم «قوالب رسائل واتساب».'
                                    : 'To edit templates or placeholders, open the Settings tab and use the “WhatsApp message templates” section.'}
                            </p>

                            <details
                                style={{
                                    background: 'var(--admin-raised)',
                                    border: '1px solid var(--admin-border)',
                                    borderRadius: '10px',
                                    padding: '0.9rem 1.1rem',
                                    textAlign: adminAlign(isAr)
                                }}
                            >
                                <summary
                                    style={{
                                        cursor: 'pointer',
                                        fontWeight: 600,
                                        color: 'var(--admin-text-secondary)',
                                        fontSize: '0.92rem'
                                    }}
                                >
                                    {isAr ? 'مرجع سريع للوسوم' : 'Quick placeholder reference'}
                                </summary>
                                <div style={{ marginTop: '0.85rem', display: 'grid', gap: '0.45rem' }}>
                                    {WHATSAPP_TEMPLATE_TAGS.map((row) => (
                                        <div key={row.tag} style={{ color: 'var(--admin-text-secondary)', fontSize: '0.84rem', lineHeight: 1.5 }}>
                                            <code style={{ color: '#79c0ff' }}>{row.tag}</code>
                                            <span style={{ color: 'var(--admin-muted)', marginInlineStart: '0.4rem' }}>
                                                {isAr ? row.ar : row.en}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </details>

                            <div style={{ display: 'grid', gap: '0.5rem' }}>
                                <div
                                    style={{
                                        fontSize: '0.8rem',
                                        color: 'var(--admin-muted)',
                                        fontWeight: 600,
                                        textAlign: adminAlign(isAr)
                                    }}
                                >
                                    {isAr ? 'معاينة الرسالة' : 'Message preview'}
                                </div>
                                <textarea
                                    readOnly
                                    value={selectedWhatsAppTemplate?.message || ''}
                                    style={{
                                        minHeight: '200px',
                                        resize: 'vertical',
                                        padding: '1.1rem 1.15rem',
                                        borderRadius: '12px',
                                        border: '1px solid var(--admin-border)',
                                        background: 'var(--admin-raised)',
                                        color: 'var(--admin-text)',
                                        lineHeight: 1.65,
                                        fontSize: '1.02rem',
                                        fontFamily: WHATSAPP_BODY_FONT_STACK
                                    }}
                                />
                            </div>

                            {(previewLinks?.front || previewLinks?.back) && (
                                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                                    {previewLinks.front && (
                                        <a
                                            href={previewLinks.front}
                                            target="_blank"
                                            rel="noreferrer"
                                            style={{
                                                padding: '0.65rem 1rem',
                                                borderRadius: '8px',
                                                border: '1px solid var(--admin-border-strong)',
                                                background: 'var(--admin-raised)',
                                                color: '#58a6ff',
                                                textDecoration: 'none',
                                                fontWeight: 600
                                            }}
                                        >
                                            {isAr ? 'فتح صورة الأمام' : 'Open front image'}
                                        </a>
                                    )}
                                    {previewLinks.back && (
                                        <a
                                            href={previewLinks.back}
                                            target="_blank"
                                            rel="noreferrer"
                                            style={{
                                                padding: '0.65rem 1rem',
                                                borderRadius: '8px',
                                                border: '1px solid var(--admin-border-strong)',
                                                background: 'var(--admin-raised)',
                                                color: '#58a6ff',
                                                textDecoration: 'none',
                                                fontWeight: 600
                                            }}
                                        >
                                            {isAr ? 'فتح صورة الخلف' : 'Open back image'}
                                        </a>
                                    )}
                                </div>
                            )}

                            <p
                                style={{
                                    margin: 0,
                                    fontSize: '0.86rem',
                                    color: 'var(--admin-muted)',
                                    lineHeight: 1.55,
                                    textAlign: adminAlign(isAr)
                                }}
                            >
                                {isAr
                                    ? 'لتفادي ظهور الرموز التعبيرية كعلامات استفهام، تُنسخ الرسالة كاملةً ثم يُفتح واتساب؛ الصق الرسالة في الحقل (Ctrl+V أو لصق من شريط الهاتف).'
                                    : 'Emoji and Arabic stay correct when the message is copied to your clipboard and you paste it into WhatsApp. The link no longer puts the text in the URL (that often breaks emoji).'}
                            </p>

                            {whatsAppSendHint === 'paste' && (
                                <div
                                    role="status"
                                    style={{
                                        padding: '0.85rem 1rem',
                                        borderRadius: '10px',
                                        background: 'rgba(35, 134, 54, 0.18)',
                                        border: '1px solid rgba(35, 134, 54, 0.45)',
                                        color: '#3fb950',
                                        fontSize: '0.95rem',
                                        lineHeight: 1.5,
                                        textAlign: adminAlign(isAr)
                                    }}
                                >
                                    {isAr
                                        ? 'تم نسخ الرسالة. بعد فتح واتساب، الصقها في مربع الكتابة (Ctrl+V أو ⌘V).'
                                        : 'Message copied. After WhatsApp opens, paste into the message field (Ctrl+V or ⌘V).'}
                                </div>
                            )}

                            {whatsAppSendHint === 'url_fallback' && (
                                <div
                                    role="status"
                                    style={{
                                        padding: '0.85rem 1rem',
                                        borderRadius: '10px',
                                        background: 'rgba(210, 153, 34, 0.15)',
                                        border: '1px solid rgba(210, 153, 34, 0.4)',
                                        color: '#d29922',
                                        fontSize: '0.95rem',
                                        lineHeight: 1.5,
                                        textAlign: adminAlign(isAr)
                                    }}
                                >
                                    {isAr
                                        ? 'تعذّر النسخ تلقائياً. فُتح واتساب بنص في الرابط قد لا تظهر فيه الرموز بشكل صحيح — انسخ الرسالة يدوياً من المعاينة أعلاه ثم الصقها في واتساب.'
                                        : 'Could not copy automatically. WhatsApp opened with text in the URL (emoji may break). Copy the message from the preview above and paste it into WhatsApp.'}
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={handleSendWhatsApp}
                                disabled={
                                    waTemplatesLoading ||
                                    !customerPhoneDigits ||
                                    !selectedWhatsAppTemplate?.message
                                }
                                style={{
                                    width: '100%',
                                    padding: '0.95rem 1.25rem',
                                    borderRadius: '10px',
                                    border: 'none',
                                    background: 'linear-gradient(135deg, #f6d365 0%, #f5b942 100%)',
                                    color: 'var(--admin-raised)',
                                    fontWeight: 800,
                                    fontSize: '1.02rem',
                                    cursor:
                                        waTemplatesLoading ||
                                        !customerPhoneDigits ||
                                        !selectedWhatsAppTemplate?.message
                                            ? 'not-allowed'
                                            : 'pointer',
                                    opacity:
                                        waTemplatesLoading ||
                                        !customerPhoneDigits ||
                                        !selectedWhatsAppTemplate?.message
                                            ? 0.55
                                            : 1
                                }}
                            >
                                {isAr ? 'نسخ الرسالة وفتح واتساب' : 'Copy message & open WhatsApp'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminOrders;
