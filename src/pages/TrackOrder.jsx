import React, { useEffect } from 'react';
import { INLINE_FORMAT_MONEY_FN } from '../lib/formatMoney.js';

const trackMarkup = `
  <canvas id="bgCanvas"></canvas>
<div class="page-content" style="padding-top:80px; display:flex; justify-content:center;">
  <div class="track-shell">
    <div class="track-header">
      <div class="track-title" id="trackTitle" data-i18n="trackTitle">تتبع الطلب</div>
      <div class="track-status" id="trackStatus"></div>
    </div>
    <div id="stepsList" class="steps-list"></div>
    <div id="orderDetails" class="order-details"></div>
    <div id="orderItems" class="order-items"></div>
  </div>
</div>

<style>
  .order-details:empty, .order-items:empty { display: none; }
  .track-carrier { grid-column: 1 / -1; justify-self: start; display: inline-flex; align-items: center; min-height: 44px; padding: 0 20px; border-radius: 999px; font-weight: 700; text-decoration: none; color: #fff; background: #1f9bff; }
  .track-empty { margin-top: 18px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; padding: 26px 12px 8px; }
  .track-empty svg { width: 54px; height: 54px; color: #1f9bff; }
  .track-empty p { margin: 0; max-width: 460px; line-height: 1.7; color: rgba(255,255,255,.75); }
  .track-empty .track-empty__actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 6px; }
  .track-empty a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 20px; border-radius: 999px; font-weight: 700; text-decoration: none; color: #fff; border: 1px solid rgba(255,255,255,.18); }
  .track-empty a.is-primary { border: 0; background: #1f9bff; }
  .track-shell {
    width: 100%;
    max-width: 1100px;
    background: #121828;
    padding: 18px 22px 24px;
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 18px;
    color: #fff;
  }
  .track-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .track-title {
    font-size: 1.35rem;
    font-weight: 800;
  }
  .track-status {
    font-size: 0.95rem;
    opacity: 0.9;
  }
  .order-details {
    margin-top: 14px;
    padding: 12px 14px;
    background: rgba(255,255,255,0.02);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 10px;
    font-size: 0.95rem;
  }
  .detail-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .detail-label {
    opacity: 0.7;
    font-size: 0.85rem;
  }
  .detail-value {
    font-weight: 700;
  }
  .order-items {
    margin-top: 16px;
    padding: 12px 14px;
    background: rgba(255,255,255,0.02);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px;
  }
  .order-items h3 {
    margin: 0 0 10px;
    font-size: 1rem;
    font-weight: 800;
  }
  .item-row {
    display: grid;
    grid-template-columns: 2fr 1fr 1fr;
    gap: 8px;
    padding: 8px 0;
    border-bottom: 1px solid rgba(255,255,255,0.06);
    font-size: 0.95rem;
  }
  .item-row:last-child { border-bottom: none; }
  .item-label { opacity: 0.85; }
  .item-qty,
  .item-price { text-align: right; }
  .steps-list {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    flex-wrap: wrap;
    margin-top: 24px;
    position: relative;
  }
  .step-card {
    background: none;
    border: none;
    padding: 10px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    position: relative;
    min-height: 260px;
    flex: 1 1 220px;
  }
  .step-icon-wrap {
    width: 130px;
    height: 130px;
    border-radius: 0;
    background: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    position: relative;
  }
  .step-icon-wrap::before {
    content: "";
    position: absolute;
    inset: -6px;
    border-radius: 50%;
    border: 2px solid rgba(124,252,0,0.0);
    pointer-events: none;
  }
  .step-icon {
    width: 120px;
    height: 120px;
    object-fit: contain;
    filter: none;
    transition: filter 0.2s ease, opacity 0.2s ease;
  }
  .step-card.step-pending .step-icon {
    filter: grayscale(1) brightness(0.7);
    opacity: 0.7;
  }
  .step-card.step-current .step-icon {
    filter: grayscale(1) brightness(0.8);
    opacity: 0.9;
  }
  .step-card.step-current .step-icon-wrap::before {
    border-color: rgba(214, 221, 232, 0.62);
    animation: pulseRing 1.6s ease-in-out infinite;
  }
  .step-card.step-done .step-icon-wrap::before {
    border-color: rgba(124,252,0,0.55);
  }
  .step-card.step-done .step-title,
  .step-card.step-done .step-status {
    color: #8ef06b;
  }
  .step-card.step-current .step-title,
  .step-card.step-current .step-status {
    color: #d6dde8;
  }
  .step-title {
    font-weight: 800;
    text-align: center;
    font-size: 1.1rem;
  }
  .step-status {
    font-size: 1rem;
    opacity: 0.85;
    text-align: center;
  }
  @media (max-width: 900px) {
    .steps-list { justify-content: center; }
  }
  @media (max-width: 640px) {
    .steps-list { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 10px; margin-top: 18px; }
    .step-card { min-height: 0; padding: 4px 0; gap: 8px; }
    .step-icon-wrap { width: 92px; height: 92px; }
    .step-icon { width: 84px; height: 84px; }
    .track-shell { padding: 16px 14px 20px; }
  }
  @keyframes pulseRing {
    0% { transform: scale(0.95); opacity: 0.6; }
    50% { transform: scale(1.05); opacity: 1; }
    100% { transform: scale(0.95); opacity: 0.6; }
  }
</style>
`;

const trackScript = `
${INLINE_FORMAT_MONEY_FN}

let navLang = localStorage.getItem("ez_lang") || "ar";
const i18n = window.__EZ_I18N__ || {};
const navLangToggle = document.getElementById("langToggle");
const mobileLangToggle = document.getElementById("mobileLangToggle");
const themeToggle = document.getElementById("themeToggle");
const mobileThemeToggle = document.getElementById("mobileThemeToggle");
const navMenuBtn = document.querySelector(".nav-menu-btn");
const mobileNavOverlay = document.getElementById("mobileNavOverlay");
const mobileNavDrawer = document.getElementById("mobileNavDrawer");
let currentTheme = localStorage.getItem("ez_theme") || "dark";

function t(key) {
  return (i18n[navLang] && i18n[navLang][key]) || key;
}

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    el.textContent = t(key);
  });
}

function updateNavLangLabel() {
  const label = navLang === "ar" ? "EN" : "AR";
  if (navLangToggle) navLangToggle.textContent = label;
  if (mobileLangToggle) mobileLangToggle.textContent = label;
  applyTranslations();
  updateThemeLabel();
}

function toggleNavLang() {
  navLang = navLang === "ar" ? "en" : "ar";
  localStorage.setItem("ez_lang", navLang);
  document.documentElement.lang = navLang;
  document.documentElement.dir = navLang === "ar" ? "rtl" : "ltr";
  updateNavLangLabel();
}

updateNavLangLabel();
if (navLangToggle) navLangToggle.addEventListener("click", toggleNavLang);
if (mobileLangToggle) mobileLangToggle.addEventListener("click", toggleNavLang);

function applyTheme() {
  document.body.classList.toggle("theme-light", currentTheme === "light");
}

function themeLabel() {
  const lightLabel = t("themeLight");
  const darkLabel = t("themeDark");
  return currentTheme === "dark" ? lightLabel : darkLabel;
}

function updateThemeLabel() {
  const label = themeLabel();
  if (themeToggle) themeToggle.textContent = label;
  if (mobileThemeToggle) mobileThemeToggle.textContent = label;
}

function toggleTheme() {
  currentTheme = currentTheme === "dark" ? "light" : "dark";
  localStorage.setItem("ez_theme", currentTheme);
  applyTheme();
  updateThemeLabel();
}

if (themeToggle) themeToggle.addEventListener("click", toggleTheme);
if (mobileThemeToggle) mobileThemeToggle.addEventListener("click", toggleTheme);
applyTheme();
updateThemeLabel();

function setMobileNavOpen(isOpen) {
  if (!mobileNavOverlay || !mobileNavDrawer) return;
  mobileNavOverlay.classList.toggle("open", isOpen);
  mobileNavDrawer.classList.toggle("open", isOpen);
  document.body.classList.toggle("mobile-nav-open", isOpen);
  if (navMenuBtn) {
    navMenuBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }
}

if (navMenuBtn && mobileNavOverlay && mobileNavDrawer) {
  navMenuBtn.addEventListener("click", () => {
    const isOpen = mobileNavDrawer.classList.contains("open");
    setMobileNavOpen(!isOpen);
  });
  mobileNavOverlay.addEventListener("click", () => setMobileNavOpen(false));
  mobileNavDrawer.querySelectorAll("a, button").forEach((el) => {
    el.addEventListener("click", () => setMobileNavOpen(false));
  });
}

const statusEl = document.getElementById("trackStatus");
const stepsListEl = document.getElementById("stepsList");
  const orderDetailsEl = document.getElementById("orderDetails");
  const orderItemsEl = document.getElementById("orderItems");

function setStatus(msg) {
  statusEl.textContent = msg;
}

function addStep(label, value, state, icon) {
  const card = document.createElement("div");
  card.className = "step-card step-" + state;
  const iconWrap = document.createElement("div");
  iconWrap.className = "step-icon-wrap";
  const img = document.createElement("img");
  img.className = "step-icon";
  img.src = icon;
  img.alt = label;
  img.onerror = () => {
    img.style.display = "none";
    console.warn("Icon failed to load:", icon);
  };
  iconWrap.appendChild(img);
  const title = document.createElement("div");
  title.className = "step-title";
  title.textContent = label;
  const status = document.createElement("div");
  status.className = "step-status";
  status.textContent = value;
  card.appendChild(iconWrap);
  card.appendChild(title);
  card.appendChild(status);
  stepsListEl.appendChild(card);
}

function getOrderId() {
  const params = new URLSearchParams(window.location.search);
  return params.get("order") || params.get("order_id") || params.get("id");
}

async function fetchJson(url, label) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(label + " HTTP " + res.status);
  return res.json();
}

function formatDateValue(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function getLineTotal(item) {
  const quantity = Number(item && item.quantity) > 0 ? Number(item.quantity) : 1;
  const unit = item && item.unitPrice != null
    ? Number(item.unitPrice)
    : (item && item.total != null ? Number(item.total) : 0);
  return (Number.isFinite(unit) ? unit : 0) * quantity;
}

function normalizeOrderStatus(status, paymentStatus) {
  const normalized = String(status || "").trim().toLowerCase();
  const normalizedPayment = String(paymentStatus || "").trim().toLowerCase();

  if (normalized === "paid" || normalized === "confirmed") return "Paid";
  if (normalized === "on going" || normalized === "ongoing" || normalized === "in progress") return "On Going";
  if (normalized === "completed") return "Completed";
  if (normalized === "shipped") return "Shipped";
  if (normalized === "canceled" || normalized === "cancelled") return "Canceled";
  if (normalized === "pending") return normalizedPayment === "paid" ? "Paid" : "On Going";
  return normalizedPayment === "paid" ? "Paid" : "On Going";
}

function getTranslatedStatus(status) {
  if (status === "Paid") return t("trackOrderReceived");
  if (status === "On Going") return t("trackOrderProcessing");
  if (status === "Completed") return t("trackOnTheWay");
  if (status === "Shipped") return t("trackDelivered");
  if (status === "Canceled") return t("trackCanceled");
  return status;
}

function showTrackHelp(notFound) {
  setStatus("");
  orderDetailsEl.innerHTML = "";
  orderItemsEl.innerHTML = "";
  const ar = navLang === "ar";
  const lead = notFound
    ? (ar ? "ما لقينا طلب بهذا الرابط. تأكد إنك فتحت الرابط كامل من الإيميل." : "We could not find an order for this link. Make sure you opened the full link from the email.")
    : (ar ? "افتح رابط التتبع الموجود في الإيميل اللي وصلك بعد الطلب، وراح تشوف حالة ذراعك خطوة بخطوة." : "Open the tracking link from the email you received after ordering to follow your controller step by step.");
  stepsListEl.innerHTML =
    '<div class="track-empty">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg>' +
    '<p>' + lead + ' ' + (ar ? "تحتاج مساعدة؟ تواصل معنا ونخبرك." : "Need help? Contact us and we will tell you.") + '</p>' +
    '<div class="track-empty__actions">' +
    '<a class="is-primary" href="https://wa.me/97333699393" target="_blank" rel="noopener">' + (ar ? "واتساب" : "WhatsApp") + '</a>' +
    '<a href="/contact">' + (ar ? "تواصل معنا" : "Contact us") + '</a>' +
    '</div></div>';
}

async function load() {
  const orderId = getOrderId();
  if (!orderId) {
    showTrackHelp(false);
    return;
  }
  setStatus(t("trackLoadingPrefix") + orderId + " ...");
  stepsListEl.innerHTML = "";
  orderDetailsEl.innerHTML = "";
  orderItemsEl.innerHTML = "";

  try {
    const payload = await fetchJson("/api/trackorder?order=" + encodeURIComponent(orderId), "trackorder");
    const order = payload.order || {};
    const orderNumber = order.orderNumber ? "#" + String(order.orderNumber).padStart(6, "0") : String(order.id || orderId);
    const status = normalizeOrderStatus(order.status, order.paymentStatus);
    const totalBhd = Number(order.total);
    const totalText = Number.isFinite(totalBhd) ? formatEzMoney(totalBhd) : "";

    const details = [
      { label: t("trackOrderIdLabel"), value: orderNumber },
      { label: t("trackStatusLabel"), value: getTranslatedStatus(status) },
      { label: t("trackDateLabel"), value: formatDateValue(order.createdAt) },
      { label: t("trackTotalLabel"), value: totalText }
    ];
    if (order.shipping && order.shipping.trackingNumber) {
      details.push({ label: t("trackTrackingNumberLabel"), value: order.shipping.trackingNumber });
    }
    orderDetailsEl.innerHTML = "";
    details.forEach(d => {
      const item = document.createElement("div");
      item.className = "detail-item";
      const l = document.createElement("div");
      l.className = "detail-label";
      l.textContent = d.label;
      const v = document.createElement("div");
      v.className = "detail-value";
      v.textContent = d.value || "N/A";
      item.appendChild(l);
      item.appendChild(v);
      orderDetailsEl.appendChild(item);
    });
    const carrierUrl = order.shipping && order.shipping.carrierTrackingUrl;
    if (carrierUrl && String(carrierUrl).indexOf("https://") === 0) {
      const ar = navLang === "ar";
      const carrier = (order.shipping && order.shipping.carrierName) || (ar ? "شركة الشحن" : "the carrier");
      const a = document.createElement("a");
      a.className = "track-carrier";
      a.href = carrierUrl;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = (ar ? "تتبّع الشحنة عند " : "Track the parcel with ") + carrier;
      orderDetailsEl.appendChild(a);
    }

    // render line items
    const items = Array.isArray(order.items) ? order.items : [];
    const itemsWrap = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = t("trackSalesOrderTitle");
    itemsWrap.appendChild(title);
    if (!items.length) {
      const empty = document.createElement("div");
      empty.textContent = t("trackNoItems");
      empty.style.opacity = "0.8";
      itemsWrap.appendChild(empty);
    } else {
      items.forEach(li => {
        const row = document.createElement("div");
        row.className = "item-row";
        const name = document.createElement("div");
        name.className = "item-label";
        name.textContent = li.name || "Item";
        const qty = document.createElement("div");
        qty.className = "item-qty";
        qty.textContent = t("trackQtyLabel") + " " + (li.quantity || 0);
        const price = document.createElement("div");
        price.className = "item-price";
        const lineTotal = getLineTotal(li);
        if (Number.isFinite(lineTotal)) {
          price.setAttribute("data-bhd-price", String(lineTotal));
          price.textContent = formatEzMoney(lineTotal);
        } else {
          price.textContent = "";
        }
        row.appendChild(name);
        row.appendChild(qty);
        row.appendChild(price);
        itemsWrap.appendChild(row);
      });
    }
    orderItemsEl.appendChild(itemsWrap);
    const assetBase = window.location.origin;
    const version = "v1";
    const stepIcons = {
      order: assetBase + "/assets/track/order.png?" + version,
      process: assetBase + "/assets/track/process.png?" + version,
      ontheway: assetBase + "/assets/track/ontheway.png?" + version,
      delivered: assetBase + "/assets/track/delivered.png?" + version
    };
    const orderedStatuses = ["Paid", "On Going", "Completed", "Shipped"];
    const statusIcons = {
      "Paid": stepIcons.order,
      "On Going": stepIcons.process,
      "Completed": stepIcons.delivered,
      "Shipped": stepIcons.ontheway
    };
    const activeStatusIndex = orderedStatuses.indexOf(status);
    const stepsData = orderedStatuses.map((stepStatus, idx) => ({
      label: getTranslatedStatus(stepStatus),
      value: "",
      done: status === "Canceled"
        ? (stepStatus === "Paid" && String(order.paymentStatus || "").toLowerCase() === "paid")
        : activeStatusIndex >= idx,
      icon: statusIcons[stepStatus]
    }));
    const doneUntilIndex = status === "Canceled"
      ? (String(order.paymentStatus || "").toLowerCase() === "paid" ? 0 : -1)
      : activeStatusIndex;
    const currentIndex = status !== "Canceled" && activeStatusIndex > 0 ? activeStatusIndex : -1;

    stepsListEl.innerHTML = "";
    stepsData.forEach((step, idx) => {
      const stepState = idx === currentIndex
        ? "current"
        : (idx <= doneUntilIndex ? "done" : "pending");
      addStep(step.label, step.value, stepState, step.icon);
    });

    setStatus(getTranslatedStatus(status));
  } catch (err) {
    console.error(err);
    if (/HTTP 404/.test(String(err && err.message))) showTrackHelp(true);
    else setStatus(t("trackFailedPrefix") + err.message);
  }
}

load();
`;

function TrackOrderPage() {
  useEffect(() => {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = trackScript;
    document.body.appendChild(scriptEl);
    return () => {
      document.body.removeChild(scriptEl);
    };
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: trackMarkup }} />;
}

export default TrackOrderPage;

