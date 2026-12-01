import React, { useState, useEffect } from 'react';
import Modal from '../common/Modal';
import { api } from '../../services/api';
import { useChit } from '../../context/ChitContext';
import { formatINR } from '../../utils/currency';
import { getTodayDateInput, formatDate } from '../../utils/date';
import { INITIAL_SCHEDULE } from '../../data/demoData';
import { generateChitNumber } from '../../utils/chitNumber';
import { generateChitSchedule, getCurrentChitMonth, buildScheduleAmountMap } from '../../utils/chitCalculations';
import { CheckCircle2, MessageSquare, ArrowRight, ShieldCheck } from 'lucide-react';
import WhatsAppComposerModal from '../whatsapp/WhatsAppComposerModal';

export const PaymentForm = ({
  isOpen,
  onClose,
  prefilledMemberId = null,
  prefilledMonth = null,
  prefilledChitNo = null,
  prefilledAmount = null,
  onSuccess
}) => {
  const { activeChit, selectedMonth, resolvedActiveMonth, activeSchedule, monthScheduleMap, showToast } = useChit();
  const [members, setMembers] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Success view state after successful API write (supports single or multi-ticket records)
  const [successPayment, setSuccessPayment] = useState(null);
  const [successAllocations, setSuccessAllocations] = useState([]);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);

  // Multi-ticket allocation mode
  const [allocationMode, setAllocationMode] = useState('single'); // 'single' | 'combined'
  const [ticketAllocations, setTicketAllocations] = useState([]); // [{ chitNo, payoutMonth, selected, dueAmount, paidAmount }]

  const initialCycleMonth = Number(prefilledMonth || selectedMonth || resolvedActiveMonth || activeChit?.currentMonth || 1);

  const [formData, setFormData] = useState({
    chitId: activeChit?.chitId || 'CHIT-100K-01',
    memberId: '',
    memberName: '',
    chitNo: '',
    month: initialCycleMonth,
    dueAmount: monthScheduleMap?.[initialCycleMonth] || Number(activeChit?.monthlyContribution || activeChit?.monthlyAmount || 0),
    paidAmount: monthScheduleMap?.[initialCycleMonth] || Number(activeChit?.monthlyContribution || activeChit?.monthlyAmount || 0),
    paymentDate: getTodayDateInput(),
    paymentMode: 'UPI',
    reference: '',
    notes: ''
  });

  const getActiveTicketsForMember = (memberObj) => {
    return (memberObj?.chits || []).filter(c => {
      const s = String(c?.status || '').toUpperCase();
      return s !== 'CANCELLED' && s !== 'INACTIVE';
    });
  };

  const buildTicketAllocationRows = (memChits, duePerTicket, preChitNo = null) => {
    return (memChits || []).map((c, idx) => ({
      chitNo: c.chitNo,
      payoutMonth: c.payoutMonth,
      selected: preChitNo ? String(c.chitNo) === String(preChitNo) : true,
      dueAmount: duePerTicket,
      paidAmount: duePerTicket
    }));
  };

  const resolveScheduleDueForMonth = (mNum, schList) => {
    const num = Number(mNum) || 1;
    const schItem = (schList || []).find(s => Number(s.month || s.monthNumber) === num);
    if (schItem && Number(schItem.monthlyAmount || schItem.amount) > 0) {
      return Number(schItem.monthlyAmount || schItem.amount);
    }
    if (monthScheduleMap?.[num]) return Number(monthScheduleMap[num]);
    const fallbackMap = buildScheduleAmountMap(activeChit || {}, schList);
    return fallbackMap[num] || (num === 1 ? 5000 : 3750);
  };

  // Load members and authoritative schedule
  useEffect(() => {
    if (isOpen) {
      setSuccessPayment(null);
      setSuccessAllocations([]);
      setIsWhatsAppModalOpen(false);
      setAllocationMode('single');

      const loadFormData = async () => {
        setLoading(true);
        try {
          const targetChitId = activeChit?.chitId || 'CHIT-100K-01';
          const mems = await api.getMembers();
          setMembers(mems || []);

          let sch = Array.isArray(activeSchedule) && activeSchedule.length > 0 ? activeSchedule : [];
          if (sch.length === 0) {
            const chitDetails = await api.getChit(targetChitId).catch(() => ({}));
            sch = chitDetails.schedule || [];
          }
          const fullSchedule = generateChitSchedule({
            chitId: targetChitId,
            chitValue: activeChit?.chitValue || activeChit?.totalAmount || 100000,
            multiple: activeChit?.multiple || 1,
            duration: activeChit?.duration || 20,
            dividend: 0,
            startDate: activeChit?.startDate || '2026-10-01',
            paymentDay: activeChit?.paymentDay || 10,
            existingSchedule: sch
          });
          setSchedule(fullSchedule);

          const defaultMember = prefilledMemberId
            ? mems.find(m => m.memberId === prefilledMemberId) || mems[0]
            : mems[0];

          const curChitMonth = selectedMonth || resolvedActiveMonth || getCurrentChitMonth(activeChit);
          const defaultMonth = Number(prefilledMonth || curChitMonth || 1);
          const due = resolveScheduleDueForMonth(defaultMonth, fullSchedule);

          // Explicit active membership resolution (never infer installment month from payoutMonth)
          const memChits = getActiveTicketsForMember(defaultMember);
          const chitVal = Number(activeChit?.chitValue || activeChit?.totalAmount || 100000);
          const defaultChitNo = prefilledChitNo || memChits[0]?.chitNo || generateChitNumber({ year: 2026, chitValue: chitVal, sequenceNumber: 1 });
          const resolvedDue = prefilledAmount !== null && prefilledAmount !== undefined && Number(prefilledAmount) > 0
            ? Number(prefilledAmount)
            : due;

          setTicketAllocations(buildTicketAllocationRows(memChits, due, prefilledChitNo));

          setFormData({
            chitId: targetChitId,
            memberId: defaultMember?.memberId || '',
            memberName: defaultMember?.name || '',
            chitNo: defaultChitNo,
            month: defaultMonth,
            dueAmount: resolvedDue,
            paidAmount: resolvedDue,
            paymentDate: getTodayDateInput(),
            paymentMode: 'UPI',
            reference: `UPI-${Date.now().toString().slice(-6)}`,
            notes: ''
          });
        } catch (err) {
          console.error('Failed to load payment options:', err);
        } finally {
          setLoading(false);
        }
      };
      loadFormData();
    }
  }, [isOpen, prefilledMemberId, prefilledMonth, prefilledChitNo, selectedMonth, resolvedActiveMonth, activeChit?.chitId]);

  // Handle month change
  const handleMonthChange = (newMonth) => {
    const monthNum = Number(newMonth);
    const due = resolveScheduleDueForMonth(monthNum, schedule);

    setTicketAllocations(prev => prev.map(row => ({
      ...row,
      dueAmount: due,
      paidAmount: row.selected ? due : 0
    })));

    setFormData(prev => ({
      ...prev,
      month: monthNum,
      dueAmount: due,
      paidAmount: due
    }));
  };

  const handleMemberChange = (memberId) => {
    const selected = members.find(m => m.memberId === memberId);
    const memChits = getActiveTicketsForMember(selected);
    const due = resolveScheduleDueForMonth(formData.month, schedule);
    const nextChitNo = memChits[0]?.chitNo || generateChitNumber({ year: 2026, chitValue: 100000, sequenceNumber: 1 });

    setAllocationMode('single');
    setTicketAllocations(buildTicketAllocationRows(memChits, due));

    setFormData(prev => ({
      ...prev,
      memberId,
      memberName: selected ? selected.name : '',
      chitNo: nextChitNo,
      dueAmount: due,
      paidAmount: due
    }));
  };

  const handleDistributeCombinedAmount = (combinedTotal) => {
    let remaining = Math.max(0, Number(combinedTotal) || 0);
    setTicketAllocations(prev => {
      const selectedRows = prev.filter(r => r.selected);
      return prev.map((row) => {
        if (!row.selected) return { ...row, paidAmount: 0 };
        const isLastSelected = selectedRows[selectedRows.length - 1]?.chitNo === row.chitNo;
        const alloc = isLastSelected ? remaining : Math.min(remaining, row.dueAmount);
        remaining = Math.max(0, remaining - alloc);
        return { ...row, paidAmount: alloc };
      });
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!formData.memberId) {
      showToast('Please select a member', 'error');
      return;
    }

    if (allocationMode === 'combined' && ticketAllocations.length > 1) {
      const activeAllocations = ticketAllocations.filter(t => t.selected && Number(t.paidAmount) > 0);
      if (activeAllocations.length === 0) {
        showToast('Please select at least one ticket with a valid amount', 'error');
        return;
      }

      setSubmitting(true);
      try {
        const payloads = activeAllocations.map((t, idx) => ({
          ...formData,
          chitNo: t.chitNo,
          dueAmount: t.dueAmount,
          paidAmount: Number(t.paidAmount),
          reference: formData.reference
            ? (activeAllocations.length > 1 ? `${formData.reference}-${idx + 1}` : formData.reference)
            : '',
          notes: formData.notes || `Combined multi-ticket allocation (${t.chitNo}, Month ${formData.month})`
        }));
        const recordedList = await api.recordMultiTicketPayment(payloads);
        const totalRecorded = payloads.reduce((s, p) => s + Number(p.paidAmount || 0), 0);
        showToast(`Recorded ${formatINR(totalRecorded)} across ${recordedList.length} tickets!`, 'success');
        if (onSuccess) onSuccess();
        setSuccessAllocations(recordedList);
        setSuccessPayment({
          ...recordedList[0],
          chitNo: recordedList.map(r => r.chitNo).join(', '),
          amount: totalRecorded,
          paidAmount: totalRecorded
        });
      } catch (err) {
        showToast(err.message || 'Failed to record multi-ticket payment', 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!formData.paidAmount || formData.paidAmount <= 0) {
      showToast('Please enter a valid payment amount', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const recorded = await api.recordPayment(formData);
      showToast(`Payment of ${formatINR(formData.paidAmount)} recorded successfully!`, 'success');
      if (onSuccess) onSuccess();

      // Show success screen with WhatsApp confirmation button (Section 9)
      setSuccessAllocations([recorded]);
      setSuccessPayment(recorded);
    } catch (err) {
      showToast(err.message || 'Failed to record payment', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMemberObj = members.find(m => m.memberId === formData.memberId);
  const memberChits = getActiveTicketsForMember(selectedMemberObj);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={successPayment ? 'Payment Recorded Successfully' : 'Record Member Payment'}
        subtitle={`${activeChit?.chitName || 'MSR Chit — ₹1,00,000'}`}
        maxWidth="max-w-lg"
      >
        {successPayment ? (
          /* ================================================================ */
          /* SECTION 9: PAYMENT SUCCESS STATE & WHATSAPP CONFIRMATION */
          /* ================================================================ */
          <div className="space-y-5 py-2">
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
              <div className="w-12 h-12 bg-emerald-600 text-white rounded-full flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-black text-emerald-950">
                Payment Recorded Successfully ✓
              </h3>
              <p className="text-xs text-emerald-800">
                Installment has been persisted to Google Sheets database.
              </p>
            </div>

            {/* Receipt Summary Card */}
            <div className="p-4 rounded-xl bg-slate-50 border border-[#DCE8E0] space-y-2.5 text-xs sm:text-sm">
              <div className="flex justify-between py-1 border-b border-[#EAF2EC]">
                <span className="text-[#5B7065]">Member:</span>
                <span className="font-bold text-[#003524]">{successPayment.memberName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#EAF2EC]">
                <span className="text-[#5B7065]">Chit No:</span>
                <span className="font-mono font-bold text-[#174D38]">{successPayment.chitNo || formData.chitNo}</span>
              </div>
              {successAllocations.length > 1 && (
                <div className="py-1.5 border-b border-[#EAF2EC] space-y-1">
                  <span className="text-[11px] font-bold text-[#5B7065] block">Individual Ticket Allocations Retained:</span>
                  {successAllocations.map((alloc, i) => (
                    <div key={alloc.paymentId || alloc.chitNo || i} className="flex justify-between text-xs pl-2">
                      <span className="font-mono font-semibold text-[#003524]">{alloc.chitNo}</span>
                      <span className="font-bold text-emerald-800">{formatINR(alloc.amount || alloc.paidAmount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-[#EAF2EC]">
                <span className="text-[#5B7065]">Installment Month:</span>
                <span className="font-bold text-[#131E19]">Month {successPayment.month || successPayment.monthNumber} of 20</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#EAF2EC]">
                <span className="text-[#5B7065]">Amount Paid:</span>
                <span className="font-extrabold text-emerald-800 text-base">{formatINR(successPayment.amount || successPayment.paidAmount)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-[#5B7065]">Payment Date:</span>
                <span className="font-semibold text-[#131E19]">{formatDate(successPayment.paymentDate)}</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-3 border-t border-[#EAF2EC]">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#4B6358] bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors min-h-[44px]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => setIsWhatsAppModalOpen(true)}
                className="w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#25D366] hover:bg-[#1EBE5D] text-slate-950 rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 min-h-[44px]"
              >
                <MessageSquare className="w-4 h-4" />
                <span>WhatsApp Payment Confirmation</span>
              </button>
            </div>
          </div>
        ) : (
          /* ================================================================ */
          /* PAYMENT ENTRY FORM */
          /* ================================================================ */
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Chit Group & Month Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[#003524] mb-1">
                  Chit Group
                </label>
                <input
                  type="text"
                  readOnly
                  value={activeChit?.chitName || 'MSR Chit — ₹1,00,000'}
                  className="w-full px-3 py-2.5 bg-[#F0FCF4] border border-[#DCE8E0] rounded-xl text-xs font-semibold text-[#174D38] cursor-not-allowed min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#003524] mb-1">
                  Installment Month *
                </label>
                <select
                  value={formData.month}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm font-semibold text-[#131E19] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                >
                  {(schedule.length > 0 ? schedule : generateChitSchedule({ chitValue: 100000, duration: 20, dividend: 0 })).map((s) => {
                    const m = Number(s.month || s.monthNumber);
                    const amt = Number(s.monthlyAmount || s.amount) || (monthScheduleMap?.[m] || (m === 1 ? 5000 : 3750));
                    const dateLabel = s.monthNameShort ? ` (${s.monthNameShort})` : '';
                    const isCurrent = m === Number(selectedMonth || resolvedActiveMonth || activeChit?.currentMonth || 1);
                    return (
                      <option key={m} value={m}>
                        Month {m}{dateLabel} — ₹{amt.toLocaleString('en-IN')} {isCurrent ? '★ Current' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Member Dropdown */}
            <div>
              <label className="block text-xs font-bold text-[#003524] mb-1">
                Member Name *
              </label>
              <select
                value={formData.memberId}
                onChange={(e) => handleMemberChange(e.target.value)}
                disabled={loading}
                className="w-full px-3 py-2.5 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm font-semibold text-[#131E19] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                required
              >
                {members.map((m) => (
                  <option key={m.memberId} value={m.memberId}>
                    {m.name} ({m.mobile}) - {m.payoutMonth || 'Not Assigned'}
                  </option>
                ))}
              </select>
            </div>

            {/* Chit No Selection & Multi-Ticket Allocation (For Members with Multiple Chits) */}
            <div>
              <label className="block text-xs font-bold text-[#003524] mb-1.5 flex items-center justify-between">
                <span>Assigned Chit Number *</span>
                <span className="text-[10px] text-[#5B7065]">Permanent Unique Chit No</span>
              </label>

              {memberChits.length > 1 && (
                <div className="flex items-center gap-1.5 mb-2 p-1 bg-[#F0FCF4] rounded-xl border border-[#DCE8E0]">
                  <button
                    type="button"
                    onClick={() => setAllocationMode('single')}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-colors ${
                      allocationMode === 'single' ? 'bg-[#003524] text-white' : 'text-[#4B6358] hover:bg-white'
                    }`}
                  >
                    Single Ticket Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllocationMode('combined')}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-colors ${
                      allocationMode === 'combined' ? 'bg-[#003524] text-white' : 'text-[#4B6358] hover:bg-white'
                    }`}
                  >
                    Split Across Multiple Tickets ({memberChits.length})
                  </button>
                </div>
              )}

              {memberChits.length > 1 && allocationMode === 'combined' ? (
                <div className="space-y-2.5 p-3 bg-slate-50 rounded-xl border border-[#DCE8E0]">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DCE8E0]">
                    <span className="text-[11px] font-bold text-[#003524]">Combined Amount Auto-Split (₹):</span>
                    <input
                      type="number"
                      min="1"
                      defaultValue={ticketAllocations.filter(t => t.selected).reduce((s, t) => s + Number(t.paidAmount || 0), 0)}
                      onChange={(e) => handleDistributeCombinedAmount(e.target.value)}
                      className="w-28 px-2.5 py-1 bg-white border border-[#DCE8E0] rounded-lg text-xs font-bold text-[#003524]"
                    />
                  </div>
                  {ticketAllocations.map((row, idx) => (
                    <div key={row.chitNo} className="flex items-center justify-between gap-2 text-xs">
                      <label className="flex items-center gap-2 font-mono font-bold text-[#003524] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setTicketAllocations(prev => prev.map((r, i) =>
                              i === idx ? { ...r, selected: checked, paidAmount: checked ? r.dueAmount : 0 } : r
                            ));
                          }}
                          className="rounded text-[#003524]"
                        />
                        <span>{row.chitNo}</span>
                        <span className="text-[10px] font-sans font-normal text-[#5B7065]">
                          (Due {formatINR(row.dueAmount)})
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        disabled={!row.selected}
                        value={row.paidAmount}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          setTicketAllocations(prev => prev.map((r, i) => i === idx ? { ...r, paidAmount: val } : r));
                        }}
                        className="w-24 px-2 py-1 bg-white border border-[#DCE8E0] rounded-lg text-xs font-bold text-[#003524] disabled:bg-slate-100"
                      />
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 border-t border-[#DCE8E0] text-xs font-extrabold text-[#003524]">
                    <span>Total Allocated:</span>
                    <span>
                      {formatINR(ticketAllocations.filter(t => t.selected).reduce((s, t) => s + Number(t.paidAmount || 0), 0))}
                    </span>
                  </div>
                </div>
              ) : memberChits.length > 1 ? (
                <select
                  value={formData.chitNo}
                  onChange={(e) => setFormData({ ...formData, chitNo: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm font-mono font-bold text-[#003524] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                >
                  {memberChits.map((c) => (
                    <option key={c.chitNo} value={c.chitNo}>
                      {c.chitNo} (Payout Month: {c.payoutMonth})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={formData.chitNo}
                    onChange={(e) => setFormData({ ...formData, chitNo: e.target.value })}
                    className="w-full px-3 py-2.5 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm font-mono font-bold text-[#003524] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                    placeholder="MSR261L01"
                    required
                  />
                  <div className="absolute right-3 top-3 text-[10px] text-[#5B7065] flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Permanent</span>
                  </div>
                </div>
              )}
            </div>

            {/* Due Amount & Paid Amount (shown cleanly for single-ticket mode) */}
            {!(memberChits.length > 1 && allocationMode === 'combined') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-[#F0FCF4]/70 p-3.5 rounded-2xl border border-[#DCE8E0]">
                <div>
                  <label className="block text-[11px] font-bold text-[#4B6358] mb-1">
                    Scheduled Due (Month {formData.month})
                  </label>
                  <div className="text-base sm:text-lg font-extrabold text-[#003524]">
                    {formatINR(formData.dueAmount)}
                  </div>
                  <p className="text-[10px] text-[#5B7065]">Auto-fetched from Chit Schedule</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#003524] mb-1">
                    Paid Amount (₹) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    value={formData.paidAmount}
                    onChange={(e) => setFormData({ ...formData, paidAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-[#DCE8E0] rounded-xl text-base font-bold text-[#003524] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                    required
                  />
                </div>
              </div>
            )}

            {/* Payment Mode & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[#003524] mb-1">
                  Payment Mode *
                </label>
                <select
                  value={formData.paymentMode}
                  onChange={(e) => setFormData({ ...formData, paymentMode: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm font-semibold text-[#131E19] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                >
                  <option value="UPI">UPI / GPay / PhonePe</option>
                  <option value="Cash">Cash Receipt</option>
                  <option value="Bank Transfer">Bank Transfer (NEFT/IMPS)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#003524] mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  value={formData.paymentDate}
                  onChange={(e) => setFormData({ ...formData, paymentDate: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm text-[#131E19] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
                  required
                />
              </div>
            </div>

            {/* Reference / Transaction ID */}
            <div>
              <label className="block text-xs font-bold text-[#003524] mb-1">
                Reference / Transaction Number
              </label>
              <input
                type="text"
                placeholder="e.g. UPI Ref / Cash Receipt No"
                value={formData.reference}
                onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
                className="w-full px-3 py-2.5 bg-white border border-[#DCE8E0] rounded-xl text-xs sm:text-sm text-[#131E19] focus:ring-2 focus:ring-[#003524]/20 focus:border-[#003524] min-h-[44px]"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EAF2EC]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#4B6358] bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#003524] hover:bg-[#174D38] rounded-xl shadow-xs transition-colors flex items-center gap-2 min-h-[44px]"
              >
                {submitting && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                <span>Save Payment</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* WhatsApp Payment Confirmation Modal */}
      {isWhatsAppModalOpen && successPayment && selectedMemberObj && (
        <WhatsAppComposerModal
          isOpen={isWhatsAppModalOpen}
          onClose={() => {
            setIsWhatsAppModalOpen(false);
            onClose();
          }}
          member={selectedMemberObj}
          initialMessageType="payment_confirmation"
          selectedMonth={successPayment.month || successPayment.monthNumber || formData.month}
          schedule={schedule}
          paymentRecord={successPayment}
        />
      )}
    </>
  );
};

export default PaymentForm;
