/**
 * Isolated Client Demo Preview switch.
 *
 * - Strictly disabled by default.
 * - ALWAYS disabled in production builds (env.PROD === true), even if
 *   VITE_DEMO_BOOKING_PREVIEW is accidentally set to "true".
 * - Used ONLY to preview static demo UI flows with synthetic data and zero
 *   backend writes, payments, SMS, WhatsApp, or emails.
 */
export function isDemoBookingPreviewEnabled(envOverride) {
  const env = envOverride ?? (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {});
  if (env.PROD === true || env.MODE === 'production') return false;
  return env.VITE_DEMO_BOOKING_PREVIEW === 'true';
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
