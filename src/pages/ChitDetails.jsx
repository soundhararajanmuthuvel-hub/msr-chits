import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  Send,
  Users,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  Edit3,
  UserPlus,
  PlayCircle,
  Trash2,
  DollarSign,
  IndianRupee
} from 'lucide-react';
import { api } from '../services/api';
import { formatINR } from '../utils/currency';
import StatCard from '../components/common/StatCard';
import ChitTimeline from '../components/chits/ChitTimeline';
import ChitSchedule from '../components/chits/ChitSchedule';
import AssignChitModal from '../components/chits/AssignChitModal';
import EditPayoutModal from '../components/chits/EditPayoutModal';
import EditMonthlyChitModal from '../components/chits/EditMonthlyChitModal';
import EditDividendModal from '../components/chits/EditDividendModal';
import PayoutForm from '../components/payouts/PayoutForm';
import ChitForm from '../components/chits/ChitForm';
import AddMemberToChitModal from '../components/chits/AddMemberToChitModal';
import PreLaunchValidationModal from '../components/chits/PreLaunchValidationModal';
import LoadingState from '../components/common/LoadingState';
import { useChit } from '../context/ChitContext';
import { getChitCapacityStats, getChitLifecycleStatus, getDefaultPayoutForMonth } from '../utils/chitCalculations';
import { generateChitNumber } from '../utils/chitNumber';
import { buildWelcomeMessage, generateWhatsAppUrl } from '../utils/whatsapp';
import { calculateMonthlyCashFlow } from '../utils/cashFlowCalculations';

export const ChitDetails = () => {
  const { chitId } = useParams();
  const navigate = useNavigate();
  const { selectedMonth, resolvedActiveMonth, setIsRecordPaymentOpen, showToast, dataVersion, invalidateData } = useChit();

  const [data, setData] = useState(null);
  const [members, setMembers] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modals for this page
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [selectedScheduleItem, setSelectedScheduleItem] = useState(null);
  const [isEditPayoutOpen, setIsEditPayoutOpen] = useState(false);
  const [payoutToEdit, setPayoutToEdit] = useState(null);
  const [isEditMonthlyOpen, setIsEditMonthlyOpen] = useState(false);
  const [monthlyItemToEdit, setMonthlyItemToEdit] = useState(null);
  const [isEditDividendOpen, setIsEditDividendOpen] = useState(false);
  const [dividendItemToEdit, setDividendItemToEdit] = useState(null);
  const [isPayoutOpen, setIsPayoutOpen] = useState(false);
  const [selectedPayoutMonth, setSelectedPayoutMonth] = useState(2);
  const [isAddMemberToChitOpen, setIsAddMemberToChitOpen] = useState(false);
  const [selectedSlotForEnroll, setSelectedSlotForEnroll] = useState(null);
  const [isValidationOpen, setIsValidationOpen] = useState(false);

  const loadChitDetails = async () => {
    setLoading(true);
    try {
      const [res, mems, mShips, pOuts, pMents] = await Promise.all([
        api.getChit(chitId || 'CHIT-100K-01'),
        api.getMembers(),
        api.getMemberships({ chitId: chitId || 'CHIT-100K-01' }),
        api.getPayouts(),
        api.getPayments()
      ]);
      setData(res);
      setMembers(mems || []);
      setMemberships((mShips || []).filter(m => String(m.chitId) === String(chitId || 'CHIT-100K-01')));
      setPayouts(pOuts || []);
      setPayments(pMents || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChitDetails();
  }, [chitId, dataVersion]);

  const chit = data?.chit;
  const schedule = data?.schedule || [];
  const summary = data?.summary || {};

  const duration = Number(chit?.duration || chit?.durationMonths || summary?.totalMonths || 20);
  const multiple = Number(chit?.multiple) || 1;
  const dividend = Number(chit?.dividend) || 0;

  // Enriched schedule with independent payouts per month
  const enrichedSchedule = useMemo(() => {
    return schedule.map(item => {
      const monthNum = Number(item.month || item.monthNumber);
      const matchingPayouts = (payouts || []).filter(
        p => Number(p.month || p.monthNumber) === monthNum &&
        (!p.chitId || String(p.chitId) === String(chit?.chitId || 'CHIT-100K-01'))
      );
      return {
        ...item,
        payouts: matchingPayouts.length > 0 ? matchingPayouts : (item.payouts || [])
      };
    });
  }, [schedule, payouts, chit]);

  // Capacity stats - unconditional hook at top level
  const capacityStats = useMemo(() => {
    if (!chit) {
      return {
        requiredMembers: 20,
        joinedMembers: 0,
        remainingSlots: 20,
        fillPercentage: 0,
        status: 'Upcoming',
        isFull: false
      };
    }
    return getChitCapacityStats(chit, memberships);
  }, [chit, memberships]);

  // Cash flow and liquidity tracking per month
  const cashFlowData = useMemo(() => {
    return calculateMonthlyCashFlow({
      payments,
      payouts,
      schedule,
      chit,
      maxMonths: duration
    });
  }, [payments, payouts, schedule, chit, duration]);

  // Payout Month Map - unconditional hook at top level
  const payoutMonthMap = useMemo(() => {
    const map = {};
    (memberships || []).forEach(m => {
      const pMonth = Number(m.payoutMonth);
      if (pMonth) {
        if (!map[pMonth]) map[pMonth] = [];
        const memObj = (members || []).find(mem => String(mem.memberId) === String(m.memberId));
        map[pMonth].push({
          ...m,
          memberName: memObj ? memObj.name : (m.memberName || 'Member')
        });
      }
    });
    return map;
  }, [memberships, members]);

  const handleOpenAssign = (schItem) => {
    setSelectedScheduleItem(schItem);
    setIsAssignOpen(true);
  };

  const handleOpenEditPayout = (schItem) => {
    setPayoutToEdit(schItem);
    setIsEditPayoutOpen(true);
  };

  const handleOpenEditMonthly = (schItem) => {
    setMonthlyItemToEdit(schItem);
    setIsEditMonthlyOpen(true);
  };

  const handleOpenEditDividend = (schItem) => {
    setDividendItemToEdit(schItem);
    setIsEditDividendOpen(true);
  };

  const handleOpenPayout = (schItem) => {
    setSelectedPayoutMonth(schItem.month);
    setIsPayoutOpen(true);
  };

  if (loading || !data) {
    return <LoadingState message="Loading Chit Details & Master Schedule..." />;
  }

  if (!chit) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-[#DCE8E0] shadow-sm text-center max-w-xl mx-auto my-12 space-y-4">
        <h3 className="text-lg font-bold text-[#003524]">Chit Scheme Not Found</h3>
        <p className="text-xs text-[#5B7065]">
          The requested chit scheme was not found in your Google Sheets database.
        </p>
        <button
          type="button"
          onClick={() => navigate('/chits')}
          className="px-5 py-2 bg-[#003524] hover:bg-[#174D38] text-white text-xs font-bold rounded-xl"
        >
          Back to Chits List
        </button>
      </div>
    );
  }

  const handleSendWhatsAppWelcome = (membership) => {
    const memObj = members.find(mem => String(mem.memberId) === String(membership.memberId));
    const phone = memObj ? memObj.mobile : membership.phone;
    const name = memObj ? memObj.name : membership.memberName;

    const msg = buildWelcomeMessage({
      memberName: name,
      chits: [
        {
          chitNo: membership.chitNo,
          chitValue: chit.chitValue || chit.totalAmount,
          durationMonths: duration,
          monthlyPayment: membership.monthlyPayment || chit.monthlyContribution || chit.monthlyAmount,
          payoutMonth: membership.payoutMonth
        }
      ]
    });

    const url = generateWhatsAppUrl(phone, msg);
    if (url) {
      window.open(url, '_blank');
      api.logWhatsAppMessage({
        memberId: membership.memberId,
        memberName: name,
        phone,
        messageType: 'Welcome',
        chitNo: membership.chitNo,
        message: msg,
        status: 'Opened'
      });
      showToast('Opened WhatsApp welcome chat!', 'success');
    } else {
      showToast('Valid phone number not found for member', 'error');
    }
  };

  const handleDeleteMembership = async (membershipId, chitNo) => {
    if (!window.confirm(`Are you sure you want to cancel assignment for Chit ${chitNo}? Permanent Chit No and historical records are preserved.`)) {
      return;
    }
    try {
      await api.cancelMembership(membershipId);
      showToast(`Membership ${chitNo} cancelled safely (history preserved)`, 'success');
      invalidateData(['memberships', 'schedule', 'chits', 'dashboard', 'unpaid']);
      loadChitDetails();
    } catch (err) {
      showToast(err.message || 'Failed to cancel membership', 'error');
    }
  };

  const activeCycleNum = Number(selectedMonth || resolvedActiveMonth || summary.currentMonth || chit.currentMonth || 1);
  const activeSchRow = schedule.find(s => Number(s.month || s.monthNumber) === activeCycleNum) || {};
  const activeMonthPayoutAmt = Number(activeSchRow.payoutAmount || summary.currentMonthPayout || 0);
  const activeMonthBeneficiary = activeSchRow.assignedMemberName || activeSchRow.memberName || 'Not Assigned';

  return (
    <div className="space-y-6">
      {/* Top Header with Back Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#DCE8E0] shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/chits')}
            className="p-2 text-[#003524] hover:bg-[#F0FCF4] rounded-xl border border-[#DCE8E0] transition-colors"
            title="Back to Chits List"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#003524] tracking-tight">
                {chit.chitName}
              </h2>
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                capacityStats.status === 'Active' ? 'text-emerald-800 bg-emerald-100' :
                capacityStats.status === 'Full' ? 'text-amber-900 bg-amber-100 border border-amber-300' :
                capacityStats.status === 'Filling' ? 'text-sky-800 bg-sky-100' :
                'text-purple-800 bg-purple-100'
              }`}>
                {capacityStats.status} Scheme
              </span>
            </div>
            <p className="text-xs text-[#5B7065] mt-0.5">
              {duration}-Month Schedule • Multiple: {multiple}× • Dividend: {formatINR(dividend)} • Total Chit Value: {formatINR(chit.chitValue || chit.totalAmount)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsEditOpen(true)}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-[#003524] text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center gap-1.5"
            title="Edit Chit Parameters & Recalculate"
          >
            <Edit3 className="w-4 h-4 text-[#174D38]" />
            <span>Edit Plan</span>
          </button>
          <button
            type="button"
            onClick={() => setIsRecordPaymentOpen(true)}
            className="px-4 py-2 bg-[#003524] hover:bg-[#174D38] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
          >
            <CreditCard className="w-4 h-4 text-[#C9A227]" />
            <span>Record Payment</span>
          </button>
        </div>
      </div>

      {/* 5 TOP SUMMARY STAT CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <StatCard
          title="Chit Value"
          value={formatINR(chit.chitValue || chit.totalAmount || summary.chitValue)}
          subtitle={`${duration} Months Scheme`}
          icon={Layers}
          accentColor="primary"
        />

        <StatCard
          title="Current Month"
          value={`Month ${activeCycleNum} / ${duration}`}
          subtitle="In Progress"
          icon={Calendar}
          accentColor="gold"
        />

        <StatCard
          title="Total Collected"
          value={formatINR(summary.totalCollected)}
          subtitle="From all members"
          icon={CreditCard}
          accentColor="emerald"
        />

        <StatCard
          title="Current Pending"
          value={formatINR(summary.totalPending)}
          subtitle={`Month ${activeCycleNum} installments`}
          icon={AlertCircle}
          accentColor="blue"
        />

        <StatCard
          title={`Month ${activeCycleNum} Payout`}
          value={formatINR(activeMonthPayoutAmt)}
          subtitle={activeMonthBeneficiary}
          icon={Send}
          accentColor="gold"
        />
      </div>

      {/* 20-MONTH PROGRESS TIMELINE */}
      <ChitTimeline
        schedule={schedule}
        currentMonth={activeCycleNum}
        onSelectMonth={(m) => {
          const item = schedule.find(s => s.month === m);
          if (item) handleOpenAssign(item);
        }}
      />

      {/* UPCOMING & ENROLLMENT CAPACITY BANNER (Sections 49, 53, 55, 57) */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#DCE8E0] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EAF2EC]">
          <div>
            <div className="flex items-center gap-2">
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold uppercase ${
                capacityStats.status === 'Active' ? 'bg-emerald-100 text-emerald-800' :
                capacityStats.status === 'Full' ? 'bg-amber-100 text-amber-900 border border-amber-300' :
                capacityStats.status === 'Filling' ? 'bg-sky-100 text-sky-800' :
                capacityStats.status === 'Completed' ? 'bg-slate-100 text-slate-700' :
                'bg-purple-100 text-purple-800'
              }`}>
                {capacityStats.status}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[#003524]">
                Scheme Capacity & Pre-Launch Status
              </h3>
            </div>
            <p className="text-xs text-[#5B7065] mt-0.5">
              Required Members: <span className="font-bold text-[#003524]">{capacityStats.requiredMembers}</span> • Joined: <span className="font-bold text-[#003524]">{capacityStats.joinedMembers}</span> • Available Slots: <span className="font-bold text-amber-800">{capacityStats.remainingSlots}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            {capacityStats.status !== 'Active' && capacityStats.status !== 'Completed' && (
              <button
                type="button"
                onClick={() => setIsValidationOpen(true)}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                title="Review validation checklist and activate scheme"
              >
                <PlayCircle className="w-4 h-4 text-[#FED255]" />
                <span>Activate Scheme</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectedSlotForEnroll(null);
                setIsAddMemberToChitOpen(true);
              }}
              className="px-4 py-2 bg-[#003524] hover:bg-[#174D38] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4 text-[#C9A227]" />
              <span>Add Member</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-bold text-[#131E19]">
            <span>Member Enrollment Progress</span>
            <span className="text-[#003524]">
              {capacityStats.joinedMembers} / {capacityStats.requiredMembers} Members ({capacityStats.fillPercentage}%)
            </span>
          </div>
          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-[#DCE8E0]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                capacityStats.isFull ? 'bg-amber-500' : 'bg-gradient-to-r from-[#003524] to-[#174D38]'
              }`}
              style={{ width: `${capacityStats.fillPercentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* PAYOUT MONTH MAP (Sections 51 & 53) */}
      <div className="bg-white p-5 rounded-2xl border border-[#DCE8E0] shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#EAF2EC]">
          <div>
            <h4 className="text-sm sm:text-base font-bold text-[#003524] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#174D38]" />
              Payout Month Map ({duration} Months)
            </h4>
            <p className="text-xs text-[#5B7065] mt-0.5">
              Click an available slot to enroll a member, or view confirmed payout assignments.
            </p>
          </div>
          <span className="text-xs font-bold text-[#003524] bg-[#F0FCF4] px-2.5 py-1 rounded-lg border border-[#DCE8E0]">
            {Object.keys(payoutMonthMap).length} / {duration} Months Assigned
          </span>
        </div>

        {/* Responsive Grid of Months */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: duration }, (_, i) => i + 1).map((m) => {
            const totalChitVal = Number(chit?.chitValue || chit?.totalAmount || 100000);
            const defaultPayoutAmt = getDefaultPayoutForMonth(m, totalChitVal, duration, dividend);
            const schItem = (schedule || []).find(s => Number(s.month || s.monthNumber) === m);
            const assignedList = payoutMonthMap[m] || [];
            
            // Collect all matching payout records for this month
            const matchingPayouts = (payouts || []).filter(
              p => Number(p.month || p.monthNumber) === m &&
              (!p.chitId || String(p.chitId) === String(chitId || 'CHIT-100K-01'))
            );

            // Check if month has multiple payout records (e.g. Month 2 with CHIT_FUND and EXTRA_INVESTMENT)
            let monthPayoutRecords = [];
            if (matchingPayouts.length > 0) {
              monthPayoutRecords = matchingPayouts;
            } else if (schItem?.payouts && Array.isArray(schItem.payouts) && schItem.payouts.length > 0) {
              monthPayoutRecords = schItem.payouts;
            }

            const hasMultiplePayouts = monthPayoutRecords.length > 1;

            // Scheduled Payout amount configured for this month
            let scheduledPayoutAmt = defaultPayoutAmt;
            if (schItem?.scheduledPayoutAmount && Number(schItem.scheduledPayoutAmount) >= 10000) {
              scheduledPayoutAmt = Number(schItem.scheduledPayoutAmount);
            } else if (schItem?.payoutAmount && Number(schItem.payoutAmount) >= 10000) {
              scheduledPayoutAmt = Number(schItem.payoutAmount);
            }

            // Cash Flow entry for this month
            const cfMonth = cashFlowData?.months?.find(row => Number(row.monthNumber) === m) || cashFlowData?.months?.[m - 1];
            const totalCollection = cfMonth ? cfMonth.actualCollected : (m === 1 ? 100000 : (m === 2 ? 75000 : 0));

            // Filter confirmed/completed payouts strictly (never treat scheduled/assigned as actual payment)
            const completedPayouts = monthPayoutRecords.filter(p => {
              const st = String(p.status || '').toLowerCase();
              if (st === 'completed' || st === 'paid') return true;
              if (st === 'scheduled' || st === 'pending' || st === 'upcoming' || st === 'assigned') return false;
              return Number(p.actualAmount) > 0;
            });

            // Actual amount paid out (only confirmed/completed count)
            let totalActualPaid = completedPayouts.reduce(
              (sum, p) => sum + (Number(p.actualAmount !== undefined ? p.actualAmount : (p.amount || p.payoutAmount)) || 0),
              0
            );
            if (totalActualPaid === 0 && schItem?.actualPayoutAmount > 0 && String(schItem?.payoutStatus).toLowerCase() === 'completed') {
              totalActualPaid = Number(schItem.actualPayoutAmount);
            }
            if (totalActualPaid === 0 && m === 1 && (chit?.status === 'Active' || chit?.status === 'Completed')) {
              totalActualPaid = scheduledPayoutAmt;
            }

            // Determine assignment information
            const isAssigned = assignedList.length > 0 || (schItem?.assignedMemberName && schItem.assignedMemberName !== 'Not Assigned') || monthPayoutRecords.length > 0;
            
            const primaryMemberName = monthPayoutRecords.length > 0
              ? monthPayoutRecords.map(p => p.memberName).filter(Boolean).join(', ')
              : (assignedList.length > 0
                ? assignedList.map(a => a.memberName).join(', ')
                : (schItem?.assignedMemberName && schItem.assignedMemberName !== 'Not Assigned')
                ? schItem.assignedMemberName
                : (m === 1 ? 'Dinesh Mama' : (m === 2 ? 'Mani Mama' : 'Not Assigned')));

            const primaryChitNo = monthPayoutRecords.length > 0
              ? monthPayoutRecords.map(p => p.chitNo).filter(Boolean).join(', ') || (schItem?.chitNo || generateChitNumber({ year: 2026, chitValue: totalChitVal, sequenceNumber: m }))
              : (assignedList.length > 0
                ? assignedList.map(a => a.chitNo).join(', ')
                : (schItem?.chitNo || generateChitNumber({ year: 2026, chitValue: totalChitVal, sequenceNumber: m })));

            // Determine month lifecycle / payout status
            const hasCompletedPayout = totalActualPaid > 0 ||
              completedPayouts.length > 0 ||
              String(schItem?.payoutStatus).toLowerCase() === 'completed' ||
              (m === 1 && (chit?.status === 'Active' || chit?.status === 'Completed'));

            const isCompleted = hasCompletedPayout;
            const statusText = isCompleted ? 'Completed' : (isAssigned ? 'Assigned' : 'Available');

            // Cash Remaining Before Other Expenses = Total Collection - Actual Paid
            const cashRemaining = cfMonth ? cfMonth.cashRemainingBeforeExpenses : (totalCollection - totalActualPaid);

            // Determine funding source label
            let fundingSourceLabel = 'CHIT FUND';
            if (monthPayoutRecords.length > 0) {
              const hasExtra = monthPayoutRecords.some(p => String(p.fundingSource || '').toUpperCase().includes('EXTRA'));
              const hasChit = monthPayoutRecords.some(p => !String(p.fundingSource || '').toUpperCase().includes('EXTRA'));
              if (hasExtra && hasChit) {
                fundingSourceLabel = 'CHIT FUND + EXTRA INVESTMENT';
              } else if (hasExtra) {
                fundingSourceLabel = 'EXTRA INVESTMENT';
              } else {
                fundingSourceLabel = 'CHIT FUND';
              }
            } else if (m === 1) {
              fundingSourceLabel = 'ORGANIZER NIL';
            }

            return (
              <div
                key={m}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                  isCompleted
                    ? 'bg-[#F0FCF4] border-emerald-300 shadow-xs'
                    : isAssigned
                    ? 'bg-[#F8FAF9] border-emerald-200/90 shadow-xs'
                    : 'bg-white border-dashed border-[#DCE8E0] hover:border-[#003524] hover:bg-slate-50'
                }`}
              >
                {/* Header: Month & Status Badge */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-extrabold font-mono text-[#003524]">
                      Month {m} {m === 1 ? '(Organizer NIL)' : ''}
                    </span>
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase tracking-wide border ${
                      isCompleted
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                        : isAssigned
                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                        : 'bg-slate-100 text-[#5B7065] border-slate-200'
                    }`}>
                      {statusText}
                    </span>
                  </div>

                  {/* Financial Metrics Display (Total Collection, Scheduled Payout, Actual Paid, Cash Remaining) */}
                  <div className="p-2.5 bg-white rounded-lg border border-[#DCE8E0] mb-2.5 space-y-1.5 text-xs">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#5B7065]">
                        Total Collection:
                      </span>
                      <span className="text-xs font-bold text-[#131E19]">
                        {formatINR(totalCollection)}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#5B7065]">
                        Scheduled Payout:
                      </span>
                      <span className="text-xs font-bold text-[#131E19]">
                        {formatINR(scheduledPayoutAmt)}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between pt-1 border-t border-[#EAF2EC]">
                      <span className="text-[10px] uppercase font-extrabold tracking-wider text-emerald-800">
                        Actual Paid:
                      </span>
                      <span className="text-sm font-black text-[#003524]">
                        {isCompleted ? formatINR(totalActualPaid) : '—'}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between pt-1 border-t border-[#EAF2EC]">
                      <span className="text-[10px] uppercase font-extrabold tracking-wider text-slate-700">
                        Cash Remaining:
                      </span>
                      <span className={`text-xs font-extrabold ${cashRemaining >= 0 ? 'text-[#003524]' : 'text-rose-600'}`}>
                        {formatINR(cashRemaining)}
                      </span>
                    </div>

                    {/* Extra Investment / Multiple Payouts Breakdown */}
                    {hasMultiplePayouts && (
                      <div className="mt-1 pt-1.5 border-t border-[#EAF2EC] space-y-1">
                        {monthPayoutRecords.map((po, pIdx) => {
                          const isPoExtra = String(po.fundingSource || '').toUpperCase().includes('EXTRA');
                          return (
                            <div key={pIdx} className="text-[10px] flex items-center justify-between bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200/60">
                              <span className="font-medium text-slate-700 truncate max-w-[100px]">
                                • {po.memberName}
                              </span>
                              <div className="flex items-center gap-1">
                                <span className={`text-[8px] font-bold px-1 rounded ${isPoExtra ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                  {isPoExtra ? 'EXTRA' : 'CHIT'}
                                </span>
                                <span className="font-bold text-[#003524]">
                                  {formatINR(po.amount || po.actualAmount || po.payoutAmount)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Recipient, Funding Source, Status & Chit No Details */}
                  <div className="space-y-1 mb-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#5B7065]">Recipient:</span>
                      <span className="font-bold text-[#131E19] truncate max-w-[130px]" title={primaryMemberName}>
                        {primaryMemberName}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#5B7065]">Funding Source:</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase border ${
                        fundingSourceLabel.includes('EXTRA')
                          ? 'bg-purple-50 text-purple-900 border-purple-200'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      }`}>
                        {fundingSourceLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#5B7065]">Status:</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase border ${
                        isCompleted
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                          : isAssigned
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}>
                        {statusText}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#5B7065]">Chit No:</span>
                      <span className="font-mono text-[11px] font-bold text-[#174D38] bg-[#F0FCF4] px-1.5 py-0.2 rounded border border-emerald-200">
                        {primaryChitNo}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Action Buttons */}
                <div className="pt-2 border-t border-[#EAF2EC] flex items-center gap-1.5">
                  {isCompleted ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenEditPayout(schItem || {
                          month: m,
                          payoutAmount: scheduledPayoutAmt,
                          actualAmount: totalActualPaid,
                          memberName: primaryMemberName,
                          chitNo: primaryChitNo,
                          fundingSource: fundingSourceLabel
                        })}
                        className="flex-1 py-1 px-2 bg-white hover:bg-[#F0FCF4] text-[#174D38] border border-[#DCE8E0] text-[11px] font-bold rounded-lg transition-colors flex items-center justify-center gap-1 shadow-xs"
                        title={`View / Edit Month ${m} Payout`}
                      >
                        <Edit3 className="w-3 h-3 text-[#174D38]" />
                        <span>View Payout</span>
                      </button>

                      {assignedList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSendWhatsAppWelcome(assignedList[0])}
                          className="p-1.5 text-emerald-700 bg-white hover:bg-emerald-100 rounded-lg border border-[#DCE8E0] transition-colors shrink-0"
                          title="Send WhatsApp Welcome Click-to-Chat"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  ) : isAssigned ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenPayout(schItem || {
                          month: m,
                          payoutAmount: scheduledPayoutAmt,
                          memberName: primaryMemberName,
                          chitNo: primaryChitNo
                        })}
                        className="flex-1 py-1 px-2 bg-[#003524] hover:bg-[#174D38] text-white text-[11px] font-bold rounded-lg transition-colors flex items-center justify-center gap-1 shadow-xs"
                        title={`Record Month ${m} Payout`}
                      >
                        <DollarSign className="w-3 h-3" />
                        <span>Record Payout</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEditPayout(schItem || {
                          month: m,
                          payoutAmount: scheduledPayoutAmt,
                          memberName: primaryMemberName,
                          chitNo: primaryChitNo
                        })}
                        className="p-1.5 text-[#5B7065] hover:text-[#003524] bg-white hover:bg-slate-100 rounded-lg border border-[#DCE8E0] transition-colors shrink-0"
                        title={`Edit Month ${m} Scheduled Payout`}
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>

                      {assignedList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSendWhatsAppWelcome(assignedList[0])}
                          className="p-1.5 text-emerald-700 bg-white hover:bg-emerald-100 rounded-lg border border-[#DCE8E0] transition-colors shrink-0"
                          title="Send WhatsApp Welcome Click-to-Chat"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSlotForEnroll(m);
                          setIsAddMemberToChitOpen(true);
                        }}
                        className="flex-1 py-1.5 px-2 bg-[#003524] hover:bg-[#174D38] text-white text-[11px] font-bold rounded-lg transition-colors flex items-center justify-center gap-1 shadow-xs"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>Assign Member</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEditPayout(schItem || {
                          month: m,
                          payoutAmount: scheduledPayoutAmt,
                          memberName: 'Not Assigned',
                          chitNo: primaryChitNo
                        })}
                        className="p-1.5 text-[#5B7065] hover:text-[#003524] bg-white hover:bg-slate-100 rounded-lg border border-[#DCE8E0] transition-colors shrink-0"
                        title={`Edit Month ${m} Scheduled Payout`}
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* MEMBER / CHIT ASSIGNMENTS TABLE (Sections 50 & 53) */}
      <div className="bg-white p-5 rounded-2xl border border-[#DCE8E0] shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#EAF2EC]">
          <div>
            <h4 className="text-sm sm:text-base font-bold text-[#003524] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#174D38]" />
              Member & Chit Assignments ({memberships.length} Enrolled)
            </h4>
            <p className="text-xs text-[#5B7065] mt-0.5">
              Permanent Chit Numbers and assigned payout months for this group
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedSlotForEnroll(null);
              setIsAddMemberToChitOpen(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#003524] hover:bg-[#174D38] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#C9A227]" />
            <span>Enroll Member</span>
          </button>
        </div>

        {memberships.length === 0 ? (
          <div className="p-8 text-center bg-[#F0FCF4] rounded-xl border border-[#DCE8E0] space-y-3">
            <Users className="w-8 h-8 text-[#174D38] mx-auto opacity-70" />
            <h5 className="text-sm font-bold text-[#003524]">No Members Enrolled Yet</h5>
            <p className="text-xs text-[#5B7065] max-w-sm mx-auto">
              Start enrolling members into this chit scheme before the launch date.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedSlotForEnroll(null);
                setIsAddMemberToChitOpen(true);
              }}
              className="px-4 py-2 bg-[#003524] hover:bg-[#174D38] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
            >
              Add First Member
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#DCE8E0]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#003524] text-white text-[11px] uppercase font-bold">
                <tr>
                  <th className="py-2.5 px-3">Chit No</th>
                  <th className="py-2.5 px-3">Member Name</th>
                  <th className="py-2.5 px-3">Mobile</th>
                  <th className="py-2.5 px-3">Payout Month</th>
                  <th className="py-2.5 px-3">Monthly Due</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF2EC] bg-white">
                {memberships.map((m) => {
                  const memObj = members.find(mem => String(mem.memberId) === String(m.memberId));
                  const memberName = memObj ? memObj.name : (m.memberName || 'Member');
                  const memberMobile = memObj ? memObj.mobile : '';

                  return (
                    <tr key={m.membershipId} className="hover:bg-[#F0FCF4]/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#003524]">
                        {m.chitNo}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#131E19]">
                        {memberName}
                      </td>
                      <td className="py-2.5 px-3 text-[#5B7065]">
                        {memberMobile || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#003524]">
                        Month {m.payoutMonth}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#003524]">
                        {formatINR(m.monthlyPayment || chit.monthlyContribution || chit.monthlyAmount || 0)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {m.status || 'Active'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSendWhatsAppWelcome({ ...m, memberName, phone: memberMobile })}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg border border-emerald-200 transition-colors"
                            title="Send WhatsApp Welcome Click-to-Chat"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMembership(m.membershipId, m.chitNo)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg border border-red-200 transition-colors"
                            title="Remove Membership"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MASTER SCHEDULE TABLE */}
      <ChitSchedule
        schedule={enrichedSchedule}
        currentMonth={activeCycleNum}
        onAssign={handleOpenAssign}
        onEditPayout={handleOpenEditPayout}
        onEditMonthlyChit={handleOpenEditMonthly}
        onEditDividend={handleOpenEditDividend}
        onPayout={handleOpenPayout}
      />

      {/* Edit Payout Modal */}
      <EditPayoutModal
        isOpen={isEditPayoutOpen}
        onClose={() => {
          setIsEditPayoutOpen(false);
          setPayoutToEdit(null);
        }}
        scheduleItem={payoutToEdit}
        chit={chit}
        onSuccess={loadChitDetails}
      />

      {/* Edit Monthly Chit Modal */}
      <EditMonthlyChitModal
        isOpen={isEditMonthlyOpen}
        onClose={() => {
          setIsEditMonthlyOpen(false);
          setMonthlyItemToEdit(null);
        }}
        scheduleItem={monthlyItemToEdit}
        chit={chit}
        onSuccess={loadChitDetails}
      />

      {/* Edit Dividend Modal */}
      <EditDividendModal
        isOpen={isEditDividendOpen}
        onClose={() => {
          setIsEditDividendOpen(false);
          setDividendItemToEdit(null);
        }}
        scheduleItem={dividendItemToEdit}
        chit={chit}
        onSuccess={loadChitDetails}
      />

      {/* Assign Chit Modal */}
      <AssignChitModal
        isOpen={isAssignOpen}
        onClose={() => {
          setIsAssignOpen(false);
          setSelectedScheduleItem(null);
        }}
        initialMonth={selectedScheduleItem?.month}
        initialMemberName={selectedScheduleItem?.assignedMemberName}
        prefilledMemberId={selectedScheduleItem?.assignedMemberId}
        onSuccess={loadChitDetails}
      />

      {/* Record Payout Form Modal */}
      <PayoutForm
        isOpen={isPayoutOpen}
        onClose={() => setIsPayoutOpen(false)}
        prefilledMonth={selectedPayoutMonth}
        onSuccess={loadChitDetails}
      />

      {/* Add Member to Upcoming Chit Modal */}
      <AddMemberToChitModal
        isOpen={isAddMemberToChitOpen}
        onClose={() => setIsAddMemberToChitOpen(false)}
        targetChit={chit}
        initialMonth={selectedSlotForEnroll}
        onSuccess={loadChitDetails}
      />

      {/* Pre-Launch Validation Checklist Modal */}
      <PreLaunchValidationModal
        isOpen={isValidationOpen}
        onClose={() => setIsValidationOpen(false)}
        chit={chit}
        memberships={memberships}
        onActivated={loadChitDetails}
      />

      {/* Edit Chit Plan Modal */}
      <ChitForm
        isOpen={isEditOpen}
        chitToEdit={chit}
        onClose={() => setIsEditOpen(false)}
        onSuccess={loadChitDetails}
      />
    </div>
  );
};

export default ChitDetails;
