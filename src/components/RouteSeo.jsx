import { useLocation } from 'react-router-dom';
import { useLang } from '../context/LangContext.jsx';
import { useSeo } from '../lib/seo.js';

/*
 * Title, description and robots for the pages that do not set their own.
 * Home, the configurator and the artist detail page call useSeo themselves
 * (they add structured data), so they are skipped here.
 */
const OWN_SEO = [/^\/$/, /^\/configurator/, /^\/local$/, /^\/artists\/.+/];
const PRIVATE = [/^\/admin/, /^\/pos/, /^\/cart/, /^\/checkout/, /^\/payment/, /^\/order-/];

const PAGES = {
  '/artists': {
    ar: ['أذرع جاهزة', 'تصاميم أذرع PS5 جاهزة من فنانين، مجمّعة يدوياً في البحرين وجاهزة للطلب.'],
    en: ['Ready controllers', 'Ready-made designer PS5 controllers, hand-assembled in Bahrain and ready to order.'],
  },
  '/collectors': {
    ar: ['للمقتنين', 'إصدارات أذرع PS5 خاصة ومحدودة للمقتنين من Custom Controller.'],
    en: ['Collectors', 'Special and limited PS5 controller editions for collectors from Custom Controller.'],
  },
  '/contact': {
    ar: ['تواصل معنا', 'تواصل مع Custom Controller في البحرين: واتساب، إنستغرام والبريد الإلكتروني.'],
    en: ['Contact', 'Get in touch with Custom Controller in Bahrain: WhatsApp, Instagram and email.'],
  },
  '/trackorder': {
    ar: ['تتبع طلبك', 'تابع حالة طلب ذراع PS5 المخصصة من لحظة التجميع إلى التوصيل.'],
    en: ['Track your order', 'Follow your custom PS5 controller order from assembly to delivery.'],
  },
  '/terms': {
    ar: ['الشروط والأحكام', 'الشروط والأحكام وسياسة الدفع لمتجر Custom Controller.'],
    en: ['Terms & Conditions', 'Terms, conditions and payment policy of the Custom Controller store.'],
  },
  '/privacy': {
    ar: ['سياسة الخصوصية', 'كيف تجمع Custom Controller بياناتك وتستخدمها وتحميها.'],
    en: ['Privacy Policy', 'How Custom Controller collects, uses and protects your data.'],
  },
  '/returns': {
    ar: ['سياسة الإرجاع', 'سياسة الإرجاع والاستبدال والضمان لأذرع PS5 المخصصة.'],
    en: ['Return Policy', 'Returns, exchanges and warranty for custom PS5 controllers.'],
  },
};

export default function RouteSeo() {
  const { pathname } = useLocation();
  const { lang } = useLang();
  const path = pathname.replace(/\/+$/, '') || '/';
  const skip = OWN_SEO.some((re) => re.test(path));
  const entry = PAGES[path]?.[lang === 'en' ? 'en' : 'ar'];
  const noindex = PRIVATE.some((re) => re.test(path));

  useSeo(
    skip ? null : { title: entry?.[0], description: entry?.[1], path, noindex },
    [path, lang, skip],
  );
  return null;
}
