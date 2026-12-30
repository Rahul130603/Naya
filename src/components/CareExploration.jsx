import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageCircle, CheckCircle2 } from 'lucide-react';
import { CARE_GUIDES, CARE_SECTIONS, careGuidePath } from '../data/careGuides';
import { CARE_ICONS } from './careIcons';

export function CareConcernExplorer({ section }) {
  const config = CARE_SECTIONS[section];
  return (
    <section aria-labelledby={`${section}-explore-title`} className="mb-12 scroll-mt-28" id="explore-concerns">
      <span className="text-xs font-bold uppercase tracking-wider text-brand-green-dark">Understand before you decide</span>
      <h2 id={`${section}-explore-title`} className="mt-2 text-2xl font-extrabold tracking-tight text-brand-navy">What brings you here?</h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">{config.intro}</p>
      <div className="mt-6 grid gap-5 md:grid-cols-3">
        {CARE_GUIDES.filter(guide => guide.section === section).map(guide => {
          const Icon = CARE_ICONS[guide.icon];
          return (
            <Link key={guide.slug} to={careGuidePath(guide)} className="group flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft transition-colors hover:border-brand-green focus-visible:ring-2 focus-visible:ring-brand-navy">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#15803D] ring-1 ring-emerald-200/70"><Icon className="h-6 w-6 stroke-[2]" aria-hidden="true" /></span>
              <h3 className="mt-5 text-lg font-bold leading-snug text-brand-navy">{guide.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{guide.summary}</p>
              <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-brand-green-dark">Understand this concern <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
            </Link>
          );
        })}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">These guides help you explore care. They do not diagnose a condition or replace an individual assessment.</p>
    </section>
  );
}

export function CareApproach({ section }) {
  const config = CARE_SECTIONS[section];
  return (
    <section aria-labelledby={`${section}-approach-title`} className="mb-12 rounded-3xl border border-blue-100 bg-white p-6 shadow-card-soft sm:p-8">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-green-dark"><MessageCircle className="h-4 w-4" aria-hidden="true" /> How we approach your care</div>
      <h2 id={`${section}-approach-title`} className="mt-3 text-2xl font-extrabold tracking-tight text-brand-navy">{config.approachTitle}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">{config.approachIntro}</p>
      <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {config.approach.map(([title, text], index) => (
          <li key={title} className="rounded-2xl bg-slate-50 p-5">
            <span className="text-sm font-extrabold text-brand-green-dark">0{index + 1}</span>
            <h3 className="mt-3 text-base font-bold text-brand-navy">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex items-start gap-2 border-t border-slate-100 pt-5 text-sm leading-relaxed text-slate-600"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-green-dark" aria-hidden="true" /><p>You can ask questions, discuss alternatives and explain what feels comfortable. Ask your clinician about confidentiality and when information may need to be shared for safety.</p></div>
    </section>
  );
}

export function CareFirstSession({ section }) {
  return (
    <section className="mb-12 grid gap-6 rounded-3xl bg-brand-navy p-6 text-white sm:p-8 lg:grid-cols-2" aria-labelledby="care-first-session-title">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">Your first conversation</span>
        <h2 id="care-first-session-title" className="mt-3 text-2xl font-extrabold">You do not need the perfect words.</h2>
        <p className="mt-3 text-sm leading-relaxed text-blue-100">{section === 'rehabilitation' ? 'Start with what feels difficult and what you would like to do more comfortably. Your specialist can help you work out the next step.' : 'Start with how you have been feeling or what has changed in your day. Your psychiatrist can guide the conversation from there.'}</p>
        <p className="mt-4 text-sm font-semibold text-white">“I am not sure where to start. Can you help me explain?”</p>
      </div>
      <div className="rounded-2xl border border-white/20 p-5">
        <h3 className="text-base font-bold">A little preparation can help</h3>
        <ul className="mt-4 space-y-3 text-sm leading-relaxed text-blue-100">
          {['Note your main concern and when it started.', 'Keep your medicine list and relevant reports nearby.', 'Ask about options, fees, follow-up and any in-person assessment.', 'Tell your clinician about language or accessibility needs.'].map(item => <li key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-200" aria-hidden="true" />{item}</li>)}
        </ul>
      </div>
    </section>
  );
}
