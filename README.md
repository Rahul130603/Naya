# Nayacura

**A digital platform for sexual health and intimate wellness.**

Nayacura connects specialist discovery, appointment booking, consultation workflows, health education, and an AI assistant in a single web experience. It includes a public website and patient, clinician, and administrator interfaces.

## Features

- **Specialist discovery:** Browse clinicians by city and specialty, explore profiles, and start a booking.
- **Appointments:** Consultation requests, practice schedules, availability, and booking notifications.
- **Consultations:** Video room interfaces, clinical notes, prescriptions, and medical document workflows.
- **Patient experience:** Account access, appointment views, records, and activity tracking.
- **Clinician experience:** Registration and credential submission, profile editing, availability, and consultation management.
- **Administration:** Clinician application review, user and appointment management, content, and storefront catalog controls.
- **Naya AI:** English, Tamil, and Tanglish chat support, optional reviewed knowledge sources, and optional Tamil/English speech synthesis.
- **Wellness and education:** Product browsing and cart interfaces, lab test booking interfaces, condition guides, articles, and community Q&A.

Feature availability depends on the active interface and configured services. Some public website features use browser-local storage; an interface alone does not imply a complete production integration.

## Technology stack

- **Frontend:** React 19, Vite, React Router, JavaScript/JSX, and TypeScript/TSX.
- **Styling:** Tailwind CSS, custom styles, Framer Motion, and Lucide icons.
- **Forms and data:** React Hook Form, Zod, and TanStack Query in the portal.
- **Backend:** Node.js, Express, and TypeScript.
- **Database:** PostgreSQL with Prisma ORM and versioned migrations.
- **Optional integrations:** Razorpay, LiveKit, an OpenAI-compatible LLM endpoint, SMTP email, SMS/WhatsApp providers, and Piper speech synthesis.
- **Verification:** Oxlint, TypeScript, Node's test runner, Vitest, and Supertest.

## Repository structure

```text
Naya/
├── src/
│   ├── pages/              Public website and primary dashboard pages
│   ├── components/         Shared components and modal flows
│   ├── lib/                Booking, registry, store, video, and SEO helpers
│   ├── data/               Website content and catalog data
│   └── portal/             TypeScript portal, authentication, and Naya AI
├── backend/
│   ├── src/routes/         HTTP API endpoints
│   ├── src/services/       Authentication, payments, messaging, AI, and records
│   ├── src/middleware/     Authentication, CSRF, and rate limiting
│   ├── prisma/             Schemas, migrations, and reference seed
│   └── tests/              API workflow tests
├── rooms-server/           Standalone demo signaling and notification service
├── scripts/                Local PostgreSQL setup
├── tests/                  Website utility and routing tests
├── public/                 Assets, sitemap, and web manifest
├── docs/                   Supporting documentation
└── render.yaml             Static website and demo room deployment blueprint
```

The website and TypeScript portal have separate implementations. Currently, `src/App.jsx` mounts `PortalApp` for `/ai`; primary website and dashboard routes are defined in the main application. Other routes declared inside the portal are not automatically mounted by the main application.

## Getting started

### Prerequisites

- Node.js 22.12+ or a newer version supported by the installed Vite release, with npm.
- Git.
- Internet access for dependencies and the initial embedded PostgreSQL binary download.

### 1. Install dependencies

```sh
git clone https://github.com/Rahul130603/Naya.git
cd Naya
npm ci
npm --prefix backend ci
```

### 2. Start PostgreSQL

Run in a dedicated terminal and keep it running:

```sh
npm run local:db
```

The helper starts persistent PostgreSQL on `127.0.0.1:55432`, creates application and test databases, and writes connection settings to `backend/.env`. It generates a data encryption key when one is absent. Credentials and database files remain in the ignored `.local/` directory. Existing clusters are retained when the process stops.

This local development helper updates `DATABASE_URL`, `PORT`, `APP_URL`, `CORS_ORIGIN`, `DEMO_MODE`, and `COOKIE_SECURE` in the backend configuration.

### 3. Prepare the database

In another terminal:

```sh
npm run local:prepare
```

This generates the Prisma client, deploys PostgreSQL migrations, and seeds reference services and specializations. It does not create sample accounts, doctors, appointments, or login credentials.

### 4. Start the application

Start the API:

```sh
npm run api
```

Start the frontend in another terminal:

```sh
npm run dev
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:5000/api`
- Health check: `http://localhost:5000/api/health`

Vite proxies `/api` requests to the backend on port `5000`.

### Existing PostgreSQL installation

Instead of the embedded database helper, copy `backend/.env.example` to `backend/.env`, set a PostgreSQL `DATABASE_URL`, and replace `DATA_ENCRYPTION_KEY` with a strong random secret. Then run `npm run local:prepare` and start the API and frontend.

## Configuration

Keep provider credentials in the backend environment. Real `.env` files, local database files, and uploaded records should remain outside version control.

See [`backend/.env.example`](backend/.env.example) for configuration placeholders.

Core settings:

- `DATABASE_URL`: PostgreSQL connection string.
- `DATA_ENCRYPTION_KEY`: Backend encryption secret; required outside tests.
- `PORT`, `APP_URL`, `CORS_ORIGIN`: API port and permitted application origins.
- `DEMO_MODE`: Supported demonstration behavior when explicitly set to `true`.
- `COOKIE_SECURE`, `TRUST_PROXY`: Cookie and reverse proxy settings.
- `UPLOAD_DIR`: Uploaded document storage location.

Optional services:

- **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`.
- **LiveKit:** `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
- **AI:** `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`.
- **Reviewed knowledge:** `NAYA_KNOWLEDGE_FILE`; optional importer settings `SGAI_API_KEY` and `SGAI_ALLOWED_HOSTS`.
- **Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
- **Messaging:** Twilio settings in the example file; backend configuration also supports Fast2SMS and Meta WhatsApp.
- **Speech:** `PIPER_PYTHON`, `PIPER_TAMIL_MODEL`, `PIPER_ENGLISH_MODEL`. A compatible Python environment and voice model files are required.

Frontend build settings include `VITE_API_URL` for the portal API base and `VITE_ROOM_API_URL` for demo signaling. Some website helpers use relative `/api` URLs directly, so a same-origin API or proxy is still needed. All `VITE_*` values are visible in the browser bundle.

## API organization

- `/api/auth`: Registration, sessions, verification, password recovery, and administrator MFA.
- `/api/doctors`, `/api/doctor`, `/api/patient`, `/api/admin`: Discovery and role-specific operations.
- `/api/appointments`: Scheduling, payments, consultation access, and related records.
- `/api/ai`: Assistant messages, conversation history, and speech.
- `/api/support`, `/api/newsletter`: Support and subscription workflows.
- `/api/demo-rooms`: Ephemeral demonstration room presence and WebRTC signaling.

Additional route modules handle booking requests, clinician registry operations, practice schedules, content, and patient activity. Relevant backend flows implement session authentication, role checks, CSRF protection, validation, rate limiting, and audit logging. Demo room endpoints are intentionally unauthenticated demonstration infrastructure.

## Development checks

Run from the repository root:

```sh
npm run lint
npm run build
node --test tests/*.test.mjs
npm --prefix backend run typecheck
npm --prefix backend run build
```

API workflow tests are available through `npm --prefix backend test`. That command runs the reference seed before Vitest. The test setup retains a legacy SQLite default, while normal development uses a PostgreSQL-generated Prisma client. Configure a dedicated test database and compatible Prisma client before running this suite; do not target a live application database.

## Deployment

### Full application

```sh
npm ci
npm --prefix backend ci
npm --prefix backend run db:generate
npm run build
npm --prefix backend run build
```

Provision PostgreSQL and backend environment variables, apply migrations with `npm --prefix backend run db:deploy`, and start with `npm --prefix backend start`. With `NODE_ENV=production`, Express serves the root `dist/` frontend build when present.

Production startup requires `DEMO_MODE=false` and `COOKIE_SECURE=true`. Configure HTTPS, application origins, reverse proxy settings, persistent document storage, and the services required by the deployed workflows.

### Static website and demo rooms

[`render.yaml`](render.yaml) defines a static frontend and standalone `rooms-server` service. This blueprint does not provision the main Express API or PostgreSQL. Deploy and connect those separately for backend-dependent workflows.

Run the standalone room service locally:

```sh
npm --prefix rooms-server ci
npm --prefix rooms-server start
```

It defaults to port `8080` and holds room state in memory. To use it from the frontend, set `VITE_ROOM_API_URL=http://localhost:8080` before starting or building Vite.

## Documentation

- [SEO implementation notes](docs/SEO.md)
- [Portal import notes](src/portal/IMPORT-NOTES.md)
- [Updated client presentation](Nayacura_Client_Presentation_Updated.pptx)

## Project status

Nayacura is under active development. Website flows, portal flows, provider-backed services, and browser-local functionality currently coexist. Validate each intended workflow against its deployment configuration before release. Naya AI supports health information and navigation; clinical assessment and treatment belong with qualified clinicians.

No project license is currently declared in this repository.
