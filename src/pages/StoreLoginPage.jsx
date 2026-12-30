import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Boxes, Lock, ShieldCheck } from 'lucide-react';
import { api } from '../portal/lib/api';

export default function StoreLoginPage({ onLoginSuccess, currentUser }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <div className="min-h-screen bg-slate-50 px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-md">
        <div className="mb-6 text-center">
          <Link to="/" className="inline-flex items-center justify-center">
            <img src="/logo.png" alt="nayacura" className="h-12 w-auto object-contain" />
          </Link>
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#15803D]">
            <Boxes className="h-3.5 w-3.5" />
            Store Console
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#0B3B82]">
            Wellness Store Staff Sign In
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Manage product catalog, stock availability, and order fulfillment.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-slate-200 bg-white p-7 shadow-card-soft"
        >
          <div>
            <label htmlFor="store-email" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
              Staff Email
            </label>
            <input
              id="store-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="store@nayacura.com"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
            />
          </div>

          <div>
            <label htmlFor="store-password" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
              Password
            </label>
            <input
              id="store-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0B3B82] px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#072658] disabled:opacity-50"
          >
            <Lock className="h-4 w-4 text-emerald-300" />
            <span>{busy ? 'Signing in…' : 'Open Store Console'}</span>
            {!busy && <ArrowRight className="h-4 w-4" />}
          </button>

          <div className="flex items-start gap-2 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
            <span>
              Store Console accounts are created by Nayacura Admin and only have access to store products, stock, and order fulfillment.
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
