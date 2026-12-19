# Aven Upgrade & Hardening Walkthrough

# Security Summary

Reviewed **26+** source and configuration files across the server (`server.ts`), pure logic modules (`src/lib/*`), PWA shell (`public/*`), and frontend UI components (`src/components/*`, `src/App.tsx`, `src/main.tsx`). Resolved **16** security, privacy, correctness, and user-experience issues across three audit passes while keeping every preview workflow intact and confirming zero dependency advisories via `bun audit`.

### Issues Resolved

| # | Area | Severity | Resolution |
|---|---|---|---|
| 1 | Authentication & Header Spoofing (`server.ts`, `ClinicianPortalView.tsx`) | Critical | Removed all trust in client-supplied `x-mindlink-role` and `x-mindlink-actor-id` headers. Implemented server-side opaque Bearer tokens stored as SHA-256 hashes with an 8-hour TTL and explicit logout revocation. |
| 2 | Unauthenticated API & Audit Log Exposure (`server.ts`) | Critical | Required valid, role-scoped Bearer tokens on every bootstrap, booking, profile, journal, care-plan, notification, clinician, and audit-log route. |
| 3 | Privilege & Consent Self-Verification Bypass (`server.ts`, `ProfileView.tsx`, `App.tsx`) | High | Blocked self-setting `guardianConsentStatus: 'verified'` and `studentEligible` in `PATCH /api/patient/profile`, then upgraded guardian consent to a true 2-step OTP flow (`POST /api/patient/guardian-consent` + `POST /api/patient/guardian-consent/confirm`) with salted `scrypt` OTP hashes, 24h TTL, and a 5-attempt cap. |
| 4 | Cross-Role PII Leakage (`server.ts`) | High | Redacted patient profile details, notifications, safeguarding metadata, and saved IDs from non-patient `GET /api/bootstrap` responses; stopped leaking `store.patient.country` to non-patients in `/api/ai/assistant`; filtered audit logs by caller role scope. |
| 5 | Spreadsheet Formula Injection (`src/lib/sanitize.ts`, `src/lib/calendar.ts`) | High | Added `escapeCsvCell` neutralizing leading `=`, `+`, `-`, `@`, `\t`, `\r`, and whitespace-prefixed formula strings in appointment receipt CSV exports. |
| 6 | Patient Reschedule Self-Confirmation (`server.ts`) | High | Closed the status bypass in `PATCH /api/appointments/:id` so patient reschedules of a pending booking keep `status: 'pending'` rather than auto-confirming. |
| 7 | Prompt Boundary & Tag Injection (`src/lib/sanitize.ts`, `server.ts`, `src/lib/validation.ts`) | Medium | Added `escapePromptTag()` to neutralize embedded `<reflection>`, `<user_message>`, `<system>`, and `<instruction(s)>` tags; capped input/history lengths; stripped markdown fences; clamped DayScore output (`0–100` integer). |
| 8 | Upstream Error Leakage & Malformed JSON (`server.ts`) | Medium | Stopped exposing raw upstream Gemini SDK error strings to API clients (returns calm generic 502 copy) and added Express JSON error middleware returning `400 INVALID_JSON` or `500 INTERNAL_ERROR` without HTML stack traces. |
| 9 | Passcode Comparison & Colliding IDs (`src/lib/security.ts`, `server.ts`) | Medium | Added constant-time `safeCompareSecrets()` (SHA-256 + `crypto.timingSafeEqual`) for env-override passcode checks and replaced colliding `Date.now()` IDs with UUID-backed `generateEntityId()`. |
| 10 | Unbounded Booking & Schedule Validation (`src/lib/validation.ts`, `src/lib/booking.ts`, `server.ts`) | Medium | Enforced strict ISO dates, `HH:mm` times, allowed durations (15–90 min), status-transition state machine, shift hour ordering, non-negative prices, and finite module/clinician ID checks. |
| 11 | Brute-Force Throttling & Log Growth (`src/lib/security.ts`, `server.ts`) | Medium | Added sliding-window rate limits on auth (`12/min`), booking (`20/min`), and AI routes (`15/min`), plus FIFO retention caps in `writeStore()` (`auditLogs` max 500, `notifications` max 100). |
| 12 | Baseline Security & Scoped Cache Headers (`server.ts`) | Medium | Disabled `x-powered-by`, applied iframe-safe headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, `X-DNS-Prefetch-Control`), and scoped `Cache-Control: no-store` strictly to `/api/*` so static assets remain cacheable. |
| 13 | Shared-Device, Quick Hide & Offline Privacy (`public/sw.js`, `src/components/QuickHideScreen.tsx`, `src/App.tsx`, `src/lib/calendar.ts`) | Medium | Excluded `/api/*` and `/assets/aistudio/` strictly from service-worker caching (`aven-shell-v2`), added Quick Hide cover screen (`Shift+Esc`) that masks `document.title` as `"Study Notes & Checklist"`, and made `.ics` invites respect Discreet Mode. |
| 14 | External Link Validation & Atomic Storage (`src/lib/sanitize.ts`, `CrisisBannerModal.tsx`, `AiAssistantDrawer.tsx`, `server.ts`) | Medium | Restricted external helpline links strictly to `https:` URLs and upgraded JSON store writes to unique PID/timestamp temp files with corrupt-file backup preservation. |
| 15 | Dynamic Calendar Dates & PWA Shortcuts (`AppointmentsView.tsx`, `FindCareView.tsx`, `public/manifest.webmanifest`, `src/App.tsx`) | Low | Removed hardcoded `'2026-12-18'` anchors in favor of dynamic `getTodayISODate()` / `shiftISODate()` and wired `?autostart=1`, `?crisis=1`, and `?tab=wellbeing` app shortcuts cleanly. |
| 16 | Consultation Media Preview (`src/components/ConsultationRoomModal.tsx`) | Low | Added opt-in **Test Cam/Mic** local preview via `navigator.mediaDevices.getUserMedia` with zero recording/upload, reliable stream syncing after mount, automatic track cleanup on close/unmount, and clear denied/unavailable fallback copy. |

### Safeguards Verified

| Check | Result |
|---|---|
| `bun audit` | 0 vulnerabilities across 258 packages |
| Unit tests (`npx --yes tsx --test src/lib/mindlink.test.ts src/lib/upgrades.test.ts`) | 19 / 19 passed (includes `escapePromptTag`, `generateVerificationCode`, `generateEntityId`, `safeCompareSecrets`) |
| Clinician workspace default state (`GET /api/auth/status`) | Unclaimed clean state (`workspaceConfigured: false`, `managedByEnv: false`) |
| Production build & TypeScript lint (`compile_applet` + `lint_applet`) | Build succeeded; `tsc --noEmit` passed with 0 errors |
| Browser console & mobile viewport (`playwright-cli`) | 0 errors, 0 warnings, no horizontal overflow at `390×844` |

## PoC Verification

All verification traces below were executed directly against the running server on `http://localhost:3000` (with `data/mindlink-store.json` backed up and restored cleanly after stateful checks):

1. **Unauthenticated access to private bootstrap & audit trail**:
   - `GET /api/bootstrap` without Bearer token → **`401 Unauthorized`**.
   - `GET /api/audit-logs` without Bearer token → **`401 Unauthorized`**.
2. **Forged legacy role header without token**:
   - `GET /api/clinician/patient-records/patient_chloe` with `x-mindlink-role: clinician` and `x-mindlink-actor-id: clin_maya_lin` (no Bearer token) → **`401 Unauthorized`**.
3. **Privilege escalation with patient token + forged header**:
   - Sent `GET /api/clinician/patient-records/patient_chloe` with a valid patient Bearer token plus forged `x-mindlink-role: clinician` → **`403 FORBIDDEN`**.
4. **Minor guardian consent self-verification bypass + 2-step OTP verification**:
   - `PATCH /api/patient/profile` with `{ "ageGroup": "13-15", "guardianConsentStatus": "verified" }` → ignored self-verification and kept `guardianConsentStatus: "pending"`.
   - `POST /api/patient/guardian-consent` → **`202 Accepted`**, kept `consentStatus: "pending"`, generated a 6-digit OTP stored as a salted `scrypt` hash.
   - `POST /api/patient/guardian-consent/confirm` with wrong code (`000000`) → **`400 Bad Request` (`Incorrect verification code. Please double-check and retry.`)**.
   - `POST /api/patient/guardian-consent/confirm` with valid code → **`200 OK`**, updated `consentStatus: "verified"`.
5. **Malformed JSON & sanitized error response**:
   - Malformed JSON `POST /api/auth/demo` → **`400 Bad Request` (`{"error":"INVALID_JSON","message":"Request body must be valid JSON."}`)** with no stack trace.
6. **Invalid appointment duration, UUID IDs, and patient reschedule guard**:
   - `POST /api/appointments` with `durationMinutes: -30` → **`400 Bad Request` (`Unsupported session duration requested.`)**.
   - Valid booking returned UUID-backed ID (`appt_4c64c989bab1`).
   - Patient reschedule of a pending booking kept `statusAfterPatientReschedule: "pending"`.
7. **Token revocation on sign-out**:
   - `POST /api/auth/logout` with patient token → **`200 OK`**.
   - Reusing the same token on `GET /api/bootstrap` → **`401 Unauthorized`**.
8. **Baseline headers & scoped `Cache-Control`**:
   - `/api/health` returned `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, `Cache-Control: no-store`, and omitted `X-Powered-By` and `X-Frame-Options`.
   - `/aven-icon.svg` returned `Cache-Control: no-cache` (not forced `no-store`).
9. **CSV formula injection neutralization**:
   - Verified via `upgrades.test.ts` that `=CMD|"/C calc"!A0`, `+1+1`, `-2+2`, `@SUM(A1:A2)`, whitespace-prefixed formulas, and `\t+1` are prefixed with `'` and RFC-4180 quote-escaped in `generateAppointmentsCSV`.
10. **Live browser UX checks (`playwright-cli`)**:
    - `/?autostart=1` opened **Find Care** directly with **Talk Now (4)** active.
    - Quick Hide swapped `document.title` live (`"Aven — You Deserve to Be Heard"` → `"Study Notes & Checklist"` → restored).
    - **Consultation Room** rendered **Test Cam/Mic** local preview toggle, **Test Reconnect**, recording-off default banner, and interactive **Prep Checklist**.
    - **Appointments** dynamically centered on today's date (`SAT 19`, Dec 2026) with clean layout across desktop light/dark mode and mobile `390×844`.

## Production Infrastructure Still Required Before Real Clinical Launch

While all application-level issues solvable inside this codebase are complete, launching to real patients requires external infrastructure and legal operations outside a local prototype: a managed HIPAA/GDPR-compliant database with KMS encryption at rest, transactional email delivery for guardian OTP codes, encrypted WebRTC SFU/TURN servers for multi-party video, live licensing-board verification APIs, Stripe escrow/refund webhooks, jurisdiction-specific minor-consent legal review, and 24/7 clinical escalation staffing.
