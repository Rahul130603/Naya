import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Globe2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  UserCheck,
  Video,
} from 'lucide-react';
import {
  createAppointment,
  fetchBookableDoctors,
  fetchCurrentUser,
  fetchDoctorAvailability,
  formatPaiseToRupees,
  makeIdempotencyKey,
  verifyAppointmentPayment,
} from '../lib/bookingApi';

const inputClass =
  'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-brand-navy';
const focusClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2';

function formatSlotWhen(iso, timezone) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatSlotDateTime(iso, timezone) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function minutesInTimezone(iso, timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(iso));
    const h = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    return h * 60 + m;
  } catch {
    return 0;
  }
}

function dayTileParts(dateStr, timezone) {
  const safe = new Date(`${dateStr}T12:00:00Z`);
  try {
    const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'Asia/Kolkata' }).format(new Date());
    const top =
      dateStr === todayIso
        ? 'Today'
        : safe.toLocaleDateString('en-IN', { weekday: 'short', timeZone: timezone || 'Asia/Kolkata' });
    const num = safe.toLocaleDateString('en-IN', { day: 'numeric', timeZone: timezone || 'Asia/Kolkata' });
    return { top, num };
  } catch {
    return { top: dateStr.slice(5, 7), num: dateStr.slice(8, 10) };
  }
}

/**
 * Restored original "Book Online Consult" split-card visual design
 * (reference: git HEAD src/components/AppointmentScheduler.jsx), backed by
 * live verified server clinician IDs, published availability, atomic slot
 * allocation, separate unbundled consent, and server payment verification.
 */
export default function AppointmentScheduler({ onBookingSuccess, onClose }) {
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [doctorsError, setDoctorsError] = useState('');

  const [selectedDoctorSlug, setSelectedDoctorSlug] = useState('');
  const [mode, setMode] = useState('ONLINE');

  const [days, setDays] = useState([]);
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [availLoading, setAvailLoading] = useState(false);
  const [availError, setAvailError] = useState('');
  const [bookable, setBookable] = useState(true);

  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotStartAt, setSelectedSlotStartAt] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [step, setStep] = useState('schedule'); // 'schedule' | 'details' | 'payment' | 'success'

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [held, setHeld] = useState(null);
  const [confirmed, setConfirmed] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const loadDoctors = useCallback(async () => {
    setDoctorsLoading(true);
    setDoctorsError('');
    const result = await fetchBookableDoctors();
    setDoctorsLoading(false);
    if (!result.ok) {
      setDoctors([]);
      setDoctorsError(result.message);
      return;
    }
    setDoctors(result.doctors);
    if (result.doctors.length > 0) {
      setSelectedDoctorSlug((prev) =>
        result.doctors.some((d) => d.slug === prev) ? prev : result.doctors[0].slug,
      );
    } else {
      setSelectedDoctorSlug('');
    }
  }, []);

  const loadAvailability = useCallback(async (slug, targetMode) => {
    if (!slug) {
      setDays([]);
      return;
    }
    setAvailLoading(true);
    setAvailError('');
    const result = await fetchDoctorAvailability(slug, targetMode, 21);
    setAvailLoading(false);
    if (!result.ok) {
      setDays([]);
      setBookable(false);
      setAvailError(result.message);
      return;
    }
    setTimezone(result.timezone || 'Asia/Kolkata');
    setBookable(result.bookable !== false);
    if (result.bookable === false) {
      setDays([]);
      setAvailError(result.reason || 'This clinician is not currently accepting bookings.');
      return;
    }
    setDays(result.days);
    setSelectedDate((prev) =>
      result.days.some((d) => d.date === prev) ? prev : result.days[0]?.date || '',
    );
    setSelectedSlotStartAt((prev) => {
      const stillOpen = result.days.some((d) => d.slots.some((s) => s.startAt === prev));
      return stillOpen ? prev : '';
    });
  }, []);

  useEffect(() => {
    void loadDoctors();
    void fetchCurrentUser().then((u) => {
      setUser(u);
      if (u?.name) setFullName((prev) => prev || u.name);
      if (u?.email) setEmail((prev) => prev || u.email);
      setAuthLoaded(true);
    });
  }, [loadDoctors]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.slug === selectedDoctorSlug) || null,
    [doctors, selectedDoctorSlug],
  );

  useEffect(() => {
    if (!selectedDoctor) return;
    if (mode === 'ONLINE' && !selectedDoctor.onlineEnabled && selectedDoctor.inPersonEnabled) {
      setMode('IN_PERSON');
      return;
    }
    if (mode === 'IN_PERSON' && !selectedDoctor.inPersonEnabled && selectedDoctor.onlineEnabled) {
      setMode('ONLINE');
      return;
    }
    void loadAvailability(selectedDoctor.slug, mode);
  }, [selectedDoctor, mode, loadAvailability]);

  const currentDay = useMemo(
    () => days.find((d) => d.date === selectedDate) || null,
    [days, selectedDate],
  );

  const selectedSlot = useMemo(
    () => currentDay?.slots.find((s) => s.startAt === selectedSlotStartAt) || null,
    [currentDay, selectedSlotStartAt],
  );

  const canExtendToHour = useMemo(() => {
    if (!selectedSlot || !currentDay) return false;
    if (selectedSlot.slotMinutes !== 30) return false;
    return currentDay.slots.some((s) => s.startAt === selectedSlot.endAt);
  }, [selectedSlot, currentDay]);

  const slotGroups = useMemo(() => {
    const slots = currentDay?.slots || [];
    return [
      { title: 'Morning', Icon: Sunrise, slots: slots.filter((s) => minutesInTimezone(s.startAt, timezone) < 720) },
      { title: 'Afternoon', Icon: Sun, slots: slots.filter((s) => { const m = minutesInTimezone(s.startAt, timezone); return m >= 720 && m < 1020; }) },
      { title: 'Evening', Icon: Sunset, slots: slots.filter((s) => minutesInTimezone(s.startAt, timezone) >= 1020) },
    ].filter((g) => g.slots.length > 0);
  }, [currentDay, timezone]);

  const communicationPreference = whatsappConsent ? 'WHATSAPP' : smsConsent ? 'SMS' : 'EMAIL';
  const modeLabel = mode === 'IN_PERSON' ? 'In-Person Consultation' : 'Online Consultation (Video & Audio)';

  const handleHoldSlot = async (event) => {
    event.preventDefault();
    setError('');
    if (!user || user.role !== 'PATIENT') {
      setError('Please sign in with a patient account to book an appointment.');
      return;
    }
    if (!selectedDoctor || !selectedSlot) {
      setError('Please select a verified clinician and an available time slot.');
      return;
    }
    if (!ageConfirmed || !privacyConsent) {
      setError('Please confirm that you are 18+ and accept the privacy notice.');
      return;
    }

    const key = idempotencyKey || makeIdempotencyKey();
    setIdempotencyKey(key);
    setSubmitting(true);

    const res = await createAppointment(
      {
        doctorId: selectedDoctor.id,
        doctorSlug: selectedDoctor.slug,
        mode,
        startAt: selectedSlot.startAt,
        durationMinutes: canExtendToHour && durationMinutes === 60 ? 60 : selectedSlot.slotMinutes || 30,
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        ageConfirmed: true,
        reason: reason.trim() || undefined,
        communicationPreference,
        consent: true,
      },
      { idempotencyKey: key },
    );

    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      if (res.status === 409) {
        setSelectedSlotStartAt('');
        setIdempotencyKey('');
        setStep('schedule');
        await loadAvailability(selectedDoctor.slug, mode);
      }
      return;
    }

    setHeld({ appointment: res.appointment, payment: res.payment });
    setStep('payment');
  };

  const handleDemoVerify = async () => {
    if (!held?.appointment?.id) return;
    setError('');
    setVerifying(true);
    const res = await verifyAppointmentPayment(held.appointment.id, { demo: true });
    setVerifying(false);

    if (!res.ok) {
      setError(res.message);
      if (res.status === 409) {
        setHeld(null);
        setIdempotencyKey('');
        setStep('schedule');
        if (selectedDoctor) await loadAvailability(selectedDoctor.slug, mode);
      }
      return;
    }

    setConfirmed(res.appointment);
    setStep('success');
    onBookingSuccess?.(res.appointment);
  };

  return (
    <section className="bg-[#FCFCFD] text-[#25272D]">
      <div className="mx-auto grid min-h-[650px] max-w-[1440px] lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.55fr)]">
        {/* Left Sidebar — restored original white panel design */}
        <aside className={`${step === 'schedule' ? 'flex' : 'hidden lg:flex'} min-w-0 flex-col border-b border-slate-200 bg-white px-4 py-5 sm:px-10 sm:py-9 lg:border-b-0 lg:border-r lg:py-12`}>
          <ShieldCheck className="mb-7 hidden sm:block h-12 w-12 fill-brand-navy-soft text-brand-navy" aria-hidden="true" />
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">Book Online Consult</h1>
          <p className="mt-6 hidden sm:block max-w-sm text-lg leading-relaxed text-slate-500">
            One private online booking — live availability from verified clinicians with server-confirmed allocation.
          </p>

          <label className="mt-4 sm:mt-8 text-sm font-medium text-slate-500">
            Verified Clinician
            <select
              id="scheduler-doctor"
              aria-label="Verified Clinician"
              value={selectedDoctorSlug}
              disabled={doctorsLoading || doctors.length === 0 || step === 'payment' || step === 'success'}
              onChange={(e) => {
                setSelectedDoctorSlug(e.target.value);
                setSelectedSlotStartAt('');
                setIdempotencyKey('');
                setError('');
                setStep('schedule');
              }}
              className={inputClass}
            >
              {doctors.length === 0 ? (
                <option value="">No verified clinicians available</option>
              ) : (
                doctors.map((d) => (
                  <option key={d.id} value={d.slug}>
                    {d.name}
                  </option>
                ))
              )}
            </select>
          </label>

          {selectedDoctor && (
            <>
              <p className="mt-4 text-sm font-medium text-brand-navy">{selectedDoctor.name}</p>
              <p className="mt-1 text-sm text-slate-500">
                {selectedDoctor.specializations?.[0]?.name || selectedDoctor.title}
              </p>
              <p className="mt-5 flex items-start gap-2 text-sm leading-relaxed text-slate-500">
                <Video className="mt-0.5 h-4 w-4 shrink-0 text-brand-green" aria-hidden="true" />
                {modeLabel}
              </p>
              <p className="mt-4 font-semibold text-brand-navy">
                ₹{formatPaiseToRupees(selectedDoctor.feePaise)}{' '}
                <span className="text-sm font-normal text-slate-500">· Online Session</span>
              </p>
            </>
          )}

          <div className="hidden lg:block mt-8 pt-6 lg:mt-auto">
            {step === 'details' ? (
              <button
                type="button"
                onClick={() => setStep('schedule')}
                className={`inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-brand-navy ${focusClass}`}
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className={`inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-brand-navy ${focusClass}`}
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            )}
          </div>
        </aside>

        {/* Right Panel — restored original layout & typography */}
        <div className="flex min-w-0 flex-col px-4 py-5 sm:px-10 sm:py-9 lg:px-12 lg:py-12">
          {step === 'details' && (
            <button
              type="button"
              onClick={() => setStep('schedule')}
              className={`mb-5 inline-flex items-center gap-2 self-start text-sm font-semibold text-brand-navy lg:hidden ${focusClass}`}
            >
              <ArrowLeft className="h-4 w-4" /> Change date or time
            </button>
          )}

          {doctorsLoading ? (
            <div className="my-auto flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-brand-navy" />
              Loading verified clinicians…
            </div>
          ) : doctorsError ? (
            <div role="alert" className="my-auto rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950 space-y-3">
              <p className="font-bold">Live booking service unavailable</p>
              <p>{doctorsError}</p>
              <button
                type="button"
                onClick={loadDoctors}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : doctors.length === 0 ? (
            <div role="alert" className="my-auto rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950 space-y-2">
              <p className="font-bold">No verified clinicians are currently accepting bookings</p>
              <p>We do not display demo profiles or fabricated slots. Please check back once clinicians publish verified schedules.</p>
            </div>
          ) : step === 'schedule' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base text-slate-500">Availability</h2>
                <button
                  type="button"
                  onClick={() => selectedDoctor && loadAvailability(selectedDoctor.slug, mode)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-brand-navy hover:underline"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${availLoading ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              {availLoading ? (
                <div className="mt-6 flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading live slots…
                </div>
              ) : availError ? (
                <p role="alert" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                  {availError}
                </p>
              ) : !bookable || days.length === 0 ? (
                <p role="alert" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                  No open slots are currently available for this clinician and mode.
                </p>
              ) : (
                <>
                  <div className="mt-4 flex gap-3 overflow-x-auto pb-3 sm:gap-5" aria-label="Choose appointment date">
                    {days.map((day) => {
                      const parts = dayTileParts(day.date, timezone);
                      const count = day.slots?.length || 0;
                      const isActive = selectedDate === day.date;
                      return (
                        <div key={day.date} className="w-[78px] shrink-0 text-center">
                          <button
                            type="button"
                            disabled={!count}
                            aria-pressed={isActive}
                            aria-label={`${day.label}, ${count} slots`}
                            onClick={() => {
                              setSelectedDate(day.date);
                              setSelectedSlotStartAt('');
                              setDurationMinutes(30);
                            }}
                            className={`flex h-[78px] w-full flex-col items-center justify-center gap-1 rounded-2xl border ${focusClass} ${
                              isActive
                                ? 'border-brand-navy bg-brand-navy text-white shadow-md'
                                : 'border-slate-200 bg-white shadow-sm hover:border-brand-navy'
                            } disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#F2F3F5] disabled:text-slate-300 disabled:shadow-none`}
                          >
                            <span className="text-xs uppercase">{parts.top}</span>
                            <span className="text-2xl font-semibold">{parts.num}</span>
                          </button>
                          <p className="mt-2 text-sm text-slate-400">
                            {count ? `${count} slots` : 'Unavailable'}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mb-7 mt-8 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-medium">Available Slots</h2>
                    <span className="inline-flex items-center gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-base">
                      <Globe2 className="h-5 w-5 text-slate-400" aria-hidden="true" /> {timezone}
                    </span>
                  </div>

                  <div className="space-y-7">
                    {slotGroups.map(({ title, Icon, slots }) => (
                      <fieldset key={title}>
                        <legend className="mb-3 flex items-center gap-2 text-base text-slate-500">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                          {title}
                        </legend>
                        <div className="flex flex-wrap gap-3">
                          {slots.map((slot) => {
                            const active = selectedSlotStartAt === slot.startAt;
                            return (
                              <button
                                key={slot.startAt}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedSlotStartAt(slot.startAt);
                                  setDurationMinutes(slot.slotMinutes || 30);
                                  setIdempotencyKey('');
                                }}
                                className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-medium ${focusClass} ${
                                  active
                                    ? 'border-brand-navy bg-brand-navy text-white shadow-sm'
                                    : 'border-slate-200 bg-white shadow-sm hover:border-brand-navy'
                                }`}
                              >
                                {slot.label}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>
                    ))}
                  </div>

                  {canExtendToHour && (
                    <label className="mt-6 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                      <input
                        type="checkbox"
                        checked={durationMinutes === 60}
                        onChange={(e) => setDurationMinutes(e.target.checked ? 60 : 30)}
                        className="h-4 w-4 rounded border-emerald-300"
                      />
                      Extend to 60-minute session (next consecutive slot is open)
                    </label>
                  )}
                </>
              )}

              {error && (
                <p role="alert" className="mt-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  {error}
                </p>
              )}

              <div className="mt-auto flex flex-col justify-between gap-5 pt-12 sm:flex-row sm:items-end">
                <p aria-live="polite" className="max-w-xs text-sm leading-relaxed text-slate-500">
                  {selectedSlot
                    ? `${formatSlotWhen(selectedSlot.startAt, timezone)} at ${selectedSlot.label} · ${timezone}`
                    : 'Select an available date and time to schedule your private consultation.'}
                </p>
                <button
                  type="button"
                  disabled={!selectedSlot || !bookable}
                  onClick={() => { setError(''); setStep('details'); }}
                  className={`inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-brand-navy px-5 py-3 text-lg font-medium text-white hover:bg-brand-navy-dark disabled:cursor-not-allowed disabled:bg-[#DFDFDF] disabled:text-[#A0A0A0] ${focusClass}`}
                >
                  Confirm Schedule <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            </>
          ) : step === 'details' ? (
            <form onSubmit={handleHoldSlot} className="mx-auto w-full max-w-xl space-y-5">
              <div>
                <h2 className="text-2xl font-semibold">Your booking details</h2>
                <p className="mt-2 font-medium text-brand-navy">{selectedDoctor?.name}</p>
                {selectedSlot && (
                  <p className="mt-1 text-slate-500">
                    {formatSlotDateTime(selectedSlot.startAt, timezone)} · {timezone} ({durationMinutes} min)
                  </p>
                )}
              </div>

              {authLoaded && (!user || user.role !== 'PATIENT') && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-950 flex items-start gap-2.5">
                  <UserCheck className="h-4 w-4 shrink-0 mt-0.5 text-brand-navy" />
                  <p>
                    Sign in with a patient account to confirm a booking.{' '}
                    <Link to="/patient-login" onClick={onClose} className="font-bold underline">
                      Sign in / Register
                    </Link>
                  </p>
                </div>
              )}

              <label className="block text-sm font-medium">
                Patient name
                <input required autoComplete="name" maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">
                Email address
                <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">
                Mobile number
                <input required type="tel" autoComplete="tel" placeholder="+91 9876543210" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">
                Reason for visit <span className="text-slate-400">(optional)</span>
                <textarea rows={2} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />
              </label>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-600">
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-green" />
                  <span>I confirm that I am 18 years or older.</span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={privacyConsent} onChange={(e) => setPrivacyConsent(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-green" />
                  <span>I accept the privacy notice for confidential appointment scheduling.</span>
                </label>
                <div className="pt-1 border-t border-slate-200 flex flex-wrap gap-4">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={smsConsent} onChange={(e) => setSmsConsent(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-300 text-brand-green" />
                    <span>SMS updates (optional)</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={whatsappConsent} onChange={(e) => setWhatsappConsent(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-300 text-brand-green" />
                    <span>WhatsApp updates (optional)</span>
                  </label>
                </div>
              </div>

              {error && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  {error}
                </p>
              )}

              <p className="text-sm text-slate-500">
                Consultation fee: ₹{formatPaiseToRupees(selectedDoctor?.feePaise)} · {modeLabel}.
              </p>
              <button
                type="submit"
                disabled={submitting || !user || user.role !== 'PATIENT'}
                className={`inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-brand-navy px-5 py-3 font-semibold text-white hover:bg-brand-navy-dark disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 ${focusClass}`}
              >
                {submitting ? 'Holding slot…' : 'Hold Slot & Continue'} <ArrowRight className="h-5 w-5" />
              </button>
            </form>
          ) : step === 'payment' && held ? (
            <div className="mx-auto my-auto w-full max-w-xl space-y-5 py-6">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700">Slot Held — Payment Required</p>
              <h2 className="text-2xl font-semibold">Complete verification to confirm</h2>
              <p className="text-sm text-slate-600">
                Booking reference <strong>{held.appointment?.bookingId}</strong> is temporarily held until{' '}
                {held.payment?.holdExpiresAt ? formatSlotDateTime(held.payment.holdExpiresAt, timezone) : 'expiry'}.
              </p>
              <dl className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm">
                <div><dt className="text-xs text-slate-400">Clinician</dt><dd className="mt-1 font-medium">{held.appointment?.doctor?.name}</dd></div>
                <div><dt className="text-xs text-slate-400">Status</dt><dd className="mt-1 font-medium">{held.appointment?.status}</dd></div>
                <div><dt className="text-xs text-slate-400">Date &amp; time</dt><dd className="mt-1 font-medium">{formatSlotDateTime(held.appointment?.startAt, held.appointment?.timezone)}</dd></div>
                <div><dt className="text-xs text-slate-400">Amount</dt><dd className="mt-1 font-medium">₹{formatPaiseToRupees(held.payment?.amountPaise)}</dd></div>
              </dl>
              {error && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  {error}
                </p>
              )}
              {held.payment?.mode === 'demo' && held.payment?.provider === 'DEMO' ? (
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleDemoVerify}
                  className={`inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-green px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 ${focusClass}`}
                >
                  {verifying ? 'Verifying on server…' : 'Confirm Simulated Payment (Demo)'}
                </button>
              ) : (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                  Live Razorpay checkout verification is required to confirm this booking. No client-side confirmation is permitted.
                </p>
              )}
              <button
                type="button"
                onClick={onClose}
                className={`inline-flex w-full items-center justify-center rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${focusClass}`}
              >
                Finish Later in My Dashboard
              </button>
            </div>
          ) : step === 'success' && confirmed ? (
            <div role="status" className="mx-auto my-auto w-full max-w-xl space-y-6 py-10">
              <CheckCircle2 className="h-14 w-14 text-brand-green" />
              <h2 className="text-3xl font-semibold">Appointment confirmed</h2>
              <p className="text-slate-500">
                Server-confirmed booking saved in your Patient Dashboard.
              </p>
              <dl className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
                {Object.entries({
                  'Booking reference': confirmed.bookingId,
                  Specialist: confirmed.doctor?.name || '',
                  Patient: fullName.trim() || user?.name || '',
                  'Date & time': formatSlotDateTime(confirmed.startAt, confirmed.timezone),
                  'Time zone': confirmed.timezone || timezone,
                  Status: confirmed.status,
                  'Payment status': confirmed.payment?.status || 'CREATED',
                  Fee: `₹${formatPaiseToRupees(confirmed.payment?.totalPaise)}`,
                }).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-400">{label}</dt>
                    <dd className="mt-1 text-sm font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/patient-dashboard/appointments"
                  onClick={onClose}
                  className={`inline-flex rounded-xl bg-brand-navy px-5 py-3 font-semibold text-white hover:bg-brand-navy-dark ${focusClass}`}
                >
                  View My Appointments
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className={`inline-flex rounded-xl border border-slate-200 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50 ${focusClass}`}
                >
                  Done &amp; Close
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
