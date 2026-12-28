# QA fixes completed locally

The six reported issues have code changes and local regression coverage. The patient, doctor and admin login pages no longer offer demo access, sample accounts or test-email previews. Live deployment has not been performed or retested after these changes.

| Issue | Change |
| --- | --- |
| Contact success without persistence | The form waits for the support-ticket endpoint and shows its saved reference. Failure retains the message and displays an error. |
| Invalid reply contact | The form now explicitly accepts email, with browser and server validation. Phone-only contact entry was replaced to match the existing ticket API. |
| Guest dashboards | Patient, clinician and admin routes verify the backend session and role. Browser storage alone cannot authenticate. Signup creates a real backend account, and migrated approved clinicians receive real sessions. |
| Booking lookup failure | Guests and incorrect roles are rejected before the database lookup. Clinician records are scoped to the session identity. Load failures are visible. Startup migration handling and missing runtime-schema migrations were added. The original live server's exact failure cause remains unconfirmed until deployment and server-log review. |
| False order confirmation | The browser waits for a transactionally saved server receipt. Failed submissions preserve the cart. Retry references prevent duplicate orders. Tracking displays pending values until real shipment data exists. |
| Unrelated AI language answer | English, Tamil and Tanglish language questions receive a direct platform answer in the backend and browser fallback. |

## Verification

- Frontend regression suite: 48 passed.
- Targeted backend suites: 21 passed, covering AI, authentication, ticket persistence, order failure/idempotency, booking authorization and schema errors.
- Browser regression flows: 11 passed. Real isolated patient signup/login, clinician ID login and admin MFA were exercised, as were blocked-network contact/order retries.
- Frontend build, backend build and backend typecheck passed. Vite reports an existing large-bundle warning.
- Screenshots and detailed outcomes are saved beside this file in `browser-results.json`.
- Integration runs used a separate PostgreSQL schema and notification-disabled API. No real messages, payments or shipments were triggered.

## Release boundary

These changes are in the local working tree. Publishing them and applying migrations to the deployed database remain necessary before they affect nayacura.com. Actual payment, fulfillment and courier services remain separate integrations. Existing browser-only legacy patient accounts are not treated as authenticated sessions; patients need a backend account. Approved legacy clinician accounts migrate on successful verified login.

The pre-existing edit to `backend/src/services/messaging.ts` belongs to the prior working tree and was retained.
