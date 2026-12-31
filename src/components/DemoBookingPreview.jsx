import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Globe2,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  Video,
} from 'lucide-react';
import { DOCTORS } from '../data/healthcareData';
import { BOOKING_SERVICES } from '../data/bookingServices';
import {
  createDemoReference,
} from '../lib/demoPreview';

const TIME_ZONE = 'Asia/Kolkata';
const dateLabel = (date) =>
  date.toLocaleDateString('en-IN', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const slotMinutes = (slot) => {
  const [time, period] = slot.split(' ');
  const [hour, minute] = time.split(':').map(Number);
  return ((hour % 12) + (period === 'PM' ? 12 : 0)) * 60 + minute;
};

const inputClass =
  'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-brand-navy';
const focusClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2';

const DEFAULT_DEMO_SLOTS = [
  '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '02:00 PM', '02:30 PM', '03:00 PM', '03:30 PM',
  '05:00 PM', '05:30 PM', '06:00 PM', '06:30 PM',
];

/**
 * Isolated Client Demo Preview restoring the pre-change AppointmentScheduler
 * split-card design and flow (reference: git HEAD src/components/AppointmentScheduler.jsx).
 *
 * SAFETY GUARANTEES:
 * - Zero network requests, zero DB writes, zero localStorage writes.
 * - Zero SMS, WhatsApp, email, or payment calls.
 * - Confirmation stays in memory and does not claim an appointment was created.
 */
export default function DemoBookingPreview({ onClose }) {
  const [serviceId, setServiceId] = useState(BOOKING_SERVICES[0].id);
  const [dayIndex, setDayIndex] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [step, setStep] = useState('schedule'); // 'schedule' | 'details' | 'success'
  const [demoBooking, setDemoBooking] = useState(null);
  const [patient, setPatient] = useState({ name: '', email: '', phone: '', reason: '' });

  const [dates] = useState(() => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const value = (type) => parts.find((part) => part.type === type).value;
    const today = new Date(`${value('year')}-${value('month')}-${value('day')}T12:00:00+05:30`);
    return Array.from({ length: 7 }, (_, i) => new Date(today.getTime() + (i + 1) * 86400000));
  });

  const service = BOOKING_SERVICES.find((item) => item.id === serviceId) || BOOKING_SERVICES[0];
  const doctor = DOCTORS.find((item) => item.id === service.doctorId) || DOCTORS[0];
  const onlineFee = doctor.videoFee || doctor.fee;
  const modeLabel = 'Online Consultation (Video & Audio)';

  const groups = [
    { title: 'Morning', Icon: Sunrise, slots: DEFAULT_DEMO_SLOTS.filter((s) => slotMinutes(s) < 720) },
    { title: 'Afternoon', Icon: Sun, slots: DEFAULT_DEMO_SLOTS.filter((s) => slotMinutes(s) >= 720 && slotMinutes(s) < 1020) },
    { title: 'Evening', Icon: Sunset, slots: DEFAULT_DEMO_SLOTS.filter((s) => slotMinutes(s) >= 1020) },
  ];

  const handleConfirmDemo = (event) => {
    event.preventDefault();
    if (!selectedSlot) return;
    setDemoBooking({
      reference: createDemoReference(),
      serviceName: service.name,
      doctorName: doctor.name,
      patientName: patient.name.trim(),
      day: dateLabel(dates[dayIndex]),
      timeSlot: selectedSlot,
      fee: onlineFee,
    });
    setStep('success');
  };

  const resetDemo = () => {
    setDemoBooking(null);
    setSelectedSlot('');
    setDayIndex(0);
    setStep('schedule');
  };

  return (
    <section className="bg-[#FCFCFD] text-[#25272D]" data-demo-preview="true">
      <div className="mx-auto grid min-h-[650px] max-w-[1440px] lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.55fr)]">
        <aside
          className={`${
            step === 'schedule' ? 'flex' : 'hidden lg:flex'
          } min-w-0 flex-col border-b border-slate-200 bg-white px-4 py-5 sm:px-10 sm:py-9 lg:border-b-0 lg:border-r lg:py-12`}
        >
          <div className="mb-5 flex items-center gap-2">
            <ShieldCheck className="hidden sm:block h-12 w-12 fill-brand-navy-soft text-brand-navy" aria-hidden="true" />
          </div>

          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">Book Online Consult</h1>
          <p className="mt-6 hidden sm:block max-w-sm text-lg leading-relaxed text-slate-500">
            Choose a specialist, select a convenient time, and review your consultation details.
          </p>

          <label className="mt-4 sm:mt-8 text-sm font-medium text-slate-500">
            Services
            <select
              aria-label="Choose a sexual wellness service"
              value={serviceId}
              disabled={step === 'success'}
              onChange={(e) => {
                setServiceId(e.target.value);
                setSelectedSlot('');
                setDayIndex(0);
                setStep('schedule');
              }}
              className={inputClass}
            >
              {BOOKING_SERVICES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <p className="mt-4 text-sm font-medium text-brand-navy">{doctor.name}</p>
          <p className="mt-1 text-sm text-slate-500">{doctor.specialty}</p>
          <p className="mt-5 flex items-start gap-2 text-sm leading-relaxed text-slate-500">
            <Video className="mt-0.5 h-4 w-4 shrink-0 text-brand-green" aria-hidden="true" />
            {modeLabel}
          </p>
          <p className="mt-4 font-semibold text-brand-navy">
            ₹{onlineFee} <span className="text-sm font-normal text-slate-500">· Consultation Fee</span>
          </p>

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
                <ArrowLeft className="h-4 w-4" /> Close Preview
              </button>
            )}
          </div>
        </aside>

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

          {step === 'schedule' && (
            <>
              <h2 className="text-base text-slate-500">Choose a Date</h2>
              <div className="mt-4 flex gap-3 overflow-x-auto pb-3 sm:gap-5" aria-label="Choose appointment date">
                {dates.map((date, index) => (
                  <div key={date.toISOString()} className="w-[78px] shrink-0 text-center">
                    <button
                      type="button"
                      aria-pressed={dayIndex === index}
                      onClick={() => {
                        setDayIndex(index);
                        setSelectedSlot('');
                      }}
                      className={`flex h-[78px] w-full flex-col items-center justify-center gap-1 rounded-2xl border ${focusClass} ${
                        dayIndex === index
                          ? 'border-brand-navy bg-brand-navy text-white shadow-md'
                          : 'border-slate-200 bg-white shadow-sm hover:border-brand-navy'
                      }`}
                    >
                      <span className="text-xs uppercase">
                        {date.toLocaleDateString('en-IN', { weekday: 'short', timeZone: TIME_ZONE })}
                      </span>
                      <span className="text-2xl font-semibold">
                        {date.toLocaleDateString('en-IN', { day: 'numeric', timeZone: TIME_ZONE })}
                      </span>
                    </button>
                    <p className="mt-2 text-sm text-slate-400">{DEFAULT_DEMO_SLOTS.length} slots</p>
                  </div>
                ))}
              </div>

              <div className="mb-7 mt-8 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-medium">Time Slots</h2>
                <span className="inline-flex items-center gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-base">
                  <Globe2 className="h-5 w-5 text-slate-400" aria-hidden="true" /> {TIME_ZONE}
                </span>
              </div>

              <div className="space-y-7">
                {groups.map(({ title, Icon, slots }) => (
                  <fieldset key={title}>
                    <legend className="mb-3 flex items-center gap-2 text-base text-slate-500">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      {title}
                    </legend>
                    <div className="flex flex-wrap gap-3">
                      {slots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          aria-pressed={selectedSlot === slot}
                          onClick={() => setSelectedSlot(slot)}
                          className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-medium ${focusClass} ${
                            selectedSlot === slot
                              ? 'border-brand-navy bg-brand-navy text-white shadow-sm'
                              : 'border-slate-200 bg-white shadow-sm hover:border-brand-navy'
                          }`}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>

              <div className="mt-auto flex flex-col justify-between gap-5 pt-12 sm:flex-row sm:items-end">
                <p aria-live="polite" className="max-w-xs text-sm leading-relaxed text-slate-500">
                  {selectedSlot
                    ? `Selected: ${dateLabel(dates[dayIndex])} at ${selectedSlot} · ${TIME_ZONE}`
                    : 'Select a date and time to continue.'}
                </p>
                <button
                  type="button"
                  disabled={!selectedSlot}
                  onClick={() => setStep('details')}
                  className={`inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-brand-navy px-5 py-3 text-lg font-medium text-white hover:bg-brand-navy-dark disabled:cursor-not-allowed disabled:bg-[#DFDFDF] disabled:text-[#A0A0A0] ${focusClass}`}
                >
                  Preview Details <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            </>
          )}

          {step === 'details' && (
            <form onSubmit={handleConfirmDemo} className="mx-auto w-full max-w-xl space-y-5">
              <div>
                <h2 className="text-2xl font-semibold">Consultation Details</h2>
                <p className="mt-2 font-medium text-brand-navy">{service.name}</p>
                <p className="mt-1 text-slate-500">
                  {dateLabel(dates[dayIndex])} · {selectedSlot} · {TIME_ZONE}
                </p>
              </div>

              <label className="block text-sm font-medium">
                Name
                <input
                  required
                  value={patient.name}
                  onChange={(e) => setPatient({ ...patient, name: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-medium">
                Email
                <input
                  type="email"
                  value={patient.email}
                  onChange={(e) => setPatient({ ...patient, email: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-medium">
                Phone
                <input
                  type="tel"
                  value={patient.phone}
                  onChange={(e) => setPatient({ ...patient, phone: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-medium">
                Note
                <textarea
                  rows={2}
                  value={patient.reason}
                  onChange={(e) => setPatient({ ...patient, reason: e.target.value })}
                  className={inputClass}
                />
              </label>

              <button
                type="submit"
                className={`inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-brand-navy px-5 py-3 font-semibold text-white hover:bg-brand-navy-dark ${focusClass}`}
              >
                Review Consultation <ArrowRight className="h-5 w-5" />
              </button>
            </form>
          )}

          {step === 'success' && demoBooking && (
            <div role="status" className="mx-auto my-auto w-full max-w-xl space-y-6 py-8">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-14 w-14 text-brand-green" />
              </div>
              <h2 className="text-3xl font-semibold">Consultation Summary</h2>
              <p className="text-slate-600">
                No appointment has been created and no payment has been charged.
              </p>
              <dl className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6">
                {Object.entries({
                  Service: demoBooking.serviceName,
                  Specialist: demoBooking.doctorName,
                  Name: demoBooking.patientName,
                  'Date & time': `${demoBooking.day} · ${demoBooking.timeSlot}`,
                  'Time zone': TIME_ZONE,
                  Status: 'Appointment not created',
                  'Consultation fee': `₹${demoBooking.fee} (Not Charged)`,
                  Notifications: 'None sent',
                }).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-400">{label}</dt>
                    <dd className="mt-0.5 text-sm font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={resetDemo}
                  className={`inline-flex rounded-xl bg-brand-navy px-5 py-3 font-semibold text-white hover:bg-brand-navy-dark ${focusClass}`}
                >
                  Start Again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className={`inline-flex rounded-xl border border-slate-200 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50 ${focusClass}`}
                >
                  Close Preview
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
