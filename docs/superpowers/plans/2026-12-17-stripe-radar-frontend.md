# VeriTrial & VeriTrial Radar (Stripe Radar Edition) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete React + TypeScript + TailwindCSS frontend for the Multi-Account Fraud Detection SOA project inside `apps/web`, modeled after Stripe Radar with custom Gemini-generated visual assets, zero emojis, full S1/S2/S3 API integration, and Docker/NGINX gateway packaging.

**Architecture:** A single-page React 19 + TypeScript application bundled with Vite and TailwindCSS v4 (`@tailwindcss/vite`), serving both the End-User Trial Hub (`/login`, `/register`, `/verify-email`, `/trial`) and the Admin Fraud Operations Console (`/admin`, `/admin/cases`, `/admin/cases/:id`). All HTTP traffic uses relative `/api/*` paths (proxied by Vite in dev and routed by the NGINX gateway in Docker), with `lucide-react` for all UI icons, Cytoscape.js for interactive Neo4j fraud graphs, Recharts for dashboard analytics, and FingerprintJS for device signals.

**Tech Stack:** Vite, React 19, TypeScript (strict), TailwindCSS v4, `react-router-dom` v7, `lucide-react`, `@fingerprintjs/fingerprintjs`, `cytoscape`, `recharts`, Vitest + `@testing-library/react` + `jsdom`, Docker (`node:22-alpine` + `nginx:1.27-alpine`).

**Spec:** `docs/superpowers/specs/2026-12-17-stripe-radar-frontend-design.md`

## Global Constraints

- Workspace location: `apps/web` (plus Docker/NGINX updates in `docker-compose.yml` and `infra/nginx/nginx.conf`).
- Zero Unicode emojis anywhere in source code, UI copy, or comments; all UI icons strictly from `lucide-react` (`strokeWidth={1.75}`), plus 4 generated PNG assets in `apps/web/public/assets/`.
- Light-first Stripe Radar palette: canvas `#F6F9FC`, surface `#FFFFFF`, border `#E3E8EE`, ink primary `#0A2540`, ink secondary `#425466`, ink muted `#697386`, brand indigo `#635BFF` (hover `#5449F5`), fonts `Inter` + `JetBrains Mono`, `tabular-nums` on all numeric metrics/timers/tables.
- All API requests use relative `/api/*` paths (never hardcoded `localhost:3001-3003`).
- Error branching uses `error.code` (never `error.message`); server Vietnamese `message` is displayed directly; `400 VALIDATION_ERROR` maps `details: [{ field, errors }]` under each form field.
- On `REJECTED` claims, User UI renders **only** exact server `claim.message` — zero reason hints, zero retry button, neutral styling.
- Do not stage or commit pre-existing untracked files in repo root (`Bao_cao_BTL_SOA_Nhom1*.docx`, `explanations/*`); stage only files created/modified by this plan.

## Review Focus

1. **Idempotency-Key persistence on network retry:** When `POST /api/trials/claims` fails with a network error and the user clicks retry, the exact same `Idempotency-Key` UUID must be sent (tested in Task 5).
2. **Graceful degradation on Graph 503/504:** When `GET /api/cases/:id/graph` returns `503 RISK_SERVICE_UNAVAILABLE` or `504 RISK_SERVICE_TIMEOUT`, only the graph card displays the degraded alert + retry button while case metadata, related cases, timeline, and conclusion panel remain fully interactive (tested in Task 7).
3. **`TOO_MANY_ATTEMPTS` phone OTP lockout:** When `POST /api/trials/claims/:id/phone/verify` returns `422 TOO_MANY_ATTEMPTS`, the UI immediately re-fetches `GET /api/trials/claims/:id` so the claim transitions to neutral `REJECTED` without leaving a stale OTP form (tested in Task 5).
4. **Mid-session JWT expiry (`401`):** Any `401` on authenticated API calls clears `veritrial_access_token` from `localStorage` and invokes the session-expired handler to redirect to `/login`, while `401 INVALID_CREDENTIALS` on `/api/auth/login` does NOT trigger a redirect loop (tested in Task 2).
5. **Conclusion guard on `PENDING` / `CLOSED` / `409`:** The conclusion submit button is disabled unless `enrichmentStatus === 'DONE'` and `status === 'OPEN'`; if the server returns `409 CASE_NOT_READY` or `409 CASE_ALREADY_CLOSED`, the UI shows the server message and refreshes the case cleanly (tested in Task 7).

---

### Task 1: Project Scaffold, Stripe Design Tokens, Shared Types & Gemini Assets

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/vite.config.ts`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/index.html`
- Create: `apps/web/src/index.css`
- Create: `apps/web/src/test/setup.ts`
- Create: `apps/web/src/types/api.ts`
- Create: `apps/web/src/utils/reasons.ts`
- Create: `apps/web/src/utils/format.ts`
- Create: `apps/web/public/assets/brand-mark.png` (via `image-generator`)
- Create: `apps/web/public/assets/auth-hero-shield.png` (via `image-generator`)
- Create: `apps/web/public/assets/trial-premium-card.png` (via `image-generator`)
- Create: `apps/web/public/assets/empty-cases-clear.png` (via `image-generator`)
- Test: `apps/web/src/utils/reasons.test.ts`

**Interfaces:**
- Produces in `apps/web/src/types/api.ts`:
  - `ApiErrorDetail`, `ApiErrorPayload`, `UserRole`, `UserProfile`, `LoginResponse`, `RegisterResponse`, `Campaign`, `ClaimStatus`, `TrialClaim`, `PhoneCodeResponse`, `RiskLevel`, `RiskDecision`, `RiskAssessment`, `CaseType`, `CaseSeverity`, `EnrichmentStatus`, `CaseStatus`, `CaseConclusion`, `FraudCase`, `CaseListResponse`, `CaseEvent`, `RelatedCasesResponse`, `GraphNode`, `GraphEdge`, `GraphResponse`, `DashboardOverview`, `ServiceHealthStatus`.
- Produces in `apps/web/src/utils/reasons.ts`:
  - `REASON_LABELS: Record<string, string>` (exact 6 entries from `docs/ban-giao-fe.md`)
  - `translateReason(code: string): string`
  - `CASE_TYPE_LABELS: Record<CaseType, string>`
  - `CLAIM_STATUS_LABELS: Record<ClaimStatus, string>`
- Produces in `apps/web/src/utils/format.ts`:
  - `formatDateTime(iso: string | null | undefined): string`
  - `formatShortId(id: string): string`
  - `formatPercent(ratio: number): string`
  - `calcRemainingDays(expiresAt: string | null | undefined): number`

- [ ] **Step 1: Scaffold `apps/web` configuration files and install dependencies**
  - Create `apps/web/package.json` with scripts `dev`, `build` (`tsc -b && vite build` or `tsc --noEmit && vite build`), `preview`, `test` (`vitest run`), `test:watch` (`vitest`), `lint` (`tsc --noEmit`).
  - Dependencies: `react`, `react-dom`, `react-router-dom`, `lucide-react`, `@fingerprintjs/fingerprintjs`, `cytoscape`, `recharts`.
  - DevDependencies: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `@types/react`, `@types/react-dom`, `@types/cytoscape`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`.
  - Create `apps/web/vite.config.ts` with React + `@tailwindcss/vite`, `server.proxy['/api'] = 'http://localhost:8080'`, and Vitest config (`environment: 'jsdom'`, `setupFiles: './src/test/setup.ts'`, `globals: true`).
  - Create `apps/web/tsconfig.json` (strict TypeScript, `jsx: 'react-jsx'`, `noUnusedLocals: true`, `noUnusedParameters: true`).
  - Create `apps/web/index.html` loading Google Fonts (`Inter` 400–700, `JetBrains Mono` 400–600) with title `VeriTrial — Bảo vệ dùng thử thông minh` and favicon `/assets/brand-mark.png`.
  - Create `apps/web/src/index.css` defining `@import "tailwindcss";`, `@theme` tokens for Stripe Radar colors/fonts, `.stripe-card` shadow utility, and `.tabular-nums` helper.
  - Create `apps/web/src/test/setup.ts` importing `@testing-library/jest-dom/vitest`.
  - Run: `cd apps/web && npm install`
  - Expected: `node_modules` installed cleanly with 0 errors.

- [ ] **Step 2: Generate the 4 bespoke Gemini visual assets**
  - Invoke `image-generator` subagent to generate and save directly into `apps/web/public/assets/`:
    1. `brand-mark.png` (1:1 minimalist geometric indigo `#635BFF` & cyan layered glass radar shield mark on pure clean white/transparent-friendly canvas, zero text).
    2. `auth-hero-shield.png` (4:5 high-craft isometric 3D frosted-glass security shield and luminous indigo/cyan node-graph on deep Stripe navy `#0A2540` canvas, zero text).
    3. `trial-premium-card.png` (16:9 sleek abstract indigo-violet glassmorphic crystalline ribbon/prism on crisp light slate `#F6F9FC`, zero text).
    4. `empty-cases-clear.png` (4:3 minimalist isometric frosted-glass radar sweep with soft emerald/indigo rings on pure white `#FFFFFF`, zero text).
  - Verify all 4 files exist and are non-empty PNGs.

- [ ] **Step 3: Write failing unit tests for reason translation & formatting helpers**
  - Create `apps/web/src/utils/reasons.test.ts` testing:
    - All 6 reason codes from `docs/ban-giao-fe.md` map to exact Vietnamese labels (`DEVICE_ALREADY_USED_FOR_TRIAL` → `'Thiết bị đã có tài khoản khác nhận trial'`, etc.).
    - Unknown reason code falls back to returning the raw code string safely.
    - `formatShortId('6f1c2c1e-0000-4000-8000-000000000001')` returns `'6f1c2c1e'`.
    - `formatPercent(0.5)` returns `'50.0%'` and `formatPercent(0)` returns `'0.0%'`.
    - `formatDateTime(null)` returns `'—'`.

- [ ] **Step 4: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/utils/reasons.test.ts`
  - Expected: FAIL (modules do not exist yet).

- [ ] **Step 5: Implement `apps/web/src/types/api.ts`, `apps/web/src/utils/reasons.ts`, and `apps/web/src/utils/format.ts`**
  - Implement all interfaces in `api.ts` matching `docs/openapi/*.yaml` and `docs/ban-giao-fe.md`.
  - Implement `reasons.ts` and `format.ts` matching exact signatures above.

- [ ] **Step 6: Run tests to verify they pass**
  - Run: `cd apps/web && npx vitest run src/utils/reasons.test.ts`
  - Expected: PASS.

- [ ] **Step 7: Commit Task 1**
  - `git add apps/web` (ensure `node_modules` is ignored by `.gitignore`)
  - `git commit -m "feat(web): scaffold Vite React Tailwind app, Stripe tokens, types, and assets"`

---

### Task 2: API Client, Auth Context & Route Guards

**Files:**
- Create: `apps/web/src/api/client.ts`
- Create: `apps/web/src/api/endpoints.ts`
- Create: `apps/web/src/auth/AuthContext.tsx`
- Create: `apps/web/src/auth/RouteGuards.tsx`
- Test: `apps/web/src/api/client.test.ts`

**Interfaces:**
- Consumes: `apps/web/src/types/api.ts`.
- Produces in `apps/web/src/api/client.ts`:
  - `TOKEN_STORAGE_KEY = 'veritrial_access_token'`
  - `class ApiError extends Error { status: number; code: string; details: ApiErrorDetail[] }`
  - `getStoredToken(): string | null`
  - `setStoredToken(token: string | null): void`
  - `setUnauthorizedHandler(handler: (() => void) | null): void`
  - `apiRequest<T>(path: string, options?: RequestInit & { skipAuthRedirect?: boolean }): Promise<T>`
  - `extractFieldErrors(error: unknown): Record<string, string>`
- Produces in `apps/web/src/api/endpoints.ts`:
  - `authApi`: `register`, `login`, `verifyEmail`, `resendEmailCode`, `getMe`
  - `trialsApi`: `listCampaigns`, `createClaim(body, idempotencyKey)`, `listClaims`, `getClaim`, `requestPhoneCode`, `verifyPhoneCode`
  - `adminApi`: `getDashboardOverview`, `listCases(filters)`, `getCase`, `listCaseEvents`, `listRelatedCases`, `getCaseGraph`, `concludeCase`, `getRiskAssessment`, `checkServicesHealth`
- Produces in `apps/web/src/auth/AuthContext.tsx`:
  - `AuthProvider`, `useAuth()` returning `{ user, loading, sessionExpired, clearSessionExpired, login, registerAndLogin, refreshMe, logout }`
- Produces in `apps/web/src/auth/RouteGuards.tsx`:
  - `RequireAuth`, `RequireAdmin`, `PublicOnly`, `SmartHomeRedirect`

- [ ] **Step 1: Write failing tests in `apps/web/src/api/client.test.ts`**
  - Test `apiRequest` attaches `Authorization: Bearer <token>` when token exists in `localStorage`.
  - Test `400 VALIDATION_ERROR` throws `ApiError` with `code`, `message`, `details`, and `extractFieldErrors` maps `{ email: 'Email không hợp lệ' }`.
  - Test `401` on `/api/users/me` clears stored token and invokes `unauthorizedHandler` (Review Focus #4).
  - Test `401` on `/api/auth/login` with `skipAuthRedirect: true` does NOT invoke `unauthorizedHandler` (Review Focus #4).
  - Test network rejection throws `ApiError` with `code: 'NETWORK_ERROR'` and `status: 0`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/api/client.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `client.ts`, `endpoints.ts`, `AuthContext.tsx`, and `RouteGuards.tsx`**
  - `apiRequest` parses JSON safely, throws `ApiError` on `!res.ok`, clears token + calls `unauthorizedHandler` on `401` unless `skipAuthRedirect` is true.
  - `endpoints.ts` implements all S1/S2/S3 paths from `docs/ban-giao-fe.md` using relative `/api/...` paths; `login` passes `skipAuthRedirect: true`; `createClaim` sends header `Idempotency-Key`.
  - `AuthContext` boots by reading token and calling `authApi.getMe()`; `registerAndLogin` calls `register` then `login` then `getMe()`.
  - `RouteGuards`: `SmartHomeRedirect` sends unauthenticated → `/login`, `ADMIN` → `/admin`, `USER` with `!emailVerified` → `/verify-email`, `USER` with `emailVerified` → `/trial`. `RequireAdmin` renders a clean Stripe 403 Access Denied view with link back to `/trial` when a `USER` visits `/admin/*`.

- [ ] **Step 4: Run tests and typecheck**
  - Run: `cd apps/web && npx vitest run src/api/client.test.ts && npm run lint`
  - Expected: PASS with 0 TS errors.

- [ ] **Step 5: Commit Task 2**
  - `git add apps/web/src/api apps/web/src/auth`
  - `git commit -m "feat(web): add API client, endpoint bindings, auth context, and route guards"`

---

### Task 3: Shared Stripe Radar UI Primitives & Segmented OTP Input

**Files:**
- Create: `apps/web/src/components/ui/Badge.tsx`
- Create: `apps/web/src/components/ui/Button.tsx`
- Create: `apps/web/src/components/ui/Card.tsx`
- Create: `apps/web/src/components/ui/Alert.tsx`
- Create: `apps/web/src/components/ui/CopyButton.tsx`
- Create: `apps/web/src/components/ui/OtpInput.tsx`
- Test: `apps/web/src/components/ui/OtpInput.test.tsx`

**Interfaces:**
- Produces:
  - `Badge({ variant, children, className })`, `SeverityBadge({ severity })`, `ClaimStatusBadge({ status })`, `CaseStatusBadge({ status, conclusion })`, `EnrichmentBadge({ status })`
  - `Button({ variant, size, loading, icon, children, ...buttonProps })`
  - `Card({ children, className })`, `CardHeader({ title, subtitle, action })`
  - `Alert({ variant, title, children, action })`
  - `CopyButton({ value, label? })`
  - `OtpInput({ value, onChange, length?: 6, disabled?, error?, onComplete? })`

- [ ] **Step 1: Write failing tests in `apps/web/src/components/ui/OtpInput.test.tsx`**
  - Renders 6 numeric inputs (`inputMode="numeric"`).
  - Typing a digit advances focus to the next box and calls `onChange`.
  - Pasting `'123456'` populates all 6 digits and triggers `onComplete('123456')`.
  - Non-digit characters (`'abc'`) are ignored.
  - Pressing Backspace on an empty box moves focus back and clears previous digit.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/components/ui/OtpInput.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement all 6 Stripe Radar UI primitive components**
  - Use strictly `lucide-react` icons (`Loader2`, `Copy`, `Check`, `AlertCircle`, `CheckCircle2`, `Info`, `AlertTriangle`), zero emojis.
  - Apply Stripe Radar colors, subtle borders (`border-[#E3E8EE]`), crisp focus rings (`focus:ring-2 focus:ring-[#635BFF]/20 focus:border-[#635BFF]`), and `tabular-nums`.

- [ ] **Step 4: Run tests and typecheck**
  - Run: `cd apps/web && npx vitest run src/components/ui/OtpInput.test.tsx && npm run lint`
  - Expected: PASS.

- [ ] **Step 5: Commit Task 3**
  - `git add apps/web/src/components/ui`
  - `git commit -m "feat(web): add Stripe Radar UI primitives and segmented OTP input"`

---

### Task 4: Authentication & Email Verification Flow (`/login`, `/register`, `/verify-email`)

**Files:**
- Create: `apps/web/src/components/layout/AuthSplitLayout.tsx`
- Create: `apps/web/src/pages/LoginPage.tsx`
- Create: `apps/web/src/pages/RegisterPage.tsx`
- Create: `apps/web/src/pages/VerifyEmailPage.tsx`
- Test: `apps/web/src/pages/AuthPages.test.tsx`

**Interfaces:**
- Consumes: `useAuth` (Task 2), `authApi`, `extractFieldErrors` (Task 2), `Button`, `Alert`, `OtpInput`, `Card` (Task 3).
- Produces: `LoginPage`, `RegisterPage`, `VerifyEmailPage`.

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/AuthPages.test.tsx`**
  - `RegisterPage`: submitting valid email + password calls `registerAndLogin`, then navigates to `/verify-email`.
  - `RegisterPage`: `422 DISPOSABLE_EMAIL_NOT_ALLOWED` renders server Vietnamese message in `Alert`.
  - `RegisterPage`: `400 VALIDATION_ERROR` with `details: [{ field: 'password', errors: ['Mật khẩu tối thiểu 8 ký tự'] }]` displays field error beneath password input.
  - `LoginPage`: `401 INVALID_CREDENTIALS` displays server error message without crashing.
  - `VerifyEmailPage`: submitting 6-digit code calls `authApi.verifyEmail`, calls `refreshMe()`, and navigates to `/trial`; clicking resend starts 60s countdown.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/pages/AuthPages.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `AuthSplitLayout.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, and `VerifyEmailPage.tsx`**
  - `AuthSplitLayout`: 2-column Stripe split screen; left form area with `/assets/brand-mark.png`; right deep-navy showcase panel (`#0A2540`) with `/assets/auth-hero-shield.png` and 3 security pillars with Lucide icons (`ShieldCheck`, `Network`, `Zap`).
  - `LoginPage`: shows `sessionExpired` notice if present, password visibility toggle (`Eye`/`EyeOff`), handles `INVALID_CREDENTIALS` and `VALIDATION_ERROR`.
  - `RegisterPage`: password length hint (8–72 chars), handles `EMAIL_ALREADY_EXISTS`, `DISPOSABLE_EMAIL_NOT_ALLOWED`, `429 TOO_MANY_REQUESTS`, `VALIDATION_ERROR`.
  - `VerifyEmailPage`: `OtpInput`, 60s countdown resend timer, Mailpit link (`http://127.0.0.1:8025`), handles `INVALID_CODE`, `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS`, `EMAIL_ALREADY_VERIFIED`, `RESEND_TOO_SOON`.

- [ ] **Step 4: Run tests and typecheck**
  - Run: `cd apps/web && npx vitest run src/pages/AuthPages.test.tsx && npm run lint`
  - Expected: PASS.

- [ ] **Step 5: Commit Task 4**
  - `git add apps/web/src/components/layout/AuthSplitLayout.tsx apps/web/src/pages/LoginPage.tsx apps/web/src/pages/RegisterPage.tsx apps/web/src/pages/VerifyEmailPage.tsx apps/web/src/pages/AuthPages.test.tsx`
  - `git commit -m "feat(web): implement Stripe-style login, register, and email verification pages"`

---

### Task 5: User Trial Hub (`/trial`) with FingerprintJS, Idempotency & Phone Verification

**Files:**
- Create: `apps/web/src/utils/fingerprint.ts`
- Create: `apps/web/src/utils/idempotency.ts`
- Create: `apps/web/src/components/trial/PhoneVerifyPanel.tsx`
- Create: `apps/web/src/pages/TrialPage.tsx`
- Test: `apps/web/src/pages/TrialPage.test.tsx`

**Interfaces:**
- Consumes: `useAuth`, `trialsApi`, `ApiError`, `extractFieldErrors` (Task 2), UI primitives (Task 3), `formatDateTime`, `calcRemainingDays`, `formatShortId` (Task 1).
- Produces:
  - `getVisitorId(): Promise<string | undefined>` in `utils/fingerprint.ts`
  - `createIdempotencyManager()` in `utils/idempotency.ts` with `getOrCreateKey(): string` and `clear(): void`
  - `PhoneVerifyPanel({ claimId, onClaimUpdated, onReloadClaim })`
  - `TrialPage`

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/TrialPage.test.tsx`**
  - **Review Focus #1 (Idempotency reuse):** Mock `trialsApi.createClaim` to fail once with `NETWORK_ERROR`, then succeed with `202` on second click → assert both calls received the **exact same** `Idempotency-Key` header value.
  - **Polling `PENDING_RISK_CHECK`:** When latest claim is `PENDING_RISK_CHECK`, `trialsApi.getClaim` is polled after 3000ms and stops once status changes to `ACTIVE`.
  - **Anti-goal (`REJECTED` no reason leak, no retry):** When claim status is `REJECTED` with `message: 'Yêu cầu dùng thử hiện không khả dụng'`, renders exact message, has NO retry button, and contains no internal reason codes.
  - **Review Focus #3 (`TOO_MANY_ATTEMPTS`):** In `VERIFY_REQUIRED`, when `verifyPhoneCode` rejects with `422 TOO_MANY_ATTEMPTS`, `trialsApi.getClaim` is immediately called and UI transitions to `REJECTED`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/pages/TrialPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `fingerprint.ts`, `idempotency.ts`, `PhoneVerifyPanel.tsx`, and `TrialPage.tsx`**
  - `fingerprint.ts`: wraps `FingerprintJS.load().then(fp => fp.get())` in try/catch returning `undefined` on failure so claim flow never blocks.
  - `idempotency.ts`: keeps a sticky key per attempt using `crypto.randomUUID()` (with safe fallback) until `clear()` is called on `202` or terminal `403`/`409`/`422`.
  - `PhoneVerifyPanel`: 2-step flow (Step 1 phone input `0xxxxxxxxx`/`+84xxxxxxxxx` → `requestPhoneCode`; Step 2 `OtpInput` + countdown `resendAfterSeconds` + Mailpit `[SMS giả lập]` link → `verifyPhoneCode`), handles `PHONE_ALREADY_USED`, `RESEND_TOO_SOON`, `SMS_SEND_FAILED`, `INVALID_CODE` (with `details[0]?.remainingAttempts`), `CODE_EXPIRED`, `TOO_MANY_ATTEMPTS` (triggers `onReloadClaim()`), `CLAIM_NOT_AWAITING_VERIFICATION`.
  - `TrialPage`: Clean Stripe topbar (`VeriTrial` + `/assets/brand-mark.png`, verified badge, Admin switch if `role === 'ADMIN'`, Logout), dynamic hero card with `/assets/trial-premium-card.png` for unclaimed `PREMIUM_7_DAYS`, all 5 claim status states, 3s polling (max 60 polls), and Claim History table below.

- [ ] **Step 4: Run tests and typecheck**
  - Run: `cd apps/web && npx vitest run src/pages/TrialPage.test.tsx && npm run lint`
  - Expected: PASS.

- [ ] **Step 5: Commit Task 5**
  - `git add apps/web/src/utils/fingerprint.ts apps/web/src/utils/idempotency.ts apps/web/src/components/trial apps/web/src/pages/TrialPage.tsx apps/web/src/pages/TrialPage.test.tsx`
  - `git commit -m "feat(web): build User Trial Hub with FingerprintJS, idempotency, polling, and phone OTP"`

---

### Task 6: Admin Radar Shell, Dashboard (`/admin`) & Case Queue (`/admin/cases`)

**Files:**
- Create: `apps/web/src/components/layout/AdminLayout.tsx`
- Create: `apps/web/src/pages/AdminDashboardPage.tsx`
- Create: `apps/web/src/pages/AdminCasesPage.tsx`
- Test: `apps/web/src/pages/AdminPages.test.tsx`

**Interfaces:**
- Consumes: `useAuth`, `adminApi` (Task 2), UI primitives (Task 3), `translateReason`, `CASE_TYPE_LABELS`, `formatDateTime`, `formatPercent`, `formatShortId` (Task 1).
- Produces: `AdminLayout`, `AdminDashboardPage`, `AdminCasesPage`.

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/AdminPages.test.tsx`**
  - `AdminDashboardPage`: renders 4 KPI metrics (`totalCases`, `byStatus.OPEN`, `pendingEnrichment`, `falsePositiveRate` formatted as `%`), clickable `P1`/`P2`/`P3` severity strip, and top OPEN cases list.
  - `AdminCasesPage`: reads initial `?severity=P1&status=OPEN` from URL search params and passes them to `adminApi.listCases`; renders translated Vietnamese reason text; renders `/assets/empty-cases-clear.png` empty state when `items: []`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/pages/AdminPages.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `AdminLayout.tsx`, `AdminDashboardPage.tsx`, and `AdminCasesPage.tsx`**
  - `AdminLayout`: Persistent 240px left sidebar (`VeriTrial Radar` + `/assets/brand-mark.png`), nav items (`Tổng quan`, `Hồ sơ gian lận`, `Cổng người dùng`), live S1/S2/S3 health check strip (`adminApi.checkServicesHealth()`), mobile drawer toggle, admin profile & Logout.
  - `AdminDashboardPage`: 4 KPI cards (`tabular-nums`), clickable P1/P2/P3 priority strip navigating to `/admin/cases?severity=...`, 2 Recharts charts (horizontal bar by `caseType`, donut by conclusion/status), and Top 5 `OPEN` cases preview table.
  - `AdminCasesPage`: URL-synced filters (`status`, `severity`, `type`, `offset`, `limit=20`), scannable Stripe table with copyable short Case ID, translated reason tags, related accounts count, enrichment pill, pagination bar, and `empty-cases-clear.png` empty state.

- [ ] **Step 4: Run tests and typecheck**
  - Run: `cd apps/web && npx vitest run src/pages/AdminPages.test.tsx && npm run lint`
  - Expected: PASS.

- [ ] **Step 5: Commit Task 6**
  - `git add apps/web/src/components/layout/AdminLayout.tsx apps/web/src/pages/AdminDashboardPage.tsx apps/web/src/pages/AdminCasesPage.tsx apps/web/src/pages/AdminPages.test.tsx`
  - `git commit -m "feat(web): build Stripe Radar admin layout, overview dashboard, and case queue"`

---

### Task 7: Case Investigation Workbench (`/admin/cases/:id`), App Router & Docker/NGINX Integration

**Files:**
- Create: `apps/web/src/components/admin/CaseGraphPanel.tsx`
- Create: `apps/web/src/components/admin/ConclusionPanel.tsx`
- Create: `apps/web/src/pages/AdminCaseDetailPage.tsx`
- Create: `apps/web/src/App.tsx`
- Create: `apps/web/src/main.tsx`
- Create: `apps/web/Dockerfile`
- Create: `apps/web/nginx.conf`
- Modify: `docker-compose.yml`
- Modify: `infra/nginx/nginx.conf`
- Test: `apps/web/src/pages/AdminCaseDetailPage.test.tsx`

**Interfaces:**
- Consumes: `adminApi`, `ApiError` (Task 2), UI primitives (Task 3), `AdminLayout` (Task 6), all pages (Tasks 4–6), `translateReason`, `formatDateTime`, `formatShortId` (Task 1).
- Produces: Complete routed SPA + Docker `web` container + NGINX gateway `location /`.

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/AdminCaseDetailPage.test.tsx`**
  - **Review Focus #2 (Graceful degradation on Graph 503/504):** Mock `adminApi.getCaseGraph` to reject with `ApiError(503, 'RISK_SERVICE_UNAVAILABLE', ...)` while `getCase`, `listRelatedCases`, `listCaseEvents` succeed → assert "Không tải được đồ thị" and a retry button render inside the graph card, AND case metadata, translated reasons, related cases, timeline, and conclusion panel all render normally.
  - **Review Focus #5 (Conclusion guard):**
    - When `enrichmentStatus === 'PENDING'`, submit button is disabled and pending notice is shown.
    - When `enrichmentStatus === 'DONE'` and `status === 'OPEN'`, selecting `CONFIRMED_FRAUD` + entering note enables submit and calls `adminApi.concludeCase`.
    - When `concludeCase` rejects with `409 CASE_NOT_READY`, displays server error and refreshes case.
    - When `status === 'CLOSED'`, renders read-only conclusion summary instead of editable form.
  - **Global Constraint (Zero Emojis):** Assert that no file in `apps/web/src` contains Unicode emoji characters (regex check over `apps/web/src/**/*.{ts,tsx}`).

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run src/pages/AdminCaseDetailPage.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `CaseGraphPanel.tsx`, `ConclusionPanel.tsx`, `AdminCaseDetailPage.tsx`, `App.tsx`, and `main.tsx`**
  - `CaseGraphPanel`: mounts `cytoscape` instance with distinct styles (`USER` circle `#635BFF` with focal ring for `focalUserId`, `DEVICE` round-rectangle `#0284C7`, `IP` diamond `#D97706`), toolbar (Zoom In/Out, Fit, Layout toggle `cose`/`concentric`, Reload), legend, clickable Node Inspector bar (type, label, full ID + `CopyButton`, connected degree), and crisp degraded banner on `503`/`504`/`404`.
  - `ConclusionPanel`: enforces `enrichmentStatus === 'DONE' && status === 'OPEN'`, two radio cards (`CONFIRMED_FRAUD` / `FALSE_POSITIVE`), optional note textarea with `0/1000` counter, handles `409 CASE_NOT_READY` & `409 CASE_ALREADY_CLOSED` by showing message and calling `onRefreshCase()`.
  - `AdminCaseDetailPage`: parallel independent loading of case, graph, related cases, events, and optional S2 risk assessment (`getRiskAssessment(case.claimId)`), 2-column Stripe workbench layout with translated reasons + monospace raw codes, clickable related cases, expandable event JSON payloads.
  - `App.tsx` & `main.tsx`: `BrowserRouter` + `AuthProvider` wiring `/`, `/login`, `/register`, `/verify-email`, `/trial`, `/admin`, `/admin/cases`, `/admin/cases/:id`, and 404 fallback.

- [ ] **Step 4: Configure Docker & NGINX gateway**
  - Create `apps/web/nginx.conf` serving `/usr/share/nginx/html` with `try_files $uri $uri/ /index.html;` and immutable cache headers for `/assets/`.
  - Create `apps/web/Dockerfile` (multi-stage: `node:22-alpine` builds `dist/`, `nginx:1.27-alpine` serves it).
  - Update `docker-compose.yml`: add `web` service (`build: ./apps/web`, internal port 80, healthcheck) and add `web: condition: service_healthy` to `gateway.depends_on`.
  - Update `infra/nginx/nginx.conf`: add `upstream web_upstream { server web:80; }` and change `location /` to proxy to `http://web_upstream` (leaving all `/api/*` and `location /internal/ { return 404; }` untouched).

- [ ] **Step 5: Run full verification suite**
  - Run: `cd apps/web && npm test && npm run lint && npm run build`
  - Expected: All Vitest test suites PASS, `tsc --noEmit` exits 0, Vite production build succeeds cleanly.
  - Verify Docker build & NGINX config syntax (if Docker daemon is running): `docker compose build web` and `docker compose config -q`.

- [ ] **Step 6: Commit Task 7**
  - `git add apps/web docker-compose.yml infra/nginx/nginx.conf`
  - `git commit -m "feat(web): complete case investigation workbench, app router, and Docker/NGINX gateway"`
