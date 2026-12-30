import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  ShoppingBag,
} from 'lucide-react';
import AdminStoreOrders from '../components/AdminStoreOrders';
import AdminStoreCatalogSection from '../components/AdminStoreCatalogSection';
import { listStoreProducts, subscribeStoreCatalog } from '../lib/storeCatalog';
import { api } from '../portal/lib/api';

const NAV_ITEMS = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'orders', label: 'Orders & Dispatch', icon: PackageCheck },
  { key: 'catalog', label: 'Products & Stock', icon: ShoppingBag },
];

export default function StoreConsoleDashboardPage({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [products, setProducts] = useState(() => listStoreProducts());
  const [orders, setOrders] = useState([]);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(String(msg || ''));
    window.setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => subscribeStoreCatalog(setProducts), []);

  useEffect(() => {
    let active = true;
    api('/admin/store-orders')
      .then((res) => {
        if (active) setOrders(res.orders || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const totalProducts = products.length;
  const outOfStockProducts = products.filter((p) => p.outOfStock);
  const inStockCount = totalProducts - outOfStockProducts.length;
  const pendingOrders = orders.filter((o) =>
    ['RECEIVED', 'CONFIRMED', 'PACKING'].includes(o.statusCode),
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-100 p-5">
          <Link to="/" className="inline-flex items-center">
            <img src="/logo.png" alt="nayacura" className="h-9 w-auto object-contain" />
          </Link>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#15803D]">
            <Boxes className="h-3.5 w-3.5" />
            Store Console
          </span>
        </div>

        <nav className="flex-1 space-y-1.5 p-4" aria-label="Store Console navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                  active
                    ? 'bg-[#E8F8EE] text-[#15803D]'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-[#0B3B82]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </span>
                {item.key === 'orders' && pendingOrders.length > 0 && (
                  <span className="rounded-full bg-[#0B3B82] px-2 py-0.5 text-[10px] font-black text-white">
                    {pendingOrders.length}
                  </span>
                )}
              </button>
            );
          })}

          <Link
            to="/wellness-store"
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold text-[#0B3B82] transition hover:bg-blue-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>View Live Store</span>
          </Link>
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="mb-3 rounded-xl bg-slate-50 p-3">
            <p className="truncate text-xs font-bold text-[#0B3B82]">{user?.name || 'Store Manager'}</p>
            <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0">
        {/* Mobile Header */}
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="nayacura" className="h-8 w-auto object-contain" />
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#15803D]">
                Store
              </span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    active ? 'bg-[#0B3B82] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {/* Page Title */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
                {activeTab === 'overview'
                  ? 'Store Console Overview'
                  : activeTab === 'orders'
                    ? 'Orders & Dispatch'
                    : 'Products & Stock'}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                Manage Wellness Store inventory, stock availability, and discreet order fulfillment.
              </p>
            </div>
          </div>

          {/* 4 Balanced KPI Cards */}
          <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-card-soft sm:p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Orders</p>
                <p className="mt-1 text-2xl font-black text-[#0B3B82] sm:text-3xl">{orders.length}</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-[#0B3B82]">
                <PackageCheck className="h-5 w-5" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-card-soft sm:p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Pending Dispatch</p>
                <p className="mt-1 text-2xl font-black text-indigo-800 sm:text-3xl">{pendingOrders.length}</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-indigo-700 shadow-2xs">
                <Boxes className="h-5 w-5" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-card-soft sm:p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">In Stock</p>
                <p className="mt-1 text-2xl font-black text-[#16A34A] sm:text-3xl">{inStockCount}</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#16A34A] shadow-2xs">
                <ShoppingBag className="h-5 w-5" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-card-soft sm:p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Out of Stock</p>
                <p className="mt-1 text-2xl font-black text-amber-700 sm:text-3xl">{outOfStockProducts.length}</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-amber-700 shadow-2xs">
                <AlertTriangle className="h-5 w-5" />
              </span>
            </div>
          </div>

          {toast && (
            <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#15803D]">
              {toast}
            </div>
          )}

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card-soft lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-[#0B3B82]">Recent Orders</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#15803D] hover:underline"
                  >
                    Manage All <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                {orders.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">No store orders yet.</p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {orders.slice(0, 5).map((order) => (
                      <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                        <div>
                          <p className="font-bold text-[#0B3B82]">{order.id}</p>
                          <p className="text-slate-500">{order.name} · {order.count} item(s)</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-bold text-[#0B3B82]">
                            {order.status}
                          </span>
                          <span className="font-extrabold text-slate-800">₹{order.total}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card-soft">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-[#0B3B82]">Stock Alerts</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('catalog')}
                    className="text-xs font-bold text-[#15803D] hover:underline"
                  >
                    Update Stock
                  </button>
                </div>
                {outOfStockProducts.length === 0 ? (
                  <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-xs font-semibold text-[#15803D]">
                    All {totalProducts} products are currently in stock.
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2 text-xs">
                    {outOfStockProducts.map((p) => (
                      <li key={p.id} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 font-bold text-amber-900">
                        {p.title}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Orders Tab */}
          {activeTab === 'orders' && <AdminStoreOrders onOrdersLoaded={setOrders} />}

          {/* Products & Stock Tab */}
          {activeTab === 'catalog' && (
            <AdminStoreCatalogSection
              products={products}
              onNotify={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
