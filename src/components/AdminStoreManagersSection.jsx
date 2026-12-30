import React, { useEffect, useState } from 'react';
import { Boxes, Check, Copy, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { api } from '../portal/lib/api';

export default function AdminStoreManagersSection() {
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [createdCreds, setCreatedCreds] = useState(null);
  const [copied, setCopied] = useState(false);

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#';
    let out = '';
    const buf = new Uint32Array(12);
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length; i += 1) out += chars[buf[i] % chars.length];
    setPassword(out);
    setShowPassword(true);
  };

  const copyCredentials = async () => {
    if (!createdCreds) return;
    const text = `Store Console Login\nURL: ${window.location.origin}/store-login\nEmail: ${createdCreds.email}\nPassword: ${createdCreds.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  async function loadManagers() {
    setLoading(true);
    setError('');
    try {
      const result = await api('/admin/store-managers');
      setManagers(result.managers || []);
    } catch (err) {
      setError(err?.message || 'Could not load Store Console staff.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadManagers();
  }, []);

  async function handleCreate(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setCreatedCreds(null);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const result = await api('/admin/store-managers', {
        method: 'POST',
        body: { name: name.trim(), email: cleanEmail, password },
      });
      setManagers((prev) => [result.manager, ...prev.filter((m) => m.id !== result.manager.id)]);
      setCreatedCreds({ name: result.manager.name, email: result.manager.email, password });
      setNotice(`Store Console account created for ${result.manager.email}.`);
      setName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
    } catch (err) {
      const details = err?.details && typeof err.details === 'object' ? Object.values(err.details).flat().filter(Boolean) : [];
      setError(details[0] || err?.message || 'Could not create Store Console account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(manager) {
    setError('');
    setNotice('');
    try {
      await api(`/admin/store-managers/${encodeURIComponent(manager.id)}`, { method: 'DELETE' });
      setManagers((prev) => prev.filter((item) => item.id !== manager.id));
      setNotice(`Access revoked for ${manager.email}.`);
    } catch (err) {
      setError(err?.message || 'Could not revoke account.');
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#0B3B82]">
              <Boxes className="h-5 w-5 text-[#16A34A]" />
              Create Store Console Account
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Staff sign in at <strong>/store-login</strong> and only manage Wellness Store products, stock &amp; orders.
            </p>
          </div>
          <a
            href="/store-login"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-[#15803D] hover:bg-emerald-100"
          >
            Open /store-login ↗
          </a>
        </div>

        <form onSubmit={handleCreate} className="mt-5 grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Staff Full Name"
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#16A34A] focus:outline-none"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="store-lead@nayacura.com"
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#16A34A] focus:outline-none"
          />
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-3.5 pr-10 text-sm focus:border-[#16A34A] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0B3B82] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#072658] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{busy ? 'Creating…' : 'Create / Set Credentials'}</span>
            </button>
            <button
              type="button"
              onClick={generatePassword}
              className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Auto-Generate Password
            </button>
            {notice && <p className="text-xs font-semibold text-[#15803D]">{notice}</p>}
            {error && <p role="alert" className="text-xs font-semibold text-red-700">{error}</p>}
          </div>
        </form>

        {createdCreds && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="text-xs text-slate-800 space-y-0.5">
              <p className="font-extrabold text-[#15803D]">Ready to share with {createdCreds.name}:</p>
              <p><strong>URL:</strong> {window.location.origin}/store-login</p>
              <p><strong>Email:</strong> {createdCreds.email}</p>
              <p><strong>Password:</strong> <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">{createdCreds.password}</code></p>
            </div>
            <button
              type="button"
              onClick={copyCredentials}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] px-4 py-2 text-xs font-bold text-white hover:bg-[#15803D]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied!' : 'Copy Details'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft">
        <div className="flex items-center justify-between">
          <h4 className="text-base font-extrabold text-[#0B3B82]">
            Active Store Console Staff ({managers.length})
          </h4>
          <button
            type="button"
            onClick={loadManagers}
            disabled={loading}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading staff accounts…</p>
        ) : managers.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No Store Console accounts created yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {managers.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div>
                  <p className="text-sm font-bold text-[#0B3B82]">{m.name}</p>
                  <p className="text-xs text-slate-600">{m.email}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Created {new Date(m.createdAt).toLocaleDateString()}
                    {m.lastLoginAt ? ` · Last login ${new Date(m.lastLoginAt).toLocaleString()}` : ' · Never logged in'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(m)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Revoke Access</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
