# Nayacura project guide

Nayacura is a sexual health and intimate wellness platform. People can browse specialists, request a booking, access patient or clinician tools, read educational content, and talk to Naya AI. The React website handles the browser experience, Express handles backend workflows, and PostgreSQL stores persistent application records.

[Open the interactive Archify architecture diagram](nayacura.html)

The diagram cites the committed revision `a76afe3983b70b596b76d0fffd667494303c58b0`. This guide also notes material differences in the current local checkout. The architecture describes capabilities visible in source. It does not establish that a live deployment or third-party service is configured or healthy.

## Where everything lives

| Location | What it owns |
| --- | --- |
| [src/App.jsx](../../src/App.jsx) and [src/pages](../../src/pages) | Public routes, specialist discovery, consultation entry points, patient and clinician dashboards, admin dashboard, storefront and educational pages |
| [src/portal/PortalApp.tsx](../../src/portal/PortalApp.tsx) | Separate TypeScript portal. The host mounts it for AI and selected account recovery, verification and legal routes. Other portal screens have their own route definitions. Check the host router before relying on those URLs. |
| [src/portal/lib/api.ts](../../src/portal/lib/api.ts) | Portal API client, CSRF handshake, AI stream parsing and browser fallback |
| [backend/src/app.ts](../../backend/src/app.ts) and [backend/src/routes](../../backend/src/routes) | Express API, middleware and route registration |
| [backend/src/services](../../backend/src/services) | Payments, notifications, AI references and speech, session and document helpers |
| [backend/prisma](../../backend/prisma) | PostgreSQL schemas, migrations and reference seed |
| [rooms-server/server.mjs](../../rooms-server/server.mjs) | Standalone in-memory demo signaling relay |
| [scripts/local-database.mjs](../../scripts/local-database.mjs) | Local PostgreSQL setup and environment preparation |

## How the main features connect

| Feature | Typical flow | State and dependencies |
| --- | --- | --- |
| Specialist discovery | Public directory → choose clinician → availability or booking UI | Public doctor and registry APIs, practice schedules, browser UI state |
| Public booking request | Website booking UI → booking request endpoint → send configured notifications and record activity | PostgreSQL patient activity and a public reference. Some website flows additionally use browser booking storage. |
| Appointment and payment | Authenticated appointment request → reserve slot → payment or applicable demo handling → confirmation | Appointment, payment and state history in PostgreSQL. Razorpay when configured. |
| Consultation and records | Patient or clinician opens a consultation → authorized backend route → notes, prescriptions or documents | Appointment-linked database records. Documents may have bytes on disk and metadata in PostgreSQL. LiveKit is optional for the appointment room flow. |
| Demo video room | Browser room UI → presence updates and WebRTC signal exchange | In-memory room state. Browser targets the configured relay or Express's demo-room API. This is a separate path from the appointment LiveKit flow. |
| Clinician onboarding | Application and document submission → admin review and approval → registry/profile visibility | Doctor profiles, credential/application data and server uploads |
| Patient and admin tools | Sign in → dashboard and applicable API calls | Session cookies, role checks on protected backend routes and admin MFA |
| Wellness and education | Browse articles, condition pages, community questions, lab-test and shop interfaces | Some features use local content or browser storage. Verify each flow independently before treating it as a production transaction. |

Code references are the [public booking request API](../../backend/src/routes/bookingRequests.ts), [appointment API](../../backend/src/routes/appointments.ts), [medical documents service](../../backend/src/services/medicalDocuments.ts), [demo room client](../../src/lib/videoRoom.js), [clinician registry](../../backend/src/routes/doctorRegistry.ts) and [auth middleware](../../backend/src/middleware/auth.ts).

## Naya AI from message to reply

1. Open the floating website entry point or go to `/ai`. The committed floating button links to the full page. The current local working copy also implements a chat drawer with handoff to the full page.
2. The frontend sends `POST /api/ai/chat` with the text, language and applicable chat mode, focus and conversation ID. It adds CSRF information and includes credentials for signed-in sessions.
3. The route validates and rate-limits the request. Emergency keyword matches return fixed guidance before chat storage or model generation. Medication keyword matches use a fixed specialist referral.
4. For model-backed replies, the backend builds a prompt from project instructions, language, mode and focus. When a reviewed knowledge file is configured, it checks for keywords and includes up to two matching excerpts. With a stored conversation, it loads up to 16 recent messages. Without one, the provider receives the current question for this turn.
5. The backend calls `LLM_BASE_URL` plus `/chat/completions` with the configured model. It forwards text chunks as Server-Sent Events. The browser renders each chunk as it arrives and can show the reference links.
6. If the model is missing or fails, the server has rule-based answers. If the frontend cannot use the chat API, it can produce its own rule-based answer and save that conversation in browser `localStorage`. A reply appearing in the UI does not establish that the model responded.
7. When an authenticated request sends `consent: true`, the backend can save chat history. Message bodies are encrypted. The conversation title is derived separately from the opening question. The current UI sends the consent flag directly. History retrieval and deletion are scoped to the authenticated owner.

| AI detail | Implementation |
| --- | --- |
| Languages | English, Tamil and Tanglish |
| Response styles | Naya Care, Clinical Reason and Relationship Guide. Specialist focus can steer replies toward the directory. |
| Voice | Browser speech recognition and playback. Optional Piper text-to-speech fallback for English or Tamil. |
| Server configuration | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, optional `NAYA_KNOWLEDGE_FILE` |
| Local provider settings observed for this guide | Groq endpoint and model ID `qwen/qwen3.8-27b`. Live provider access was not tested. |
| API endpoints | `POST /api/ai/chat`, `POST /api/ai/feedback`, list/read/delete under `/api/ai/conversations`, `POST /api/ai/speech/:language` |

See the [AI server route](../../backend/src/routes/ai.ts), [knowledge lookup](../../backend/src/services/aiKnowledge.ts), [chat page](../../src/portal/pages/AI.tsx) and [voice mode](../../src/portal/components/ai/NayaVoiceMode.tsx).

## Data and access boundaries

| Store or boundary | What crosses it |
| --- | --- |
| PostgreSQL | Users, sessions, role profiles, schedules, appointments, payments, clinical records, activities, AI history, consent and audit records |
| Server upload directory | Files such as clinical documents or clinician resumes, with metadata or references in the database |
| Browser storage | Some booking/shop state, local chat fallback history, and transient drawer handoff in the current working copy |
| External services | Backend requests for AI generation, payments and configured notifications. Video behavior depends on the room mode and provider. Frontend `VITE_*` values are visible in the client bundle. |
| Demo signaling relay | Ephemeral presence and WebRTC signaling used by demo rooms |

The Express API applies general limits, CSRF handling and session lookup. Individual routes apply validation and authorization as appropriate. A source review for this guide found that the public booking request list handler returns contact/details fields without a route-level authentication check. Restricting access and limiting the response fields should be addressed before exposing that handler with real patient data. See [bookingRequests.ts](../../backend/src/routes/bookingRequests.ts#L32).

## Run locally

From the repository root, install both dependency sets:

```sh
npm ci
npm --prefix backend ci
```

Run the database in one terminal and leave it active:

```sh
npm run local:db
```

In another terminal, generate the Prisma client, migrate the database, seed reference data and start the API:

```sh
npm run local:prepare
npm run api
```

In a third terminal:

```sh
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000/api`
- Health endpoint: `http://localhost:5000/api/health`
- Vite proxies relative `/api` traffic to port 5000. The reference seed does not create accounts or doctor/appointment fixtures.
- For an existing PostgreSQL instance, use [backend/.env.example](../../backend/.env.example) as a template for `DATABASE_URL`, `DATA_ENCRYPTION_KEY` and the other backend settings.
- Optional providers use backend settings for Razorpay, LiveKit, SMTP, messaging, AI and Piper. Keep provider secrets on the backend.

## Deployment and verification

- Full application: build the Vite frontend and Express backend, provision PostgreSQL, apply migrations and provide persistent storage if using uploaded files. Production Express can serve the frontend build and enforces secure cookies and disabled demo mode.
- [Render blueprint](../../render.yaml): deploys the static frontend and demo relay. Provision the main Express API and PostgreSQL separately. Configure frontend API routing as needed for both portal and relative `/api` calls.
- Project checks documented in the [README](../../README.md): frontend lint/build, Node unit tests, backend typecheck/build and API tests with a dedicated test database.
- This delivery checked the architecture source references, generated HTML and browser rendering through Archify. The application and external provider calls were not exercised.

## Working-copy notes

At review time the checkout included uncommitted edits in the main router, AI drawer and portal, authentication UI and tests, and doctor registry/admin files. It also included untracked helper/tests, a presentation and a local Piper directory. The Archify source references are pinned to committed code. The drawer handoff described above comes from the local working copy.

