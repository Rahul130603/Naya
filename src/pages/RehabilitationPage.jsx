import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  HeartPulse,
  Lock,
  RefreshCw,
  ShieldCheck,
  SunMoon,
  ThumbsUp,
  Unplug,
  Video,
} from 'lucide-react';
import { DOCTORS } from '../data/healthcareData';
import { CareConcernExplorer, CareApproach, CareFirstSession } from '../components/CareExploration';

const PROGRAMS = [
  {
    id: 'pelvic-floor',
    badge: '4-Week Program',
    title: 'Pelvic Floor & Sexual Recovery',
    price: '₹2,499',
    icon: HeartPulse,
    accent: 'border-emerald-200',
    badgeClass: 'bg-emerald-100 text-[#15803D]',
    desc: 'Assessment-led support for pelvic discomfort, physical confidence and recovery after a procedure, where rehabilitation is appropriate.',
    includes: [
      'Initial specialist assessment (Video/Audio)',
      'Structured weekly pelvic floor & breathing drills',
      '2 follow-up doctor/physio check-in sessions',
      'Private digital progress tracker',
    ],
    curriculum: [
      { week: 'Week 1', title: 'Clinical Assessment & Baseline', detail: 'One-on-one evaluation of pain/control triggers, breathwork onboarding, and gentle tension-release exercises.' },
      { week: 'Week 2', title: 'Muscle Awareness & Control', detail: 'Assessment-led relaxation, coordination or strengthening practice, where appropriate, with an individual home plan.' },
      { week: 'Week 3', title: 'Progressive Confidence Building', detail: 'A specialist review of comfort, everyday function and the suitability of the current plan.' },
      { week: 'Week 4', title: 'Review & Long-Term Plan', detail: 'Review of comfort, agreed goals and any ongoing support or changes to the plan.' },
    ],
  },
  {
    id: 'habit-recovery',
    badge: '8-Week Program',
    title: 'Habit & Digital Wellbeing Support',
    price: '₹3,999',
    icon: Unplug,
    accent: 'border-blue-200',
    badgeClass: 'bg-blue-100 text-[#0B3B82]',
    desc: 'Assessment-led support when pornography use or digital habits interfere with daily life, relationships or personal goals.',
    includes: [
      'Initial assessment and discussion of suitable specialist support',
      'Psychological support and agreed between-session practice',
      '4 confidential video/audio coaching check-ins',
      'A plan for maintaining changes and discussing setbacks',
    ],
    curriculum: [
      { week: 'Weeks 1–2', title: 'Intake & Trigger Mapping', detail: 'Non-judgmental baseline review, identifying stress/boredom cues, and setting realistic digital boundaries.' },
      { week: 'Weeks 3–4', title: 'Coping Skills & Routine Review', detail: 'Discuss practical coping tools, sleep routines and manageable alternatives to habits you want to change.' },
      { week: 'Weeks 5–6', title: 'Real-World Confidence Reset', detail: 'Review daily goals, discuss feelings about progress and adjust support around your needs.' },
      { week: 'Weeks 7–8', title: 'Relapse Prevention Plan', detail: 'Final review, long-term accountability checklist, and optional maintenance support sessions.' },
    ],
  },
  {
    id: 'vitality-rebuild',
    badge: '4-Week Program',
    title: 'Stress, Sleep & Vitality Rebuild',
    price: '₹2,199',
    icon: SunMoon,
    accent: 'border-teal-200',
    badgeClass: 'bg-teal-100 text-teal-800',
    desc: 'Support for daily routines, sleep and activity goals after a review of stress, energy and relevant health concerns.',
    includes: [
      'Doctor review and discussion of investigations if appropriate',
      'Personalised sleep and daily-routine guidance',
      '2 follow-up consultations with action plan tweaks',
      'Care guidance and follow-up notes',
    ],
    curriculum: [
      { week: 'Week 1', title: 'Stress & Lab Baseline', detail: 'Doctor consultation covering fatigue, sleep debt, stress triggers, and optional hormone test guidance.' },
      { week: 'Week 2', title: 'Sleep & Routine Review', detail: 'Circadian sleep routine, evening wind-down protocol, and realistic nutrition/energy adjustments.' },
      { week: 'Week 3', title: 'Stamina & Routine Tuning', detail: 'Mid-point clinician check-in to optimize energy, focus, and daily physical conditioning.' },
      { week: 'Week 4', title: 'Sustainable Vitality Plan', detail: 'Long-term habit blueprint to protect stamina, sleep quality, and mood balance.' },
    ],
  },
];

const MATCHER_OPTIONS = [
  { id: 'pelvic-floor', label: 'Pain, tightness, PE control, or post-procedure recovery', hint: 'Physical / Pelvic rehab' },
  { id: 'habit-recovery', label: 'Breaking porn / compulsive digital habits & guilt cycles', hint: 'Behavioral / CBT rehab' },
  { id: 'vitality-rebuild', label: 'Chronic stress, poor sleep, low energy, or stamina dip', hint: 'Lifestyle / Vitality rehab' },
];

const FAQS = [
  {
    q: 'Can I attend rehabilitation sessions with my camera turned off?',
    a: 'Yes. Every consultation room supports audio-only mode. You can turn your camera on or off anytime according to your comfort.',
  },
  {
    q: 'What name will appear on my billing statement and messages?',
    a: 'Ask the care team what will appear on receipts, payment statements and reminders before booking.',
  },
  {
    q: 'What if I miss a weekly check-in or need to reschedule?',
    a: 'Contact the care team to check available alternatives and the cancellation or rescheduling terms for your booking.',
  },
  {
    q: 'Are these programs supervised by real medical professionals?',
    a: 'Check the clinician profile and qualifications for your chosen service. Ask who will lead each part of your care and whether a referral is needed.',
  },
  {
    q: 'How quickly will I know which program is right for me?',
    a: 'The explorer helps you compare options. An individual assessment is needed to discuss which type of support is appropriate.',
  },
];

export default function RehabilitationPage({ selectedCity, onStartVideoConsult, onSelectSpecialty }) {
  const [activeProgramId, setActiveProgramId] = useState('pelvic-floor');
  const [matchedId, setMatchedId] = useState(null);
  const [openFaq, setOpenFaq] = useState(0);

  const rehabDoctors = useMemo(
    () => DOCTORS.filter((doc) => doc.specialty === 'Rehabilitation Specialist'),
    [],
  );

  const activeProgram = PROGRAMS.find((p) => p.id === activeProgramId) || PROGRAMS[0];
  const matchedProgram = PROGRAMS.find((p) => p.id === matchedId) || null;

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
              <RefreshCw className="h-3.5 w-3.5 text-[#16A34A]" />
              Guided Recovery Programs
            </span>

            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#0B3B82] sm:text-4xl lg:text-[40px]">
              Recovery support, built around you
            </h1>

            <p className="mt-3 max-w-3xl text-sm font-semibold leading-relaxed text-slate-700 sm:text-base lg:text-lg">
              Explore support for physical recovery, habits and daily wellbeing in {selectedCity || 'India'}. Understand the approach before choosing a programme.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="#explore-concerns" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-green px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-brand-green-dark">
                <span>Explore Your Concern</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <Link
                to="/consult-sexologist?specialty=Rehabilitation%20Specialist"
                onClick={() => onSelectSpecialty?.('Rehabilitation Specialist')}
                className="inline-flex items-center gap-2 rounded-full border border-[#0B3B82]/25 bg-white px-6 py-3 text-sm font-bold text-[#0B3B82] shadow-xs transition hover:border-[#0B3B82] hover:bg-blue-50/40"
              >
                <Compass className="h-4 w-4" />
                <span>Meet Rehab Specialists</span>
              </Link>
            </div>
          </div>
        </div>

        <CareConcernExplorer section="rehabilitation" />
        <CareApproach section="rehabilitation" />
        <CareFirstSession section="rehabilitation" />

        {/* Programs Grid */}
        <div className="mb-12">
          <div className="mb-6">
            <h2 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
              Choose Your Recovery Track
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Explore the listed fees and inclusions. Confirm suitability, clinician availability and follow-up arrangements before choosing a programme.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {PROGRAMS.map((program) => {
              const Icon = program.icon;
              return (
                <div
                  key={program.id}
                  className={`flex flex-col rounded-3xl border ${program.accent} bg-white p-6 shadow-card-soft transition hover:-translate-y-0.5 hover:shadow-md sm:p-7`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#16A34A]">
                      <Icon className="h-6 w-6" />
                    </div>
                    <span className={`rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${program.badgeClass}`}>
                      {program.badge}
                    </span>
                  </div>

                  <h3 className="mt-5 text-lg font-extrabold text-[#0B3B82]">{program.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{program.desc}</p>

                  <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700">
                    {program.includes.map((item) => (
                      <div key={item} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-auto pt-6">
                    <div className="mb-3 flex items-baseline justify-between">
                      <span className="text-xs font-semibold text-slate-500">Program Fee</span>
                      <span className="text-2xl font-black text-[#0B3B82]">{program.price}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { onSelectSpecialty?.('Rehabilitation Specialist'); window.location.hash = 'rehab-specialists'; }}
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0B3B82] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#072658]"
                    >
                      <Video className="h-4 w-4" />
                      <span>Start Assessment</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="mb-5 text-sm leading-relaxed text-slate-600">The journeys below illustrate a possible programme structure. Your clinician may change the activities, pace or duration after assessment. Programme length is not a guaranteed recovery time.</p>
        {/* 2. Interactive Week-by-Week Curriculum Preview */}
        <div className="mb-12 rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft sm:p-8">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
            Week-by-Week Program Preview
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Select a track to explore an example structure. Your clinician can adapt it to your needs.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            {PROGRAMS.map((program) => (
              <button
                key={program.id}
                type="button"
                aria-pressed={activeProgramId === program.id}
                onClick={() => setActiveProgramId(program.id)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                  activeProgramId === program.id
                    ? 'bg-[#0B3B82] text-white shadow-sm'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0B3B82]/40'
                }`}
              >
                {program.title}
              </button>
            ))}
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {activeProgram.curriculum.map((phase) => (
              <div key={phase.week} className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-5">
                <span className="inline-flex rounded-lg bg-[#16A34A] px-2.5 py-1 text-[11px] font-black text-white">
                  {phase.week}
                </span>
                <h3 className="mt-3 text-sm font-extrabold text-[#0B3B82]">{phase.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{phase.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* 4. Explore Care Options Matcher */}
        <div className="mb-12 rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 shadow-card-soft sm:p-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#15803D] shadow-xs">
              <Compass className="h-3.5 w-3.5" /> Explore Care Options
            </span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-[#0B3B82]">
              Not Sure Which Rehab Track Fits You?
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose a topic to explore. This is general information; an assessment determines suitable care.
            </p>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {MATCHER_OPTIONS.map((opt) => {
              const selected = matchedId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setMatchedId(opt.id);
                    setActiveProgramId(opt.id);
                  }}
                  className={`rounded-2xl border p-4 text-left transition ${
                    selected
                      ? 'border-[#16A34A] bg-white shadow-md ring-2 ring-[#16A34A]/20'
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

          {matchedProgram && (
            <div role="status" className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0B3B82] p-5 text-white">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                  A Programme to Explore
                </p>
                <p className="mt-0.5 text-lg font-extrabold">
                  {matchedProgram.title} — {matchedProgram.badge} ({matchedProgram.price})
                </p>
              </div>
              <button
                type="button"
                onClick={() => { onSelectSpecialty?.('Rehabilitation Specialist'); window.location.hash = 'rehab-specialists'; }}
                className="inline-flex items-center gap-2 rounded-full bg-[#16A34A] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#15803D]"
              >
                <Video className="h-4 w-4" />
                <span>Discuss with a Specialist</span>
              </button>
            </div>
          )}
        </div>

        {/* 1. Meet Our Rehabilitation Specialists */}
        <div id="rehab-specialists" className="mb-12 scroll-mt-28">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#0B3B82]">
                Meet Our Rehabilitation Specialists
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Work directly with verified clinicians supervising every recovery track.
              </p>
            </div>
            <Link
              to="/consult-sexologist?specialty=Rehabilitation%20Specialist"
              onClick={() => onSelectSpecialty?.('Rehabilitation Specialist')}
              className="text-xs font-bold text-[#15803D] hover:underline"
            >
              View All Rehab Specialists →
            </Link>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {rehabDoctors.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-card-soft sm:flex-row sm:items-start"
              >
                <img
                  src={doc.photo}
                  alt={doc.name}
                  className="h-24 w-24 shrink-0 rounded-2xl border border-emerald-100 object-cover object-top shadow-xs"
                />
                <div className="flex-1 min-w-0">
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
                      to="/consult-sexologist?specialty=Rehabilitation%20Specialist"
                      onClick={() => onSelectSpecialty?.('Rehabilitation Specialist')}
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

        {/* 5. Rehabilitation FAQs Accordion */}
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

        {/* Trust Footer Strip */}
        <div className="grid gap-4 rounded-3xl bg-[#0B3B82] p-6 text-white sm:grid-cols-2 sm:p-8">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div>
              <h3 className="text-sm font-bold">Privacy &amp; Care Information</h3>
              <p className="mt-1 text-xs text-blue-100">
                Read our privacy information and ask how records, receipts and reminders are handled before booking.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div>
              <h3 className="text-sm font-bold">Supervised by Verified Clinicians</h3>
              <p className="mt-1 text-xs text-blue-100">
                Every track is overseen by qualified doctors, physiotherapists, or licensed mental health professionals.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
