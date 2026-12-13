import React, { useState, useEffect, useMemo } from 'react';
import {
    adminCreateDoc,
    adminDeleteDoc,
    adminGetDoc,
    adminListDocs,
    adminPatchDoc,
    adminUploadFile
} from '../../services/backendApi.js';
import InventoryPricingEditor from './InventoryPricingEditor';
import PartOptionsStockManager from './PartOptionsStockManager';
import DiscountFieldsEditor, {
    discountFormFromRecord,
    discountPayloadFromForm,
    emptyDiscountForm
} from './DiscountFieldsEditor';
import LoadingState from '../../components/LoadingState.jsx';
import { i18n } from '../../i18n';
import { adminAlign } from './adminUi.js';
import {
    buildInventoryPayload,
    formatInventoryMoney,
    hydrateInventoryFormEntries
} from './inventoryPricing';
import {
    allocateSequentialNumber,
    getBarcodeValue,
    getInventoryItemNumber,
    getStableNumericFallback,
    normalizeNumericString,
    padNumericString
} from './recordNumbers';

/** Firestore rejects `undefined` in document payloads. */
function omitUndefinedDeep(value) {
    if (value === undefined) return undefined;
    if (value === null || typeof value !== 'object') return value;
    if (value instanceof Date) return value;
    if (Array.isArray(value)) {
        return value.map((v) => omitUndefinedDeep(v)).filter((v) => v !== undefined);
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
        if (v === undefined) continue;
        const next = omitUndefinedDeep(v);
        if (next !== undefined) out[k] = next;
    }
    return out;
}

function safeFiniteInt(n, fallback = 1) {
    const x = Number(n);
    return Number.isFinite(x) ? Math.trunc(x) : fallback;
}

const emptyStockSummary = () => ({
    optionCount: 0,
    inStock: 0,
    outOfStock: 0,
    totalQty: 0
});

function summarizeOptionsStock(options = []) {
    const summary = emptyStockSummary();
    options.forEach((opt) => {
        summary.optionCount += 1;
        const qty = Number(opt.quantity) || 0;
        summary.totalQty += qty;
        if (qty > 0) summary.inStock += 1;
        else summary.outOfStock += 1;
    });
    return summary;
}

function formatStockSummaryLabel(summary, isAr) {
    const s = summary || emptyStockSummary();
    if (!s.optionCount) {
        return isAr ? 'لا خيارات' : 'No options';
    }
    return isAr
        ? `${s.optionCount} خيار · ${s.inStock} متوفر · ${s.outOfStock} نفد`
        : `${s.optionCount} options · ${s.inStock} in stock · ${s.outOfStock} out`;
}

const normalizeOptionRecord = (id, raw = {}) => ({
    id,
    ...raw,
    itemNumber: getInventoryItemNumber({ id, ...raw }),
    barcode: getBarcodeValue({ id, ...raw }),
    ...buildInventoryPayload(raw.inventoryDetails, {
        purchasePrice: raw.purchasePrice ?? 0,
        sellPrice: raw.sellPrice ?? raw.price ?? 0
    }, {
        quantity: raw.quantity ?? 0
    })
});

function isColorLikeOptionType(type) {
    return type === 'color' || type === 'custom';
}

function patternCircleStyle(imageUrl, size) {
    return {
        width: size,
        height: size,
        borderRadius: '50%',
        backgroundImage: imageUrl ? `url(${JSON.stringify(imageUrl)})` : 'none',
        backgroundRepeat: 'round',
        backgroundPosition: '0 0',
        backgroundSize: 'auto',
        border: '2px solid rgba(255,255,255,0.2)',
        flexShrink: 0,
        overflow: 'hidden'
    };
}

const fieldStyle = {
    width: '100%',
    padding: '0.7rem 0.8rem',
    borderRadius: '8px',
    border: '1px solid var(--admin-border)',
    background: 'var(--admin-raised)',
    color: 'var(--admin-text)'
};

const AdminParts = ({ lang = 'ar' }) => {
    const isAr = lang === 'ar';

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

    const [parts, setParts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedPart, setSelectedPart] = useState(null);
    const [subitems, setSubitems] = useState([]);
    const [viewMode, setViewMode] = useState('grid');
    const [basePrice, setBasePrice] = useState('0');
    const [basePurchasePrice, setBasePurchasePrice] = useState('0');
    const [baseInventoryDetails, setBaseInventoryDetails] = useState([]);
    const [baseQuantity, setBaseQuantity] = useState(0);
    const [isSavingBasePrice, setIsSavingBasePrice] = useState(false);
    const [baseDiscount, setBaseDiscount] = useState(emptyDiscountForm);
    const [partDiscount, setPartDiscount] = useState(emptyDiscountForm);
    const [subDiscount, setSubDiscount] = useState(emptyDiscountForm);

    // Modal States
    const [showPartFormModal, setShowPartFormModal] = useState(false);
    const [showDetailsModal, setShowDetailsModal] = useState(false);
    const [showOptionFormModal, setShowOptionFormModal] = useState(false);
    const [detailsView, setDetailsView] = useState('stock');
    const [subStockFilter, setSubStockFilter] = useState('all');
    const [stockFocusOptionId, setStockFocusOptionId] = useState('');

    // Part Form State
    const [partId, setPartId] = useState('');
    const [partTitle, setPartTitle] = useState('');
    const [partPriority, setPartPriority] = useState(1);
    const [partSide, setPartSide] = useState('front');
    const [partIconFile, setPartIconFile] = useState(null);
    const [partIconPreview, setPartIconPreview] = useState('');
    const [partComponentType, setPartComponentType] = useState('regular');
    const [showPartTypePickerModal, setShowPartTypePickerModal] = useState(false);

    const isPremadeComponent = (part) => String(part?.componentType || '').trim() === 'premade';
    const [editSubId, setEditSubId] = useState(null);
    const [subName, setSubName] = useState('');
    const [subItemNumber, setSubItemNumber] = useState('');
    const [subBarcode, setSubBarcode] = useState('');
    const [subPurchasePrice, setSubPurchasePrice] = useState('0');
    const [subSellPrice, setSubSellPrice] = useState('0');
    const [subInventoryDetails, setSubInventoryDetails] = useState([]);
    const [subType, setSubType] = useState('color');
    const [subAffectedParts, setSubAffectedParts] = useState([]);
    const [subColorHex, setSubColorHex] = useState('#ffffff');
    const [subDisablesColors, setSubDisablesColors] = useState(false);
    const [subIncompatibleWith, setSubIncompatibleWith] = useState([]); // Array of IDs
    const [subPriority, setSubPriority] = useState(1);
    const [subImageFile, setSubImageFile] = useState(null);
    const [subImagePreview, setSubImagePreview] = useState('');
    const [subSecondImageFile, setSubSecondImageFile] = useState(null);
    const [subSecondImagePreview, setSubSecondImagePreview] = useState('');
    const [subIconFile, setSubIconFile] = useState(null);
    const [subIconPreview, setSubIconPreview] = useState('');
    const [subActive, setSubActive] = useState(true);
    const [subAllowsMultiple, setSubAllowsMultiple] = useState(false);
    const [subExclusiveGroup, setSubExclusiveGroup] = useState('');
    const [subFilterQuery, setSubFilterQuery] = useState('');
    const [subFilterType, setSubFilterType] = useState('all');
    const [subFilterActive, setSubFilterActive] = useState('all');

    const fetchParts = async () => {
        setLoading(true);
        try {
            const querySnapshot = await adminListDocs('configurator_parts/');
            const allDocs = querySnapshot.docs || [];
            const stockByPartId = new Map();

            allDocs.forEach((docSnap) => {
                const match = String(docSnap.path || '').match(/^configurator_parts\/([^/]+)\/options\/([^/]+)$/u);
                if (!match) return;
                const partId = match[1];
                const { path, id, ...data } = docSnap;
                void path;
                void id;
                const opt = normalizeOptionRecord(docSnap.id, data);
                const list = stockByPartId.get(partId) || [];
                list.push(opt);
                stockByPartId.set(partId, list);
            });

            const partsList = allDocs
                .filter((d) => /^configurator_parts\/[^/]+$/u.test(d.path))
                .map((docSnap) => {
                    const { path, ...rest } = docSnap;
                    void path;
                    const options = stockByPartId.get(docSnap.id) || [];
                    return {
                        id: docSnap.id,
                        ...rest,
                        stockSummary: summarizeOptionsStock(options)
                    };
                });
            partsList.sort((a, b) => (a.priority || 0) - (b.priority || 0));
            setParts(partsList);

            let baseSnap = null;
            try {
                baseSnap = await adminGetDoc('configurator_settings/general');
            } catch {
                baseSnap = null;
            }
            const { path: gp, id: gid, ...gdata } = baseSnap && typeof baseSnap === 'object' ? baseSnap : {};
            void gp;
            void gid;
            if (baseSnap && Object.keys(gdata).length) {
                setBasePrice(String(gdata.basePrice ?? gdata.sellPrice ?? 0));
                setBasePurchasePrice(String(gdata.purchasePrice ?? 0));
                const hydrated = hydrateInventoryFormEntries({
                    inventoryDetails: gdata.inventoryDetails,
                    quantity: gdata.quantity ?? 0
                });
                setBaseInventoryDetails(hydrated);
                setBaseQuantity(Number(gdata.quantity) || 0);
                setBaseDiscount(discountFormFromRecord(gdata));
            }
        } catch (e) {
            console.error("Error fetching parts: ", e);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchParts();
    }, []);

    const handleSaveBasePrice = async () => {
        setIsSavingBasePrice(true);
        try {
            const inventoryPayload = buildInventoryPayload(
                baseInventoryDetails,
                {
                    purchasePrice: basePurchasePrice,
                    sellPrice: basePrice
                },
                { quantity: baseQuantity ?? 0 }
            );
            await adminPatchDoc('configurator_settings/general', {
                basePrice: Number(basePrice),
                purchasePrice: inventoryPayload.purchasePrice,
                sellPrice: inventoryPayload.sellPrice,
                price: inventoryPayload.price,
                inventoryDetails: inventoryPayload.inventoryDetails,
                quantity: inventoryPayload.quantity,
                ...discountPayloadFromForm(baseDiscount),
                updatedAt: new Date().toISOString()
            });
            setBaseQuantity(inventoryPayload.quantity);
            setBaseInventoryDetails(hydrateInventoryFormEntries({
                inventoryDetails: inventoryPayload.inventoryDetails,
                quantity: inventoryPayload.quantity
            }));
            alert(isAr ? 'تم حفظ وحدة التحكم الأساسي.' : 'Base controller saved successfully!');
        } catch (error) {
            console.error("Error saving base controller:", error);
            alert(isAr ? 'فشل حفظ وحدة التحكم الأساسي.' : 'Failed to save base controller.');
        }
        setIsSavingBasePrice(false);
    };

    // --- PART LOGIC ---

    const handleOpenAddPart = () => {
        setPartId('');
        setPartTitle('');
        setPartPriority(1);
        setPartSide('front');
        setPartIconPreview('');
        setPartIconFile(null);
        setPartComponentType('regular');
        setPartDiscount(emptyDiscountForm());
        setSelectedPart(null);
        setShowPartTypePickerModal(true);
    };

    const beginAddPartWithType = (componentType) => {
        setPartComponentType(componentType === 'premade' ? 'premade' : 'regular');
        setShowPartTypePickerModal(false);
        setShowPartFormModal(true);
    };

    const handleEditPart = (p, e) => {
        e.stopPropagation();
        setSelectedPart(p); // Set selected part to know we are editing
        setPartId(p.id);
        setPartTitle(p.title || '');
        setPartPriority(p.priority || 1);
        setPartSide(p.side || 'front');
        setPartComponentType(p.componentType || 'regular');
        setPartIconPreview(p.icon || '');
        setPartIconFile(null);
        setPartDiscount(discountFormFromRecord(p));
        setShowPartFormModal(true);
    };

    const handlePartSubmit = async (e) => {
        e.preventDefault();
        try {
            if (!partId || !partTitle) return alert("Missing ID or Title");

            let iconUrl = partIconPreview;
            if (partIconFile) {
                const up = await adminUploadFile(partIconFile, { imageProfile: 'configurator_icon' });
                iconUrl = up.url;
            }

            const partData = {
                title: partTitle,
                priority: parseInt(partPriority, 10),
                side: partSide,
                componentType: partComponentType === 'premade' ? 'premade' : 'regular',
                ...discountPayloadFromForm(partDiscount),
                updatedAt: new Date().toISOString()
            };
            if (iconUrl) partData.icon = iconUrl;

            await adminPatchDoc(`configurator_parts/${partId}`, partData);

            if (selectedPart && selectedPart.id === partId) {
                // If we edited the part that is currently 'detailed', update its state
                setSelectedPart({ ...selectedPart, ...partData, id: partId });
            }

            setShowPartFormModal(false);
            fetchParts();
        } catch (error) {
            console.error(error);
            alert("Error saving part");
        }
    };

    const handleDeletePart = async (id, e) => {
        e.stopPropagation();
        if (!window.confirm("Delete this part and all its options?")) return;
        try {
            const subSnap = await adminListDocs(`configurator_parts/${id}/options/`);
            const deletions = subSnap.docs.map((d) => adminDeleteDoc(d.path));
            await Promise.all(deletions);

            await adminDeleteDoc(`configurator_parts/${id}`);
            if (selectedPart && selectedPart.id === id) {
                setSelectedPart(null);
                setSubitems([]);
                setShowDetailsModal(false);
            }
            fetchParts();
        } catch (error) {
            console.error(error);
            alert("Error deleting part");
        }
    };

    // --- OPTIONS LOGIC ---

    const fetchSubitems = async (pid) => {
        try {
            const querySnapshot = await adminListDocs(`configurator_parts/${pid}/options/`);
            const subList = querySnapshot.docs.map((docSnap) => {
                const { path, ...data } = docSnap;
                void path;
                return normalizeOptionRecord(docSnap.id, data);
            });
            setSubitems(subList);
        } catch (e) {
            console.error("Error fetching subitems", e);
        }
    };

    const handleOpenPartDetails = (p, { view = 'stock', optionId = '' } = {}) => {
        setSelectedPart(p);
        setDetailsView(view);
        setStockFocusOptionId(optionId);
        setSubFilterQuery('');
        setSubStockFilter('all');
        fetchSubitems(p.id);
        setShowDetailsModal(true);
    };

    const regularPartIds = useMemo(
        () => parts.filter((p) => !isPremadeComponent(p)).map((p) => p.id),
        [parts]
    );

    const handleOpenAddOption = () => {
        const premade = isPremadeComponent(selectedPart);
        setEditSubId(null);
        setSubName('');
        setSubItemNumber('');
        setSubBarcode('');
        setSubPurchasePrice('0');
        setSubSellPrice('0');
        setSubInventoryDetails([]);
        setSubType(premade ? 'premade' : 'color');
        setSubAffectedParts(premade ? [...regularPartIds] : (selectedPart ? [selectedPart.id] : []));
        setSubColorHex('#ffffff');
        setSubImagePreview('');
        setSubSecondImagePreview('');
        setSubIconPreview('');
        setSubImageFile(null);
        setSubSecondImageFile(null);
        setSubIconFile(null);
        setSubIncompatibleWith([]);
        setSubFilterQuery('');
        setSubFilterActive('all');
        setSubFilterType('all');
        setSubPriority(premade ? -10 : 1);
        setSubActive(true);
        setSubAllowsMultiple(false);
        setSubExclusiveGroup('');
        setSubDisablesColors(false);
        setSubDiscount(emptyDiscountForm());
        setShowOptionFormModal(true);
    };

    const handleEditSubitem = (sub) => {
        setEditSubId(sub.id);
        setSubName(sub.name || '');
        setSubItemNumber(getInventoryItemNumber(sub));
        setSubBarcode(getBarcodeValue(sub));
        setSubPurchasePrice(String(sub.purchasePrice ?? 0));
        setSubSellPrice(String(sub.sellPrice ?? sub.price ?? 0));
        setSubInventoryDetails(hydrateInventoryFormEntries(sub));
        setSubType(sub.type || 'color');
        setSubAffectedParts(Array.isArray(sub.affectedParts) && sub.affectedParts.length ? sub.affectedParts : [selectedPart?.id].filter(Boolean));
        setSubColorHex(sub.hex || '#ffffff');
        setSubImagePreview(sub.image || '');
        setSubSecondImagePreview(sub.secondImage || '');
        setSubIconPreview(sub.icon || '');
        setSubImageFile(null);
        setSubSecondImageFile(null);
        setSubIconFile(null);
        setSubActive(sub.active !== false); // default to true if undefined
        setSubAllowsMultiple(!!sub.allowsMultiple);
        setSubExclusiveGroup(sub.exclusiveGroup || '');
        setSubDisablesColors(!!sub.disablesColors);
        setSubIncompatibleWith(Array.isArray(sub.incompatibleWith) ? sub.incompatibleWith : []);
        setSubPriority(sub.priority || 1);
        setSubDiscount(discountFormFromRecord(sub));
        setShowOptionFormModal(true);
    };

    const handleSubitemSubmit = async (e) => {
        e.preventDefault();
        if (!selectedPart) return;
        if (!String(subName || '').trim()) {
            alert('Option name is required.');
            return;
        }
        try {
            let imageUrl = subImagePreview;
            if (subImageFile) {
                const up = await adminUploadFile(subImageFile, { imageProfile: 'configurator_overlay' });
                imageUrl = up.url;
            }

            let secondImageUrl = subSecondImagePreview;
            if (subSecondImageFile) {
                const up2 = await adminUploadFile(subSecondImageFile, { imageProfile: 'configurator_overlay' });
                secondImageUrl = up2.url;
            }

            let iconUrl = subIconPreview;
            if (subIconFile) {
                const upi = await adminUploadFile(subIconFile, { imageProfile: 'configurator_icon' });
                iconUrl = upi.url;
            }

            const inventoryPayload = buildInventoryPayload(
                subInventoryDetails,
                {
                    purchasePrice: subPurchasePrice,
                    sellPrice: subSellPrice
                },
                {
                    quantity: 0
                }
            );

            let itemNumber = normalizeNumericString(subItemNumber);
            if (!itemNumber) {
                try {
                    itemNumber = await allocateSequentialNumber(undefined, 'inventory_master');
                } catch (allocErr) {
                    console.warn('allocateSequentialNumber failed; using stable fallback item number', allocErr);
                    itemNumber = getStableNumericFallback(`opt_${selectedPart.id}_${Date.now()}`);
                }
            }
            const barcode = normalizeNumericString(subBarcode) || itemNumber;

            const effectiveType = isPremadeComponent(selectedPart) ? 'premade' : subType;

            const data = {
                name: String(subName || '').trim(),
                itemNumber,
                barcode,
                inventoryDetails: inventoryPayload.inventoryDetails,
                purchasePrice: inventoryPayload.purchasePrice,
                sellPrice: inventoryPayload.sellPrice,
                price: inventoryPayload.price,
                quantity: inventoryPayload.quantity,
                type: effectiveType,
                active: Boolean(subActive),
                image: imageUrl || '',
                secondImage: secondImageUrl || '',
                updatedAt: new Date().toISOString(),
                disablesColors: Boolean(subDisablesColors),
                allowsMultiple: Boolean(subAllowsMultiple),
                exclusiveGroup: String(subExclusiveGroup || '').trim(),
                incompatibleWith: Array.isArray(subIncompatibleWith) ? subIncompatibleWith.filter(Boolean) : [],
                priority: safeFiniteInt(subPriority, 1),
                ...discountPayloadFromForm(subDiscount)
            };

            if (isColorLikeOptionType(effectiveType)) {
                data.hex = subColorHex || '#ffffff';
                data.icon = iconUrl || '';
                data.affectedParts = null;
            } else if (effectiveType === 'premade') {
                data.hex = null;
                data.icon = iconUrl || imageUrl || '';
                data.affectedParts = (Array.isArray(subAffectedParts) && subAffectedParts.length
                    ? subAffectedParts
                    : regularPartIds).filter(Boolean);
                if (!data.priority || data.priority > 0) data.priority = -10;
                data.disablesColors = false;
                data.allowsMultiple = false;
            } else {
                data.hex = null;
                data.icon = iconUrl || '';
                data.affectedParts = null;
            }

            const payload = omitUndefinedDeep(data);

            if (editSubId) {
                await adminPatchDoc(`configurator_parts/${selectedPart.id}/options/${editSubId}`, payload);
            } else {
                const nid =
                    (typeof crypto !== 'undefined' && crypto.randomUUID && crypto.randomUUID()) ||
                    `opt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
                await adminCreateDoc({
                    path: `configurator_parts/${selectedPart.id}/options/${nid}`,
                    data: {
                        ...payload,
                        createdAt: new Date().toISOString()
                    }
                });
            }

            setShowOptionFormModal(false);
            await fetchSubitems(selectedPart.id);
            fetchParts();
        } catch (error) {
            console.error(error);
            const msg = error?.message || String(error);
            const code = error?.code ? ` [${error.code}]` : '';
            alert(`Error saving option: ${msg}${code}`);
        }
    };

    const handleDeleteSubitem = async (subId) => {
        if (!window.confirm("Delete this option?")) return;
        try {
            await adminDeleteDoc(`configurator_parts/${selectedPart.id}/options/${subId}`);
            fetchSubitems(selectedPart.id);
            fetchParts();
        } catch (error) {
            console.error(error);
            alert("Error deleting option");
        }
    };

    const handleRefreshPartStock = async () => {
        if (!selectedPart) return;
        await fetchSubitems(selectedPart.id);
        fetchParts();
    };

    const stockBadgeStyle = (qty) => ({
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: '999px',
        fontSize: '0.72rem',
        fontWeight: 700,
        background: Number(qty) > 0 ? 'rgba(34,197,94,0.18)' : 'rgba(248,113,113,0.16)',
        color: Number(qty) > 0 ? '#86efac' : '#fca5a5',
        border: `1px solid ${Number(qty) > 0 ? 'rgba(34,197,94,0.35)' : 'rgba(248,113,113,0.35)'}`
    });

    if (loading) return <LoadingState message="Loading configurator parts..." minHeight="32vh" />;

    // Common Modal Overlay Style
    const overlayStyle = {
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'var(--admin-overlay)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem'
    };

    const modalStyle = {
        background: 'var(--admin-surface)',
        border: '1px solid var(--admin-border)',
        borderRadius: '12px',
        padding: '2rem',
        maxWidth: '800px',
        width: '100%',
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: 'var(--admin-shadow-lg)',
        position: 'relative'
    };

    const closeBtnStyle = {
        position: 'absolute',
        top: '1rem',
        right: '1.5rem',
        background: 'transparent',
        border: 'none',
        color: 'var(--admin-muted)',
        fontSize: '1.5rem',
        cursor: 'pointer'
    };

    return (
        <div>
            {/* BASE CONTROLLER SETTINGS */}
            <div style={{ background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: '10px', padding: '1.5rem', marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap', flexDirection: isAr ? 'row-reverse' : 'row', marginBottom: '1.25rem' }}>
                    <div style={{ flex: 1, minWidth: '250px', textAlign: adminAlign(isAr) }}>
                        <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--admin-text-strong)' }}>{isAr ? "وحدة التحكم الأساسي" : "Base Controller Unit"}</h3>
                        <p style={{ margin: 0, color: 'var(--admin-muted)', fontSize: '0.9rem' }}>{isAr ? "السعر والمخزون لوحدة التحكم قبل أي تخصيصات." : "Price and inventory for the controller before any customizations."}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                        <span style={stockBadgeStyle(baseQuantity)}>{baseQuantity > 0 ? (isAr ? `${baseQuantity} متوفر` : `${baseQuantity} in stock`) : (isAr ? 'نفد' : 'Out of stock')}</span>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>{isAr ? 'سعر البيع (BHD)' : 'Sell price (BHD)'}</label>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={basePrice}
                            onChange={e => setBasePrice(e.target.value)}
                            style={{ ...fieldStyle, fontSize: '1.05rem', textAlign: adminAlign(isAr) }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>{isAr ? 'سعر الشراء' : 'Purchase price'}</label>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={basePurchasePrice}
                            onChange={e => setBasePurchasePrice(e.target.value)}
                            style={{ ...fieldStyle, textAlign: adminAlign(isAr) }}
                        />
                    </div>
                </div>

                <InventoryPricingEditor
                    rows={baseInventoryDetails}
                    onChange={setBaseInventoryDetails}
                    title={isAr ? 'مخزون وحدة التحكم الأساسي' : 'Base controller inventory'}
                    description={isAr ? 'حركات المخزون لوحدة التحكم الأساسي. يُخصم وحدة واحدة لكل طلب مخصص.' : 'Stock movements for the base controller unit. One unit is deducted per custom order.'}
                    lang={lang}
                />

                <div style={{ marginTop: '1rem' }}>
                    <DiscountFieldsEditor
                        value={baseDiscount}
                        onChange={setBaseDiscount}
                        isAr={isAr}
                        title={isAr ? 'خصم وحدة التحكم الأساسي' : 'Base controller discount'}
                        hint={isAr ? 'لا يُطبّق في وضع "ذراع العميل" لأن السعر الأساسي صفر.' : 'Not used in own-controller mode (base price is 0 there).'}
                        previewPrice={basePrice}
                    />
                </div>

                <div style={{ display: 'flex', justifyContent: isAr ? 'flex-start' : 'flex-end', marginTop: '1.25rem' }}>
                    <button
                        onClick={handleSaveBasePrice}
                        disabled={isSavingBasePrice}
                        style={{ padding: '0.7rem 1.2rem', background: '#238636', border: '1px solid rgba(240,246,252,0.1)', color: 'var(--admin-on-primary)', borderRadius: '6px', cursor: isSavingBasePrice ? 'wait' : 'pointer', fontWeight: 600 }}
                    >
                        {isSavingBasePrice ? (isAr ? "جاري الحفظ..." : "Saving...") : (isAr ? "حفظ وحدة التحكم" : "Save Base Controller")}
                    </button>
                </div>
            </div>

            {/* MAIN VIEW */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                    <h3 style={{ margin: 0, color: 'var(--admin-text-strong)' }}>{isAr ? "أجزاء المصمم" : "Configurator Parts"}</h3>
                    <div style={{ display: 'inline-flex', background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '999px', padding: '4px', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                        <button
                            type="button"
                            onClick={() => setViewMode('list')}
                            style={{
                                padding: '0.45rem 0.85rem',
                                borderRadius: '999px',
                                border: 'none',
                                background: viewMode === 'list' ? '#1f6feb' : 'transparent',
                                color: viewMode === 'list' ? 'var(--admin-on-primary)' : 'var(--admin-text-secondary)',
                                cursor: 'pointer'
                            }}
                        >
                            {isAr ? "قائمة" : "List"}
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('grid')}
                            style={{
                                padding: '0.45rem 0.85rem',
                                borderRadius: '999px',
                                border: 'none',
                                background: viewMode === 'grid' ? '#1f6feb' : 'transparent',
                                color: viewMode === 'grid' ? 'var(--admin-on-primary)' : 'var(--admin-text-secondary)',
                                cursor: 'pointer'
                            }}
                        >
                            {isAr ? "شبكة" : "Grid"}
                        </button>
                    </div>
                </div>
                <button type="button" className="admin-btn admin-btn--primary" onClick={handleOpenAddPart}>
                    {isAr ? "+ إضافة جزء جديد" : "+ Add new part"}
                </button>
            </div>

            {viewMode === 'grid' ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '1.5rem' }}>
                    {parts.map(p => (
                        <div
                            key={p.id}
                            onClick={() => handleOpenPartDetails(p)}
                            style={{
                                background: 'var(--admin-hover)',
                                border: '1px solid var(--admin-border)',
                                borderRadius: '8px',
                                padding: '1.5rem',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                transition: 'transform 0.2s, border-color 0.2s'
                            }}
                            onMouseOver={(e) => { e.currentTarget.style.borderColor = 'var(--admin-muted)'; e.currentTarget.style.transform = 'translateY(-2px)' }}
                            onMouseOut={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; e.currentTarget.style.transform = 'translateY(0)' }}
                        >
                            {p.icon ? (
                                <img src={p.icon} alt="" style={{ height: '60px', width: '60px', objectFit: 'contain', marginBottom: '1rem' }} />
                            ) : (
                                <div style={{ height: '60px', width: '60px', background: 'var(--admin-border)', borderRadius: '8px', marginBottom: '1rem' }}></div>
                            )}
                            <h4 style={{ margin: '0 0 0.5rem 0', color: 'var(--admin-text-strong)', fontSize: '1.2rem' }}>{p.title}</h4>
                            {isPremadeComponent(p) && (
                                <span style={{ marginBottom: '0.5rem', padding: '0.15rem 0.5rem', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, background: 'rgba(56,189,248,0.15)', color: '#7dd3fc' }}>Pre-made</span>
                            )}
                            <div style={{ color: 'var(--admin-muted)', fontSize: '0.9rem', marginBottom: '0.35rem' }}>
                                ID: {p.id} | {isAr ? "الجهة" : "Side"}: {p.side}
                            </div>
                            <div style={{ color: 'var(--admin-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
                                {formatStockSummaryLabel(p.stockSummary, isAr)}
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem', width: '100%' }}>
                                <button onClick={(e) => handleEditPart(p, e)} style={{ flex: 1, background: '#1f6feb', color: 'var(--admin-on-primary)', border: 'none', padding: '0.5rem', borderRadius: '4px', cursor: 'pointer', fontWeight: 600 }}>Edit</button>
                                <button onClick={(e) => handleDeletePart(p.id, e)} style={{ flex: 1, background: 'transparent', color: '#ff7b72', border: '1px solid #f85149', padding: '0.5rem', borderRadius: '4px', cursor: 'pointer' }}>Delete</button>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="admin-oracle-list">
                    <div
                        className="admin-oracle-list__header-grid"
                        style={{
                            gridTemplateColumns: '0.8fr 1.4fr 0.7fr 0.7fr 1.1fr 0.9fr',
                            textAlign: adminAlign(isAr)
                        }}
                    >
                        <div>{isAr ? 'أيقونة' : 'Icon'}</div>
                        <div>{isAr ? 'الجزء' : 'Part'}</div>
                        <div>{isAr ? 'الجهة' : 'Side'}</div>
                        <div>{isAr ? 'الأولوية' : 'Priority'}</div>
                        <div>{isAr ? 'المخزون (الخيارات)' : 'Stock (options)'}</div>
                        <div>{isAr ? 'إجراءات' : 'Actions'}</div>
                    </div>

                    <div className="admin-oracle-list__body" style={{ display: 'grid' }}>
                        {parts.map((p) => (
                            <div
                                key={p.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => handleOpenPartDetails(p)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        handleOpenPartDetails(p);
                                    }
                                }}
                                className="admin-oracle-list__row"
                                style={{
                                    gridTemplateColumns: '0.8fr 1.4fr 0.7fr 0.7fr 1.1fr 0.9fr',
                                    textAlign: adminAlign(isAr)
                                }}
                            >
                                <div>
                                    {p.icon ? (
                                        <img src={p.icon} alt="" style={{ height: '40px', width: '40px', objectFit: 'contain' }} />
                                    ) : (
                                        <div style={{ height: '40px', width: '40px', borderRadius: '8px', background: 'var(--admin-border)' }}></div>
                                    )}
                                </div>
                                <div>
                                    <div>{p.title}</div>
                                    <div style={{ fontSize: '0.76rem', color: 'var(--admin-muted)', marginTop: '0.2rem' }}>ID: {p.id}</div>
                                </div>
                                <div>{p.side}</div>
                                <div>{p.priority ?? 0}</div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--admin-text-secondary)' }}>{formatStockSummaryLabel(p.stockSummary, isAr)}</div>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button onClick={(e) => handleEditPart(p, e)} style={{ background: '#1f6feb', color: 'var(--admin-on-primary)', border: 'none', padding: '0.4rem 0.55rem', borderRadius: '4px', cursor: 'pointer' }}>Edit</button>
                                    <button onClick={(e) => handleDeletePart(p.id, e)} style={{ background: 'transparent', color: '#ff7b72', border: '1px solid #f85149', padding: '0.4rem 0.55rem', borderRadius: '4px', cursor: 'pointer' }}>Delete</button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {parts.length === 0 && (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--admin-muted)', border: '1px dashed var(--admin-border)', borderRadius: '8px' }}>
                    {isAr ? "لم يتم إنشاء أي أجزاء حتى الآن. انقر فوق \"إضافة جزء جديد\" للبدء." : "No parts have been created yet. Click \"Add New Part\" to start."}
                </div>
            )}


            {/* MODAL 0: Part type picker (new parts only) */}
            {showPartTypePickerModal && (
                <div style={{ ...overlayStyle, zIndex: 1040 }}>
                    <div style={{ ...modalStyle, maxWidth: '520px' }}>
                        <button onClick={() => setShowPartTypePickerModal(false)} style={closeBtnStyle}>&times;</button>
                        <h2 style={{ marginTop: 0, marginBottom: '0.75rem', color: 'var(--admin-text-strong)', textAlign: adminAlign(isAr) }}>
                            {isAr ? 'نوع المكوّن' : 'Component type'}
                        </h2>
                        <p style={{ margin: '0 0 1.25rem 0', color: 'var(--admin-muted)', fontSize: '0.9rem', textAlign: adminAlign(isAr) }}>
                            {isAr
                                ? 'اختر نوع المكوّن الذي تريد إضافته. مكوّنات Pre-made تعرض تصاميم جاهزة كاملة في صفحة التخصيص.'
                                : 'Choose what you are adding. Pre-made components show full controller designs in the configurator.'}
                        </p>
                        <div style={{ display: 'grid', gap: '0.75rem' }}>
                            <button
                                type="button"
                                onClick={() => beginAddPartWithType('regular')}
                                style={{ padding: '1rem', borderRadius: '8px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)', textAlign: adminAlign(isAr), cursor: 'pointer' }}
                            >
                                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>{isAr ? 'جزء عادي' : 'Regular part'}</div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--admin-muted)' }}>
                                    {isAr ? 'ألوان وخيارات أداء مثل الأجزاء الحالية.' : 'Colors and performance options like existing parts.'}
                                </div>
                            </button>
                            <button
                                type="button"
                                onClick={() => beginAddPartWithType('premade')}
                                style={{ padding: '1rem', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(56,189,248,0.08)', color: 'var(--admin-text-strong)', textAlign: adminAlign(isAr), cursor: 'pointer' }}
                            >
                                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>{isAr ? 'Pre-made' : 'Pre-made'}</div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--admin-muted)' }}>
                                    {isAr ? 'تصاميم جاهزة كاملة تُطبّق كطبقة أسفل ألوان الأجزاء العادية.' : 'Full ready-made designs applied below regular part colors.'}
                                </div>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL 1: Part Form Modal (Add / Edit) */}
            {showPartFormModal && (
                <div style={{ ...overlayStyle, zIndex: 1050 }}>
                    <div style={modalStyle}>
                        <button onClick={() => setShowPartFormModal(false)} style={closeBtnStyle}>&times;</button>
                        <h2 style={{ marginTop: 0, marginBottom: '0.5rem', color: 'var(--admin-text-strong)', textAlign: adminAlign(isAr) }}>{partId && selectedPart ? (isAr ? 'تعديل الجزء' : 'Edit Part') : (isAr ? 'إضافة جزء جديد' : 'Add New Part')}</h2>
                        <div style={{ marginBottom: '1.25rem', textAlign: adminAlign(isAr) }}>
                            <span style={{ display: 'inline-flex', padding: '0.25rem 0.6rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700, background: partComponentType === 'premade' ? 'rgba(56,189,248,0.15)' : 'var(--admin-raised)', border: '1px solid var(--admin-border)', color: 'var(--admin-text-secondary)' }}>
                                {partComponentType === 'premade' ? (isAr ? 'مكوّن Pre-made' : 'Pre-made component') : (isAr ? 'جزء عادي' : 'Regular part')}
                            </span>
                        </div>
                        <form onSubmit={handlePartSubmit}>
                            <div style={{ marginBottom: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Part ID (e.g. shell, trimpiece): </label>
                                <input value={partId} onChange={e => setPartId(e.target.value)} required disabled={!!selectedPart && selectedPart.id === partId} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} />
                                {!!selectedPart && selectedPart.id === partId && <span style={{ fontSize: '0.8rem', color: 'var(--admin-muted)' }}>ID cannot be changed after creation.</span>}
                            </div>
                            <div style={{ marginBottom: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Title Display: </label>
                                <input value={partTitle} onChange={e => setPartTitle(e.target.value)} required style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} />
                            </div>
                            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Priority (Z-Index order): </label>
                                    <input type="number" value={partPriority} onChange={e => setPartPriority(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Side (front/back): </label>
                                    <select value={partSide} onChange={e => setPartSide(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }}>
                                        <option value="front">Front</option>
                                        <option value="back">Back</option>
                                    </select>
                                </div>
                            </div>
                            <div style={{ marginBottom: '1.5rem' }}>
                                <DiscountFieldsEditor
                                    value={partDiscount}
                                    onChange={setPartDiscount}
                                    isAr={isAr}
                                    title={isAr ? 'خصم على كل خيارات هذا الجزء' : 'Discount for all options of this part'}
                                    hint={isAr ? 'يُطبّق على كل خيار ليس له خصم خاص مفعّل.' : 'Applies to every option that has no active discount of its own.'}
                                />
                            </div>
                            <div style={{ marginBottom: '1.5rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Icon Image: </label>
                                <input type="file" accept="image/*" onChange={e => setPartIconFile(e.target.files[0])} style={{ color: 'var(--admin-text-strong)' }} />
                                {partIconPreview && !partIconFile && <img src={partIconPreview} alt="Preview" style={{ height: '60px', marginTop: '1rem', display: 'block', background: 'var(--admin-hover)', padding: '0.5rem', borderRadius: '4px' }} />}
                            </div>
                            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                                <button type="button" onClick={() => setShowPartFormModal(false)} style={{ padding: '0.6rem 1.2rem', background: 'transparent', border: '1px solid var(--admin-border)', color: 'var(--admin-text-secondary)', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                                <button type="submit" style={{ padding: '0.6rem 1.2rem', background: '#238636', border: 'none', color: 'var(--admin-on-primary)', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}>Save Part</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 2: Part Details (Options Grid) */}
            {showDetailsModal && selectedPart && (
                <div style={overlayStyle}>
                    <div style={{ ...modalStyle, maxWidth: detailsView === 'stock' ? '1180px' : '1000px', height: '90vh', display: 'flex', flexDirection: 'column' }}>
                        <button onClick={() => setShowDetailsModal(false)} style={closeBtnStyle}>&times;</button>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid var(--admin-border)', flexWrap: 'wrap', gap: '1rem', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                                {selectedPart.icon && <img src={selectedPart.icon} alt="" style={{ height: '40px' }} />}
                                <div style={{ textAlign: adminAlign(isAr) }}>
                                    <h2 style={{ margin: 0, color: 'var(--admin-text-strong)' }}>{selectedPart.title}</h2>
                                    <span style={{ color: 'var(--admin-muted)', fontSize: '0.9rem' }}>
                                        {isPremadeComponent(selectedPart) ? (isAr ? 'Pre-made' : 'Pre-made') : (isAr ? 'عادي' : 'Regular')}
                                        {' · '}
                                        Side: {selectedPart.side} | ID: {selectedPart.id}
                                        {' · '}
                                        {formatStockSummaryLabel(summarizeOptionsStock(subitems), isAr)}
                                    </span>
                                </div>
                            </div>
                            <div style={{ display: 'inline-flex', background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '999px', padding: '4px' }}>
                                <button
                                    type="button"
                                    onClick={() => setDetailsView('stock')}
                                    style={{
                                        padding: '0.45rem 0.9rem',
                                        borderRadius: '999px',
                                        border: 'none',
                                        background: detailsView === 'stock' ? '#1f6feb' : 'transparent',
                                        color: detailsView === 'stock' ? 'var(--admin-on-primary)' : 'var(--admin-text-secondary)',
                                        cursor: 'pointer',
                                        fontWeight: 600,
                                        fontSize: '0.85rem'
                                    }}
                                >
                                    {isAr ? 'إدارة المخزون' : 'Stock management'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDetailsView('catalog')}
                                    style={{
                                        padding: '0.45rem 0.9rem',
                                        borderRadius: '999px',
                                        border: 'none',
                                        background: detailsView === 'catalog' ? '#1f6feb' : 'transparent',
                                        color: detailsView === 'catalog' ? 'var(--admin-on-primary)' : 'var(--admin-text-secondary)',
                                        cursor: 'pointer',
                                        fontWeight: 600,
                                        fontSize: '0.85rem'
                                    }}
                                >
                                    {isAr ? 'كتالوج الخيارات' : 'Option catalog'}
                                </button>
                            </div>
                        </div>

                        {detailsView === 'stock' ? (
                            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem', alignItems: 'center', flexDirection: isAr ? 'row-reverse' : 'row' }}>
                                    <input
                                        value={subFilterQuery}
                                        onChange={(e) => setSubFilterQuery(e.target.value)}
                                        placeholder={isAr ? 'بحث بالاسم أو الباركود...' : 'Search name, barcode, item #...'}
                                        style={{ ...fieldStyle, minWidth: '220px', flex: '1 1 220px', maxWidth: '360px' }}
                                    />
                                    <select
                                        value={subStockFilter}
                                        onChange={(e) => setSubStockFilter(e.target.value)}
                                        style={{ ...fieldStyle, width: 'auto', minWidth: '140px' }}
                                    >
                                        <option value="all">{isAr ? 'كل المخزون' : 'All stock'}</option>
                                        <option value="in">{isAr ? 'متوفر' : 'In stock'}</option>
                                        <option value="low">{isAr ? 'منخفض (≤5)' : 'Low (≤5)'}</option>
                                        <option value="out">{isAr ? 'نفد' : 'Out of stock'}</option>
                                    </select>
                                    <button
                                        type="button"
                                        onClick={handleOpenAddOption}
                                        style={{ padding: '0.55rem 1rem', background: '#238636', border: 'none', color: 'var(--admin-on-primary)', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
                                    >
                                        + {isAr ? 'خيار جديد' : 'New option'}
                                    </button>
                                </div>
                                <PartOptionsStockManager
                                    partId={selectedPart.id}
                                    partTitle={selectedPart.title}
                                    options={subitems}
                                    lang={lang}
                                    searchQuery={subFilterQuery}
                                    stockFilter={subStockFilter}
                                    focusOptionId={stockFocusOptionId}
                                    onSaved={handleRefreshPartStock}
                                />
                            </div>
                        ) : (
                        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                <h3 style={{ margin: 0, color: 'var(--admin-text-strong)', fontSize: '1.4rem', fontWeight: 600 }}>Options ({subitems.length})</h3>
                                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                    {/* --- Search Filter --- */}
                                    <div style={{ position: 'relative' }}>
                                        <input 
                                            value={subFilterQuery}
                                            onChange={e => setSubFilterQuery(e.target.value)}
                                            placeholder="Search name, barcode, item #"
                                            style={{ 
                                                background: 'var(--admin-raised)', 
                                                border: '1px solid var(--admin-border)', 
                                                color: 'var(--admin-text)', 
                                                padding: '0.5rem 0.75rem', 
                                                borderRadius: '6px', 
                                                fontSize: '0.85rem',
                                                minWidth: '220px'
                                            }}
                                        />
                                    </div>

                                    {/* --- Type Filter --- */}
                                    <select 
                                        value={subFilterType}
                                        onChange={e => setSubFilterType(e.target.value)}
                                        style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)', padding: '0.45rem', borderRadius: '6px', fontSize: '0.85rem' }}
                                    >
                                        <option value="all">All Types</option>
                                        <option value="color">Colors Only</option>
                                        <option value="custom">Custom Colors Only</option>
                                        <option value="gamemode">Gamemodes Only</option>
                                        {!isPremadeComponent(selectedPart) && null}
                                    </select>

                                    {/* --- Active Status Filter --- */}
                                    <select 
                                        value={subFilterActive}
                                        onChange={e => setSubFilterActive(e.target.value)}
                                        style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)', padding: '0.45rem', borderRadius: '6px', fontSize: '0.85rem' }}
                                    >
                                        <option value="all">All Status</option>
                                        <option value="active">Active Only</option>
                                        <option value="inactive">Inactive Only</option>
                                    </select>

                                    <button
                                        onClick={handleOpenAddOption}
                                        style={{ padding: '0.5rem 1rem', background: '#238636', border: 'none', color: 'var(--admin-on-primary)', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
                                    >
                                        + Add Option
                                    </button>
                                </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.25rem' }}>
                                {subitems
                                    .filter(sub => {
                                        // 1. Search Query (Name, Barcode, ItemNumber)
                                        const nName = (sub.name || '').toLowerCase();
                                        const nBarcode = (sub.barcode || '').toLowerCase();
                                        const nItemNum = (sub.itemNumber || '').toString().toLowerCase();
                                        const query = subFilterQuery.toLowerCase();
                                        const matchesQuery = nName.includes(query) || nBarcode.includes(query) || nItemNum.includes(query);

                                        // 2. Active Status
                                        const isActive = sub.active !== false;
                                        const matchesActive = subFilterActive === 'all' 
                                            || (subFilterActive === 'active' && isActive)
                                            || (subFilterActive === 'inactive' && !isActive);

                                        // 3. Type
                                        const matchesType = subFilterType === 'all'
                                            || sub.type === subFilterType
                                            || (subFilterType === 'color' && isColorLikeOptionType(sub.type));

                                        return matchesQuery && matchesActive && matchesType;
                                    })
                                    .map((sub) => (
                                    <div key={sub.id} style={{ background: 'var(--admin-hover)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--admin-border)', display: 'flex', flexDirection: 'column' }}>

                                        <div style={{ flex: 1 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                                {isColorLikeOptionType(sub.type) ? (
                                                    <div
                                                        style={sub.icon
                                                            ? patternCircleStyle(sub.icon, '32px')
                                                            : {
                                                                width: '32px',
                                                                height: '32px',
                                                                borderRadius: '50%',
                                                                background: sub.hex || '#fff',
                                                                border: '2px solid rgba(255,255,255,0.2)'
                                                            }}
                                                    ></div>
                                                ) : (
                                                    sub.icon ? <img src={sub.icon} alt="" style={{ width: '32px', height: '32px', objectFit: 'contain' }} /> : <div style={{ width: '32px', height: '32px', background: '#333', borderRadius: '4px' }}></div>
                                                )}
                                                <span style={{ fontSize: '0.75rem', padding: '2px 6px', background: 'var(--admin-border)', borderRadius: '12px', color: 'var(--admin-text-secondary)' }}>{sub.type}</span>
                                            </div>

                                            <div style={{ fontWeight: 600, fontSize: '1.1rem', marginBottom: '0.25rem', color: 'var(--admin-text-strong)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                {sub.name}
                                                {sub.active === false && <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#f8514933', color: '#ff7b72', borderRadius: '12px' }}>Inactive</span>}
                                            </div>
                                            <div style={{ fontSize: '0.82rem', color: 'var(--admin-muted)' }}>#{padNumericString(sub.itemNumber)} · Barcode {sub.barcode}</div>
                                            <div style={{ fontSize: '0.9rem', color: 'var(--admin-muted)' }}>Sell Price: <strong style={{ color: 'var(--admin-text-strong)' }}>{formatInventoryMoney(sub.sellPrice ?? sub.price)}</strong></div>
                                            <div style={{ fontSize: '0.9rem', color: 'var(--admin-muted)' }}>Purchase Price: <strong style={{ color: 'var(--admin-text-strong)' }}>{formatInventoryMoney(sub.purchasePrice)}</strong></div>
                                            <div style={{ fontSize: '0.9rem', color: 'var(--admin-muted)', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                <span>{isAr ? 'المخزون:' : 'Stock:'}</span>
                                                <strong style={{ color: 'var(--admin-text-strong)' }}>{sub.quantity ?? 0}</strong>
                                                <span style={stockBadgeStyle(sub.quantity)}>
                                                    {(Number(sub.quantity) || 0) > 0 ? (isAr ? 'متوفر' : 'In stock') : (isAr ? 'نفد' : 'Out')}
                                                </span>
                                            </div>

                                            {sub.image ? (
                                                <div style={{ marginTop: '0.5rem', background: 'var(--admin-raised)', borderRadius: '4px', padding: '4px', textAlign: 'center' }}>
                                                    <span style={{ fontSize: '0.7rem', color: 'var(--admin-muted)', display: 'block' }}>Overlay Present</span>
                                                </div>
                                            ) : (
                                                <div style={{ marginTop: '0.5rem', border: '1px dashed var(--admin-border)', borderRadius: '4px', padding: '4px', textAlign: 'center' }}>
                                                    <span style={{ fontSize: '0.7rem', color: 'var(--admin-muted)', display: 'block' }}>No Overlay Image</span>
                                                </div>
                                            )}
                                        </div>

                                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setStockFocusOptionId(sub.id);
                                                    setDetailsView('stock');
                                                }}
                                                style={{ flex: 1, minWidth: '72px', background: '#238636', color: 'var(--admin-on-primary)', border: 'none', padding: '6px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600 }}
                                            >
                                                {isAr ? 'مخزون' : 'Stock'}
                                            </button>
                                            <button type="button" onClick={() => handleEditSubitem(sub)} style={{ flex: 1, minWidth: '72px', background: 'var(--admin-border)', color: 'var(--admin-text-secondary)', border: 'none', padding: '6px', borderRadius: '4px', cursor: 'pointer' }}>Edit</button>
                                            <button type="button" onClick={() => handleDeleteSubitem(sub.id)} style={{ flex: 1, minWidth: '72px', background: 'transparent', color: '#ff7b72', border: '1px solid #f85149', padding: '6px', borderRadius: '4px', cursor: 'pointer' }}>Delete</button>
                                        </div>
                                    </div>
                                ))}
                                {subitems.length === 0 && (
                                    <div style={{ gridColumn: '1 / -1', padding: '2rem', textAlign: 'center', color: 'var(--admin-muted)', background: 'var(--admin-hover)', borderRadius: '8px', border: '1px dashed var(--admin-border)' }}>
                                        No options created for this part yet.
                                    </div>
                                )}
                            </div>
                        </div>
                        )}
                    </div>
                </div>
            )}

            {/* MODAL 3: Option Form Modal (Add/Edit Option) */}
            {showOptionFormModal && selectedPart && (
                <div style={{ ...overlayStyle, zIndex: 1100 }}>
                    <div style={modalStyle}>
                        <button onClick={() => setShowOptionFormModal(false)} style={closeBtnStyle}>&times;</button>
                        <h2 style={{ marginTop: 0, marginBottom: '1.5rem', color: 'var(--admin-text-strong)' }}>{editSubId ? 'Edit Option' : 'Add New Option'} <span style={{ fontSize: '1rem', color: 'var(--admin-muted)', fontWeight: 'normal' }}>- {selectedPart.title}</span></h2>

                        <form onSubmit={handleSubitemSubmit}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Item Number:</label>
                                    <input value={padNumericString(subItemNumber) || 'Auto-generated on save'} readOnly style={{ ...fieldStyle, color: 'var(--admin-muted)' }} />
                                </div>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Barcode:</label>
                                    <input value={padNumericString(subBarcode) || padNumericString(subItemNumber) || 'Matches item number on save'} readOnly style={{ ...fieldStyle, color: 'var(--admin-muted)' }} />
                                </div>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>
                                        {isPremadeComponent(selectedPart) ? (isAr ? 'اسم التصميم' : 'Design name') : 'Option Name (e.g. Red, Turbo):'}
                                    </label>
                                    <input value={subName} onChange={e => setSubName(e.target.value)} required style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} />
                                </div>
                                {!isPremadeComponent(selectedPart) && (
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Type:</label>
                                        <select value={subType} onChange={e => setSubType(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }}>
                                            <option value="color">Color</option>
                                            <option value="custom">Custom Color (pattern)</option>
                                            <option value="gamemode">Game Mode / Performance</option>
                                        </select>
                                    </div>
                                )}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '1.8rem' }}>
                                    <input 
                                        type="checkbox" 
                                        id="subActiveCheck" 
                                        checked={subActive} 
                                        onChange={e => setSubActive(e.target.checked)} 
                                        style={{ width: '18px', height: '18px', cursor: 'pointer' }} 
                                    />
                                    <label htmlFor="subActiveCheck" style={{ color: 'var(--admin-text-secondary)', cursor: 'pointer', userSelect: 'none' }}>Active (Visible to users)</label>
                                </div>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Purchase Price:</label>
                                    <input type="number" step="0.01" min="0" value={subPurchasePrice} onChange={e => setSubPurchasePrice(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} />
                                </div>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Sell Price:</label>
                                    <input type="number" step="0.01" min="0" value={subSellPrice} onChange={e => setSubSellPrice(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} />
                                </div>

                                {isPremadeComponent(selectedPart) ? (
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>{isAr ? 'صورة البطاقة (كبيرة)' : 'Card image (large preview)'}:</label>
                                        <input type="file" accept="image/*" onChange={e => setSubIconFile(e.target.files[0])} style={{ color: 'var(--admin-text-strong)' }} />
                                        {(subIconPreview || subImagePreview) && !subIconFile && (
                                            <img src={subIconPreview || subImagePreview} alt="Preview" style={{ height: '80px', marginTop: '0.5rem', display: 'block', background: 'var(--admin-hover)', padding: '4px', borderRadius: '4px' }} />
                                        )}
                                    </div>
                                ) : isColorLikeOptionType(subType) ? (
                                    <div>
                                        {subType === 'color' && (
                                            <>
                                                <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Color Hex (Palette Swatch):</label>
                                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                                    <input type="color" value={subColorHex} onChange={e => setSubColorHex(e.target.value)} style={{ width: '40px', height: '40px', padding: '0', cursor: 'pointer', border: 'none', borderRadius: '4px' }} />
                                                    <input type="text" value={subColorHex} onChange={e => setSubColorHex(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--admin-border)', background: 'var(--admin-raised)', color: 'var(--admin-text-strong)' }} placeholder="#RRGGBB" />
                                                </div>
                                            </>
                                        )}
                                        {subType === 'custom' && (
                                            <div style={{ marginTop: subType === 'color' ? '1rem' : 0 }}>
                                                <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>
                                                    {isAr ? 'نمط الدائرة (مثلاً فايبر أسود)' : 'Swatch pattern (shown in the color circle)'}
                                                </label>
                                                <p style={{ margin: '0 0 0.6rem', fontSize: '0.8rem', color: 'var(--admin-muted)' }}>
                                                    {isAr
                                                        ? 'ارفع صورة النمط لتظهر داخل دائرة اللون في قسم الألوان الصلبة بدل اللون المسطح.'
                                                        : 'Upload a texture such as fiber black. It appears inside the color circle in Solid Colors instead of a flat hex.'}
                                                </p>
                                                <input
                                                    type="file"
                                                    accept="image/*"
                                                    onChange={(e) => {
                                                        const file = e.target.files && e.target.files[0];
                                                        setSubIconFile(file || null);
                                                        if (file) setSubIconPreview(URL.createObjectURL(file));
                                                    }}
                                                    style={{ color: 'var(--admin-text-strong)' }}
                                                />
                                                {subIconPreview && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.75rem' }}>
                                                        <div style={patternCircleStyle(subIconPreview, '48px')} />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSubIconFile(null);
                                                                setSubIconPreview('');
                                                            }}
                                                            style={{ background: 'transparent', color: '#ff7b72', border: '1px solid #f85149', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}
                                                        >
                                                            {isAr ? 'إزالة النمط' : 'Remove pattern'}
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ) : subType === 'gamemode' ? (
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Gamemode Icon Image:</label>
                                        <input type="file" accept="image/*" onChange={e => setSubIconFile(e.target.files[0])} style={{ color: 'var(--admin-text-strong)' }} />
                                        {subIconPreview && !subIconFile && <img src={subIconPreview} alt="Preview" style={{ height: '40px', marginTop: '0.5rem', display: 'block', background: 'var(--admin-hover)', padding: '4px', borderRadius: '4px' }} />}
                                    </div>
                                ) : null}
                            </div>

                            <div style={{ marginBottom: '1.5rem' }}>
                                <DiscountFieldsEditor
                                    value={subDiscount}
                                    onChange={setSubDiscount}
                                    isAr={isAr}
                                    title={isAr ? 'خصم هذا الخيار' : 'Discount for this option'}
                                    hint={isAr ? 'إذا كان مفعّلاً يتقدّم على خصم الجزء.' : 'When active it replaces the part-level discount.'}
                                    previewPrice={subSellPrice}
                                />
                            </div>

                            <div style={{ marginBottom: '1.5rem' }}>
                                <InventoryPricingEditor
                                    rows={subInventoryDetails}
                                    onChange={setSubInventoryDetails}
                                    title={isAr ? "المخزون" : "Inventory"}
                                    description={isAr ? "إضافة حركات المخزون مع الكمية والتاريخ والسبب. يتم إدارة سعر البيع بشكل منفصل وهو السعر الذي يظهر للعميل." : "Add stock movements with quantity, date, and reason. Sell price is managed separately and is the customer-facing price."}
                                    lang={lang}
                                />
                            </div>

                            {(isPremadeComponent(selectedPart) || subType === 'premade') && (
                                <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '1.5rem', marginBottom: '1.5rem' }}>
                                    <h3 style={{ marginTop: 0, color: 'var(--admin-text-strong)', fontSize: '1.1rem', marginBottom: '1rem' }}>
                                        {isAr ? 'تغطية التصميم على الأجزاء' : 'Design coverage on parts'}
                                    </h3>
                                    <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: 'var(--admin-muted)' }}>
                                        {isAr
                                            ? 'حدد الأجزاء العادية التي يغطيها هذا التصميم. الألوان المختارة لاحقاً ستظهر فوق التصميم على نفس الجزء.'
                                            : 'Select regular parts this design covers. Later color picks on those parts render above this design.'}
                                    </p>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem' }}>
                                        {parts.filter((p) => !isPremadeComponent(p)).map((p) => (
                                            <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.45rem 0.6rem', background: 'var(--admin-surface)', borderRadius: '6px', border: '1px solid var(--admin-border)', cursor: 'pointer' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={subAffectedParts.includes(p.id)}
                                                    onChange={(e) => {
                                                        if (e.target.checked) {
                                                            setSubAffectedParts([...subAffectedParts, p.id]);
                                                        } else {
                                                            setSubAffectedParts(subAffectedParts.filter((id) => id !== p.id));
                                                        }
                                                    }}
                                                />
                                                <span style={{ fontSize: '0.85rem' }}>{p.title || p.id}</span>
                                            </label>
                                        ))}
                                    </div>
                                    <div style={{ marginTop: '1rem' }}>
                                        <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Layer priority (lower = behind colors):</label>
                                        <input type="number" value={subPriority} onChange={e => setSubPriority(e.target.value)} style={{ ...fieldStyle, maxWidth: '120px' }} />
                                    </div>
                                </div>
                            )}

                            {!isPremadeComponent(selectedPart) && subType === 'gamemode' && (
                                <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '1.5rem', marginBottom: '1.5rem' }}>
                                    <h3 style={{ marginTop: 0, color: 'var(--admin-text-strong)', fontSize: '1.1rem', marginBottom: '1rem' }}>Gamemode Dependencies & Rules</h3>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                                <input 
                                                    type="checkbox" 
                                                    id="subAllowsMultiple" 
                                                    checked={subAllowsMultiple} 
                                                    onChange={e => setSubAllowsMultiple(e.target.checked)} 
                                                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                                />
                                                <label htmlFor="subAllowsMultiple" style={{ color: 'var(--admin-text-secondary)', cursor: 'pointer' }}>Allow Multiple Selections</label>
                                            </div>
                                            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--admin-muted)' }}>If enabled, this option won't automatically deselect other gamemodes unless they share the same group.</p>
                                        </div>

                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                                <input 
                                                    type="checkbox" 
                                                    id="subDisablesColors" 
                                                    checked={subDisablesColors} 
                                                    onChange={e => setSubDisablesColors(e.target.checked)} 
                                                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                                />
                                                <label htmlFor="subDisablesColors" style={{ color: 'var(--admin-text-secondary)', cursor: 'pointer' }}>Disable Color Customization</label>
                                            </div>
                                            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--admin-muted)' }}>If enabled, selecting this option will hide the color palettes for this part.</p>
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--admin-text-secondary)' }}>Exclusive Group Name:</label>
                                            <input 
                                                value={subExclusiveGroup} 
                                                onChange={e => setSubExclusiveGroup(e.target.value)} 
                                                placeholder="e.g. TriggerMechanism"
                                                style={{ ...fieldStyle }} 
                                            />
                                            <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.8rem', color: 'var(--admin-muted)' }}>Options in the same group are mutually exclusive (Standard radio button behavior).</p>
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', marginBottom: '0.8rem', color: 'var(--admin-text-secondary)', fontWeight: 600 }}>Incompatible with:</label>
                                            <div style={{ background: 'var(--admin-raised)', border: '1px solid var(--admin-border)', borderRadius: '8px', maxHeight: '200px', overflowY: 'auto', padding: '0.5rem' }}>
                                                {subitems
                                                    .filter(item => item.id !== editSubId && item.type === 'gamemode') // Show only gamemode options
                                                    .map(item => (
                                                        <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                                            <input 
                                                                type="checkbox" 
                                                                id={`incompat-${item.id}`}
                                                                checked={subIncompatibleWith.includes(item.id)}
                                                                onChange={(e) => {
                                                                    if (e.target.checked) {
                                                                        setSubIncompatibleWith([...subIncompatibleWith, item.id]);
                                                                    } else {
                                                                        setSubIncompatibleWith(subIncompatibleWith.filter(i => i !== item.id));
                                                                    }
                                                                }}
                                                                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                                            />
                                                            <label htmlFor={`incompat-${item.id}`} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--admin-text)', cursor: 'pointer', flex: 1 }}>
                                                                {item.icon && <img src={item.icon} alt="" style={{ height: '24px', width: '24px', objectFit: 'contain', background: 'var(--admin-hover)', borderRadius: '3px' }} />}
                                                                <span style={{ fontSize: '0.85rem' }}>{item.name}</span>
                                                                <span style={{ fontSize: '0.7rem', color: 'var(--admin-muted)' }}>({item.id})</span>
                                                            </label>
                                                        </div>
                                                    ))
                                                }
                                                {subitems.filter(item => item.id !== editSubId && item.type === 'gamemode').length === 0 && (
                                                    <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--admin-muted)', fontSize: '0.85rem' }}>No other gamemode options available for this part.</div>
                                                )}
                                            </div>
                                            <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.75rem', color: 'var(--admin-muted)' }}>Select items that cannot be active at the same time as this one.</p>
                                        </div>

                                    </div>
                                </div>
                            )}

                            <div style={{ background: 'var(--admin-raised)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--admin-border)', marginBottom: '1.5rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                                <div style={{ flex: 1, minWidth: '250px' }}>
                                    <label style={{ display: 'block', marginBottom: '0.25rem', color: 'var(--admin-text-secondary)', fontWeight: 600 }}>Primary Overlay Image (.png):</label>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--admin-muted)', display: 'block', marginBottom: '1rem' }}>Applied to the <strong>{selectedPart.side}</strong> side of the controller.</span>
                                    <input type="file" accept="image/png,image/*" onChange={e => setSubImageFile(e.target.files[0])} style={{ color: 'var(--admin-text-strong)' }} />
                                    {subImagePreview && !subImageFile && <img src={subImagePreview} alt="Preview" style={{ height: '80px', marginTop: '1rem', display: 'block', background: '#000', padding: '0.5rem', borderRadius: '4px' }} />}
                                </div>
                                <div style={{ flex: 1, minWidth: '250px' }}>
                                    <label style={{ display: 'block', marginBottom: '0.25rem', color: 'var(--admin-text-secondary)', fontWeight: 600 }}>Secondary Overlay Image (.png):</label>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--admin-muted)', display: 'block', marginBottom: '1rem' }}>Applied to the <strong>{selectedPart.side === 'front' ? 'back' : 'front'}</strong> side of the controller.</span>
                                    <input type="file" accept="image/png,image/*" onChange={e => setSubSecondImageFile(e.target.files[0])} style={{ color: 'var(--admin-text-strong)' }} />
                                    {subSecondImagePreview && !subSecondImageFile && <img src={subSecondImagePreview} alt="Preview" style={{ height: '80px', marginTop: '1rem', display: 'block', background: '#000', padding: '0.5rem', borderRadius: '4px' }} />}
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                                <button type="button" onClick={() => setShowOptionFormModal(false)} style={{ padding: '0.6rem 1.2rem', background: 'transparent', border: '1px solid var(--admin-border)', color: 'var(--admin-text-secondary)', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                                <button type="submit" style={{ padding: '0.6rem 1.2rem', background: '#1f6feb', border: 'none', color: 'var(--admin-on-primary)', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}>
                                    {editSubId ? 'Update Option' : 'Save Option'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminParts;
