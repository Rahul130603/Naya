# API key protection

Provider credentials belong in the backend's environment or the deployment platform's secret store. Keep `LLM_API_KEY`, `SGAI_API_KEY`, `RAZORPAY_KEY_SECRET`, `LIVEKIT_API_SECRET`, messaging tokens, SMTP passwords and database credentials out of browser code and public assets. Existing provider calls remain server-side.

## Frontend build guard

Vite exposes `VITE_*` values to the client. The app now permits only these reviewed public settings:

- `VITE_API_URL`
- `VITE_ROOM_API_URL`
- `VITE_NOTIFY_URL`
- `VITE_TURN_URL`
- `VITE_DEMO_BOOKING_PREVIEW`

A nonempty unapproved setting stops Vite startup/build. Errors print only the variable name. Public URLs must not contain user/password credentials or credential-bearing query parameters. Generated frontend chunks are also checked for common secret formats and exact configured secret values available to the build process. These checks are preventive guards, not exhaustive secret detection.

Legacy `VITE_NOTIFY_TOKEN`, `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` cannot be configured as shared browser credentials. Relay authentication must use a backend route; TURN credentials should be short-lived and issued to an authorized participant by the backend. Setting these old variables now fails the build rather than publishing them.

Reference: https://vite.dev/guide/env-and-mode#env-variables

## Backend protection

- The structured logger redacts API-key/credential fields recursively, configured secret values in free-text errors, recognized key formats, authorization headers and URL credentials. It redacts before truncation and also handles Error objects. Avoid logging secrets through raw `console` calls or third-party transports, which are outside this logger.
- Express rejects environment files, repository/configuration directories and private-key filenames before static serving and the SPA fallback. This protects the Express application; any separate CDN, reverse proxy or static host needs its own file-access rules.
- `.gitignore` excludes private-key file formats. Files already tracked by Git are not removed by ignore rules.

Razorpay's public checkout key ID and short-lived, authorized video-room tokens must remain usable by their clients; they are distinct from the provider's server secret.

## Validation and deployment

Run `node --test tests/publicEnvSecurity.test.mjs`, the backend's `secret-protection`, `ai` and `auth-security` Vitest files, backend typecheck and the frontend production build. Tests use synthetic credentials and do not call providers.

The source changes do not rotate existing provider keys or change the AWS environment. Rotation and least-privilege/domain restrictions must be applied in each provider's console if required. Do not rotate `DATA_ENCRYPTION_KEY` without a reviewed data migration, since existing records depend on it.

After deployment, verify API health, protected workflows and HTTP 404 for `/.env`. Recheck the built public assets for exposed credentials. A GitHub push alone does not prove the backend deployment has finished.
