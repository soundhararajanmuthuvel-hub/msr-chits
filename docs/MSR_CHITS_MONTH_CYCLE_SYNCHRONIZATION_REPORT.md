# MSR CHITS — MONTH 3 CYCLE SYNCHRONIZATION & WHATSAPP PAYMENT FIX REPORT

**Date:** 2026-12-01  
**Target Branch:** `main`  
**Core Fix Commit SHA:** `1237d3680a244837705fa04e96dfce691ef9fee3` (`1237d36`)  
**Commit Message:** `fix(chits): synchronize active month across dashboard payments and WhatsApp`  
**Production Frontend:** `https://msr-chits.vercel.app` (Verified Bundle: `/assets/index-Gk2r3g_p.js`)  
**Backend Apps Script Web App:** `https://script.google.com/macros/s/AKfycbxCa_O8f_SmBeFcn08XK2hMoiypEpzR1a-Hf3ICTWRsVpfd_Y87aq9ABcvJYBmTepxw/exec`

---

## 1. Root Cause Analysis

### 1.1 Why Dashboard Showed Month 3 (₹76,500) While WhatsApp & Other Modules Showed Month 2 (₹3,750)
1. **No Shared Active-Cycle State (`ChitContext` vs Local Page State):**
   - `Dashboard.jsx` computed Month `3` using `getCurrentChitMonth(primary)` and stored it inside a component-local `selectedUnpaidMonth` state.
   - `ChitContext.jsx` kept `activeChit.currentMonth` as `2` and `monthlyContribution` as `3750` (direct from the static `Chits` sheet row `CHIT-100K-01`).
   - Every other page (`WhatsApp.jsx`, `WhatsAppComposerModal.jsx`, `Header.jsx`, `Payments.jsx`, `Payouts.jsx`, `MonthlyUnpaid.jsx`, `CollectionPayoutSummary.jsx`, `ChitDetails.jsx`, `PaymentForm.jsx`) read `activeChit.currentMonth` (`2`) or hardcoded defaults (`useState(2)` / `useState(1)`).
2. **Stale `Memberships.monthlyPayment` Overriding `MonthlySchedule`:**
   - All 20 active rows in `Memberships` store `monthlyPayment: 3750` from enrollment/Month 2.
   - `WhatsApp.jsx` summed `c.monthlyPayment` (`₹3,750` per ticket) instead of resolving the selected cycle month (`₹3,825` for Month 3) from `MonthlySchedule`.
   - `WhatsAppComposerModal.jsx` also generated a client-side schedule instead of using the authoritative `MonthlySchedule` and fell back to static `chit.currentMonth` when opened outside Dashboard.
   - Inside `src/utils/whatsapp.js` (`buildPaymentReminderMessage`), `chit.currentMonth` took precedence over explicit month overrides for multi-chit items.
3. **Backend `getDashboardData()` & `getFinancialReports()` Expected Collection Discrepancy (`Code.gs`):**
   - In `backend-app-script/Code.gs`, `getDashboardData` and `getFinancialReports` checked `Number(m.monthlyPayment) > 0` (`3750`) **before** checking the scheduled installment `currentScheduleItem.monthlyAmount` (`3825` for Month 3).
   - As a result, `getMonthlyUnpaidSummary({ month: 3 })` returned **₹76,500**, while `getDashboardData({ month: 3 })` returned **₹75,000**.
4. **Unauthenticated `getChits` Call on `/login` Page:**
   - `ChitProvider` mounted around `/login` and called `refreshChits()` (`api.getChits()`) immediately on mount before user authentication, generating `Authentication required. Missing session token.` errors on the login screen.
5. **Broken Property Mapping in `CollectionPayoutSummary.jsx`:**
   - `CollectionPayoutSummary.jsx` read `.summary.totalMonthlyDue` and `.memberships` instead of the actual properties returned by `calculateMonthlyUnpaidSummary` (`totalMonthlyDue`, `chitItems`, `monthlyDue`, `paymentStatus`), causing Month 3 cards to fall back to hardcoded ₹3,750 / ₹75,000.

---

## 2. Files Changed

### Frontend
- [`src/utils/chitCalculations.js`](../src/utils/chitCalculations.js): Added `resolveActiveCycleMonth()` and `buildScheduleAmountMap()`, and updated `getChitInstallmentInfo()` to accept an explicit `targetMonth`.
- [`src/context/ChitContext.jsx`](../src/context/ChitContext.jsx):
  - Gated `refreshChits()` behind `!authLoading && isAuthenticated` so `/login` only calls public `healthCheck()`.
  - Added shared `selectedMonth`, `setSelectedMonth`, `resolvedActiveMonth`, `resetToActiveCycle`, `activeSchedule`, `monthScheduleMap`, and `systemSettings`.
  - Persists `msr_selected_month` keyed by `{ chitId, month, resolvedCycle }` so page refreshes preserve Month 3 without getting stuck on legacy Month 2 storage when cycles advance.
- [`src/utils/whatsapp.js`](../src/utils/whatsapp.js): Updated `buildPaymentReminderMessage()` (English & Tamil) so explicit `selectedMonth` / `monthSchedule[month]` always take priority over stale `chit.currentMonth` or `chit.monthlyPayment`, cleanly outputting each ticket's permanent Chit No and Month `N` installment (`Chit 1: MSR261L01 — ₹3,825`, `Total: ₹7,650`).
- [`src/components/whatsapp/WhatsAppComposerModal.jsx`](../src/components/whatsapp/WhatsAppComposerModal.jsx): Synced with `ChitContext` (`selectedMonth`, `activeSchedule`, `monthScheduleMap`, `systemSettings`), accepts `selectedMonth` and `schedule` props, fixed fallback when `unpaid_reminder` is selected without pre-passed `unpaidData`, and added Cycle Month display in the modal details strip.
- [`src/pages/WhatsApp.jsx`](../src/pages/WhatsApp.jsx): Bound Tab 2 ("Monthly Payment Reminders") and Top StatCard to shared `selectedMonth` and `setSelectedMonth`, loaded `api.getMonthlyUnpaidSummary` for the selected cycle month, and displayed exact Month 3 ticket dues (`₹3,825` / ticket) and member totals (`₹7,650` / `₹11,475`).
- [`src/pages/Dashboard.jsx`](../src/pages/Dashboard.jsx): Bound Month selector to `ChitContext` `selectedMonth` / `setSelectedMonth`, reconciled top & bottom summary cards via `unpaidSummary` + `activeSchedule` (eliminating ₹76,500 vs ₹75,000 mismatch), and passed `selectedMonth` & `schedule` to `WhatsAppComposerModal`.
- [`src/components/payments/PaymentForm.jsx`](../src/components/payments/PaymentForm.jsx) & [`src/services/api.js`](../src/services/api.js):
  - Defaulted cycle month to `selectedMonth` (Month 3 = `₹3,825`).
  - Removed payout-month inference when selecting default `chitNo`.
  - Added **Split Across Multiple Tickets** combined multi-ticket allocation mode (`api.recordMultiTicketPayment`) protected by `isPaymentSubmitting` lock so individual allocation records per Chit No are retained cleanly in Google Sheets.
- [`src/pages/MonthlyUnpaid.jsx`](../src/pages/MonthlyUnpaid.jsx): Synced with `ChitContext` `selectedMonth` / `setSelectedMonth` (removed hardcoded `useState(2)`), using `monthScheduleMap` for dropdown amounts.
- [`src/pages/CollectionPayoutSummary.jsx`](../src/pages/CollectionPayoutSummary.jsx): Synced `selectedTrackingMonth` with `selectedMonth`, fixed `calculateMonthlyUnpaidSummary` field mappings (`chitItems`, `monthlyDue`, `paymentStatus`, `totalMonthlyDue`).
- [`src/pages/Payments.jsx`](../src/pages/Payments.jsx), [`src/pages/Payouts.jsx`](../src/pages/Payouts.jsx), [`src/pages/ChitDetails.jsx`](../src/pages/ChitDetails.jsx), [`src/components/layout/Header.jsx`](../src/components/layout/Header.jsx): Synchronized active month badges, labels, and installment lookups with `ChitContext` `selectedMonth`.
- [`src/pages/Settings.jsx`](../src/pages/Settings.jsx): Added admin-controlled **Active Cycle Resolution Mode** (`Auto` from schedule/status vs `Manual Admin Override`).

### Backend & Tests
- [`backend-app-script/Code.gs`](../backend-app-script/Code.gs): Added `resolveActiveCycleMonth_()`, prioritized `MonthlySchedule` cycle amounts over static `Memberships.monthlyPayment` in `getDashboardData()` and `getFinancialReports()`, and used `resolveActiveCycleMonth_()` when `month` is omitted in `getDashboardData()` / `getMonthlyUnpaidSummary()`.
- [`tests/testMonth3CycleSync.js`](../tests/testMonth3CycleSync.js): Added 14 automated verification tests covering all Month 3 cycle sync & WhatsApp payment requirements.

---

## 3. Calculation Verification (Live Read-Only Production Data)

Verified against live Google Sheets (`CHIT-100K-01`):
- **Physical Members:** 14 active members
- **Active Tickets (`Memberships`):** 20 active tickets (`CANCELLED`/`INACTIVE` excluded)
- **Historical Month 1 Payments:** 20 verified records (preserved untouched)
- **Historical Month 2 Payments:** 17 verified records (`₹63,750` collected, `₹11,250` unpaid out of `₹75,000` due; preserved untouched)
- **Month 3 Official Schedule (`MonthlySchedule`):**
  - Installment per ticket: **₹3,825**
  - Total Month 3 due (20 tickets × ₹3,825): **₹76,500**
  - Scheduled Month 3 payout: **₹71,500** (`Upcoming`)
  - Live `getMonthlyUnpaidSummary(month=3)` verified output:
    - `totalMonthlyDue`: `76500`
    - `totalCollected`: `0` (only Month 3 payments counted; Month 2 payments strictly excluded)
    - `totalUnpaid`: `76500`
    - `Soundhararajan M` (`MSR261L01`, `MSR261L16`): `monthlyDue: 3825` each, `totalMonthlyDue: 7650`

---

## 4. WhatsApp Preview — Before vs. After

### Before (Month 2 Leakage)
- `/whatsapp` Page Header & Cards: `Month 2 Payment Reminders`, `MSR261L01 ₹3,750`, `MSR261L16 ₹3,750`, Total `₹7,500`.
- Multi-chit reminder ignored `selectedMonth` when `chit.monthlyPayment` or `chit.currentMonth` was stale.

### After (Synchronized Month 3 Preview)

**English (Soundhararajan M — 2 Active Tickets):**
```text
Hi Soundhararajan M 👋

MSR CHITS payment reminder.

Month: 3

Chit 1: MSR261L01 — ₹3,825
Chit 2: MSR261L16 — ₹3,825

Total: ₹7,650

UPI ID: <configured UPI>
...

Please complete your Month 3 payment and share the screenshot.

Thank you.
MSR CHITS
```

**Tamil (`தமிழ்`):**
```text
வணக்கம் Soundhararajan M 👋

MSR CHITS மாத தவணை நினைவூட்டல்.

மாதம்: 3

சீட்டு 1: MSR261L01 — ₹3,825
சீட்டு 2: MSR261L16 — ₹3,825

மொத்தம்: ₹7,650
...

தயவுசெய்து மாதம் 3 தவணையைச் செலுத்தி screenshot-ஐ பகிரவும்.

நன்றி.
MSR CHITS
```

*(Multi-ticket examples verified: Soundhararajan M = ₹7,650, Mani Mamz = ₹7,650, Dinesh Mamz = ₹11,475.)*

---

## 5. Automated Test & Build Results

| Suite | Scope | Passed | Failed |
| :--- | :--- | :---: | :---: |
| [`tests/testMonth3CycleSync.js`](../tests/testMonth3CycleSync.js) | Month 3 cycle sync, ₹3,825/₹76,500, multi-ticket WhatsApp EN/TA, refresh persistence | 14 | 0 |
| [`tests/runAllTests.js`](../tests/runAllTests.js) | Core financial engine, schedule progression, WhatsApp, unpaid & cashflow | 180 | 0 |
| [`tests/integrationAndRegressionTests.js`](../tests/integrationAndRegressionTests.js) | Bug 001–012 regression & 14-member/20-ticket rules | 16 | 0 |
| [`tests/securityAndAuthTests.js`](../tests/securityAndAuthTests.js) | Token enforcement, RBAC, session expiry & logout | 12 | 0 |
| [`tests/testCompleteAuthFlow.js`](../tests/testCompleteAuthFlow.js) | Auth classification, session purge, protected endpoint contract | All | 0 |
| [`tests/testCrossModuleConsistency.js`](../tests/testCrossModuleConsistency.js) | Replica write simulations (payment, installment, payout, cancellation) | All | 0 |
| [`tests/verifyRouterAndData.js`](../tests/verifyRouterAndData.js) | All 29 frontend API actions matched against `Code.gs` router | 29/29 | 0 |
| Vite Production Build (`npx vite build`) | Production bundle compiled (`dist/assets/index-DPGSYKMo.js`, 2.72s) | Pass | 0 |

---

## 6. Deployment & GitHub / Vercel Verification Status

1. **GitHub `main` Branch Status:**
   - **Commit SHA:** `1237d3680a244837705fa04e96dfce691ef9fee3`
   - **Remote Ref:** `refs/heads/main` on `https://github.com/soundhararajanmuthuvel-hub/msr-chits.git` verified matching local `HEAD`.
2. **Vercel Deployment Status:**
   - **URL:** `https://msr-chits.vercel.app`
   - **HTTP Status:** `200 OK`
   - **Live Bundle Served:** `/assets/index-Gk2r3g_p.js` (`871,767` bytes)
   - **Verified Live Bundle Contents:** Confirmed presence of shared cycle persistence (`msr_selected_month`), Combined Multi-Ticket Allocation (`Split Across Multiple Tickets`), Admin Cycle Resolution Control (`Active Cycle Resolution Mode`), payment duplicate-submit lock, and `msr:auth_expired` event bus.
3. **Google Apps Script Deployment Status & Required Action:**
   - Live Apps Script Web App (`AKfycbxCa_O8f_SmBeFcn08XK2hMoiypEpzR1a-Hf3ICTWRsVpfd_Y87aq9ABcvJYBmTepxw`) is **ONLINE**, enforcing token auth cleanly (`AUTH_REQUIRED` on unauthenticated `getChits`), and returning **`totalMonthlyDue: 76500`** on `getMonthlyUnpaidSummary(month=3)`.
   - **Pending Backend Redeployment:** Live `dashboard` action (which currently still runs the prior deployed `Code.gs`) returned `expectedCollection: 75000` for Month 3 due to the old `m.monthlyPayment` priority bug. While the deployed Vercel frontend already reconciles Dashboard cards using `getMonthlyUnpaidSummary` (`₹76,500`) + `MonthlySchedule` (`₹3,825`), an administrator should deploy a new Google Apps Script Web App version from the updated [`backend-app-script/Code.gs`](../backend-app-script/Code.gs) so direct backend `dashboard` and `getReports` responses also return `₹76,500` and auto-resolve Month 3.

### Apps Script Manual Deployment Steps (Requires Admin Approval)
1. Open the MSR CHITS Google Sheet → **Extensions → Apps Script**.
2. Replace `Code.gs` with the updated [`backend-app-script/Code.gs`](../backend-app-script/Code.gs) from `main`.
3. Click **Deploy → Manage deployments → Edit (pencil icon) → New version**.
4. Confirm **Execute as: Me** and **Who has access: Anyone** (keep the same Web App URL so no `VITE_API_URL` change is needed).
5. Click **Deploy** and test `dashboard` without `month` param to confirm `currentMonth: 3` and `expectedCollection: 76500`.

---

## 7. Remaining Issues / Notes

1. **Google Apps Script Web App Version:** Until step 6 above is executed by the owner/admin, direct calls to `?action=dashboard` outside the React UI will still use the previous Apps Script revision (`expectedCollection: 75000` for Month 3). Within the Vercel web app UI, Dashboard, Monthly Unpaid, WhatsApp, Collection & Payout, and PaymentForm all consistently use Month 3 (`₹3,825` / ticket, `₹76,500` total) right now.
2. **Legacy `Chits` Sheet Static Columns:** `Chits` tab still stores `currentMonth: 2` and `monthlyAmount: 3750`. Because `resolveActiveCycleMonth()` derives the cycle dynamically from `MonthlySchedule` status and chit start date (plus optional `Settings` override), the UI transitions cleanly to Month 3 without requiring manual edits to historical `Chits` rows or `setupDatabase()`.
3. **Production Data Safety:** Zero production financial records were created, modified, or deleted during verification (`Payments` remains at 37 verified records: 20 for Month 1, 17 for Month 2, 0 for Month 3).
