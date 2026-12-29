import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Globe2, ShieldCheck, Sunrise, Sun, Sunset, Video } from 'lucide-react';
import { DOCTORS } from '../data/healthcareData';
import { BOOKING_SERVICES } from '../data/bookingServices';
import {
  formatDisplayPhone,
  submitBookingNotification,
} from '../lib/bookingMessages';
import { recordBooking } from '../lib/bookingsStore';

const TIME_ZONE = 'Asia/Kolkata';
const dateLabel = date => date.toLocaleDateString('en-IN', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' });
const minutes = slot => {
  const [time, period] = slot.split(' ');
  const [hour, minute] = time.split(':').map(Number);
  return (hour % 12 + (period === 'PM' ? 12 : 0)) * 60 + minute;
};
const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-brand-navy';
const focusClass = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2';

export default function AppointmentScheduler({ onBookingSuccess, onClose }) {
  const [serviceId, setServiceId] = useState(BOOKING_SERVICES[0].id);
  const [dayIndex, setDayIndex] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [step, setStep] = useState('schedule');
  const [booking, setBooking] = useState(null);
  const [patient, setPatient] = useState({ name: '', email: '', phone: '', reason: '' });
  const [smsConsent, setSmsConsent] = useState(true);
  const [sending, setSending] = useState(false);
  const [delivery, setDelivery] = useState(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [dates] = useState(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const value = type => parts.find(part => part.type === type).value;
    const today = new Date(`${value('year')}-${value('month')}-${value('day')}T12:00:00+05:30`);
    return Array.from({ length: 7 }, (_, i) => new Date(today.getTime() + i * 86400000));
  });
  const service = BOOKING_SERVICES.find(item => item.id === serviceId);
  const doctor = DOCTORS.find(item => item.id === service.doctorId);
  const onlineFee = doctor.videoFee || doctor.fee;
  const modeLabel = 'Online Consultation (Video & Audio)';
  const nowParts = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const currentMinute = Number(nowParts.find(p => p.type === 'hour').value) * 60 + Number(nowParts.find(p => p.type === 'minute').value);
  const availableForDay = index => {
    const slots = index === 0 ? (doctor.availableToday ? doctor.slots.today : []) : index === 1 ? doctor.slots.tomorrow : [];
    return slots.filter(slot => index !== 0 || minutes(slot) > currentMinute);
  };
  const available = availableForDay(dayIndex);
  const allSlots = [...new Set([
    '11:00 AM', '11:30 AM', '12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM', '02:00 PM', '02:30 PM',
    '03:00 PM', '03:30 PM', '04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM', '06:00 PM', '06:30 PM', '07:00 PM', '07:30 PM',
    ...available,
  ])].sort((a, b) => minutes(a) - minutes(b));
  const groups = [
    { title: 'Morning', Icon: Sunrise, slots: allSlots.filter(slot => minutes(slot) < 720) },
    { title: 'Afternoon', Icon: Sun, slots: allSlots.filter(slot => minutes(slot) >= 720 && minutes(slot) < 1020) },
    { title: 'Evening', Icon: Sunset, slots: allSlots.filter(slot => minutes(slot) >= 1020) },
  ];

  const confirmBooking = async (event) => {
    event.preventDefault();
    if (!available.includes(selectedSlot) || booking || sending) return;
    setSending(true);
    const dayStr = dateLabel(dates[dayIndex]);
    let reference = '';
    let serverPhone = '';

    if (smsConsent) {
      try {
        const { ok, data } = await submitBookingNotification({
          fullName: patient.name.trim(),
          ...(patient.email.trim() ? { email: patient.email.trim() } : {}),
          phone: patient.phone,
          doctorName: doctor.name,
          specialty: doctor.specialty,
          clinicName: 'Nayacura Online Telehealth',
          clinicAddress: modeLabel,
          mode: 'ONLINE',
          dateLabel: dayStr,
          slotLabel: selectedSlot,
          ...(patient.reason.trim() ? { reason: patient.reason.trim() } : {}),
          timezone: TIME_ZONE,
          feeRupees: onlineFee,
          channels: ['SMS', 'WHATSAPP'],
          consent: true,
        });
        if (ok) {
          reference = data.reference || '';
          serverPhone = data.phone || '';
        }
      } catch {
        // Offline / backend unreachable: still complete the local booking.
      }
    }

    const fallbackId = `NC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const finalId = reference || fallbackId;
    const newBooking = {
      id: finalId,
      reference: finalId,
      doctorName: doctor.name, doctorSpecialty: doctor.specialty, doctorPhoto: doctor.photo,
      serviceId: service.id, serviceName: service.name,
      clinicName: 'Nayacura Online Telehealth', clinicAddress: modeLabel,
      day: dayStr, timeSlot: selectedSlot, timeZone: TIME_ZONE,
      dateLabel: dayStr, slotLabel: selectedSlot,
      when: `${dayStr}, ${selectedSlot} (30 min)`,
      patientName: patient.name.trim(), patientPhone: serverPhone || patient.phone, reason: patient.reason.trim(),
      fee: onlineFee, feeRupees: onlineFee, type: 'online', status: 'Confirmed',
    };
    setDelivery({
      phone: serverPhone || formatDisplayPhone(patient.phone),
    });
    recordBooking(newBooking);
    onBookingSuccess(newBooking);
    setBooking(newBooking);
    setSending(false);
    setStep('success');
  };

  return (
    <section className="bg-[#FCFCFD] text-[#25272D]">
      <div className="mx-auto grid min-h-[650px] max-w-[1440px] lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.55fr)]">
        <aside className={`${step === 'schedule' ? 'flex' : 'hidden lg:flex'} min-w-0 flex-col border-b border-slate-200 bg-white px-4 py-5 sm:px-10 sm:py-9 lg:border-b-0 lg:border-r lg:py-12`}>
          <ShieldCheck className="mb-7 hidden sm:block h-12 w-12 fill-brand-navy-soft text-brand-navy" aria-hidden="true" />
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">Book Online Consult</h1>
          <p className="mt-6 hidden sm:block max-w-sm text-lg leading-relaxed text-slate-500">One private online booking — talk via Video or Audio anytime during your session.</p>
          <label className="mt-4 sm:mt-8 text-sm font-medium text-slate-500">
            Services
            <select aria-label="Choose a sexual wellness service" value={serviceId} disabled={step === 'success'} onChange={e => { setServiceId(e.target.value); setSelectedSlot(''); setDayIndex(0); setStep('schedule'); }} className={inputClass}>
              {BOOKING_SERVICES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <p className="mt-4 text-sm font-medium text-brand-navy">{doctor.name}</p>
          <p className="mt-1 text-sm text-slate-500">{doctor.specialty}</p>
          <p className="mt-5 flex items-start gap-2 text-sm leading-relaxed text-slate-500"><Video className="mt-0.5 h-4 w-4 shrink-0 text-brand-green" aria-hidden="true" />100% Online · Video or Audio during call</p>
          <p className="mt-4 font-semibold text-brand-navy">₹{onlineFee} <span className="text-sm font-normal text-slate-500">· Online Session</span></p>
          <div className="hidden lg:block mt-8 pt-6 lg:mt-auto">
            {step === 'details' ? <button type="button" onClick={() => setStep('schedule')} className={`inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-brand-navy ${focusClass}`}><ArrowLeft className="h-4 w-4" /> Back</button>
              : <button type="button" onClick={onClose} className={`inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-brand-navy ${focusClass}`}><ArrowLeft className="h-4 w-4" /> Back</button>}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col px-4 py-5 sm:px-10 sm:py-9 lg:px-12 lg:py-12">
          {step === 'details' && <button type="button" onClick={() => setStep('schedule')} className={`mb-5 inline-flex items-center gap-2 self-start text-sm font-semibold text-brand-navy lg:hidden ${focusClass}`}><ArrowLeft className="h-4 w-4" /> Change date or time</button>}
          {step === 'schedule' && <>
            <h2 className="text-base text-slate-500">Availability</h2>
            <div className="mt-4 flex gap-3 overflow-x-auto pb-3 sm:gap-5" aria-label="Choose appointment date">
              {dates.map((date, index) => {
                const count = availableForDay(index).length;
                return <div key={date.toISOString()} className="w-[78px] shrink-0 text-center">
                  <button type="button" disabled={!count} aria-pressed={dayIndex === index} aria-label={`${dateLabel(date)}, ${count} slots`} onClick={() => { setDayIndex(index); setSelectedSlot(''); }} className={`flex h-[78px] w-full flex-col items-center justify-center gap-1 rounded-2xl border ${focusClass} ${dayIndex === index ? 'border-brand-navy bg-brand-navy text-white shadow-md' : 'border-slate-200 bg-white shadow-sm hover:border-brand-navy'} disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#F2F3F5] disabled:text-slate-300 disabled:shadow-none`}>
                    <span className="text-xs uppercase">{index === 0 ? 'Today' : date.toLocaleDateString('en-IN', { weekday: 'short', timeZone: TIME_ZONE })}</span>
                    <span className="text-2xl font-semibold">{date.toLocaleDateString('en-IN', { day: 'numeric', timeZone: TIME_ZONE })}</span>
                  </button>
                  <p className="mt-2 text-sm text-slate-400">{count ? `${count} slots` : 'Unavailable'}</p>
                </div>;
              })}
            </div>
            <div className="mb-7 mt-8 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-medium">Available Slots</h2>
              <span className="inline-flex items-center gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-base"><Globe2 className="h-5 w-5 text-slate-400" aria-hidden="true" /> Asia/Kolkata</span>
            </div>
            <div className="space-y-7">
              {groups.map(({ title, Icon, slots }) => <fieldset key={title}>
                <legend className="mb-3 flex items-center gap-2 text-base text-slate-500"><Icon className="h-5 w-5" aria-hidden="true" />{title}</legend>
                <div className="flex flex-wrap gap-3">{slots.map(slot => <button key={slot} type="button" disabled={!available.includes(slot)} aria-pressed={selectedSlot === slot} onClick={() => setSelectedSlot(slot)} className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-medium ${focusClass} ${selectedSlot === slot ? 'border-brand-navy bg-brand-navy text-white shadow-sm' : 'border-slate-200 bg-white shadow-sm hover:border-brand-navy'} disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#F2F3F5] disabled:text-slate-400 disabled:shadow-none`}>{slot}</button>)}</div>
              </fieldset>)}
            </div>
            {!available.length && <p role="status" className="mt-6 text-sm text-slate-500">No slots available for this date. Choose another day or specialist.</p>}
            <div className="mt-auto flex flex-col justify-between gap-5 pt-12 sm:flex-row sm:items-end">
              <p aria-live="polite" className="max-w-xs text-sm leading-relaxed text-slate-500">{selectedSlot ? `${dateLabel(dates[dayIndex])} at ${selectedSlot} · Asia/Kolkata` : 'Select an available date and time to schedule your private consultation.'}</p>
              <button type="button" disabled={!available.includes(selectedSlot)} onClick={() => setStep('details')} className={`inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-brand-navy px-5 py-3 text-lg font-medium text-white hover:bg-brand-navy-dark disabled:cursor-not-allowed disabled:bg-[#DFDFDF] disabled:text-[#A0A0A0] ${focusClass}`}>Confirm Schedule <ArrowRight className="h-5 w-5" /></button>
            </div>
          </>}

          {step === 'details' && <form onSubmit={confirmBooking} className="mx-auto w-full max-w-xl space-y-6">
            <div><h2 className="text-2xl font-semibold">Your booking details</h2><p className="mt-3 font-medium text-brand-navy">{service.name}</p><p className="mt-2 text-slate-500">{dateLabel(dates[dayIndex])} · {selectedSlot} · Asia/Kolkata</p></div>
            <label className="block text-sm font-medium">Patient name<input required autoComplete="name" maxLength={100} value={patient.name} onChange={e => setPatient({ ...patient, name: e.target.value })} pattern=".*\S.*" className={inputClass} /></label>
            <label className="block text-sm font-medium">Email address <span className="text-slate-400">(optional — instant confirmation card)</span><input type="email" autoComplete="email" value={patient.email} onChange={e => setPatient({ ...patient, email: e.target.value })} className={inputClass} /></label>
            <label className="block text-sm font-medium">Mobile number (+91)<input required type="tel" autoComplete="tel-national" inputMode="numeric" pattern="[0-9]{10}" title="Enter a 10-digit mobile number" value={patient.phone} onChange={e => setPatient({ ...patient, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} className={inputClass} /></label>
            <label className="block text-sm font-medium">Reason for visit <span className="text-slate-400">(optional)</span><textarea rows={3} maxLength={1000} value={patient.reason} onChange={e => setPatient({ ...patient, reason: e.target.value })} className={inputClass} /></label>
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-600">
              <input type="checkbox" checked={smsConsent} onChange={e => setSmsConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-green" />
              <span>Send my booking confirmation to this mobile number via SMS and WhatsApp (no clinical details shared).</span>
            </label>
            <p className="text-sm text-slate-500">Consultation fee: ₹{onlineFee} · Online {modeLabel}.</p>
            <button type="submit" disabled={sending} className={`inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-brand-navy px-5 py-3 font-semibold text-white hover:bg-brand-navy-dark disabled:opacity-60 ${focusClass}`}>{sending ? 'Confirming & sending...' : 'Confirm Appointment'} <ArrowRight className="h-5 w-5" /></button>
          </form>}

          {step === 'success' && (
              <div role="status" className="mx-auto my-auto w-full max-w-xl space-y-6 py-10">
                <CheckCircle2 className="h-14 w-14 text-brand-green" />
                <h2 className="text-3xl font-semibold">Appointment confirmed</h2>
                <p className="text-slate-500">
                  Booking for <strong>{formatDisplayPhone(delivery?.phone || booking.patientPhone)}</strong> saved in My Bookings.
                </p>
                <dl className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
                  {Object.entries({ 'Booking reference': booking.id, Service: booking.serviceName, Specialist: booking.doctorName, Patient: booking.patientName, 'Date & time': `${booking.day} · ${booking.timeSlot}`, 'Time zone': TIME_ZONE, Mode: modeLabel, Fee: `₹${booking.fee} · Online Consult` }).map(([label, value]) => <div key={label}><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}
                </dl>
                <button type="button" onClick={onClose} className={`inline-flex rounded-xl bg-brand-navy px-5 py-3 font-semibold text-white ${focusClass}`}>Done & Close</button>
              </div>
          )}
        </div>
      </div>
    </section>
  );
}
