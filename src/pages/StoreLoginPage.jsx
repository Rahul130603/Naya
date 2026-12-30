import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { api } from '../portal/lib/api';

const HIGHLIGHTS = [
  {
    icon: PackageCheck,
    title: 'Orders & Discreet Dispatch',
    desc: 'Confirm incoming store orders, manage packing steps, and update courier tracking numbers.',
  },
  {
    icon: ShoppingBag,
    title: 'Catalog & Stock Control',
    desc: 'Add new wellness products, edit pricing, and toggle In-Stock / Out-of-Stock instantly.',
  },
  {
    icon: Truck,
    title: 'Dedicated Operations Access',
    desc: 'Isolated Store Console workspace with zero access to patient records or doctor settings.',
  },
];

export default function StoreLoginPage({ onLoginSuccess, currentUser }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (currentUser?.role === 'store_manager') {
    return <Navigate to="/store-dashboard" replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api('/auth/login', {
        method: 'POST',
        body: {
          email: email.trim().toLowerCase(),
          password,
          role: 'STORE_MANAGER',
        },
      });
      const userData = {
        ...result.user,
        role: String(result.user?.role || 'store_manager').toLowerCase(),
      };
      onLoginSuccess?.(userData);
      navigate('/store-dashboard', { replace: true });
    } catch (err) {
      setError(err?.message || 'Invalid Store Console email or password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Clean Minimal Brand Bar (no public clutter) */}
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="inline-flex items-center gap-3">
            <img src="/logo.png" alt="nayacura" className="h-9 w-auto object-contain" />
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#15803D] sm:inline-flex">
              Store Console
            </span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 hover:text-[#0B3B82]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Website</span>
          </Link>
        </div>
      </header>

      {/* Split-Screen Login Card Matching Admin / Patient Login */}
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
        <div className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl lg:grid-cols-12">
          {/* Left Panel: Sign In Form */}
          <div className="flex flex-col justify-center p-7 sm:p-10 lg:col-span-6 lg:p-12">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#15803D]">
                <Boxes className="h-3.5 w-3.5" />
                Authorized Store Staff Access
              </span>

              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#0B3B82]">
                Store Console Sign In
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Sign in with the staff credentials provided by your Nayacura Admin to manage products, stock, and order fulfillment.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label htmlFor="store-email" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Staff Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="store-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="store@nayacura.com"
                    className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="store-password" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="store-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-11 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B3B82] px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#072658] disabled:opacity-50"
              >
                <Lock className="h-4 w-4 text-emerald-300" />
                <span>{busy ? 'Signing in…' : 'Sign In to Store Console'}</span>
                {!busy && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
              <span>
                Need access or forgot your password? Contact your Nayacura Admin to generate or reset your Store Console credentials.
              </span>
            </div>
          </div>

          {/* Right Panel: Branded Operations Overview */}
          <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0B3B82] via-[#0A3474] to-[#06214A] p-7 text-white sm:p-10 lg:col-span-6 lg:p-12">
            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-blue-400/20 blur-3xl" />

            <div className="relative z-10">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Role-Separated Operations
              </span>

              <h2 className="mt-5 text-2xl font-extrabold leading-snug sm:text-3xl">
                Built for Fast, Discreet Store Fulfillment
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-blue-100">
                A focused workspace so your store team can keep inventory accurate and ship plain-box orders on time.
              </p>

              <div className="mt-8 space-y-5">
                {HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-sm font-bold text-white">{item.title}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-blue-100/90">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative z-10 mt-8 border-t border-white/10 pt-5 text-xs text-blue-200">
              Are you a Patient, Doctor, or Admin?{' '}
              <Link to="/login" className="font-bold text-emerald-300 hover:underline">
                Go to Main Login →
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
