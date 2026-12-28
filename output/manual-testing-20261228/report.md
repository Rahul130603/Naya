# Nayacura manual testing report

Tested local development and the live site on 28 December 2026.

**The public browsing, booking-entry and store flows are usable in the checks performed. Six issues need triage, including misleading contact/order confirmations and a live API failure. Authenticated clinical workflows and real transactions remain unverified.**

## Scope and environment

| Item | Details |
| --- | --- |
| Local frontend | http://127.0.0.1:5173 |
| Local API | http://127.0.0.1:5000 |
| Live website | https://nayacura.com |
| Local revision | `96cc7ff` |
| Local working-copy difference | Existing uncommitted `backend/src/services/messaging.ts` edit was present throughout the run |
| Browser | Isolated Chrome, exact version in [environment.json](environment.json) |
| Mobile viewport | 390 × 844 CSS pixels |
| Desktop viewport | 1366 × 900, including the application's desktop zoom behavior |
| Method | Browser-assisted functional checks using real rendered pages and UI actions. Chrome DevTools drove repeatable actions. Selected screenshots were visually reviewed. |
| Local preparation | Started the existing database without migrations or seeds. Started a QA API using the existing app, with scheduled outbound reminders omitted. |
| Test data | Synthetic values in an isolated browser profile. Final bookings and live purchases were not submitted. Contact URLs were blocked during the negative contact test. One local checkout used a deliberately blocked order endpoint. |

The live deployment revision was not established. Similar screens and behavior were observed on both sites, which does not prove identical deployed code.

## Results

- **48 route visits** across the two environments. Each route was measured at mobile and desktop widths, producing **96 layout observations**.
- No horizontal page overflow or broken completed image loads were observed in those snapshots.
- **39 interactive/authorization checks** were recorded: **32 PASS, 7 FAIL**. The failures include repeated manifestations of the same issues across environments.
- Local interactive checks: **16 PASS, 4 FAIL**. Live interactive checks: **16 PASS, 3 FAIL**.
- One additional live route scan recorded HTTP 500 from `/api/booking-requests`, reproduced during the follow-up.
- Passing chat rendering verifies that a reply appears. Reply relevance was checked separately and failed.

Use [test-cases.csv](test-cases.csv) for individual results and the remaining manual checklist. Raw observations are in [page-results.json](page-results.json), [flow-results.json](flow-results.json) and [followup-results.json](followup-results.json). These are scoped checks, not full release acceptance.

## Issues to fix

### BUG-01 — Contact form shows a successful receipt without sending the inquiry

**Priority: High. Environment: local and live.**

1. Open `/contact`.
2. Enter a name, any non-empty reply value, and a message.
3. Submit the form.
4. Observe “Message Received Confidentially” and a promise of a coordinator response.
5. Inspect the outgoing network requests.

**Actual:** The receipt appears with no outgoing POST. The inspected local handler only changes component state and starts confetti. No backend persistence or delivery was established.

**Expected:** Confirm receipt only after a successful backend acknowledgment. Keep the form and display a recoverable error on failure.

The test used synthetic text and blocked support/contact endpoints as a precaution. No outgoing POST was attempted or observed, so the finding is not an error message caused by the block.

[Live receipt screenshot](screenshots/live-contact-receipt.png) · [Local handler](../../src/pages/ContactPage.jsx)

### BUG-02 — Contact reply field accepts an invalid email/phone value

**Priority: Medium. Environment: local and live.**

1. Open `/contact`.
2. Fill the name and message fields.
3. Enter `not-a-contact` in “Email or Mobile Number”.
4. Submit.

**Actual:** Native form validation accepts the value and the success receipt appears.

**Expected:** Require a valid supported email or phone format and show a clear field error.

This was reproduced in the same negative contact test as BUG-01. Splitting the two findings identifies the separate validation and delivery defects.

### BUG-03 — Patient and doctor dashboard shells are accessible to guests

**Priority: Medium. Environment: local and live.**

1. Use a fresh session without signing in.
2. Open `/patient-dashboard` or `/doctor-dashboard` directly.

**Actual:** The patient/clinician portal shell opens. The clinician view presents “Verified Clinician Suite”, prescription/video actions, and a pending-doubts count. The admin dashboard instead presents an administrator sign-in form.

**Expected:** Require an authenticated session for operational portals, or explicitly identify and isolate a demonstration workspace.

**Boundary confirmed:** Unauthenticated requests to `/api/patient/overview`, `/api/doctor/overview` and `/api/admin/activity` returned **401** on both environments. The finding concerns guest-visible UI and misleading state. It does not establish access to private patient data.

[Live clinician screenshot](screenshots/live-guest-doctor-dashboard.png)

### BUG-04 — Live clinician dashboard triggers a failing booking request lookup

**Priority: High. Environment: live.**

1. Open `https://nayacura.com/doctor-dashboard`.
2. Observe the request to `GET /api/booking-requests`.

**Actual:** HTTP **500**, observed during both the route scan and a follow-up visit. The dashboard still presents an empty/default clinical workspace.

**Expected:** A valid public/read-only response or an appropriate authorization response, plus a visible recoverable error where the UI depends on the request. Investigate server logs before assigning a root cause.

The same local route did not record this 500. The underlying deployment/database cause was not determined.

[Follow-up network observations](followup-results.json)

### BUG-05 — Store reports confirmation and courier progress when the order API is unavailable

**Priority: High. Environment: local; simulated failure. Live final order submission was not tested.**

1. Add a product and open checkout.
2. Fill synthetic delivery details.
3. Block `/api/store-orders` in browser networking.
4. Submit the local checkout.

**Actual:** The UI clears the cart and displays “Order Confirmed”, “In Transit”, a generated courier number, and “Courier tracking is active”. The same dialog says no payment was collected and no order will be dispatched.

**Expected:** A production checkout should wait for server confirmation before clearing the cart or reporting a real order. A demo checkout should use consistent demo language and avoid invented live courier progress.

**Test isolation:** The final order request was blocked. No order record was intentionally created on either backend, and no real payment or shipment was triggered. The synthetic order existed only in the isolated browser.

[Failure screenshot](screenshots/local-checkout-simulated-api-outage.png) · [Checkout implementation](../../src/components/MedicinesSection.jsx)

### BUG-06 — AI chat returns a generic introduction to a supported-language question

**Priority: Medium. Environment: local and live.**

1. Open `/ai`.
2. Select Tanglish and verify the input placeholder changes.
3. Switch back to English.
4. Ask `What languages do you support?`.

**Actual:** Both environments render a generic introduction about wellness topics. The answer does not identify the supported languages.

**Expected:** Answer the question directly. If using a limited fallback, make that state clear to the user.

Language controls and response rendering work. Live model availability and the exact provider/fallback mode were not verified.

[Live chat screenshot](screenshots/live-ai-reply.png) · [Local chat screenshot](screenshots/local-ai-reply.png)

## Functional coverage that passed

| Area | What was exercised |
| --- | --- |
| Public routes | Home, specialist discovery, video consultation entry, lab tests, procedures, wellness store, feed, community Q&A, privacy page, clinician onboarding, about and contact |
| Account entry | Patient, doctor and administrator login pages, clinician registration page, forgot-password and reset-password screens |
| Navigation | Mobile menu opens/closes; condition and article links open detail screens; unknown URL renders the not-found screen |
| Booking | Booking dialog opens; an available slot can be selected; patient details step opens; empty details are invalid. Final submission excluded. |
| Store discovery | Search empty state, clear filters, category filtering and ascending-price sort |
| Product access | All six product detail dialogs open with enabled Buy Now actions |
| Mobile cart | Fixed bag bar stays above the bottom navigation, including its raised Book tab |
| Cart state | Quantity updates persist after refresh |
| Checkout entry | Buy Now opens delivery details; empty form, short phone and invalid PIN are rejected |
| Authentication negatives | Invalid synthetic account is rejected; password show/hide works; checked protected role APIs return 401 for guests |
| AI interaction | English/Tamil/Tanglish controls are present; Tanglish placeholder updates; a guest reply renders. Answer correctness remains a separate failure. |

[Desktop homepage](screenshots/live-desktop-home.png) · [Booking details](screenshots/live-booking-details.png) · [Mobile cart](screenshots/live-cart-fixed.png) · [Invalid login](screenshots/live-invalid-login.png)

## Remaining manual acceptance checklist

The CSV includes these as **NOT RUN**, with prerequisites. They must remain pending until the required access and test services are available.

| Workflow | What still needs verification |
| --- | --- |
| Patient account | Registration, email verification, valid login/logout, password reset delivery, account persistence across browsers |
| Clinician account | Valid approved doctor login, pending/rejected application restrictions, document upload/retrieval |
| Admin account | Valid login, MFA, clinician review/approval/rejection, operational data updates and audit history |
| Complete booking | A sandbox appointment confirmed on the server, availability conflict handling, cancellation and rescheduling |
| Notifications | Booking/registration email, SMS and WhatsApp delivery to explicitly authorized test destinations |
| Video consultation | Two signed-in browser/device participants, camera/mic permissions, mute, audio-only, reconnect, call end and extension |
| Clinical records | Authorized note/prescription creation, patient readback and document access restrictions |
| Live store purchase | Server acknowledgment, persistence across devices, real payment sandbox, failure/retry, refund and actual courier integration |
| AI persistence | Signed-in history, explicit storage consent, delete conversation and account-owner isolation |
| Voice | Microphone permission and actual speech recognition/playback on supported physical devices |
| Lab and procedure booking | Complete verified backend workflow and patient/admin visibility |
| Device/browser coverage | Physical Android Chrome and iOS Safari, keyboard open, safe areas, slow network and accessibility assistive technology |

## How to repeat the checks manually

1. Use a new browser profile and open the target environment. Start with phone-sized responsive mode at 390 × 844, then check desktop at 1366 × 900.
2. Follow each CSV case and record actual behavior. Recheck any issue after its fix using the bug's exact reproduction steps.
3. Use designated test accounts and sandbox services for the pending role/integration cases.
4. Inspect both the screen and Network panel. A success message alone does not verify that a booking, message or order reached the server.
5. Retest the store on a physical phone to confirm the browser address bar, keyboard and safe area do not cover purchase controls.

Application source was not edited during this testing task. The existing messaging working-copy change was retained. The output contains the test report, CSV, raw observations and screenshot evidence.

