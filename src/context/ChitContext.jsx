import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../services/api';
import { getRelativeTime } from '../utils/date';
import { useAuth } from './AuthContext';
import { resolveActiveCycleMonth, buildScheduleAmountMap } from '../utils/chitCalculations';

const ChitContext = createContext(null);
const SELECTED_MONTH_STORAGE_KEY = 'msr_selected_month';

function readStoredSelectedMonth(chitId, resolvedCycle) {
  try {
    const raw = localStorage.getItem(SELECTED_MONTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || String(parsed.chitId) !== String(chitId)) return null;
    // If the authoritative cycle advanced (e.g. Month 2 -> Month 3), reset to new active cycle
    if (Number(parsed.resolvedCycle) !== Number(resolvedCycle)) return null;
    const m = Number(parsed.month);
    return m >= 1 ? m : null;
  } catch {
    return null;
  }
}

function writeStoredSelectedMonth(chitId, month, resolvedCycle) {
  try {
    localStorage.setItem(
      SELECTED_MONTH_STORAGE_KEY,
      JSON.stringify({
        chitId,
        month: Number(month),
        resolvedCycle: Number(resolvedCycle),
        updatedAt: new Date().toISOString()
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export const ChitProvider = ({ children }) => {
  const { isAuthenticated, loading: authLoading } = useAuth();

  const [baseActiveChit, setBaseActiveChit] = useState({
    chitId: 'CHIT-100K-01',
    chitName: 'MSR Chit — ₹1,00,000',
    chitValue: 100000,
    currentMonth: 1,
    duration: 20,
    memberCount: 20,
    monthlyContribution: 5000,
  });

  const [chitsList, setChitsList] = useState([]);
  const [activeSchedule, setActiveSchedule] = useState([]);
  const [systemSettings, setSystemSettings] = useState(null);
  const [resolvedActiveMonth, setResolvedActiveMonth] = useState(1);
  const [selectedMonthState, setSelectedMonthState] = useState(1);
  const [syncStatus, setSyncStatus] = useState({
    connected: false,
    checking: true,
    error: null,
    sheetName: '',
    lastSyncTime: null,
    relativeSync: ''
  });

  const [toasts, setToasts] = useState([]);
  const [dataVersion, setDataVersion] = useState(1);

  // Modals state accessible across pages
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [isRecordPayoutOpen, setIsRecordPayoutOpen] = useState(false);
  const [isAssignChitOpen, setIsAssignChitOpen] = useState(false);
  const [selectedMonthForAssign, setSelectedMonthForAssign] = useState(null);

  // Trigger toast
  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Invalidate and trigger cross-module reactive synchronization
  const invalidateData = useCallback((entities = ['all']) => {
    try {
      const eList = Array.isArray(entities) ? entities : [entities];
      const isAll = eList.includes('all');

      if (isAll || eList.includes('dashboard')) localStorage.removeItem('msr_dashboard_cache');
      if (isAll || eList.includes('payments')) localStorage.removeItem('msr_payments_cache');
      if (isAll || eList.includes('members')) localStorage.removeItem('msr_members_cache');
      if (isAll || eList.includes('memberships')) localStorage.removeItem('msr_memberships_cache');
      if (isAll || eList.includes('schedule')) localStorage.removeItem('msr_schedule_cache');
      if (isAll || eList.includes('payouts')) localStorage.removeItem('msr_payouts_cache');
      if (isAll || eList.includes('investments')) localStorage.removeItem('msr_extra_investments_cache');
      if (isAll || eList.includes('settings')) localStorage.removeItem('msr_settings_cache');
    } catch {
      // Ignore localStorage exceptions
    }

    setDataVersion((v) => v + 1);
  }, []);

  // Check health and sync with backend (public endpoint, safe before login)
  const checkHealth = useCallback(async () => {
    setSyncStatus((prev) => ({ ...prev, checking: true, error: null }));
    try {
      const res = await api.healthCheck();
      if (res && res.connected && res.status === 'ONLINE') {
        const now = res.lastSync || new Date().toISOString();
        setSyncStatus({
          connected: true,
          checking: false,
          error: null,
          sheetName: res.sheetName || 'MSR CHITS',
          lastSyncTime: now,
          relativeSync: 'Just now'
        });
      } else {
        setSyncStatus({
          connected: false,
          checking: false,
          error: res?.error || 'Connection Error',
          sheetName: '',
          lastSyncTime: null,
          relativeSync: 'Offline'
        });
      }
    } catch (err) {
      setSyncStatus({
        connected: false,
        checking: false,
        error: err.message || 'Connection Error',
        sheetName: '',
        lastSyncTime: null,
        relativeSync: 'Offline'
      });
    }
  }, []);

  const setActiveChit = useCallback((chitObj) => {
    if (!chitObj) return;
    setBaseActiveChit(chitObj);
  }, []);

  const setSelectedMonth = useCallback((monthVal, explicitChitId = null) => {
    const duration = Number(baseActiveChit?.duration || baseActiveChit?.durationMonths) || 20;
    const mNum = Math.max(1, Math.min(duration, Number(monthVal) || 1));
    setSelectedMonthState(mNum);
    const targetChitId = explicitChitId || baseActiveChit?.chitId || 'CHIT-100K-01';
    writeStoredSelectedMonth(targetChitId, mNum, resolvedActiveMonth);
  }, [baseActiveChit, resolvedActiveMonth]);

  // Fetch initial chits, authoritative schedule, and settings (only when authenticated)
  const refreshChits = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [list, settings] = await Promise.all([
        api.getChits(),
        api.getSettings().catch(() => null)
      ]);
      if (settings) setSystemSettings(settings);

      if (Array.isArray(list) && list.length > 0) {
        setChitsList(list);
        const primary = list.find((c) => c.chitId === baseActiveChit?.chitId) || list[0];
        setBaseActiveChit(primary);

        const targetChitId = primary?.chitId || 'CHIT-100K-01';
        const sch = await api.getMonthlySchedule(targetChitId).catch(() => []);
        const scheduleArr = Array.isArray(sch) ? sch : [];
        setActiveSchedule(scheduleArr);

        const resolved = resolveActiveCycleMonth({
          chit: primary,
          schedule: scheduleArr,
          settings: settings || {}
        });
        setResolvedActiveMonth(resolved);

        const stored = readStoredSelectedMonth(targetChitId, resolved);
        const nextSelected = stored || resolved;
        setSelectedMonthState(nextSelected);
        writeStoredSelectedMonth(targetChitId, nextSelected, resolved);
      }
    } catch (e) {
      console.warn('Could not refresh chits', e);
    }
  }, [isAuthenticated, baseActiveChit?.chitId]);

  // Public health check runs once on mount (never invokes protected endpoints)
  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  // Load chits, schedule, and active cycle only AFTER authentication succeeds
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      refreshChits();
    } else if (!authLoading && !isAuthenticated) {
      setChitsList([]);
      setActiveSchedule([]);
      setSystemSettings(null);
    }
  }, [authLoading, isAuthenticated, dataVersion]);

  const monthScheduleMap = useMemo(
    () => buildScheduleAmountMap(baseActiveChit, activeSchedule),
    [baseActiveChit, activeSchedule]
  );

  const activeChit = useMemo(() => {
    const activeInstallment = monthScheduleMap[selectedMonthState] || Number(baseActiveChit?.monthlyContribution || baseActiveChit?.monthlyAmount) || 0;
    return {
      ...baseActiveChit,
      currentMonth: selectedMonthState || resolvedActiveMonth || baseActiveChit?.currentMonth || 1,
      resolvedCurrentMonth: resolvedActiveMonth,
      monthlyContribution: activeInstallment || baseActiveChit?.monthlyContribution || 0,
      monthlyAmount: activeInstallment || baseActiveChit?.monthlyAmount || 0
    };
  }, [baseActiveChit, selectedMonthState, resolvedActiveMonth, monthScheduleMap]);

  const resetToActiveCycle = useCallback(() => {
    setSelectedMonth(resolvedActiveMonth);
  }, [resolvedActiveMonth, setSelectedMonth]);

  // Periodic relative time updater (does NOT trigger health checks or API calls)
  useEffect(() => {
    const interval = setInterval(() => {
      setSyncStatus((prev) => {
        if (!prev.lastSyncTime) return prev;
        return {
          ...prev,
          relativeSync: getRelativeTime(prev.lastSyncTime)
        };
      });
    }, 15000);

    return () => clearInterval(interval);
  }, []);

  return (
    <ChitContext.Provider
      value={{
        activeChit,
        setActiveChit,
        chitsList,
        refreshChits,
        activeSchedule,
        monthScheduleMap,
        selectedMonth: selectedMonthState,
        setSelectedMonth,
        resolvedActiveMonth,
        resetToActiveCycle,
        systemSettings,
        syncStatus,
        checkHealth,
        toasts,
        showToast,
        removeToast,
        dataVersion,
        invalidateData,
        // Global Modals
        isRecordPaymentOpen,
        setIsRecordPaymentOpen,
        isAddMemberOpen,
        setIsAddMemberOpen,
        isRecordPayoutOpen,
        setIsRecordPayoutOpen,
        isAssignChitOpen,
        setIsAssignChitOpen,
        selectedMonthForAssign,
        setSelectedMonthForAssign
      }}
    >
      {children}
    </ChitContext.Provider>
  );
};

export const useChit = () => {
  const context = useContext(ChitContext);
  if (!context) {
    throw new Error('useChit must be used within a ChitProvider');
  }
  return context;
};

export default ChitContext;
