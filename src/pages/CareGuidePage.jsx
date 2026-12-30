import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown } from 'lucide-react';
import { CARE_SECTIONS, CARE_GUIDES, getCareGuide, careGuidePath, careBookingLink } from '../data/careGuides';
import { CARE_ICONS } from '../components/careIcons';
import NotFoundPage from './NotFoundPage';

const sections = [['understand', 'Understand your concern'], ['approach', 'Our approach'], ['options', 'Care options'], ['first-session', 'Your first session'], ['progress', 'Follow-up'], ['questions', 'Common questions']];
const panel = 'scroll-mt-28 rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft sm:p-8';
const heading = 'text-xl font-extrabold tracking-tight text-brand-navy sm:text-2xl';

export default function CareGuidePage({ section, onSelectSpecialty }) {
  const { slug } = useParams();
  const guide = getCareGuide(section, slug);
  if (!guide) return <NotFoundPage />;
  const config = CARE_SECTIONS[section];
  const Icon = CARE_ICONS[guide.icon];
  const bookingLink = careBookingLink(guide);
  const bookingState = { careGuide: { section: guide.section, slug: guide.slug } };
  return (
    <div className="bg-slate-50 py-8 sm:py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Link to={`/${section}`} className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand-navy"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to {config.label}</Link>
        <header className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 sm:p-10">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-green-dark"><Icon className="h-5 w-5" aria-hidden="true" />{config.label} care guide</span>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">{guide.title}</h1>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-slate-700">{guide.summary}</p>
          <p className="mt-5 max-w-3xl border-l-2 border-brand-green pl-4 text-sm font-medium leading-relaxed text-brand-navy">{guide.reassurance}</p>
        </header>
        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-6">
            <nav aria-label="On this care guide" className="flex flex-wrap gap-2">
              {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-brand-navy hover:border-brand-green">{label}</a>)}
            </nav>
            <section id="understand" className={panel} aria-labelledby="understand-title">
              <h2 id="understand-title" className={heading}>What you may be experiencing</h2>
              <ul className="mt-5 space-y-4">
                {guide.experiences.map(text => <li key={text} className="flex items-start gap-3 text-sm leading-relaxed text-slate-600"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-green-dark" aria-hidden="true" />{text}</li>)}
              </ul>
              <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">These examples are conversation starters, not a checklist for diagnosis. Your experience may be different.</p>
            </section>
            <section id="approach" className={panel} aria-labelledby="approach-title"><h2 id="approach-title" className={heading}>How we approach your concern</h2><p className="mt-4 text-sm leading-relaxed text-slate-600">{guide.assessment}</p></section>
            <section id="options" className={panel} aria-labelledby="options-title">
              <h2 id="options-title" className={heading}>Care options to discuss together</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">Your clinician can explain which options fit your assessment, preferences and goals.</p>
              <div className="mt-5 space-y-5">{guide.options.map(([title, text], index) => <div key={title} className="flex gap-4"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-sm font-bold text-brand-green-dark">{index + 1}</span><div><h3 className="text-base font-bold text-brand-navy">{title}</h3><p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p></div></div>)}</div>
            </section>
            <section id="first-session" className={panel} aria-labelledby="first-session-title">
              <h2 id="first-session-title" className={heading}>What your first session could look like</h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">{guide.firstSession}</p>
              <div className="mt-5 rounded-2xl bg-slate-50 p-5"><h3 className="text-base font-bold text-brand-navy">Before your appointment</h3><ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">{guide.preparation.map(text => <li key={text}>{text}</li>)}</ul></div>
            </section>
            <section id="progress" className={panel} aria-labelledby="progress-title"><h2 id="progress-title" className={heading}>Follow-up that fits your progress</h2><p className="mt-4 text-sm leading-relaxed text-slate-600">{guide.progress}</p><p className="mt-4 text-sm leading-relaxed text-slate-600">Ask when to return, how to raise concerns between visits and what each follow-up costs. Progress and treatment duration vary.</p></section>
            <section id="questions" className={panel} aria-labelledby="questions-title">
              <h2 id="questions-title" className={heading}>Questions you might have</h2>
              <div className="mt-4 divide-y divide-slate-100">{guide.faqs.map(([question, answer]) => <details key={question} className="group py-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-brand-navy">{question}<ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" /></summary><p className="mt-3 pr-5 text-sm leading-relaxed text-slate-600">{answer}</p></details>)}</div>
            </section>
            <section className="rounded-2xl border border-slate-200 p-5 text-xs leading-relaxed text-slate-500" aria-labelledby="guide-sources-title">
              <h2 id="guide-sources-title" className="text-sm font-bold text-slate-700">About this guide & further reading</h2>
              <p className="mt-2">General patient information, not a diagnosis or an individual treatment plan. The external sources below explain care principles; local services and arrangements differ.</p>
              <ul className="mt-3 space-y-2">{guide.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-navy underline underline-offset-4">{source.title}<span className="sr-only"> (opens in a new tab)</span></a></li>)}</ul>
            </section>
          </div>
          <aside className="space-y-5 lg:sticky lg:top-28" aria-label="Your next step">
            <div className="rounded-3xl bg-brand-navy p-6 text-white">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">When you feel ready</span>
              <h2 className="mt-3 text-xl font-extrabold">Start with a conversation</h2>
              <p className="mt-3 text-sm leading-relaxed text-blue-100">Explore {section === 'psychiatry' ? 'psychiatrists' : 'rehabilitation specialists'}, compare their profiles and fees, and choose who you would like to speak with.</p>
              <Link to={bookingLink} state={bookingState} onClick={() => onSelectSpecialty?.(config.specialty)} className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand-green px-4 py-3 text-sm font-bold text-white hover:bg-brand-green-dark">Find a specialist<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              <p className="mt-4 text-xs leading-relaxed text-blue-100">You can explore profiles before choosing an appointment.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-sm font-bold text-brand-navy">Your comfort matters</h2><p className="mt-2 text-sm leading-relaxed text-slate-600">Ask for an explanation, discuss your preferences and check confidentiality arrangements.</p><Link to="/privacy-standards" className="mt-3 inline-flex min-h-11 items-center text-sm font-bold text-brand-green-dark underline underline-offset-4">Read our privacy information</Link></div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-950"><h2 className="font-bold">Need urgent help?</h2><p className="mt-2">Routine online appointments are not an emergency service. If you are in immediate danger or need urgent medical attention, contact local emergency services or go to the nearest emergency department.</p></div>
          </aside>
        </div>
        <section className="mt-12" aria-labelledby="related-guides-title"><h2 id="related-guides-title" className={heading}>Keep exploring {config.label.toLowerCase()} care</h2><div className="mt-5 grid gap-4 sm:grid-cols-2">{CARE_GUIDES.filter(item => item.section === section && item.slug !== guide.slug).map(item => <Link key={item.slug} to={careGuidePath(item)} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm font-bold text-brand-navy hover:border-brand-green">{item.title}<ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" /></Link>)}</div></section>
      </div>
    </div>
  );
}
