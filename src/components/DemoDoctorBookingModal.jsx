import { useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, FlaskConical, ShieldCheck } from 'lucide-react';
import Modal from './ui/Modal';
import {
  createDemoReference,
  DEMO_BANNER_TEXT,
  SYNTHETIC_DEMO_PATIENT,
} from '../lib/demoPreview';

const DEMO_SLOTS = ['10:00 AM', '11:30 AM', '02:30 PM', '04:00 PM', '05:30 PM', '07:00 PM'];

/**
 * Isolated doctor-specific Client Demo Preview modal (restores the pre-change
 * BookingModal visual card experience for static demo profiles only).
 *
 * SAFETY GUARANTEES:
 * - Zero network requests, zero DB writes, zero localStorage writes.
 * - Zero SMS, WhatsApp, email, or payment calls.
 * - Synthetic placeholder data only; clearly labeled DEMO throughout.
 */
export default function DemoDoctorBookingModal({ isOpen, onClose, doctor }) {
  const [selectedDayOffset, setSelectedDayOffset] = useState(1);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [patientName, setPatientName] = useState(SYNTHETIC_DEMO_PATIENT.name);
  const [demoRef, setDemoRef] = useState('');

  if (!doctor) return null;

  const days = Array.from({ length: 5 }, (_, idx) => {
    const d = new Date(Date.now() + (idx + 1) * 86400000);
    return {
      offset: idx + 1,
      label: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
    };
  });
  const selectedDayLabel = days.find((d) => d.offset === selectedDayOffset)?.label || days[0].label;
  const demoFee = doctor.videoFee || doctor.fee || 599;

  const handleConfirm = (event) => {
    event.preventDefault();
    if (!selectedSlot) return;
    setDemoRef(createDemoReference());
  };

  const handleClose = () => {
    setDemoRef('');
    setSelectedSlot('');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={demoRef ? 'Demo Confirmation Preview' : 'Demo Consultation Preview'}
      subtitle={`Simulated preview with ${doctor.name} — no real booking`}
      maxWidth="max-w-xl"
    >
      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <span>{DEMO_BANNER_TEXT}</span>
      </div>

      {demoRef ? (
        <div className="space-y-5 py-2 text-center" role="status">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-brand-green">
            <CheckCircle2 className="h-10 w-10" aria-hidden="true" />
          </div>
          <div>
            <span className="inline-flex rounded-full border border-amber-300 bg-amber-100 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-900">
              Demo Only — Not Saved
            </span>
            <div className="mt-2 text-2xl font-black text-brand-navy">{demoRef}</div>
            <p className="mt-1 text-xs text-slate-600">
              Simulated booking preview only. No appointment, payment, SMS, WhatsApp, or email was created.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-700 space-y-1.5">
            <p><strong>Demo Clinician:</strong> {doctor.name}</p>
            <p><strong>Synthetic Patient:</strong> {patientName}</p>
            <p><strong>Sample Date &amp; Time:</strong> {selectedDayLabel} · {selectedSlot}</p>
            <p><strong>Simulated Fee:</strong> ₹{demoFee} (Not Charged)</p>
            <p><strong>Status:</strong> DEMO ONLY (Not persisted)</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-full rounded-xl bg-brand-navy py-3 text-sm font-bold text-white hover:bg-brand-navy-dark"
          >
            Close Demo Preview
          </button>
        </div>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-5">
          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            {doctor.photo && (
              <img src={doctor.photo} alt={doctor.name} className="h-12 w-12 rounded-xl object-cover border" />
            )}
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-bold text-slate-900">{doctor.name} (Demo)</h4>
              <p className="truncate text-xs text-slate-500">{doctor.specialty} · Simulated ₹{demoFee}</p>
            </div>
            <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
              Demo
            </span>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Pick a Sample Date
            </span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {days.map((day) => (
                <button
                  key={day.offset}
                  type="button"
                  onClick={() => {
                    setSelectedDayOffset(day.offset);
                    setSelectedSlot('');
                  }}
                  className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    selectedDayOffset === day.offset
                      ? 'border-brand-navy bg-brand-navy text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-brand-navy/40'
                  }`}
                >
                  {day.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              2. Pick a Sample Slot
            </span>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedSlot(slot)}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    selectedSlot === slot
                      ? 'border-brand-green bg-brand-green text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
            {selectedSlot && (
              <p className="flex items-center gap-1 text-xs font-bold text-emerald-700">
                <Clock className="h-3.5 w-3.5" /> Demo selection: {selectedDayLabel} · {selectedSlot}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              3. Synthetic Name Only
            </label>
            <input
              type="text"
              required
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={!selectedSlot}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-navy py-3.5 text-sm font-bold text-white hover:bg-brand-navy-dark disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            <span>{selectedSlot ? 'Show Demo Confirmation' : 'Select a Sample Slot'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <p className="flex items-center justify-center gap-1 text-center text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
            Preview only — never calls the server or saves real patient data.
          </p>
        </form>
      )}
    </Modal>
  );
}
