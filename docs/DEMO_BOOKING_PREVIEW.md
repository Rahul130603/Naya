# Client Demo Booking Preview (Local Only)

Nayacura includes an **isolated, simulated Client Demo Preview** so you can demonstrate the original booking UI flow to a client before launch without touching real bookings, databases, payments, SMS, WhatsApp, or emails.

## Safety Guarantees

- **Disabled by default.**
- **Hard-blocked in production builds:** `isDemoBookingPreviewEnabled()` always returns `false` when `import.meta.env.PROD === true` or `import.meta.env.MODE === 'production'`, even if `VITE_DEMO_BOOKING_PREVIEW=true` is set.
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
- **`/consult-sexologist`**: static demo cards show a blue **`Book Online Consultation`** button (`bg-brand-navy`) opening the simulated preview modal, while keeping demo badges and "no live schedule" disclosures clearly visible. Verified non-demo server doctors continue to use **`Book Online Consultation`** (real booking flow).

## How to Disable Before Launch

1. Set `VITE_DEMO_BOOKING_PREVIEW=false` in `.env.local` (or delete `.env.local`).
2. Restart Vite. All demo preview toggles and buttons disappear immediately.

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
