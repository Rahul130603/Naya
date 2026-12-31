import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  Clock, 
  Calendar, 
  Video, 
  CheckCircle2, 
  ThumbsUp, 
  SlidersHorizontal,
  ShieldCheck,
  Lock
} from 'lucide-react';
import { DOCTORS, SPECIALTIES } from '../data/healthcareData';
import { formatTime, hasSavedSchedule, hydrateSchedule, loadSchedule, slotsForDate, subscribeSchedule } from '../lib/practiceSchedule';
import { getDoctorProfileOverride, hydratePublicDoctors, listPublicDoctors, subscribeRegistry } from '../lib/doctorRegistry';
import { fetchBookableDoctors, fetchDoctorAvailability } from '../lib/bookingApi';
import { getDemoCardAvailability, isDemoBookingPreviewEnabled } from '../lib/demoPreview';
import MagneticButton from './ui/MagneticButton';
import ShinyText from './ui/ShinyText';

const normalizeText = (value = '') => String(value).toLowerCase().replace(/[’']/g, "'").trim();

const matchesSpecialty = (docSpecialty = '', filterSpecialty = '') => {
  if (!filterSpecialty || filterSpecialty === 'All') return true;
  const doc = normalizeText(docSpecialty);
  const target = normalizeText(filterSpecialty);
  if (doc.includes(target) || target.includes(doc)) return true;
  const aliases = {
    'clinical sexologist': ['sexolog'],
    'andrologist & urologist': ['androlog', 'urolog'],
    "women's sexual health": ["women's sexual", 'female sexual'],
    'psychologist & sex therapist': ['psychosexual', 'sex therap', 'psycholog'],
    'venereologist / sti specialist': ['sti', 'venereolog', 'std'],
    'pelvic floor physiotherapist': ['pelvic'],
    'psychiatrist': ['psychiatr', 'mental health'],
    'rehabilitation specialist': ['rehab', 'recovery', 'addiction'],
  };
  return (aliases[target] || []).some((token) => doc.includes(token));
};

const parseLanguages = (languages) => {
  if (Array.isArray(languages) && languages.length) return languages;
  if (typeof languages === 'string' && languages.trim()) {
    return languages.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return ['Tamil', 'English'];
};

// Some profile photos point at remote URLs that can 404; fall back to a tidy
// initials avatar instead of the browser's broken-image placeholder.
const initialsAvatar = (name = '') => {
  const initials = name
    .replace(/^Dr\.?\s*/i, '')
    .trim()
    .split(/\s+/)
    .map((part) => part[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" fill="#E8F5EC"/><text x="80" y="100" font-family="Inter, system-ui, sans-serif" font-size="58" font-weight="700" fill="#15803D" text-anchor="middle">${initials}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
};

const resolveSpecialtyParam = (rawValue, specialties = SPECIALTIES) => {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed || normalizeText(trimmed) === 'all') return 'All';
  const normalized = normalizeText(trimmed);
  const exact = specialties.find((spec) => normalizeText(spec.name) === normalized);
  return exact ? exact.name : trimmed;
};

export default function DoctorDirectory({ 
  selectedCity, 
  selectedSpecialty, 
  setSelectedSpecialty,
  onBookAppointment,
  onStartVideoConsult,
  headingTag = 'h1',
}) {
  const HeadingTag = headingTag;
  const [searchParams, setSearchParams] = useSearchParams();
  const specialtyParam = searchParams.get('specialty');
  const doctorParam = searchParams.get('doctor');
  const [filterAvailability, setFilterAvailability] = useState('all'); // all | today | tomorrow
  const [sortBy, setSortBy] = useState('experience'); // experience | fee

  // Always synchronize filter state with URL so stale filters never persist across navigations.
  useEffect(() => {
    if (doctorParam) {
      setSelectedSpecialty('All');
      return;
    }
    setSelectedSpecialty(specialtyParam === null ? 'All' : resolveSpecialtyParam(specialtyParam));
  }, [specialtyParam, doctorParam, setSelectedSpecialty]);

  const handleSpecialtyChange = (nextSpecialty) => {
    setSelectedSpecialty(nextSpecialty);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('doctor');
    if (!nextSpecialty || nextSpecialty === 'All') {
      nextParams.delete('specialty');
    } else {
      nextParams.set('specialty', nextSpecialty);
    }
    setSearchParams(nextParams, { replace: true, state: null });
  };

  const handleClearDoctorFilter = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('doctor');
    nextParams.delete('specialty');
    setSelectedSpecialty('All');
    setSearchParams(nextParams, { replace: true, state: null });
  };

  // Approved clinicians live in the local registry & shared backend registry.
  const [registryVersion, setRegistryVersion] = useState(0);
  const [scheduleVersion, setScheduleVersion] = useState(0);
  const [serverDoctors, setServerDoctors] = useState([]);
  const [serverAvailMap, setServerAvailMap] = useState({});
  const [serverError, setServerError] = useState('');
  useEffect(() => {
    void hydratePublicDoctors();
    return subscribeRegistry(() => setRegistryVersion((value) => value + 1));
  }, []);
  useEffect(() => {
    const refresh = () => setScheduleVersion((value) => value + 1);
    const unsubscribe = subscribeSchedule(refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('nayacura:availability-published', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('nayacura:availability-published', refresh);
      window.clearInterval(timer);
    };
  }, []);

  // Fetch verified, non-demo bookable doctors and their live server availability.
  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetchBookableDoctors();
      if (!active) return;
      if (!res.ok) {
        setServerDoctors([]);
        setServerAvailMap({});
        setServerError(res.message || 'Live verified doctors could not be loaded.');
        return;
      }
      setServerError('');
      setServerDoctors(res.doctors);
      const entries = await Promise.all(
        res.doctors.map(async (doc) => {
          const mode = doc.onlineEnabled ? 'ONLINE' : 'IN_PERSON';
          const avail = await fetchDoctorAvailability(doc.slug, mode, 14);
          return [doc.id, avail];
        }),
      );
      if (!active) return;
      const nextMap = {};
      for (const [id, avail] of entries) nextMap[id] = avail;
      setServerAvailMap(nextMap);
    })();
    return () => { active = false; };
  }, [scheduleVersion, registryVersion]);

  const mappedServerDoctors = useMemo(() => (
    serverDoctors.map((doc) => {
      const feeRupees = typeof doc.feePaise === 'number' ? Math.round(doc.feePaise / 100) : 0;
      return {
        id: doc.id,
        slug: doc.slug,
        name: doc.name,
        specialty: doc.specializations?.[0]?.name || doc.title || 'Clinical Sexologist',
        degree: doc.title || 'Verified Specialist',
        experience: Number(doc.experienceYears) || 0,
        rating: doc.rating ?? null,
        reviewsCount: Number(doc.reviewCount) || 0,
        isRegistry: true,
        isServerBookable: true,
        isDemo: false,
        verified: true,
        city: doc.city || 'Chennai',
        area: '',
        clinicName: doc.clinicName || 'Nayacura Online Telehealth',
        clinicAddress: doc.city || 'Chennai',
        fee: feeRupees,
        videoFee: feeRupees,
        feePaise: doc.feePaise,
        timezone: doc.timezone || 'Asia/Kolkata',
        onlineEnabled: Boolean(doc.onlineEnabled),
        inPersonEnabled: Boolean(doc.inPersonEnabled),
        photo: doc.photoUrl || initialsAvatar(doc.name),
        languages: Array.isArray(doc.languages) && doc.languages.length ? doc.languages : ['English'],
        about: doc.bio || `${doc.name} is a verified clinician on Nayacura.`,
        services: ['Confidential Consultation', 'Verified Live Schedule'],
      };
    })
  ), [serverDoctors]);

  const registryDoctors = useMemo(() => {
    void registryVersion;
    const serverNames = new Set(mappedServerDoctors.map((d) => normalizeText(d.name)));
    const accounts = listPublicDoctors();
    return accounts
      .filter((account) =>
        !DOCTORS.some((doc) => doc.name.toLowerCase() === account.name.toLowerCase()) &&
        !serverNames.has(normalizeText(account.name)),
      )
      .map((account) => ({
        id: account.id,
        name: account.name,
        specialty: account.specialty || 'Clinical Sexologist',
        degree: [account.qualifications, account.university].filter(Boolean).join(' · '),
        experience: parseInt(String(account.experience || ''), 10) || 0,
        rating: null,
        reviewsCount: 0,
        isRegistry: true,
        isServerBookable: false,
        isDemo: false,
        city: account.city || 'Chennai',
        area: '',
        clinicName: account.clinicName || account.clinic || 'Nayacura Partner Clinic',
        clinicAddress: account.city || 'Chennai',
        fee: Number(account.fee) || 800,
        videoFee: Number(account.videoFee) || 599,
        photo: account.photoUrl || initialsAvatar(account.name),
        languages: parseLanguages(account.languages),
        about: account.about || `${account.name} is a verified ${account.specialty || 'sexual wellness specialist'} serving patients in ${account.city || 'Chennai'} with confidential, judgment-free care.`,
        services: ['Confidential Consultation', 'Private Follow-up'],
      }));
  }, [registryVersion, mappedServerDoctors]);

  /**
   * Authoritative availability resolution:
   * - Verified non-demo server doctors use live `/api/doctors/:slug/availability`.
   * - Demo cards may show labeled sample slots through the isolated preview.
   * - Unverified local entries have no slots.
   */
  const resolveCardAvailability = (doc) => {
    if (doc?.isServerBookable) {
      const avail = serverAvailMap[doc.id];
      if (!avail || !avail.ok || avail.bookable === false || !Array.isArray(avail.days) || avail.days.length === 0) {
        return {
          availableToday: false,
          hasPublishedSchedule: false,
          dayLabel: 'Schedule not published yet',
          slots: [],
        };
      }
      const firstDay = avail.days[0];
      const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: avail.timezone || 'Asia/Kolkata' }).format(new Date());
      return {
        availableToday: firstDay.date === todayIso,
        hasPublishedSchedule: true,
        dayLabel: firstDay.shortLabel || firstDay.label || firstDay.date,
        slots: (firstDay.slots || []).map((s) => ({
          label: s.label,
          startAt: s.startAt,
          endAt: s.endAt,
        })),
      };
    }
    const demoAvailability = getDemoCardAvailability(doc);
    if (demoAvailability) return demoAvailability;
    return {
      availableToday: false,
      hasPublishedSchedule: false,
      dayLabel: 'Availability paused',
      slots: [],
    };
  };

  // Verified server doctors come first; static demo cards follow and remain strictly unbookable.
  const serverIds = new Set(mappedServerDoctors.map((d) => String(d.id)));
  const serverSlugs = new Set(mappedServerDoctors.map((d) => String(d.slug || '')));
  const localMerged = [...registryDoctors, ...DOCTORS.map((doc) => ({ ...doc, isDemo: true }))]
    .filter((doc) => !serverIds.has(String(doc.id)) && !(doc.slug && serverSlugs.has(String(doc.slug))))
    .map((doc) => {
      const override = getDoctorProfileOverride(doc.email, doc.name);
      if (!override) return doc;
      return {
        ...doc,
        specialty: override.specialty || doc.specialty,
        clinicName: override.clinicName || override.clinic || doc.clinicName,
        city: override.city || doc.city,
        videoFee: override.videoFee ? Number(override.videoFee) : doc.videoFee,
        about: override.about || doc.about,
        photo: override.photoUrl || doc.photo,
      };
    });
  const allDoctors = [...mappedServerDoctors, ...localMerged];
  void serverError;

  // Actual counts derived from the live merged directory (never hardcoded placeholder numbers)
  const getSpecialtyCount = (specialtyName) =>
    allDoctors.filter((doc) => matchesSpecialty(doc.specialty, specialtyName)).length;

  // Filter Doctors
  const filteredDoctors = allDoctors.filter((doc) => {
    // Authoritative exact stable ID filter when linked from a verified Q&A answer
    if (doctorParam) {
      return String(doc.id || '').trim() === doctorParam.trim();
    }
    // Specialty filter
    if (selectedSpecialty && selectedSpecialty !== 'All') {
      if (!matchesSpecialty(doc.specialty, selectedSpecialty)) {
        return false;
      }
    }
    // Availability filter
    if (filterAvailability === 'today' && !resolveCardAvailability(doc).availableToday) {
      return false;
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
    if (sortBy === 'experience') return (b.experience || 0) - (a.experience || 0);
    if (sortBy === 'fee') return (a.fee || 0) - (b.fee || 0);
    return 0;
  });

  /** Extended slots read as a range so the extra time is obvious. */
  const slotPillLabel = (slot) => {
    if (!slot.extended || typeof slot.endMinutes !== 'number') return slot.label;
    const hh = `${String(Math.floor(slot.endMinutes / 60)).padStart(2, '0')}:${String(slot.endMinutes % 60).padStart(2, '0')}`;
    return `${slot.label} – ${formatTime(hh)} · 1h`;
  };

  return (
    <section id="doctor-directory" className="py-8 bg-slate-50 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Banner Card styled with user's mint green wave design */}
        <div 
          className="p-8 sm:p-10 rounded-3xl border border-emerald-200 shadow-sm mb-8 relative overflow-hidden transition-all bg-cover bg-center bg-no-repeat"
          style={{ 
            backgroundImage: `url('/condition-banner-bg.png')`,
            backgroundColor: '#F3FAF4'
          }}
        >
          <div className="relative z-10 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-emerald-200 text-[#0B3B82] text-xs font-bold uppercase tracking-wider shadow-sm">
              <Lock className="w-3.5 h-3.5 text-[#16A34A]" />
              <ShinyText text="100% Confidential & Judgment-Free Specialists" className="text-xs uppercase tracking-wider" />
            </span>
            
            <HeadingTag className="text-3xl sm:text-4xl font-extrabold mt-3.5 tracking-tight text-[#0B3B82]">
              Top Sexologists & Sexual Wellness Doctors in {selectedCity}
            </HeadingTag>
            
            <p className="mt-2.5 text-slate-700 font-semibold text-sm sm:text-base leading-relaxed">
              Consult sexual wellness, rehabilitation, and psychiatry specialists online via confidential video or audio call.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <MagneticButton
                onClick={() => onStartVideoConsult ? onStartVideoConsult() : null}
                className="flex items-center gap-2.5 px-6 py-3.5 bg-[#16A34A] hover:bg-[#15803D] text-white font-bold rounded-2xl shadow-md transition-all text-xs"
              >
                <Video className="w-4 h-4" />
                <span>Private Video / Audio Consult</span>
              </MagneticButton>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-white px-4 py-2.5 rounded-2xl border border-emerald-200 shadow-sm">
                <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                <span>Credential Review Process</span>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-white px-4 py-2.5 rounded-2xl border border-emerald-200 shadow-sm">
                <Lock className="w-4 h-4 text-[#16A34A]" />
                <span>100% Online • Video &amp; Audio</span>
              </div>
            </div>
          </div>
        </div>

        {/* Specialty Filter Scroll Bar */}
        <div className="mb-8 overflow-x-auto pb-2 scrollbar-none">
          <div className="flex items-center gap-2.5 min-w-max">
            <button
              onClick={() => handleSpecialtyChange('All')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition shadow-sm flex items-center gap-1.5 ${
                !selectedSpecialty || selectedSpecialty === 'All'
                  ? 'bg-brand-navy text-white shadow-md'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>All Specialists</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                !selectedSpecialty || selectedSpecialty === 'All'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}>
                {allDoctors.length}
              </span>
            </button>
            {SPECIALTIES.map((spec) => {
              const isSelected = selectedSpecialty === spec.name;
              const liveCount = getSpecialtyCount(spec.name);
              return (
                <button
                  key={spec.id}
                  onClick={() => handleSpecialtyChange(isSelected ? 'All' : spec.name)}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition shadow-sm flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-brand-green text-white shadow-md'
                      : 'bg-white text-slate-700 hover:bg-emerald-50 hover:text-brand-green border border-slate-200'
                  }`}
                >
                  <span>{spec.name}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {liveCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Single-Doctor Filter Banner */}
        {doctorParam && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-3 text-xs">
            <span className="font-bold text-[#0B3B82]">
              {filteredDoctors.length > 0
                ? `Showing selected specialist: ${filteredDoctors[0].name}`
                : 'Selected specialist profile could not be found in the current directory.'}
            </span>
            <button
              type="button"
              onClick={handleClearDoctorFilter}
              className="rounded-full bg-[#0B3B82] px-4 py-1.5 font-bold text-white transition hover:bg-[#072658]"
            >
              Show all specialists
            </button>
          </div>
        )}

        {/* Filter Controls Bar */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm mb-8 flex flex-wrap items-center justify-between gap-4">
          
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-2 flex items-center gap-1">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Filter by:
            </span>
            
            {/* Availability Filter */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                onClick={() => setFilterAvailability('all')}
                className={`px-3 py-1 rounded-lg transition ${filterAvailability === 'all' ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-600'}`}
              >
                Any Day
              </button>
              <button
                onClick={() => setFilterAvailability('today')}
                className={`px-3 py-1 rounded-lg transition ${filterAvailability === 'today' ? 'bg-emerald-500 text-white shadow-sm' : 'text-slate-600'}`}
              >
                Available Today
              </button>
            </div>
          </div>

          {/* Sort Dropdown */}
          <div className="flex w-full min-w-0 items-center gap-2 text-xs sm:w-auto">
            <span className="text-slate-500 font-medium">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort specialists"
              className="min-w-0 flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-green"
            >
              <option value="experience">Experience (High to Low)</option>
              <option value="fee">Consultation Fee (Low to High)</option>
            </select>
          </div>

        </div>

        {/* Doctor Cards List */}
        {filteredDoctors.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200">
            <Lock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-800">No specialists match your criteria</h3>
            <p className="text-sm text-slate-500 mt-1">Try resetting the specialty or availability filters.</p>
            <button
              onClick={() => {
                handleSpecialtyChange('All');
                setFilterAvailability('all');
              }}
              className="mt-4 px-5 py-2 rounded-full bg-brand-navy text-white text-xs font-bold hover:bg-brand-navy-dark transition"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredDoctors.map((doc) => {
              const availability = resolveCardAvailability(doc);
              const onlineFee = doc.videoFee || doc.fee;
              return (
              <div
                key={doc.id}
                className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card-soft transition-all duration-300 hover:border-brand-green/30 hover:shadow-xl sm:rounded-3xl sm:p-7"
              >
                <div className="flex flex-col gap-5 md:flex-row md:gap-6">

                  {/* Doctor Photo & Badges */}
                  <div className="flex flex-wrap items-start gap-4 md:shrink-0 md:flex-col md:gap-3">
                    <div className="relative shrink-0">
                      <img
                        src={doc.photo}
                        alt={doc.name}
                        loading="lazy"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (img.dataset.fallback) return;
                          img.dataset.fallback = 'true';
                          img.src = initialsAvatar(doc.name);
                        }}
                        className="h-20 w-20 rounded-2xl border-2 border-slate-100 object-cover shadow-md transition duration-300 group-hover:scale-[1.02] sm:h-28 sm:w-28"
                      />
                      {doc.isRegistry && (
                        <span
                          title="Enrolled clinician profile"
                          className="absolute -bottom-1.5 -right-1.5 grid place-items-center rounded-full bg-brand-green p-1 text-white shadow-md ring-2 ring-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 md:flex-none">
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold leading-none text-slate-600">
                        <ThumbsUp className="h-3 w-3 text-slate-500" aria-hidden="true" />
                        {doc.isRegistry
                          ? doc.reviewsCount > 0
                            ? `${doc.rating}% (${doc.reviewsCount} Stories)`
                            : 'No patient reviews yet'
                          : 'No patient reviews yet'}
                      </span>
                      {doc.experience > 0 && (
                        <span className="text-xs font-semibold text-slate-500">
                          {doc.experience} Years Experience
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Doctor Info Details */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xl font-bold leading-snug text-brand-navy transition group-hover:text-brand-green-dark sm:text-[22px]">
                          {doc.name}
                        </h3>
                        <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-500">
                          {doc.degree}
                        </p>
                        <p className="mt-1.5 text-sm font-bold text-brand-green">
                          {doc.specialty}
                        </p>
                      </div>

                      {/* Fee box — tablet & desktop */}
                      <div className="hidden shrink-0 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-right sm:block">
                        <div className="text-xs font-semibold text-slate-400">Online Consultation</div>
                        <div className="text-lg font-extrabold text-brand-navy">
                          ₹{onlineFee}
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-emerald-600">
                          Video or Audio Call
                        </div>
                      </div>
                    </div>

                    {/* Fee strip — phone */}
                    <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 sm:hidden">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Online Consultation</div>
                        <div className="text-[11px] font-semibold text-emerald-600">Video or Audio Call</div>
                      </div>
                      <div className="text-base font-extrabold text-brand-navy">₹{onlineFee}</div>
                    </div>

                    {/* About snippet */}
                    <p className="mt-4 text-[13px] leading-relaxed text-slate-600 line-clamp-2 sm:text-xs">
                      {doc.about}
                    </p>

                    {/* Online Consult Info & Languages */}
                    <div className="mt-4 grid grid-cols-1 gap-3 text-xs text-slate-600 sm:grid-cols-2">
                      <div className="flex items-start gap-2">
                        <Video className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-green" />
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800">100% Online Consultation</span>
                          <p className="text-slate-500">Video &amp; Audio Call supported · {doc.city}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2">
                        <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" />
                        <div className="min-w-0">
                          {availability.isDemo ? (
                            <span className="font-bold text-emerald-600">Tomorrow</span>
                          ) : availability.availableToday ? (
                            <span className="font-bold text-emerald-600">Available Today (Private Online Room)</span>
                          ) : availability.hasPublishedSchedule ? (
                            <span className="font-bold text-amber-600">Next Available {availability.dayLabel}</span>
                          ) : (
                            <span className="font-bold text-slate-600">Schedule not published yet</span>
                          )}
                          <p className="text-slate-500">
                            Languages: {doc.languages.join(', ')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Key Services Offered */}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {doc.services.slice(0, 4).map((serv, idx) => (
                        <span key={idx} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                          {serv}
                        </span>
                      ))}
                    </div>

                    {/* Available Slot Pills Preview */}
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <Calendar className="h-3.5 w-3.5 text-brand-green" />
                        {availability.isDemo
                          ? 'Online Slots for Tomorrow'
                          : availability.hasPublishedSchedule
                          ? `Online Slots for ${availability.dayLabel}`
                          : 'Online Slot Schedule'}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
                        {availability.slots.slice(0, 8).map((slot, idx) => (
                          <span
                            key={idx}
                            className="rounded-lg border border-emerald-200/70 bg-emerald-50/70 px-1 py-1.5 text-center text-[11px] font-bold text-brand-green-dark sm:px-2.5"
                          >
                            {slotPillLabel(slot)}
                          </span>
                        ))}
                        {availability.slots.length > 8 && (
                          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center text-[11px] font-bold text-slate-600">
                            +{availability.slots.length - 8} more
                          </span>
                        )}
                      </div>
                      {availability.slots.length === 0 && (
                        <p className="text-[11px] text-slate-500">
                          {availability.hasPublishedSchedule
                            ? 'No slots published for this day.'
                            : 'This clinician has not published a live schedule yet.'}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                      {doc.isServerBookable && availability.hasPublishedSchedule && availability.slots.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => onBookAppointment?.(doc, 'online')}
                          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-navy-dark sm:flex-none"
                        >
                          <Calendar className="h-4 w-4" aria-hidden="true" />
                          <span>Book Online Consultation</span>
                        </button>
                      ) : isDemoBookingPreviewEnabled() && !doc.isServerBookable && doc.isDemo === true ? (
                        <button
                          type="button"
                          onClick={() => onBookAppointment?.(doc, 'online')}
                          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-navy px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-navy-dark sm:flex-none"
                        >
                          <Calendar className="h-4 w-4" aria-hidden="true" />
                          <span>Book Online Consultation</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="flex min-h-11 flex-1 cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-slate-200 px-6 py-2.5 text-xs font-bold text-slate-600 sm:flex-none"
                        >
                          <Calendar className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {doc.isServerBookable
                              ? 'No Open Slots Available'
                              : !doc.isRegistry
                                ? 'Booking Unavailable'
                                : 'Live Booking Unavailable'}
                          </span>
                        </button>
                      )}
                    </div>

                  </div>

                </div>
              </div>
              );
            })}
          </div>
        )}

      </div>
    </section>
  );
}
