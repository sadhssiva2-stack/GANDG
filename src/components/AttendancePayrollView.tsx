import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvanceRecord,
  AttendanceEmployeeProfile,
  AttendanceIncentiveRecord,
  AttendanceRecord,
  AttendanceStatus,
  AuthUser,
  DataEntryStore,
  StaffMemberRecord
} from '../types';
import {
  calculateEmployeeMonthlyPayroll,
  calculateWorkedMinutes,
  EmployeeMonthlyPayrollSummary,
  formatDurationMinutes,
  formatMonthLabel,
  formatTime12Hour,
  getDaysInMonth,
  normalizeEmployeeName,
  numberToInrWords,
  ResolvedAttendanceEmployee,
  resolveAttendanceEmployees
} from '../utils/attendancePayroll';
import {
  fetchLiveAttendanceData,
  fetchLiveOfficeStaffRecords
} from '../utils/csvParser';
import {
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleSignIn,
  initGoogleAuth
} from '../utils/googleAuth';
import {
  readOfficeStaffFromGoogleSheet,
  updateOfficeStaffInGoogleSheet
} from '../utils/officeSheetApi';
import {
  attendanceAdvanceToSheetPayload,
  attendanceIncentiveToSheetPayload,
  attendanceProfileToSheetPayload,
  attendanceRecordToSheetPayload,
  AttendanceSheetRowPayload,
  deleteAttendanceRowFromGoogleSheet,
  monthlyPayrollSummaryToSheetPayload,
  ParsedAttendanceSheetData,
  readAttendanceFromGoogleSheet,
  upsertAttendanceRowsToGoogleSheet
} from '../utils/attendanceSheetApi';
import {
  markAppsScriptSyncedIds,
  RECOMMENDED_APPS_SCRIPT_CODE,
  syncBatchWithAppsScript,
  syncWithAppsScript
} from '../utils/appsScriptSync';
import { formatCurrency } from '../utils/dataProcessor';
import {
  Award,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X
} from 'lucide-react';

interface AttendancePayrollViewProps {
  store: DataEntryStore;
  onUpdateStore: (nextStore: DataEntryStore, options?: { skipAutoSync?: boolean }) => Promise<void> | void;
  advances: AdvanceRecord[];
  spreadsheetId?: string;
  syncTrigger?: string | null;
  currentUser: AuthUser;
}

type AttendanceSubTab = 'consolidated' | 'daily' | 'advances_incentives';
type DetailModalTab = 'daily_logs' | 'salary_slip';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}

function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const AttendancePayrollView: React.FC<AttendancePayrollViewProps> = ({
  store,
  onUpdateStore,
  advances,
  spreadsheetId,
  syncTrigger,
  currentUser
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthIso);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIso);
  const [subTab, setSubTab] = useState<AttendanceSubTab>('consolidated');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('Active');

  const [officeStaff, setOfficeStaff] = useState<StaffMemberRecord[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState<boolean>(false);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [isSyncingOfficeOffCol, setIsSyncingOfficeOffCol] = useState<boolean>(false);
  const [copiedAppsScript, setCopiedAppsScript] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Bulk Daily Marking Defaults
  const [bulkInTime, setBulkInTime] = useState<string>('09:00');
  const [bulkOutTime, setBulkOutTime] = useState<string>('18:00');

  // Employee Detail & Individual Salary Slip Modal
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [detailModalTab, setDetailModalTab] = useState<DetailModalTab>('daily_logs');
  const [printMode, setPrintMode] = useState<'consolidated' | 'individual'>('consolidated');

  // Advance Entry Modal
  const [showAdvanceModal, setShowAdvanceModal] = useState<boolean>(false);
  const [advEmployeeId, setAdvEmployeeId] = useState<string>('');
  const [advDate, setAdvDate] = useState<string>(getTodayIso);
  const [advType, setAdvType] = useState<'advance' | 'repayment'>('advance');
  const [advAmount, setAdvAmount] = useState<string>('');
  const [advMode, setAdvMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Salary Deduction'>('Cash');
  const [advNote, setAdvNote] = useState<string>('');

  // Incentive Entry Modal
  const [showIncentiveModal, setShowIncentiveModal] = useState<boolean>(false);
  const [incEmployeeId, setIncEmployeeId] = useState<string>('');
  const [incDate, setIncDate] = useState<string>(getTodayIso);
  const [incAmount, setIncAmount] = useState<string>('');
  const [incReason, setIncReason] = useState<string>('');

  // Add / Edit Employee Salary Profile Modal
  const [showEmployeeModal, setShowEmployeeModal] = useState<boolean>(false);
  const [editingEmployee, setEditingEmployee] = useState<ResolvedAttendanceEmployee | null>(null);
  const [empName, setEmpName] = useState<string>('');
  const [empRole, setEmpRole] = useState<string>('');
  const [empDept, setEmpDept] = useState<string>('');
  const [empPhone, setEmpPhone] = useState<string>('');
  const [empSalary, setEmpSalary] = useState<string>('15000');
  const [empAllowedOff, setEmpAllowedOff] = useState<string>('2');
  const [empJoiningDate, setEmpJoiningDate] = useState<string>(getTodayIso);
  const [empStatus, setEmpStatus] = useState<'Active' | 'Inactive'>('Active');

  const [bgSyncState, setBgSyncState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const lastStaffFetchAtRef = useRef<number>(0);
  const storeRef = useRef<DataEntryStore>(store);
  storeRef.current = store;
  const pendingSyncPayloadsRef = useRef<Map<string, AttendanceSheetRowPayload>>(new Map());
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const syncDebounceTimerRef = useRef<number | null>(null);
  const syncSavedClearTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef<Promise<void>>(Promise.resolve());

  const mergeRemoteAttendanceIntoStore = useCallback(
    async (remote: ParsedAttendanceSheetData, loadedOffice?: StaffMemberRecord[] | null) => {
      const current = storeRef.current;
      let mutated = false;
      const remoteIds: string[] = [];

      const localRecMap = new Map<string, AttendanceRecord>();
      (current.attendanceRecords || []).forEach(r => localRecMap.set(r.id, r));
      remote.attendanceRecords.forEach(r => {
        remoteIds.push(r.id);
        const prev = localRecMap.get(r.id);
        if (!prev || (r.updatedAt || '') > (prev.updatedAt || '')) {
          localRecMap.set(r.id, r);
          mutated = true;
        }
      });

      const localAdvMap = new Map<string, AdvanceRecord>();
      (current.attendanceAdvances || []).forEach(a => localAdvMap.set(a.id, a));
      remote.attendanceAdvances.forEach(a => {
        remoteIds.push(a.id);
        const prev = localAdvMap.get(a.id);
        if (!prev || (a.updatedAt || a.createdAt || '') > (prev.updatedAt || prev.createdAt || '')) {
          localAdvMap.set(a.id, a);
          mutated = true;
        }
      });

      const localIncMap = new Map<string, AttendanceIncentiveRecord>();
      (current.attendanceIncentives || []).forEach(i => localIncMap.set(i.id, i));
      remote.attendanceIncentives.forEach(i => {
        remoteIds.push(i.id);
        const prev = localIncMap.get(i.id);
        if (!prev) {
          localIncMap.set(i.id, i);
          mutated = true;
        }
      });

      const hasAuthoritativeOffice = Array.isArray(loadedOffice) && loadedOffice.length > 0;
      const activeEmpIds = new Set<string>();
      const activeEmpNames = new Set<string>();
      if (hasAuthoritativeOffice) {
        loadedOffice.forEach(s => {
          if (s.id) activeEmpIds.add(s.id);
          const n = normalizeEmployeeName(s.name);
          if (n) activeEmpNames.add(n);
        });
        (current.staffDetails || []).forEach(s => {
          if (s.id) activeEmpIds.add(s.id);
          const n = normalizeEmployeeName(s.name);
          if (n) activeEmpNames.add(n);
        });
      }

      const isKnownEmployeeProfile = (empId: string, profName?: string) => {
        if (!hasAuthoritativeOffice) return true;
        if (activeEmpIds.has(empId)) return true;
        const norm = normalizeEmployeeName(profName || '');
        return Boolean(norm && activeEmpNames.has(norm));
      };

      const nextProfiles = { ...(current.attendanceProfiles || {}) };
      if (hasAuthoritativeOffice) {
        Object.keys(nextProfiles).forEach(empId => {
          if (!isKnownEmployeeProfile(empId, nextProfiles[empId]?.employeeName)) {
            delete nextProfiles[empId];
            mutated = true;
          }
        });
      }

      Object.entries(remote.attendanceProfiles || {}).forEach(([empId, prof]) => {
        remoteIds.push(`prof-${empId}`);
        if (!isKnownEmployeeProfile(empId, prof?.employeeName)) {
          return;
        }
        const prev = nextProfiles[empId];
        if (!prev || (prof.updatedAt || '') > (prev.updatedAt || '')) {
          nextProfiles[empId] = prof;
          mutated = true;
        }
      });

      if (remoteIds.length > 0) {
        void markAppsScriptSyncedIds(remoteIds);
      }

      if (mutated) {
        const nextStore: DataEntryStore = {
          ...current,
          attendanceRecords: Array.from(localRecMap.values()),
          attendanceAdvances: Array.from(localAdvMap.values()),
          attendanceIncentives: Array.from(localIncMap.values()),
          attendanceProfiles: nextProfiles
        };
        storeRef.current = nextStore;
        await onUpdateStore(nextStore, { skipAutoSync: true });
      }
    },
    [onUpdateStore]
  );

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (_user, token) => {
        setGoogleAccessToken(token);
      },
      () => {
        setGoogleAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const loadOfficeStaff = useCallback(async (force: boolean = false) => {
    const now = Date.now();
    if (!force && now - lastStaffFetchAtRef.current < 15000) {
      return;
    }
    lastStaffFetchAtRef.current = now;
    setIsLoadingStaff(true);
    try {
      const token = getGoogleAccessToken();
      const sheetUrl = spreadsheetId
        ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
        : undefined;

      // 1. Load Office Staff (for authoritative Salary column)
      let loadedStaff: StaffMemberRecord[] | null = null;
      if (token) {
        try {
          const oauthRows = await readOfficeStaffFromGoogleSheet(token, spreadsheetId);
          if (Array.isArray(oauthRows) && oauthRows.length > 0) {
            loadedStaff = oauthRows;
          }
        } catch {
          // Fall back to backend /api/office-staff-data & GViz CSV
        }
      }
      if (!loadedStaff) {
        const res = await fetchLiveOfficeStaffRecords(sheetUrl);
        if (Array.isArray(res.data)) {
          loadedStaff = res.data;
        }
      }
      if (loadedStaff) {
        setOfficeStaff(loadedStaff);
      }

      // 2. Load Attendance page records (Daily In/Out, Advances, Incentives, Profiles)
      let remoteAttendance: ParsedAttendanceSheetData | null = null;
      if (token) {
        try {
          remoteAttendance = await readAttendanceFromGoogleSheet(token, spreadsheetId);
        } catch {
          // Fall back to backend /api/attendance-data & GViz CSV
        }
      }
      if (!remoteAttendance) {
        const attRes = await fetchLiveAttendanceData(sheetUrl);
        remoteAttendance = {
          attendanceRecords: attRes.attendanceRecords,
          attendanceAdvances: attRes.attendanceAdvances,
          attendanceIncentives: attRes.attendanceIncentives,
          attendanceProfiles: attRes.attendanceProfiles
        };
      }
      if (remoteAttendance) {
        await mergeRemoteAttendanceIntoStore(remoteAttendance, loadedStaff);
      }
    } catch {
      // Keep local data on network failure
    } finally {
      setIsLoadingStaff(false);
    }
  }, [spreadsheetId, mergeRemoteAttendanceIntoStore]);

  useEffect(() => {
    void loadOfficeStaff(true);
  }, [loadOfficeStaff, syncTrigger]);

  useEffect(() => {
    if (subTab === 'consolidated' || subTab === 'daily') {
      void loadOfficeStaff(false);
    }
  }, [subTab, loadOfficeStaff]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void loadOfficeStaff(false);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadOfficeStaff]);

  // Keep selectedDate aligned inside selectedMonth when month changes
  useEffect(() => {
    if (!selectedDate.startsWith(selectedMonth)) {
      const today = getTodayIso();
      if (today.startsWith(selectedMonth)) {
        setSelectedDate(today);
      } else {
        setSelectedDate(`${selectedMonth}-01`);
      }
    }
  }, [selectedMonth]);

  const attendanceRecords = useMemo(
    () => (Array.isArray(store.attendanceRecords) ? store.attendanceRecords : []),
    [store.attendanceRecords]
  );

  const attendanceAdvances = useMemo(
    () => (Array.isArray(store.attendanceAdvances) ? store.attendanceAdvances : []),
    [store.attendanceAdvances]
  );

  // Merge Attendance-sheet advances with any legacy/Sheet4 advances (attendanceAdvances wins on ID match)
  const mergedAdvances = useMemo(() => {
    const byId = new Map<string, AdvanceRecord>();
    (advances || []).forEach(a => {
      if (a?.id) byId.set(a.id, a);
    });
    attendanceAdvances.forEach(a => {
      if (a?.id) byId.set(a.id, a);
    });
    return Array.from(byId.values());
  }, [attendanceAdvances, advances]);

  const attendanceIncentives = useMemo(
    () => (Array.isArray(store.attendanceIncentives) ? store.attendanceIncentives : []),
    [store.attendanceIncentives]
  );

  const attendanceProfiles = useMemo(
    () =>
      store.attendanceProfiles && typeof store.attendanceProfiles === 'object'
        ? store.attendanceProfiles
        : {},
    [store.attendanceProfiles]
  );

  const employees = useMemo(
    () => resolveAttendanceEmployees(officeStaff, store.staffDetails || [], attendanceProfiles),
    [officeStaff, store.staffDetails, attendanceProfiles]
  );

  const officeMissingAllowedOffColumn = useMemo(
    () => officeStaff.length > 0 && officeStaff.every(s => s.allowedOffDays === undefined),
    [officeStaff]
  );

  const departmentsList = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (e.department.trim()) set.add(e.department.trim());
    });
    return Array.from(set).sort();
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter(emp => {
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (deptFilter !== 'ALL' && emp.department.trim() !== deptFilter) return false;
      if (q) {
        return (
          emp.name.toLowerCase().includes(q) ||
          emp.role.toLowerCase().includes(q) ||
          emp.department.toLowerCase().includes(q) ||
          emp.phone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, searchQuery, deptFilter, statusFilter]);

  const allEmployeesPayrollSummaries = useMemo(() => {
    return employees.map(emp =>
      calculateEmployeeMonthlyPayroll({
        employee: emp,
        month: selectedMonth,
        attendanceRecords,
        advances: mergedAdvances,
        incentives: attendanceIncentives
      })
    );
  }, [employees, selectedMonth, attendanceRecords, mergedAdvances, attendanceIncentives]);

  const payrollSummaries: EmployeeMonthlyPayrollSummary[] = useMemo(() => {
    const filteredIds = new Set(filteredEmployees.map(e => e.id));
    return allEmployeesPayrollSummaries.filter(p => filteredIds.has(p.employee.id));
  }, [allEmployeesPayrollSummaries, filteredEmployees]);

  const selectedPayrollSummary = useMemo(() => {
    if (!selectedEmployeeId) return null;
    return (
      allEmployeesPayrollSummaries.find(p => p.employee.id === selectedEmployeeId) || null
    );
  }, [allEmployeesPayrollSummaries, selectedEmployeeId]);

  const monthDaysCount = useMemo(() => getDaysInMonth(selectedMonth), [selectedMonth]);
  const defaultWorkingBasis = Math.max(1, monthDaysCount - 2);

  // Totals across filtered Consolidated Payroll Table
  const totals = useMemo(() => {
    return payrollSummaries.reduce(
      (acc, item) => {
        acc.baseSalary += item.baseSalary;
        acc.presentDays += item.presentDays;
        acc.offDays += item.offDays;
        acc.absentDays += item.absentDays;
        acc.deductSalary += item.deductSalary;
        acc.incentiveAmount += item.incentiveAmount;
        acc.lessAdvanceSalary += item.lessAdvanceSalary;
        acc.netSalary += item.netSalary;
        return acc;
      },
      {
        baseSalary: 0,
        presentDays: 0,
        offDays: 0,
        absentDays: 0,
        deductSalary: 0,
        incentiveAmount: 0,
        lessAdvanceSalary: 0,
        netSalary: 0
      }
    );
  }, [payrollSummaries]);

  // Daily Attendance lookup for `selectedDate`
  const dailyAttendanceByEmp = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    attendanceRecords.forEach(rec => {
      if (rec.date !== selectedDate) return;
      const key = normalizeEmployeeName(rec.employeeName);
      const prev = map.get(key);
      if (!prev || (rec.updatedAt || '') >= (prev.updatedAt || '')) {
        map.set(key, rec);
      }
    });
    return map;
  }, [attendanceRecords, selectedDate]);

  const dailyCounts = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let off = 0;
    let absent = 0;
    let unmarked = 0;
    filteredEmployees.forEach(emp => {
      const rec = dailyAttendanceByEmp.get(normalizeEmployeeName(emp.name));
      if (!rec) unmarked += 1;
      else if (rec.status === 'Present') present += 1;
      else if (rec.status === 'Half Day') halfDay += 1;
      else if (rec.status === 'Off') off += 1;
      else if (rec.status === 'Absent') absent += 1;
    });
    return { present, halfDay, off, absent, unmarked };
  }, [filteredEmployees, dailyAttendanceByEmp]);

  // Advances & Incentives for selected month across filtered employees
  const filteredMonthAdvances = useMemo(() => {
    const empNames = new Set(filteredEmployees.map(e => normalizeEmployeeName(e.name)));
    return mergedAdvances
      .filter(a => a.isoDate?.startsWith(selectedMonth) && (empNames.size === 0 || empNames.has(normalizeEmployeeName(a.workerName))))
      .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''));
  }, [mergedAdvances, selectedMonth, filteredEmployees]);

  const filteredMonthIncentives = useMemo(() => {
    const empNames = new Set(filteredEmployees.map(e => normalizeEmployeeName(e.name)));
    return attendanceIncentives
      .filter(i => {
        const m = i.month || (i.date ? i.date.slice(0, 7) : '');
        return m === selectedMonth && (empNames.size === 0 || empNames.has(normalizeEmployeeName(i.employeeName)));
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [attendanceIncentives, selectedMonth, filteredEmployees]);

  // Suggestions from Master Tapper / Supervisor lists that aren't in attendance staff yet
  const masterStaffSuggestions = useMemo(() => {
    const existingKeys = new Set(employees.map(e => normalizeEmployeeName(e.name)));
    const suggestions: { name: string; role: string }[] = [];
    const seen = new Set<string>();

    (store.masters?.supervisor || []).forEach(s => {
      const key = normalizeEmployeeName(s.name);
      if (key && !existingKeys.has(key) && !seen.has(key)) {
        seen.add(key);
        suggestions.push({ name: s.name.trim(), role: 'Supervisor' });
      }
    });
    (store.masters?.tapper || []).forEach(t => {
      const key = normalizeEmployeeName(t.name);
      if (key && !existingKeys.has(key) && !seen.has(key)) {
        seen.add(key);
        suggestions.push({ name: t.name.trim(), role: 'Tapper' });
      }
    });
    return suggestions.sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, store.masters]);

  const syncAttendancePayloads = useCallback(
    async (payloads: AttendanceSheetRowPayload[]): Promise<boolean> => {
      if (!payloads || payloads.length === 0) return true;
      const token = getGoogleAccessToken();
      if (token) {
        try {
          await upsertAttendanceRowsToGoogleSheet(token, payloads, spreadsheetId);
          void markAppsScriptSyncedIds(payloads.map(p => p.id));
          return true;
        } catch {
          // Fall back to Apps Script
        }
      }
      const res = await syncBatchWithAppsScript('attendance', payloads, 'update');
      return res.success;
    },
    [spreadsheetId]
  );

  const deleteAttendanceFromSheet = useCallback(
    async (recordId: string): Promise<boolean> => {
      const token = getGoogleAccessToken();
      if (token) {
        try {
          await deleteAttendanceRowFromGoogleSheet(token, recordId, spreadsheetId);
          return true;
        } catch {
          // Fall back to Apps Script
        }
      }
      const res = await syncWithAppsScript({
        action: 'delete',
        sheet: 'attendance',
        id: recordId
      });
      return res.success;
    },
    [spreadsheetId]
  );

  const flushAttendanceSyncQueue = useCallback(() => {
    if (syncDebounceTimerRef.current !== null) {
      window.clearTimeout(syncDebounceTimerRef.current);
      syncDebounceTimerRef.current = null;
    }

    const payloads = Array.from(pendingSyncPayloadsRef.current.values());
    const deleteIds = Array.from(pendingDeleteIdsRef.current.values());
    if (payloads.length === 0 && deleteIds.length === 0) return Promise.resolve();

    pendingSyncPayloadsRef.current.clear();
    pendingDeleteIdsRef.current.clear();

    setBgSyncState('saving');
    if (syncSavedClearTimerRef.current !== null) {
      window.clearTimeout(syncSavedClearTimerRef.current);
      syncSavedClearTimerRef.current = null;
    }

    const job = syncInFlightRef.current.then(async () => {
      try {
        for (const delId of deleteIds) {
          await deleteAttendanceFromSheet(delId);
        }
        if (payloads.length > 0) {
          await syncAttendancePayloads(payloads);
        }
      } catch (err) {
        console.warn('Background attendance sheet sync notice:', err);
      } finally {
        if (pendingSyncPayloadsRef.current.size === 0 && pendingDeleteIdsRef.current.size === 0) {
          setBgSyncState('saved');
          syncSavedClearTimerRef.current = window.setTimeout(() => {
            setBgSyncState('idle');
          }, 2200);
        }
      }
    });

    syncInFlightRef.current = job;
    return job;
  }, [deleteAttendanceFromSheet, syncAttendancePayloads]);

  const queueAttendanceSyncPayloads = useCallback(
    (payloads: AttendanceSheetRowPayload[], delayMs: number = 450) => {
      payloads.forEach(p => {
        if (!p?.id) return;
        pendingDeleteIdsRef.current.delete(p.id);
        pendingSyncPayloadsRef.current.set(p.id, p);
      });
      if (syncDebounceTimerRef.current !== null) {
        window.clearTimeout(syncDebounceTimerRef.current);
      }
      syncDebounceTimerRef.current = window.setTimeout(() => {
        void flushAttendanceSyncQueue();
      }, delayMs);
    },
    [flushAttendanceSyncQueue]
  );

  const queueAttendanceDelete = useCallback(
    (recordId: string, summaryPayload?: AttendanceSheetRowPayload, delayMs: number = 350) => {
      if (recordId) {
        pendingSyncPayloadsRef.current.delete(recordId);
        pendingDeleteIdsRef.current.add(recordId);
      }
      if (summaryPayload?.id) {
        pendingDeleteIdsRef.current.delete(summaryPayload.id);
        pendingSyncPayloadsRef.current.set(summaryPayload.id, summaryPayload);
      }
      if (syncDebounceTimerRef.current !== null) {
        window.clearTimeout(syncDebounceTimerRef.current);
      }
      syncDebounceTimerRef.current = window.setTimeout(() => {
        void flushAttendanceSyncQueue();
      }, delayMs);
    },
    [flushAttendanceSyncQueue]
  );

  useEffect(() => {
    const onPageHide = () => {
      void flushAttendanceSyncQueue();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (syncSavedClearTimerRef.current !== null) {
        window.clearTimeout(syncSavedClearTimerRef.current);
      }
      void flushAttendanceSyncQueue();
    };
  }, [flushAttendanceSyncQueue]);

  const buildSummaryPayloadForEmployee = useCallback(
    (
      emp: ResolvedAttendanceEmployee,
      month: string,
      nextRecords: AttendanceRecord[],
      nextAdvances: AdvanceRecord[],
      nextIncentives: AttendanceIncentiveRecord[]
    ): AttendanceSheetRowPayload => {
      const summary = calculateEmployeeMonthlyPayroll({
        employee: emp,
        month,
        attendanceRecords: nextRecords,
        advances: nextAdvances,
        incentives: nextIncentives
      });
      return monthlyPayrollSummaryToSheetPayload(summary, currentUser.username);
    },
    [currentUser.username]
  );

  const upsertAttendanceEntry = (
    emp: ResolvedAttendanceEmployee,
    dateIso: string,
    patch: Partial<{ status: AttendanceStatus; inTime: string; outTime: string; remarks: string }>
  ) => {
    const latestRecords = Array.isArray(storeRef.current.attendanceRecords)
      ? storeRef.current.attendanceRecords
      : attendanceRecords;
    const empKey = normalizeEmployeeName(emp.name);
    const existing = latestRecords.find(
      r =>
        r.date === dateIso &&
        (r.employeeId === emp.id || normalizeEmployeeName(r.employeeName) === empKey)
    );

    const nextStatus: AttendanceStatus = patch.status ?? existing?.status ?? 'Present';
    const needsTime = nextStatus === 'Present' || nextStatus === 'Half Day';
    const nextInTime = needsTime
      ? patch.inTime ?? existing?.inTime ?? bulkInTime ?? '09:00'
      : '';
    const nextOutTime = needsTime
      ? patch.outTime ?? existing?.outTime ?? (nextStatus === 'Half Day' ? '13:30' : bulkOutTime ?? '18:00')
      : '';
    const workedMinutes = needsTime ? calculateWorkedMinutes(nextInTime, nextOutTime) : 0;

    const updatedRecord: AttendanceRecord = {
      id: existing?.id || `att-${dateIso}-${emp.id}`,
      employeeId: emp.id,
      employeeName: emp.name,
      date: dateIso,
      status: nextStatus,
      inTime: nextInTime,
      outTime: nextOutTime,
      workedMinutes,
      remarks: patch.remarks !== undefined ? patch.remarks : existing?.remarks || '',
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser.username
    };

    const filtered = latestRecords.filter(
      r =>
        !(
          r.date === dateIso &&
          (r.employeeId === emp.id || normalizeEmployeeName(r.employeeName) === empKey)
        )
    );

    const nextRecords = [updatedRecord, ...filtered];
    const nextStore: DataEntryStore = {
      ...storeRef.current,
      attendanceRecords: nextRecords
    };
    storeRef.current = nextStore;

    // Instant UI & local/API store update (never block button click on Google Sheet network latency)
    void onUpdateStore(nextStore, { skipAutoSync: true });

    const month = dateIso.slice(0, 7) || selectedMonth;
    const payloads = [
      attendanceRecordToSheetPayload(updatedRecord, emp.monthlySalary),
      buildSummaryPayloadForEmployee(emp, month, nextRecords, mergedAdvances, attendanceIncentives)
    ];

    const isRemarksOnlyEdit =
      patch.remarks !== undefined &&
      patch.status === undefined &&
      patch.inTime === undefined &&
      patch.outTime === undefined;

    queueAttendanceSyncPayloads(payloads, isRemarksOnlyEdit ? 700 : 450);
  };

  const handleBulkMarkPresent = () => {
    const activeUnmarked = filteredEmployees.filter(emp => {
      if (emp.status !== 'Active') return false;
      return !dailyAttendanceByEmp.has(normalizeEmployeeName(emp.name));
    });
    if (activeUnmarked.length === 0) {
      setStatusBanner({ tone: 'error', text: 'All active employees already have attendance marked for this date.' });
      return;
    }

    const latestRecords = Array.isArray(storeRef.current.attendanceRecords)
      ? storeRef.current.attendanceRecords
      : attendanceRecords;
    const now = new Date().toISOString();
    const workedMinutes = calculateWorkedMinutes(bulkInTime, bulkOutTime);
    const newRecords: AttendanceRecord[] = activeUnmarked.map(emp => ({
      id: `att-${selectedDate}-${emp.id}`,
      employeeId: emp.id,
      employeeName: emp.name,
      date: selectedDate,
      status: 'Present',
      inTime: bulkInTime,
      outTime: bulkOutTime,
      workedMinutes,
      remarks: '',
      updatedAt: now,
      updatedBy: currentUser.username
    }));

    const nextRecords = [...newRecords, ...latestRecords];
    const nextStore: DataEntryStore = {
      ...storeRef.current,
      attendanceRecords: nextRecords
    };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });

    const empById = new Map(activeUnmarked.map(e => [e.id, e]));
    const month = selectedDate.slice(0, 7) || selectedMonth;
    const payloads: AttendanceSheetRowPayload[] = [
      ...newRecords.map(r => attendanceRecordToSheetPayload(r, empById.get(r.employeeId)?.monthlySalary)),
      ...activeUnmarked.map(emp =>
        buildSummaryPayloadForEmployee(emp, month, nextRecords, mergedAdvances, attendanceIncentives)
      )
    ];

    queueAttendanceSyncPayloads(payloads, 200);
    setStatusBanner({
      tone: 'success',
      text: `Marked ${newRecords.length} unmarked active staff as Present (${formatTime12Hour(bulkInTime)} – ${formatTime12Hour(bulkOutTime)}) on ${formatDisplayDate(selectedDate)}.`
    });
  };

  const handleClearDayAttendance = (emp: ResolvedAttendanceEmployee, dateIso: string) => {
    const latestRecords = Array.isArray(storeRef.current.attendanceRecords)
      ? storeRef.current.attendanceRecords
      : attendanceRecords;
    const empKey = normalizeEmployeeName(emp.name);
    const targetRec = latestRecords.find(
      r =>
        r.date === dateIso &&
        (r.employeeId === emp.id || normalizeEmployeeName(r.employeeName) === empKey)
    );
    const nextRecords = latestRecords.filter(
      r =>
        !(
          r.date === dateIso &&
          (r.employeeId === emp.id || normalizeEmployeeName(r.employeeName) === empKey)
        )
    );
    const nextStore: DataEntryStore = { ...storeRef.current, attendanceRecords: nextRecords };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });

    const deletedId = targetRec?.id || `att-${dateIso}-${emp.id}`;
    const month = dateIso.slice(0, 7) || selectedMonth;
    queueAttendanceDelete(
      deletedId,
      buildSummaryPayloadForEmployee(emp, month, nextRecords, mergedAdvances, attendanceIncentives)
    );
  };

  const openAdvanceModalFor = (empId?: string) => {
    const target = empId || filteredEmployees[0]?.id || employees[0]?.id || '';
    setAdvEmployeeId(target);
    setAdvDate(selectedDate.startsWith(selectedMonth) ? selectedDate : `${selectedMonth}-01`);
    setAdvType('advance');
    setAdvAmount('');
    setAdvMode('Cash');
    setAdvNote('');
    setShowAdvanceModal(true);
  };

  const handleSaveAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(x => x.id === advEmployeeId);
    const amountNum = Number(advAmount);
    if (!emp || !amountNum || amountNum <= 0) {
      setStatusBanner({ tone: 'error', text: 'Select an employee and enter a valid advance amount.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const newAdvance: AdvanceRecord = {
      id: `adv-att-${Date.now()}`,
      date: formatDisplayDate(advDate),
      isoDate: advDate,
      workerName: emp.name,
      site: emp.department || emp.role || 'Office / Estate',
      type: advType,
      amount: Math.round(amountNum * 100) / 100,
      paymentMode: advMode,
      note: advNote.trim() || (advType === 'advance' ? 'Salary Advance' : 'Advance Recovery'),
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'attendance'
    };

    const nextAttendanceAdvances = [newAdvance, ...attendanceAdvances];
    const nextStore: DataEntryStore = {
      ...storeRef.current,
      attendanceAdvances: nextAttendanceAdvances
    };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });
    setShowAdvanceModal(false);

    const nextMergedAdvances = [newAdvance, ...mergedAdvances.filter(a => a.id !== newAdvance.id)];
    const advMonth = advDate ? advDate.slice(0, 7) : selectedMonth;
    queueAttendanceSyncPayloads(
      [
        attendanceAdvanceToSheetPayload(newAdvance, emp.id, currentUser.username),
        buildSummaryPayloadForEmployee(emp, advMonth, attendanceRecords, nextMergedAdvances, attendanceIncentives)
      ],
      150
    );

    setStatusBanner({
      tone: 'success',
      text: `${advType === 'advance' ? 'Advance' : 'Repayment'} of ${formatCurrency(amountNum)} recorded for ${emp.name}.`
    });
  };

  const handleDeleteLocalAdvance = (advanceId: string) => {
    const target = mergedAdvances.find(a => a.id === advanceId);
    const nextAttendanceAdvances = attendanceAdvances.filter(a => a.id !== advanceId);
    const nextLegacyAdvances = (storeRef.current.advances || []).filter(a => a.id !== advanceId);
    const nextStore: DataEntryStore = {
      ...storeRef.current,
      attendanceAdvances: nextAttendanceAdvances,
      advances: nextLegacyAdvances
    };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });

    let summaryPayload: AttendanceSheetRowPayload | undefined;
    if (target) {
      const emp = employees.find(
        e => normalizeEmployeeName(e.name) === normalizeEmployeeName(target.workerName)
      );
      if (emp) {
        const nextMerged = mergedAdvances.filter(a => a.id !== advanceId);
        const advMonth = target.isoDate ? target.isoDate.slice(0, 7) : selectedMonth;
        summaryPayload = buildSummaryPayloadForEmployee(
          emp,
          advMonth,
          attendanceRecords,
          nextMerged,
          attendanceIncentives
        );
      }
    }

    queueAttendanceDelete(advanceId, summaryPayload, 150);
    setStatusBanner({ tone: 'success', text: 'Advance entry removed.' });
  };

  const openIncentiveModalFor = (empId?: string) => {
    const target = empId || filteredEmployees[0]?.id || employees[0]?.id || '';
    setIncEmployeeId(target);
    setIncDate(selectedDate.startsWith(selectedMonth) ? selectedDate : `${selectedMonth}-01`);
    setIncAmount('');
    setIncReason('');
    setShowIncentiveModal(true);
  };

  const handleSaveIncentive = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(x => x.id === incEmployeeId);
    const amountNum = Number(incAmount);
    if (!emp || !amountNum || amountNum <= 0) {
      setStatusBanner({ tone: 'error', text: 'Select an employee and enter a valid incentive amount.' });
      return;
    }

    const month = incDate ? incDate.slice(0, 7) : selectedMonth;
    const newInc: AttendanceIncentiveRecord = {
      id: `inc-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      month,
      date: incDate,
      amount: Math.round(amountNum * 100) / 100,
      reason: incReason.trim() || 'Monthly Performance Incentive',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.username
    };

    const nextIncentives = [newInc, ...attendanceIncentives];
    const nextStore: DataEntryStore = {
      ...storeRef.current,
      attendanceIncentives: nextIncentives
    };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });
    setShowIncentiveModal(false);

    queueAttendanceSyncPayloads(
      [
        attendanceIncentiveToSheetPayload(newInc),
        buildSummaryPayloadForEmployee(emp, month, attendanceRecords, mergedAdvances, nextIncentives)
      ],
      150
    );

    setStatusBanner({
      tone: 'success',
      text: `Incentive of ${formatCurrency(amountNum)} added for ${emp.name} (${formatMonthLabel(month)}).`
    });
  };

  const handleDeleteIncentive = (incId: string) => {
    const target = attendanceIncentives.find(i => i.id === incId);
    const nextIncentives = attendanceIncentives.filter(i => i.id !== incId);
    const nextStore: DataEntryStore = { ...storeRef.current, attendanceIncentives: nextIncentives };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });

    let summaryPayload: AttendanceSheetRowPayload | undefined;
    if (target) {
      const emp = employees.find(
        e => e.id === target.employeeId || normalizeEmployeeName(e.name) === normalizeEmployeeName(target.employeeName)
      );
      if (emp) {
        const incMonth = target.month || (target.date ? target.date.slice(0, 7) : selectedMonth);
        summaryPayload = buildSummaryPayloadForEmployee(
          emp,
          incMonth,
          attendanceRecords,
          mergedAdvances,
          nextIncentives
        );
      }
    }

    queueAttendanceDelete(incId, summaryPayload, 150);
    setStatusBanner({ tone: 'success', text: 'Incentive entry removed.' });
  };

  const openEditEmployeeModal = (emp: ResolvedAttendanceEmployee) => {
    setEditingEmployee(emp);
    setEmpName(emp.name);
    setEmpRole(emp.role);
    setEmpDept(emp.department);
    setEmpPhone(emp.phone);
    setEmpSalary(String(emp.monthlySalary || 0));
    setEmpAllowedOff(String(emp.allowedOffDays ?? 2));
    setEmpJoiningDate(emp.joiningDate || getTodayIso());
    setEmpStatus(emp.status);
    setShowEmployeeModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = empName.trim();
    const salaryNum = Math.max(0, Number(empSalary) || 0);
    const allowedOffNum = Math.max(0, Number(empAllowedOff) || 0);
    if (!cleanName) {
      setStatusBanner({ tone: 'error', text: 'Employee name is required.' });
      return;
    }

    const now = new Date().toISOString();
    const empId = editingEmployee?.id || `staff-${Date.now()}`;
    const isOfficeEmployee = editingEmployee?.source === 'office';

    const nextProfile: AttendanceEmployeeProfile = {
      employeeId: empId,
      employeeName: cleanName,
      ...(isOfficeEmployee ? {} : { monthlySalary: salaryNum }),
      allowedOffDays: allowedOffNum,
      role: empRole.trim(),
      department: empDept.trim(),
      status: empStatus,
      updatedAt: now
    };

    const nextProfiles = {
      ...attendanceProfiles,
      [empId]: nextProfile
    };

    if (isOfficeEmployee && editingEmployee) {
      const existingOffice = officeStaff.find(
        s => s.id === empId || normalizeEmployeeName(s.name) === normalizeEmployeeName(editingEmployee.name)
      );
      const updatedOfficeRecord: StaffMemberRecord = {
        id: existingOffice?.id || empId,
        name: cleanName,
        role: empRole.trim(),
        department: empDept.trim(),
        phone: empPhone.trim(),
        email: existingOffice?.email || editingEmployee.email || '',
        address: existingOffice?.address || '',
        joiningDate: empJoiningDate,
        salary: salaryNum,
        allowedOffDays: allowedOffNum,
        status: empStatus,
        remarks: existingOffice?.remarks || '',
        createdAt: existingOffice?.createdAt || now,
        updatedAt: now,
        source: 'office'
      };

      let officeSynced = false;
      let officeHasAllowedOffCol = false;
      const token = getGoogleAccessToken();
      if (token) {
        try {
          await updateOfficeStaffInGoogleSheet(token, updatedOfficeRecord, spreadsheetId);
          officeSynced = true;
          officeHasAllowedOffCol = true;
        } catch {
          // Fall back to Apps Script
        }
      }
      if (!officeSynced) {
        const scriptRes = await syncWithAppsScript({
          action: 'update',
          sheet: 'office',
          record: updatedOfficeRecord
        });
        officeSynced = scriptRes.success;
        officeHasAllowedOffCol = Boolean(scriptRes.data?.hasOfficeAllowedOff);
      }

      setOfficeStaff(prev => {
        const exists = prev.some(s => s.id === updatedOfficeRecord.id);
        return exists
          ? prev.map(s => (s.id === updatedOfficeRecord.id ? updatedOfficeRecord : s))
          : [updatedOfficeRecord, ...prev];
      });

      const resolvedEmpForSummary: ResolvedAttendanceEmployee = {
        ...editingEmployee,
        name: cleanName,
        role: empRole.trim(),
        department: empDept.trim(),
        phone: empPhone.trim(),
        joiningDate: empJoiningDate,
        monthlySalary: salaryNum,
        allowedOffDays: allowedOffNum,
        status: empStatus,
        allowedOffSource: officeHasAllowedOffCol ? 'office_sheet' : 'payroll_profile'
      };
      const attSynced = await syncAttendancePayloads([
        attendanceProfileToSheetPayload(
          { ...nextProfile, monthlySalary: salaryNum },
          currentUser.username
        ),
        buildSummaryPayloadForEmployee(
          resolvedEmpForSummary,
          selectedMonth,
          attendanceRecords,
          mergedAdvances,
          attendanceIncentives
        )
      ]);

      await onUpdateStore(
        {
          ...storeRef.current,
          attendanceProfiles: nextProfiles
        },
        officeSynced && attSynced ? { skipAutoSync: true } : undefined
      );
      setShowEmployeeModal(false);
      setStatusBanner({
        tone: 'success',
        text: officeHasAllowedOffCol
          ? `${cleanName} updated in Google Sheet (Office & Attendance pages) with salary ${formatCurrency(salaryNum)} (${allowedOffNum} paid off days/month).`
          : `${cleanName} saved with ${allowedOffNum} paid off days/month in Payroll Profile. Sign in with Google or update Code.gs to add the "Allowed Off Days" column to the Office page.`
      });
      return;
    }

    const existingStaffList = Array.isArray(storeRef.current.staffDetails) ? storeRef.current.staffDetails : [];
    const matchIdx = existingStaffList.findIndex(
      s => s.id === empId || normalizeEmployeeName(s.name) === normalizeEmployeeName(cleanName)
    );

    let nextStaffDetails = [...existingStaffList];
    if (matchIdx >= 0) {
      nextStaffDetails[matchIdx] = {
        ...nextStaffDetails[matchIdx],
        name: cleanName,
        role: empRole.trim(),
        department: empDept.trim(),
        phone: empPhone.trim(),
        joiningDate: empJoiningDate,
        salary: salaryNum,
        allowedOffDays: allowedOffNum,
        status: empStatus,
        updatedAt: now
      };
    } else if (!editingEmployee || editingEmployee.source === 'local') {
      const newStaff: StaffMemberRecord = {
        id: empId,
        name: cleanName,
        role: empRole.trim(),
        department: empDept.trim(),
        phone: empPhone.trim(),
        email: '',
        address: '',
        joiningDate: empJoiningDate,
        salary: salaryNum,
        allowedOffDays: allowedOffNum,
        status: empStatus,
        remarks: 'Added from Attendance & Payroll',
        createdAt: now,
        source: 'local'
      };
      nextStaffDetails = [newStaff, ...nextStaffDetails];
    }

    const nextStore: DataEntryStore = {
      ...storeRef.current,
      staffDetails: nextStaffDetails,
      attendanceProfiles: nextProfiles
    };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });
    setShowEmployeeModal(false);
    const localSummaryPayload = buildSummaryPayloadForEmployee(
      {
        id: empId,
        name: cleanName,
        role: empRole.trim(),
        department: empDept.trim(),
        phone: empPhone.trim(),
        email: editingEmployee?.email || '',
        joiningDate: empJoiningDate,
        monthlySalary: salaryNum,
        allowedOffDays: allowedOffNum,
        allowedOffSource: 'payroll_profile',
        status: empStatus,
        source: editingEmployee?.source || 'local'
      },
      selectedMonth,
      attendanceRecords,
      mergedAdvances,
      attendanceIncentives
    );
    queueAttendanceSyncPayloads(
      [attendanceProfileToSheetPayload(nextProfile, currentUser.username), localSummaryPayload],
      150
    );
    setStatusBanner({
      tone: 'success',
      text: `${cleanName} saved with monthly salary ${formatCurrency(salaryNum)} (${allowedOffNum} paid off days/month).`
    });
  };

  const handleImportSuggestedEmployee = (suggestion: { name: string; role: string }) => {
    const now = new Date().toISOString();
    const empId = `staff-imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newStaff: StaffMemberRecord = {
      id: empId,
      name: suggestion.name,
      role: suggestion.role,
      department: suggestion.role,
      phone: '',
      email: '',
      address: '',
      joiningDate: getTodayIso(),
      salary: 15000,
      status: 'Active',
      remarks: 'Imported to Attendance & Payroll',
      createdAt: now,
      source: 'local'
    };
    const nextProfile: AttendanceEmployeeProfile = {
      employeeId: empId,
      employeeName: suggestion.name,
      monthlySalary: 15000,
      allowedOffDays: 2,
      role: suggestion.role,
      department: suggestion.role,
      status: 'Active',
      updatedAt: now
    };
    const nextProfiles = {
      ...attendanceProfiles,
      [empId]: nextProfile
    };
    const nextStore: DataEntryStore = {
      ...storeRef.current,
      staffDetails: [newStaff, ...(storeRef.current.staffDetails || [])],
      attendanceProfiles: nextProfiles
    };
    storeRef.current = nextStore;
    void onUpdateStore(nextStore, { skipAutoSync: true });
    queueAttendanceSyncPayloads([attendanceProfileToSheetPayload(nextProfile, currentUser.username)], 150);
    setStatusBanner({
      tone: 'success',
      text: `Enrolled ${suggestion.name} (${suggestion.role}) with default ₹15,000 monthly salary.`
    });
  };

  const handleSyncAllAttendanceToSheet = async () => {
    setIsLoadingStaff(true);
    try {
      await flushAttendanceSyncQueue();
      const empById = new Map(employees.map(e => [e.id, e]));
      const payloads: AttendanceSheetRowPayload[] = [
        ...attendanceRecords.map(r => attendanceRecordToSheetPayload(r, empById.get(r.employeeId)?.monthlySalary)),
        ...attendanceAdvances.map(a => {
          const emp = employees.find(
            e => normalizeEmployeeName(e.name) === normalizeEmployeeName(a.workerName)
          );
          return attendanceAdvanceToSheetPayload(a, emp?.id, currentUser.username);
        }),
        ...attendanceIncentives.map(inc => attendanceIncentiveToSheetPayload(inc)),
        ...Object.values(attendanceProfiles)
          .filter(
            p =>
              empById.has(p.employeeId) ||
              employees.some(e => normalizeEmployeeName(e.name) === normalizeEmployeeName(p.employeeName))
          )
          .map(p => attendanceProfileToSheetPayload(p, currentUser.username)),
        ...allEmployeesPayrollSummaries.map(s =>
          monthlyPayrollSummaryToSheetPayload(s, currentUser.username)
        )
      ];

      let pushedOk = true;
      if (payloads.length > 0) {
        pushedOk = await syncAttendancePayloads(payloads);
      }

      await loadOfficeStaff(true);
      setStatusBanner({
        tone: pushedOk ? 'success' : 'error',
        text: pushedOk
          ? `Synced ${payloads.length} attendance & payroll entry(s) with the Google Sheet Attendance & Office pages.`
          : 'Reloaded Google Sheet data. To push Attendance rows via Apps Script, ensure the updated Code.gs is deployed or sign in with Google.'
      });
    } finally {
      setIsLoadingStaff(false);
    }
  };

  const handleAddAllowedOffColumnToOfficeSheet = async () => {
    setIsSyncingOfficeOffCol(true);
    try {
      let token = getGoogleAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
        setGoogleAccessToken(token);
      }
      if (!token) {
        setStatusBanner({ tone: 'error', text: 'Google sign-in did not complete. Please try again.' });
        return;
      }

      const freshOfficeRows = await readOfficeStaffFromGoogleSheet(token, spreadsheetId);
      const resolvedById = new Map(employees.map(e => [e.id, e]));
      const resolvedByName = new Map(employees.map(e => [normalizeEmployeeName(e.name), e]));

      let updatedCount = 0;
      for (const row of freshOfficeRows) {
        if (row.allowedOffDays === undefined) {
          const matched = resolvedById.get(row.id) || resolvedByName.get(normalizeEmployeeName(row.name));
          const targetAllowedOff = matched?.allowedOffDays !== undefined ? matched.allowedOffDays : 2;
          await updateOfficeStaffInGoogleSheet(
            token,
            {
              ...row,
              allowedOffDays: targetAllowedOff,
              updatedAt: row.updatedAt || new Date().toISOString()
            },
            spreadsheetId
          );
          updatedCount += 1;
        }
      }

      await loadOfficeStaff(true);
      setStatusBanner({
        tone: 'success',
        text:
          updatedCount > 0
            ? `Added "Allowed Off Days" column to the Office page and updated ${updatedCount} employee record(s).`
            : 'Verified "Allowed Off Days" column on the Office page.'
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401') || msg.toLowerCase().includes('unauthenticated')) {
        clearCachedAccessToken();
        setGoogleAccessToken(null);
        setStatusBanner({ tone: 'error', text: 'Google session expired. Please sign in again.' });
      } else {
        setStatusBanner({ tone: 'error', text: msg || 'Could not update Office page in Google Sheets.' });
      }
    } finally {
      setIsSyncingOfficeOffCol(false);
    }
  };

  const handleExportConsolidatedCsv = () => {
    const headers = [
      'Employee Name',
      'Role',
      'Department',
      'Month',
      'Days In Month',
      'Paid Off Allowance',
      'Working Days Basis',
      'Base Salary',
      'Per Day Rate',
      'Days Present',
      'Half Days',
      'Off Days Taken',
      'Extra Off Days',
      'Absent Days',
      'Deduct Salary',
      'Incentive',
      'Less Advance Salary',
      'Net Salary'
    ];

    const rows = payrollSummaries.map(p => [
      p.employee.name,
      p.employee.role,
      p.employee.department,
      p.month,
      p.daysInMonth,
      p.allowedOffDays,
      p.workingDaysBasis,
      p.baseSalary.toFixed(2),
      p.perDaySalary.toFixed(2),
      p.presentDays,
      p.halfDays,
      p.offDays,
      p.extraOffDays,
      p.absentDays,
      p.deductSalary.toFixed(2),
      p.incentiveAmount.toFixed(2),
      p.lessAdvanceSalary.toFixed(2),
      p.netSalary.toFixed(2)
    ]);

    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map(r => r.map(escapeCsvCell).join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `consolidated_salary_slip_${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const triggerPrint = (mode: 'consolidated' | 'individual') => {
    setPrintMode(mode);
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const openEmployeeModalDetail = (empId: string, initialTab: DetailModalTab) => {
    setSelectedEmployeeId(empId);
    setDetailModalTab(initialTab);
  };

  return (
    <div className="space-y-6">
      {/* Header & Month / Action Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-5 h-5 text-blue-600 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">
              Attendance &amp; Monthly Payroll
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatMonthLabel(selectedMonth)} · {monthDaysCount} calendar days · Paid Off limit per Staff Details (excess Off deducted) ·{' '}
            {defaultWorkingBasis} working days default basis (Monthly Salary ÷ (Days − Allowed Off))
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <label htmlFor="attendance-month-picker" className="text-xs font-medium text-slate-600">
              Period
            </label>
            <input
              id="attendance-month-picker"
              type="month"
              value={selectedMonth}
              onChange={e => e.target.value && setSelectedMonth(e.target.value)}
              className="text-xs font-semibold text-slate-900 bg-transparent focus:outline-none tabular-nums"
            />
          </div>

          <button
            type="button"
            onClick={() => openAdvanceModalFor()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5 text-amber-600" />
            <span>Give Advance</span>
          </button>

          <button
            type="button"
            onClick={() => openIncentiveModalFor()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap"
          >
            <Award className="w-3.5 h-3.5 text-emerald-600" />
            <span>Add Incentive</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          className={`no-print flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            statusBanner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-slate-500 hover:text-slate-800"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Office Sheet Missing Allowed Off Column Banner */}
      {officeMissingAllowedOffColumn && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
          <div className="space-y-0.5">
            <p className="font-semibold">
              &quot;Allowed Off Days&quot; column is not on the Office page of your Google Sheet yet
            </p>
            <p className="text-amber-800">
              Currently showing fallback defaults (2/month) unless saved per employee. Sign in with Google to add the Allowed Off Days column to all {officeStaff.length} staff rows automatically, or copy &amp; redeploy the updated Code.gs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(RECOMMENDED_APPS_SCRIPT_CODE)
                  .then(() => {
                    setCopiedAppsScript(true);
                    window.setTimeout(() => setCopiedAppsScript(false), 2500);
                  })
                  .catch(() => {});
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-950 font-semibold whitespace-nowrap"
            >
              {copiedAppsScript ? 'Copied Code.gs!' : 'Copy Updated Code.gs'}
            </button>
            <button
              type="button"
              onClick={() => void handleAddAllowedOffColumnToOfficeSheet()}
              disabled={isSyncingOfficeOffCol}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold whitespace-nowrap"
            >
              {isSyncingOfficeOffCol
                ? 'Updating Office Sheet...'
                : googleAccessToken
                ? 'Add Allowed Off Column to Office Sheet'
                : 'Sign in with Google & Sync Office Column'}
            </button>
          </div>
        </div>
      )}

      {/* 4-Card Summary Strip */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Staff in Period</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {payrollSummaries.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {employees.filter(e => e.status === 'Active').length} active · {employees.length} total staff
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Base Salary + Incentives</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatCurrency(totals.baseSalary + totals.incentiveAmount)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Base {formatCurrency(totals.baseSalary)} · Incentive +{formatCurrency(totals.incentiveAmount)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Deductions &amp; Advances</span>
            <Wallet className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
            -{formatCurrency(totals.deductSalary + totals.lessAdvanceSalary)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Salary deduct {formatCurrency(totals.deductSalary)} · Advance {formatCurrency(totals.lessAdvanceSalary)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Total Net Salary Payable</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
            {formatCurrency(totals.netSalary)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {totals.presentDays} present · {totals.offDays} off · {totals.absentDays} absent days
          </p>
        </div>
      </div>

      {/* Sub-Tabs & Filters Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('consolidated')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === 'consolidated'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Consolidated Salary Slip
          </button>
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === 'daily'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Attendance (In / Out Time)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('advances_incentives')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === 'advances_incentives'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Advances &amp; Incentives
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search employee or role..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 w-48"
            />
          </div>

          <select
            value={deptFilter}
            onChange={e => setDeptFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">All Departments</option>
            {departmentsList.map(d => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="Active">Active Staff</option>
            <option value="ALL">All Staff</option>
            <option value="Inactive">Inactive Staff</option>
          </select>

          <button
            type="button"
            onClick={() => void handleSyncAllAttendanceToSheet()}
            disabled={isLoadingStaff}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            title="Sync Attendance, Advances, Incentives & Office Staff with Google Sheet"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStaff ? 'animate-spin' : ''}`} />
            <span>Sync Sheet</span>
          </button>
        </div>
      </div>

      {/* Empty State if zero employees */}
      {employees.length === 0 && (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-sm font-bold text-slate-900">No salaried employees found yet</h3>
            <p className="text-xs text-slate-500">
              Add staff on the Office page of your Google Sheet (or in Data Entry → Office Staff) and click Sync Sheet, or enroll existing Supervisors and Tappers below.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncAllAttendanceToSheet()}
              disabled={isLoadingStaff}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStaff ? 'animate-spin' : ''}`} />
              <span>Sync Sheet</span>
            </button>
          </div>
          {masterStaffSuggestions.length > 0 && (
            <div className="pt-4 border-t border-slate-100 max-w-2xl mx-auto">
              <p className="text-xs font-semibold text-slate-600 mb-2">
                Quick enroll from Master Directory (defaults to ₹15,000/month, editable anytime):
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {masterStaffSuggestions.slice(0, 8).map(s => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => void handleImportSuggestedEmployee(s)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-xs text-slate-700 font-medium"
                  >
                    + {s.name} ({s.role})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== SUB-TAB 1: CONSOLIDATED SALARY SLIP ==================== */}
      {subTab === 'consolidated' && employees.length > 0 && (
        <div
          id={printMode === 'consolidated' && !selectedEmployeeId ? 'printable-a4-sheet' : undefined}
          className={`${printMode === 'consolidated' && !selectedEmployeeId ? 'print-active-sheet' : ''} bg-white border border-slate-200 rounded-xl overflow-hidden`}
        >
          {/* Printable Header (visible on screen + A4 print) */}
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                G AND G RUBBERS · Consolidated Monthly Salary Sheet
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {formatMonthLabel(selectedMonth)} · {monthDaysCount} Days · Allowed Off per Staff Details = Paid (excess Off deducted) · Click any employee to inspect daily In/Out logs &amp; individual salary slip
              </p>
            </div>

            <div className="no-print flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportConsolidatedCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => triggerPrint('consolidated')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Consolidated Slip</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="text-left px-4 py-3 whitespace-nowrap">Employee</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Total Salary</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">1-Day Rate</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Present</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Off Days</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Absent</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Deduct Salary</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Incentive</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Less Advance</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Net Salary</th>
                  <th className="no-print text-right px-4 py-3 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrollSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                      No employees match your current filter.
                    </td>
                  </tr>
                ) : (
                  payrollSummaries.map(row => {
                    return (
                      <tr
                        key={row.employee.id}
                        onClick={() => openEmployeeModalDetail(row.employee.id, 'daily_logs')}
                        className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{row.employee.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.employee.role || 'Staff'}
                            {row.employee.department ? ` · ${row.employee.department}` : ''}
                            {row.employee.status === 'Inactive' ? ' · Inactive' : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span>{formatCurrency(row.baseSalary)}</span>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                openEditEmployeeModal(row.employee);
                              }}
                              className="no-print p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                              title="Edit Employee Salary & Profile"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                          {formatCurrency(row.perDaySalary)}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {row.presentDays}
                        </td>
                        <td
                          className="px-3 py-3 text-right tabular-nums whitespace-nowrap"
                          title={`Allowed ${row.allowedOffDays} off/month (${
                            row.employee.allowedOffSource === 'office_sheet'
                              ? 'From Office Sheet'
                              : row.employee.allowedOffSource === 'payroll_profile'
                              ? 'From Payroll Profile'
                              : row.employee.allowedOffSource === 'local_staff'
                              ? 'From Staff Details'
                              : 'Default — Office sheet has no Allowed Off column yet'
                          })${row.extraOffDays > 0 ? ` · ${row.extraOffDays} extra off deducted` : ' · Within allowed limit'}`}
                        >
                          <span className={row.extraOffDays > 0 ? 'font-semibold text-amber-700' : 'text-slate-700'}>
                            {row.offDays} / {row.allowedOffDays}
                          </span>
                          {row.extraOffDays > 0 && (
                            <span className="ml-1 text-[11px] font-semibold text-rose-600">
                              (+{row.extraOffDays} ded)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                          <span className={row.absentDays > 0 ? 'font-semibold text-rose-700' : 'text-slate-600'}>
                            {row.absentDays}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-medium text-rose-700 tabular-nums whitespace-nowrap">
                          {row.deductSalary > 0 ? `-${formatCurrency(row.deductSalary)}` : '₹0'}
                        </td>
                        <td className="px-3 py-3 text-right font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <span>{row.incentiveAmount > 0 ? `+${formatCurrency(row.incentiveAmount)}` : '₹0'}</span>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                openIncentiveModalFor(row.employee.id);
                              }}
                              className="no-print p-0.5 rounded text-slate-400 hover:text-emerald-700 hover:bg-emerald-50"
                              title="Add Incentive"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-medium text-amber-700 tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <span>{row.lessAdvanceSalary > 0 ? `-${formatCurrency(row.lessAdvanceSalary)}` : '₹0'}</span>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                openAdvanceModalFor(row.employee.id);
                              }}
                              className="no-print p-0.5 rounded text-slate-400 hover:text-amber-700 hover:bg-amber-50"
                              title="Give Advance Salary"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(row.netSalary)}
                        </td>
                        <td
                          className="no-print px-4 py-3 text-right whitespace-nowrap"
                          onClick={e => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEmployeeModalDetail(row.employee.id, 'daily_logs')}
                              className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700"
                            >
                              Days
                            </button>
                            <button
                              type="button"
                              onClick={() => openEmployeeModalDetail(row.employee.id, 'salary_slip')}
                              className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-[11px] font-semibold text-white"
                            >
                              Salary Slip
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {payrollSummaries.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-900 text-white font-semibold">
                    <td className="px-4 py-3">Total ({payrollSummaries.length} Employees)</td>
                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                      {formatCurrency(totals.baseSalary)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-400">—</td>
                    <td className="px-3 py-3 text-right tabular-nums">{totals.presentDays}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{totals.offDays}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{totals.absentDays}</td>
                    <td className="px-3 py-3 text-right text-rose-300 tabular-nums whitespace-nowrap">
                      -{formatCurrency(totals.deductSalary)}
                    </td>
                    <td className="px-3 py-3 text-right text-emerald-300 tabular-nums whitespace-nowrap">
                      +{formatCurrency(totals.incentiveAmount)}
                    </td>
                    <td className="px-3 py-3 text-right text-amber-300 tabular-nums whitespace-nowrap">
                      -{formatCurrency(totals.lessAdvanceSalary)}
                    </td>
                    <td className="px-4 py-3 text-right text-white font-bold tabular-nums whitespace-nowrap">
                      {formatCurrency(totals.netSalary)}
                    </td>
                    <td className="no-print px-4 py-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ==================== SUB-TAB 2: DAILY ATTENDANCE (IN / OUT TIME) ==================== */}
      {subTab === 'daily' && employees.length > 0 && (
        <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                <label htmlFor="daily-date-picker" className="text-xs font-medium text-slate-600">
                  Attendance Date
                </label>
                <input
                  id="daily-date-picker"
                  type="date"
                  value={selectedDate}
                  onChange={e => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setSelectedMonth(e.target.value.slice(0, 7));
                    }
                  }}
                  className="text-xs font-semibold text-slate-900 bg-transparent focus:outline-none tabular-nums"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  const t = getTodayIso();
                  setSelectedDate(t);
                  setSelectedMonth(t.slice(0, 7));
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Today
              </button>

              <div className="text-xs text-slate-500 tabular-nums flex items-center gap-2">
                <span>
                  Present {dailyCounts.present} · Half {dailyCounts.halfDay} · Off {dailyCounts.off} · Absent{' '}
                  {dailyCounts.absent} · Unmarked {dailyCounts.unmarked}
                </span>
                {bgSyncState === 'saving' && (
                  <span className="text-[11px] font-medium text-blue-600">· Saving to Sheet...</span>
                )}
                {bgSyncState === 'saved' && (
                  <span className="text-[11px] font-medium text-emerald-600">· Saved</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                <span>Default In</span>
                <input
                  type="time"
                  value={bulkInTime}
                  onChange={e => setBulkInTime(e.target.value)}
                  className="font-mono text-xs text-slate-900 bg-transparent focus:outline-none"
                />
                <span className="text-slate-300">·</span>
                <span>Out</span>
                <input
                  type="time"
                  value={bulkOutTime}
                  onChange={e => setBulkOutTime(e.target.value)}
                  className="font-mono text-xs text-slate-900 bg-transparent focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleBulkMarkPresent()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Mark Unmarked Present</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="text-left px-4 py-3">Employee</th>
                  <th className="text-left px-3 py-3">Attendance Status</th>
                  <th className="text-left px-3 py-3">In Time</th>
                  <th className="text-left px-3 py-3">Out Time</th>
                  <th className="text-right px-3 py-3">Hours</th>
                  <th className="text-left px-3 py-3">Remarks</th>
                  <th className="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map(emp => {
                  const rec = dailyAttendanceByEmp.get(normalizeEmployeeName(emp.name));
                  const status = rec?.status;
                  const needsTime = status === 'Present' || status === 'Half Day';
                  const workedMins = needsTime
                    ? rec?.workedMinutes ?? calculateWorkedMinutes(rec?.inTime || '', rec?.outTime || '')
                    : 0;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openEmployeeModalDetail(emp.id, 'daily_logs')}
                          className="text-left font-semibold text-slate-900 hover:text-blue-600"
                        >
                          {emp.name}
                        </button>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {emp.role || 'Staff'} · {formatCurrency(emp.monthlySalary)}/mo · {emp.allowedOffDays} off/mo
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                          {(['Present', 'Half Day', 'Off', 'Absent'] as AttendanceStatus[]).map(st => {
                            const active = status === st;
                            let activeCls = 'bg-white text-slate-900 shadow-xs';
                            if (active && st === 'Present') activeCls = 'bg-emerald-600 text-white';
                            if (active && st === 'Half Day') activeCls = 'bg-blue-600 text-white';
                            if (active && st === 'Off') activeCls = 'bg-amber-600 text-white';
                            if (active && st === 'Absent') activeCls = 'bg-rose-600 text-white';

                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => void upsertAttendanceEntry(emp, selectedDate, { status: st })}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                  active ? activeCls : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {st}
                              </button>
                            );
                          })}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="time"
                          disabled={!needsTime}
                          value={needsTime ? rec?.inTime || '' : ''}
                          onChange={e =>
                            void upsertAttendanceEntry(emp, selectedDate, {
                              status: status || 'Present',
                              inTime: e.target.value
                            })
                          }
                          className="px-2 py-1 text-xs font-mono border border-slate-200 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="time"
                          disabled={!needsTime}
                          value={needsTime ? rec?.outTime || '' : ''}
                          onChange={e =>
                            void upsertAttendanceEntry(emp, selectedDate, {
                              status: status || 'Present',
                              outTime: e.target.value
                            })
                          }
                          className="px-2 py-1 text-xs font-mono border border-slate-200 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {needsTime ? formatDurationMinutes(workedMins) : '—'}
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={rec?.remarks || ''}
                          placeholder={rec ? 'Add note...' : 'Not marked'}
                          onChange={e =>
                            void upsertAttendanceEntry(emp, selectedDate, {
                              status: status || 'Present',
                              remarks: e.target.value
                            })
                          }
                          className="w-36 px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditEmployeeModal(emp)}
                            className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                            title="Edit Employee Salary & Allowed Off Days"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEmployeeModalDetail(emp.id, 'daily_logs')}
                            className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700"
                          >
                            Month Logs
                          </button>
                          {rec && (
                            <button
                              type="button"
                              onClick={() => void handleClearDayAttendance(emp, selectedDate)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              title="Clear attendance mark for this date"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== SUB-TAB 3: ADVANCES & INCENTIVES LEDGER ==================== */}
      {subTab === 'advances_incentives' && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Advances Panel */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Advance Salary Entries ({formatMonthLabel(selectedMonth)})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {filteredMonthAdvances.length} entries · Net Less Advance {formatCurrency(totals.lessAdvanceSalary)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openAdvanceModalFor()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Give Advance</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="text-left px-4 py-2.5">Date</th>
                    <th className="text-left px-3 py-2.5">Employee</th>
                    <th className="text-left px-3 py-2.5">Mode / Note</th>
                    <th className="text-right px-3 py-2.5">Amount</th>
                    <th className="text-right px-4 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMonthAdvances.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No advance salary entries recorded for {formatMonthLabel(selectedMonth)}.
                      </td>
                    </tr>
                  ) : (
                    filteredMonthAdvances.map(adv => {
                      const isLocal = adv.source !== 'sheet4';
                      return (
                        <tr key={adv.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 tabular-nums text-slate-600 whitespace-nowrap">
                            {formatDisplayDate(adv.isoDate)}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900">{adv.workerName}</td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {adv.type === 'repayment' ? 'Repayment' : 'Advance'} · {adv.paymentMode}
                            {adv.note ? ` · ${adv.note}` : ''}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                              adv.type === 'repayment' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {adv.type === 'repayment' ? '-' : ''}
                            {formatCurrency(adv.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {isLocal ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteLocalAdvance(adv.id)}
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Delete Advance Entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Sheet 4</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Incentives Panel */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Monthly Incentives ({formatMonthLabel(selectedMonth)})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {filteredMonthIncentives.length} entries · Total Incentives +{formatCurrency(totals.incentiveAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openIncentiveModalFor()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Incentive</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="text-left px-4 py-2.5">Date</th>
                    <th className="text-left px-3 py-2.5">Employee</th>
                    <th className="text-left px-3 py-2.5">Reason</th>
                    <th className="text-right px-3 py-2.5">Incentive</th>
                    <th className="text-right px-4 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMonthIncentives.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No incentives added for {formatMonthLabel(selectedMonth)}.
                      </td>
                    </tr>
                  ) : (
                    filteredMonthIncentives.map(inc => (
                      <tr key={inc.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDisplayDate(inc.date)}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">{inc.employeeName}</td>
                        <td className="px-3 py-2.5 text-slate-600">{inc.reason}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          +{formatCurrency(inc.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteIncentive(inc.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            title="Delete Incentive"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EMPLOYEE PERIOD DETAILS & SALARY SLIP ==================== */}
      {selectedPayrollSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Top Header */}
            <div className="no-print px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedPayrollSummary.employee.name}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {selectedPayrollSummary.employee.role || 'Staff'}
                  {selectedPayrollSummary.employee.department
                    ? ` · ${selectedPayrollSummary.employee.department}`
                    : ''}{' '}
                  · {formatMonthLabel(selectedPayrollSummary.month)} · Base Salary{' '}
                  {formatCurrency(selectedPayrollSummary.baseSalary)} (1-Day Rate{' '}
                  {formatCurrency(selectedPayrollSummary.perDaySalary)}) · Allowed Off:{' '}
                  {selectedPayrollSummary.allowedOffDays} days/mo
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDetailModalTab('daily_logs')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      detailModalTab === 'daily_logs'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All Days Details
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailModalTab('salary_slip')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      detailModalTab === 'salary_slip'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Employee Salary Slip
                  </button>
                </div>

                {detailModalTab === 'salary_slip' && (
                  <button
                    type="button"
                    onClick={() => triggerPrint('individual')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Salary Slip</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedEmployeeId(null)}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
                  aria-label="Close employee details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {detailModalTab === 'daily_logs' ? (
                <>
                  {/* Period Summary Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                    <div>
                      <span className="text-slate-500 block">Present</span>
                      <strong className="text-sm text-emerald-700 tabular-nums">
                        {selectedPayrollSummary.presentDays} days
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Off / Allowed</span>
                      <strong className="text-sm text-slate-900 tabular-nums">
                        {selectedPayrollSummary.offDays} / {selectedPayrollSummary.allowedOffDays}
                        {selectedPayrollSummary.extraOffDays > 0 && (
                          <span className="ml-1 text-xs text-rose-600">
                            (+{selectedPayrollSummary.extraOffDays} ded)
                          </span>
                        )}
                      </strong>
                      <span className="text-[10px] text-slate-500 block">
                        {selectedPayrollSummary.employee.allowedOffSource === 'office_sheet'
                          ? 'From Office Sheet'
                          : selectedPayrollSummary.employee.allowedOffSource === 'payroll_profile'
                          ? 'From Payroll Profile'
                          : selectedPayrollSummary.employee.allowedOffSource === 'local_staff'
                          ? 'From Staff Details'
                          : 'Default (no Office col)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Absent</span>
                      <strong className="text-sm text-rose-700 tabular-nums">
                        {selectedPayrollSummary.absentDays} days
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Total Hours</span>
                      <strong className="text-sm text-slate-900 font-mono tabular-nums">
                        {formatDurationMinutes(selectedPayrollSummary.totalWorkedMinutes)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Deduct Salary</span>
                      <strong className="text-sm text-rose-700 tabular-nums">
                        -{formatCurrency(selectedPayrollSummary.deductSalary)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Incentive</span>
                      <strong className="text-sm text-emerald-700 tabular-nums">
                        +{formatCurrency(selectedPayrollSummary.incentiveAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Net Salary</span>
                      <strong className="text-sm text-blue-700 tabular-nums">
                        {formatCurrency(selectedPayrollSummary.netSalary)}
                      </strong>
                    </div>
                  </div>

                  {/* Quick Add Advance / Incentive for this Employee */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">
                      Showing all {selectedPayrollSummary.daysInMonth} calendar days of{' '}
                      <strong>{formatMonthLabel(selectedPayrollSummary.month)}</strong>. Edit any day&apos;s Status or In/Out Time directly below.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openAdvanceModalFor(selectedPayrollSummary.employee.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-amber-700"
                      >
                        + Give Advance
                      </button>
                      <button
                        type="button"
                        onClick={() => openIncentiveModalFor(selectedPayrollSummary.employee.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-emerald-700"
                      >
                        + Add Incentive
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditEmployeeModal(selectedPayrollSummary.employee)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                      >
                        Edit Salary / Off ({formatCurrency(selectedPayrollSummary.baseSalary)})
                      </button>
                    </div>
                  </div>

                  {/* Every Day of Selected Month Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                          <th className="text-left px-4 py-2.5">Date</th>
                          <th className="text-left px-3 py-2.5">Status</th>
                          <th className="text-left px-3 py-2.5">In Time</th>
                          <th className="text-left px-3 py-2.5">Out Time</th>
                          <th className="text-right px-3 py-2.5">Worked</th>
                          <th className="text-left px-3 py-2.5">Remarks</th>
                          <th className="text-right px-4 py-2.5">Clear</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedPayrollSummary.dailySlots.map(slot => {
                          const rec = slot.record;
                          const st = rec?.status;
                          const needsTime = st === 'Present' || st === 'Half Day';
                          const mins = needsTime
                            ? rec?.workedMinutes ??
                              calculateWorkedMinutes(rec?.inTime || '', rec?.outTime || '')
                            : 0;

                          return (
                            <tr key={slot.date} className="hover:bg-slate-50">
                              <td className="px-4 py-2 tabular-nums whitespace-nowrap font-medium text-slate-900">
                                {formatDisplayDate(slot.date)} ·{' '}
                                <span className="text-slate-500 font-normal">{slot.weekdayShort}</span>
                              </td>
                              <td className="px-3 py-2">
                                <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                                  {(['Present', 'Half Day', 'Off', 'Absent'] as AttendanceStatus[]).map(
                                    opt => {
                                      const active = st === opt;
                                      let cls = 'text-slate-600 hover:text-slate-900';
                                      if (active && opt === 'Present') cls = 'bg-emerald-600 text-white';
                                      if (active && opt === 'Half Day') cls = 'bg-blue-600 text-white';
                                      if (active && opt === 'Off') cls = 'bg-amber-600 text-white';
                                      if (active && opt === 'Absent') cls = 'bg-rose-600 text-white';

                                      return (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() =>
                                            void upsertAttendanceEntry(
                                              selectedPayrollSummary.employee,
                                              slot.date,
                                              { status: opt }
                                            )
                                          }
                                          className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${cls}`}
                                        >
                                          {opt}
                                        </button>
                                      );
                                    }
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="time"
                                  disabled={!needsTime}
                                  value={needsTime ? rec?.inTime || '' : ''}
                                  onChange={e =>
                                    void upsertAttendanceEntry(
                                      selectedPayrollSummary.employee,
                                      slot.date,
                                      { status: st || 'Present', inTime: e.target.value }
                                    )
                                  }
                                  className="px-2 py-1 text-xs font-mono border border-slate-200 rounded bg-white disabled:bg-slate-100 disabled:text-slate-400"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="time"
                                  disabled={!needsTime}
                                  value={needsTime ? rec?.outTime || '' : ''}
                                  onChange={e =>
                                    void upsertAttendanceEntry(
                                      selectedPayrollSummary.employee,
                                      slot.date,
                                      { status: st || 'Present', outTime: e.target.value }
                                    )
                                  }
                                  className="px-2 py-1 text-xs font-mono border border-slate-200 rounded bg-white disabled:bg-slate-100 disabled:text-slate-400"
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {needsTime ? formatDurationMinutes(mins) : '—'}
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  value={rec?.remarks || ''}
                                  placeholder={rec ? 'Note...' : 'Unmarked'}
                                  onChange={e =>
                                    void upsertAttendanceEntry(
                                      selectedPayrollSummary.employee,
                                      slot.date,
                                      { status: st || 'Present', remarks: e.target.value }
                                    )
                                  }
                                  className="w-32 px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="px-4 py-2 text-right">
                                {rec && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleClearDayAttendance(
                                        selectedPayrollSummary.employee,
                                        slot.date
                                      )
                                    }
                                    className="p-1 rounded text-slate-400 hover:text-rose-600"
                                    title="Clear entry"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                /* ==================== VIEW B: INDIVIDUAL PRINTABLE SALARY SLIP ==================== */
                <div
                  id={printMode === 'individual' ? 'printable-a4-sheet' : undefined}
                  className={`${
                    printMode === 'individual' ? 'print-active-sheet' : ''
                  } bg-white border border-slate-300 rounded-xl p-6 sm:p-8 space-y-6 text-slate-900`}
                >
                  {/* Payslip Header */}
                  <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-bold tracking-tight text-slate-900">
                        G AND G RUBBERS
                      </h2>
                      <p className="text-xs text-slate-600">
                        Monthly Employee Salary Slip · Plantation &amp; Office Payroll
                      </p>
                    </div>
                    <div className="text-left sm:text-right text-xs tabular-nums">
                      <p className="font-bold text-slate-900">
                        Pay Period: {formatMonthLabel(selectedPayrollSummary.month)}
                      </p>
                      <p className="text-slate-600">
                        Generated: {formatDisplayDate(getTodayIso())}
                      </p>
                    </div>
                  </div>

                  {/* Employee Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border border-slate-200 rounded-lg p-4 text-xs bg-slate-50/60">
                    <div>
                      <span className="text-slate-500 block">Employee Name</span>
                      <strong className="text-slate-900 text-sm">
                        {selectedPayrollSummary.employee.name}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Role / Designation</span>
                      <strong className="text-slate-900">
                        {selectedPayrollSummary.employee.role || 'Staff'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Department</span>
                      <strong className="text-slate-900">
                        {selectedPayrollSummary.employee.department || 'General'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Month Calendar &amp; Basis</span>
                      <strong className="text-slate-900 tabular-nums">
                        {selectedPayrollSummary.daysInMonth} Days − {selectedPayrollSummary.allowedOffDays} Off ={' '}
                        {selectedPayrollSummary.workingDaysBasis} Days
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">1-Day Salary Rate</span>
                      <strong className="text-slate-900 tabular-nums">
                        {formatCurrency(selectedPayrollSummary.perDaySalary)} / day
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Phone / Joining Date</span>
                      <strong className="text-slate-900 tabular-nums">
                        {selectedPayrollSummary.employee.phone || '—'} ·{' '}
                        {selectedPayrollSummary.employee.joiningDate
                          ? formatDisplayDate(selectedPayrollSummary.employee.joiningDate)
                          : '—'}
                      </strong>
                    </div>
                  </div>

                  {/* Attendance Summary Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border border-slate-200 rounded-lg p-3.5 text-xs text-center">
                    <div>
                      <span className="text-slate-500 block">Days Present</span>
                      <strong className="text-base text-slate-900 tabular-nums">
                        {selectedPayrollSummary.presentDays}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Off / Allowed</span>
                      <strong className="text-base text-slate-900 tabular-nums">
                        {selectedPayrollSummary.offDays} / {selectedPayrollSummary.allowedOffDays}
                      </strong>
                      {selectedPayrollSummary.extraOffDays > 0 && (
                        <span className="block text-[11px] font-medium text-rose-700 tabular-nums">
                          {selectedPayrollSummary.extraOffDays} excess off
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-500 block">Half Days</span>
                      <strong className="text-base text-slate-900 tabular-nums">
                        {selectedPayrollSummary.halfDays}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Absent Days</span>
                      <strong className="text-base text-rose-700 tabular-nums">
                        {selectedPayrollSummary.absentDays}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Total Worked Time</span>
                      <strong className="text-base text-slate-900 font-mono tabular-nums">
                        {formatDurationMinutes(selectedPayrollSummary.totalWorkedMinutes)}
                      </strong>
                    </div>
                  </div>

                  {/* Two-Column Earnings & Deductions Table */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="bg-slate-100 px-4 py-2 text-xs font-bold text-slate-800 border-b border-slate-200">
                        Earnings
                      </div>
                      <div className="divide-y divide-slate-100 text-xs">
                        <div className="flex items-center justify-between px-4 py-2.5">
                          <span className="text-slate-700">Monthly Base Salary</span>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(selectedPayrollSummary.baseSalary)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-2.5">
                          <span className="text-slate-700">Incentive / Bonus</span>
                          <span className="font-semibold text-emerald-700 tabular-nums">
                            +{formatCurrency(selectedPayrollSummary.incentiveAmount)}
                          </span>
                        </div>
                        {selectedPayrollSummary.monthIncentives.map(inc => (
                          <div
                            key={inc.id}
                            className="flex items-center justify-between px-4 py-1.5 text-[11px] text-slate-500 bg-slate-50/50"
                          >
                            <span>
                              {inc.reason} ({formatDisplayDate(inc.date)})
                            </span>
                            <span className="tabular-nums">+{formatCurrency(inc.amount)}</span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 font-bold">
                          <span>Gross Earnings</span>
                          <span className="tabular-nums">
                            {formatCurrency(
                              selectedPayrollSummary.baseSalary +
                                selectedPayrollSummary.incentiveAmount
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="bg-slate-100 px-4 py-2 text-xs font-bold text-slate-800 border-b border-slate-200">
                        Deductions
                      </div>
                      <div className="divide-y divide-slate-100 text-xs">
                        <div className="flex items-center justify-between px-4 py-2.5 gap-2">
                          <span className="text-slate-700">
                            Excess Off &amp; Absent Deduction ({selectedPayrollSummary.deductibleDays} day
                            {selectedPayrollSummary.deductibleDays === 1 ? '' : 's'} ×{' '}
                            {formatCurrency(selectedPayrollSummary.perDaySalary)})
                            {selectedPayrollSummary.extraOffDays > 0 && (
                              <span className="block text-[11px] text-rose-600 tabular-nums">
                                Includes {selectedPayrollSummary.extraOffDays} excess off beyond {selectedPayrollSummary.allowedOffDays} allowed
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-rose-700 tabular-nums shrink-0">
                            -{formatCurrency(selectedPayrollSummary.deductSalary)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-2.5">
                          <span className="text-slate-700">Less Advance Salary</span>
                          <span className="font-semibold text-amber-700 tabular-nums">
                            -{formatCurrency(selectedPayrollSummary.lessAdvanceSalary)}
                          </span>
                        </div>
                        {selectedPayrollSummary.monthAdvances.map(adv => (
                          <div
                            key={adv.id}
                            className="flex items-center justify-between px-4 py-1.5 text-[11px] text-slate-500 bg-slate-50/50"
                          >
                            <span>
                              {adv.type === 'repayment' ? 'Repayment' : 'Advance'} ({formatDisplayDate(adv.isoDate)} · {adv.paymentMode})
                            </span>
                            <span className="tabular-nums">
                              {adv.type === 'repayment' ? '+' : '-'}
                              {formatCurrency(adv.amount)}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 font-bold">
                          <span>Total Deductions</span>
                          <span className="text-rose-700 tabular-nums">
                            -{formatCurrency(
                              selectedPayrollSummary.deductSalary +
                                selectedPayrollSummary.lessAdvanceSalary
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Net Pay Box */}
                  <div className="border-2 border-slate-900 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-slate-50">
                    <div>
                      <p className="text-xs font-bold text-slate-700">Net Payable Salary</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {numberToInrWords(selectedPayrollSummary.netSalary)}
                      </p>
                    </div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums">
                      {formatCurrency(selectedPayrollSummary.netSalary)}
                    </div>
                  </div>

                  {/* Signature Row */}
                  <div className="pt-8 grid grid-cols-3 gap-6 text-center text-xs text-slate-600">
                    <div className="border-t border-slate-300 pt-2">Prepared By</div>
                    <div className="border-t border-slate-300 pt-2">Authorised Signatory</div>
                    <div className="border-t border-slate-300 pt-2">Employee Signature</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: GIVE ADVANCE SALARY ENTRY ==================== */}
      {showAdvanceModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={e => void handleSaveAdvance(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">Advance Salary Entry</h4>
              <button
                type="button"
                onClick={() => setShowAdvanceModal(false)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Employee</label>
              <select
                required
                value={advEmployeeId}
                onChange={e => setAdvEmployeeId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Employee...</option>
                {employees.map(emp => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role || 'Staff'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={advDate}
                  onChange={e => setAdvDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Entry Type</label>
                <select
                  value={advType}
                  onChange={e => setAdvType(e.target.value as 'advance' | 'repayment')}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="advance">Advance Given</option>
                  <option value="repayment">Repayment / Recovery</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  placeholder="e.g. 2000"
                  value={advAmount}
                  onChange={e => setAdvAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={advMode}
                  onChange={e =>
                    setAdvMode(
                      e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Salary Deduction'
                    )
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Salary Deduction">Salary Deduction</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Note / Reason</label>
              <input
                type="text"
                placeholder="e.g. Mid-month salary advance"
                value={advNote}
                onChange={e => setAdvNote(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdvanceModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                Save Advance Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: ADD INCENTIVE ENTRY ==================== */}
      {showIncentiveModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={e => void handleSaveIncentive(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">Add Employee Incentive</h4>
              <button
                type="button"
                onClick={() => setShowIncentiveModal(false)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Employee</label>
              <select
                required
                value={incEmployeeId}
                onChange={e => setIncEmployeeId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Employee...</option>
                {employees.map(emp => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role || 'Staff'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={incDate}
                  onChange={e => setIncDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Incentive Amount (₹)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  placeholder="e.g. 1000"
                  value={incAmount}
                  onChange={e => setIncAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Incentive Reason
              </label>
              <input
                type="text"
                placeholder="e.g. Zero Absent Bonus / Extra Hours / Target Achieved"
                value={incReason}
                onChange={e => setIncReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowIncentiveModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Save Incentive
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: ADD / EDIT EMPLOYEE SALARY PROFILE ==================== */}
      {showEmployeeModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={e => void handleSaveEmployee(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">
                {editingEmployee ? 'Edit Employee Salary & Profile' : 'Add Employee to Payroll'}
              </h4>
              <button
                type="button"
                onClick={() => setShowEmployeeModal(false)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Employee Name
                </label>
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={e => setEmpName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Role / Designation
                </label>
                <input
                  type="text"
                  value={empRole}
                  onChange={e => setEmpRole(e.target.value)}
                  placeholder="e.g. Supervisor, Office Staff"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <input
                  type="text"
                  value={empDept}
                  onChange={e => setEmpDept(e.target.value)}
                  placeholder="e.g. Operations, Accounts"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={empPhone}
                  onChange={e => setEmpPhone(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Monthly Salary (₹)
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="1"
                  value={empSalary}
                  onChange={e => setEmpSalary(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Paid Off / Month
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  max="31"
                  step="0.5"
                  value={empAllowedOff}
                  onChange={e => setEmpAllowedOff(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={empStatus}
                  onChange={e => setEmpStatus(e.target.value as 'Active' | 'Inactive')}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 tabular-nums">
              1-Day Salary Preview for {formatMonthLabel(selectedMonth)} ({monthDaysCount} days −{' '}
              {Math.max(0, Number(empAllowedOff) || 0)} off ={' '}
              {Math.max(1, monthDaysCount - (Number(empAllowedOff) || 0))} days):{' '}
              <strong className="text-slate-900">
                {formatCurrency(
                  (Number(empSalary) || 0) /
                    Math.max(1, monthDaysCount - (Number(empAllowedOff) || 0))
                )}
                /day
              </strong>
            </div>

            {!editingEmployee && masterStaffSuggestions.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                  Or quick-fill from Master Directory:
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {masterStaffSuggestions.slice(0, 12).map(s => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => {
                        setEmpName(s.name);
                        setEmpRole(s.role);
                        setEmpDept(s.role);
                      }}
                      className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 text-[11px] text-slate-700"
                    >
                      {s.name} ({s.role})
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEmployeeModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                {editingEmployee ? 'Save Changes' : 'Add Employee'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
