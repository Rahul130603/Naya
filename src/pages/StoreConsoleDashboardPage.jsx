import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, LogOut, PackageCheck, ShoppingBag } from 'lucide-react';
import AdminStoreOrders from '../components/AdminStoreOrders';
import AdminStoreCatalogSection from '../components/AdminStoreCatalogSection';
import { listStoreProducts, subscribeStoreCatalog } from '../lib/storeCatalog';

export default function StoreConsoleDashboardPage({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('orders');
  const [products, setProducts] = useState(() => listStoreProducts());
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(String(msg || ''));
    window.setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => subscribeStoreCatalog(setProducts), []);

  const totalProducts = products.length;
  const outOfStockCount = products.filter((p) => p.outOfStock).length;
  const inStockCount = totalProducts - outOfStockCount;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center">
              <img src="/logo.png" alt="nayacura" className="h-9 w-auto object-contain" />
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#15803D]">
              <Boxes className="h-3.5 w-3.5" />
              Store Console
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-bold text-[#0B3B82]">{user?.name || 'Store Manager'}</p>
              <p className="text-[11px] text-slate-500">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Heading & KPIs */}
        <div className="mb-7">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B3B82] sm:text-3xl">
            Store Console
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Update product stock, add new wellness items, and fulfill customer orders.
          </p>
        </div>

        <div className="mb-7 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Products</p>
            <p className="mt-2 text-3xl font-black text-[#0B3B82]">{totalProducts}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-card-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-[#15803D]">In Stock</p>
            <p className="mt-2 text-3xl font-black text-[#16A34A]">{inStockCount}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-card-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Out of Stock</p>
            <p className="mt-2 text-3xl font-black text-amber-700">{outOfStockCount}</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition ${
              activeTab === 'orders'
                ? 'bg-[#0B3B82] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <PackageCheck className="h-4 w-4" />
            <span>Orders &amp; Dispatch</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition ${
              activeTab === 'catalog'
                ? 'bg-[#16A34A] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Products &amp; Stock ({totalProducts})</span>
          </button>
        </div>

        {/* Active Panel */}
        {toast && (
          <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#15803D]">
            {toast}
          </div>
        )}
        {activeTab === 'orders' ? (
          <AdminStoreOrders />
        ) : (
          <AdminStoreCatalogSection
            products={products}
            onNotify={showToast}
          />
        )}
      </main>
    </div>
  );
}
