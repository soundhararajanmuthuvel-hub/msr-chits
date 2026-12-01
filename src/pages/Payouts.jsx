import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Send,
  PlusCircle,
  CheckCircle2,
  Clock,
  Calendar,
  Layers,
  ArrowUpRight,
  ShieldCheck,
  MessageSquare,
  Wallet
} from 'lucide-react';
import { api } from '../services/api';
import { formatINR } from '../utils/currency';
import { formatDate } from '../utils/date';
import StatCard from '../components/common/StatCard';
import StatusBadge from '../components/common/StatusBadge';
import DataTable from '../components/common/DataTable';
import PayoutForm from '../components/payouts/PayoutForm';
import WhatsAppComposerModal from '../components/whatsapp/WhatsAppComposerModal';
import LoadingState from '../components/common/LoadingState';
import { useChit } from '../context/ChitContext';

export const Payouts = () => {
  const navigate = useNavigate();
  const { activeChit, selectedMonth, resolvedActiveMonth, isRecordPayoutOpen, setIsRecordPayoutOpen, dataVersion, invalidateData } = useChit();
  const [payouts, setPayouts] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  // WhatsApp composer state
  const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false);
  const [selectedWhatsAppMember, setSelectedWhatsAppMember] = useState(null);
  const [selectedPayoutForWA, setSelectedPayoutForWA] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [list, memberList] = await Promise.all([
        api.getPayouts(),
        api.getMembers()
      ]);
      setPayouts(list || []);
      setMembers(memberList || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [dataVersion]);

  const currentMonthNum = Number(selectedMonth || activeChit?.currentMonth || resolvedActiveMonth || 1);
  const totalPayoutAmount = payouts.reduce((sum, po) => sum + (Number(po.amount) || 0), 0);
  const thisMonthPayout = payouts
    .filter(po => Number(po.month) === currentMonthNum)
    .reduce((sum, po) => sum + (Number(po.amount) || 0), 0);
  const completedCount = payouts.filter(po => po.status === 'Completed').length;

  const columns = [
    {
      header: 'Payout ID',
      accessor: 'payoutId',
      render: (row) => (
        <span className="font-mono text-xs font-bold text-[#5B7065]">
          {row.payoutId || `PAY-${row.month}`}
        </span>
      )
    },
    {
      header: 'Month',
      accessor: 'month',
      render: (row) => (
        <span className="font-bold text-[#003524] px-2.5 py-1 rounded-lg bg-[#F0FCF4] border border-[#DCE8E0] text-xs">
          Month {row.month}
        </span>
      )
    },
    {
      header: 'Chit No',
      accessor: 'chitNo',
      render: (row) => {
        const chitNo = row.chitNo || ('MSR261L' + String(row.month).padStart(2, '0'));
        return (
          <span className="font-mono text-xs font-bold text-[#003524] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
            {chitNo}
          </span>
        );
      }
    },
    {
      header: 'Beneficiary Member',
      accessor: 'memberName',
      render: (row) => (
        <div>
          <span className="font-bold text-[#131E19] text-sm">{row.memberName}</span>
          {row.notes && (
            <span className="text-[10px] text-[#5B7065] block">{row.notes}</span>
          )}
        </div>
      )
    },
    {
      header: 'Payout Amount',
      accessor: 'amount',
      render: (row) => (
        <span className="font-extrabold text-[#003524] text-base">
          {formatINR(row.amount)}
        </span>
      )
    },
    {
      header: 'Funding Source',
      accessor: 'fundingSource',
      render: (row) => {
        const isExtra = String(row.fundingSource || '').toUpperCase().includes('EXTRA');
        return (
          <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase border ${
            isExtra
              ? 'bg-purple-50 text-purple-900 border-purple-200'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
          }`}>
            {isExtra ? 'EXTRA INVESTMENT' : 'CHIT FUND'}
          </span>
        );
      }
    },
    {
      header: 'Disbursed Date',
      accessor: 'payoutDate',
      render: (row) => formatDate(row.payoutDate)
    },
    {
      header: 'Payment Mode',
      accessor: 'paymentMode',
      render: (row) => (
        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-xs font-semibold">
          {row.paymentMode || 'Bank Transfer'}
        </span>
      )
    },
    {
      header: 'UTR / Ref No',
      accessor: 'reference',
      render: (row) => (
        <span className="text-xs font-mono text-[#5B7065]">
          {row.reference || '-'}
        </span>
      )
    },
    {
      header: 'Status',
      accessor: 'status',
      render: (row) => <StatusBadge status={row.status || 'Completed'} />
    },
    {
      header: 'WhatsApp',
      accessor: 'actions',
      render: (row) => {
        const member = members.find(m => m.id === row.memberId || m.name === row.memberName);
        const chitNo = row.chitNo || ('MSR261L' + String(row.month).padStart(2, '0'));
        return (
          <button
            type="button"
            onClick={() => {
              setSelectedPayoutForWA(row);
              setSelectedWhatsAppMember(member || { name: row.memberName, phone: '' });
              setWhatsAppModalOpen(true);
            }}
            title={member?.phone ? "Send WhatsApp Payout Confirmation" : "Phone number required"}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#F0FCF4] text-[#003524] border border-[#DCE8E0] hover:bg-[#003524] hover:text-white transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#25D366]" />
            <span className="hidden sm:inline">Receipt</span>
          </button>
        );
      }
    }
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#DCE8E0] shadow-xs">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#003524] tracking-tight">
            Chit Dividend Payouts
          </h2>
          <p className="text-xs sm:text-sm font-medium text-[#5B7065] mt-1">
            Manage scheduled prize money disbursements and beneficiary allocations
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/collection-payout')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-[#F0FCF4] hover:bg-[#e2f7eb] text-[#003524] border border-[#DCE8E0] text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Wallet className="w-4 h-4 text-[#C9A227]" />
            <span>Collection & Payout Summary</span>
          </button>
          <button
            type="button"
            onClick={() => setIsRecordPayoutOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#003524] hover:bg-[#174D38] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors self-start sm:self-auto cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-[#C9A227]" />
            <span>Record Payout</span>
          </button>
        </div>
      </div>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <StatCard
          title="Total Disbursed"
          value={formatINR(totalPayoutAmount)}
          subtitle="All completed months"
          icon={Send}
          accentColor="primary"
        />

        <StatCard
          title="This Month Payout"
          value={formatINR(thisMonthPayout)}
          subtitle={`Month ${currentMonthNum} Allocation`}
          icon={ArrowUpRight}
          accentColor="gold"
        />

        <StatCard
          title="Completed Payouts"
          value={completedCount}
          subtitle="Months disbursed"
          icon={CheckCircle2}
          accentColor="emerald"
        />

        <StatCard
          title="Pending Months"
          value={20 - completedCount}
          subtitle="Remaining in 20M"
          icon={Clock}
          accentColor="blue"
        />
      </div>

      {/* Payouts Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#003524]">
            Disbursement Ledger
          </h3>
          <span className="text-xs font-semibold text-[#5B7065]">
            {payouts.length} Disbursements
          </span>
        </div>

        <DataTable
          columns={columns}
          data={payouts}
          loading={loading}
          emptyMessage="No payout records yet"
          emptyDescription="Click 'Record Payout' to disburse dividend for the current month."
        />
      </div>

      {/* Payout Modal */}
      <PayoutForm
        isOpen={isRecordPayoutOpen}
        onClose={() => setIsRecordPayoutOpen(false)}
        onSuccess={() => {
          invalidateData(['payouts', 'dashboard', 'cashflow', 'reports', 'profitloss', 'investments']);
          loadData();
        }}
      />

      {/* WhatsApp Composer Modal */}
      {whatsAppModalOpen && (
        <WhatsAppComposerModal
          isOpen={whatsAppModalOpen}
          onClose={() => setWhatsAppModalOpen(false)}
          member={selectedWhatsAppMember}
          initialMessageType="payout_confirmation"
          payoutRecord={selectedPayoutForWA}
        />
      )}
    </div>
  );
};

export default Payouts;
