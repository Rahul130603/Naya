import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Package,
  Phone,
  Mail,
  RefreshCw,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { api } from '../portal/lib/api';

const labels = {
  RECEIVED: 'Order received',
  CONFIRMED: 'Order confirmed',
  PACKING: 'Packing',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REFUND_PENDING: 'Refund pending',
  REFUNDED: 'Refunded',
};

const STATUS_BADGE = {
  RECEIVED: 'bg-blue-50 text-[#0B3B82] border-blue-200',
  CONFIRMED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PACKING: 'bg-amber-50 text-amber-800 border-amber-200',
  SHIPPED: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  OUT_FOR_DELIVERY: 'bg-purple-50 text-purple-700 border-purple-200',
  DELIVERED: 'bg-emerald-50 text-[#15803D] border-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  REFUND_PENDING: 'bg-orange-50 text-orange-800 border-orange-200',
  REFUNDED: 'bg-slate-100 text-slate-700 border-slate-200',
};

const FILTER_TABS = [
  { id: 'ALL', label: 'All Orders' },
  { id: 'RECEIVED', label: 'Received' },
  { id: 'CONFIRMED', label: 'Confirmed' },
  { id: 'PACKING', label: 'Packing' },
  { id: 'SHIPPED', label: 'Shipped' },
  { id: 'DELIVERED', label: 'Delivered' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

function OrderCard({ order, onSaved }) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const result = await api(`/admin/store-orders/${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: { ...values, expectedStatus: order.statusCode },
      });
      onSaved(result.order);
      setExpanded(false);
    } catch (err) {
      setError(err.message || 'Could not update order.');
    } finally {
      setBusy(false);
    }
  }

  const badgeStyle = STATUS_BADGE[order.statusCode] || 'bg-slate-100 text-slate-700 border-slate-200';
  const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/15';

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card-soft transition hover:border-slate-300">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-[#0B3B82]">
            <Package className="h-4 w-4" />
          </span>
          <div>
            <h4 className="break-all text-sm font-extrabold text-[#0B3B82]">{order.id}</h4>
            <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Clock className="h-3 w-3" />
              {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${badgeStyle}`}>
            {order.status}
          </span>
          <span className="rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-extrabold text-[#0B3B82]">
            ₹{order.total} · {order.paymentMode || 'COD'}
          </span>
        </div>
      </div>

      {/* Body Grid */}
      <div className="grid gap-5 p-5 md:grid-cols-2">
        {/* Customer & Delivery */}
        <div className="space-y-2 text-xs text-slate-600">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Customer &amp; Delivery Address
          </p>
          <p className="text-sm font-bold text-slate-900">{order.name}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[#16A34A]" /> {order.phone}
            </span>
            {order.email && (
              <span className="inline-flex items-center gap-1.5 break-all">
                <Mail className="h-3.5 w-3.5 text-[#0B3B82]" /> {order.email}
              </span>
            )}
          </div>
          <p className="flex items-start gap-1.5 pt-0.5 leading-relaxed">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{[order.address, order.city, order.postcode].filter(Boolean).join(', ') || 'Address not provided'}</span>
          </p>
          {(order.carrier || order.trackingNumber) && (
            <p className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800">
              <Truck className="h-3.5 w-3.5" />
              {[order.carrier, order.trackingNumber].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        {/* Ordered Items */}
        <div className="space-y-2 text-xs">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Items ({order.count || order.items.length})
          </p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/70">
            {order.items.map((item, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="flex items-center gap-2 font-semibold text-slate-800">
                  <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                  {item.title}
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 font-bold text-[#0B3B82] shadow-2xs">
                  × {item.quantity}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Timeline + Toggle Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {order.history.slice(-2).map((entry, i) => (
            <span key={i}>
              <strong className="text-slate-700">{entry.status}</strong> · {new Date(entry.at).toLocaleString()}
              {entry.note ? ` — ${entry.note}` : ''}
            </span>
          ))}
        </div>

        {order.nextStatuses.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0B3B82] px-4 py-1.5 text-xs font-bold text-white transition hover:bg-[#072658]"
          >
            <span>{expanded ? 'Hide Update Form' : 'Update Order'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {/* Collapsible Update Form */}
      {expanded && order.nextStatuses.length > 0 && (
        <form onSubmit={save} className="grid gap-3 border-t border-slate-200 bg-slate-50 p-5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Next Status
            <select name="status" required className={field}>
              {order.nextStatuses.map((code) => (
                <option key={code} value={code}>
                  {labels[code]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Courier Name
            <input name="carrier" defaultValue={order.carrier || ''} maxLength={100} placeholder="e.g. Blue Dart" className={field} />
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Tracking Number
            <input name="trackingNumber" defaultValue={order.trackingNumber || ''} maxLength={100} placeholder="AWB / Tracking ID" className={field} />
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Estimated Delivery
            <input name="estimatedDelivery" defaultValue={order.estimatedDelivery || ''} maxLength={100} placeholder="e.g. 2–3 days" className={field} />
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Refund Ref (if Refunded)
            <input name="refundReference" maxLength={150} placeholder="Txn reference" className={field} />
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600 sm:col-span-2 lg:col-span-1">
            Note / Reason
            <input name="note" maxLength={500} placeholder="Customer update or cancel reason" className={field} />
          </label>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 sm:col-span-2 lg:col-span-3">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-3">
            <p className="text-[11px] text-slate-500">
              Refund statuses record completed external refunds only.
            </p>
            <button
              disabled={busy}
              className="rounded-full bg-[#16A34A] px-6 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#15803D] disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save Order Update'}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

export default function AdminStoreOrders({ onOrdersLoaded }) {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await api('/admin/store-orders');
      const list = result.orders || [];
      setOrders(list);
      onOrdersLoaded?.(list);
    } catch (err) {
      setError(err.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.statusCode !== statusFilter) return false;
      if (!q) return true;
      return (
        String(order.id || '').toLowerCase().includes(q) ||
        String(order.name || '').toLowerCase().includes(q) ||
        String(order.phone || '').toLowerCase().includes(q) ||
        String(order.email || '').toLowerCase().includes(q) ||
        (order.items || []).some((item) => String(item.title || '').toLowerCase().includes(q))
      );
    });
  }, [orders, statusFilter, query]);

  return (
    <section className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#0B3B82]">
              Store Orders ({filtered.length}{filtered.length !== orders.length ? ` of ${orders.length}` : ''})
            </h3>
            <p className="text-xs text-slate-500">
              Confirm orders, update packing/shipping, and enter courier tracking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search order, name, phone…"
                className="w-56 rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-[#16A34A] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-bold text-[#0B3B82] transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {FILTER_TABS.map((tab) => {
            const count = tab.id === 'ALL' ? orders.length : orders.filter((o) => o.statusCode === tab.id).length;
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'bg-[#0B3B82] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading store orders…
        </div>
      ) : !error && filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Package className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-700">No matching orders found</p>
          <p className="mt-0.5 text-xs text-slate-500">Try clearing your search or switching the status filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => (
            <OrderCard
              key={`${order.id}-${order.statusCode}`}
              order={order}
              onSaved={(saved) => {
                setOrders((current) => {
                  const next = current.map((item) => (item.id === saved.id ? saved : item));
                  onOrdersLoaded?.(next);
                  return next;
                });
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
