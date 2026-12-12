# MediMate AI — Dependencies, Requirements & Feature Mapping

This document lists all runtime requirements, installed npm packages (`root`, `client/`, `server/`), environment variables / API keys, external APIs, browser/device capabilities, and Android build dependencies in `medimate-ai_sakhi`, mapped directly to the features and source files that use them.

---

## 1. System & Runtime Requirements

| Requirement | Verified Local Version / Config | Where Required | Purpose |
| :--- | :--- | :--- | :--- |
| **Node.js** | `v24.14.1` (Docker image uses `node:20-alpine`) | Root, `client/`, `server/` | Runs the Express API server, Vite build/dev tooling, TypeScript compiler, and Vitest test runner. |
| **npm** | `11.11.0` | Root, `client/`, `server/` | Installs and runs scripts across workspace folders (`package-lock.json` present in root, `client/`, `server/`). |
| **Modern Chromium Browser (Chrome / Edge recommended)** | Web Speech + Geolocation + MediaRecorder support | `client/src/` | Required for browser wake-word detection, Kannada/English speech recognition, Text-to-Speech, microphone recording, and GPS location tracking. |
| **Internet Connection** | Outbound HTTPS | `server/` & `client/` | Required for Gemini AI cloud calls, Google Maps/Places/Routes (or OpenStreetMap/OSRM fallbacks), and medical knowledge tools. |
| **Android Studio / JDK 17 (Optional — Android App Only)** | `JavaVersion.VERSION_17`, Android `minSdk 26`, `targetSdk 34` | `android/` | Needed only if building or running the native Android Kotlin WebView wrapper (`ai.medimate.app`). |

---

## 2. Installed Root Dependencies (`package.json`)

| Package | Declared (`package.json`) | Installed (`node_modules`) | Type | Features & Scripts Using It |
| :--- | :--- | :--- | :--- | :--- |
| **concurrently** | `^10.0.6` | `10.0.6` | `devDependency` | Root `npm run dev` script to launch both backend (`tsx watch src/index.ts`) and frontend (`vite --host`) together in one terminal. |

---

## 3. Installed Frontend Dependencies (`client/package.json`)

### Runtime Dependencies (`client/node_modules`)

| Package | Declared | Installed | Features & Files Using It |
| :--- | :--- | :--- | :--- |
| **react** | `^18.3.1` | `18.3.1` | Core UI runtime, hooks, contexts (`AuthContext.tsx`, `SakhiContext.tsx`, `AccessibilityContext.tsx`), and all pages/components. |
| **react-dom** | `^18.3.1` | `18.3.1` | Renders the React component tree (`client/src/main.tsx`). |
| **react-router-dom** | `^6.26.2` | `6.30.6` | Client-side routing, protected Patient / Doctor / Guardian portals, `/patient/sakhi` (`/sakhi`), `/patient/clinic-map`, and Sakhi voice navigation (`App.tsx`, `SakhiContext.tsx`, `Sidebar.tsx`, `BottomNav.tsx`). |
| **lucide-react** | `^0.447.0` | `0.447.0` | UI icons across dashboards, emergency `SOS 112` controls, Sakhi chat & file upload bar, clinic discovery cards, and map controls (`ClinicMapPage.tsx`, `SakhiChatPanel.tsx`, `SakhiPage.tsx`, etc.). |
| **leaflet** | `^1.9.4` | `1.9.4` | Interactive clinic & hospital map fallback layer in `ClinicMapPage.tsx` (renders OpenStreetMap/CartoDB street tiles, Esri satellite imagery, live user blue-dot pin, search radius circle, numbered facility markers, and OSRM road route polylines when `VITE_GOOGLE_MAPS_API_KEY` / Google Maps SDK is not active). |
| **clsx** | `^2.1.1` | `2.1.1` | Conditional Tailwind utility class composition in reusable UI primitives (`Badge.tsx`, `Button.tsx`, `Card.tsx`, `Input.tsx`). |
| **date-fns** | `^4.1.0` | `4.4.0` | Installed and configured in `vite.config.ts` (`manualChunks: 'ui-vendor'`); currently unused in `client/src/` imports. |

### Frontend Build & Dev Dependencies (`client/node_modules`)

| Package | Declared | Installed | Features & Files Using It |
| :--- | :--- | :--- | :--- |
| **vite** | `^5.4.8` | `5.4.21` | Frontend dev server (`port 5173`, `/api` proxy to `localhost:3001`), HMR, and production bundle (`client/dist/`) via `client/vite.config.ts`. |
| **@vitejs/plugin-react** | `^4.3.1` | `4.7.0` | React Fast Refresh & JSX transform in `client/vite.config.ts`. |
| **typescript** | `^5.6.3` | `5.9.3` | Static type checking (`npm run lint` / `tsc --noEmit`). |
| **tailwindcss** | `^3.4.12` | `3.4.19` | Utility-first styling (`tailwind.config.js`, `client/src/index.css`). |
| **postcss** | `^8.4.47` | `8.5.32` | CSS processing pipeline for Tailwind CSS (`postcss.config.js`). |
| **autoprefixer** | `^10.4.20` | `10.6.2` | Vendor prefixing in `postcss.config.js`. |
| **@types/react** | `^18.3.8` | `18.3.31` | TypeScript definitions for React 18. |
| **@types/react-dom** | `^18.3.0` | `18.3.7` | TypeScript definitions for ReactDOM 18. |
| **@types/leaflet** | `^1.9.23` | `1.9.23` | TypeScript definitions for `leaflet` in `ClinicMapPage.tsx`. |

---

## 4. Installed Backend Dependencies (`server/package.json`)

### Runtime Dependencies (`server/node_modules`)

| Package | Declared | Installed | Features & Files Using It |
| :--- | :--- | :--- | :--- |
| **express** | `^4.21.0` | `4.22.3` | REST API server (`server/src/index.ts`) powering all route modules: `auth`, `patients`, `doctors`, `guardians`, `documents`, `reports`, `medications`, `appointments`, `consultations`, `notifications`, `sakhi`, `assistant`, `discovery`, and `health`. |
| **sql.js** | `^1.11.0` | `1.15.2` | Embedded SQLite engine (WebAssembly, pure JS/WASM with no native C++ compilation needed) storing all users, profiles, documents, reports, medications, appointments, Sakhi EN/KN chat sessions, memory, contacts, and reminders in `server/data/medimate.db`. |
| **bcryptjs** | `^2.4.3` | `2.4.3` | Password hashing & verification for Patient, Doctor, and Guardian accounts (`server/src/routes/auth.ts` & seeded demo accounts in `server/src/index.ts`). |
| **jsonwebtoken** | `^9.0.2` | `9.0.3` | Signing and verifying JWT access tokens & refresh tokens (`server/src/middleware/auth.ts`, `server/src/routes/auth.ts`, and document view token checks). |
| **multer** | `^1.4.5-lts.1` | `1.4.5-lts.2` | Multipart file uploads for patient Document Vault (`server/src/middleware/upload.ts`), Sakhi file analysis (`JPG`, `PNG`, `WEBP`, `GIF`, `BMP`, `TIFF`, `PDF`, `DOC`, `DOCX`, `TXT` in `server/src/routes/sakhi.ts`), and audio voice recordings (`/api/sakhi/transcribe`). |
| **pdf-parse** | `^1.1.1` | `1.1.4` | Extracts embedded digital text from uploaded PDF medical reports (`server/src/services/pdf.ts`), used by Document Vault, Medical Reports, and Sakhi PDF analysis. |
| **tesseract.js** | `^5.1.1` | `5.1.1` | Local offline OCR fallback for uploaded prescription/lab images (`server/src/services/documents.ts`) when `ENABLE_OCR=true` and cloud Vision is unavailable. |
| **zod** | `^3.23.8` | `3.25.76` | Schema validation for clinic/location discovery & live appointment booking payloads (`server/src/routes/discovery.ts`), assistant contact/reminder APIs (`assistant.ts`), agent tools (`tools.ts`), and request validation middleware (`validate.ts`). |
| **dotenv** | `^16.4.5` | `16.6.1` | Loads `.env` configuration in `server/src/config/env.ts` (searches `server/.env`, then root `.env`). |
| **cors** | `^2.8.5` | `2.8.6` | Cross-origin resource sharing between Vite frontend (`5173`), deployment hosts, and Express backend (`3001`) in `server/src/index.ts`. |
| **helmet** | `^7.1.0` | `7.2.0` | Security HTTP headers (`Cross-Origin-Resource-Policy`, CSP disabled to allow map tiles/SDKs/inline assets cleanly) in `server/src/index.ts`. |
| **express-rate-limit** | `^7.4.0` | `7.5.1` | Protects auth and Sakhi/API endpoints from excessive request bursts (`server/src/index.ts`). |
| **uuid** | `^10.0.0` | `10.0.0` | Generates unique IDs for users, appointments, `MED-...` booking flows, documents, reports, medications, notifications, Sakhi EN/KN sessions, and audit logs. |
| **morgan** | `^1.10.0` | `1.12.1` | HTTP request logging in `server/src/index.ts`. |

> **Built-in Node.js modules also used in `server/src/`**: `zlib` (`documents.ts` for native DOCX XML unzip extraction without extra npm deps), `fs`, `path`, `url`, `os`, `dns`.

### Backend Build & Dev Dependencies (`server/node_modules`)

| Package | Declared | Installed | Features & Files Using It |
| :--- | :--- | :--- | :--- |
| **tsx** | `^4.19.1` | `4.23.15` | TypeScript watcher (`npm run dev:server`) and DB migration runner (`npm run db:init`). |
| **typescript** | `^5.6.3` | `5.9.3` | Compiles server TypeScript into `server/dist/` (`npm run build:server`). |
| **vitest** | `^2.1.1` | `2.1.9` | Runs automated test suites (`discovery.test.ts`, `agenticWorkflow.test.ts`, `index.test.ts`, `voiceRegression.test.ts`, `architectureImprovements.test.ts`). |
| **@types/*** | `@types/express`, `cors`, `sql.js`, `bcryptjs`, `jsonwebtoken`, `multer`, `uuid`, `morgan`, `pdf-parse` | All installed | TypeScript type declarations for backend packages. |

---

## 5. Environment Variables & API Keys (Important for Full Features)

Observed local environment files:
- **`server/.env`**: Present with `PORT`, `NODE_ENV`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_EXPIRY`, `JWT_REFRESH_EXPIRY`, `DATABASE_PATH`, `UPLOAD_DIR`, `MAX_FILE_SIZE_MB`, `GOOGLE_MAPS_API_KEY`, `GEMINI_API_KEY`, `AI_MODEL`, `GEMINI_MODEL`, `ENABLE_OCR`, `CLIENT_URL`, `SERVER_URL` all set.
- **`client/.env`**: Present with `VITE_GOOGLE_MAPS_API_KEY` set.
- **Templates**: `.env.example` (server/root) and `client/.env.example` (frontend).

### Core Server, Security & Storage Variables (`server/.env`)

| Variable | Default / Required | Features Using It |
| :--- | :--- | :--- |
| `PORT` | `3001` | Backend HTTP server port (`server/src/index.ts`). |
| `NODE_ENV` | `development` | Enables dev CORS/auth convenience and error formatting. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | **Required in prod** | Authentication, session persistence, Doctor/Guardian/Patient authorization (`server/src/middleware/auth.ts`). |
| `JWT_EXPIRY` / `ACCESS_TOKEN_EXPIRY` | `1h` | Access token lifetime. |
| `JWT_REFRESH_EXPIRY` / `REFRESH_TOKEN_EXPIRY` | `7d` | Refresh token lifetime. |
| `DATABASE_PATH` | `./data/medimate.db` | SQLite database file location (`server/src/config/env.ts`). `:memory:` is used in Vitest tests. |
| `UPLOAD_DIR` | `./uploads` | Persistent file storage for uploaded lab reports, prescriptions, and Sakhi attachments. |
| `MAX_FILE_SIZE_MB` / `MAX_FILE_SIZE` | `20` MB | Upload size limit for Multer (`upload.ts`). |
| `ENABLE_OCR` | `true` | Enables Tesseract + Vision OCR text extraction on uploaded images/scanned PDFs (`documents.ts`). |
| `CLIENT_URL`, `SERVER_URL` | `http://localhost:5173`, `http://localhost:3001` | CORS allowlist and server links. |

### AI & Voice Intelligence (`server/.env`)

| Variable | Impact If Missing | Features Using It |
| :--- | :--- | :--- |
| **`GEMINI_API_KEY`** (or `GOOGLE_API_KEY`) | **Critical for AI features.** Falls back to local clinical heuristics / offline summaries and cannot run live Gemini chat, Vision OCR, or audio transcription. | Sakhi English & Kannada conversational AI (`services/ai.ts`, `agentOrchestrator.ts`), Gemini Vision OCR (`documents.ts`), Medical Report plain-language summarization, Nutrition/Diet AI plans, and server-side audio transcription (`services/speech.ts`, `/api/sakhi/transcribe`). |
| `GEMINI_MODEL`, `AI_MODEL`, `GEMINI_MODEL_CHAT`, `GEMINI_MODEL_AUDIO`, `GEMINI_MODEL_OCR`, `GEMINI_MODEL_SUMMARY`, `GEMINI_MODEL_TOOLS`, `GEMINI_MODEL_PREFERENCES` | Optional (`gemini-2.5-flash-lite` default / adaptive model fallback) | Selects Gemini model tiers and automatic fallback behavior in `server/src/services/geminiModelManager.ts`. |
| `GEMINI_TIMEOUT_MS`, `GEMINI_AUDIO_TIMEOUT_MS`, `GEMINI_MAX_OUTPUT_TOKENS`, `GEMINI_MAX_FALLBACK_ATTEMPTS` | Optional tuning | Request timeouts, token caps, and retry limits in `geminiModelManager.ts`. |

### Real-Time Google Maps, Places & Road Routing (`server/.env` + `client/.env`)

| Variable | File | Google Cloud APIs Required | Features Using It |
| :--- | :--- | :--- | :--- |
| **`GOOGLE_MAPS_API_KEY`** | `server/.env` | **Places API (New)**, **Routes API**, **Geocoding API** | Live nearby hospital/clinic search (`places:searchText` & `places:searchNearby`), star ratings, review counts, opening hours, clinic photos (`/api/discovery/place-photo`), geocoding/reverse-geocoding, and real road distance + traffic-aware duration + encoded route polyline (`DRIVE`, `WALK`, `TWO_WHEELER`) in `NearbyClinicDiscoveryService.ts`, `LocationSearchService.ts`, and `RouteDistanceCalculator.ts`. |
| **`VITE_GOOGLE_MAPS_API_KEY`** | `client/.env` | **Maps JavaScript API** | Dynamically loads Google Maps SDK (`v=weekly`, `libraries=places,marker`) in `ClinicMapPage.tsx` for Road/Satellite/Hybrid/Terrain layers, Live Traffic overlay, Street View, InfoWindows, pulsing blue GPS pin, and road polylines. |
| `VITE_API_URL` | `client/.env` (optional) | — | Overrides `/api` base URL when frontend and backend are hosted on separate domains (`client/src/services/api.ts`). |
| `DISCOVERY_API_TIMEOUT_MS` | `server/.env` (optional) | — | Timeout override (`7000 ms` default) for external geocoding lookups in `LocationSearchService.ts`. |

---

## 6. External APIs & Built-In Free Fallbacks

| Domain / Feature | Primary (Configured) Provider | Built-In Free Fallback (No Key Needed) | Code Location |
| :--- | :--- | :--- | :--- |
| **Interactive Clinic Map UI** | Google Maps JS API (`maps.googleapis.com/maps/api/js?v=weekly`) | Leaflet (`CartoDB Voyager` street + `Esri World Imagery` satellite) | `client/src/pages/patient/ClinicMapPage.tsx` |
| **Nearby Clinics & Hospitals** | Google Places API (New) (`places:searchText`, `places:searchNearby`) | OpenStreetMap Overpass mirrors (`overpass-api.de`, `overpass.kumi.systems`, `maps.mail.ru`) + Nominatim bounded fallback + local verified `doctor_profiles` DB | `server/src/services/discovery/NearbyClinicDiscoveryService.ts` |
| **Road Distance, ETA & Route Polyline** | Google Routes API (`routes.googleapis.com/directions/v2:computeRoutes`) | OSRM (`router.project-osrm.org/route/v1/`) with GeoJSON route geometry | `server/src/services/discovery/RouteDistanceCalculator.ts` |
| **Location Autocomplete & Geocoding** | Google Geocoding API (`maps.googleapis.com/maps/api/geocode/json`) | Photon (`photon.komoot.io`) + OpenStreetMap Nominatim (`nominatim.openstreetmap.org`) | `server/src/services/discovery/LocationSearchService.ts` |
| **Clinical & Literature Search Tools** | Wikipedia REST API, NCBI PubMed E-utilities, DuckDuckGo Instant Answer | Reliable medical resource links (MedlinePlus, WHO, Mayo Clinic, MoHFW) | `server/src/services/agent/searchAndSummaryTools.ts`, `tools.ts` |
| **PDF & Image Text Extraction** | `pdf-parse` + Gemini Vision OCR (`generativelanguage.googleapis.com`) | Local `tesseract.js` OCR + Node `zlib` DOCX/XML parser | `server/src/services/pdf.ts`, `documents.ts` |

---

## 7. Browser & Device Capabilities Used by Client Features

| Browser / OS API | Used In | Feature & Behavior |
| :--- | :--- | :--- |
| **SpeechRecognition / webkitSpeechRecognition** | `useSakhiVoice.ts`, `useWakeWord.ts`, `useSpeech.ts`, `voiceStateManager.ts` | Wake-word detection (*"Hey Sakhi"*), continuous conversational voice turns (`en-IN` / `kn-IN`), symptom dictation, and 5-second silence prompt recovery. Requires microphone permission + HTTPS or `localhost`. |
| **window.speechSynthesis** | `AccessibilityContext.tsx`, `SakhiContext.tsx`, `useSakhiVoice.ts` | Speaks Sakhi replies, waiting prompts (*"Waiting for your response."* / Kannada), reminders, and report read-alouds (with Kannada/Indian English voice selection). |
| **MediaRecorder & AudioContext** | `useSakhiVoice.ts`, `useWakeWord.ts` | Captures spoken audio for `/api/sakhi/transcribe` verification and monitors real-time microphone audio levels for barge-in/silence detection. |
| **navigator.geolocation** | `ClinicMapPage.tsx`, `ConsultDoctor.tsx`, `SakhiContext.tsx` | Consented live GPS coordinate tracking (`getCurrentPosition` + `watchPosition`) for finding nearby hospitals/clinics. |
| **Notification API** | `platformActions.ts`, `SakhiContext.tsx` | Schedules and triggers medication/assistant reminder browser alerts. |
| **Protocol Handlers (`tel:`, `smsto:`, `wa.me`)** | `platformActions.ts`, `Header.tsx`, `Sidebar.tsx`, `ConsultDoctor.tsx` | Places real `112` emergency calls (`tel:112`), calls contacts/clinics, and opens SMS/WhatsApp message composers. |

---

## 8. Android Native Wrapper Requirements (`android/`)

Optional native Kotlin host (`applicationId: ai.medimate.app`, `versionName: 2.5.0`):

- **Gradle / SDK**: `compileSdk 34`, `minSdk 26`, `targetSdk 34`, Java/Kotlin JVM target `17` (`android/app/build.gradle.kts`).
- **Android Dependencies**: `androidx.core:core-ktx:1.12.0`, `androidx.appcompat:appcompat:1.6.1`, `com.google.android.material:material:1.11.0`, `androidx.lifecycle:lifecycle-service:2.7.0`, `org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3`.
- **Android Permissions (`AndroidManifest.xml`)**: `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS`, `READ_CONTACTS`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `VIBRATE`, `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, plus `<queries>` for `tel:`, `smsto:`, and `https:`.
- **Native Components (`android/app/src/main/java/ai/medimate/app/`)**: `MainActivity.kt`, `MediMateApplication.kt`, `bridge/SakhiWebBridge.kt` (`window.AndroidSakhiBridge` dialer/SMS/contacts bridge), `service/SakhiWakeWordService.kt`, and `receiver/BootReceiver.kt`.

---

## 9. Deployment & Local Startup Files

- **Local Development**: `npm run dev` (`concurrently` running Vite on `5173` + Express/tsx on `3001`), plus Windows/Unix helpers `start-medimate.bat`, `start-medimate.sh`, `start.ps1`.
- **Database Initialization**: `npm run db:init` (`cd server && npx tsx src/db/migrate.ts`).
- **Build & Verification**: `npm run lint` (`client` TypeScript check), `npm run build` (`client` Vite build + `server` TypeScript build), `npm test` (`vitest run`).
- **Cloud / Container Configs Included**: `Dockerfile`, `railway.json`, `render.yaml`, `vercel.json`, `netlify.toml`, `share-anywhere.bat`, `share-online.bat`.
