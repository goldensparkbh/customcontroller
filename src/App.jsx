import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';

import Navbar from './components/Navbar.jsx';
import SiteFooter from './components/SiteFooter.jsx';
import { LangProvider, useLang } from './context/LangContext.jsx';
import LoadingState from './components/LoadingState.jsx';
import RouteSeo from './components/RouteSeo.jsx';
import MaintenanceGate from './components/MaintenanceGate.jsx';
import { CurrencyProvider } from './context/CurrencyContext.jsx';
import { CheckoutCountryProvider } from './context/CheckoutCountryContext.jsx';

// Lazy-load heavy pages to reduce initial JS memory footprint.
const HomePage = lazy(() => import('./pages/Home.jsx'));
const ConfiguratorPage = lazy(() => import('./pages/Configurator.jsx'));
const CollectorsPage = lazy(() => import('./pages/Collectors.jsx'));
const ArtistsPage = lazy(() => import('./pages/Artists.jsx'));
const ArtistDetailPage = lazy(() => import('./pages/ArtistDetail.jsx'));
const ContactPage = lazy(() => import('./pages/Contact.jsx'));
const CartPage = lazy(() => import('./pages/Cart.jsx'));
const CheckoutPage = lazy(() => import('./pages/Checkout.jsx'));
const PaymentPage = lazy(() => import('./pages/Payment.jsx'));
const ConfirmationPage = lazy(() => import('./pages/Confirmation.jsx'));
const PaymentSuccessPage = lazy(() => import('./pages/PaymentSuccess.jsx'));
const PaymentFailedPage = lazy(() => import('./pages/PaymentFailed.jsx'));
const OrderSuccessPage = lazy(() => import('./pages/OrderSuccess.jsx'));
const OrderSummaryPage = lazy(() => import('./pages/OrderSummary.jsx'));
const TrackOrderPage = lazy(() => import('./pages/TrackOrder.jsx'));
const POSPage = lazy(() => import('./pages/POS.jsx'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy.jsx'));
const TermsConditions = lazy(() => import('./pages/TermsConditions.jsx'));
const ReturnPolicy = lazy(() => import('./pages/ReturnPolicy.jsx'));
import { adminMe } from './services/backendApi.js';
import { gtagPageView, metaPageView } from './analytics.js';

const AdminLogin = lazy(() => import('./pages/admin/AdminLogin.jsx'));
const AdminPage = lazy(() => import('./pages/Admin.jsx'));

// Protected Route Component
const ProtectedRoute = ({ children }) => {
  const [user, setUser] = React.useState(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const j = await adminMe();
        if (!alive) return;
        setUser(j && j.ok && j.email ? { email: j.email } : null);
      } catch {
        if (alive) setUser(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading) return <LoadingState message="Loading admin..." fullScreen />;
  if (!user) return <Navigate to="/admin/login" replace />;

  return children;
};

function PageFallback() {
  return <div className="cc-loader" role="status" aria-label="Loading"><div className="cc-loader__ring" /></div>;
}

function App() {
  return (
    <LangProvider>
      <AppShell />
    </LangProvider>
  );
}

function AppShell() {
  const location = useLocation();
  const { lang } = useLang();
  const hideNavbarOn = ['/pos'];
  const shouldHideNavbar = hideNavbarOn.includes(location.pathname) || location.pathname.startsWith('/admin');
  const isConfigurator = location.pathname.startsWith('/configurator') || location.pathname === '/local';
  const showFooter = !shouldHideNavbar && !isConfigurator;

  React.useEffect(() => {
    document.body.classList.toggle('cc-site', !shouldHideNavbar);
    return () => document.body.classList.remove('cc-site');
  }, [shouldHideNavbar]);

  React.useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  React.useEffect(() => {
    document.body.classList.toggle('theme-light', localStorage.getItem('ez_theme') === 'light');
    document.body.classList.remove('theme-dark');
  }, []);

  const lastTrackedPage = React.useRef(`${location.pathname}${location.search}`);
  React.useEffect(() => {
    const page = `${location.pathname}${location.search}`;
    if (lastTrackedPage.current === page) return;
    lastTrackedPage.current = page;
    gtagPageView(location.pathname, location.search);
    metaPageView();
  }, [location.pathname, location.search]);

  return (
    <CurrencyProvider>
    <CheckoutCountryProvider>
    <MaintenanceGate>
      <RouteSeo />
      {!shouldHideNavbar && <Navbar />}
      <main id="cc-main" key={lang}>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/collectors" element={<CollectorsPage />} />
          <Route path="/artists" element={<ArtistsPage />} />
          <Route path="/artists/:artistId" element={<ArtistDetailPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/configurator" element={<ConfiguratorPage />} />
          <Route path="/configurator/own-controller" element={<ConfiguratorPage />} />
          <Route path="/local" element={<ConfiguratorPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/payment" element={<PaymentPage />} />
          <Route path="/payment/confirmation" element={<ConfirmationPage />} />
          <Route path="/payment/success" element={<PaymentSuccessPage />} />
          <Route path="/payment/failed" element={<PaymentFailedPage />} />
          <Route path="/order-success" element={<OrderSuccessPage />} />
          <Route path="/order-summary" element={<OrderSummaryPage />} />
          <Route path="/trackorder" element={<TrackOrderPage />} />
          <Route path="/pos" element={
            <ProtectedRoute>
              <POSPage />
            </ProtectedRoute>
          } />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsConditions />} />
          <Route path="/returns" element={<ReturnPolicy />} />
          
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={
            <ProtectedRoute>
              <AdminPage />
            </ProtectedRoute>
          } />

          <Route path="*" element={<Navigate to="/" replace />} />

        </Routes>
      </Suspense>
      </main>
      {showFooter && <SiteFooter />}
    </MaintenanceGate>
    </CheckoutCountryProvider>
    </CurrencyProvider>
  );
}

export default App;
