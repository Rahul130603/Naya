import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('App.jsx wires 404 NotFoundPage fallback, skip link, and persistent AuthModal login', () => {
  const app = read('src/App.jsx');
  assert.match(app, /import NotFoundPage from '\.\/pages\/NotFoundPage';/);
  assert.match(app, /<Route path="\*" element=\{<NotFoundPage \/>\} \/>/);
  assert.match(app, /href="#main-content"/);
  assert.match(app, /<main id="main-content"/);
  assert.match(app, /<AuthModal[\s\S]*onLoginSuccess=\{handleLoginSuccess\}/);
});

test('NotFoundPage renders semantic h1 and navigation links', () => {
  const page = read('src/pages/NotFoundPage.jsx');
  assert.match(page, /<h1\b[^>]*>[\s\S]*Page not found/);
  assert.match(page, /to="\/"/);
  assert.match(page, /to="\/consult-sexologist"/);
});

test('Navbar city dropdown closes on Escape, exposes aria-expanded, and guards user.name', () => {
  const navbar = read('src/components/Navbar.jsx');
  assert.match(navbar, /if \(mobileMenuOpen \|\| cityDropdownOpen(?: \|\| mindDropdownOpen)?\) window\.addEventListener\('keydown'/);
  assert.match(navbar, /setCityDropdownOpen\(false\)/);
  assert.match(navbar, /aria-expanded=\{cityDropdownOpen\}/);
  assert.doesNotMatch(navbar, /\{user\.name\.charAt\(0\)\}/);
});

test('HeroSection search bar sits above backdrop, supports Escape/Enter, and renders empty state', () => {
  const hero = read('src/components/HeroSection.jsx');
  assert.match(hero, /relative z-30 rounded-3xl bg-white/);
  assert.match(hero, /window\.addEventListener\('keydown', handleEscape\)/);
  assert.match(hero, /e\.key === 'Escape'/);
  assert.match(hero, /e\.key === 'Enter'/);
  assert.match(hero, /No results found for/);
  assert.match(hero, /filteredSymptoms\.length > 0 && \(/);
  // Ensure handleSearchSubmit is defined in component scope (after filteredSymptoms), not inside useEffect
  assert.ok(hero.indexOf('const filteredSymptoms') < hero.indexOf('const handleSearchSubmit'));
  // Ensure unmatched non-empty queries keep the no-results panel open instead of navigating away
  assert.match(hero, /if \(filteredDoctors\.length > 0\) \{[\s\S]*?setIsFocused\(true\);\s*return;/);
});

test('Primary page routes maintain single h1 heading hierarchy', () => {
  assert.match(read('src/pages/LabTestsPage.jsx'), /headingTag="h1"/);
  assert.match(read('src/pages/ProceduresPage.jsx'), /headingTag="h1"/);
  assert.match(read('src/pages/HealthFeedPage.jsx'), /headingTag="h1"/);
  assert.match(read('src/pages/VideoConsultPage.jsx'), /headingTag="h2"/);
});

test('ForSexologistsPage associates labels with Specialty and City select controls', () => {
  const page = read('src/pages/ForSexologistsPage.jsx');
  assert.match(page, /htmlFor="doctor-onboard-specialty"/);
  assert.match(page, /id="doctor-onboard-specialty"/);
  assert.match(page, /htmlFor="doctor-onboard-city"/);
  assert.match(page, /id="doctor-onboard-city"/);
});

test('AI page guards unauthenticated conversation history fetches and labels send button', () => {
  const ai = read('src/portal/pages/AI.tsx');
  assert.match(ai, /const loadHistory = useCallback\(async \(\) => \{\s*if \(!user\) \{/);
  assert.match(ai, /aria-label="Send message"/);
  assert.match(ai, /ai-mobile-header relative z-30/);
});

test('healthcareData no longer references broken ORB-blocked Unsplash image URLs', () => {
  const data = read('src/data/healthcareData.js');
  assert.doesNotMatch(data, /photo-1594824813579-43c3d52033c4/);
  assert.doesNotMatch(data, /photo-1556228722-d0b5de741b4b/);
  assert.doesNotMatch(data, /photo-1615485290382-441e4d049cb5/);
  assert.doesNotMatch(read('src/components/MedicinesSection.jsx'), /photo-1615485290382-441e4d049cb5/);
  for (const file of [
    'ed-solution-pack.jpg',
    'pro-delay-spray.jpg',
    'himalayan-shilajit-resin.jpg',
    'intimate-silk-gel.jpg',
    'ashwagandha-capsules.jpg',
    'intimate-hygiene-foam.jpg',
  ]) {
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public/products', file)), `missing public/products/${file}`);
  }
});

test('DoctorDirectory reads and updates the specialty URL query parameter', () => {
  const dir = read('src/components/DoctorDirectory.jsx');
  assert.match(dir, /useSearchParams/);
  assert.match(dir, /searchParams\.get\('specialty'\)/);
  assert.match(dir, /resolveSpecialtyParam\(specialtyParam\)/);
  assert.match(dir, /handleSpecialtyChange\('All'\)/);
  assert.match(dir, /nextParams\.set\('specialty', nextSpecialty\)/);
  assert.match(dir, /nextParams\.delete\('specialty'\)/);
});

test('MedicinesSection product modal shows trust badges and cart shows free-delivery progressbar', () => {
  const store = read('src/components/MedicinesSection.jsx');
  assert.doesNotMatch(store, /Consult to Order/);
  assert.match(store, /Ready to Order/);
  assert.match(store, /role="progressbar"/);
  assert.match(store, /Free Express Delivery unlocked!/);
});

test('IntimacyAssessmentWidget matches each concern to the appropriate specialist', () => {
  const widget = read('src/components/IntimacyAssessmentWidget.jsx');
  assert.match(widget, /vaginismus:\s*'dr-meera-nambiar'/);
  assert.match(widget, /sti:\s*'dr-deepika-ramaswamy'/);
  assert.match(widget, /libido:\s*'dr-harish-venkatesh'/);
  assert.match(widget, /phimosis:\s*'dr-harish-venkatesh'/);
  assert.match(widget, /onStartVideoConsult\(matchedDoctor\)/);
  assert.doesNotMatch(widget, /onStartVideoConsult\(DOCTORS\[0\]\)/);
});

test('VideoConsultModal shows a clearly labelled demo payment step before connecting to video call', () => {
  const modal = read('src/components/VideoConsultModal.jsx');
  assert.match(modal, /setStep\('payment'\)/);
  assert.match(modal, /DEMO PAYMENT MODE/);
  assert.match(modal, /handleDemoPay/);
  assert.match(modal, /Pay ₹\{assignedDoctor\.videoFee\} \(Demo\)/);
});
