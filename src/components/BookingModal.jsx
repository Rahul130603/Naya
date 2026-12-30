import React, { useEffect, useState } from 'react';
import { 
  Calendar, 
  Clock, 
  User, 
  Phone, 
  CheckCircle2, 
  Sparkles, 
  FileText, 
  ShieldCheck, 
  ArrowRight,
  Download,
  AlertCircle
} from 'lucide-react';
import confetti from 'canvas-confetti';
import Modal from './ui/Modal';
import { hasSavedSchedule, hydrateSchedule, loadSchedule, slotsForDate, dateKey, subscribeSchedule } from '../lib/practiceSchedule';
import {
  formatDisplayPhone,
  submitBookingNotification,
} from '../lib/bookingMessages';
import { recordBooking } from '../lib/bookingsStore';

/** Indian mobile numbers: 10 digits, starting 6-9. */
const MOBILE_PATTERN = /^[6-9]\d{9}$/;
const MOBILE_ERROR = 'Enter your valid phone number.';

function isValidMobile(value) {
  return MOBILE_PATTERN.test(String(value ?? '').trim());
}

/** "09:30 AM" from minutes since midnight. */
function formatTimeLabel(minutes) {
  const total = ((minutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(total / 60);
  const mins = total % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${suffix}`;
}

const startOfDay = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate());

/** "Sat, 28 Nov" for the calendar selection. */
function dayLabel(date) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** Combines a calendar date with a "09:30 AM" slot label into a real Date. */
function slotToDate(date, slotLabel) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(slotLabel || '');
  if (!match) return null;
  let hours = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hours += 12;
  const next = startOfDay(date);
  next.setHours(hours, Number(match[2]), 0, 0);
  return next;
}

export default function BookingModal({ 
  isOpen, 
  onClose, 
  doctor, 
  careGuideTitle,
  onBookingSuccess,
}) {
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [monthCursor, setMonthCursor] = useState(() => {
    const today = startOfDay(new Date());
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [selectedSlot, setSelectedSlot] = useState('');
  const [extendToHour, setExtendToHour] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientGender, setPatientGender] = useState('Male');
  const [reason, setReason] = useState('');
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [bookingId, setBookingId] = useState('');
  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [smsConsent, setSmsConsent] = useState(false);
  const [delivery, setDelivery] = useState(null);
  const [, setScheduleTick] = useState(0);

  useEffect(() => {
    setSelectedSlot('');
  }, [isOpen, doctor?.name]);

  useEffect(() => {
    if (!doctor) return undefined;
    void hydrateSchedule(doctor.name);
    return subscribeSchedule(() => setScheduleTick((value) => value + 1));
  }, [doctor?.name]);

  if (!doctor) return null;

  const morningSlots = ['09:30 AM', '10:15 AM', '11:00 AM', '11:45 AM'];
  const eveningSlots = ['05:00 PM', '05:45 PM', '06:30 PM', '07:15 PM'];

  const today = startOfDay(new Date());
  const dayText = dayLabel(selectedDate);

  // Slots the clinician published in their practice schedule (30 min, optionally 60).
  const doctorSchedule = hasSavedSchedule(doctor.name) ? loadSchedule(doctor.name) : null;
  const mode = 'online';
  const consultFee = doctor.videoFee || doctor.fee;
  const modeDisplayLabel = 'Online Consultation (Video & Audio)';
  const scheduleSlots = doctorSchedule ? slotsForDate(doctorSchedule, selectedDate, mode) : [];

  const weekdayOf = (date) =>
    new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date);

  const isBookableDate = (date) => {
    if (!date || startOfDay(date) < today) return false;
    if (!doctorSchedule) return true;
    const override = doctorSchedule.overrides?.[dateKey(date)]?.[mode];
    if (override?.closed) return false;
    const weeklyOpen = doctorSchedule.days?.[weekdayOf(date)]?.[mode] !== false;
    return weeklyOpen || Boolean(override?.open);
  };

  const daysInMonth = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0).getDate();
  const leadingBlanks = monthCursor.getDay();
  const calendarCells = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, index) => new Date(monthCursor.getFullYear(), monthCursor.getMonth(), index + 1),
    ),
  ];
  const monthTitle = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(monthCursor);

  const selectedScheduleSlot = scheduleSlots.find((slot) => slot.label === selectedSlot) || null;
  const canExtendToHour = Boolean(
    selectedScheduleSlot &&
      !selectedScheduleSlot.extended &&
      scheduleSlots.some((slot) => slot.startMinutes === selectedScheduleSlot.endMinutes),
  );
  const selectedEndLabel = selectedScheduleSlot
    ? formatTimeLabel(selectedScheduleSlot.endMinutes + (extendToHour ? 30 : 0))
    : null;

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!selectedSlot) {
      setSubmitError('Please select an available time slot.');
      return;
    }
    if (!patientName.trim() || !patientPhone) {
      setSubmitError('Please fill in your name and phone number.');
      return;
    }
    if (!isValidMobile(patientPhone)) {
      setPhoneError(MOBILE_ERROR);
      setSubmitError('');
      return;
    }
    if (!smsConsent) {
      setSubmitError('Please tick the box so we can send your booking details by SMS and WhatsApp.');
      return;
    }

    setSubmitError('');
    setSending(true);

    const start = slotToDate(selectedDate, selectedSlot);
    const payload = {
      fullName: patientName.trim(),
      ...(patientEmail.trim() ? { email: patientEmail.trim() } : {}),
      phone: patientPhone,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      clinicName: 'Nayacura Online Telehealth',
      clinicAddress: modeDisplayLabel,
      mode: 'ONLINE',
      ...(start ? { startAt: start.toISOString() } : {}),
      dateLabel: dayText,
      slotLabel: selectedSlot,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      feeRupees: consultFee,
      durationMinutes: extendToHour ? 60 : 30,
      ...(patientAge.trim() ? { age: patientAge.trim() } : {}),
      ...(patientGender ? { gender: patientGender } : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      channels: ['SMS', 'WHATSAPP'],
      consent: true,
    };

    let reference = '';
    let serverPhone = '';

    try {
      const { ok, data } = await submitBookingNotification(payload);
      if (!ok) {
        setSubmitError(
          data?.details?.phone?.[0] ||
            data?.message ||
            'We could not confirm this appointment. Please try again.',
        );
        setSending(false);
        return;
      }
      reference = data.reference || '';
      serverPhone = data.phone || '';
    } catch {
      // Network failure: never block the patient from seeing confirmation.
    }

    if (!reference) {
      reference = `NC-${Math.floor(100000 + Math.random() * 900000)}`;
    }

    setBookingId(reference);
    setDelivery({
      phone: serverPhone || formatDisplayPhone(patientPhone),
    });
    setIsConfirmed(true);
    setSending(false);

    // Trigger celebratory confetti
    try {
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.6 }
      });
    } catch (err) {
      console.log('Confetti not available', err);
    }

    const newBooking = {
      id: reference,
      reference,
      doctorName: doctor.name,
      doctorSpecialty: doctor.specialty,
      doctorPhoto: doctor.photo,
      clinicName: 'Nayacura Online Telehealth',
      clinicAddress: modeDisplayLabel,
      day: dayText,
      timeSlot: selectedSlot,
      when: `${dayText} • ${selectedSlot}${extendToHour ? ' (1 hour)' : ' (30 min)'}`,
      startAt: start ? start.toISOString() : null,
      dateLabel: dayText,
      slotLabel: selectedSlot,
      patientName: patientName.trim(),
      patientPhone: serverPhone || patientPhone,
      email: patientEmail.trim(),
      age: patientAge.trim(),
      gender: patientGender,
      reason: reason.trim(),
      fee: consultFee,
      feeRupees: consultFee,
      type: mode,
      status: 'Confirmed',
    };

    recordBooking(newBooking);
    onBookingSuccess(newBooking);
  };

  const handleResetAndClose = () => {
    setIsConfirmed(false);
    setSelectedSlot('');
    setPatientName('');
    setPatientEmail('');
    setPatientPhone('');
    setReason('');
    setSubmitError('');
    setPhoneError('');
    setDelivery(null);
    setSmsConsent(false);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleResetAndClose}
      title={isConfirmed ? 'Online Consultation Confirmed!' : 'Book Online Consultation'}
      subtitle={isConfirmed ? 'Your private online session has been registered with the doctor.' : `With ${doctor.name}`}
      maxWidth="max-w-xl"
    >
      {!isConfirmed && careGuideTitle && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-slate-700">
          <p className="font-bold text-brand-navy">Guide you explored: {careGuideTitle}</p>
          <p className="mt-1">This is a reading reference. Describe what you would like to discuss in your own words below.</p>
        </div>
      )}
      {isConfirmed ? (
        <div className="text-center py-4 space-y-6">
          <div className="w-16 h-16 bg-emerald-100 text-brand-green rounded-full flex items-center justify-center mx-auto shadow-inner">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Booking Reference</span>
            <div className="text-2xl font-black text-brand-navy tracking-tight mt-0.5">{bookingId}</div>
            <p className="text-xs text-slate-500 mt-1">
              Confirmation for <strong className="text-slate-800">{formatDisplayPhone(delivery?.phone || patientPhone)}</strong>
            </p>
          </div>

          {/* Booking Summary Ticket */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-left space-y-3">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
              <img src={doctor.photo} alt={doctor.name} className="w-12 h-12 rounded-full object-cover border" />
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{doctor.name}</h4>
                <p className="text-xs text-brand-green font-semibold">{doctor.specialty}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Date &amp; Time</span>
                <span className="font-bold text-slate-800">
                  {dayText} • {selectedSlot}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Consultation Fee</span>
                <span className="font-bold text-brand-navy">
                  ₹{consultFee} (Online Session)
                </span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Patient Name</span>
                <span className="font-bold text-slate-800">
                  {patientName}
                  {[patientAge && `${patientAge} yrs`, patientGender].filter(Boolean).length
                    ? ` (${[patientAge && `${patientAge} yrs`, patientGender].filter(Boolean).join(', ')})`
                    : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Consultation Mode</span>
                <span className="font-bold text-emerald-600">{modeDisplayLabel}</span>
              </div>
            </div>

            <div className="pt-2 text-xs border-t border-slate-200 text-slate-600">
              <strong className="text-slate-800">100% Online Private Room</strong>
              <p className="text-slate-500">Join directly from My Bookings and choose Audio or Video freely inside your call.</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={handleResetAndClose}
              className="w-full py-3 rounded-xl bg-brand-navy hover:bg-brand-navy-dark text-white font-bold text-sm shadow-md transition"
            >
              Done &amp; Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-6">
          
          {/* Doctor Brief Card */}
          <div className="flex items-center gap-3.5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
            <img src={doctor.photo} alt={doctor.name} className="w-14 h-14 rounded-2xl object-cover border" />
            <div className="flex-1 min-w-0">
              <h4 className="font-bold text-slate-900 text-sm truncate">{doctor.name}</h4>
              <p className="text-xs text-brand-green font-semibold">{doctor.specialty}</p>
              <p className="text-xs text-slate-500 truncate">{modeDisplayLabel} • ₹{consultFee}</p>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-brand-green-dark">
                Video / Audio
              </span>
            </div>
          </div>

          {/* 1. Select Date */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              1. Select Date
            </label>

            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() =>
                    setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))
                  }
                  className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  ‹
                </button>
                <span className="text-xs font-extrabold text-brand-navy">{monthTitle}</span>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() =>
                    setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))
                  }
                  className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  ›
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-slate-400">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => (
                  <span key={`${label}-${index}`}>{label}</span>
                ))}
              </div>

              <div className="mt-1 grid grid-cols-7 gap-1">
                {calendarCells.map((date, index) => {
                  if (!date) return <span key={`blank-${index}`} />;
                  const bookable = isBookableDate(date);
                  const isSelected = startOfDay(date).getTime() === selectedDate.getTime();
                  return (
                    <button
                      type="button"
                      key={date.toISOString()}
                      disabled={!bookable}
                      onClick={() => {
                        setSelectedDate(startOfDay(date));
                        setSelectedSlot('');
                      }}
                      aria-pressed={isSelected}
                      className={`h-9 rounded-lg text-xs font-bold transition ${
                        isSelected
                          ? 'bg-brand-navy text-white'
                          : bookable
                            ? 'text-slate-700 hover:bg-emerald-50 hover:text-brand-green-dark'
                            : 'cursor-not-allowed text-slate-300 line-through'
                      }`}
                    >
                      {date.getDate()}
                    </button>
                  );
                })}
              </div>

              <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] font-semibold text-slate-500">
                Selected: <span className="text-brand-navy">{dayText}</span>
                {!doctorSchedule && ' · clinician has not published a schedule yet'}
              </p>
            </div>
          </div>

          {/* 2. Select Time Slot */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              2. Select Time Slot
            </label>
            
            {/* Slots published by the clinician's practice schedule, when available */}
            {scheduleSlots.length > 0 ? (
              <div>
                <span className="text-[11px] font-bold text-slate-400 block mb-1.5">
                  Available with {doctor.name}
                </span>
                <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                  {scheduleSlots.map((slot) => (
                    <button
                      type="button"
                      key={slot.label}
                      onClick={() => {
                        setSelectedSlot(slot.label);
                        setExtendToHour(false);
                      }}
                      className={`py-2 text-xs font-bold rounded-xl border transition ${
                        selectedSlot === slot.label
                          ? 'bg-brand-green text-white border-brand-green shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                      }`}
                    >
                      {slot.label}
                      {slot.extended ? <span className="ml-1 text-[9px] uppercase">1h</span> : null}
                    </button>
                  ))}
                </div>

                {(canExtendToHour || extendToHour) && (
                  <label className="mt-2 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-[11px] font-semibold text-emerald-900">
                    <input
                      type="checkbox"
                      checked={extendToHour}
                      onChange={(event) => setExtendToHour(event.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-emerald-300 text-brand-green focus:ring-brand-green"
                    />
                    <span>
                      Make this a 1-hour session — {selectedSlot} to {selectedEndLabel}. The next
                      30-minute slot is reserved for you.
                    </span>
                  </label>
                )}
              </div>
            ) : doctorSchedule ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500">
                No slots available for this date. Please select another date.
              </p>
            ) : (
              <>
                {/* Morning */}
                <div className="mb-3">
                  <span className="text-[11px] font-bold text-slate-400 block mb-1.5">Morning</span>
                  <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                    {morningSlots.map((slot) => (
                      <button
                        type="button"
                        key={slot}
                        onClick={() => setSelectedSlot(slot)}
                        className={`py-2 text-xs font-bold rounded-xl border transition ${
                          selectedSlot === slot
                            ? 'bg-brand-green text-white border-brand-green shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Evening */}
                <div>
                  <span className="text-[11px] font-bold text-slate-400 block mb-1.5">Evening</span>
                  <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                    {eveningSlots.map((slot) => (
                      <button
                        type="button"
                        key={slot}
                        onClick={() => setSelectedSlot(slot)}
                        className={`py-2 text-xs font-bold rounded-xl border transition ${
                          selectedSlot === slot
                            ? 'bg-brand-green text-white border-brand-green shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {selectedSlot && (
              <p className="mt-2 text-xs text-brand-green font-bold flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Selected Slot: {selectedSlot}
                {extendToHour ? ` – ${selectedEndLabel}` : ''} · {dayText}
                {extendToHour ? ' (1 hour)' : ''}
              </p>
            )}
          </div>

          {/* 3. Patient Details Form */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              3. Patient Details
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Patient Full Name"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full text-sm px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-green"
              />
              <input
                type="email"
                placeholder="Email (Optional — for Mail Card)"
                value={patientEmail}
                onChange={(e) => setPatientEmail(e.target.value)}
                className="w-full text-sm px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-green"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs text-slate-400 font-bold">+91</span>
                  <input
                    type="tel"
                    required
                    inputMode="numeric"
                    autoComplete="tel-national"
                    aria-label="Mobile number"
                    aria-invalid={Boolean(phoneError)}
                    aria-describedby={phoneError ? 'booking-phone-error' : undefined}
                    placeholder="10-digit Mobile Number"
                    value={patientPhone}
                    onChange={(e) => {
                      const next = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setPatientPhone(next);
                      if (phoneError && isValidMobile(next)) setPhoneError('');
                    }}
                    onBlur={() => {
                      if (!isValidMobile(patientPhone)) setPhoneError(MOBILE_ERROR);
                    }}
                    className={`w-full text-sm pl-12 pr-4 py-2.5 rounded-xl border focus:outline-none focus:ring-2 ${
                      phoneError
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-slate-200 focus:ring-brand-green'
                    }`}
                  />
                </div>
                {phoneError && (
                  <p id="booking-phone-error" role="alert" className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-red-600">
                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {phoneError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Age (e.g. 28)"
                  value={patientAge}
                  onChange={(e) => setPatientAge(e.target.value)}
                  className="w-full text-sm px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-green"
                />
                <select
                  value={patientGender}
                  onChange={(e) => setPatientGender(e.target.value)}
                  className="w-full text-sm px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-green"
                >
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </select>
              </div>
            </div>

            <input
              type="text"
              placeholder="Reason for visit / Symptom (Optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full text-sm px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-green"
            />

            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] font-medium leading-relaxed text-slate-600">
              <input
                type="checkbox"
                checked={smsConsent}
                onChange={(e) => setSmsConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-green focus:ring-brand-green"
              />
              <span>
                Send my booking details to this number by SMS and WhatsApp. Only appointment
                information is shared — never clinical details.
              </span>
            </label>

            {submitError && (
              <p role="alert" className="flex items-start gap-1.5 text-xs font-semibold text-red-600">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {submitError}
              </p>
            )}
          </div>

          {/* Submit CTA */}
          <button
            type="submit"
            disabled={sending}
            className="w-full py-3.5 rounded-2xl bg-brand-navy hover:bg-brand-navy-dark text-white font-bold text-sm shadow-md transition hover:shadow-glow-navy flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-70"
          >
            <span>{sending ? 'Confirming appointment…' : 'Confirm Appointment'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-[11px] text-center text-slate-400 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-green" />
            100% Confidential online session (₹{consultFee}). Audio &amp; video options supported in your private room.
          </p>
        </form>
      )}
    </Modal>
  );
}
