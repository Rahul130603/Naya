import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';

// Dedicated Pages (keep HomePage + NotFoundPage eager; lazy-load secondary routes & dashboards)
import HomePage from './pages/HomePage';
import NotFoundPage from './pages/NotFoundPage';
import { CARE_SECTIONS, getCareGuide } from './data/careGuides';
import BookingScheduleModal from './components/BookingScheduleModal';

const ConsultSexologistPage = lazy(() => import('./pages/ConsultSexologistPage'));
const VideoConsultPage = lazy(() => import('./pages/VideoConsultPage'));
const LabTestsPage = lazy(() => import('./pages/LabTestsPage'));
const ProceduresPage = lazy(() => import('./pages/ProceduresPage'));
const WellnessStorePage = lazy(() => import('./pages/WellnessStorePage'));
const ConditionDetailPage = lazy(() => import('./pages/ConditionDetailPage'));
const HealthFeedPage = lazy(() => import('./pages/HealthFeedPage'));
const ArticlePage = lazy(() => import('./pages/ArticlePage'));
const AskDoctorPage = lazy(() => import('./pages/AskDoctorPage'));
const PrivacyStandardsPage = lazy(() => import('./pages/PrivacyStandardsPage'));
const ForSexologistsPage = lazy(() => import('./pages/ForSexologistsPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const PsychiatryPage = lazy(() => import('./pages/PsychiatryPage'));
const RehabilitationPage = lazy(() => import('./pages/RehabilitationPage'));
const CareGuidePage = lazy(() => import('./pages/CareGuidePage'));
const PatientLoginPage = lazy(() => import('./pages/PatientLoginPage'));
const DoctorRegisterPage = lazy(() => import('./pages/DoctorRegisterPage'));
const PatientDashboardPage = lazy(() => import('./pages/PatientDashboardPage'));
const DoctorDashboardPage = lazy(() => import('./pages/DoctorDashboardPage'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'));
const StoreLoginPage = lazy(() => import('./pages/StoreLoginPage'));
const StoreConsoleDashboardPage = lazy(() => import('./pages/StoreConsoleDashboardPage'));

// Modals
import BookingModal from './components/BookingModal';
import VideoConsultModal from './components/VideoConsultModal';
import AppointmentsModal from './components/AppointmentsModal';
import OrderTrackingModal from './components/OrderTrackingModal';
import AuthModal from './components/AuthModal';
import DoctorOnboardingModal from './components/DoctorOnboardingModal';
import FloatingAiChatButton from './components/FloatingAiChatButton';
import MobileTabBar from './components/MobileTabBar';
import { usePageSeo } from './lib/seo';
import WebsiteSessionGuard from './components/WebsiteSessionGuard';
import { logoutSession } from './lib/doctorRegistry';
import { fetchPatientAppointments, normalizeServerAppointment } from './lib/bookingApi';
import { api } from './portal/lib/api';

const PortalApp = lazy(() => import('./portal/PortalApp'));

function WebsiteApp() {
  const location = useLocation();
  usePageSeo(location.pathname);
  const isDashboard = location.pathname.includes('dashboard');
  const hideChrome = isDashboard;
  const isAuthPage = /^\/(login|patient-login|doctor-login|admin-login|store-login|doctor-register|doctor\/register|forgot-password|reset-password|verify-email)/.test(location.pathname);
  const showMobileTabBar = !isDashboard && !isAuthPage;
  const [selectedCity, setSelectedCity] = useState('Chennai');
  const [selectedSpecialty, setSelectedSpecialty] = useState('All');
  const [user, setUser] = useState(null);
  const sessionRevision = useRef(0);
  useEffect(() => {
    let active = true;
    const revision = sessionRevision.current;
    api('/auth/me', { cache: 'no-store' }).then(({ user: account }) => {
      if (!active || sessionRevision.current !== revision) return;
      const verifiedUser = account ? { ...account, role: String(account.role).toLowerCase() } : null;
      setUser(verifiedUser);
      try {
        if (verifiedUser) localStorage.setItem('nayacura_user', JSON.stringify(verifiedUser));
        else localStorage.removeItem('nayacura_user');
      } catch {}
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const handleLoginSuccess = (userData) => {
    sessionRevision.current += 1;
    setUser(userData);
    try {
      localStorage.setItem('nayacura_user', JSON.stringify(userData));
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = () => {
    sessionRevision.current += 1;
    void logoutSession();
    setUser(null);
    try {
      localStorage.removeItem('nayacura_user');
    } catch (e) {
      console.error(e);
    }
  };

  // Appointments state — hydrated from the authenticated server API per patient account.
  const [appointments, setAppointments] = useState([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [appointmentsError, setAppointmentsError] = useState('');
  const refreshAppointments = React.useCallback(async () => {
    if (!user?.id || String(user.role || '').toLowerCase() !== 'patient') {
      setAppointments([]);
      setAppointmentsLoading(false);
      setAppointmentsError('');
      return;
    }
    setAppointmentsLoading(true);
    const result = await fetchPatientAppointments('all');
    setAppointmentsLoading(false);
    if (!result.ok) {
      setAppointmentsError(result.message);
      return;
    }
    setAppointmentsError('');
    setAppointments(result.appointments);
  }, [user?.id, user?.role]);

  useEffect(() => {
    setAppointments([]);
    setAppointmentsError('');
    if (!user?.id || String(user.role || '').toLowerCase() !== 'patient') {
      setAppointmentsLoading(false);
      return;
    }
    void refreshAppointments();
    const onFocus = () => { void refreshAppointments(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user?.id, user?.role, refreshAppointments]);

  // Wellness Store Orders State
  // Store orders start empty and persist per account.
  const [storeOrders, setStoreOrders] = useState([]);
  const [orderSyncError, setOrderSyncError] = useState('');
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [trackingOrderId, setTrackingOrderId] = useState(null);
  useEffect(() => {
    let active = true;
    setStoreOrders([]);
    setOrderSyncError('');
    if (!user?.id) return;
    async function refreshOrders() {
      try {
        const result = await api('/store-orders');
        if (active) { setStoreOrders(result.orders || []); setOrderSyncError(''); }
      } catch { if (active) setOrderSyncError('Could not refresh order status. Please try again.'); }
    }
    refreshOrders();
    const timer = setInterval(refreshOrders, 10000);
    window.addEventListener('focus', refreshOrders);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refreshOrders); };
  }, [user?.id]);
  const handleOpenTracking = (orderId = null) => {
    setTrackingOrderId(orderId);
    setIsTrackingModalOpen(true);
  };
  const handleOrderMedicine = newOrder => setStoreOrders(previous => [newOrder, ...previous.filter(item => item.id !== newOrder.id)]);

  // Modal Triggers
  const [bookingModalDoctor, setBookingModalDoctor] = useState(null);
  const [bookingConsultType, setBookingConsultType] = useState('online');
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [bookingCareGuide, setBookingCareGuide] = useState(null);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);

  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [videoModalDoctor, setVideoModalDoctor] = useState(null);

  const [isAppointmentsModalOpen, setIsAppointmentsModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isDoctorOnboardingOpen, setIsDoctorOnboardingOpen] = useState(false);

  // Handlers
  const handleBookAppointment = (doctor, type = 'online') => {
    const reference = location.pathname === '/consult-sexologist' ? location.state?.careGuide : null;
    const guide = reference ? getCareGuide(reference.section, reference.slug) : null;
    setBookingCareGuide(guide && doctor?.specialty === CARE_SECTIONS[guide.section].specialty ? guide : null);
    setBookingModalDoctor(doctor);
    setBookingConsultType(type || 'online');
    setIsBookingModalOpen(true);
  };

  const handleStartVideoConsult = (doctor = null) => {
    setVideoModalDoctor(doctor);
    setIsVideoModalOpen(true);
  };

  const handleBookingSuccess = (newBooking) => {
    const normalized = normalizeServerAppointment(newBooking) || newBooking;
    if (!normalized?.id) return;
    setAppointments((prev) => [normalized, ...prev.filter((item) => item.id !== normalized.id)]);
    void refreshAppointments();
  };

  const handleTestBooked = (newLabOrder) => {
    setAppointments(prev => [newLabOrder, ...prev]);
  };

  const handleCancelAppointment = (id) => {
    setAppointments(prev => prev.filter(app => app.id !== id));
  };

  // Full-screen dedicated portal routes (Naya AI, password recovery, email verification & legal)
  if (/^\/(ai|forgot-password|reset-password|verify-email|legal)(\/|$)/.test(location.pathname)) {
    const label = location.pathname.startsWith('/ai') ? 'Loading Naya AI…' : 'Loading secure portal…';
    return (
      <Suspense fallback={<div className="min-h-screen grid place-items-center bg-slate-50 font-bold text-[#0B3B82]">{label}</div>}>
        <PortalApp />
      </Suspense>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col bg-slate-50 font-sans selection:bg-brand-green/20 selection:text-brand-green-dark ${showMobileTabBar ? 'pb-16 md:pb-0' : ''}`}>
      {/* Global Navigation - hidden on all dashboard portals */}
      {!isDashboard && (
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-[#0B3B82] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Skip to main content
        </a>
      )}
      {!hideChrome && (
        <Navbar
          selectedCity={selectedCity}
          setSelectedCity={setSelectedCity}
          onOpenBookingModal={() => setIsScheduleModalOpen(true)}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onOpenDoctorOnboarding={() => setIsDoctorOnboardingOpen(true)}
          onOpenAppointmentsModal={() => setIsAppointmentsModalOpen(true)}
          user={user}
          onLogout={handleLogout}
        />
      )}

      {/* Dedicated Route Pages (Practo Style Navigation) */}
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <Suspense
          fallback={
            <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-slate-500" role="status" aria-live="polite">
              <div className="h-7 w-7 animate-spin rounded-full border-3 border-blue-100 border-t-[#16A34A]" aria-hidden="true" />
              <span className="text-xs font-semibold">Loading…</span>
            </div>
          }
        >
        <Routes>
          <Route 
            path="/" 
            element={
              <HomePage
                selectedCity={selectedCity}
                onOpenBookingSchedule={() => setIsScheduleModalOpen(true)}
                onBookAppointment={handleBookAppointment}
                onStartVideoConsult={handleStartVideoConsult}
              />
            } 
          />

          <Route 
            path="/consult-sexologist" 
            element={
              <ConsultSexologistPage
                selectedCity={selectedCity}
                selectedSpecialty={selectedSpecialty}
                setSelectedSpecialty={setSelectedSpecialty}
                onBookAppointment={handleBookAppointment}
                onStartVideoConsult={handleStartVideoConsult}
              />
            } 
          />

          <Route 
            path="/video-consult" 
            element={
              <VideoConsultPage
                selectedCity={selectedCity}
                selectedSpecialty={selectedSpecialty}
                setSelectedSpecialty={setSelectedSpecialty}
                onBookAppointment={handleBookAppointment}
                onStartVideoConsult={handleStartVideoConsult}
              />
            } 
          />

          <Route 
            path="/lab-tests" 
            element={
              <LabTestsPage
                selectedCity={selectedCity}
                onTestBooked={handleTestBooked}
              />
            } 
          />

          <Route 
            path="/intimate-procedures" 
            element={<ProceduresPage selectedCity={selectedCity} />} 
          />

          <Route 
            path="/wellness-store" 
            element={
              <WellnessStorePage 
                onOpenLogin={() => setIsAuthModalOpen(true)}
                onOrderMedicine={handleOrderMedicine}
                storeOrders={storeOrders}
                onOpenTracking={handleOpenTracking}
                user={user}
              />
            } 
          />

          {/* In-depth Condition Guides (e.g. /condition/erectile-dysfunction, /condition/vaginismus) */}
          <Route 
            path="/condition/:slug" 
            element={
              <ConditionDetailPage
                onBookAppointment={handleBookAppointment}
                onStartVideoConsult={handleStartVideoConsult}
              />
            } 
          />

          <Route path="/health-feed" element={<HealthFeedPage />} />
          <Route
            path="/health-feed/:slug"
            element={<ArticlePage onBookAppointment={handleBookAppointment} />}
          />
          <Route path="/ask-doctor" element={<AskDoctorPage user={user} />} />
          <Route
            path="/psychiatry"
            element={
              <PsychiatryPage
                selectedCity={selectedCity}
                onStartVideoConsult={handleStartVideoConsult}
                onSelectSpecialty={setSelectedSpecialty}
              />
            }
          />
          <Route
            path="/rehabilitation"
            element={
              <RehabilitationPage
                selectedCity={selectedCity}
                onStartVideoConsult={handleStartVideoConsult}
                onSelectSpecialty={setSelectedSpecialty}
              />
            }
          />
          <Route path="/rehabilitation/:slug" element={<CareGuidePage section="rehabilitation" onSelectSpecialty={setSelectedSpecialty} />} />
          <Route path="/psychiatry/:slug" element={<CareGuidePage section="psychiatry" onSelectSpecialty={setSelectedSpecialty} />} />
          <Route path="/privacy-standards" element={<PrivacyStandardsPage />} />
          <Route path="/for-sexologists" element={<ForSexologistsPage onOpenDoctorOnboarding={() => setIsDoctorOnboardingOpen(true)} />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route 
            path="/login" 
            element={
              <PatientLoginPage 
                onLoginSuccess={handleLoginSuccess}
                currentUser={user}
                onLogout={handleLogout}
              />
            } 
          />
          <Route 
            path="/patient-login" 
            element={
              <PatientLoginPage 
                onLoginSuccess={handleLoginSuccess}
                currentUser={user}
                onLogout={handleLogout}
              />
            } 
          />
          <Route 
            path="/doctor-login" 
            element={
              <PatientLoginPage 
                initialRole="doctor"
                onLoginSuccess={handleLoginSuccess}
                currentUser={user}
                onLogout={handleLogout}
              />
            } 
          />
          <Route
            path="/doctor-register"
            element={<DoctorRegisterPage />}
          />
          <Route
            path="/doctor/register"
            element={<DoctorRegisterPage />}
          />
          <Route path="/doctor/login" element={<Navigate to="/doctor-login" replace />} />
          <Route path="/admin/login" element={<Navigate to="/admin-login" replace />} />
          <Route 
            path="/admin-login" 
            element={
              <PatientLoginPage 
                initialRole="admin"
                onLoginSuccess={handleLoginSuccess}
                currentUser={user}
                onLogout={handleLogout}
              />
            } 
          />
          <Route 
            path="/patient-dashboard" 
            element={
              <WebsiteSessionGuard role="patient">
                <PatientDashboardPage
                  user={user}
                  onLogout={handleLogout}
                  appointments={appointments}
                  appointmentsLoading={appointmentsLoading}
                  appointmentsError={appointmentsError}
                  onRefreshAppointments={refreshAppointments}
                  storeOrders={storeOrders}
                  onOpenTracking={handleOpenTracking}
                  onStartVideoConsult={handleStartVideoConsult}
                  onOpenBookingSchedule={() => setIsScheduleModalOpen(true)}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route 
            path="/patient-dashboard/:section" 
            element={
              <WebsiteSessionGuard role="patient">
                <PatientDashboardPage
                  user={user}
                  onLogout={handleLogout}
                  appointments={appointments}
                  appointmentsLoading={appointmentsLoading}
                  appointmentsError={appointmentsError}
                  onRefreshAppointments={refreshAppointments}
                  storeOrders={storeOrders}
                  onOpenTracking={handleOpenTracking}
                  onStartVideoConsult={handleStartVideoConsult}
                  onOpenBookingSchedule={() => setIsScheduleModalOpen(true)}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route 
            path="/doctor-dashboard" 
            element={
              <WebsiteSessionGuard role="doctor">
                <DoctorDashboardPage
                  user={user}
                  onLogout={handleLogout}
                  onUpdateUser={handleLoginSuccess}
                  onStartVideoConsult={handleStartVideoConsult}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route 
            path="/doctor-dashboard/:section" 
            element={
              <WebsiteSessionGuard role="doctor">
                <DoctorDashboardPage
                  user={user}
                  onLogout={handleLogout}
                  onUpdateUser={handleLoginSuccess}
                  onStartVideoConsult={handleStartVideoConsult}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route
            path="/store-login"
            element={
              <PatientLoginPage
                initialRole="store"
                onLoginSuccess={handleLoginSuccess}
                currentUser={user}
                onLogout={handleLogout}
              />
            }
          />
          <Route
            path="/store-dashboard"
            element={
              <WebsiteSessionGuard role="store_manager">
                <StoreConsoleDashboardPage
                  user={user}
                  onLogout={handleLogout}
                />
              </WebsiteSessionGuard>
            }
          />
          <Route 
            path="/admin-dashboard" 
            element={
              <WebsiteSessionGuard role="admin">
                <AdminDashboardPage
                  user={user}
                  onLogout={handleLogout}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route 
            path="/admin-dashboard/:section" 
            element={
              <WebsiteSessionGuard role="admin">
                <AdminDashboardPage
                  user={user}
                  onLogout={handleLogout}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route 
            path="/dashboard" 
            element={
              <WebsiteSessionGuard role="patient">
                <PatientDashboardPage
                  user={user}
                  onLogout={handleLogout}
                  appointments={appointments}
                  appointmentsLoading={appointmentsLoading}
                  appointmentsError={appointmentsError}
                  onRefreshAppointments={refreshAppointments}
                  storeOrders={storeOrders}
                  onOpenTracking={handleOpenTracking}
                  onStartVideoConsult={handleStartVideoConsult}
                  onOpenBookingSchedule={() => setIsScheduleModalOpen(true)}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route 
            path="/dashboard/:section" 
            element={
              <WebsiteSessionGuard role="patient">
                <PatientDashboardPage
                  user={user}
                  onLogout={handleLogout}
                  appointments={appointments}
                  appointmentsLoading={appointmentsLoading}
                  appointmentsError={appointmentsError}
                  onRefreshAppointments={refreshAppointments}
                  storeOrders={storeOrders}
                  onOpenTracking={handleOpenTracking}
                  onStartVideoConsult={handleStartVideoConsult}
                  onOpenBookingSchedule={() => setIsScheduleModalOpen(true)}
                />
              </WebsiteSessionGuard>
            } 
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
      </main>

      {/* Footer with full page links */}
      {!hideChrome && !isAuthPage && <Footer onOpenDoctorOnboarding={() => setIsDoctorOnboardingOpen(true)} />}

      {showMobileTabBar && <MobileTabBar user={user} onBook={() => setIsScheduleModalOpen(true)} />}

      {/* Global Interactive Modals */}
      {isScheduleModalOpen && (
        <BookingScheduleModal onClose={() => setIsScheduleModalOpen(false)} onBookingSuccess={handleBookingSuccess} />
      )}
      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => setIsBookingModalOpen(false)}
        doctor={bookingModalDoctor}
        careGuideTitle={bookingCareGuide?.title}
        consultationType={bookingConsultType}
        onBookingSuccess={handleBookingSuccess}
      />

      <VideoConsultModal
        isOpen={isVideoModalOpen}
        onClose={() => setIsVideoModalOpen(false)}
        preselectedDoctor={videoModalDoctor}
      />

      <AppointmentsModal
        isOpen={isAppointmentsModalOpen}
        onClose={() => setIsAppointmentsModalOpen(false)}
        appointments={appointments}
        onCancelAppointment={handleCancelAppointment}
        storeOrders={storeOrders}
        onTrackOrder={handleOpenTracking}
      />

      <OrderTrackingModal
        isOpen={isTrackingModalOpen}
        onClose={() => setIsTrackingModalOpen(false)}
        orders={storeOrders}
        syncError={orderSyncError}
        initialOrderId={trackingOrderId}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      <DoctorOnboardingModal
        isOpen={isDoctorOnboardingOpen}
        onClose={() => setIsDoctorOnboardingOpen(false)}
      />

      {/* Global Floating Naya AI Companion Launcher */}
      {!hideChrome && <FloatingAiChatButton />}

    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <WebsiteApp />
    </BrowserRouter>
  );
}
