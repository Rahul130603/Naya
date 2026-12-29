import React, { useEffect, useState } from 'react';
import { api } from '../portal/lib/api';

const labels = { CONFIRMED: 'Order confirmed', PACKING: 'Packing', SHIPPED: 'Shipped', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', REFUND_PENDING: 'Refund pending', REFUNDED: 'Refunded' };
function OrderEditor({ order, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError('');
    try {
      const result = await api(`/admin/store-orders/${encodeURIComponent(order.id)}`, { method: 'PATCH', body: { ...values, expectedStatus: order.statusCode } });
      onSaved(result.order);
    } catch (err) { setError(err.message || 'Could not update order.'); }
    finally { setBusy(false); }
  }
  const field = 'w-full rounded-lg border border-slate-300 bg-white p-3 text-sm';
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
    <div className="flex flex-wrap justify-between gap-2"><h4 className="font-bold text-[#0B3B82] break-all">{order.id}</h4><strong>{order.status}</strong></div>
    <p className="text-sm">{order.name} · {order.email} · {order.phone}</p>
    <p className="text-sm">{[order.address, order.city, order.postcode].filter(Boolean).join(', ')}</p>
    <ul className="text-sm">{order.items.map((item, i) => <li key={i}>{item.title} × {item.quantity}</li>)}</ul>
    <p className="font-bold">Total ₹{order.total} · {order.paymentMode}</p>
    {order.history.map((entry, i) => <p className="text-xs text-slate-600" key={i}>{entry.status} · {new Date(entry.at).toLocaleString()} {entry.note && `— ${entry.note}`}</p>)}
    {order.nextStatuses.length > 0 && <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Next status<select name="status" required className={field}>{order.nextStatuses.map(code => <option key={code} value={code}>{labels[code]}</option>)}</select></label>
      <label className="text-sm">Courier name<input name="carrier" defaultValue={order.carrier || ''} maxLength={100} className={field}/></label>
      <label className="text-sm">Tracking number<input name="trackingNumber" defaultValue={order.trackingNumber || ''} maxLength={100} className={field}/></label>
      <label className="text-sm">Estimated delivery<input name="estimatedDelivery" defaultValue={order.estimatedDelivery || ''} maxLength={100} className={field}/></label>
      <label className="text-sm">Reason / customer update<textarea name="note" maxLength={500} className={field}/></label>
      <label className="text-sm">Completed refund transaction reference<input name="refundReference" maxLength={150} className={field}/></label>
      <p className="text-xs text-slate-600 sm:col-span-2">Refund statuses record payments you process separately. Mark Refunded only after the refund is completed.</p>
      {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-[#0B3B82] p-3 font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Update order'}</button>
    </form>}
  </article>;
}
export default function AdminStoreOrders() {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError('');
    try { const result = await api('/admin/store-orders'); setOrders(result.orders); }
    catch (err) { setError(err.message || 'Could not load orders.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  return <section className="space-y-4"><div className="flex items-center justify-between"><h3 className="text-lg font-bold text-[#0B3B82]">Store orders</h3><button type="button" onClick={load} disabled={loading} className="rounded-lg border p-3">Refresh</button></div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {loading ? <p>Loading orders…</p> : !error && !orders.length && <p>No store orders yet.</p>}
    {orders.map(order => <OrderEditor key={`${order.id}-${order.statusCode}`} order={order} onSaved={saved => setOrders(current => current.map(item => item.id === saved.id ? saved : item))}/>)}
  </section>;
}
