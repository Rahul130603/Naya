/**
 * Isolated Client Demo Preview switch.
 *
 * - Enabled only when VITE_DEMO_BOOKING_PREVIEW is explicitly "true".
 * - The production demo build opts in so the live site can show sample slots.
 * - Used ONLY to preview static demo UI flows with synthetic data and zero
 *   backend writes, payments, SMS, WhatsApp, or emails.
 */
export function isDemoBookingPreviewEnabled(envOverride) {
  const env = envOverride ?? (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {});
  return env.VITE_DEMO_BOOKING_PREVIEW === 'true';
}

export const DEMO_DOCTOR_SLOTS = ['10:00 AM', '11:30 AM', '02:30 PM', '04:00 PM', '05:30 PM', '07:00 PM'];

export function getDemoCardAvailability(doctor, envOverride) {
  if (!isDemoBookingPreviewEnabled(envOverride) || doctor?.isDemo !== true || doctor.isServerBookable) return null;
  return {
    isDemo: true,
    availableToday: false,
    hasPublishedSchedule: false,
    dayLabel: 'Tomorrow · Demo only',
    slots: DEMO_DOCTOR_SLOTS.map((label) => ({ label })),
  };
}

export const SYNTHETIC_DEMO_PATIENT = {
  name: 'Asha Verma (Synthetic Demo)',
  email: 'demo.preview@example.invalid',
  phone: '+91 90000 00000',
  reason: 'Simulated client preview — not real clinical information.',
};

export function createDemoReference() {
  const digits = Math.floor(100000 + Math.random() * 900000);
  return `DEMO-NC-${digits}`;
}

export const DEMO_BANNER_TEXT =
  'DEMO PREVIEW — Simulated flow only. No real appointment, payment, SMS, WhatsApp, or email is sent.';
