import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Lock,
  ShieldCheck,
  Stethoscope,
  ThumbsUp,
  Video,
  XCircle,
} from 'lucide-react';
import { DOCTORS } from '../data/healthcareData';
import { CareConcernExplorer, CareApproach, CareFirstSession } from '../components/CareExploration';

const SELF_CHECK_OPTIONS = [
  {
    id: 'psychiatrist-meds',
    hint: 'Medical Review',
    label: 'Low libido or delayed climax after starting anxiety / depression tablets (SSRIs)',
    recommendation: 'MD Psychiatrist',
    reason: 'A psychiatrist can review symptoms and your prescription and discuss suitable options. Do not stop or change medicines without advice from your prescriber.',
    ctaLabel: 'Consult MD Psychiatrist',
    specialty: 'Psychiatrist',
  },
  {
    id: 'psychiatrist-mood',
    hint: 'Mood & Sleep',
    label: 'Persistent low mood, panic attacks, or chronic sleep issues affecting daily life',
    recommendation: 'MD Psychiatrist',
    reason: 'A clinical medical assessment helps identify underlying mood, stress, or sleep disorders and build a structured care plan.',
    ctaLabel: 'Book Psychiatry Consult',
    specialty: 'Psychiatrist',
  },
  {
    id: 'therapist-anxiety',
    hint: 'Talk Therapy',
    label: 'Performance anxiety, guilt, overthinking, or relationship communication blocks',
    recommendation: 'Psychologist / Sex Therapist',
    reason: 'Guided CBT, mindfulness, and couples sessions help break anxiety loops without necessarily needing medication.',
    ctaLabel: 'Explore Therapists',
    specialty: 'Psychologist & Sex Therapist',
  },
];

const MYTHS_VS_FACTS = [
  {
    myth: 'Seeing a psychiatrist means my problem is extreme or permanent.',
    fact: 'Just like seeing a doctor for BP or sleep, mental & intimate health check-ins are routine preventive care.',
  },
  {
    myth: 'Psychiatric medicines are always addictive and lifelong.',
    fact: 'The benefits, risks and duration depend on the medicine and your needs. Ask your prescriber before changing or stopping treatment.',
  },
  {
    myth: 'Online consultations are not private enough for sensitive topics.',
    fact: 'Ask how consultations and records are handled, who can access them, and the limits of confidentiality before your appointment.',
  },
];

const FAQS = [
  {
    q: 'Can I keep my camera off during a psychiatry consultation?',
    a: 'Yes. You can use audio-only mode or toggle HD video on/off anytime inside your private consultation room.',
  },
  {
    q: 'Are digital prescriptions from online psychiatrists valid in India?',
    a: 'Ask the treating psychiatrist whether remote assessment and prescribing are suitable for your situation. Some medicines or assessments require an in-person visit.',
  },
  {
    q: 'Can a psychiatrist help with SSRI-related low libido or ED?',
    a: 'A psychiatrist can assess changes in sexual function and discuss possible causes and treatment options. Responses vary; do not change medicines without advice from your prescriber.',
  },
  {
    q: 'What appears on my payment statement or reminders?',
    a: 'Ask the care team what will appear on receipts, payment statements and reminders before booking.',
  },
  {
    q: 'Can I reschedule my appointment if something comes up?',
    a: 'Check available alternatives and the cancellation or rescheduling terms with the care team before changing your booking.',
  },
];

export default function PsychiatryPage({ selectedCity, onStartVideoConsult, onSelectSpecialty }) {
  const [selectedCheckId, setSelectedCheckId] = useState(null);
  const [openFaq, setOpenFaq] = useState(0);

  const psychiatrists = useMemo(
    () => DOCTORS.filter((doc) => doc.specialty === 'Psychiatrist'),
    [],
  );

  const selectedCheck = SELF_CHECK_OPTIONS.find((item) => item.id === selectedCheckId) || null;

  const handleBrowsePsychiatrists = () => {
    if (onSelectSpecialty) onSelectSpecialty('Psychiatrist');
  };

  return (
    <div className="min-h-screen bg-slate-50 py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Hero Banner */}
        <div
          className="relative mb-10 w-full overflow-hidden rounded-3xl border border-emerald-200/90 bg-cover bg-center bg-no-repeat p-8 shadow-sm sm:p-10 lg:p-12"
          style={{
            backgroundImage: `url('/condition-banner-bg.png')`,
            backgroundColor: '#F3FAF4',
          }}
        >
          <div className="relative z-10 max-w-4xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#0B3B82] shadow-xs">
              <Brain className="h-3.5 w-3.5 text-[#16A34A]" />
              Mind &amp; Intimate Mental Health
            </span>

            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#0B3B82] sm:text-4xl lg:text-[40px]">
              Confidential Psychiatry Care in {selectedCity || 'India'}
            </h1>

            <p className="mt-3 max-w-3xl text-sm font-semibold leading-relaxed text-slate-700 sm:text-base lg:text-lg">
              Explore support for anxiety, mood, sleep and medication-related concerns. Learn how assessment works before choosing a psychiatrist.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="#explore-concerns" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-green px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-brand-green-dark">
                <span>Explore Your Concern</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <Link
                to="/consult-sexologist?specialty=Psychiatrist"
                onClick={handleBrowsePsychiatrists}
                className="inline-flex items-center gap-2 rounded-full border border-[#0B3B82]/25 bg-white px-6 py-3 text-sm font-bold text-[#0B3B82] shadow-xs transition hover:border-[#0B3B82] hover:bg-blue-50/40"
              >
                <Stethoscope className="h-4 w-4" />
                <span>Browse Psychiatrists</span>
              </Link>
            </div>
          </div>
        </div>

        <CareConcernExplorer section="psychiatry" />
        <CareApproach section="psychiatry" />
        <CareFirstSession section="psychiatry" />

        {/* Psychiatrist vs Psychologist Comparison */}
        <div className="mb-12 grid gap-5 xl:grid-cols-3">
          <div className="rounded-3xl border-2 border-[#0B3B82]/15 bg-white p-6 shadow-card-soft sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-[#0B3B82] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                Psychiatrist (MD)
              </span>
              <span className="text-xs font-bold text-[#16A34A]">Can Prescribe Medicines</span>
            </div>
            <h2 className="mt-4 text-xl font-extrabold text-[#0B3B82]">
              Medical Diagnosis &amp; Treatment Plans
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Best when symptoms affect daily life, sleep, mood, or require clinical medication adjustment.
            </p>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
              {[
                'Diagnoses anxiety, depression, OCD & sleep disorders',
                'Adjusts medicines causing low libido or ED (e.g., SSRIs)',
                'Discusses whether online treatment or an in-person review is appropriate',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-6 shadow-card-soft sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-[#16A34A] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                Psychologist / Therapist
              </span>
              <span className="text-xs font-bold text-[#0B3B82]">Therapy &amp; Counseling</span>
            </div>
            <h2 className="mt-4 text-xl font-extrabold text-[#0B3B82]">
              Talk Therapy, CBT &amp; Couples Support
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Best for behavioral patterns, performance anxiety, guilt, confidence, and relationship skills.
            </p>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
              {[
                'Structured CBT & mindfulness techniques for anxiety',
                'Couples communication & intimacy rebuilding sessions',
                'Can coordinate psychological support with your psychiatrist where appropriate',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B3B82]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft sm:p-7">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-green-dark">Rehabilitation specialist</span>
            <h2 className="mt-4 text-xl font-extrabold text-brand-navy">Function, comfort &amp; recovery goals</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Rehabilitation focuses on daily function and individual recovery goals. The professional involved depends on your needs, such as a rehabilitation doctor or pelvic health physiotherapist.</p>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">Explore physical recovery, habits and daily wellbeing support, and ask whether an in-person assessment is needed.</p>
            <Link to="/rehabilitation" className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand-green-dark">Explore rehabilitation <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
        </div>

        {/* 1. Meet Our Psychiatrists */}
        <div className="mb-12">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
                Meet Our Psychiatrists
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Consult verified MD Psychiatrists for confidential, judgment-free clinical care.
              </p>
            </div>
            <Link
              to="/consult-sexologist?specialty=Psychiatrist"
              onClick={handleBrowsePsychiatrists}
              className="text-xs font-bold text-[#15803D] hover:underline"
            >
              View All Psychiatrists →
            </Link>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {psychiatrists.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft sm:flex-row sm:items-start"
              >
                <img
                  src={doc.photo}
                  alt={doc.name}
                  className="h-24 w-24 shrink-0 rounded-2xl border border-blue-100 object-cover object-top shadow-xs"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-extrabold text-[#0B3B82]">{doc.name}</h3>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-[#15803D]">
                      <ThumbsUp className="h-3 w-3" /> {doc.rating}%
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-slate-500">{doc.degree}</p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{doc.about}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#16A34A]" /> {doc.experience}+ yrs exp
                    </span>
                    <span>•</span>
                    <span>{doc.area}, {doc.city}</span>
                    <span>•</span>
                    <span className="font-bold text-[#0B3B82]">Video ₹{doc.videoFee}</span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onStartVideoConsult?.(doc)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#15803D]"
                    >
                      <Video className="h-3.5 w-3.5" />
                      <span>Book Private Consult</span>
                    </button>
                    <Link
                      to="/consult-sexologist?specialty=Psychiatrist"
                      onClick={handleBrowsePsychiatrists}
                      className="inline-flex items-center rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-[#0B3B82] transition hover:bg-slate-50"
                    >
                      View Profile
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Explore Care Options Matcher */}
        <div className="mb-12 rounded-3xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-6 shadow-card-soft sm:p-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#0B3B82] shadow-xs">
              <Compass className="h-3.5 w-3.5 text-[#16A34A]" /> Explore Care Options
            </span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-[#0B3B82]">
              Should You See a Psychiatrist or a Therapist?
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose a topic to learn about possible starting points. This is not a diagnosis or clinical triage.
            </p>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {SELF_CHECK_OPTIONS.map((opt) => {
              const selected = selectedCheckId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedCheckId(opt.id)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    selected
                      ? 'border-[#0B3B82] bg-white shadow-md ring-2 ring-[#0B3B82]/15'
                      : 'border-slate-200 bg-white hover:border-[#0B3B82]/40'
                  }`}
                >
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#15803D]">
                    {opt.hint}
                  </span>
                  <p className="mt-1 text-sm font-bold text-[#0B3B82]">{opt.label}</p>
                </button>
              );
            })}
          </div>

          {selectedCheck && (
            <div role="status" className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0B3B82] p-5 text-white">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                  A Possible Starting Point: {selectedCheck.recommendation}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-blue-100 sm:text-sm">
                  {selectedCheck.reason}
                </p>
              </div>
              <Link
                to={`/consult-sexologist?specialty=${encodeURIComponent(selectedCheck.specialty)}`}
                onClick={() => onSelectSpecialty?.(selectedCheck.specialty)}
                className="inline-flex items-center gap-2 rounded-full bg-[#16A34A] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#15803D]"
              >
                <span>{selectedCheck.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>

        {/* 4. Myths vs Facts */}
        <div className="mb-12">
          <div className="mb-6">
            <h2 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
              Common Myths vs Medical Facts
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Honest, stigma-free clarity before you take your first step.
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {MYTHS_VS_FACTS.map((item) => (
              <div key={item.myth} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft">
                <div className="flex items-start gap-2.5 text-sm font-semibold text-rose-700">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{item.myth}</span>
                </div>
                <div className="mt-4 flex items-start gap-2.5 border-t border-slate-100 pt-4 text-sm font-semibold text-[#15803D]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{item.fact}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 5. Psychiatry FAQs Accordion */}
        <div className="mb-12 rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft sm:p-8">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
            Frequently Asked Questions
          </h2>
          <div className="mt-5 divide-y divide-slate-100">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="py-3.5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left"
                  >
                    <span className="text-sm font-bold text-[#0B3B82] sm:text-base">{faq.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                        isOpen ? 'rotate-180 text-[#16A34A]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 pr-6 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Telepsychiatry & Privacy Strip */}
        <div className="mb-8 grid gap-4 rounded-3xl bg-[#0B3B82] p-6 text-white sm:grid-cols-3 sm:p-8">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div>
              <h3 className="text-sm font-bold">Camera-Optional Privacy</h3>
              <p className="mt-1 text-xs text-blue-100">
                Choose audio-only or HD video freely inside your private consultation room.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div>
              <h3 className="text-sm font-bold">Appointment Availability</h3>
              <p className="mt-1 text-xs text-blue-100">
                Check the available dates, session format and fees for your chosen clinician.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div>
              <h3 className="text-sm font-bold">Check Specialist Credentials</h3>
              <p className="mt-1 text-xs text-blue-100">
                Review each clinician’s qualifications and professional registration. Psychiatrists and psychologists have different training and roles.
              </p>
            </div>
          </div>
        </div>

        {/* India Telepsychiatry Safety & Crisis Notice */}
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="text-xs leading-relaxed text-amber-950 sm:text-sm">
              <p className="font-bold">Telepsychiatry &amp; Emergency Support Notice</p>
              <p className="mt-1">
                Online care has limits. Your clinician will advise whether an in-person assessment is needed and which treatments can be offered remotely. Routine appointments are not an emergency service. If you need urgent medical help or are in immediate danger, contact local emergency services or visit the nearest emergency department.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
