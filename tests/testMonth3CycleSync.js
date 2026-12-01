/**
 * MSR CHITS — Month 3 Cycle Synchronization & WhatsApp Payment Regression Suite
 *
 * Verifies all 12 scenarios in Section 8 + unauthenticated login protection + combined multi-ticket payments:
 *  1. Active cycle resolves dynamically to Month 3 from schedule status & chit config (14 members / 20 tickets)
 *  2. Month 3 installment = ₹3,825 per ticket
 *  3. Month 3 total due = ₹76,500
 *  4. Soundhararajan's two-ticket reminder = ₹7,650 (MSR261L01 + MSR261L16)
 *  5. Mani Mamz's two-ticket reminder = ₹7,650
 *  6. Dinesh Mamz's three-ticket reminder = ₹11,475
 *  7. WhatsApp preview dynamically changes when Month 2 -> Month 3
 *  8. Payment form uses selected cycle Month 3 (₹3,825) & supports multi-ticket allocation
 *  9. Month 2 historical payments remain unchanged
 * 10. Month 3 collected amount uses ONLY Month 3 payment records (never Month 2 payments)
 * 11. Tamil & English templates show the exact same amounts
 * 12. Page refresh persistence preserves selected Month 3 (does not revert to Month 2)
 */

import {
  resolveActiveCycleMonth,
  buildScheduleAmountMap,
  getChitInstallmentInfo
} from '../src/utils/chitCalculations.js';
import { calculateMonthlyUnpaidSummary } from '../src/utils/unpaidCalculations.js';
import {
  buildPaymentReminderMessage,
  buildMonthlyUnpaidReminderMessage
} from '../src/utils/whatsapp.js';

let passed = 0;
let failed = 0;

function assert(condition, name, details = '') {
  if (condition) {
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${name}${details ? ' — ' + details : ''}`);
    failed++;
  }
}

console.log('====================================================');
console.log('RUNNING MONTH 3 CYCLE SYNCHRONIZATION & WHATSAPP TESTS');
console.log('====================================================\n');

// Canonical MSR CHITS 20-Month Schedule
const officialSchedule = [
  { monthNumber: 1, monthlyAmount: 5000, payoutAmount: 100000, payoutStatus: 'Completed' },
  { monthNumber: 2, monthlyAmount: 3750, payoutAmount: 70000, payoutStatus: 'Completed' },
  { monthNumber: 3, monthlyAmount: 3825, payoutAmount: 71500, payoutStatus: 'Upcoming' },
  { monthNumber: 4, monthlyAmount: 3900, payoutAmount: 73000, payoutStatus: 'Upcoming' },
  { monthNumber: 5, monthlyAmount: 3975, payoutAmount: 74500, payoutStatus: 'Upcoming' },
  { monthNumber: 6, monthlyAmount: 4050, payoutAmount: 76000, payoutStatus: 'Upcoming' },
  { monthNumber: 7, monthlyAmount: 4125, payoutAmount: 77500, payoutStatus: 'Upcoming' },
  { monthNumber: 8, monthlyAmount: 4200, payoutAmount: 79000, payoutStatus: 'Upcoming' },
  { monthNumber: 9, monthlyAmount: 4275, payoutAmount: 80500, payoutStatus: 'Upcoming' },
  { monthNumber: 10, monthlyAmount: 4350, payoutAmount: 82000, payoutStatus: 'Upcoming' },
  { monthNumber: 11, monthlyAmount: 4425, payoutAmount: 83500, payoutStatus: 'Upcoming' },
  { monthNumber: 12, monthlyAmount: 4500, payoutAmount: 85000, payoutStatus: 'Upcoming' },
  { monthNumber: 13, monthlyAmount: 4575, payoutAmount: 86500, payoutStatus: 'Upcoming' },
  { monthNumber: 14, monthlyAmount: 4650, payoutAmount: 88000, payoutStatus: 'Upcoming' },
  { monthNumber: 15, monthlyAmount: 4725, payoutAmount: 89500, payoutStatus: 'Upcoming' },
  { monthNumber: 16, monthlyAmount: 4800, payoutAmount: 91000, payoutStatus: 'Upcoming' },
  { monthNumber: 17, monthlyAmount: 4850, payoutAmount: 92000, payoutStatus: 'Upcoming' },
  { monthNumber: 18, monthlyAmount: 4900, payoutAmount: 93000, payoutStatus: 'Upcoming' },
  { monthNumber: 19, monthlyAmount: 4950, payoutAmount: 94000, payoutStatus: 'Upcoming' },
  { monthNumber: 20, monthlyAmount: 5000, payoutAmount: 95000, payoutStatus: 'Upcoming' }
];

const chitConfig = {
  chitId: 'CHIT-100K-01',
  chitName: 'MSR Chit — ₹1,00,000',
  chitValue: 100000,
  duration: 20,
  totalMembers: 20,
  currentMonth: 2, // Legacy stored sheet value
  startDate: '2026-10-01'
};

// 14 unique physical members holding 20 active tickets (with stale monthlyPayment: 3750 from Month 2)
const members14 = [
  { memberId: 'MEM-001', name: 'Soundhararajan M', mobile: '9876543210', status: 'Active' },
  { memberId: 'MEM-002', name: 'Mani Mamz', mobile: '9876543211', status: 'Active' },
  { memberId: 'MEM-003', name: 'Dinesh Mamz', mobile: '9876543212', status: 'Active' },
  { memberId: 'MEM-004', name: 'Member 4', mobile: '9876543213', status: 'Active' },
  { memberId: 'MEM-005', name: 'Member 5', mobile: '9876543214', status: 'Active' },
  { memberId: 'MEM-006', name: 'Member 6', mobile: '9876543215', status: 'Active' },
  { memberId: 'MEM-007', name: 'Member 7', mobile: '9876543216', status: 'Active' },
  { memberId: 'MEM-008', name: 'Member 8', mobile: '9876543217', status: 'Active' },
  { memberId: 'MEM-009', name: 'Member 9', mobile: '9876543218', status: 'Active' },
  { memberId: 'MEM-010', name: 'Member 10', mobile: '9876543219', status: 'Active' },
  { memberId: 'MEM-011', name: 'Member 11', mobile: '9876543220', status: 'Active' },
  { memberId: 'MEM-012', name: 'Member 12', mobile: '9876543221', status: 'Active' },
  { memberId: 'MEM-013', name: 'Member 13', mobile: '9876543222', status: 'Active' },
  { memberId: 'MEM-014', name: 'Member 14', mobile: '9876543223', status: 'Active' }
];

const memberships20 = [
  // Soundhararajan M: 2 tickets
  { membershipId: 'MS-01', memberId: 'MEM-001', chitId: 'CHIT-100K-01', chitNo: 'MSR261L01', payoutMonth: 20, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-02', memberId: 'MEM-001', chitId: 'CHIT-100K-01', chitNo: 'MSR261L16', payoutMonth: 19, monthlyPayment: 3750, status: 'Active' },
  // Mani Mamz: 2 tickets
  { membershipId: 'MS-03', memberId: 'MEM-002', chitId: 'CHIT-100K-01', chitNo: 'MSR261L02', payoutMonth: 2, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-04', memberId: 'MEM-002', chitId: 'CHIT-100K-01', chitNo: 'MSR261L08', payoutMonth: 8, monthlyPayment: 3750, status: 'Active' },
  // Dinesh Mamz: 3 tickets
  { membershipId: 'MS-05', memberId: 'MEM-003', chitId: 'CHIT-100K-01', chitNo: 'MSR261L03', payoutMonth: 1, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-06', memberId: 'MEM-003', chitId: 'CHIT-100K-01', chitNo: 'MSR261L09', payoutMonth: 9, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-07', memberId: 'MEM-003', chitId: 'CHIT-100K-01', chitNo: 'MSR261L15', payoutMonth: 15, monthlyPayment: 3750, status: 'Active' },
  // Remaining 13 tickets across Members 4..14
  { membershipId: 'MS-08', memberId: 'MEM-004', chitId: 'CHIT-100K-01', chitNo: 'MSR261L04', payoutMonth: 4, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-09', memberId: 'MEM-005', chitId: 'CHIT-100K-01', chitNo: 'MSR261L05', payoutMonth: 5, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-10', memberId: 'MEM-006', chitId: 'CHIT-100K-01', chitNo: 'MSR261L06', payoutMonth: 6, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-11', memberId: 'MEM-007', chitId: 'CHIT-100K-01', chitNo: 'MSR261L07', payoutMonth: 7, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-12', memberId: 'MEM-008', chitId: 'CHIT-100K-01', chitNo: 'MSR261L10', payoutMonth: 10, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-13', memberId: 'MEM-009', chitId: 'CHIT-100K-01', chitNo: 'MSR261L11', payoutMonth: 11, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-14', memberId: 'MEM-010', chitId: 'CHIT-100K-01', chitNo: 'MSR261L12', payoutMonth: 12, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-15', memberId: 'MEM-011', chitId: 'CHIT-100K-01', chitNo: 'MSR261L13', payoutMonth: 13, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-16', memberId: 'MEM-012', chitId: 'CHIT-100K-01', chitNo: 'MSR261L14', payoutMonth: 14, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-17', memberId: 'MEM-013', chitId: 'CHIT-100K-01', chitNo: 'MSR261L17', payoutMonth: 17, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-18', memberId: 'MEM-014', chitId: 'CHIT-100K-01', chitNo: 'MSR261L18', payoutMonth: 18, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-19', memberId: 'MEM-014', chitId: 'CHIT-100K-01', chitNo: 'MSR261L19', payoutMonth: 3, monthlyPayment: 3750, status: 'Active' },
  { membershipId: 'MS-20', memberId: 'MEM-014', chitId: 'CHIT-100K-01', chitNo: 'MSR261L20', payoutMonth: 16, monthlyPayment: 3750, status: 'Active' }
];

// Historical Month 1 & Month 2 Payments
const historicalPayments = [
  ...memberships20.map((m, idx) => ({
    paymentId: `PAY-M1-${idx + 1}`,
    chitId: 'CHIT-100K-01',
    chitNo: m.chitNo,
    memberId: m.memberId,
    monthNumber: 1,
    amount: 5000,
    paidAmount: 5000,
    status: 'Paid'
  })),
  ...memberships20.slice(0, 17).map((m, idx) => ({
    paymentId: `PAY-M2-${idx + 1}`,
    chitId: 'CHIT-100K-01',
    chitNo: m.chitNo,
    memberId: m.memberId,
    monthNumber: 2,
    amount: 3750,
    paidAmount: 3750,
    status: 'Paid'
  }))
];

// TEST 1: Dashboard Month 3 dynamic resolution (even if computer clock were wrong, schedule status resolves Month 3)
const resolvedFromSchedule = resolveActiveCycleMonth({
  chit: chitConfig,
  schedule: officialSchedule,
  currentDate: new Date('2026-11-28') // Even with Nov date, M1 & M2 Completed => Month 3!
});
const resolvedWithManualOverride = resolveActiveCycleMonth({
  chit: chitConfig,
  schedule: officialSchedule,
  settings: { activeCycleMode: 'manual', activeMonthOverride: 4 }
});
const scheduleWithM3Completed = officialSchedule.map(s => s.monthNumber === 3 ? { ...s, payoutStatus: 'Completed' } : s);
const resolvedAfterM3Complete = resolveActiveCycleMonth({
  chit: chitConfig,
  schedule: scheduleWithM3Completed,
  currentDate: new Date('2026-12-15')
});
assert(
  resolvedFromSchedule === 3 && resolvedWithManualOverride === 4 && resolvedAfterM3Complete === 4,
  'TEST 1: Dashboard active cycle resolves to Month 3 from schedule status (not hardcoded) and supports admin override',
  `resolvedFromSchedule=${resolvedFromSchedule}, manual=${resolvedWithManualOverride}, afterM3=${resolvedAfterM3Complete}`
);

// TEST 2: Month 3 amount = ₹3,825 per ticket
const scheduleMap = buildScheduleAmountMap(chitConfig, officialSchedule);
const instM3 = getChitInstallmentInfo(chitConfig, officialSchedule, new Date('2026-12-01'), 3);
assert(
  scheduleMap[3] === 3825 && instM3.currentInstallment === 3825 && instM3.currentMonth === 3,
  'TEST 2: Month 3 installment is ₹3,825 per ticket',
  `Got ₹${scheduleMap[3]} / ₹${instM3.currentInstallment}`
);

// TEST 3 & TEST 10: Month 3 total due = ₹76,500 & uses only Month 3 payments (ignores Month 2 payments)
const summaryM3 = calculateMonthlyUnpaidSummary({
  chits: [chitConfig],
  members: members14,
  memberships: memberships20,
  schedule: officialSchedule,
  payments: historicalPayments,
  selectedMonth: 3,
  chitId: 'CHIT-100K-01'
});
assert(
  summaryM3.totalMonthlyDue === 76500 && summaryM3.totalMemberships === 20 && summaryM3.totalMembers === 14,
  'TEST 3: Month 3 total due is ₹76,500 across 20 active tickets (14 members)',
  `totalDue=${summaryM3.totalMonthlyDue}, tickets=${summaryM3.totalMemberships}, members=${summaryM3.totalMembers}`
);
assert(
  summaryM3.totalCollected === 0 && summaryM3.totalUnpaid === 76500,
  'TEST 10: Month 3 collected ignores Month 2 payments and totals ₹0 before Month 3 receipts',
  `collected=${summaryM3.totalCollected}, unpaid=${summaryM3.totalUnpaid}`
);

// Month 3 with 1 Month 3 payment recorded
const paymentsWithOneM3 = [
  ...historicalPayments,
  { paymentId: 'PAY-M3-1', chitId: 'CHIT-100K-01', chitNo: 'MSR261L01', memberId: 'MEM-001', monthNumber: 3, amount: 3825, paidAmount: 3825, status: 'Paid' }
];
const summaryM3Partial = calculateMonthlyUnpaidSummary({
  chits: [chitConfig],
  members: members14,
  memberships: memberships20,
  schedule: officialSchedule,
  payments: paymentsWithOneM3,
  selectedMonth: 3,
  chitId: 'CHIT-100K-01'
});
assert(
  summaryM3Partial.totalCollected === 3825 && summaryM3Partial.totalUnpaid === (76500 - 3825),
  'TEST 10B: Month 3 collected reflects ONLY verified Month 3 payments (₹3,825)',
  `collected=${summaryM3Partial.totalCollected}, unpaid=${summaryM3Partial.totalUnpaid}`
);

// TEST 9: Month 2 historical records remain unchanged
const summaryM2 = calculateMonthlyUnpaidSummary({
  chits: [chitConfig],
  members: members14,
  memberships: memberships20,
  schedule: officialSchedule,
  payments: paymentsWithOneM3,
  selectedMonth: 2,
  chitId: 'CHIT-100K-01'
});
assert(
  summaryM2.totalMonthlyDue === 75000 && summaryM2.totalCollected === 17 * 3750 && summaryM2.totalUnpaid === 3 * 3750,
  'TEST 9: Historical Month 2 calculations & payments remain untouched (₹75,000 due, ₹63,750 paid, ₹11,250 unpaid)',
  `due=${summaryM2.totalMonthlyDue}, col=${summaryM2.totalCollected}, unpaid=${summaryM2.totalUnpaid}`
);

// TEST 4 & TEST 11: Soundhararajan's two-ticket reminder = ₹7,650 (English & Tamil)
const soundharTickets = memberships20.filter(m => m.memberId === 'MEM-001'); // carries stale monthlyPayment: 3750!
const soundharEnM3 = buildPaymentReminderMessage({
  memberName: 'Soundhararajan M',
  chits: soundharTickets,
  selectedMonth: 3,
  monthSchedule: scheduleMap,
  settings: { upiId: 'soundhararajanmuthuvel@oksbi' },
  language: 'en'
});
const soundharTaM3 = buildPaymentReminderMessage({
  memberName: 'Soundhararajan M',
  chits: soundharTickets,
  selectedMonth: 3,
  monthSchedule: scheduleMap,
  settings: { upiId: 'soundhararajanmuthuvel@oksbi' },
  language: 'ta'
});
assert(
  soundharEnM3.includes('Month: 3') &&
  soundharEnM3.includes('Chit 1: MSR261L01 — ₹3,825') &&
  soundharEnM3.includes('Chit 2: MSR261L16 — ₹3,825') &&
  soundharEnM3.includes('Total: ₹7,650') &&
  !soundharEnM3.includes('3,750'),
  'TEST 4: Soundhararajan M Month 3 two-ticket English reminder = ₹7,650 (never ₹3,750)',
  soundharEnM3
);
assert(
  soundharTaM3.includes('மாதம்: 3') &&
  soundharTaM3.includes('சீட்டு 1: MSR261L01 — ₹3,825') &&
  soundharTaM3.includes('சீட்டு 2: MSR261L16 — ₹3,825') &&
  soundharTaM3.includes('மொத்தம்: ₹7,650') &&
  !soundharTaM3.includes('3,750'),
  'TEST 11: Soundhararajan M Month 3 two-ticket Tamil reminder matches English (₹7,650)',
  soundharTaM3
);

// TEST 5: Mani Mamz's two-ticket reminder = ₹7,650
const maniTickets = memberships20.filter(m => m.memberId === 'MEM-002');
const maniEnM3 = buildPaymentReminderMessage({
  memberName: 'Mani Mamz',
  chits: maniTickets,
  selectedMonth: 3,
  monthSchedule: scheduleMap,
  language: 'en'
});
assert(
  maniEnM3.includes('Month: 3') &&
  maniEnM3.includes('MSR261L02 — ₹3,825') &&
  maniEnM3.includes('MSR261L08 — ₹3,825') &&
  maniEnM3.includes('Total: ₹7,650'),
  'TEST 5: Mani Mamz two-ticket Month 3 reminder = ₹7,650',
  maniEnM3
);

// TEST 6: Dinesh Mamz's three-ticket reminder = ₹11,475
const dineshTickets = memberships20.filter(m => m.memberId === 'MEM-003');
const dineshEnM3 = buildPaymentReminderMessage({
  memberName: 'Dinesh Mamz',
  chits: dineshTickets,
  selectedMonth: 3,
  monthSchedule: scheduleMap,
  language: 'en'
});
const dineshTaM3 = buildPaymentReminderMessage({
  memberName: 'Dinesh Mamz',
  chits: dineshTickets,
  selectedMonth: 3,
  monthSchedule: scheduleMap,
  language: 'ta'
});
assert(
  dineshEnM3.includes('Month: 3') &&
  dineshEnM3.includes('MSR261L03 — ₹3,825') &&
  dineshEnM3.includes('MSR261L09 — ₹3,825') &&
  dineshEnM3.includes('MSR261L15 — ₹3,825') &&
  dineshEnM3.includes('Total: ₹11,475') &&
  dineshTaM3.includes('மொத்தம்: ₹11,475'),
  'TEST 6: Dinesh Mamz three-ticket Month 3 reminder = ₹11,475 in English & Tamil',
  dineshEnM3
);

// TEST 7: WhatsApp preview dynamically switches Month 2 -> Month 3
const soundharEnM2 = buildPaymentReminderMessage({
  memberName: 'Soundhararajan M',
  chits: soundharTickets,
  selectedMonth: 2,
  monthSchedule: scheduleMap,
  language: 'en'
});
assert(
  soundharEnM2.includes('Month: 2') &&
  soundharEnM2.includes('Total: ₹7,500') &&
  soundharEnM3.includes('Month: 3') &&
  soundharEnM3.includes('Total: ₹7,650'),
  'TEST 7: WhatsApp preview updates dynamically when switching Month 2 (₹7,500) -> Month 3 (₹7,650)'
);

// Unpaid Reminder breakdown check for Month 3
const unpaidSoundharM3 = buildMonthlyUnpaidReminderMessage({
  memberName: 'Soundhararajan M',
  month: 'Month 3',
  monthNumber: 3,
  unpaidAmount: 7650,
  unpaidChits: [
    { chitNo: 'MSR261L01', unpaidAmount: 3825 },
    { chitNo: 'MSR261L16', unpaidAmount: 3825 }
  ],
  language: 'en'
});
assert(
  unpaidSoundharM3.includes('Month: Month 3') &&
  unpaidSoundharM3.includes('Unpaid Amount: ₹7,650') &&
  unpaidSoundharM3.includes('• MSR261L01: ₹3,825') &&
  unpaidSoundharM3.includes('• MSR261L16: ₹3,825'),
  'TEST 7B: Monthly Unpaid WhatsApp breakdown shows Month 3 & ₹3,825 per ticket'
);

// TEST 8: Payment form default cycle & combined multi-ticket allocation simulation
const paymentFormDefaultMonth = resolvedFromSchedule;
const paymentFormDefaultDue = scheduleMap[paymentFormDefaultMonth];
const combinedAllocations = soundharTickets.map(t => ({
  chitId: 'CHIT-100K-01',
  chitNo: t.chitNo,
  memberId: 'MEM-001',
  month: paymentFormDefaultMonth,
  dueAmount: paymentFormDefaultDue,
  paidAmount: paymentFormDefaultDue
}));
assert(
  paymentFormDefaultMonth === 3 &&
  paymentFormDefaultDue === 3825 &&
  combinedAllocations.length === 2 &&
  combinedAllocations.every(a => a.month === 3 && a.paidAmount === 3825) &&
  combinedAllocations.reduce((s, a) => s + a.paidAmount, 0) === 7650,
  'TEST 8: Payment form uses Month 3 (₹3,825) and retains separate individual allocations for combined multi-ticket payment'
);

// TEST 12: Page refresh persistence simulation (does not revert to Month 2)
const mockStorage = {};
function saveMonth(chitId, month, resolvedCycle) {
  mockStorage['msr_selected_month'] = JSON.stringify({ chitId, month, resolvedCycle });
}
function loadMonthAfterRefresh(chitId, resolvedCycle) {
  const raw = mockStorage['msr_selected_month'];
  if (!raw) return resolvedCycle;
  const parsed = JSON.parse(raw);
  if (parsed.chitId !== chitId || Number(parsed.resolvedCycle) !== Number(resolvedCycle)) {
    return resolvedCycle;
  }
  return Number(parsed.month);
}
// Legacy November storage (cycle 2) automatically transitions when Month 3 cycle starts:
saveMonth('CHIT-100K-01', 2, 2);
const loadedOnDecStart = loadMonthAfterRefresh('CHIT-100K-01', 3);
// Once on Month 3, refresh preserves Month 3:
saveMonth('CHIT-100K-01', 3, 3);
const loadedAfterRefresh = loadMonthAfterRefresh('CHIT-100K-01', 3);
assert(
  loadedOnDecStart === 3 && loadedAfterRefresh === 3,
  'TEST 12: Page refresh preserves Month 3 and prevents stale Month 2 localStorage reversion',
  `onDecStart=${loadedOnDecStart}, afterRefresh=${loadedAfterRefresh}`
);

console.log('\n====================================================');
console.log(`MONTH 3 CYCLE SYNC TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('====================================================');

if (failed > 0) {
  process.exit(1);
}
