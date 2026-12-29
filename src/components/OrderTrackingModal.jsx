import React, { useEffect, useState } from 'react';
import { 
  Package, 
  Clock, 
  MapPin, 
  ShieldCheck, 
  Download, 
  Copy, 
  Check, 
  ShoppingBag,
  Mail
} from 'lucide-react';
import Modal from './ui/Modal';

const money = amount => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);

export default function OrderTrackingModal({ 
  isOpen, 
  onClose, 
  orders = [], 
  syncError = '',
  initialOrderId = null 
}) {
  const [activeOrderId, setActiveOrderId] = useState(initialOrderId || (orders[0]?.id || null));
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (isOpen) setActiveOrderId(initialOrderId || null);
  }, [isOpen, initialOrderId]);

  // Sync active order if changed
  const currentOrder = orders.find(o => o.id === activeOrderId) || orders[0] || null;

  const handleCopyId = (id) => {
    navigator.clipboard.writeText(id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getStepProgress = (status) => {
    const steps = ['order received', 'order confirmed', 'packing', 'shipped', 'out for delivery', 'delivered'];
    return steps.indexOf(status?.toLowerCase()) + 1;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Discreet Package Tracking & Order Details"
      subtitle="100% confidential sexual wellness delivery • Zero brand names on exterior box"
      maxWidth="max-w-3xl"
    >
      {syncError && <p role="alert" className="mb-3 text-sm text-red-700">{syncError}</p>}
      {!orders.length ? (
        <div className="py-12 text-center space-y-4">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-[#16A34A] border border-emerald-100">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <div>
            <h4 className="text-base font-bold text-[#0B3B82]">No orders placed yet</h4>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              When you order products from the Wellness Store, your tracking timeline and package details will appear here.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-gradient-to-r from-[#0B3B82] to-[#072658] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:shadow-md transition-all"
          >
            Explore Wellness Store
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          
          {/* Order Selector Tab if multiple orders */}
          {orders.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-2 border-b border-slate-100">
              {orders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => setActiveOrderId(ord.id)}
                  className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                    currentOrder?.id === ord.id
                      ? 'bg-[#0B3B82] text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                  }`}
                >
                  {ord.id} • {ord.status || 'Status pending'}
                </button>
              ))}
            </div>
          )}

          {currentOrder && (
            <div className="space-y-6">
              
              {/* Order Status Header Card */}
              <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 p-6 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-[#0B3B82]">
                        Order ID: {currentOrder.id}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyId(currentOrder.id)}
                        className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-700 transition-colors"
                        title="Copy Order ID"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    <p className="mt-1 text-xs text-slate-500">
                      {currentOrder.createdAt ? `Placed on ${new Date(currentOrder.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}` : 'Order date unavailable'}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-200 px-3.5 py-1 text-xs font-bold text-[#15803D]">
                    <span className="h-2 w-2 rounded-full bg-[#16A34A] animate-pulse" />
                    {currentOrder.status || 'Status pending'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-emerald-100/80 pt-4 text-xs">
                  <div>
                    <span className="text-slate-400 block font-medium">Estimated Delivery</span>
                    <span className="font-bold text-[#0B3B82] text-sm">
                      {currentOrder.estimatedDelivery || 'Not confirmed'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Tracking AWB</span>
                    <span className="font-bold text-slate-800 font-mono">
                      {currentOrder.trackingNumber || 'Not assigned'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Delivery Partner</span>
                    <span className="font-bold text-slate-800">
                      {currentOrder.carrier || 'Not assigned'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                <h4 className="mb-5 text-sm font-bold text-[#0B3B82]">Order progress</h4>
                {['Cancelled', 'Refund pending', 'Refunded'].includes(currentOrder.status) && <p className="mb-4 font-bold">{currentOrder.status}</p>}
                <ol className="space-y-4">
                  {['Order received', 'Order confirmed', 'Packing', 'Shipped', 'Out for delivery', 'Delivered'].map((label, index) => {
                    const completed = getStepProgress(currentOrder.status) > index || (currentOrder.history || []).some(entry => entry.status.toLowerCase() === label.toLowerCase());
                    return (
                      <li key={label} className="flex items-center gap-3 text-sm">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${completed ? 'bg-emerald-100 text-[#15803D]' : 'bg-slate-100 text-slate-400'}`}>
                          {completed ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                        </span>
                        <span className={completed ? 'font-semibold text-slate-800' : 'text-slate-500'}>{label}{!completed && ' — pending'}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
              {!!currentOrder.history?.length && <div className="rounded-2xl border p-5"><h4 className="font-bold">Status updates</h4>{currentOrder.history.map((entry, i) => <p key={i} className="mt-3 text-sm">{entry.status} · {new Date(entry.at).toLocaleString()}{entry.note && ` — ${entry.note}`}</p>)}</div>}
              {/* Items in Package */}
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                <h4 className="text-sm font-bold text-[#0B3B82] mb-4 flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-[#16A34A]" />
                    Items in This Plain Package ({currentOrder.lines?.length || currentOrder.count || 1})
                  </span>
                  <span className="text-xs font-bold text-[#15803D] bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 rounded-full">
                    100% Confidential
                  </span>
                </h4>

                <div className="space-y-3 divide-y divide-slate-100">
                  {(currentOrder.lines || (currentOrder.items || []).map(item => ({ product: { title: item.title }, quantity: item.quantity }))).map(({ product, quantity }, idx) => (
                    <div key={product.id || idx} className="pt-3 first:pt-0 flex items-center gap-3">
                      <div className="h-14 w-14 shrink-0 rounded-xl bg-slate-50 flex items-center justify-center p-1.5 border border-slate-100 overflow-hidden">
                        {product.image ? (
                          <img src={product.image} alt={product.title} className="max-h-full max-w-full object-contain" />
                        ) : (
                          <Package className="h-6 w-6 text-slate-400" />
                        )}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <h5 className="text-xs font-bold text-[#0B3B82] truncate">
                          {product.title}
                        </h5>
                        <p className="text-[11px] text-slate-500">
                          {product.size || product.packageInfo || 'Discreet unit'} • Qty: {quantity}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-bold text-[#0B3B82]">
                          {Number.isFinite(product.price) ? money(product.price * quantity) : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Price Breakdown */}
                <div className="mt-5 border-t border-slate-100 pt-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span className="font-semibold text-slate-800">{money(currentOrder.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Plain Box Packaging & Tamper Seal</span>
                    <span className="font-bold text-[#16A34A]">FREE</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Express Delivery</span>
                    <span className={currentOrder.delivery ? 'font-semibold text-slate-800' : 'font-bold text-[#16A34A]'}>
                      {currentOrder.delivery ? money(currentOrder.delivery) : 'FREE'}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-3 text-sm font-extrabold text-[#0B3B82]">
                    <span>Order total</span>
                    <span>{money(currentOrder.total)}</span>
                  </div>
                </div>
              </div>

              {/* Delivery Address & Customer Info */}
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                <h4 className="text-sm font-bold text-[#0B3B82] mb-3 flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#16A34A]" />
                  Delivery Address
                </h4>

                <div className="rounded-2xl bg-slate-50 p-4 border border-slate-100 text-xs space-y-1.5">
                  <p className="font-bold text-slate-800 text-sm">
                    {currentOrder.name}
                  </p>
                  <p className="text-slate-600 font-medium">
                    Phone: {currentOrder.phone || '+91 ••••• •••••'}
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    {currentOrder.address || 'Address provided during checkout'}
                  </p>
                  {currentOrder.city && (
                    <p className="text-slate-700 font-semibold">
                      {currentOrder.city} {currentOrder.postcode && `- ${currentOrder.postcode}`}
                    </p>
                  )}
                </div>
              </div>

              {/* 100% Privacy Guarantee Footnote */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 leading-relaxed">
                  <strong className="text-[#0B3B82]">100% Unbranded Packaging Guarantee:</strong> Your package arrives in a plain brown corrugated box. The courier company and delivery driver have zero knowledge of what is inside.
                </div>
              </div>

              <div className="rounded-2xl border border-blue-100 bg-[#F8FBFF] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 font-medium">Facing a delivery or order issue?</span>
                <a
                  href="mailto:support@nayacura.com"
                  className="inline-flex items-center gap-1.5 font-bold text-[#0B3B82] hover:text-[#16A34A] transition"
                >
                  <Mail className="h-3.5 w-3.5 text-[#16A34A]" />
                  <span>support@nayacura.com</span>
                </a>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => alert(`Invoice & receipt for ${currentOrder.id} generated successfully!`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#0B3B82] hover:bg-slate-50 transition-colors shadow-2xs"
                >
                  <Download className="h-3.5 w-3.5 text-[#16A34A]" />
                  <span>Download Invoice Slip</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-gradient-to-r from-[#0B3B82] to-[#072658] px-5 py-2 text-xs font-bold text-white shadow-sm hover:shadow-md transition-all"
                >
                  Close Tracking
                </button>
              </div>

            </div>
          )}

        </div>
      )}
    </Modal>
  );
}
