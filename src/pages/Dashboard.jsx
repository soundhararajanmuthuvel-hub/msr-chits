import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layers,
  Users,
  CreditCard,
  Send,
  AlertCircle,
  PlusCircle,
  UserPlus,
  Calendar,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  TrendingUp,
  Activity,
  ChevronRight,
  ArrowRight,
  MessageSquare,
  Sparkles,
  Eye
} from 'lucide-react';
import StatCard from '../components/common/StatCard';
import { formatINR, formatLakh } from '../utils/currency';
import { api } from '../services/api';
import { useChit } from '../context/ChitContext';
import LoadingState from '../components/common/LoadingState';
import StatusBadge from '../components/common/StatusBadge';

import { getChitCapacityStats, getChitInstallmentInfo, resolveActiveCycleMonth } from '../utils/chitCalculations';
import { formatDate } from '../utils/date';
import AddMemberToChitModal from '../components/chits/AddMemberToChitModal';
import ChitForm from '../components/chits/ChitForm';
import WhatsAppComposerModal from '../components/whatsapp/WhatsAppComposerModal';
import PaymentForm from '../components/payments/PaymentForm';

export const Dashboard = () => {
  const navigate = useNavigate();
  const {
    activeChit,
    activeSchedule,
    selectedMonth,
    setSelectedMonth,
    resolvedActiveMonth,
    systemSettings,
    setIsRecordPaymentOpen,
    setIsAddMemberOpen,
    setIsRecordPayoutOpen,
    dataVersion,
    invalidateData
  } = useChit();

  const [dashboardData, setDashboardData] = useState(null);
  const [chits, setChits] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modals for upcoming chits
  const [selectedChitForEnroll, setSelectedChitForEnroll] = useState(null);
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [selectedChitForEdit, setSelectedChitForEdit] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Monthly Unpaid Tracker state synced with ChitContext active cycle
  const [unpaidSummary, setUnpaidSummary] = useState(null);
  const [unpaidLoading, setUnpaidLoading] = useState(false);
  const selectedUnpaidMonth = selectedMonth || resolvedActiveMonth || 1;

  // WhatsApp and Payment modal states
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [whatsAppTarget, setWhatsAppTarget] = useState({ member: null, unpaidData: null });
  const [isCustomPaymentFormOpen, setIsCustomPaymentFormOpen] = useState(false);
  const [paymentFormPreFill, setPaymentFormPreFill] = useState({ memberId: null, month: null, chitNo: null, amount: null });

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cList, msList] = await Promise.all([
        api.getChits(),
        api.getMemberships()
      ]);
      const chitsList = Array.isArray(cList) ? cList : (cList?.chits || []);
      setChits(chitsList);
      setMemberships(Array.isArray(msList) ? msList : []);

      const primary = chitsList.find(c => String(c.chitId) === String(activeChit?.chitId)) || chitsList[0];
      const targetChitId = primary?.chitId || 'CHIT-100K-01';
      const schList = activeSchedule?.length > 0
        ? activeSchedule
        : await api.getMonthlySchedule(targetChitId).catch(() => []);
      const resolvedSchedule = Array.isArray(schList) ? schList : [];
      setSchedule(resolvedSchedule);

      // Resolve authoritative cycle month via ChitContext or schedule status
      const computedMonth = resolveActiveCycleMonth({
        chit: primary,
        schedule: resolvedSchedule,
        settings: systemSettings || {}
      });
      const initialMonth = selectedMonth || resolvedActiveMonth || computedMonth || 1;

      const [dash, unpaid] = await Promise.all([
        api.getDashboard({ chitId: targetChitId, month: initialMonth }),
        api.getMonthlyUnpaidSummary({
          chitId: targetChitId,
          month: initialMonth
        })
      ]);
      setDashboardData(dash);
      setUnpaidSummary(unpaid);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
      setError(err.message || 'Unable to connect to MSR CHITS server.');
    } finally {
      setLoading(false);
    }
  };

  const loadUnpaidForMonth = async (mNum) => {
    setUnpaidLoading(true);
    try {
      const primary = chits.find(c => String(c.chitId) === String(activeChit?.chitId)) || chits[0] || activeChit;
      const targetChitId = primary?.chitId || 'CHIT-100K-01';
      const [dash, unpaid] = await Promise.all([
        api.getDashboard({ chitId: targetChitId, month: mNum }),
        api.getMonthlyUnpaidSummary({
          chitId: targetChitId,
          month: mNum
        })
      ]);
      setDashboardData(dash);
      setUnpaidSummary(unpaid);
    } catch (err) {
      console.error('Failed to reload unpaid for month:', err);
    } finally {
      setUnpaidLoading(false);
    }
  };

  const handleMonthChange = (newMonth) => {
    const mNum = Number(newMonth);
    setSelectedMonth(mNum);
    loadUnpaidForMonth(mNum);
  };

  useEffect(() => {
    loadData();
  }, [activeChit?.chitId, selectedMonth, dataVersion]);

  const upcomingChits = useMemo(() => {
    return (chits || [])
      .filter(c => {
        const s = String(c.status || '').toLowerCase();
        return s === 'upcoming' || s === 'filling' || s === 'full' || s === 'enrolling';
      })
      .map(c => {
        const capacityStats = getChitCapacityStats(c, memberships);
        return {
          ...c,
          capacityStats,
          lifecycleStatus: capacityStats.status
        };
      });
  }, [chits, memberships]);

  if (loading) {
    return <LoadingState message="Loading MSR Chits Dashboard..." />;
  }

  if (error && !dashboardData) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-red-200 shadow-sm text-center max-w-xl mx-auto my-12 space-y-4">
        <div className="w-12 h-12 bg-red-100 text-red-700 rounded-full flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-[#003524]">API Connection Notice</h3>
        <p className="text-xs text-[#5B7065] leading-relaxed">
          {error}
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={loadData}
            className="px-5 py-2 bg-[#003524] hover:bg-[#174D38] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!dashboardData) {
    return <LoadingState message="Loading MSR Chits Dashboard..." />;
  }

  const { stats, currentChit, recentActivity } = dashboardData;
  const rawChit = currentChit || activeChit || {
    chitId: 'CHIT-100K-01',
    chitName: 'MSR Chit — ₹1,00,000',
    chitValue: 100000,
    duration: 20,
    currentMonth: selectedUnpaidMonth || 1,
    monthlyContribution: activeChit?.monthlyContribution || activeChit?.monthlyAmount || 0,
    memberCount: stats?.activeMembers || 0,
    paymentDay: 20,
    progressPercent: 5,
    expectedCollection: 0,
    collected: stats?.thisMonthCollection || 0,
    pending: stats?.pendingPayments || 0,
    currentPayout: 0,
    payoutAllocation: 'Not Assigned',
    expected20M: 0,
    expectedTotal: 0
  };

  const scheduleForInfo = schedule.length > 0 ? schedule : activeSchedule;
  const displayMonth = selectedUnpaidMonth || rawChit.currentMonth || 1;
  const activeInstallmentInfo = getChitInstallmentInfo(rawChit, scheduleForInfo, new Date(), displayMonth);
  const chit = {
    ...rawChit,
    currentMonth: displayMonth,
    expectedCollection: unpaidSummary?.totalMonthlyDue ?? rawChit.expectedCollection ?? stats?.expectedCollection ?? 0,
    collected: unpaidSummary?.totalCollected ?? rawChit.collected ?? stats?.thisMonthCollection ?? 0,
    pending: unpaidSummary?.totalUnpaid ?? rawChit.pending ?? stats?.pendingPayments ?? 0,
    progressPercent: rawChit.duration > 0 ? Math.round((displayMonth / rawChit.duration) * 100) : (rawChit.progressPercent || 5)
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#DCE8E0] shadow-xs">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#003524] tracking-tight">
            Dashboard Overview
          </h2>
          <p className="text-xs sm:text-sm font-medium text-[#5B7065] mt-1">
            Active tracking for <span className="font-bold text-[#003524]">{chit.chitName}</span>
          </p>
        </div>

        {/* Quick Action Group */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => navigate('/monthly-unpaid')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F0FCF4] hover:bg-[#e2f7eb] text-[#003524] border border-[#DCE8E0] text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors min-h-[44px]"
          >
            <AlertCircle className="w-4 h-4 text-[#C9A227]" />
            <span>Monthly Unpaid Tracker</span>
          </button>
          <button
            type="button"
            onClick={() => setIsRecordPaymentOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#003524] hover:bg-[#174D38] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors min-h-[44px]"
          >
            <PlusCircle className="w-4 h-4 text-[#C9A227]" />
            <span>Record Payment</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddMemberOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-[#F0FCF4] text-[#003524] border border-[#DCE8E0] text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors min-h-[44px]"
          >
            <UserPlus className="w-4 h-4 text-[#174D38]" />
            <span>Add Member</span>
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* SECTION 1: MONTHLY UNPAID TRACKER & 6 SUMMARY CARDS */}
      {/* ================================================================= */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#DCE8E0] shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EAF2EC]">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-[#003524] text-[#FED255]">
                <CreditCard className="w-4 h-4" />
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[#003524]">
                Monthly Chit Collection & Unpaid Tracker
              </h3>
            </div>
            <p className="text-xs text-[#5B7065] mt-0.5">
              Exact dues, collections, and unpaid balances calculated from Google Sheets for the active cycle.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="text-xs font-bold text-[#003524] whitespace-nowrap">
              Month:
            </label>
            <select
              value={selectedUnpaidMonth || chit.currentMonth || 1}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="px-3 py-1.5 bg-[#F0FCF4] border border-[#DCE8E0] rounded-xl text-xs sm:text-sm font-bold text-[#003524] focus:outline-none focus:ring-2 focus:ring-[#003524] min-h-[40px]"
            >
              {Array.from({ length: chit.duration || 20 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  Month {m}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => navigate(`/monthly-unpaid?month=${selectedUnpaidMonth || chit.currentMonth || 1}`)}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#003524] hover:bg-[#174D38] text-white text-xs font-bold rounded-xl shadow-xs transition-colors min-h-[40px]"
            >
              <span>Full Details</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 6 SUMMARY CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
          {/* 1. Total Monthly Due */}
          <StatCard
            title="Total Monthly Due"
            value={formatINR(unpaidSummary?.totalMonthlyDue ?? stats?.expectedCollection ?? 0)}
            subtitle={`Month ${selectedUnpaidMonth || chit.currentMonth} Scheduled`}
            icon={Calendar}
            accentColor="primary"
          />

          {/* 2. Total Collected */}
          <StatCard
            title="Total Collected"
            value={formatINR(unpaidSummary?.totalCollected ?? stats?.thisMonthCollection ?? 0)}
            subtitle={`${
              (unpaidSummary?.totalMonthlyDue || 0) > 0
                ? Math.round(((unpaidSummary?.totalCollected || 0) / unpaidSummary.totalMonthlyDue) * 100)
                : 0
            }% Received`}
            icon={CreditCard}
            accentColor="emerald"
          />

          {/* 3. Total Unpaid */}
          <StatCard
            title="Total Unpaid"
            value={formatINR(unpaidSummary?.totalUnpaid ?? stats?.pendingPayments ?? 0)}
            subtitle="Outstanding to collect"
            icon={AlertCircle}
            accentColor="blue"
          />

          {/* 4. Fully Paid Members */}
          <div className="bg-[#F0FCF4]/60 p-4 rounded-xl border border-[#DCE8E0] flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5B7065]">
                Fully Paid
              </span>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-emerald-800 mt-2">
              {unpaidSummary?.fullyPaidCount ?? 0}
            </div>
            <p className="text-[10px] text-[#5B7065] mt-1">Cleared 100% dues</p>
          </div>

          {/* 5. Partially Paid Members */}
          <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5B7065]">
                Partially Paid
              </span>
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-amber-800 mt-2">
              {unpaidSummary?.partiallyPaidCount ?? 0}
            </div>
            <p className="text-[10px] text-[#5B7065] mt-1">Has partial balance</p>
          </div>

          {/* 6. Unpaid Members */}
          <div className="bg-red-50/60 p-4 rounded-xl border border-red-200 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5B7065]">
                Unpaid Members
              </span>
              <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-red-800 mt-2">
              {unpaidSummary?.unpaidCount ?? 0}
            </div>
            <p className="text-[10px] text-[#5B7065] mt-1">Zero payments yet</p>
          </div>
        </div>

        {/* Excess payment note if any */}
        {(unpaidSummary?.totalExcess || 0) > 0 && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>Excess Payments:</strong> ₹{unpaidSummary.totalExcess.toLocaleString('en-IN')} excess payments received above installment dues (tracked separately; unpaid amount never negative).
              </span>
            </div>
          </div>
        )}

        {/* OUTSTANDING MEMBERS PREVIEW TABLE */}
        {unpaidSummary && (
          <div className="pt-2">
            <div className="flex items-center justify-between pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#003524]">
                Members With Outstanding Dues (Month {selectedUnpaidMonth || chit.currentMonth})
              </h4>
              <button
                type="button"
                onClick={() => navigate(`/monthly-unpaid?month=${selectedUnpaidMonth || chit.currentMonth}&status=Unpaid`)}
                className="text-xs font-bold text-[#003524] hover:underline flex items-center gap-1"
              >
                <span>View All Unpaid ({unpaidSummary.unpaidCount + unpaidSummary.partiallyPaidCount})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {unpaidSummary.members.filter(m => m.totalUnpaidAmount > 0).length === 0 ? (
              <div className="p-4 bg-[#F0FCF4] border border-[#DCE8E0] rounded-xl text-center text-xs font-bold text-emerald-800 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>All active members have fully cleared their dues for Month {selectedUnpaidMonth || chit.currentMonth}!</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#DCE8E0]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F0FCF4] border-b border-[#DCE8E0] text-[10px] font-bold uppercase tracking-wider text-[#5B7065]">
                    <tr>
                      <th className="py-2.5 px-3">Member Name</th>
                      <th className="py-2.5 px-3">Phone</th>
                      <th className="py-2.5 px-3">Chit No(s)</th>
                      <th className="py-2.5 px-3">Monthly Due</th>
                      <th className="py-2.5 px-3">Paid</th>
                      <th className="py-2.5 px-3">Unpaid Amount</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAF2EC] bg-white">
                    {unpaidSummary.members
                      .filter(m => m.totalUnpaidAmount > 0)
                      .slice(0, 5)
                      .map((m) => (
                        <tr key={m.memberId} className="hover:bg-slate-50 transition-colors">
                          <td className="py-2.5 px-3 font-bold text-[#003524]">
                            {m.memberName}
                          </td>
                          <td className="py-2.5 px-3 text-[#5B7065]">{m.phone || '—'}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#174D38]">
                            {m.chitNumbers}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#003524]">
                            {formatINR(m.totalMonthlyDue)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-emerald-700">
                            {formatINR(m.totalPaidAmount)}
                          </td>
                          <td className="py-2.5 px-3 font-black text-red-700">
                            {formatINR(m.totalUnpaidAmount)}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status={m.paymentStatus} />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const memberObj = {
                                    memberId: m.memberId,
                                    name: m.memberName,
                                    memberName: m.memberName,
                                    phone: m.phone,
                                    mobile: m.phone
                                  };
                                  const uData = {
                                    month: `Month ${selectedUnpaidMonth || chit.currentMonth}`,
                                    monthNumber: selectedUnpaidMonth || chit.currentMonth,
                                    chitNumbers: m.chitNumbers,
                                    unpaidAmount: m.totalUnpaidAmount,
                                    unpaidChits: m.unpaidChits || m.chits
                                  };
                                  setWhatsAppTarget({ member: memberObj, unpaidData: uData });
                                  setIsWhatsAppModalOpen(true);
                                }}
                                className="px-2 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold rounded-lg shadow-2xs"
                                title="Send WhatsApp Unpaid Reminder"
                              >
                                WhatsApp
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPaymentFormPreFill({
                                    memberId: m.memberId,
                                    month: selectedUnpaidMonth || chit.currentMonth,
                                    chitNo: m.chits[0]?.chitNo,
                                    amount: m.totalUnpaidAmount
                                  });
                                  setIsCustomPaymentFormOpen(true);
                                }}
                                className="px-2 py-1 bg-[#003524] hover:bg-[#174D38] text-white text-[11px] font-bold rounded-lg shadow-2xs"
                                title="Record Payment"
                              >
                                Pay
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* TOP 5 RECONCILED STAT CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatCard
          title="Chit Schemes"
          value={stats?.totalChits || chits.length || 0}
          subtitle="Registered Schemes"
          icon={Layers}
          accentColor="primary"
        />

        <StatCard
          title="Active Members"
          value={stats?.activeMembers || 0}
          subtitle="Unique Active Members"
          icon={Users}
          accentColor="emerald"
        />

        <StatCard
          title="Chit Memberships"
          value={stats?.activeMemberships || unpaidSummary?.totalMemberships || memberships.length || 0}
          subtitle="Active Assigned Tickets"
          icon={Users}
          accentColor="purple"
        />

        <StatCard
          title="This Month Collection"
          value={formatINR(unpaidSummary?.totalCollected ?? stats?.thisMonthCollection ?? 0)}
          subtitle={`Month ${selectedUnpaidMonth || chit.currentMonth} Collected`}
          icon={CreditCard}
          accentColor="gold"
        />

        <StatCard
          title="Pending Payments"
          value={formatINR(unpaidSummary?.totalUnpaid ?? stats?.pendingPayments ?? 0)}
          subtitle={`Month ${selectedUnpaidMonth || chit.currentMonth} Due`}
          icon={AlertCircle}
          accentColor="blue"
        />
      </div>

      {/* ================================================================= */}
      {/* SECTION 52: UPCOMING CHITS DASHBOARD SECTION */}
      {/* ================================================================= */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#DCE8E0] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EAF2EC]">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-[#003524] text-[#C9A227]">
                <Layers className="w-4 h-4" />
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[#003524]">
                Upcoming & Pre-Launch Chits
              </h3>
            </div>
            <p className="text-xs text-[#5B7065] mt-0.5">
              Plan and enroll members into upcoming chit schemes before the official launch date.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedChitForEdit(null);
              setIsEditModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F0FCF4] hover:bg-[#e2f7eb] text-[#003524] border border-[#DCE8E0] text-xs font-bold rounded-xl shadow-xs transition-colors self-start sm:self-auto"
          >
            <PlusCircle className="w-3.5 h-3.5 text-[#174D38]" />
            <span>New Upcoming Chit</span>
          </button>
        </div>

        {upcomingChits.length === 0 ? (
          <div className="p-6 text-center bg-[#F0FCF4] rounded-xl border border-dashed border-[#DCE8E0] space-y-2">
            <p className="text-xs font-bold text-[#003524]">No upcoming chit schemes in pre-launch right now.</p>
            <p className="text-[11px] text-[#5B7065]">
              Create an upcoming chit with a future start date to begin enrolling members and fixing payout months in advance.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {upcomingChits.map((upChit) => {
              const { capacityStats, lifecycleStatus } = upChit;
              const duration = Number(upChit.duration || upChit.durationMonths) || 20;

              return (
                <div
                  key={upChit.chitId}
                  className="p-4 rounded-xl bg-white border border-[#DCE8E0] shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-[#003524]">{upChit.chitName}</h4>
                        <p className="text-xs font-extrabold text-emerald-900 mt-0.5">
                          {formatINR(upChit.chitValue || upChit.totalAmount)}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                        lifecycleStatus === 'Full' ? 'bg-amber-100 text-amber-900 border border-amber-300' :
                        lifecycleStatus === 'Filling' ? 'bg-sky-100 text-sky-800' :
                        'bg-purple-100 text-purple-800'
                      }`}>
                        {lifecycleStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 my-2.5 text-[11px]">
                      <div className="p-2 bg-[#F0FCF4] rounded-lg border border-[#DCE8E0]">
                        <span className="text-[#5B7065] block">Start Date:</span>
                        <span className="font-bold text-[#131E19]">
                          {upChit.startDate ? formatDate(upChit.startDate) : 'Not Set'}
                        </span>
                      </div>
                      <div className="p-2 bg-[#F0FCF4] rounded-lg border border-[#DCE8E0]">
                        <span className="text-[#5B7065] block">Duration:</span>
                        <span className="font-bold text-[#131E19]">{duration} Months</span>
                      </div>
                    </div>

                    {/* Progress Bar & Slots */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-[#003524]">
                        <span>Members: {capacityStats.joinedMembers} / {capacityStats.requiredMembers}</span>
                        <span className="text-amber-800">{capacityStats.remainingSlots} Slots Left</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-[#DCE8E0]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            capacityStats.isFull ? 'bg-amber-500' : 'bg-[#003524]'
                          }`}
                          style={{ width: `${capacityStats.fillPercentage}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Actions: View Chit, Add Member, Assign Payout, Edit Chit */}
                  <div className="pt-2 border-t border-[#EAF2EC] grid grid-cols-2 gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChitForEnroll(upChit);
                        setIsEnrollModalOpen(true);
                      }}
                      className="py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold rounded-lg transition-colors flex items-center justify-center gap-1"
                    >
                      <UserPlus className="w-3 h-3 text-emerald-700" />
                      <span>Add Member</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/chits/${upChit.chitId}`)}
                      className="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-[#003524] font-bold rounded-lg transition-colors flex items-center justify-center gap-1"
                    >
                      <span>Assign Payout</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChitForEdit(upChit);
                        setIsEditModalOpen(true);
                      }}
                      className="py-1.5 px-2 bg-slate-50 hover:bg-slate-100 text-[#5B7065] font-semibold rounded-lg border border-[#DCE8E0] transition-colors"
                    >
                      Edit Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/chits/${upChit.chitId}`)}
                      className="py-1.5 px-2 bg-[#003524] hover:bg-[#174D38] text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-1"
                    >
                      <span>View Chit</span>
                      <ArrowRight className="w-3 h-3 text-[#C9A227]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* TWO COLUMN SECTION: CURRENT CHIT CARD & CURRENT MONTH STATUS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* CURRENT CHIT CARD (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-[#DCE8E0] shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between pb-4 border-b border-[#EAF2EC]">
              <div>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#C9A227]/20 text-[#85660D]">
                  Active Chit Scheme
                </span>
                <h3 className="text-xl font-bold text-[#003524] mt-1.5">
                  {chit.chitName}
                </h3>
              </div>
              <div className="text-right">
                <span className="text-xs text-[#5B7065]">Chit Value</span>
                <p className="text-lg font-extrabold text-[#003524]">
                  {formatINR(chit.chitValue)}
                </p>
              </div>
            </div>

            {/* Grid of Key Chit Specs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-5">
              <div className="p-3 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                <p className="text-[11px] font-semibold text-[#5B7065]">Duration</p>
                <p className="text-base font-bold text-[#131E19] mt-0.5">
                  {chit.duration} Months
                </p>
              </div>

              <div className="p-3 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                <p className="text-[11px] font-semibold text-[#5B7065]">Current Month</p>
                <p className="text-base font-bold text-[#003524] mt-0.5">
                  Month {chit.currentMonth} / {chit.duration}
                </p>
              </div>

              <div className="p-3 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-[#5B7065]">Installment</p>
                  <span className="text-[9px] font-bold text-amber-800 uppercase">Variable</span>
                </div>
                <p className="text-base font-bold text-[#003524] mt-0.5">
                  {formatINR(activeInstallmentInfo.currentInstallment)}
                </p>
                {activeInstallmentInfo.nextMonth && (
                  <p className="text-[10px] font-semibold text-[#174D38] mt-0.5">
                    Next (M{activeInstallmentInfo.nextMonth}): {formatINR(activeInstallmentInfo.nextInstallment)}
                  </p>
                )}
              </div>

              <div className="p-3 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                <p className="text-[11px] font-semibold text-[#5B7065]">Total Expected ({chit.duration || 20}M)</p>
                <p className="text-base font-bold text-[#003524] mt-0.5">
                  {formatINR(chit.expectedTotal || chit.expected20M || 0)}
                </p>
              </div>

              <div className="p-3 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                <p className="text-[11px] font-semibold text-[#5B7065]">Enrolled Members</p>
                <p className="text-base font-bold text-[#131E19] mt-0.5">
                  {chit.memberCount} Members
                </p>
              </div>

              <div className="p-3 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                <p className="text-[11px] font-semibold text-[#5B7065]">Payment Day</p>
                <p className="text-base font-bold text-[#131E19] mt-0.5">
                  {chit.paymentDay || 20}th of month
                </p>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs font-semibold text-[#131E19]">
                <span>Chit Timeline Progress</span>
                <span className="text-[#003524] font-bold">
                  {chit.progressPercent || 5}% (Month {chit.currentMonth}/{chit.duration})
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-[#DCE8E0]">
                <div
                  className="h-full bg-gradient-to-r from-[#003524] to-[#174D38] rounded-full transition-all duration-500"
                  style={{ width: `${chit.progressPercent || 5}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[#EAF2EC] flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate(`/chits/${chit.chitId}`)}
              className="text-xs font-bold text-[#003524] hover:text-[#174D38] flex items-center gap-1 group"
            >
              <span>View 20-Month Master Schedule</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </div>

        {/* CURRENT MONTH STATUS (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-[#DCE8E0] shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#EAF2EC]">
              <h3 className="text-base font-bold text-[#003524]">
                Month {chit.currentMonth} Collection & Payout
              </h3>
              <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                Active Month
              </span>
            </div>

            <div className="space-y-3.5 py-4">
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#F0FCF4] border border-[#DCE8E0]">
                <span className="text-xs font-semibold text-[#4B6358]">Expected Collection:</span>
                <span className="text-sm font-extrabold text-[#131E19]">
                  {formatINR(chit.expectedCollection || 0)}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="text-xs font-semibold text-emerald-800">Collected so far:</span>
                <span className="text-sm font-extrabold text-emerald-900">
                  {formatINR(chit.collected || stats?.thisMonthCollection || 0)}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50 border border-amber-200">
                <span className="text-xs font-semibold text-amber-800">Pending Collection:</span>
                <span className="text-sm font-extrabold text-amber-900">
                  {formatINR(chit.pending || stats?.pendingPayments || 0)}
                </span>
              </div>

              {/* Current Payout */}
              <div className="p-4 rounded-xl bg-[#003524] text-white space-y-2 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#C4D9CC]">Current Month Payout:</span>
                  <span className="text-base font-extrabold text-[#C9A227]">
                    {formatINR(chit.currentPayout || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-[#174D38]">
                  <span className="text-[#C4D9CC]">Payout Beneficiary:</span>
                  <span className="font-bold text-white">
                    {chit.payoutAllocation || 'Not Assigned'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsRecordPayoutOpen(true)}
            className="w-full py-2.5 px-4 bg-white hover:bg-[#F0FCF4] text-[#003524] border border-[#DCE8E0] text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5 text-[#174D38]" />
            <span>Process Month {chit.currentMonth || 1} Payout</span>
          </button>
        </div>
      </div>

      {/* QUICK ACTIONS & RECENT ACTIVITY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* QUICK ACTIONS TILES (4 cols) */}
        <div className="lg:col-span-4 bg-white rounded-2xl p-6 border border-[#DCE8E0] shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[#003524]">
            Quick Actions
          </h3>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setIsRecordPaymentOpen(true)}
              className="p-4 rounded-xl bg-[#F0FCF4] hover:bg-[#e2f7eb] border border-[#DCE8E0] text-left transition-all group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#003524] text-[#C9A227] flex items-center justify-center mb-2 shadow-xs">
                <CreditCard className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-[#003524]">Record Payment</p>
              <p className="text-[10px] text-[#5B7065] mt-0.5">Collect member due</p>
            </button>

            <button
              type="button"
              onClick={() => setIsAddMemberOpen(true)}
              className="p-4 rounded-xl bg-[#F0FCF4] hover:bg-[#e2f7eb] border border-[#DCE8E0] text-left transition-all group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#174D38] text-white flex items-center justify-center mb-2 shadow-xs">
                <UserPlus className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-[#003524]">Add Member</p>
              <p className="text-[10px] text-[#5B7065] mt-0.5">Enroll new member</p>
            </button>

            <button
              type="button"
              onClick={() => navigate(`/chits/${currentChit.chitId}`)}
              className="p-4 rounded-xl bg-[#F0FCF4] hover:bg-[#e2f7eb] border border-[#DCE8E0] text-left transition-all group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#174D38] text-white flex items-center justify-center mb-2 shadow-xs">
                <Calendar className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-[#003524]">View Schedule</p>
              <p className="text-[10px] text-[#5B7065] mt-0.5">20M Master table</p>
            </button>

            <button
              type="button"
              onClick={() => setIsRecordPayoutOpen(true)}
              className="p-4 rounded-xl bg-[#F0FCF4] hover:bg-[#e2f7eb] border border-[#DCE8E0] text-left transition-all group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#003524] text-[#C9A227] flex items-center justify-center mb-2 shadow-xs">
                <Send className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-[#003524]">Record Payout</p>
              <p className="text-[10px] text-[#5B7065] mt-0.5">Disburse dividend</p>
            </button>
          </div>
        </div>

        {/* RECENT ACTIVITY LOG (8 cols) */}
        <div className="lg:col-span-8 bg-white rounded-2xl p-6 border border-[#DCE8E0] shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-[#EAF2EC]">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#174D38]" />
              <h3 className="text-base font-bold text-[#003524]">
                Recent Activities & Transactions
              </h3>
            </div>
            <span className="text-xs font-semibold text-[#5B7065]">
              Real-time feed
            </span>
          </div>

          <div className="divide-y divide-[#EAF2EC] mt-1">
            {recentActivity && recentActivity.length > 0 ? (
              recentActivity.map((log) => (
                <div key={log.logId} className="py-3.5 flex items-start gap-3 hover:bg-[#F0FCF4]/40 px-2 rounded-lg transition-colors">
                  <div className="p-2 rounded-lg bg-[#F0FCF4] text-[#174D38] shrink-0 mt-0.5">
                    {log.action.includes('Payment') && <CreditCard className="w-3.5 h-3.5" />}
                    {log.action.includes('Payout') && <Send className="w-3.5 h-3.5 text-[#C9A227]" />}
                    {log.action.includes('Member') && <Users className="w-3.5 h-3.5" />}
                    {log.action.includes('Schedule') && <Calendar className="w-3.5 h-3.5" />}
                    {log.action.includes('Chit') && <Layers className="w-3.5 h-3.5" />}
                    {log.action.includes('Login') && <CheckCircle2 className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-baseline justify-between">
                      <p className="text-xs font-bold text-[#131E19]">{log.action}</p>
                      <span className="text-[11px] text-[#5B7065]">{log.date}</span>
                    </div>
                    <p className="text-xs text-[#4B6358] mt-0.5">{log.description}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-[#5B7065] py-4 text-center">No recent activity logged yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Enroll Member to Upcoming Chit Modal */}
      {selectedChitForEnroll && (
        <AddMemberToChitModal
          isOpen={isEnrollModalOpen}
          onClose={() => {
            setIsEnrollModalOpen(false);
            setSelectedChitForEnroll(null);
          }}
          targetChit={selectedChitForEnroll}
          onSuccess={() => {
            invalidateData(['members', 'memberships', 'dashboard', 'chits']);
            loadData();
          }}
        />
      )}

      {/* Create / Edit Chit Modal */}
      <ChitForm
        isOpen={isEditModalOpen}
        chitToEdit={selectedChitForEdit}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedChitForEdit(null);
        }}
        onSuccess={loadData}
      />

      {/* Record Payment Pre-filled Modal */}
      {isCustomPaymentFormOpen && (
        <PaymentForm
          isOpen={isCustomPaymentFormOpen}
          onClose={() => setIsCustomPaymentFormOpen(false)}
          prefilledMemberId={paymentFormPreFill.memberId}
          prefilledMonth={paymentFormPreFill.month}
          prefilledChitNo={paymentFormPreFill.chitNo}
          prefilledAmount={paymentFormPreFill.amount}
          onSuccess={() => {
            setIsCustomPaymentFormOpen(false);
            invalidateData(['payments', 'dashboard', 'unpaid', 'cashflow', 'reports']);
            loadData();
          }}
        />
      )}

      {/* WhatsApp Unpaid Reminder Composer Modal */}
      {isWhatsAppModalOpen && whatsAppTarget.member && (
        <WhatsAppComposerModal
          isOpen={isWhatsAppModalOpen}
          onClose={() => setIsWhatsAppModalOpen(false)}
          member={whatsAppTarget.member}
          initialMessageType="unpaid_reminder"
          selectedMonth={displayMonth}
          schedule={scheduleForInfo}
          unpaidData={whatsAppTarget.unpaidData}
          onSuccess={() => {}}
        />
      )}
    </div>
  );
};

export default Dashboard;
