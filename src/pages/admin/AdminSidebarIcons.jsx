import React from 'react';

const base = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    flexShrink: 0,
    display: 'block'
};

export const IconOrders = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
    </svg>
);

export const IconInvoices = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
);

export const IconPayments = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
    </svg>
);

export const IconCustomers = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
);

export const IconInventory = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    </svg>
);

export const IconItems = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
    </svg>
);

export const IconParts = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
    </svg>
);

export const IconAbandonedCarts = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
);

export const IconDiscountCodes = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
    </svg>
);

export const IconHomeBanners = (props) => (
    <svg {...base} aria-hidden {...props}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18M8 15h4" />
    </svg>
);

export const IconHomeReviews = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.8l-5.3 2.8 1-5.8L3.5 9.7l5.9-.9L12 3.5z" />
    </svg>
);

export const IconTranslations = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M12 21a9 9 0 100-18 9 9 0 000 18z" />
        <path d="M3.6 9h16.8M3.6 15h16.8M12 3a17 17 0 010 18" />
    </svg>
);

export const IconSettings = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
);

export const IconLogout = (props) => (
    <svg {...base} aria-hidden {...props}>
        <path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
    </svg>
);

const NAV_ICON_MAP = {
    orders: IconOrders,
    invoices: IconInvoices,
    payments: IconPayments,
    customers: IconCustomers,
    inventory: IconInventory,
    items: IconItems,
    parts: IconParts,
    artistProducts: IconItems,
    abandonedCarts: IconAbandonedCarts,
    discountCodes: IconDiscountCodes,
    homeBanners: IconHomeBanners,
    homeReviews: IconHomeReviews,
    translations: IconTranslations,
    settings: IconSettings
};

export function AdminNavIcon({ tabId, ...props }) {
    const Cmp = NAV_ICON_MAP[tabId];
    if (!Cmp) return null;
    return <Cmp {...props} />;
}
