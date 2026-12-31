import { useEffect, useRef, useState } from 'react';
import { FlaskConical, X } from 'lucide-react';
import AppointmentScheduler from './AppointmentScheduler';
import DemoBookingPreview from './DemoBookingPreview';
import { isDemoBookingPreviewEnabled } from '../lib/demoPreview';

export default function BookingScheduleModal({ onClose, onBookingSuccess }) {
  const dialogRef = useRef(null);
  const previewAllowed = isDemoBookingPreviewEnabled();
  const [viewMode, setViewMode] = useState('live'); // 'live' | 'demo'

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Book Appointment"
      className="booking-schedule-dialog m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-7xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-4 py-2 sm:px-6 sm:py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-brand-navy">
            {previewAllowed && viewMode === 'demo' ? 'Client Demo Booking Preview' : 'Schedule your consultation'}
          </span>
          {previewAllowed && (
            <div role="tablist" aria-label="Booking mode" className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'live'}
                onClick={() => setViewMode('live')}
                className={`rounded-full px-3 py-1 transition ${
                  viewMode === 'live' ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-600 hover:text-brand-navy'
                }`}
              >
                Live Verified
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'demo'}
                onClick={() => setViewMode('demo')}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition ${
                  viewMode === 'demo' ? 'bg-amber-400 text-amber-950 shadow-sm' : 'text-slate-600 hover:text-amber-800'
                }`}
              >
                <FlaskConical className="h-3 w-3" aria-hidden="true" />
                Demo Preview
              </button>
            </div>
          )}
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label="Close booking" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"><X className="h-5 w-5" /></button>
      </div>
      {previewAllowed && viewMode === 'demo' ? (
        <DemoBookingPreview onClose={onClose} />
      ) : (
        <AppointmentScheduler onClose={onClose} onBookingSuccess={onBookingSuccess} />
      )}
    </dialog>
  );
}
