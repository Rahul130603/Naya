# Client Demo Booking Preview

Nayacura includes an **isolated, simulated Client Demo Preview** so you can demonstrate the original booking UI flow to a client before launch without touching real bookings, databases, payments, SMS, WhatsApp, or emails.

## Safety Guarantees

- **Requires explicit opt-in:** `VITE_DEMO_BOOKING_PREVIEW=true` enables the preview in development or production. The tracked `.env.production` enables it for the live demo site, including EC2 builds.
- **Sample availability:** fictional doctor cards show tomorrow's sample slots, labeled as demo only. These are shared with the doctor preview modal and never treated as a published clinician schedule.
- **Completely separate from real booking:**
  - `DemoBookingPreview.jsx` and `DemoDoctorBookingModal.jsx` make **zero** `fetch`, database, `localStorage`, payment, SMS, WhatsApp, or email calls.
  - Confirmation references use the `DEMO-NC-XXXXXX` prefix and stay strictly in React memory.
  - Real booking API failures **never** fall back to demo slots.
- **Backend guards untouched:** `DEMO_PROFILE_NOT_BOOKABLE`, verified-doctor checks, schedule validation, transactional locking, and payment verification remain enforced.

## How to Enable Locally

Create or update `.env.local` in the project root (already ignored by `.gitignore`):

```env
VITE_DEMO_BOOKING_PREVIEW=true
```

Restart the Vite dev server (`npm run dev`). You will see:
- **Home → Book Appointment**: a mode toggle in the modal header switching between **Live Verified Booking** (default) and **Client Demo Preview**.
- **`/consult-sexologist`**: static demo cards show sample slots and a blue **`Book Online Consultation`** button opening the simulated preview modal, with clear demo disclosures. Verified non-demo server doctors continue to use the real booking flow. Unverified registry entries do not receive demo availability.

## How to Disable Before Launch

1. Set `VITE_DEMO_BOOKING_PREVIEW=false` in the deployment environment and `.env.production`; for local development, set it to `false` in `.env.local`.
2. Rebuild and redeploy production, or restart Vite locally. Demo sample slots, toggles and preview buttons disappear.

## How to Remove Completely (Optional)

If you want to remove the demo preview code altogether before launch:
1. Delete:
   - `src/lib/demoPreview.js`
   - `src/components/DemoBookingPreview.jsx`
   - `src/components/DemoDoctorBookingModal.jsx`
   - `tests/demoPreview.test.mjs`
   - `.env.local` (if created solely for this flag)
2. Remove the `isDemoBookingPreviewEnabled` branches from:
   - `src/components/BookingScheduleModal.jsx`
   - `src/components/BookingModal.jsx`
   - `src/components/DoctorDirectory.jsx`
