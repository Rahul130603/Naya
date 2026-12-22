import React from 'react';
import { Link } from 'react-router-dom';
import { Home, Stethoscope, Sparkles } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <section className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl mx-auto text-center bg-white rounded-3xl border border-slate-200 shadow-card-soft p-8 sm:p-12">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-emerald-50 text-[#16A34A] font-black text-2xl mb-5">
          404
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B3B82] tracking-tight">
          Page not found
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
          The page you are looking for may have been moved or does not exist. You can return home or connect with a verified specialist below.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#0B3B82] hover:bg-[#072658] px-6 py-3 text-sm font-bold text-white transition shadow-sm"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <Link
            to="/consult-sexologist"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-6 py-3 text-sm font-bold text-[#15803D] transition"
          >
            <Stethoscope className="w-4 h-4" />
            <span>Consult Sexologist</span>
          </Link>
          <Link
            to="/ai"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 hover:bg-slate-50 px-6 py-3 text-sm font-bold text-slate-700 transition"
          >
            <Sparkles className="w-4 h-4 text-[#16A34A]" />
            <span>Ask Naya AI</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
