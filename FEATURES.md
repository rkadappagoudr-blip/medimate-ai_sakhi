# MediMate AI — Complete Working Features & Architecture

MediMate AI is a full-stack healthcare companion web and Android-bridged application combining patient health records, medication tracking, multi-role portals (Patient, Guardian, Doctor), real-time location-based clinic & hospital discovery, and **Sakhi AI** — a multilingual (English & Kannada) voice, document, and clinical assistant.

---

## 1. Tech Stack & Project Structure

- **Frontend (`client/`)**: React 18, TypeScript, Vite, Tailwind CSS, React Router v6, Lucide Icons, Leaflet (`leaflet` + OpenStreetMap tiles).
- **Backend (`server/`)**: Node.js, Express, TypeScript (`tsx`), `sql.js` (SQLite), JWT auth, `bcryptjs`, Multer, Zod, `pdf-parse`, `tesseract.js`, Gemini AI (`GEMINI_API_KEY`).
- **Shared (`shared/`)**: Shared TypeScript domain and discovery types (`shared/types.ts`).
- **Android Bridge (`android/`)**: Kotlin WebView host with `AndroidSakhiBridge` (`SakhiWebBridge.kt`) and foreground wake-word service (`SakhiWakeWordService.kt`).

---

## 2. Authentication & Multi-Role Portals

- **Role Selection & Auth**:
  - Dedicated portals for **Patient**, **Guardian (Caretaker)**, and **Doctor**, with JWT access/refresh authentication and seamless role switching (`/login`, `/register`, `/forgot-password`, `/onboarding`).
  - Pre-seeded demo accounts (`server/src/index.ts`):
    - **Patient**: `patient@medimate.ai` / `Patient@123`
    - **Doctor**: `dr.sharma@medimate.ai` / `Doctor@123` & `dr.patil@medimate.ai` / `Doctor@123`
    - **Guardian**: `guardian@medimate.ai` / `Guardian@123`

### Patient Portal
- **Dashboard** (`/patient/dashboard`): Today's medication schedule, upcoming appointments, recent report summaries, and notifications.
- **Profile & Accessibility** (`/patient/profile`): Demographics, blood group, allergies, chronic conditions, current medications, emergency contact, and read-aloud / speech-rate / interaction-mode settings.
- **Documents Vault** (`/patient/documents`): Upload, categorize, search, view inline, download, and delete PDF, image, and document files.
- **Medical Reports** (`/patient/reports`): Automated OCR/text extraction (`pdf-parse`, Tesseract, and Gemini Vision fallback) and plain-language AI report summaries with flagged findings.
- **Medications** (`/patient/medications`): Dosage schedules, reminders, and dose tracking (`taken`, `skipped`, `pending`) with timestamps.
- **Appointments** (`/patient/appointments`): View upcoming and past/cancelled appointments, cancel appointments, and send updates/vitals/reports to doctors.
- **Consult a Doctor** (`/patient/consult`): Symptom triage (text + voice dictation), emergency `112` detection banner, live GPS & manual area/PIN nearby clinic search, verified MediMate specialist directory, and instant booking.
- **Nearby Clinics Live Map** (`/patient/clinic-map`): Separate Google-Maps-style interactive Leaflet map for real-time clinic & hospital discovery and appointment booking.
- **Diet & Nutrition** (`/patient/diet`): Personalized nutrition guidance based on recorded patient allergies and conditions.
- **My Guardians** (`/patient/guardians`): Invite family caretakers/guardians, configure granular permissions, and revoke access.
- **Sakhi AI Workspace** (`/patient/sakhi` & `/sakhi`): Full-page Sakhi AI assistant with previous conversation history, English/Kannada toggle, voice sessions, and file uploads.

### Guardian Portal
- **Dashboard, Patient Records, Care Coordination & Profile** (`/guardian/dashboard`, `/guardian/patients`, `/guardian/care`, `/guardian/profile`): Access authorized patient records, monitor medications, and book appointments on a patient's behalf when permitted.

### Doctor Portal
- **Dashboard, Patient Records, Consultations & Profile** (`/doctor/dashboard`, `/doctor/patients`, `/doctor/consultations`, `/doctor/profile`): Manage online/in-clinic consultation queues, accept/reject appointment requests, record diagnoses and clinical notes, issue digital prescriptions, and configure availability slots.

---

## 3. Location-Based Clinic Discovery, Live Map & Appointment Booking

- **Real-Time Location Tracking & Manual Fallback**:
  - Uses browser Geolocation (`getCurrentPosition` + `watchPosition`) with reverse geocoding (`/api/discovery/locations/reverse`) to display the patient's actual location, or manual locality/city/6-digit PIN autocomplete (`/api/discovery/locations/suggest`).
- **Progressive Distance Extension & Actual-Location Fallback** (`server/src/services/discovery/NearbyClinicDiscoveryService.ts`):
  - Stage 1 searches verified MediMate doctors and external facilities (Google Places when `GOOGLE_MAPS_API_KEY` is configured, otherwise OpenStreetMap Overpass) within the initial radius (default `6 km`).
  - Stage 2 automatically expands the search radius step-by-step (`15 km` → `30 km` → `50 km`) when no specialty matches are found nearby.
  - Stage 3 broadens to nearby general hospitals/multi-specialty clinics at the patient's actual location and online-available MediMate doctors if dedicated specialists are unavailable within `50 km`.
- **Separate Interactive Live Map** (`/patient/clinic-map` — `client/src/pages/patient/ClinicMapPage.tsx`):
  - OpenStreetMap-powered Leaflet map with live user blue-dot marker, search radius circle, numbered clinic/hospital pins (`MediMate Live Booking` vs `External Clinic/Hospital`), synchronized clinic list, route distance & travel duration (`driving`, `two_wheeler`, `walking`), and Google Maps directions links.
  - Clicking any clinic pin or card opens `DiscoveryBookingModal` to view details and book an appointment.
- **Multi-Day Available Slot Lookahead** (`server/src/services/discovery/ClinicAvailabilityService.ts`, `GET /api/discovery/slots/:doctorId/:date?autoNext=1`):
  - When all slots for today have passed or are booked, availability checks and booking modals automatically look ahead up to 7 days to surface and pre-select the earliest open date and time slot.
- **Honest Booking Modes** (`/api/discovery/book`):
  - **MediMate Live (`medimate_live`)**: Validates explicit consent, prevents duplicate bookings, reserves the slot in SQLite, creates notifications for patient and doctor, and returns a `MED-...` booking reference.
  - **External Directory (`external_contact`)**: Never falsely claims a booking; presents verified phone (`tel:`), official clinic website/booking link, and map directions.

---

## 4. Sakhi AI Assistant — Dedicated Page, Kannada Support, File Uploads & Voice Sessions

- **Dedicated Full-Page Workspace & Previous Conversations** (`client/src/pages/patient/SakhiPage.tsx`, `/api/sakhi/sessions`, `/api/sakhi/session`):
  - Saves multi-turn sessions (`sakhi_sessions`, `sakhi_messages`) in SQLite with auto-generated titles, summaries, message counts, and attachment metadata.
  - Previous Conversations sidebar lets users search, resume any past conversation, start a `+ New Conversation`, or delete old conversations.
  - Floating modal header includes an **Open Full Page** button (`Maximize2`), and mobile bottom navigation includes a direct `Sakhi` tab.
- **Shift to Kannada Conversation (`EN` ⇄ `ಕನ್ನಡ`)**:
  - Instant `EN` / `ಕನ್ನಡ` toggle in the Sakhi header and sidebar, persisted in `localStorage`.
  - Chat-triggered language switching (e.g. *"Please shift to Kannada conversation"* emits `switch_language` and responds in Kannada).
  - Supports Kannada text input, Kannada speech recognition (`kn-IN`), Kannada TTS output, Kannada UI chips/welcome messages, and Kannada medical report explanations.
- **Direct Image, DOC/DOCX, TXT & PDF Upload in Chat** (`POST /api/sakhi/upload`, `server/src/services/documents.ts`):
  - Supports drag-and-drop or file picker upload for `JPG`, `PNG`, `WEBP`, `GIF`, `BMP`, `TIFF`, `PDF`, `DOC`, `DOCX`, and `TXT`.
  - Extracts text via `pdf-parse`, Gemini Vision OCR, Tesseract OCR, and built-in DOCX XML/DOC text extraction, saves the file to the user's `documents` and `medical_reports` vault, responds immediately in the active language (`en` or `kn`), and activates the report context for follow-up questions.
- **Continuous Voice Session & 5-Second Waiting Prompt** (`client/src/hooks/useSakhiVoice.ts`, `client/src/contexts/SakhiContext.tsx`):
  - Waking Sakhi with *"Hey Sakhi"* (or tapping the voice orb) starts an active voice conversation session (`isVoiceSessionActive`). Follow-up turns continue listening automatically after Sakhi finishes speaking—no repeated *"Hey Sakhi"* wake word required.
  - **5-Second Silence Prompt**: When listening in an active voice session, if no speech is detected for `5 seconds`, Sakhi pauses capture, speaks *"Waiting for your response."* (or *"ನಿಮ್ಮ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದ್ದೇನೆ."* in Kannada), shows a waiting indicator in the UI, and automatically resumes listening (up to 5 consecutive unanswered prompts, or until you speak, say *"goodbye"* / *"end conversation"*, or click **End Session**).
  - Supports voice barge-in interruption, Gemini audio transcription verification (`/api/sakhi/transcribe`), and developer voice diagnostics in dev mode.
- **Healthcare Domain Guard & Autonomous Agent Tools** (`server/src/services/domainGuard.ts`, `server/src/services/agent/agentOrchestrator.ts`):
  - Enforces strict healthcare-only scope and prompt-injection protection.
  - Supports natural-language appointment booking/rescheduling/cancelling, reminders (`/api/assistant/reminders`), contact lookups & call/SMS/WhatsApp confirmation prompts (`/api/assistant/contacts`), and app page navigation.

---

## 5. Emergency `112` Real Call Integration

- **One-Tap & Voice-Triggered Real Dialer (`tel:112` / Android `ACTION_DIAL`)**:
  - `launchPhoneDialer('112')` invokes `window.AndroidSakhiBridge.openDialer('112')` in the Android app or `tel:112` in browsers.
  - **Sakhi Voice/Chat Emergency**: Asking Sakhi to *"call 112"*, *"call ambulance"*, or *"call emergency"* immediately invokes `launchPhoneDialer('112')` (`autoDial: true`) and shows a red `tel:112` **Call 112 Now** card; detecting emergency symptoms (chest pain, difficulty breathing, stroke signs, severe bleeding, unconsciousness) also displays the **Call 112 Now** real dialer card and blocks normal appointment delays.
  - **App-Wide Emergency Links**: `SOS 112` button in the top header (`Header.tsx`), clickable `🚨 Emergency: Call 112` button in the sidebar (`Sidebar.tsx`), and `Call 112 Now` action button in the `ConsultDoctor.tsx` emergency alert banner.

---

## 6. Verified Checks & Commands

- **Install dependencies**: `npm install` (root, `server/`, `client/`)
- **Initialize SQLite database**: `npm run db:init`
- **Start development servers (Vite HMR + `tsx watch`)**: `npm run dev`
  - Frontend: `http://localhost:5173`
  - Backend API: `http://localhost:3001` (Health: `/api/health`)
- **Typechecks & Build**:
  - Client typecheck: `npm run lint` (`cd client && npx tsc --noEmit`) — passing
  - Server typecheck: `cd server && npx tsc --noEmit` — passing
  - Client production build: `npm run build:client` (`cd client && npx vite build`) — passing
- **Automated Test Suite** (`npm test` -> `cd server && npx vitest run`):
  - **4 test files / 32 tests passing** (`discovery.test.ts` — 14 tests, `index.test.ts` — 8 tests, `voiceRegression.test.ts` — 6 tests, `agenticWorkflow.test.ts` — 4 tests).
