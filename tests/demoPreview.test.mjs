import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isDemoBookingPreviewEnabled,
  createDemoReference,
  SYNTHETIC_DEMO_PATIENT,
} from '../src/lib/demoPreview.js';

test('isDemoBookingPreviewEnabled defaults to false and is hard-blocked in production', () => {
  assert.equal(isDemoBookingPreviewEnabled({}), false);
  assert.equal(isDemoBookingPreviewEnabled({ VITE_DEMO_BOOKING_PREVIEW: 'false' }), false);
  assert.equal(isDemoBookingPreviewEnabled({ VITE_DEMO_BOOKING_PREVIEW: 'true', PROD: true }), false);
  assert.equal(isDemoBookingPreviewEnabled({ VITE_DEMO_BOOKING_PREVIEW: 'true', MODE: 'production' }), false);
  assert.equal(isDemoBookingPreviewEnabled({ VITE_DEMO_BOOKING_PREVIEW: 'true', PROD: false, MODE: 'development' }), true);
});

test('createDemoReference uses DEMO-NC- prefix and synthetic patient is clearly non-real', () => {
  const ref = createDemoReference();
  assert.match(ref, /^DEMO-NC-\d{6}$/);
  assert.match(SYNTHETIC_DEMO_PATIENT.name, /Synthetic Demo/i);
  assert.match(SYNTHETIC_DEMO_PATIENT.email, /\.invalid$/);
});

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

test('DemoBookingPreview.jsx has zero network, DB, localStorage, payment, SMS, WhatsApp, or email calls', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/DemoBookingPreview.jsx'), 'utf8');
  const code = stripComments(src);
  assert.match(code, /DEMO_BANNER_TEXT/);
  assert.match(code, /Demo Only — Not Saved/);
  assert.match(code, /createDemoReference/);
  assert.doesNotMatch(code, /\bfetch\(/);
  assert.doesNotMatch(code, /localStorage/);
  assert.doesNotMatch(code, /recordBooking/);
  assert.doesNotMatch(code, /bookingApi/);
  assert.doesNotMatch(code, /createAppointment/);
  assert.doesNotMatch(code, /verifyAppointmentPayment/);
  assert.doesNotMatch(code, /submitBookingNotification/);
});

test('DemoDoctorBookingModal.jsx has zero network, DB, localStorage, payment, SMS, WhatsApp, or email calls', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/DemoDoctorBookingModal.jsx'), 'utf8');
  const code = stripComments(src);
  assert.match(code, /DEMO_BANNER_TEXT/);
  assert.match(code, /Demo Only — Not Saved/);
  assert.match(code, /createDemoReference/);
  assert.doesNotMatch(code, /\bfetch\(/);
  assert.doesNotMatch(code, /localStorage/);
  assert.doesNotMatch(code, /recordBooking/);
  assert.doesNotMatch(code, /bookingApi/);
  assert.doesNotMatch(code, /createAppointment/);
  assert.doesNotMatch(code, /verifyAppointmentPayment/);
  assert.doesNotMatch(code, /submitBookingNotification/);
});

test('Real BookingScheduleModal defaults to live verified booking and never falls back to demo on failure', () => {
  const modalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/BookingScheduleModal.jsx'), 'utf8');
  assert.match(modalSrc, /useState\('live'\)/);
  assert.match(modalSrc, /isDemoBookingPreviewEnabled/);

  const realSched = fs.readFileSync(path.join(process.cwd(), 'src/components/AppointmentScheduler.jsx'), 'utf8');
  assert.doesNotMatch(realSched, /DemoBookingPreview/);
  assert.doesNotMatch(realSched, /DEFAULT_DEMO_SLOTS/);
});

test('DoctorDirectory.jsx uses blue "Book Online Consultation" button on demo preview cards while preserving demo disclosures and live isolation', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/DoctorDirectory.jsx'), 'utf8');
  assert.doesNotMatch(src, /Try Demo Booking \(Preview\)/);
  assert.match(src, /isDemoBookingPreviewEnabled\(\) && !doc\.isServerBookable/);
  assert.doesNotMatch(src, /bg-amber-50 px-6 py-2\.5 text-xs font-bold text-amber-950/);
  const blueButtons = src.match(/bg-brand-navy px-6 py-2\.5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-navy-dark/g) || [];
  assert.equal(blueButtons.length, 2);
  assert.match(src, /Demo profile · Reviews not live/);
  assert.match(src, /This clinician has not published a live schedule yet\./);
  assert.match(src, /Demo Profile — Booking Unavailable/);
  const matches = src.match(/<span>Book Online Consultation<\/span>/g) || [];
  assert.equal(matches.length, 2);
});
