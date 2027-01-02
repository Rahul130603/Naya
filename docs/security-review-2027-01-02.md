# Login and access control review — 2027-01-02

Scope: local source review of session authentication, patient/doctor/admin route guards, clinician registry updates, and practice schedules. Tests use synthetic accounts and mocked persistence. No production systems or patient data were tested. Decepticon was not installed or run.

## Findings fixed

| Finding | Change |
| --- | --- |
| Registry profile updates accepted anonymous callers and could select other accounts by ID/email. | Require a doctor/admin session; bind doctor updates to the session email; reject IDs associated with another email; update accounts by authorized email only. |
| Registry password changes selected accounts by ID **or** email, could initialize missing credentials, and could create accounts. | Require consistent ID/email and valid current credentials; reject missing accounts and credentials; remove account creation from password changes. |
| Registry password changes left existing core-account sessions and password reset links usable. | Revoke sessions and invalidate pending core password reset tokens in the password update transaction. |
| Practice schedules allowed anonymous development writes and lacked doctor ownership checks in production. | Require doctor/admin authentication in every environment and match clinician writes to the signed-in clinician's name. |
| Public clinician applications could overwrite an existing reference and set their own approval status. | Insert new applications only, reject duplicate references, and always initialize status as pending. |

## Verification

- 49 tests passed across `registry-access-security`, `auth-security`, `registry-doctor-availability`, and `doctor-applications`.
- Backend `npm run typecheck` passed.
- `git diff --check` passed.
- Regression cases cover role isolation, foreign patient document access, expired/revoked/deleted-user sessions, pending/suspended doctors, MFA requirements, profile ownership, password changes, application integrity, and schedule ownership.
- Before the initial registry fixes, 9 of the first 12 new regression checks failed; all now pass.

## Limitations and follow-up

- A separately attempted `auth-booking-e2e` run had one failure during payment confirmation. Its appointment `findFirst` mock ignores the `id.not` exclusion and returns the current appointment as a conflict; its payment mock also lacks `updateMany`. This fixture was left unchanged. That suite does not provide a passing end-to-end payment result for this review.
- No real PostgreSQL integration, browser workflow, payment provider, LiveKit connection, external LLM, or production deployment was tested.
- Practice schedules still use clinician names as storage keys. A future migration to immutable clinician IDs should handle duplicate names and profile renames.
- Anonymous demo schedule writes are intentionally no longer accepted. Clinicians must establish a valid backend session before saving schedules or registry profiles.
- This is a focused review, not a complete security audit or certification. Existing unrelated workspace changes were preserved.
