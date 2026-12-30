import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  GENERIC_LOGIN_ERROR,
  HELLO_EMAIL,
  loginDoctorAccount,
  loginPatientAccount,
  loginAdminConsole,
  verifyAdminMfa,
} from '../lib/doctorRegistry';
import { api } from '../portal/lib/api';
import { evaluatePasswordStrength } from '../lib/passwordStrength';
import { 
  Lock, 
  LockKeyhole, 
  Mail, 
  User,
  ArrowRight, 
  Sparkles, 
  ShieldCheck, 
  CheckCircle2, 
  Eye, 
  EyeOff, 
  ChevronRight, 
  AlertCircle, 
  RefreshCw, 
  UserCheck, 
  Package, 
  Boxes,
  Stethoscope, 
  LogOut,
  FileText,
  Server,
  Award
} from 'lucide-react';

export default function PatientLoginPage({ onLoginSuccess, currentUser, onLogout, initialRole }) {
  const navigate = useNavigate();
  const location = useLocation();

  // Role: 'patient' | 'doctor' | 'admin' | 'store'
  const [selectedRole, setSelectedRole] = useState(() => {
    if (initialRole) return initialRole;
    if (location.pathname.includes('doctor')) return 'doctor';
    if (location.pathname.includes('admin')) return 'admin';
    if (location.pathname.includes('store')) return 'store';
    return 'patient';
  });

  // Patient mode: 'login' | 'register' (Email-only, no phone number required)
  const [patientAuthMode, setPatientAuthMode] = useState('login');
  const [patientName, setPatientName] = useState('');

  // Email Flow State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [emailError, setEmailError] = useState('');

  // General Loading & Feedback State
  const [isLoading, setIsLoading] = useState(false);
  const [loginSuccessMessage, setLoginSuccessMessage] = useState(null);
  const [registrationConsent, setRegistrationConsent] = useState(false);
  const [mfaState, setMfaState] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  useEffect(() => { setMfaState(null); setMfaCode(''); }, [selectedRole]);

  // Update role if pathname changes
  useEffect(() => {
    if (location.pathname.includes('doctor')) setSelectedRole('doctor');
    else if (location.pathname.includes('admin')) setSelectedRole('admin');
    else if (location.pathname.includes('store')) setSelectedRole('store');
  }, [location.pathname]);

  // Role details configuration
  const roleConfigs = {
    patient: {
      badge: '100% Confidential Patient Sign In',
      badgeIcon: Lock,
      badgeColor: 'text-[#0B3B82] bg-emerald-50 border-emerald-200',
      title: 'Welcome to Nayacura',
      subtitle: 'Sign in to access your confidential doctor appointments, certified prescriptions, lab reports, and discreet orders.',
      redirectPath: '/patient-dashboard',
      rightBadge: 'Your Private Space, Your Control',
      rightTitle: 'Why Create a Private Patient Account?',
      rightSubtitle: 'Designed from the ground up for compassionate, stigma-free sexual health & intimate wellness care in India.'
    },
    doctor: {
      badge: 'Verified Clinician & Medical Specialist Access',
      badgeIcon: Stethoscope,
      badgeColor: 'text-purple-800 bg-purple-50 border-purple-200',
      title: 'Clinician Consultation Portal',
      subtitle: 'Sign in to your private clinician suite. Access today’s patient queue, encrypted HD video rooms, and E-Prescription stamping.',
      redirectPath: '/doctor-dashboard',
      rightBadge: 'MCI & NMC Verified Practice',
      rightTitle: 'Nayacura Clinician Telehealth Suite',
      rightSubtitle: 'High-definition encrypted video teleconsultations, electronic health records (EHR), and automated digital prescription signing.'
    },
    admin: {
      badge: 'Platform Administration & Operations',
      badgeIcon: ShieldCheck,
      badgeColor: 'text-blue-900 bg-blue-50 border-blue-200',
      title: 'Administration Console',
      subtitle: 'Least-privilege operational access for doctor credentialing, plain-box courier dispatch, and platform security auditing.',
      redirectPath: '/admin-dashboard',
      rightBadge: 'HIPAA & ISO 27001 Audited',
      rightTitle: 'Operations & Compliance Engine',
      rightSubtitle: 'Oversee verified clinician onboarding, live courier AWB dispatch, tamper-proof packaging logs, and end-to-end data encryption.'
    },
    store: {
      badge: 'Authorized Store Console Staff',
      badgeIcon: Boxes,
      badgeColor: 'text-[#15803D] bg-emerald-50 border-emerald-200',
      title: 'Store Console Sign In',
      subtitle: 'Sign in with your Admin-issued staff credentials to manage Wellness Store products, stock availability, and order fulfillment.',
      redirectPath: '/store-dashboard',
      rightBadge: 'Dedicated Store Operations',
      rightTitle: 'Wellness Store Operations Hub',
      rightSubtitle: 'Keep catalog stock accurate and fulfill plain-box orders quickly — completely separated from patient medical records.'
    }
  };

  const currentConfig = roleConfigs[selectedRole];
  const passwordStrength = evaluatePasswordStrength(password);
  const strengthToneStyles = {
    slate: { bar: 'bg-slate-200', text: 'text-slate-500' },
    rose: { bar: 'bg-rose-500', text: 'text-rose-600' },
    amber: { bar: 'bg-amber-500', text: 'text-amber-700' },
    blue: { bar: 'bg-blue-600', text: 'text-blue-700' },
    emerald: { bar: 'bg-[#16A34A]', text: 'text-[#15803D]' },
  }[passwordStrength.tone];
  const forgotPasswordPath =
    selectedRole === 'doctor'
      ? '/forgot-password?portal=doctor'
      : selectedRole === 'admin'
        ? '/forgot-password?portal=admin'
        : '/forgot-password';
  const handlePasswordKeyEvent = (event) => {
    if (typeof event.getModifierState === 'function') {
      setCapsLockOn(event.getModifierState('CapsLock'));
    }
  };

  const handlePatientRegister = async event => {
    event.preventDefault();
    if (isLoading) return;
    setEmailError('');
    setIsLoading(true);
    try {
      const data = await api('/auth/register', { method: 'POST', body: {
        name: patientName.trim(), email: email.trim(), password,
        ageConfirmed: registrationConsent, consent: registrationConsent,
      } });
      if (!data?.user) throw new Error('Your account could not be confirmed. Please try again.');
      onLoginSuccess?.({ ...data.user, role: 'patient' });
      setLoginSuccessMessage('Your account has been created. Redirecting to your dashboard…');
      setTimeout(() => navigate('/patient-dashboard'), 900);
    } catch (error) {
      setEmailError(error.message || 'Could not create your account.');
    } finally {
      setIsLoading(false);
    }
  };
  const completeLogin = (userObj, redirectTo) => {
    if (onLoginSuccess) onLoginSuccess(userObj);
    setLoginSuccessMessage(`Signed in securely as ${userObj.name}! Redirecting...`);
    setTimeout(() => navigate(redirectTo), 900);
  };


  // Handle Email & Password Login
  const handleEmailLogin = async (e) => {
    e?.preventDefault();
    setEmailError('');
    const isDoctorIdentifier = selectedRole === 'doctor';
    if (!email || (!email.includes('@') && !isDoctorIdentifier)) {
      setEmailError('Please enter a valid email address or your Doctor ID.');
      return;
    }
    if (!password || password.length < 6) {
      setEmailError('Password must be at least 6 characters.');
      return;
    }

    setIsLoading(true);

    if (selectedRole === 'patient') {
      const result = await loginPatientAccount(email, password);
      setIsLoading(false);
      if (result.status === 'ok' && result.user) {
        completeLogin(result.user, '/patient-dashboard');
        return;
      }
      setEmailError(result.message || GENERIC_LOGIN_ERROR);
      return;
    }

    if (selectedRole === 'doctor') {
      const result = await loginDoctorAccount(email, password);
      setIsLoading(false);
      if (result.status === 'ok' && result.account) {
        const account = result.account;
        const userObj = {
          name: account.name,
          email: account.email,
          regNo: account.regNo,
          council: account.council,
          specialty: account.specialty,
          qualifications: account.qualifications,
          experience: account.experience,
          languages: account.languages,
          role: 'doctor',
          id: account.id,
          city: account.city,
          clinic: account.clinicName || account.clinic || 'Nayacura Partner Clinic',
          phone: account.phone || '',
          about: account.about || '',
          videoFee: account.videoFee,
          photoUrl: account.photoUrl || '',
        };
        completeLogin(userObj, '/doctor-dashboard');
        return;
      }
      setEmailError(result.message || GENERIC_LOGIN_ERROR);
      return;
    }

    if (selectedRole === 'store') {
      try {
        const result = await api('/auth/login', {
          method: 'POST',
          body: { email: email.trim().toLowerCase(), password, role: 'STORE_MANAGER' },
        });
        setIsLoading(false);
        completeLogin(
          { ...result.user, role: String(result.user?.role || 'store_manager').toLowerCase() },
          '/store-dashboard',
        );
        return;
      } catch (err) {
        setIsLoading(false);
        setEmailError(err?.message || GENERIC_LOGIN_ERROR);
        return;
      }
    }

    const adminResult = await loginAdminConsole({
      email,
      password,
    });
    setIsLoading(false);
    if (adminResult.status === 'mfa_required') {
      setMfaState(adminResult);
      setPassword('');
      return;
    }
    if (adminResult.status === 'ok' && adminResult.user) {
      completeLogin(
        {
          ...adminResult.user,
          role: 'admin',
          accessLevel: 'SuperAdmin',
        },
        '/admin-dashboard',
      );
      return;
    }
    setEmailError(adminResult.message || GENERIC_LOGIN_ERROR);
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-slate-50 py-10 sm:py-14 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Ambient Brand Glow Effects */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[350px] bg-gradient-to-b from-emerald-100/50 via-blue-50/20 to-transparent blur-3xl pointer-events-none -z-10" />

      <div className="max-w-6xl mx-auto">
        {/* Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-6">
          <Link to="/" className="hover:text-[#0B3B82] transition-colors">Home</Link>
          <ChevronRight className="h-3 w-3 text-slate-400" />
          <span className="text-[#0B3B82] font-bold capitalize">{selectedRole} Sign In</span>
        </nav>

        {/* ROLE SELECTOR TABS (Patient | Doctor | Admin | Store Console) */}
        <div className="flex justify-center mb-8">
          <div className="inline-flex p-1.5 rounded-2xl bg-slate-200/80 border border-slate-300/70 shadow-xs max-w-xl w-full">
            <button
              type="button"
              onClick={() => { setSelectedRole('patient'); setEmailError(''); setLoginSuccessMessage(null); }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                selectedRole === 'patient'
                  ? 'bg-white text-[#0B3B82] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B3B82]'
              }`}
            >
              <UserCheck className="h-4 w-4 text-[#16A34A]" />
              <span>Patient</span>
            </button>

            <button
              type="button"
              onClick={() => { setSelectedRole('doctor'); setEmailError(''); setLoginSuccessMessage(null); }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                selectedRole === 'doctor'
                  ? 'bg-white text-[#0B3B82] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B3B82]'
              }`}
            >
              <Stethoscope className="h-4 w-4 text-purple-600" />
              <span>Doctor</span>
            </button>

            <button
              type="button"
              onClick={() => { setSelectedRole('admin'); setEmailError(''); setLoginSuccessMessage(null); }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                selectedRole === 'admin'
                  ? 'bg-white text-[#0B3B82] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B3B82]'
              }`}
            >
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              <span>Admin</span>
            </button>

            <button
              type="button"
              onClick={() => { setSelectedRole('store'); setEmailError(''); setLoginSuccessMessage(null); }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                selectedRole === 'store'
                  ? 'bg-white text-[#0B3B82] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B3B82]'
              }`}
            >
              <Boxes className="h-4 w-4 text-[#16A34A]" />
              <span>Store Console</span>
            </button>
          </div>
        </div>

        {/* If Already Logged In */}
        {currentUser ? (
          <div className="max-w-xl mx-auto rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-lg shadow-emerald-950/5">
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 text-[#16A34A] flex items-center justify-center mb-4">
              <UserCheck className="h-8 w-8" />
            </div>
            <h2 className="text-2xl font-extrabold text-[#0B3B82]">You are signed in!</h2>
            <p className="mt-2 text-sm text-slate-600">
              Logged in as <strong className="text-[#0B3B82]">{currentUser.name}</strong> ({currentUser.role?.toUpperCase()}).
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <Link 
                to={currentUser.role === 'doctor' ? '/doctor-dashboard' : currentUser.role === 'admin' ? '/admin-dashboard' : currentUser.role === 'store_manager' ? '/store-dashboard' : '/patient-dashboard'} 
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0B3B82] px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#072658] transition"
              >
                Go to {currentUser.role === 'doctor' ? 'Doctor' : currentUser.role === 'admin' ? 'Admin' : currentUser.role === 'store_manager' ? 'Store Console' : 'Patient'} Dashboard →
              </Link>
              <button 
                type="button" 
                onClick={onLogout}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 hover:text-red-600 transition"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
          </div>
        ) : (
          /* Main 2-Column Split Layout */
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            
            {/* Left Column: Role Sign In Form (7 Cols) */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-200/50 overflow-hidden relative">
              {/* Brand Accent Top Stripe */}
              <div className={`h-1.5 w-full bg-gradient-to-r ${
                selectedRole === 'doctor' ? 'from-[#0B3B82] via-purple-600 to-[#16A34A]' :
                selectedRole === 'admin' ? 'from-blue-700 via-indigo-600 to-[#0B3B82]' :
                selectedRole === 'store' ? 'from-[#16A34A] via-emerald-500 to-[#0B3B82]' :
                'from-[#0B3B82] via-[#16A34A] to-[#0B3B82]'
              }`} />

              <div className="p-7 sm:p-10">
                {/* Role Badge */}
                <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-bold uppercase tracking-wider mb-5 ${currentConfig.badgeColor}`}>
                  <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse" />
                  <currentConfig.badgeIcon className="h-3.5 w-3.5" />
                  <span>{currentConfig.badge}</span>
                </div>

                {/* Heading */}
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B3B82] tracking-tight">
                  {currentConfig.title}
                </h1>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {currentConfig.subtitle}
                </p>

                {/* Success Notification */}
                {loginSuccessMessage && (
                  <div className="mt-5 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold space-y-2 animate-fade-in">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
                      <span>{loginSuccessMessage}</span>
                    </div>

                  </div>
                )}

                {/* Email-Only Mode Tabs for Patient (Sign In vs Create Account) */}
                {selectedRole === 'patient' ? (
                  <div className="mt-7 flex rounded-2xl bg-slate-100 p-1.5 border border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => { setPatientAuthMode('login'); setEmailError(''); }}
                      className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                        patientAuthMode === 'login'
                          ? 'bg-white text-[#0B3B82] shadow-sm border border-slate-200/60'
                          : 'text-slate-600 hover:text-[#0B3B82]'
                      }`}
                    >
                      <Mail className={`h-4 w-4 ${patientAuthMode === 'login' ? 'text-[#16A34A]' : 'text-slate-400'}`} />
                      <span>Sign In (Email)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setPatientAuthMode('register'); setEmailError(''); }}
                      className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                        patientAuthMode === 'register'
                          ? 'bg-white text-[#0B3B82] shadow-sm border border-slate-200/60'
                          : 'text-slate-600 hover:text-[#0B3B82]'
                      }`}
                    >
                      <UserCheck className={`h-4 w-4 ${patientAuthMode === 'register' ? 'text-[#16A34A]' : 'text-slate-400'}`} />
                      <span>Register with Email</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-6 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-2.5 text-xs font-bold text-[#0B3B82] flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#16A34A]" />
                    <span>Sign in with the email and password from your approval mail</span>
                  </div>
                )}

                {/* Form Body */}
                <div className="mt-6">
                  {mfaState ? (
                    <form onSubmit={async event => {
                      event.preventDefault();
                      setIsLoading(true);
                      setEmailError('');
                      try {
                        const result = await verifyAdminMfa({ challenge: mfaState.challenge, code: mfaCode.trim() });
                        if (result.status !== 'ok') throw new Error(result.message);
                        setMfaState(null);
                        setMfaCode('');
                        completeLogin({ ...result.user, role: 'admin' }, '/admin-dashboard');
                      } catch (error) { setEmailError(error.message || 'Verification failed.'); }
                      finally { setIsLoading(false); }
                    }} className="space-y-4">
                      <p className="text-sm text-slate-700">Enter the code from your authenticator app.</p>
                      {mfaState.enrollmentRequired && mfaState.enrollment && (
                        <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
                          <p>Add this account to your authenticator app using this setup key:</p>
                          <code className="break-all">{mfaState.enrollment.secret}</code>
                        </div>
                      )}
                      <label className="block text-sm font-semibold">Authenticator code
                        <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value)} className="mt-2 w-full rounded-xl border p-3" />
                      </label>
                      {emailError && <p role="alert" className="text-sm text-red-700">{emailError}</p>}
                      <button type="submit" disabled={isLoading} className="w-full rounded-xl bg-brand-navy p-3 font-bold text-white">{isLoading ? 'Verifying…' : 'Verify and sign in'}</button>
                      <button type="button" onClick={() => { setMfaState(null); setMfaCode(''); setEmailError(''); }} className="w-full p-3 text-sm text-brand-navy">Back to sign in</button>
                    </form>
                  ) : selectedRole === 'patient' && patientAuthMode === 'register' ? (
                    <form onSubmit={handlePatientRegister} className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                          Full Name
                        </label>
                        <div className="relative">
                          <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            type="text"
                            placeholder="e.g. Karthik S."
                            value={patientName}
                            onChange={(e) => {
                              setPatientName(e.target.value);
                              if (emailError) setEmailError('');
                            }}
                            className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#16A34A] transition-all bg-slate-50/50 focus:bg-white"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            type="email"
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (emailError) setEmailError('');
                            }}
                            className={`w-full pl-10 pr-4 py-3 rounded-2xl border text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 transition-all bg-slate-50/50 focus:bg-white ${
                              /already used|valid email/i.test(emailError)
                                ? 'border-red-500 focus:ring-red-200 focus:border-red-500'
                                : 'border-slate-200 focus:ring-[#16A34A]/20 focus:border-[#16A34A]'
                            }`}
                            required
                          />
                        </div>
                        {/already used|valid email/i.test(emailError) ? (
                          <p role="alert" className="mt-1.5 text-xs font-bold text-red-600 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {emailError}
                          </p>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-500">
                            A welcome email will be sent from <strong>{HELLO_EMAIL}</strong> to this address.
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="register-password" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                          Create Password
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            id="register-password"
                            type={showPassword ? 'text' : 'password'}
                            placeholder="10+ characters, with a letter and number"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (emailError) setEmailError('');
                            }}
                            onKeyDown={handlePasswordKeyEvent}
                            onKeyUp={handlePasswordKeyEvent}
                            onBlur={() => setCapsLockOn(false)}
                            className="w-full pl-10 pr-11 py-3 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#16A34A] transition-all bg-slate-50/50 focus:bg-white"
                            required
                            minLength={10}
                            maxLength={128}
                            pattern="(?=.*[A-Za-z])(?=.*[0-9]).{10,128}"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        {capsLockOn && (
                          <p role="status" className="mt-1.5 text-[11px] font-bold text-amber-700 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>Caps Lock is on</span>
                          </p>
                        )}
                        {password.length > 0 && (
                          <div className="mt-2.5 space-y-2 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5" aria-live="polite">
                            <div className="flex items-center justify-between text-[11px] font-bold">
                              <span className="text-slate-500">Password strength</span>
                              <span className={strengthToneStyles.text}>{passwordStrength.label}</span>
                            </div>
                            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                              {[1, 2, 3, 4].map((step) => (
                                <div
                                  key={step}
                                  className={`h-1.5 rounded-full transition-colors ${
                                    passwordStrength.score >= step ? strengthToneStyles.bar : 'bg-slate-200'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                              {[
                                { ok: password.length >= 10, text: '10+ chars' },
                                { ok: passwordStrength.checks.hasLowerAndUpper, text: 'Upper & lower' },
                                { ok: passwordStrength.checks.hasNumber, text: 'Number' },
                                { ok: passwordStrength.checks.hasSymbol, text: 'Symbol' },
                              ].map((req) => (
                                <span
                                  key={req.text}
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                                    req.ok
                                      ? 'bg-emerald-50 text-[#15803D]'
                                      : 'bg-white text-slate-400 border border-slate-200/70'
                                  }`}
                                >
                                  {req.ok && <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />}
                                  {req.text}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {emailError && !/already used|valid email/i.test(emailError) && (
                          <p role="alert" className="mt-1.5 text-xs font-bold text-red-600 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {emailError}
                          </p>
                        )}
                      </div>

                      <label className="flex items-start gap-2 text-xs leading-relaxed text-slate-600">
                        <input type="checkbox" required checked={registrationConsent} onChange={event => setRegistrationConsent(event.target.checked)} className="mt-0.5" />
                        <span>I am 18 or older and agree to the <Link to="/legal/terms" className="underline">terms</Link> and <Link to="/legal/privacy" className="underline">privacy notice</Link>.</span>
                      </label>
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-emerald-950/10 transition active:scale-[0.99] disabled:opacity-50"
                      >
                        {isLoading ? (
                          <RefreshCw className="h-4 w-4 animate-spin text-white" />
                        ) : (
                          <>
                            <span>Create Account</span>
                            <ArrowRight className="h-4 w-4" />
                          </>
                        )}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleEmailLogin} className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                          {selectedRole === 'admin' ? 'Administrator Email' : selectedRole === 'doctor' ? 'Doctor Email or ID' : selectedRole === 'store' ? 'Store Staff Email' : 'Email Address'}
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            type={selectedRole === 'doctor' ? 'text' : 'email'}
                            placeholder={
                              selectedRole === 'admin'
                                ? 'Enter your administrator email'
                                : selectedRole === 'doctor'
                                  ? 'Email address or Doctor ID'
                                  : selectedRole === 'store'
                                    ? 'store@nayacura.com'
                                    : 'you@example.com'
                            }
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (emailError) setEmailError('');
                            }}
                            className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#16A34A] transition-all bg-slate-50/50 focus:bg-white"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <label htmlFor="signin-password" className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                            {selectedRole === 'admin' ? 'Security Master Password' : 'Password'}
                          </label>
                          <Link
                            to={forgotPasswordPath}
                            className="text-xs font-bold text-[#0B3B82] hover:text-[#16A34A] hover:underline transition-colors"
                          >
                            Forgot password?
                          </Link>
                        </div>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            id="signin-password"
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Enter password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (emailError) setEmailError('');
                            }}
                            onKeyDown={handlePasswordKeyEvent}
                            onKeyUp={handlePasswordKeyEvent}
                            onBlur={() => setCapsLockOn(false)}
                            className="w-full pl-10 pr-11 py-3 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#16A34A] transition-all bg-slate-50/50 focus:bg-white"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        {capsLockOn && (
                          <p role="status" className="mt-1.5 text-[11px] font-bold text-amber-700 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>Caps Lock is on</span>
                          </p>
                        )}
                        {emailError && (
                          <p role="alert" className="mt-1.5 text-xs font-bold text-red-600 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {emailError}
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0B3B82] hover:bg-[#082b5e] px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-950/10 transition active:scale-[0.99] disabled:opacity-50"
                      >
                        {isLoading ? (
                          <RefreshCw className="h-4 w-4 animate-spin text-emerald-400" />
                        ) : (
                          <>
                            <span>Sign In to {selectedRole.toUpperCase()} Console</span>
                            <ArrowRight className="h-4 w-4 text-emerald-400" />
                          </>
                        )}
                      </button>


                      {selectedRole === 'doctor' && (
                        <p className="mt-4 text-center text-xs font-semibold text-slate-500">
                          New clinician?{' '}
                          <Link to="/doctor-register" className="font-bold text-[#0B3B82] underline hover:text-[#16A34A]">
                            Apply for credentials →
                          </Link>
                        </p>
                      )}
                    </form>
                  )}
                </div>

                {/* Privacy Standards Callout Inside Card */}
                <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 font-semibold">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                    <span>256-Bit HIPAA Encrypted</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                    <span>NMC Verified Protocol</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <LockKeyhole className="h-4 w-4 text-[#16A34A]" />
                    <span>Least Privilege Access</span>
                  </div>
                </div>

              </div>
            </div>

            {/* Right Column: Role Dignity & Operational Showcase (5 Cols) */}
            <div className="lg:col-span-5 space-y-6">
              <div 
                className="p-7 sm:p-8 rounded-3xl border border-emerald-200/90 shadow-sm relative overflow-hidden bg-cover bg-center transition-all"
                style={{ 
                  backgroundImage: `url('/condition-banner-bg.png')`,
                  backgroundColor: '#F3FAF4'
                }}
              >
                <div className="relative z-10">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-emerald-200 text-[#0B3B82] text-xs font-bold uppercase tracking-wider shadow-xs mb-4">
                    <Sparkles className="h-3.5 w-3.5 text-[#16A34A]" />
                    {currentConfig.rightBadge}
                  </span>

                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B3B82] tracking-tight">
                    {currentConfig.rightTitle}
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    {currentConfig.rightSubtitle}
                  </p>

                  {/* Dynamic Role Feature Items */}
                  <div className="mt-6 space-y-4">
                    {selectedRole === 'doctor' ? (
                      <>
                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-purple-100/80 text-purple-700 flex items-center justify-center shrink-0">
                            <Stethoscope className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Encrypted Telehealth Consultation Suite</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Conduct 1-on-1 private video calls with camera, microphone, and patient queue controls.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100/80 text-[#16A34A] flex items-center justify-center shrink-0">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Digital Tele-Prescription Stamping</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Issue tamper-proof doctor-signed digital prescriptions directly fulfilled by Nayacura Wellness Store.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-blue-100/80 text-[#0B3B82] flex items-center justify-center shrink-0">
                            <ShieldCheck className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Confidential EMR & Lab Diagnostics</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Direct access to 7-Panel STI and hormone biomarker reports verified by certified pathology labs.
                            </p>
                          </div>
                        </div>
                      </>
                    ) : selectedRole === 'admin' ? (
                      <>
                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-blue-100/80 text-[#0B3B82] flex items-center justify-center shrink-0">
                            <Server className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Live Telehealth Session Infrastructure</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Monitor real-time room capacity, WebRTC network latency, and doctor online availability.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100/80 text-[#16A34A] flex items-center justify-center shrink-0">
                            <Award className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Clinician Credentialing & Verification</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Audit medical registrations (MCI/NMC) and activate doctor profiles with strict clinical governance.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-amber-100/80 text-amber-700 flex items-center justify-center shrink-0">
                            <Package className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Plain-Box Logistics & Courier AWB Dispatch</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Track 100% plain corrugated box compliance and Blue Dart API fulfillment in real time.
                            </p>
                          </div>
                        </div>
                      </>
                    ) : selectedRole === 'store' ? (
                      <>
                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100/80 text-[#16A34A] flex items-center justify-center shrink-0">
                            <Package className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Orders & Discreet Dispatch</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Confirm incoming customer orders, update packing status, and enter courier tracking numbers.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-blue-100/80 text-[#0B3B82] flex items-center justify-center shrink-0">
                            <Boxes className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Product Catalog & Stock Updates</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Add new wellness products, update pricing, and toggle In-Stock or Out-of-Stock live.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-amber-100/80 text-amber-700 flex items-center justify-center shrink-0">
                            <ShieldCheck className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Isolated Store Access</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Store Console accounts are managed by Admin with zero access to patient medical records or doctors.
                            </p>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100/80 text-[#16A34A] flex items-center justify-center shrink-0">
                            <Stethoscope className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Private Doctor Consultations</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Connect with verified senior sexologists &amp; counselors over encrypted online video or audio calls.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-blue-100/80 text-[#0B3B82] flex items-center justify-center shrink-0">
                            <Package className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Discreet Wellness Store Orders</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Track orders in real-time with 100% plain unbranded brown cardboard box delivery. Zero brand names exterior.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-white/80 border border-emerald-100 shadow-xs">
                          <div className="w-9 h-9 rounded-xl bg-purple-100/80 text-purple-700 flex items-center justify-center shrink-0">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-[#0B3B82]">Certified Digital Reports & Rx</h3>
                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              Access confidential 7-panel STI results, hormone reports, and doctor-signed e-prescriptions anytime.
                            </p>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Trust Footer Badges */}
                  <div className="mt-6 pt-4 border-t border-emerald-200/60 flex items-center justify-around text-center">
                    <div>
                      <p className="text-xs font-extrabold text-[#0B3B82]">100%</p>
                      <p className="text-[10px] text-slate-500 font-semibold">Confidential</p>
                    </div>
                    <div className="h-6 w-px bg-emerald-200" />
                    <div>
                      <p className="text-xs font-extrabold text-[#0B3B82]">HIPAA</p>
                      <p className="text-[10px] text-slate-500 font-semibold">Audited</p>
                    </div>
                    <div className="h-6 w-px bg-emerald-200" />
                    <div>
                      <p className="text-xs font-extrabold text-[#0B3B82]">Zero</p>
                      <p className="text-[10px] text-slate-500 font-semibold">Stigma</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}
