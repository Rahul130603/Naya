import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import Modal from './ui/Modal';
import DemoDoctorBookingModal from './DemoDoctorBookingModal';
import { isDemoBookingPreviewEnabled } from '../lib/demoPreview';
import {
  createAppointment,
  fetchCurrentUser,
  fetchDoctorAvailability,
  formatPaiseToRupees,
  makeIdempotencyKey,
  verifyAppointmentPayment,
} from '../lib/bookingApi';

function formatSlotWhen(iso, timezone) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function BookingModal({
  isOpen,
  onClose,
  doctor,
  careGuideTitle,
  onBookingSuccess,
}) {
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [serverDoctor, setServerDoctor] = useState(null);
  const [days, setDays] = useState([]);
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [bookable, setBookable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [availError, setAvailError] = useState('');

  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotStartAt, setSelectedSlotStartAt] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);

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
  const [submitError, setSubmitError] = useState('');
  const [held, setHeld] = useState(null);
  const [confirmed, setConfirmed] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const isDemoPreviewTarget = Boolean(
    isDemoBookingPreviewEnabled() &&
      doctor &&
      !doctor.isServerBookable &&
      doctor.isDemo !== false,
  );

  // Require an immutable doctor slug or id — never infer from display name.
  const doctorRef = useMemo(
    () => String(doctor?.slug || doctor?.id || '').trim(),
    [doctor?.slug, doctor?.id],
  );

  const loadAvailability = useCallback(async () => {
    if (!doctorRef) {
      setServerDoctor(null);
      setDays([]);
      setBookable(false);
      setAvailError('This clinician profile does not have a verified server ID or slug.');
      return;
    }
    setLoading(true);
    setAvailError('');
    const result = await fetchDoctorAvailability(doctorRef, 'ONLINE', 21);
    setLoading(false);

    if (!result.ok) {
      setServerDoctor(null);
      setDays([]);
      setBookable(false);
      setAvailError(result.message || 'Live availability could not be loaded.');
      return;
    }

    setServerDoctor(result.doctor);
    setTimezone(result.timezone || 'Asia/Kolkata');
    setBookable(result.bookable !== false);
    if (result.bookable === false) {
      setDays([]);
      setAvailError(result.reason || 'This clinician is not accepting live bookings.');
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
  }, [doctorRef]);

  useEffect(() => {
    if (!isOpen || !doctor || isDemoPreviewTarget) return;
    setHeld(null);
    setConfirmed(null);
    setSubmitError('');
    setSelectedSlotStartAt('');
    setDurationMinutes(30);
    setIdempotencyKey('');
    void loadAvailability();
    void fetchCurrentUser().then((u) => {
      setUser(u);
      if (u?.name) setFullName((prev) => prev || u.name);
      if (u?.email) setEmail((prev) => prev || u.email);
      setAuthLoaded(true);
    });
  }, [isOpen, doctor, loadAvailability]);

  if (!doctor) return null;
  if (isDemoPreviewTarget) {
    return <DemoDoctorBookingModal isOpen={isOpen} onClose={onClose} doctor={doctor} />;
  }

  const currentDay = days.find((d) => d.date === selectedDate) || null;
  const selectedSlot = currentDay?.slots.find((s) => s.startAt === selectedSlotStartAt) || null;
  const canExtendToHour = Boolean(
    selectedSlot &&
      currentDay &&
      selectedSlot.slotMinutes === 30 &&
      currentDay.slots.some((s) => s.startAt === selectedSlot.endAt),
  );
  const feeDisplay = serverDoctor?.feePaise
    ? `₹${formatPaiseToRupees(serverDoctor.feePaise)}`
    : doctor.videoFee || doctor.fee
      ? `₹${doctor.videoFee || doctor.fee}`
      : '';
  const displayName = serverDoctor?.name || doctor.name;
  const displayPhoto = serverDoctor?.photoUrl || doctor.photoUrl || doctor.photo;
  const communicationPreference = whatsappConsent ? 'WHATSAPP' : smsConsent ? 'SMS' : 'EMAIL';

  const handleHoldSlot = async (event) => {
    event.preventDefault();
    setSubmitError('');

    if (!user || user.role !== 'PATIENT') {
      setSubmitError('Please sign in with a patient account to book an appointment.');
      return;
    }
    if (!serverDoctor?.id || !bookable || !selectedSlot) {
      setSubmitError('Please select an available slot from this clinician’s verified schedule.');
      return;
    }
    if (!ageConfirmed || !privacyConsent) {
      setSubmitError('Please confirm that you are 18+ and accept the privacy notice.');
      return;
    }

    const key = idempotencyKey || makeIdempotencyKey();
    setIdempotencyKey(key);
    setSubmitting(true);

    const res = await createAppointment(
      {
        doctorId: serverDoctor.id,
        doctorSlug: serverDoctor.slug,
        mode: 'ONLINE',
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
      setSubmitError(res.message);
      if (res.status === 409) {
        setSelectedSlotStartAt('');
        setIdempotencyKey('');
        await loadAvailability();
      }
      return;
    }

    setHeld({ appointment: res.appointment, payment: res.payment });
  };

  const handleDemoVerify = async () => {
    if (!held?.appointment?.id) return;
    setSubmitError('');
    setVerifying(true);
    const res = await verifyAppointmentPayment(held.appointment.id, { demo: true });
    setVerifying(false);

    if (!res.ok) {
      setSubmitError(res.message);
      if (res.status === 409) {
        setHeld(null);
        setIdempotencyKey('');
        await loadAvailability();
      }
      return;
    }

    setConfirmed(res.appointment);
    onBookingSuccess?.(res.appointment);
  };

  const handleResetAndClose = () => {
    setHeld(null);
    setConfirmed(null);
    setSubmitError('');
    setSelectedSlotStartAt('');
    setDurationMinutes(30);
    setIdempotencyKey('');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleResetAndClose}
      title={
        confirmed
          ? 'Online Consultation Confirmed'
          : held
            ? 'Slot Held — Complete Verification'
            : 'Book Online Consultation'
      }
      subtitle={`With ${displayName}`}
      maxWidth="max-w-xl"
    >
      {!confirmed && !held && careGuideTitle && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-slate-700">
          <p className="font-bold text-brand-navy">Guide explored: {careGuideTitle}</p>
        </div>
      )}

      {confirmed ? (
        <div className="text-center py-4 space-y-5">
          <div className="w-16 h-16 bg-emerald-100 text-brand-green rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10" aria-hidden="true" />
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Server-Confirmed Booking
            </span>
            <div className="text-2xl font-black text-brand-navy mt-0.5">{confirmed.bookingId}</div>
            <p className="text-xs text-slate-600 mt-1">
              {confirmed.doctor?.name} · {formatSlotWhen(confirmed.startAt, confirmed.timezone)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-700 space-y-1">
            <p><strong>Status:</strong> {confirmed.status}</p>
            <p><strong>Payment Status:</strong> {confirmed.payment?.status || 'CREATED'}</p>
            <p><strong>Total:</strong> ₹{formatPaiseToRupees(confirmed.payment?.totalPaise)}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Link
              to="/patient-dashboard"
              onClick={handleResetAndClose}
              className="flex-1 py-3 rounded-xl bg-brand-navy hover:bg-brand-navy-dark text-white font-bold text-xs text-center"
            >
              Open My Dashboard
            </Link>
            <button
              type="button"
              onClick={handleResetAndClose}
              className="py-3 px-5 rounded-xl border border-slate-200 font-bold text-xs text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      ) : held ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5">
            <p><strong>Booking Ref:</strong> {held.appointment?.bookingId}</p>
            <p><strong>Clinician:</strong> {held.appointment?.doctor?.name}</p>
            <p><strong>Slot:</strong> {formatSlotWhen(held.appointment?.startAt, held.appointment?.timezone)}</p>
            <p><strong>Amount:</strong> ₹{formatPaiseToRupees(held.payment?.amountPaise)}</p>
            <p><strong>Status:</strong> {held.appointment?.status}</p>
          </div>
          {submitError && (
            <p role="alert" className="flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              {submitError}
            </p>
          )}
          {held.payment?.mode === 'demo' && held.payment?.provider === 'DEMO' ? (
            <button
              type="button"
              disabled={verifying}
              onClick={handleDemoVerify}
              className="w-full py-3 rounded-xl bg-brand-green text-white font-bold text-sm hover:bg-emerald-700 disabled:opacity-60"
            >
              {verifying ? 'Verifying on server…' : 'Confirm Simulated Payment (Demo)'}
            </button>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              Live Razorpay checkout verification is required to confirm this booking. No client-side confirmation is allowed.
            </p>
          )}
          <button
            type="button"
            onClick={handleResetAndClose}
            className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Finish Later in My Dashboard
          </button>
        </div>
      ) : (
        <form onSubmit={handleHoldSlot} className="space-y-5">
          {/* Doctor summary */}
          <div className="flex items-center gap-3.5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
            {displayPhoto && (
              <img src={displayPhoto} alt={displayName} className="w-12 h-12 rounded-xl object-cover border" />
            )}
            <div className="flex-1 min-w-0">
              <h4 className="font-bold text-slate-900 text-sm truncate">{displayName}</h4>
              <p className="text-xs text-slate-500 truncate">
                {doctor.specialty || serverDoctor?.title || 'Verified Specialist'}
                {feeDisplay ? ` · ${feeDisplay}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={loadAvailability}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-navy hover:underline"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Live Availability */}
          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Select Date &amp; Time ({timezone})
            </span>

            {loading ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading live slots…
              </p>
            ) : availError ? (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                {availError}
              </p>
            ) : !bookable || days.length === 0 ? (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                No open slots are currently available for this clinician. Please check back later.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {days.map((day) => (
                    <button
                      type="button"
                      key={day.date}
                      onClick={() => {
                        setSelectedDate(day.date);
                        setSelectedSlotStartAt('');
                        setDurationMinutes(30);
                      }}
                      className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        selectedDate === day.date
                          ? 'bg-brand-navy text-white border-brand-navy'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-brand-navy/40'
                      }`}
                    >
                      {day.shortLabel}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                  {(currentDay?.slots || []).map((slot) => (
                    <button
                      type="button"
                      key={slot.startAt}
                      onClick={() => {
                        setSelectedSlotStartAt(slot.startAt);
                        setDurationMinutes(slot.slotMinutes || 30);
                        setIdempotencyKey('');
                      }}
                      className={`py-2 text-xs font-bold rounded-xl border transition ${
                        selectedSlotStartAt === slot.startAt
                          ? 'bg-brand-green text-white border-brand-green'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                      }`}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>

                {canExtendToHour && (
                  <label className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] font-semibold text-emerald-900">
                    <input
                      type="checkbox"
                      checked={durationMinutes === 60}
                      onChange={(e) => setDurationMinutes(e.target.checked ? 60 : 30)}
                      className="h-4 w-4 rounded border-emerald-300"
                    />
                    Make this a 60-minute session (next consecutive slot is available).
                  </label>
                )}

                {selectedSlot && (
                  <p className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {formatSlotWhen(selectedSlot.startAt, timezone)} ({durationMinutes} min)
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Auth prompt */}
          {authLoaded && (!user || user.role !== 'PATIENT') && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950 flex items-start gap-2">
              <UserCheck className="h-4 w-4 shrink-0 mt-0.5 text-brand-navy" />
              <p>
                Sign in with a patient account to book this consultation.{' '}
                <Link to="/patient-login" onClick={handleResetAndClose} className="font-bold underline">
                  Sign in / Register
                </Link>
              </p>
            </div>
          )}

          {/* Patient details */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              2. Patient Details
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                aria-label="Patient full name"
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
              <input
                type="email"
                required
                aria-label="Email address"
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="tel"
                required
                aria-label="Mobile number"
                placeholder="Phone (e.g. +91 9876543210)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
              <input
                type="text"
                aria-label="Reason for visit (optional)"
                placeholder="Reason (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          {/* Separate consents */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} className="mt-0.5 h-3.5 w-3.5" />
              <span>I confirm that I am 18 years or older.</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={privacyConsent} onChange={(e) => setPrivacyConsent(e.target.checked)} className="mt-0.5 h-3.5 w-3.5" />
              <span>I accept the privacy notice for confidential booking.</span>
            </label>
            <div className="pt-1 border-t border-slate-200 flex flex-wrap gap-4">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={smsConsent} onChange={(e) => setSmsConsent(e.target.checked)} className="h-3.5 w-3.5" />
                <span>SMS updates (optional)</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={whatsappConsent} onChange={(e) => setWhatsappConsent(e.target.checked)} className="h-3.5 w-3.5" />
                <span>WhatsApp updates (optional)</span>
              </label>
            </div>
          </div>

          {submitError && (
            <p role="alert" className="flex items-start gap-1.5 text-xs font-semibold text-red-600">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {submitError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !bookable || !selectedSlot || !user || user.role !== 'PATIENT'}
            className="w-full py-3.5 rounded-2xl bg-brand-navy hover:bg-brand-navy-dark text-white font-bold text-sm flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            <span>
              {submitting
                ? 'Holding slot…'
                : !bookable || days.length === 0
                  ? 'No Open Slots Available'
                  : !selectedSlot
                    ? 'Select a Time Slot'
                    : 'Hold Slot & Continue'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-[11px] text-center text-slate-400 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-green" />
            Verified server-side allocation and payment verification. No local confirmation is saved.
          </p>
        </form>
      )}
    </Modal>
  );
}
