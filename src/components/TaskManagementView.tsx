import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DataEntryStore,
  JobWorkRecord,
  MasterEntityRecord,
  MaterialItem,
  MaterialPurchaseRecord,
  MaterialPurchaseStatus,
  StaffMemberRecord,
  TappingRecord,
  TaskItem,
  TaskPriority,
  TaskStatus
} from '../types';
import { formatIsoToDisplayDashDate, normalizeMasterDirectory } from '../utils/dataEntryStore';
import { exportToCSV, formatCurrency, formatDDMMYY, formatNumber } from '../utils/dataProcessor';
import {
  fetchLiveJobSheetCatalog,
  fetchLiveJobWorkPageRecords,
  fetchLiveMaterialRecords,
  fetchLiveOfficeStaffRecords,
  fetchLiveSiteRecords,
  fetchLiveSupervisorRecords,
  fetchLiveTapperRecords,
  fetchLiveTaskManagementRecords,
  fetchLiveTaskTitles
} from '../utils/csvParser';
import {
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleSignIn,
  initGoogleAuth
} from '../utils/googleAuth';
import { syncWithAppsScript, markAppsScriptSyncedIds } from '../utils/appsScriptSync';
import {
  appendJobTypeToJobSheet,
  readJobSheetCatalog,
  syncJobCatalogToGoogleSheet
} from '../utils/jobSheetApi';
import {
  appendJobWorkToJobWorkSheet,
  deleteJobWorkFromJobWorkSheet,
  readJobWorksFromJobWorkSheet,
  syncJobWorksToJobWorkSheet,
  updateJobWorkInJobWorkSheet
} from '../utils/jobWorkSheetApi';
import {
  appendMaterialToMaterialsSheet,
  readMaterialsFromGoogleSheet,
  syncMaterialsToGoogleSheet
} from '../utils/materialsSheetApi';
import { readOfficeStaffFromGoogleSheet } from '../utils/officeSheetApi';
import { readSitesFromGoogleSheet } from '../utils/siteSheetApi';
import { readSupervisorsFromGoogleSheet } from '../utils/supervisorSheetApi';
import { readTappersFromGoogleSheet } from '../utils/tapperSheetApi';
import {
  appendTaskToGoogleSheet,
  deleteTaskFromGoogleSheet,
  readTasksFromGoogleSheet,
  syncTasksToGoogleSheet,
  updateTaskInGoogleSheet
} from '../utils/taskManagementSheetApi';
import {
  appendTaskTitleToGoogleSheet,
  readTaskTitlesFromGoogleSheet,
  syncTaskTitlesToGoogleSheet
} from '../utils/taskTitleSheetApi';
import { MalayalamTextarea } from './MalayalamTextarea';
import {
  buildWorkerLabourSplits,
  formatQtySummary,
  formatWorkerNames,
  groupSplitsByDate,
  parseWorkerNames,
  splitAmountEqually,
  summarizeByWorker
} from '../utils/jobWorkWorkers';
import { exportJobWorkLabourPdf } from '../utils/jobWorkPdf';
import {
  AlertTriangle,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  IndianRupee,
  MapPin,
  MessageSquare,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  X
} from 'lucide-react';

interface TaskManagementViewProps {
  store: DataEntryStore;
  onUpdateStore: (nextStore: DataEntryStore, options?: { skipAutoSync?: boolean }) => Promise<void> | void;
  sheet1Records: TappingRecord[];
  sheet3Records: JobWorkRecord[];
  spreadsheetId: string;
}

type TaskMgmtSubTab = 'create_task' | 'create_job_work' | 'materials' | 'purchase';

const MATERIAL_CATEGORIES = [
  'Chemicals & Acid',
  'Fertilizer',
  'Rainguard Supplies',
  'Tapping Tools',
  'Fuel & Maintenance',
  'Other'
];

const MATERIAL_UNITS = ['Kg', 'Litre', 'Pcs', 'Roll', 'Bag', 'Box', 'Set'];
const WORK_UNITS = ['Trees', 'Acres', 'Hours', 'Pits', 'Bags', 'Kg'];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseAssignees(raw?: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (!clean || clean.toLowerCase() === 'unassigned') continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

function formatAssignees(list: string[]): string {
  const clean = parseAssignees(list.join(','));
  return clean.length > 0 ? clean.join(', ') : 'Unassigned';
}

export const TaskManagementView: React.FC<TaskManagementViewProps> = ({
  store,
  onUpdateStore,
  sheet1Records,
  sheet3Records: _sheet3Records,
  spreadsheetId
}) => {
  const [activeSubTab, setActiveSubTab] = useState<TaskMgmtSubTab>('create_task');
  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [googleSites, setGoogleSites] = useState<MasterEntityRecord[]>([]);
  const [googleTappers, setGoogleTappers] = useState<MasterEntityRecord[]>([]);
  const [googleOfficeStaff, setGoogleOfficeStaff] = useState<StaffMemberRecord[]>([]);
  const [googleSupervisors, setGoogleSupervisors] = useState<MasterEntityRecord[]>([]);
  const [googleTasks, setGoogleTasks] = useState<TaskItem[]>([]);
  const [googleTaskTitles, setGoogleTaskTitles] = useState<string[]>([]);
  const [googleJobTypes, setGoogleJobTypes] = useState<string[]>([]);
  const [googleMaterials, setGoogleMaterials] = useState<MaterialItem[]>([]);
  const [googleJobWorks, setGoogleJobWorks] = useState<JobWorkRecord[]>([]);
  const [deletedTaskIds, setDeletedTaskIds] = useState<Set<string>>(() => new Set());
  const [deletedJobWorkIds, setDeletedJobWorkIds] = useState<Set<string>>(() => new Set());
  const [isLoadingMasters, setIsLoadingMasters] = useState<boolean>(false);
  const [isSavingTask, setIsSavingTask] = useState<boolean>(false);
  const [isSavingTaskTitle, setIsSavingTaskTitle] = useState<boolean>(false);
  const [isSavingJobWork, setIsSavingJobWork] = useState<boolean>(false);
  const [isSavingJobType, setIsSavingJobType] = useState<boolean>(false);
  const [isSavingJobMaterial, setIsSavingJobMaterial] = useState<boolean>(false);
  const [confirmDeleteJobWork, setConfirmDeleteJobWork] = useState<JobWorkRecord | null>(null);
  const [isSyncingTasks, setIsSyncingTasks] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ tone: 'success' | 'warn' | 'error'; text: string } | null>(null);

  const targetSheetUrl = useMemo(
    () => (spreadsheetId ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit` : undefined),
    [spreadsheetId]
  );

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (_user, token) => setAccessToken(token),
      () => setAccessToken(null)
    );
    return () => unsubscribe();
  }, []);

  const refreshMasterLists = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    setIsLoadingMasters(true);
    try {
      const loadOfficeStaff = async (): Promise<StaffMemberRecord[]> => {
        if (token) {
          try {
            return await readOfficeStaffFromGoogleSheet(token, spreadsheetId);
          } catch {
            const fallback = await fetchLiveOfficeStaffRecords(targetSheetUrl);
            return fallback.data || [];
          }
        }
        const res = await fetchLiveOfficeStaffRecords(targetSheetUrl);
        return res.data || [];
      };

      const loadTasks = async (): Promise<TaskItem[]> => {
        if (token) {
          try {
            return await readTasksFromGoogleSheet(token, spreadsheetId);
          } catch {
            const fallback = await fetchLiveTaskManagementRecords(targetSheetUrl);
            return fallback.data || [];
          }
        }
        const res = await fetchLiveTaskManagementRecords(targetSheetUrl);
        return res.data || [];
      };

      const loadTaskTitles = async (): Promise<string[]> => {
        if (token) {
          try {
            return await readTaskTitlesFromGoogleSheet(token, spreadsheetId);
          } catch {
            const fallback = await fetchLiveTaskTitles(targetSheetUrl);
            return fallback.data || [];
          }
        }
        const res = await fetchLiveTaskTitles(targetSheetUrl);
        return res.data || [];
      };

      const loadJobCatalog = async (): Promise<{ jobTypes: string[]; materials: MaterialItem[] }> => {
        if (token) {
          try {
            return await readJobSheetCatalog(token, spreadsheetId);
          } catch {
            const fallback = await fetchLiveJobSheetCatalog(targetSheetUrl);
            return fallback.data;
          }
        }
        const res = await fetchLiveJobSheetCatalog(targetSheetUrl);
        return res.data;
      };

      const loadMaterialsPage = async (): Promise<MaterialItem[]> => {
        if (token) {
          try {
            return await readMaterialsFromGoogleSheet(token, spreadsheetId);
          } catch {
            const fallback = await fetchLiveMaterialRecords(targetSheetUrl);
            return fallback.data || [];
          }
        }
        const res = await fetchLiveMaterialRecords(targetSheetUrl);
        return res.data || [];
      };

      const loadJobWorkPage = async (): Promise<JobWorkRecord[]> => {
        if (token) {
          try {
            return await readJobWorksFromJobWorkSheet(token, spreadsheetId);
          } catch {
            const fallback = await fetchLiveJobWorkPageRecords(targetSheetUrl);
            return fallback.data || [];
          }
        }
        const res = await fetchLiveJobWorkPageRecords(targetSheetUrl);
        return res.data || [];
      };

      const [sitesRes, tappersRes, officeRes, supervisorsRes, tasksRes, taskTitlesRes, jobCatRes, materialsRes, jobWorksRes] =
        await Promise.allSettled([
          token
            ? readSitesFromGoogleSheet(token, spreadsheetId)
            : fetchLiveSiteRecords(targetSheetUrl).then(r => r.data || []),
          token
            ? readTappersFromGoogleSheet(token, spreadsheetId)
            : fetchLiveTapperRecords(targetSheetUrl).then(r => r.data || []),
          loadOfficeStaff(),
          token
            ? readSupervisorsFromGoogleSheet(token, spreadsheetId)
            : fetchLiveSupervisorRecords(targetSheetUrl).then(r => r.data || []),
          loadTasks(),
          loadTaskTitles(),
          loadJobCatalog(),
          loadMaterialsPage(),
          loadJobWorkPage()
        ]);

      if (sitesRes.status === 'fulfilled' && Array.isArray(sitesRes.value)) {
        setGoogleSites(sitesRes.value);
      }
      if (tappersRes.status === 'fulfilled' && Array.isArray(tappersRes.value)) {
        setGoogleTappers(tappersRes.value);
      }
      if (officeRes.status === 'fulfilled' && Array.isArray(officeRes.value)) {
        setGoogleOfficeStaff(officeRes.value);
      }
      if (supervisorsRes.status === 'fulfilled' && Array.isArray(supervisorsRes.value)) {
        setGoogleSupervisors(supervisorsRes.value);
      }
      if (tasksRes.status === 'fulfilled' && Array.isArray(tasksRes.value)) {
        setGoogleTasks(tasksRes.value);
      }
      if (taskTitlesRes.status === 'fulfilled' && Array.isArray(taskTitlesRes.value)) {
        setGoogleTaskTitles(taskTitlesRes.value);
      }
      if (jobCatRes.status === 'fulfilled' && jobCatRes.value) {
        setGoogleJobTypes(jobCatRes.value.jobTypes || []);
      }
      if (materialsRes.status === 'fulfilled' && Array.isArray(materialsRes.value)) {
        setGoogleMaterials(materialsRes.value);
      }
      if (jobWorksRes.status === 'fulfilled' && Array.isArray(jobWorksRes.value)) {
        setGoogleJobWorks(jobWorksRes.value);
      }
    } finally {
      setIsLoadingMasters(false);
    }
  };

  useEffect(() => {
    void refreshMasterLists();
  }, [accessToken, spreadsheetId]);

  const normalizedMasters = useMemo(() => normalizeMasterDirectory(store.masters), [store.masters]);
  const tasks = useMemo<TaskItem[]>(() => {
    const map = new Map<string, TaskItem>();
    googleTasks.forEach(t => {
      if (!deletedTaskIds.has(t.id)) {
        map.set(t.id, t);
      }
    });
    (store.tasks || []).forEach(local => {
      if (deletedTaskIds.has(local.id)) return;
      const remote = map.get(local.id);
      if (!remote) {
        map.set(local.id, local);
      } else {
        const localStamp = local.updatedAt || local.createdAt || '';
        const remoteStamp = remote.updatedAt || remote.createdAt || '';
        map.set(local.id, remoteStamp > localStamp ? remote : local);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [googleTasks, store.tasks, deletedTaskIds]);
  const materials = useMemo<MaterialItem[]>(() => {
    const map = new Map<string, MaterialItem>();
    googleMaterials.forEach(m => {
      const clean = (m.name || '').trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), m);
      }
    });
    (store.materials || []).forEach(local => {
      const clean = (local.name || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, local);
      } else {
        const localStamp = local.updatedAt || local.createdAt || '';
        const remoteStamp = existing.updatedAt || existing.createdAt || '';
        if (localStamp >= remoteStamp) {
          map.set(key, local);
        }
      }
    });
    return Array.from(map.values());
  }, [store.materials, googleMaterials]);
  const materialPurchases = useMemo(() => store.materialPurchases || [], [store.materialPurchases]);

  const mergedJobWorkRecords = useMemo<JobWorkRecord[]>(() => {
    const deletedSet = new Set(store.deletedSheet3Ids || []);
    const map = new Map<string, JobWorkRecord>();
    // Load strictly from the "job work" page in Google Sheet
    googleJobWorks.forEach(gw => {
      if (deletedSet.has(gw.id) || deletedJobWorkIds.has(gw.id)) return;
      const edited = store.editedSheet3?.[gw.id];
      map.set(gw.id, edited || gw);
    });
    // Include locally created job works saved via Create Job Work while/until synced to Google Sheet
    (store.createdSheet3 || []).forEach(local => {
      if (deletedSet.has(local.id) || deletedJobWorkIds.has(local.id)) return;
      if (!map.has(local.id)) {
        map.set(local.id, local);
      }
    });
    return Array.from(map.values());
  }, [googleJobWorks, store.createdSheet3, store.deletedSheet3Ids, store.editedSheet3, deletedJobWorkIds]);

  const {
    sitePageOptions,
    tapperWorkerOptions,
    officeEmployeeOptions,
    officeOnlyWorkerOptions,
    supervisorOnlyWorkerOptions,
    workerOptions,
    monitoringSupervisorOptions,
    monitoringOfficeOptions,
    accountingPrimaryOptions,
    accountingOtherOptions
  } = useMemo(() => {
    const siteMap = new Map<string, string>();
    const tapperMap = new Map<string, string>();
    const officeMap = new Map<string, { name: string; role: string; department: string }>();
    const supervisorMap = new Map<string, string>();

    // Sites strictly from the Site page in Google Sheet (+ synced Site masters)
    googleSites.forEach(s => {
      const name = (s.name || '').trim();
      if (name && !siteMap.has(name.toLowerCase())) {
        siteMap.set(name.toLowerCase(), name);
      }
    });
    normalizedMasters.site.forEach(s => {
      const name = (s.name || '').trim();
      if (name && !siteMap.has(name.toLowerCase())) {
        siteMap.set(name.toLowerCase(), name);
      }
    });

    // Tappers strictly from the Tapper page in Google Sheet (+ synced Tapper masters)
    googleTappers.forEach(t => {
      const name = (t.name || '').trim();
      if (name && !tapperMap.has(name.toLowerCase())) {
        tapperMap.set(name.toLowerCase(), name);
      }
    });
    normalizedMasters.tapper.forEach(t => {
      const name = (t.name || '').trim();
      if (name && !tapperMap.has(name.toLowerCase())) {
        tapperMap.set(name.toLowerCase(), name);
      }
    });

    // Staff strictly from the Office page in Google Sheet (+ synced staffDetails)
    googleOfficeStaff.forEach(emp => {
      const name = (emp.name || '').trim();
      if (name && !officeMap.has(name.toLowerCase())) {
        officeMap.set(name.toLowerCase(), {
          name,
          role: (emp.role || '').trim(),
          department: (emp.department || '').trim()
        });
      }
    });
    (store.staffDetails || []).forEach(emp => {
      const name = (emp.name || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      const existing = officeMap.get(key);
      if (!existing) {
        officeMap.set(key, {
          name,
          role: (emp.role || '').trim(),
          department: (emp.department || '').trim()
        });
      } else if (!existing.role && emp.role) {
        officeMap.set(key, {
          ...existing,
          role: emp.role.trim(),
          department: existing.department || (emp.department || '').trim()
        });
      }
    });

    // Supervisors strictly from the Supervisor page in Google Sheet (+ synced Supervisor masters)
    googleSupervisors.forEach(sup => {
      const name = (sup.name || '').trim();
      if (name && !supervisorMap.has(name.toLowerCase())) {
        supervisorMap.set(name.toLowerCase(), name);
      }
    });
    normalizedMasters.supervisor.forEach(sup => {
      const name = (sup.name || '').trim();
      if (name && !supervisorMap.has(name.toLowerCase())) {
        supervisorMap.set(name.toLowerCase(), name);
      }
    });

    const sortList = (arr: string[]) =>
      [...arr].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

    const sortedSites = sortList(Array.from(siteMap.values()));
    const sortedTappers = sortList(Array.from(tapperMap.values()));
    const sortedOfficeEntries = Array.from(officeMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );
    const sortedOffice = sortedOfficeEntries.map(e => e.name);
    const sortedSupervisors = sortList(Array.from(supervisorMap.values()));
    const officeOnly = sortedOffice.filter(name => !tapperMap.has(name.toLowerCase()));
    const supervisorOnly = sortedSupervisors.filter(
      name => !tapperMap.has(name.toLowerCase()) && !officeMap.has(name.toLowerCase())
    );
    const combinedWorkers = sortList([...sortedTappers, ...officeOnly, ...supervisorOnly]);

    const monOffice = sortedOfficeEntries.filter(
      e => !supervisorMap.has(e.name.toLowerCase())
    );
    const isAccountingRole = (e: { role: string; department: string }) =>
      /account|finance|audit|cashier|billing|bookkeep/i.test(`${e.role} ${e.department}`);
    const accPrimary = sortedOfficeEntries.filter(isAccountingRole);
    const accOther = sortedOfficeEntries.filter(e => !isAccountingRole(e));

    return {
      sitePageOptions: sortedSites,
      tapperWorkerOptions: sortedTappers,
      officeEmployeeOptions: sortedOffice,
      officeOnlyWorkerOptions: officeOnly,
      supervisorOnlyWorkerOptions: supervisorOnly,
      workerOptions: combinedWorkers,
      monitoringSupervisorOptions: sortedSupervisors,
      monitoringOfficeOptions: monOffice,
      accountingPrimaryOptions: accPrimary,
      accountingOtherOptions: accOther
    };
  }, [
    googleSites,
    googleTappers,
    googleOfficeStaff,
    googleSupervisors,
    store.staffDetails,
    normalizedMasters
  ]);

  const showSuccess = (text: string) => {
    setBanner({ tone: 'success', text });
    window.setTimeout(() => {
      setBanner(prev => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const showWarn = (text: string) => {
    setBanner({ tone: 'warn', text });
  };

  const showError = (text: string) => {
    setBanner({ tone: 'error', text });
  };

  const persistTaskToGoogleSheet = async (
    task: TaskItem,
    mode: 'append' | 'update',
    tokenOverride?: string | null
  ): Promise<{ synced: boolean; error?: string }> => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    try {
      if (token) {
        if (mode === 'update') {
          await updateTaskInGoogleSheet(token, task, spreadsheetId);
        } else {
          await appendTaskToGoogleSheet(token, task, spreadsheetId);
        }
        void markAppsScriptSyncedIds([task.id]);
        return { synced: true };
      }

      const scriptRes = await syncWithAppsScript({
        action: mode,
        sheet: 'taskManagement',
        record: task
      });
      if (scriptRes.success) {
        return { synced: true };
      }
      return { synced: false, error: scriptRes.message };
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      return { synced: false, error: msg };
    }
  };

  const persistJobTypeToGoogleSheet = async (
    payload: { id: string; jobType: string; createdAt: string },
    tokenOverride?: string | null
  ): Promise<{ synced: boolean; error?: string }> => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    if (token) {
      try {
        await appendJobTypeToJobSheet(
          token,
          payload.jobType,
          payload.id,
          spreadsheetId,
          payload.createdAt
        );
        const jtSlug = payload.jobType.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
        void markAppsScriptSyncedIds([payload.id, `jt-${jtSlug}`]);
        return { synced: true };
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        } else {
          return { synced: false, error: msg };
        }
      }
    }

    try {
      const scriptRes = await syncWithAppsScript({
        action: 'append',
        sheet: 'job',
        record: {
          id: payload.id,
          entryType: 'jobType',
          jobType: payload.jobType,
          createdAt: payload.createdAt
        }
      });
      if (scriptRes.success) {
        return { synced: true };
      }
      return { synced: false, error: scriptRes.message };
    } catch (err: any) {
      return { synced: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const persistTaskTitleToGoogleSheet = async (
    payload: { id: string; taskTitle: string; createdAt: string },
    tokenOverride?: string | null
  ): Promise<{ synced: boolean; error?: string }> => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    if (token) {
      try {
        await appendTaskTitleToGoogleSheet(
          token,
          payload.taskTitle,
          payload.id,
          spreadsheetId,
          payload.createdAt
        );
        void markAppsScriptSyncedIds([payload.id]);
        return { synced: true };
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        } else {
          return { synced: false, error: msg };
        }
      }
    }

    try {
      const scriptRes = await syncWithAppsScript({
        action: 'append',
        sheet: 'taskTitle',
        record: {
          id: payload.id,
          taskTitle: payload.taskTitle,
          createdAt: payload.createdAt
        }
      });
      if (scriptRes.success) {
        return { synced: true };
      }
      return { synced: false, error: scriptRes.message };
    } catch (err: any) {
      return { synced: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const persistMaterialToMaterialsSheet = async (
    material: MaterialItem,
    tokenOverride?: string | null
  ): Promise<{ synced: boolean; error?: string }> => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    if (token) {
      try {
        await appendMaterialToMaterialsSheet(token, material, spreadsheetId);
        void markAppsScriptSyncedIds([material.id]);
        return { synced: true };
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        } else {
          return { synced: false, error: msg };
        }
      }
    }

    try {
      const scriptRes = await syncWithAppsScript({
        action: 'append',
        sheet: 'materials',
        record: material
      });
      if (scriptRes.success) {
        return { synced: true };
      }
      return { synced: false, error: scriptRes.message };
    } catch (err: any) {
      return { synced: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const persistJobWorkToGoogleSheet = async (
    record: JobWorkRecord,
    mode: 'append' | 'update',
    tokenOverride?: string | null
  ): Promise<{ synced: boolean; error?: string }> => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    if (token) {
      try {
        if (mode === 'update') {
          await updateJobWorkInJobWorkSheet(token, record, spreadsheetId);
        } else {
          await appendJobWorkToJobWorkSheet(token, record, spreadsheetId);
        }
        void markAppsScriptSyncedIds([`jobWork:${record.id}`, record.id]);
        return { synced: true };
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        } else {
          return { synced: false, error: msg };
        }
      }
    }

    try {
      const scriptRes = await syncWithAppsScript({
        action: mode,
        sheet: 'jobWork',
        record
      });
      if (scriptRes.success) {
        return { synced: true };
      }
      return { synced: false, error: scriptRes.message };
    } catch (err: any) {
      return { synced: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleConnectGoogleSheet = async () => {
    try {
      const result = await googleSignIn();
      setAccessToken(result.accessToken);
      setIsSyncingTasks(true);
      try {
        const [syncedTasks, syncedTaskTitles, syncedJobCatalog, syncedMaterials, syncedJobWorks] = await Promise.all([
          syncTasksToGoogleSheet(result.accessToken, store.tasks || [], spreadsheetId),
          syncTaskTitlesToGoogleSheet(result.accessToken, store.customTaskTitles || [], spreadsheetId),
          syncJobCatalogToGoogleSheet(
            result.accessToken,
            store.customJobTypes || [],
            [],
            spreadsheetId
          ),
          syncMaterialsToGoogleSheet(result.accessToken, store.materials || [], spreadsheetId),
          syncJobWorksToJobWorkSheet(result.accessToken, store.createdSheet3 || [], spreadsheetId)
        ]);
        setGoogleTasks(syncedTasks.allRecords);
        setGoogleTaskTitles(syncedTaskTitles.taskTitles);
        setGoogleJobTypes(syncedJobCatalog.catalog.jobTypes);
        setGoogleMaterials(syncedMaterials.allRecords);
        setGoogleJobWorks(syncedJobWorks.allRecords);
        await refreshMasterLists(result.accessToken);
        const totalPushed =
          syncedTasks.pushedCount +
          syncedTaskTitles.pushedCount +
          syncedJobCatalog.pushedCount +
          syncedMaterials.pushedCount +
          syncedJobWorks.pushedCount;
        showSuccess(
          totalPushed > 0
            ? `Connected as ${result.user.email} and synced ${syncedTasks.pushedCount} task(s), ${syncedTaskTitles.pushedCount} task title(s), ${syncedJobWorks.pushedCount} job work(s), ${syncedJobCatalog.pushedCount} job type(s) & ${syncedMaterials.pushedCount} material(s).`
            : `Connected to Google Sheet as ${result.user.email}.`
        );
      } finally {
        setIsSyncingTasks(false);
      }
    } catch (err: any) {
      showError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleSyncAllTasksToSheet = async () => {
    if (!accessToken) {
      await handleConnectGoogleSheet();
      return;
    }
    setIsSyncingTasks(true);
    try {
      const [syncedTasks, syncedTaskTitles, syncedJobCatalog, syncedMaterials, syncedJobWorks] = await Promise.all([
        syncTasksToGoogleSheet(accessToken, tasks, spreadsheetId),
        syncTaskTitlesToGoogleSheet(accessToken, store.customTaskTitles || [], spreadsheetId),
        syncJobCatalogToGoogleSheet(
          accessToken,
          store.customJobTypes || [],
          [],
          spreadsheetId
        ),
        syncMaterialsToGoogleSheet(accessToken, materials, spreadsheetId),
        syncJobWorksToJobWorkSheet(accessToken, store.createdSheet3 || [], spreadsheetId)
      ]);
      setGoogleTasks(syncedTasks.allRecords);
      setGoogleTaskTitles(syncedTaskTitles.taskTitles);
      setGoogleJobTypes(syncedJobCatalog.catalog.jobTypes);
      setGoogleMaterials(syncedMaterials.allRecords);
      setGoogleJobWorks(syncedJobWorks.allRecords);
      const totalPushed =
        syncedTasks.pushedCount +
        syncedTaskTitles.pushedCount +
        syncedJobCatalog.pushedCount +
        syncedMaterials.pushedCount +
        syncedJobWorks.pushedCount;
      showSuccess(
        totalPushed > 0
          ? `Synced ${syncedTasks.pushedCount} task(s), ${syncedTaskTitles.pushedCount} task title(s) to "${syncedTaskTitles.sheetTitle}", ${syncedJobWorks.pushedCount} job work(s) to "${syncedJobWorks.sheetTitle}", ${syncedJobCatalog.pushedCount} job type(s) to "${syncedJobCatalog.sheetTitle}" & ${syncedMaterials.pushedCount} material(s) to "${syncedMaterials.sheetTitle}".`
          : `Google Sheets ("${syncedTasks.sheetTitle}", "${syncedTaskTitles.sheetTitle}", "${syncedJobWorks.sheetTitle}", "${syncedJobCatalog.sheetTitle}" & "${syncedMaterials.sheetTitle}") are up to date.`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      showError(`Failed to sync to Google Sheet: ${msg}`);
    } finally {
      setIsSyncingTasks(false);
    }
  };

  // ==================== 1. CREATE TASK STATE & HANDLERS ====================
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSite, setTaskSite] = useState('');
  const [taskAssignees, setTaskAssignees] = useState<string[]>([]);
  const [taskAssigneePickerOpen, setTaskAssigneePickerOpen] = useState(false);
  const [taskAssigneeSearch, setTaskAssigneeSearch] = useState('');
  const taskAssigneePickerRef = useRef<HTMLDivElement | null>(null);
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('Medium');
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('Pending');
  const [taskDueDate, setTaskDueDate] = useState(getTodayIso);
  const [taskSalary, setTaskSalary] = useState('');
  const [taskExpenses, setTaskExpenses] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskReplyNote, setTaskReplyNote] = useState('');
  const [completingTask, setCompletingTask] = useState<TaskItem | null>(null);
  const [completingReplyNote, setCompletingReplyNote] = useState('');
  const [completingSalary, setCompletingSalary] = useState('');
  const [completingExpenses, setCompletingExpenses] = useState('');
  const [costModalTask, setCostModalTask] = useState<TaskItem | null>(null);
  const [costModalSalary, setCostModalSalary] = useState('');
  const [costModalExpenses, setCostModalExpenses] = useState('');
  const [isSavingTaskCost, setIsSavingTaskCost] = useState(false);
  const [inlineReplyTaskId, setInlineReplyTaskId] = useState<string | null>(null);
  const [inlineReplyText, setInlineReplyText] = useState('');

  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState<'ALL' | TaskPriority>('ALL');
  const [showAddTaskTitle, setShowAddTaskTitle] = useState(false);
  const [newTaskTitleName, setNewTaskTitleName] = useState('');

  useEffect(() => {
    if (!taskAssigneePickerOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        taskAssigneePickerRef.current &&
        !taskAssigneePickerRef.current.contains(event.target as Node)
      ) {
        setTaskAssigneePickerOpen(false);
        setTaskAssigneeSearch('');
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTaskAssigneePickerOpen(false);
        setTaskAssigneeSearch('');
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [taskAssigneePickerOpen]);

  const availableAssigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    officeEmployeeOptions.forEach(name => {
      const clean = name.trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    });
    taskAssignees.forEach(name => {
      const clean = name.trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    });
    return Array.from(map.values());
  }, [officeEmployeeOptions, taskAssignees]);

  const filteredAssigneeOptions = useMemo(() => {
    const q = taskAssigneeSearch.trim().toLowerCase();
    if (!q) return availableAssigneeOptions;
    return availableAssigneeOptions.filter(name => name.toLowerCase().includes(q));
  }, [availableAssigneeOptions, taskAssigneeSearch]);

  const toggleTaskAssignee = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    setTaskAssignees(prev =>
      prev.some(item => item.toLowerCase() === key)
        ? prev.filter(item => item.toLowerCase() !== key)
        : [...prev, clean]
    );
  };

  // Task Titles from the Task Titles page in Google Sheet (+ locally added customTaskTitles)
  const taskTitleOptions = useMemo(() => {
    const map = new Map<string, string>();
    googleTaskTitles.forEach(t => {
      const clean = (t || '').trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    });
    (store.customTaskTitles || []).forEach(t => {
      const clean = (t || '').trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [googleTaskTitles, store.customTaskTitles]);

  const handleAddNewTaskTitle = async () => {
    const cleaned = newTaskTitleName.trim();
    if (!cleaned) {
      showError('Please enter a new Task Title.');
      return;
    }

    const nowIso = new Date().toISOString();
    const ttId = `tt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existingMatch = taskTitleOptions.find(t => t.toLowerCase() === cleaned.toLowerCase());
    const alreadyInSheet = googleTaskTitles.some(t => t.trim().toLowerCase() === cleaned.toLowerCase());

    setIsSavingTaskTitle(true);
    try {
      const targetName = existingMatch || cleaned;
      const storePromise = !existingMatch
        ? Promise.resolve(
            onUpdateStore(
              {
                ...store,
                customTaskTitles: Array.from(new Set([...(store.customTaskTitles || []), cleaned]))
              },
              { skipAutoSync: true }
            )
          )
        : Promise.resolve();
      setTaskTitle(targetName);
      setShowAddTaskTitle(false);
      setNewTaskTitleName('');

      if (!alreadyInSheet) {
        const [, sheetRes] = await Promise.all([
          storePromise,
          persistTaskTitleToGoogleSheet({
            id: ttId,
            taskTitle: targetName,
            createdAt: nowIso
          })
        ]);
        if (sheetRes.synced) {
          setGoogleTaskTitles(prev =>
            prev.some(t => t.trim().toLowerCase() === targetName.toLowerCase()) ? prev : [...prev, targetName]
          );
          showSuccess(`Saved Task Title "${targetName}" to "Task Titles" page in Google Sheet.`);
        } else {
          showWarn(
            `Added Task Title "${targetName}" locally. Click "Connect Google Sheet" (or update Code.gs) to save directly to the "Task Titles" page.`
          );
        }
      } else {
        await storePromise;
        showSuccess(`Selected Task Title "${targetName}" from Task Titles sheet.`);
      }
    } finally {
      setIsSavingTaskTitle(false);
    }
  };

  const parseNonNegativeAmount = (raw: string): number | undefined => {
    const cleaned = raw.replace(/[₹,\s]/g, '').trim();
    if (!cleaned) return undefined;
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : undefined;
  };

  const resetTaskForm = () => {
    setEditingTaskId(null);
    setTaskTitle('');
    setTaskSite('');
    setTaskAssignees([]);
    setTaskAssigneePickerOpen(false);
    setTaskAssigneeSearch('');
    setTaskPriority('Medium');
    setTaskStatus('Pending');
    setTaskDueDate(getTodayIso());
    setTaskSalary('');
    setTaskExpenses('');
    setTaskNotes('');
    setTaskReplyNote('');
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      showError('Please select or add a task title.');
      return;
    }

    const parsedSalary = parseNonNegativeAmount(taskSalary);
    const parsedExpenses = parseNonNegativeAmount(taskExpenses);
    if (taskSalary.trim() && parsedSalary === undefined) {
      showError('Please enter a valid non-negative salary amount.');
      return;
    }
    if (taskExpenses.trim() && parsedExpenses === undefined) {
      showError('Please enter a valid non-negative expenses amount.');
      return;
    }

    const nowIso = new Date().toISOString();
    setIsSavingTask(true);

    try {
      if (editingTaskId) {
        const existingTask = tasks.find(t => t.id === editingTaskId);
        const updatedTask: TaskItem = {
          ...(existingTask || { id: editingTaskId, createdAt: nowIso }),
          id: editingTaskId,
          title: taskTitle.trim(),
          site: taskSite.trim() || undefined,
          assignee: formatAssignees(taskAssignees),
          priority: taskPriority,
          status: taskStatus,
          dueDate: taskDueDate || getTodayIso(),
          salary: parsedSalary,
          expenses: parsedExpenses,
          notes: taskNotes.trim(),
          replyNote: taskReplyNote.trim(),
          createdAt: existingTask?.createdAt || nowIso,
          updatedAt: nowIso
        };

        const localExists = (store.tasks || []).some(t => t.id === editingTaskId);
        const nextStoreTasks = localExists
          ? (store.tasks || []).map(t => (t.id === editingTaskId ? updatedTask : t))
          : [updatedTask, ...(store.tasks || [])];

        setGoogleTasks(prev =>
          prev.some(t => t.id === updatedTask.id)
            ? prev.map(t => (t.id === updatedTask.id ? updatedTask : t))
            : [updatedTask, ...prev]
        );
        const [, sheetRes] = await Promise.all([
          Promise.resolve(onUpdateStore({ ...store, tasks: nextStoreTasks }, { skipAutoSync: true })),
          persistTaskToGoogleSheet(updatedTask, 'update')
        ]);
        if (sheetRes.synced) {
          showSuccess(`Updated task "${updatedTask.title}" in Task Management Google Sheet page.`);
        } else {
          showWarn(
            `Updated task "${updatedTask.title}" locally. Connect Google Sheet or update Code.gs to push directly to the Task Management page.`
          );
        }
        resetTaskForm();
        return;
      }

      const newTask: TaskItem = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: taskTitle.trim(),
        ...(taskSite.trim() ? { site: taskSite.trim() } : {}),
        assignee: formatAssignees(taskAssignees),
        priority: taskPriority,
        status: taskStatus,
        dueDate: taskDueDate || getTodayIso(),
        ...(parsedSalary !== undefined ? { salary: parsedSalary } : {}),
        ...(parsedExpenses !== undefined ? { expenses: parsedExpenses } : {}),
        notes: taskNotes.trim(),
        replyNote: taskReplyNote.trim(),
        createdAt: nowIso
      };

      setGoogleTasks(prev => [newTask, ...prev]);
      const [, sheetRes] = await Promise.all([
        Promise.resolve(
          onUpdateStore(
            {
              ...store,
              tasks: [newTask, ...(store.tasks || [])]
            },
            { skipAutoSync: true }
          )
        ),
        persistTaskToGoogleSheet(newTask, 'append')
      ]);
      if (sheetRes.synced) {
        showSuccess(`Saved task "${newTask.title}" to Task Management page in Google Sheet.`);
      } else {
        showWarn(
          `Saved task "${newTask.title}" locally. Connect Google Sheet or update Code.gs to save directly to the Task Management page.`
        );
      }
      resetTaskForm();
    } finally {
      setIsSavingTask(false);
    }
  };

  const handleEditTask = (t: TaskItem) => {
    setEditingTaskId(t.id);
    setTaskTitle(t.title);
    setTaskSite(t.site || '');
    setTaskAssignees(parseAssignees(t.assignee));
    setTaskAssigneePickerOpen(false);
    setTaskAssigneeSearch('');
    setTaskPriority(t.priority);
    setTaskStatus(t.status);
    setTaskDueDate(t.dueDate || getTodayIso());
    setTaskSalary(t.salary !== undefined ? String(t.salary) : '');
    setTaskExpenses(t.expenses !== undefined ? String(t.expenses) : '');
    setTaskNotes(t.notes || '');
    setTaskReplyNote(t.replyNote || '');
    setActiveSubTab('create_task');
  };

  const handleOpenCostModal = (task: TaskItem) => {
    setCostModalTask(task);
    setCostModalSalary(task.salary !== undefined ? String(task.salary) : '');
    setCostModalExpenses(task.expenses !== undefined ? String(task.expenses) : '');
  };

  const handleSaveTaskCost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!costModalTask) return;
    const parsedSalary = parseNonNegativeAmount(costModalSalary);
    const parsedExpenses = parseNonNegativeAmount(costModalExpenses);
    if (costModalSalary.trim() && parsedSalary === undefined) {
      showError('Please enter a valid non-negative salary amount.');
      return;
    }
    if (costModalExpenses.trim() && parsedExpenses === undefined) {
      showError('Please enter a valid non-negative expenses amount.');
      return;
    }

    setIsSavingTaskCost(true);
    try {
      const nowIso = new Date().toISOString();
      const updatedTask: TaskItem = {
        ...costModalTask,
        salary: parsedSalary,
        expenses: parsedExpenses,
        updatedAt: nowIso
      };
      const localExists = (store.tasks || []).some(t => t.id === costModalTask.id);
      const nextStoreTasks = localExists
        ? (store.tasks || []).map(t => (t.id === costModalTask.id ? updatedTask : t))
        : [updatedTask, ...(store.tasks || [])];
      setGoogleTasks(prev =>
        prev.some(t => t.id === updatedTask.id)
          ? prev.map(t => (t.id === updatedTask.id ? updatedTask : t))
          : [updatedTask, ...prev]
      );
      if (editingTaskId === costModalTask.id) {
        setTaskSalary(parsedSalary !== undefined ? String(parsedSalary) : '');
        setTaskExpenses(parsedExpenses !== undefined ? String(parsedExpenses) : '');
      }
      const targetTitle = costModalTask.title;
      setCostModalTask(null);
      setCostModalSalary('');
      setCostModalExpenses('');
      const [, sheetRes] = await Promise.all([
        Promise.resolve(onUpdateStore({ ...store, tasks: nextStoreTasks }, { skipAutoSync: true })),
        persistTaskToGoogleSheet(updatedTask, 'update')
      ]);
      showSuccess(
        sheetRes.synced
          ? `Saved salary & expenses for "${targetTitle}" to Task Management sheet.`
          : `Saved salary & expenses for "${targetTitle}" locally.`
      );
    } finally {
      setIsSavingTaskCost(false);
    }
  };

  const handleChangeTaskStatus = async (task: TaskItem, nextStatus: TaskStatus) => {
    if (nextStatus === task.status) return;
    if (nextStatus === 'Completed') {
      setCompletingTask(task);
      setCompletingReplyNote(task.replyNote || '');
      setCompletingSalary(task.salary !== undefined ? String(task.salary) : '');
      setCompletingExpenses(task.expenses !== undefined ? String(task.expenses) : '');
      return;
    }
    const updatedTask: TaskItem = {
      ...task,
      status: nextStatus,
      updatedAt: new Date().toISOString()
    };
    const localExists = (store.tasks || []).some(t => t.id === task.id);
    const nextStoreTasks = localExists
      ? (store.tasks || []).map(t => (t.id === task.id ? updatedTask : t))
      : [updatedTask, ...(store.tasks || [])];
    setGoogleTasks(prev =>
      prev.some(t => t.id === updatedTask.id)
        ? prev.map(t => (t.id === updatedTask.id ? updatedTask : t))
        : prev
    );
    const [, sheetRes] = await Promise.all([
      Promise.resolve(onUpdateStore({ ...store, tasks: nextStoreTasks }, { skipAutoSync: true })),
      persistTaskToGoogleSheet(updatedTask, 'update')
    ]);
    if (sheetRes.synced) {
      showSuccess(`Task "${task.title}" marked as ${nextStatus} in Task Management sheet.`);
    } else {
      showSuccess(`Task "${task.title}" marked as ${nextStatus}.`);
    }
  };

  const handleConfirmCompleteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingTask) return;
    const parsedSalary = parseNonNegativeAmount(completingSalary);
    const parsedExpenses = parseNonNegativeAmount(completingExpenses);
    if (completingSalary.trim() && parsedSalary === undefined) {
      showError('Please enter a valid non-negative salary amount.');
      return;
    }
    if (completingExpenses.trim() && parsedExpenses === undefined) {
      showError('Please enter a valid non-negative expenses amount.');
      return;
    }
    const nowIso = new Date().toISOString();
    const cleanedReply = completingReplyNote.trim();
    const updatedTask: TaskItem = {
      ...completingTask,
      status: 'Completed' as TaskStatus,
      salary: parsedSalary,
      expenses: parsedExpenses,
      replyNote: cleanedReply,
      updatedAt: nowIso
    };
    const localExists = (store.tasks || []).some(t => t.id === completingTask.id);
    const nextStoreTasks = localExists
      ? (store.tasks || []).map(t => (t.id === completingTask.id ? updatedTask : t))
      : [updatedTask, ...(store.tasks || [])];
    setGoogleTasks(prev =>
      prev.some(t => t.id === updatedTask.id)
        ? prev.map(t => (t.id === updatedTask.id ? updatedTask : t))
        : prev
    );
    if (editingTaskId === completingTask.id) {
      setTaskStatus('Completed');
      setTaskSalary(parsedSalary !== undefined ? String(parsedSalary) : '');
      setTaskExpenses(parsedExpenses !== undefined ? String(parsedExpenses) : '');
      setTaskReplyNote(cleanedReply);
    }
    const completedTitle = completingTask.title;
    setCompletingTask(null);
    setCompletingReplyNote('');
    setCompletingSalary('');
    setCompletingExpenses('');
    const [, sheetRes] = await Promise.all([
      Promise.resolve(onUpdateStore({ ...store, tasks: nextStoreTasks }, { skipAutoSync: true })),
      persistTaskToGoogleSheet(updatedTask, 'update')
    ]);
    showSuccess(
      sheetRes.synced
        ? `Task "${completedTitle}" marked as Completed and saved to Task Management sheet.`
        : cleanedReply
        ? `Task "${completedTitle}" marked as Completed with reply note.`
        : `Task "${completedTitle}" marked as Completed.`
    );
  };

  const handleStartInlineReply = (task: TaskItem) => {
    setInlineReplyTaskId(task.id);
    setInlineReplyText(task.replyNote || '');
  };

  const handleSaveInlineReply = async (taskId: string) => {
    const existingTask = tasks.find(t => t.id === taskId);
    if (!existingTask) return;
    const nowIso = new Date().toISOString();
    const cleaned = inlineReplyText.trim();
    const updatedTask: TaskItem = {
      ...existingTask,
      replyNote: cleaned,
      updatedAt: nowIso
    };
    const localExists = (store.tasks || []).some(t => t.id === taskId);
    const nextStoreTasks = localExists
      ? (store.tasks || []).map(t => (t.id === taskId ? updatedTask : t))
      : [updatedTask, ...(store.tasks || [])];
    setGoogleTasks(prev =>
      prev.some(t => t.id === taskId)
        ? prev.map(t => (t.id === taskId ? updatedTask : t))
        : prev
    );
    if (editingTaskId === taskId) {
      setTaskReplyNote(cleaned);
    }
    setInlineReplyTaskId(null);
    setInlineReplyText('');
    const [, sheetRes] = await Promise.all([
      Promise.resolve(onUpdateStore({ ...store, tasks: nextStoreTasks }, { skipAutoSync: true })),
      persistTaskToGoogleSheet(updatedTask, 'update')
    ]);
    showSuccess(
      sheetRes.synced
        ? 'Reply note saved to Task Management Google Sheet page.'
        : 'Reply note saved.'
    );
  };

  const handleDeleteTask = async (taskId: string) => {
    setDeletedTaskIds(prev => new Set(prev).add(taskId));
    const nextStoreTasks = (store.tasks || []).filter(t => t.id !== taskId);
    setGoogleTasks(prev => prev.filter(t => t.id !== taskId));
    if (editingTaskId === taskId) resetTaskForm();
    if (inlineReplyTaskId === taskId) {
      setInlineReplyTaskId(null);
      setInlineReplyText('');
    }
    const storePromise = Promise.resolve(onUpdateStore({ ...store, tasks: nextStoreTasks }, { skipAutoSync: true }));
    const sheetPromise = (accessToken
      ? deleteTaskFromGoogleSheet(accessToken, taskId, spreadsheetId)
      : syncWithAppsScript({ action: 'delete', sheet: 'taskManagement', id: taskId })
    ).catch(err => {
      console.warn('Could not delete task from Google Sheet:', err);
    });
    await Promise.all([storePromise, sheetPromise]);
    showSuccess('Task removed.');
  };

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return tasks.filter(t => {
      if (taskStatusFilter !== 'ALL' && t.status !== taskStatusFilter) return false;
      if (taskPriorityFilter !== 'ALL' && t.priority !== taskPriorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.site || '').toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        (t.replyNote || '').toLowerCase().includes(q)
      );
    });
  }, [tasks, taskSearch, taskStatusFilter, taskPriorityFilter]);

  const filteredTaskCostTotals = useMemo(() => {
    let salary = 0;
    let expenses = 0;
    for (const t of filteredTasks) {
      if (typeof t.salary === 'number' && Number.isFinite(t.salary)) salary += t.salary;
      if (typeof t.expenses === 'number' && Number.isFinite(t.expenses)) expenses += t.expenses;
    }
    return { salary, expenses, total: salary + expenses };
  }, [filteredTasks]);

  // ==================== 2. CREATE JOB WORK STATE & HANDLERS ====================
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [jwDate, setJwDate] = useState(getTodayIso);
  const [jwSite, setJwSite] = useState('');
  const [jwJobType, setJwJobType] = useState('');
  const [jwWorkers, setJwWorkers] = useState<string[]>([]);
  const [jwWorkerPickerOpen, setJwWorkerPickerOpen] = useState(false);
  const [jwWorkerSearch, setJwWorkerSearch] = useState('');
  const jwWorkerPickerRef = useRef<HTMLDivElement | null>(null);
  const [jwMonitoringStaff, setJwMonitoringStaff] = useState('');
  const [jwAccountingStaff, setJwAccountingStaff] = useState('');
  const [jwMaterialId, setJwMaterialId] = useState('');
  const [jwMaterialUsed, setJwMaterialUsed] = useState('');
  const [jwMaterialQty, setJwMaterialQty] = useState('');
  const [jwMaterialCost, setJwMaterialCost] = useState('');
  const [deductStockOnSave, setDeductStockOnSave] = useState<boolean>(true);
  const [jwUnitsDone, setJwUnitsDone] = useState('');
  const [jwUnitType, setJwUnitType] = useState(WORK_UNITS[0]);
  const [jwLaborCost, setJwLaborCost] = useState('');
  const [jwOtherExp, setJwOtherExp] = useState('');
  const [jwStatus, setJwStatus] = useState<'Completed' | 'In Progress' | 'Verified'>('Completed');
  const [jwRemarks, setJwRemarks] = useState('');

  const [jwSearch, setJwSearch] = useState('');
  const [jwStatusFilter, setJwStatusFilter] = useState<'ALL' | 'Completed' | 'In Progress' | 'Verified'>('ALL');
  const [jwStartDate, setJwStartDate] = useState('');
  const [jwEndDate, setJwEndDate] = useState('');
  const [jwWorkerFilter, setJwWorkerFilter] = useState('ALL');
  const [jwLedgerView, setJwLedgerView] = useState<'entries' | 'worker_labour'>('entries');

  useEffect(() => {
    if (!jwWorkerPickerOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        jwWorkerPickerRef.current &&
        !jwWorkerPickerRef.current.contains(event.target as Node)
      ) {
        setJwWorkerPickerOpen(false);
        setJwWorkerSearch('');
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setJwWorkerPickerOpen(false);
        setJwWorkerSearch('');
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [jwWorkerPickerOpen]);

  const toggleJwWorker = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    setJwWorkers(prev =>
      prev.some(item => item.toLowerCase() === key)
        ? prev.filter(item => item.toLowerCase() !== key)
        : [...prev, clean]
    );
  };

  const legacySelectedJwWorkers = useMemo(
    () =>
      jwWorkers.filter(
        w => !workerOptions.some(opt => opt.toLowerCase() === w.toLowerCase())
      ),
    [jwWorkers, workerOptions]
  );

  const groupedFilteredJwWorkerOptions = useMemo(() => {
    const q = jwWorkerSearch.trim().toLowerCase();
    const match = (w: string) => !q || w.toLowerCase().includes(q);
    return {
      legacy: legacySelectedJwWorkers.filter(match),
      tappers: tapperWorkerOptions.filter(match),
      office: officeOnlyWorkerOptions.filter(match),
      supervisors: supervisorOnlyWorkerOptions.filter(match)
    };
  }, [
    jwWorkerSearch,
    legacySelectedJwWorkers,
    tapperWorkerOptions,
    officeOnlyWorkerOptions,
    supervisorOnlyWorkerOptions
  ]);

  const allFilteredJwWorkerFlat = useMemo(
    () => [
      ...groupedFilteredJwWorkerOptions.legacy,
      ...groupedFilteredJwWorkerOptions.tappers,
      ...groupedFilteredJwWorkerOptions.office,
      ...groupedFilteredJwWorkerOptions.supervisors
    ],
    [groupedFilteredJwWorkerOptions]
  );

  const [showAddJobType, setShowAddJobType] = useState(false);
  const [newJobTypeName, setNewJobTypeName] = useState('');
  const [showAddJwMaterial, setShowAddJwMaterial] = useState(false);
  const [newJwMatName, setNewJwMatName] = useState('');
  const [newJwMatUnit, setNewJwMatUnit] = useState(MATERIAL_UNITS[0]);
  const [newJwMatUnitCost, setNewJwMatUnitCost] = useState('');

  // Job Types strictly from the job page in Google Sheet (+ locally added customJobTypes)
  const jobTypeOptions = useMemo(() => {
    const map = new Map<string, string>();
    googleJobTypes.forEach(j => {
      const clean = (j || '').trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    });
    (store.customJobTypes || []).forEach(j => {
      const clean = (j || '').trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [googleJobTypes, store.customJobTypes]);

  const sortedMaterialOptions = useMemo(
    () =>
      [...materials].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      ),
    [materials]
  );

  const handleAddNewJobType = async () => {
    const cleaned = newJobTypeName.trim();
    if (!cleaned) {
      showError('Please enter a new Job Type name.');
      return;
    }

    const nowIso = new Date().toISOString();
    const jtId = `jt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existingMatch = jobTypeOptions.find(j => j.toLowerCase() === cleaned.toLowerCase());
    const alreadyInSheet = googleJobTypes.some(j => j.trim().toLowerCase() === cleaned.toLowerCase());

    setIsSavingJobType(true);
    try {
      const targetName = existingMatch || cleaned;
      const storePromise = !existingMatch
        ? Promise.resolve(
            onUpdateStore(
              { ...store, customJobTypes: Array.from(new Set([...(store.customJobTypes || []), cleaned])) },
              { skipAutoSync: true }
            )
          )
        : Promise.resolve();
      setJwJobType(targetName);
      setShowAddJobType(false);
      setNewJobTypeName('');

      if (!alreadyInSheet) {
        const [, sheetRes] = await Promise.all([
          storePromise,
          persistJobTypeToGoogleSheet({
            id: jtId,
            jobType: targetName,
            createdAt: nowIso
          })
        ]);
        if (sheetRes.synced) {
          setGoogleJobTypes(prev =>
            prev.some(j => j.trim().toLowerCase() === targetName.toLowerCase()) ? prev : [...prev, targetName]
          );
          showSuccess(`Saved Job Type "${targetName}" to job page in Google Sheet.`);
        } else {
          showWarn(
            `Added Job Type "${targetName}" locally. Click "Connect Google Sheet" (or update Code.gs) to save directly to job page.`
          );
        }
      } else {
        await storePromise;
        showSuccess(`Selected Job Type "${targetName}" from job sheet.`);
      }
    } finally {
      setIsSavingJobType(false);
    }
  };

  const handleAddNewJwMaterial = async () => {
    const cleaned = newJwMatName.trim();
    if (!cleaned) {
      showError('Please enter a new Material Name.');
      return;
    }

    setIsSavingJobMaterial(true);
    try {
      const existingMat = materials.find(m => m.name.trim().toLowerCase() === cleaned.toLowerCase());
      const alreadyInSheet = googleMaterials.some(
        m => m.name.trim().toLowerCase() === cleaned.toLowerCase()
      );

      if (existingMat) {
        setJwMaterialId(existingMat.id);
        setJwMaterialUsed(existingMat.name);
        const qty = parseFloat(jwMaterialQty) || 0;
        if (qty > 0 && existingMat.unitCost > 0) {
          setJwMaterialCost(String(Math.round(qty * existingMat.unitCost * 100) / 100));
        }
        setShowAddJwMaterial(false);
        setNewJwMatName('');
        setNewJwMatUnitCost('');

        if (!alreadyInSheet) {
          const sheetRes = await persistMaterialToMaterialsSheet(existingMat);
          if (sheetRes.synced) {
            setGoogleMaterials(prev => [existingMat, ...prev]);
            showSuccess(`Saved material "${existingMat.name}" to MATERIALS page in Google Sheet.`);
          } else {
            showWarn(
              `Selected material "${existingMat.name}". Click "Connect Google Sheet" (or update Code.gs) to save directly to MATERIALS page.`
            );
          }
        } else {
          showSuccess(`Selected existing material "${existingMat.name}".`);
        }
        return;
      }

      const unitCost = parseFloat(newJwMatUnitCost) || 0;
      const nowIso = new Date().toISOString();
      const newMat: MaterialItem = {
        id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleaned,
        category: '',
        unit: newJwMatUnit,
        stockQty: 0,
        reorderLevel: 5,
        unitCost,
        supplier: '',
        notes: 'Added from Create Job Work',
        createdAt: nowIso
      };
      setJwMaterialId(newMat.id);
      setJwMaterialUsed(newMat.name);
      const qty = parseFloat(jwMaterialQty) || 0;
      if (qty > 0 && unitCost > 0) {
        setJwMaterialCost(String(Math.round(qty * unitCost * 100) / 100));
      }
      setShowAddJwMaterial(false);
      setNewJwMatName('');
      setNewJwMatUnitCost('');

      const [, sheetRes] = await Promise.all([
        Promise.resolve(onUpdateStore({ ...store, materials: [newMat, ...(store.materials || [])] }, { skipAutoSync: true })),
        persistMaterialToMaterialsSheet(newMat)
      ]);
      if (sheetRes.synced) {
        setGoogleMaterials(prev => [newMat, ...prev]);
        showSuccess(`Saved material "${newMat.name}" to MATERIALS page in Google Sheet.`);
      } else {
        showWarn(
          `Added material "${newMat.name}" locally. Click "Connect Google Sheet" (or update Code.gs) to save directly to MATERIALS page.`
        );
      }
    } finally {
      setIsSavingJobMaterial(false);
    }
  };

  const resetJobWorkForm = () => {
    setEditingJobId(null);
    setLinkedTaskId(null);
    setJwDate(getTodayIso());
    setJwSite('');
    setJwJobType('');
    setJwWorkers([]);
    setJwWorkerPickerOpen(false);
    setJwWorkerSearch('');
    setJwMonitoringStaff('');
    setJwAccountingStaff('');
    setJwMaterialId('');
    setJwMaterialUsed('');
    setJwMaterialQty('');
    setJwMaterialCost('');
    setDeductStockOnSave(true);
    setJwUnitsDone('');
    setJwUnitType(WORK_UNITS[0]);
    setJwLaborCost('');
    setJwOtherExp('');
    setJwStatus('Completed');
    setJwRemarks('');
    setShowAddJobType(false);
    setNewJobTypeName('');
    setShowAddJwMaterial(false);
    setNewJwMatName('');
    setNewJwMatUnitCost('');
  };

  const handleSelectJwMaterial = (matName: string) => {
    setJwMaterialUsed(matName);
    const mat = materials.find(m => m.name.trim().toLowerCase() === matName.trim().toLowerCase());
    setJwMaterialId(mat?.id || '');
    if (!mat) return;
    const qty = parseFloat(jwMaterialQty) || 0;
    if (qty > 0 && mat.unitCost > 0) {
      setJwMaterialCost(String(Math.round(qty * mat.unitCost * 100) / 100));
    }
  };

  const handleJwMaterialQtyChange = (val: string) => {
    setJwMaterialQty(val);
    const mat = materials.find(m => m.id === jwMaterialId);
    const qty = parseFloat(val) || 0;
    if (mat && mat.unitCost > 0 && qty >= 0) {
      setJwMaterialCost(qty > 0 ? String(Math.round(qty * mat.unitCost * 100) / 100) : '');
    }
  };

  const computedJwTotal = useMemo(() => {
    const labor = parseFloat(jwLaborCost) || 0;
    const matCost = parseFloat(jwMaterialCost) || 0;
    const other = parseFloat(jwOtherExp) || 0;
    return Math.round((labor + matCost + other) * 100) / 100;
  }, [jwLaborCost, jwMaterialCost, jwOtherExp]);

  const computedJwRate = useMemo(() => {
    const units = parseFloat(jwUnitsDone) || 0;
    const labor = parseFloat(jwLaborCost) || 0;
    return units > 0 ? Math.round((labor / units) * 100) / 100 : 0;
  }, [jwUnitsDone, jwLaborCost]);

  const handleSaveJobWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jwSite.trim() || jwWorkers.length === 0 || !jwJobType.trim() || !jwDate) {
      showError('Date, Job Type, Site // Block, and at least one Worker are required for Job Work.');
      return;
    }

    const units = parseFloat(jwUnitsDone) || 0;
    const labor = parseFloat(jwLaborCost) || 0;
    const matCost = parseFloat(jwMaterialCost) || 0;
    const other = parseFloat(jwOtherExp) || 0;
    const total = Math.round((labor + matCost + other) * 100) / 100;
    const ratePerUnit = units > 0 ? Math.round((labor / units) * 100) / 100 : 0;
    const matQty = parseFloat(jwMaterialQty) || 0;
    const matName = jwMaterialUsed.trim();

    setIsSavingJobWork(true);
    try {
      if (editingJobId) {
        const existing = mergedJobWorkRecords.find(r => r.id === editingJobId);
        const updatedRec: JobWorkRecord = {
          id: editingJobId,
          rawId: existing?.rawId || editingJobId,
          date: formatIsoToDisplayDashDate(jwDate),
          isoDate: jwDate,
          site: jwSite.trim(),
          jobType: jwJobType.trim() || 'Job Work',
          worker: formatWorkerNames(jwWorkers),
          monitoringStaff: jwMonitoringStaff.trim() || undefined,
          accountingStaff: jwAccountingStaff.trim() || undefined,
          materialUsed: matName,
          materialQty: matQty,
          unitsDone: units,
          unitType: jwUnitType || 'Trees',
          ratePerUnit,
          laborCost: labor,
          materialCost: matCost,
          otherExp: other,
          totalAmount: total,
          status: jwStatus,
          remarks:
            jwRemarks.trim() ||
            (matName ? `Material: ${matName}${matQty > 0 ? ` (${matQty})` : ''}` : '')
        };

        const isCreatedLocally = store.createdSheet3.some(c => c.id === editingJobId);
        const nextCreated = isCreatedLocally
          ? store.createdSheet3.map(c => (c.id === editingJobId ? updatedRec : c))
          : store.createdSheet3;
        const nextEdited = { ...store.editedSheet3, [editingJobId]: updatedRec };

        const [, sheetRes] = await Promise.all([
          Promise.resolve(
            onUpdateStore(
              {
                ...store,
                createdSheet3: nextCreated,
                editedSheet3: nextEdited,
                auditLog: [
                  {
                    id: `aud-${Date.now()}`,
                    sheetType: 'sheet3' as const,
                    action: 'edit' as const,
                    recordId: editingJobId,
                    summary: `${updatedRec.worker} · ${updatedRec.site} (${updatedRec.jobType})`,
                    amount: total,
                    isoDate: updatedRec.isoDate,
                    timestamp: new Date().toISOString()
                  },
                  ...store.auditLog
                ].slice(0, 250)
              },
              { skipAutoSync: true }
            )
          ),
          persistJobWorkToGoogleSheet(updatedRec, 'update')
        ]);
        if (sheetRes.synced) {
          setGoogleJobWorks(prev =>
            prev.some(g => g.id === updatedRec.id)
              ? prev.map(g => (g.id === updatedRec.id ? updatedRec : g))
              : [updatedRec, ...prev]
          );
          showSuccess(`Updated Job Work for ${updatedRec.site} in the job work page in Google Sheet.`);
        } else {
          showWarn(
            `Updated Job Work locally. Click "Connect Google Sheet" (or update Code.gs) to update the job work page in Google Sheet.`
          );
        }
        resetJobWorkForm();
        return;
      }

      const newId = `custom-s3-${Date.now()}`;
      const newRec: JobWorkRecord = {
        id: newId,
        rawId: `JW-${store.createdSheet3.length + 1}`,
        date: formatIsoToDisplayDashDate(jwDate),
        isoDate: jwDate,
        site: jwSite.trim(),
        jobType: jwJobType.trim() || 'Job Work',
        worker: formatWorkerNames(jwWorkers),
        monitoringStaff: jwMonitoringStaff.trim() || undefined,
        accountingStaff: jwAccountingStaff.trim() || undefined,
        materialUsed: matName,
        materialQty: matQty,
        unitsDone: units,
        unitType: jwUnitType || 'Trees',
        ratePerUnit,
        laborCost: labor,
        materialCost: matCost,
        otherExp: other,
        totalAmount: total,
        status: jwStatus,
        remarks:
          jwRemarks.trim() ||
          (matName ? `Material: ${matName}${matQty > 0 ? ` (${matQty})` : ''}` : '')
      };

      // Deduct stock if linked to a catalog material
      let nextMaterials = materials;
      if (deductStockOnSave && matQty > 0 && (jwMaterialId || matName)) {
        nextMaterials = materials.map(m => {
          const matches = jwMaterialId
            ? m.id === jwMaterialId
            : m.name.trim().toLowerCase() === matName.toLowerCase();
          if (!matches) return m;
          return {
            ...m,
            stockQty: Math.max(0, Math.round((m.stockQty - matQty) * 100) / 100),
            updatedAt: new Date().toISOString()
          };
        });
      }

      // Mark linked task completed & reference this Job Work if created from a task
      let nextTasks = store.tasks || [];
      let updatedLinkedTask: TaskItem | null = null;
      if (linkedTaskId) {
        const targetTask = tasks.find(t => t.id === linkedTaskId);
        if (targetTask) {
          updatedLinkedTask = {
            ...targetTask,
            status: 'Completed' as TaskStatus,
            linkedJobWorkId: newId,
            updatedAt: new Date().toISOString()
          };
          const existsInStore = nextTasks.some(t => t.id === linkedTaskId);
          nextTasks = existsInStore
            ? nextTasks.map(t => (t.id === linkedTaskId ? updatedLinkedTask! : t))
            : [updatedLinkedTask, ...nextTasks];
        }
      }

      if (updatedLinkedTask) {
        setGoogleTasks(prev =>
          prev.some(t => t.id === updatedLinkedTask!.id)
            ? prev.map(t => (t.id === updatedLinkedTask!.id ? updatedLinkedTask! : t))
            : prev
        );
      }

      const storePromise = Promise.resolve(
        onUpdateStore(
          {
            ...store,
            createdSheet3: [newRec, ...store.createdSheet3],
            materials: nextMaterials,
            tasks: nextTasks,
            auditLog: [
              {
                id: `aud-${Date.now()}`,
                sheetType: 'sheet3' as const,
                action: 'create' as const,
                recordId: newId,
                summary: `${newRec.worker} · ${newRec.site} (${newRec.jobType})`,
                amount: total,
                isoDate: newRec.isoDate,
                timestamp: new Date().toISOString()
              },
              ...store.auditLog
            ].slice(0, 250)
          },
          { skipAutoSync: true }
        )
      );

      const [, sheetRes] = await Promise.all([
        storePromise,
        persistJobWorkToGoogleSheet(newRec, 'append'),
        updatedLinkedTask ? persistTaskToGoogleSheet(updatedLinkedTask, 'update').catch(() => {}) : Promise.resolve()
      ]);
      if (sheetRes.synced) {
        setGoogleJobWorks(prev => [newRec, ...prev]);
        showSuccess(`Saved Job Work "${newRec.jobType}" for ${newRec.site} to the job work page in Google Sheet.`);
      } else {
        showWarn(
          `Saved Job Work "${newRec.jobType}" locally. Click "Connect Google Sheet" (or update Code.gs) to save directly to the job work page in Google Sheet.`
        );
      }
      resetJobWorkForm();
    } finally {
      setIsSavingJobWork(false);
    }
  };

  const handleEditJobWork = (r: JobWorkRecord) => {
    setEditingJobId(r.id);
    setLinkedTaskId(null);
    setJwDate(r.isoDate || getTodayIso());
    setJwSite(r.site || '');
    setJwJobType(r.jobType || 'Job Work');
    setJwWorkers(parseWorkerNames(r.worker));
    setJwWorkerPickerOpen(false);
    setJwWorkerSearch('');
    setJwMonitoringStaff(r.monitoringStaff || '');
    setJwAccountingStaff(r.accountingStaff || '');
    const matchedMat = materials.find(
      m => m.name.trim().toLowerCase() === (r.materialUsed || '').trim().toLowerCase()
    );
    setJwMaterialId(matchedMat?.id || '');
    setJwMaterialUsed(r.materialUsed || '');
    setJwMaterialQty(r.materialQty ? String(r.materialQty) : '');
    setJwMaterialCost(r.materialCost ? String(r.materialCost) : '');
    setJwUnitsDone(r.unitsDone ? String(r.unitsDone) : '');
    setJwUnitType(r.unitType || 'Trees');
    setJwLaborCost(r.laborCost ? String(r.laborCost) : '');
    setJwOtherExp(r.otherExp ? String(r.otherExp) : '');
    setJwStatus(r.status || 'Completed');
    setJwRemarks(r.remarks || '');
  };

  const handleDeleteJobWork = async (r: JobWorkRecord) => {
    setDeletedJobWorkIds(prev => {
      const next = new Set(prev);
      next.add(r.id);
      return next;
    });
    const isCreated = store.createdSheet3.some(c => c.id === r.id);
    const nextCreated = isCreated
      ? store.createdSheet3.filter(c => c.id !== r.id)
      : store.createdSheet3;
    const nextDeleted = Array.from(new Set([...store.deletedSheet3Ids, r.id]));
    const nextEdited = { ...store.editedSheet3 };
    delete nextEdited[r.id];

    setGoogleJobWorks(prev => prev.filter(g => g.id !== r.id));
    if (editingJobId === r.id) resetJobWorkForm();
    const storePromise = Promise.resolve(
      onUpdateStore(
        {
          ...store,
          createdSheet3: nextCreated,
          editedSheet3: nextEdited,
          deletedSheet3Ids: nextDeleted,
          auditLog: [
            {
              id: `aud-${Date.now()}`,
              sheetType: 'sheet3' as const,
              action: 'delete' as const,
              recordId: r.id,
              summary: `${r.worker} · ${r.site} (${r.jobType})`,
              amount: r.totalAmount || 0,
              isoDate: r.isoDate || getTodayIso(),
              timestamp: new Date().toISOString()
            },
            ...store.auditLog
          ].slice(0, 250)
        },
        { skipAutoSync: true }
      )
    );
    const sheetPromise = (accessToken
      ? deleteJobWorkFromJobWorkSheet(accessToken, r.id, spreadsheetId)
      : syncWithAppsScript({ action: 'delete', sheet: 'jobWork', id: r.id })
    ).catch(err => {
      console.warn('Could not delete job work from Google Sheet:', err);
    });
    await Promise.all([storePromise, sheetPromise]);
    showSuccess('Job work entry removed.');
  };

  const jwLedgerWorkerOptions = useMemo(() => {
    const map = new Map<string, string>();
    mergedJobWorkRecords.forEach(r => {
      parseWorkerNames(r.worker).forEach(w => {
        const key = w.toLowerCase();
        if (!map.has(key)) map.set(key, w);
      });
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [mergedJobWorkRecords]);

  const filteredJobWorks = useMemo(() => {
    const q = jwSearch.trim().toLowerCase();
    const wFilter = jwWorkerFilter.trim().toLowerCase();
    return [...mergedJobWorkRecords]
      .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''))
      .filter(r => {
        if (jwStatusFilter !== 'ALL' && r.status !== jwStatusFilter) return false;
        if (jwStartDate && (!r.isoDate || r.isoDate < jwStartDate)) return false;
        if (jwEndDate && (!r.isoDate || r.isoDate > jwEndDate)) return false;
        if (wFilter && wFilter !== 'all') {
          const workers = parseWorkerNames(r.worker);
          if (!workers.some(w => w.toLowerCase() === wFilter)) return false;
        }
        if (!q) return true;
        return (
          (r.site || '').toLowerCase().includes(q) ||
          (r.worker || '').toLowerCase().includes(q) ||
          (r.monitoringStaff || '').toLowerCase().includes(q) ||
          (r.accountingStaff || '').toLowerCase().includes(q) ||
          (r.jobType || '').toLowerCase().includes(q) ||
          (r.materialUsed || '').toLowerCase().includes(q) ||
          (r.remarks || '').toLowerCase().includes(q)
        );
      });
  }, [mergedJobWorkRecords, jwSearch, jwStatusFilter, jwStartDate, jwEndDate, jwWorkerFilter]);

  const jwAllSplitRows = useMemo(
    () => buildWorkerLabourSplits(filteredJobWorks),
    [filteredJobWorks]
  );

  const jwVisibleSplitRows = useMemo(() => {
    const wFilter = jwWorkerFilter.trim().toLowerCase();
    if (!wFilter || wFilter === 'all') return jwAllSplitRows;
    return jwAllSplitRows.filter(row => row.worker.toLowerCase() === wFilter);
  }, [jwAllSplitRows, jwWorkerFilter]);

  const jwWorkerSummaries = useMemo(
    () => summarizeByWorker(jwAllSplitRows, jwWorkerFilter),
    [jwAllSplitRows, jwWorkerFilter]
  );

  const jwDateGroups = useMemo(
    () => groupSplitsByDate(jwVisibleSplitRows, false),
    [jwVisibleSplitRows]
  );

  const jwTotalLaborShare = useMemo(
    () =>
      jwVisibleSplitRows.reduce((paise, r) => paise + Math.round(r.allocatedLaborCost * 100), 0) /
      100,
    [jwVisibleSplitRows]
  );

  const jwTotalMaterialCost = useMemo(
    () =>
      jwVisibleSplitRows.reduce(
        (paise, r) => paise + Math.round(r.allocatedMaterialCost * 100),
        0
      ) / 100,
    [jwVisibleSplitRows]
  );

  const jwTotalOtherExp = useMemo(
    () =>
      jwVisibleSplitRows.reduce(
        (paise, r) => paise + Math.round(r.allocatedOtherExp * 100),
        0
      ) / 100,
    [jwVisibleSplitRows]
  );

  const jwTotalExpense = useMemo(
    () =>
      jwVisibleSplitRows.reduce(
        (paise, r) => paise + Math.round(r.allocatedTotalExpense * 100),
        0
      ) / 100,
    [jwVisibleSplitRows]
  );

  const jwEntriesTotals = useMemo(() => {
    let matQty = 0;
    let matCost = 0;
    let labor = 0;
    let other = 0;
    let total = 0;
    for (const r of filteredJobWorks) {
      matQty += r.materialQty || 0;
      matCost += Math.round((r.materialCost || 0) * 100);
      labor += Math.round((r.laborCost || 0) * 100);
      other += Math.round((r.otherExp || 0) * 100);
      const rowTotal =
        r.totalAmount > 0 ? r.totalAmount : (r.materialCost || 0) + (r.laborCost || 0) + (r.otherExp || 0);
      total += Math.round(rowTotal * 100);
    }
    return {
      matQty: Math.round(matQty * 100) / 100,
      matCost: matCost / 100,
      labor: labor / 100,
      other: other / 100,
      total: total / 100
    };
  }, [filteredJobWorks]);

  const handleExportJobWorkPdf = () => {
    if (jwVisibleSplitRows.length === 0) {
      showError('No job work records available to export for the selected filters.');
      return;
    }
    const pdfDateGroups = groupSplitsByDate(jwVisibleSplitRows, true);
    exportJobWorkLabourPdf({
      workerSummaries: jwWorkerSummaries,
      dateGroups: pdfDateGroups,
      startDate: jwStartDate || undefined,
      endDate: jwEndDate || undefined,
      workerFilter: jwWorkerFilter,
      statusFilter: jwStatusFilter,
      searchQuery: jwSearch,
      totalUniqueJobs: filteredJobWorks.length,
      totalMaterialCost: jwTotalMaterialCost,
      totalOtherExp: jwTotalOtherExp,
      totalLaborCharges: jwTotalLaborShare,
      totalExpense: jwTotalExpense
    });
    showSuccess('Exported date-wise Job Work expense report PDF.');
  };

  // ==================== 3. MATERIALS STATE & HANDLERS ====================
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [matName, setMatName] = useState('');
  const [matCategory, setMatCategory] = useState(MATERIAL_CATEGORIES[0]);
  const [matUnit, setMatUnit] = useState(MATERIAL_UNITS[0]);
  const [matStockQty, setMatStockQty] = useState('');
  const [matReorderLevel, setMatReorderLevel] = useState('5');
  const [matUnitCost, setMatUnitCost] = useState('');
  const [matSupplier, setMatSupplier] = useState('');
  const [matNotes, setMatNotes] = useState('');
  const [matSearch, setMatSearch] = useState('');
  const [matCategoryFilter, setMatCategoryFilter] = useState('ALL');

  const resetMaterialForm = () => {
    setEditingMaterialId(null);
    setMatName('');
    setMatCategory(MATERIAL_CATEGORIES[0]);
    setMatUnit(MATERIAL_UNITS[0]);
    setMatStockQty('');
    setMatReorderLevel('5');
    setMatUnitCost('');
    setMatSupplier('');
    setMatNotes('');
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matName.trim()) {
      showError('Please enter a material name.');
      return;
    }

    const stock = parseFloat(matStockQty) || 0;
    const reorder = parseFloat(matReorderLevel) || 0;
    const unitCost = parseFloat(matUnitCost) || 0;
    const nowIso = new Date().toISOString();

    if (editingMaterialId) {
      const nextMaterials = materials.map(m =>
        m.id === editingMaterialId
          ? {
              ...m,
              name: matName.trim(),
              category: matCategory,
              unit: matUnit,
              stockQty: stock,
              reorderLevel: reorder,
              unitCost,
              supplier: matSupplier.trim(),
              notes: matNotes.trim(),
              updatedAt: nowIso
            }
          : m
      );
      await onUpdateStore({ ...store, materials: nextMaterials });
      showSuccess(`Updated material "${matName.trim()}".`);
      resetMaterialForm();
      return;
    }

    const duplicate = materials.find(
      m => m.name.trim().toLowerCase() === matName.trim().toLowerCase()
    );
    if (duplicate) {
      showError(`Material "${duplicate.name}" already exists. Edit it to update stock or cost.`);
      return;
    }

    const newMat: MaterialItem = {
      id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: matName.trim(),
      category: matCategory,
      unit: matUnit,
      stockQty: stock,
      reorderLevel: reorder,
      unitCost,
      supplier: matSupplier.trim(),
      notes: matNotes.trim(),
      createdAt: nowIso
    };

    const [, sheetRes] = await Promise.all([
      Promise.resolve(onUpdateStore({ ...store, materials: [newMat, ...materials] }, { skipAutoSync: true })),
      persistMaterialToMaterialsSheet(newMat)
    ]);
    if (sheetRes.synced) {
      setGoogleMaterials(prev => [newMat, ...prev]);
      showSuccess(`Added material "${newMat.name}" and saved to MATERIALS sheet.`);
    } else {
      showWarn(
        `Added material "${newMat.name}" locally. Click "Connect Google Sheet" (or update Code.gs) to save directly to MATERIALS sheet.`
      );
    }
    resetMaterialForm();
  };

  const handleEditMaterial = (m: MaterialItem) => {
    setEditingMaterialId(m.id);
    setMatName(m.name);
    setMatCategory(m.category || MATERIAL_CATEGORIES[0]);
    setMatUnit(m.unit || MATERIAL_UNITS[0]);
    setMatStockQty(String(m.stockQty ?? 0));
    setMatReorderLevel(String(m.reorderLevel ?? 0));
    setMatUnitCost(String(m.unitCost ?? 0));
    setMatSupplier(m.supplier || '');
    setMatNotes(m.notes || '');
  };

  const handleAdjustStock = async (matId: string, delta: number) => {
    const nextMaterials = materials.map(m => {
      if (m.id !== matId) return m;
      return {
        ...m,
        stockQty: Math.max(0, Math.round((m.stockQty + delta) * 100) / 100),
        updatedAt: new Date().toISOString()
      };
    });
    await onUpdateStore({ ...store, materials: nextMaterials });
  };

  const handleDeleteMaterial = async (matId: string) => {
    const nextMaterials = materials.filter(m => m.id !== matId);
    await onUpdateStore({ ...store, materials: nextMaterials });
    if (editingMaterialId === matId) resetMaterialForm();
    showSuccess('Material deleted.');
  };

  // Usage totals from Job Works mapped to each material name
  const materialUsageMap = useMemo(() => {
    const map = new Map<string, { usedQty: number; totalSpend: number; jobCount: number }>();
    mergedJobWorkRecords.forEach(r => {
      const nameKey = (r.materialUsed || '').trim().toLowerCase();
      if (!nameKey) return;
      const cur = map.get(nameKey) || { usedQty: 0, totalSpend: 0, jobCount: 0 };
      cur.usedQty += Number(r.materialQty) || 0;
      cur.totalSpend += Number(r.materialCost) || 0;
      cur.jobCount += 1;
      map.set(nameKey, cur);
    });
    return map;
  }, [mergedJobWorkRecords]);

  const filteredMaterials = useMemo(() => {
    const q = matSearch.trim().toLowerCase();
    return materials.filter(m => {
      if (matCategoryFilter !== 'ALL' && m.category !== matCategoryFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q) ||
        (m.supplier || '').toLowerCase().includes(q)
      );
    });
  }, [materials, matSearch, matCategoryFilter]);

  // ==================== 4. PURCHASE (MATERIALS) STATE & HANDLERS ====================
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [purDate, setPurDate] = useState(getTodayIso);
  const [purMaterialId, setPurMaterialId] = useState('');
  const [purMaterialName, setPurMaterialName] = useState('');
  const [purCategory, setPurCategory] = useState(MATERIAL_CATEGORIES[0]);
  const [purUnit, setPurUnit] = useState(MATERIAL_UNITS[0]);
  const [purQty, setPurQty] = useState('');
  const [purUnitCost, setPurUnitCost] = useState('');
  const [purTotalCost, setPurTotalCost] = useState('');
  const [purSupplier, setPurSupplier] = useState('');
  const [purInvoiceNo, setPurInvoiceNo] = useState('');
  const [purSite, setPurSite] = useState('');
  const [purPaymentMode, setPurPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>('Cash');
  const [purStatus, setPurStatus] = useState<MaterialPurchaseStatus>('Received');
  const [purAddToStock, setPurAddToStock] = useState<boolean>(true);
  const [purNotes, setPurNotes] = useState('');

  const [purSearch, setPurSearch] = useState('');
  const [purStatusFilter, setPurStatusFilter] = useState<'ALL' | MaterialPurchaseStatus>('ALL');

  const resetPurchaseForm = () => {
    setEditingPurchaseId(null);
    setPurDate(getTodayIso());
    setPurMaterialId('');
    setPurMaterialName('');
    setPurCategory(MATERIAL_CATEGORIES[0]);
    setPurUnit(MATERIAL_UNITS[0]);
    setPurQty('');
    setPurUnitCost('');
    setPurTotalCost('');
    setPurSupplier('');
    setPurInvoiceNo('');
    setPurSite('');
    setPurPaymentMode('Cash');
    setPurStatus('Received');
    setPurAddToStock(true);
    setPurNotes('');
  };

  const handleSelectPurchaseMaterial = (matId: string) => {
    setPurMaterialId(matId);
    const mat = materials.find(m => m.id === matId);
    if (!mat) return;
    setPurMaterialName(mat.name);
    setPurCategory(mat.category || MATERIAL_CATEGORIES[0]);
    setPurUnit(mat.unit || MATERIAL_UNITS[0]);
    setPurSupplier(mat.supplier || '');
    if (mat.unitCost > 0) {
      setPurUnitCost(String(mat.unitCost));
      const qty = parseFloat(purQty) || 0;
      if (qty > 0) {
        setPurTotalCost(String(Math.round(qty * mat.unitCost * 100) / 100));
      }
    }
  };

  const handlePurQtyOrUnitCostChange = (nextQtyStr: string, nextUnitCostStr: string) => {
    setPurQty(nextQtyStr);
    setPurUnitCost(nextUnitCostStr);
    const q = parseFloat(nextQtyStr) || 0;
    const uc = parseFloat(nextUnitCostStr) || 0;
    if (q > 0 && uc > 0) {
      setPurTotalCost(String(Math.round(q * uc * 100) / 100));
    }
  };

  const handleStartRestockPurchase = (mat: MaterialItem) => {
    setEditingPurchaseId(null);
    setPurDate(getTodayIso());
    setPurMaterialId(mat.id);
    setPurMaterialName(mat.name);
    setPurCategory(mat.category || MATERIAL_CATEGORIES[0]);
    setPurUnit(mat.unit || MATERIAL_UNITS[0]);
    setPurSupplier(mat.supplier || '');
    setPurUnitCost(mat.unitCost > 0 ? String(mat.unitCost) : '');
    const suggestedQty = Math.max(1, Math.ceil((mat.reorderLevel || 5) * 2 - mat.stockQty));
    setPurQty(String(suggestedQty));
    setPurTotalCost(
      mat.unitCost > 0 ? String(Math.round(suggestedQty * mat.unitCost * 100) / 100) : ''
    );
    setPurStatus('Received');
    setPurAddToStock(true);
    setActiveSubTab('purchase');
  };

  const applyMaterialStockIncrement = (
    currentMaterials: MaterialItem[],
    rec: {
      materialId?: string;
      materialName: string;
      category: string;
      unit: string;
      quantity: number;
      unitCost: number;
      supplier: string;
    },
    deltaSign: 1 | -1
  ): { nextMaterials: MaterialItem[]; resolvedMaterialId: string } => {
    const nowIso = new Date().toISOString();
    const targetKey = rec.materialName.trim().toLowerCase();
    const matched = currentMaterials.find(m =>
      rec.materialId ? m.id === rec.materialId : m.name.trim().toLowerCase() === targetKey
    );

    if (matched) {
      const nextMaterials = currentMaterials.map(m => {
        if (m.id !== matched.id) return m;
        const nextQty = Math.max(
          0,
          Math.round((m.stockQty + deltaSign * rec.quantity) * 100) / 100
        );
        return {
          ...m,
          stockQty: nextQty,
          unitCost: deltaSign > 0 && rec.unitCost > 0 ? rec.unitCost : m.unitCost,
          supplier: deltaSign > 0 && rec.supplier ? rec.supplier : m.supplier,
          updatedAt: nowIso
        };
      });
      return { nextMaterials, resolvedMaterialId: matched.id };
    }

    if (deltaSign > 0) {
      const newMatId = `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const createdMat: MaterialItem = {
        id: newMatId,
        name: rec.materialName.trim(),
        category: rec.category || MATERIAL_CATEGORIES[0],
        unit: rec.unit || MATERIAL_UNITS[0],
        stockQty: Math.max(0, rec.quantity),
        reorderLevel: 5,
        unitCost: rec.unitCost,
        supplier: rec.supplier,
        notes: 'Added from Material Purchase',
        createdAt: nowIso
      };
      return { nextMaterials: [createdMat, ...currentMaterials], resolvedMaterialId: newMatId };
    }

    return { nextMaterials: currentMaterials, resolvedMaterialId: rec.materialId || '' };
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = purMaterialName.trim();
    if (!cleanName || !purDate) {
      showError('Purchase date and material name are required.');
      return;
    }

    const qty = parseFloat(purQty) || 0;
    if (qty <= 0) {
      showError('Please enter a purchased quantity greater than 0.');
      return;
    }

    const rawUnitCost = parseFloat(purUnitCost) || 0;
    const rawTotal = parseFloat(purTotalCost) || 0;
    const totalCost =
      rawTotal > 0 ? Math.round(rawTotal * 100) / 100 : Math.round(qty * rawUnitCost * 100) / 100;
    const unitCost =
      rawUnitCost > 0 ? rawUnitCost : qty > 0 ? Math.round((totalCost / qty) * 100) / 100 : 0;
    const nowIso = new Date().toISOString();

    if (editingPurchaseId) {
      const existing = materialPurchases.find(p => p.id === editingPurchaseId);
      let nextMaterials = materials;
      let resolvedMatId = purMaterialId || existing?.materialId || '';

      // Reverse previous synced stock if it had synced
      if (existing?.stockSynced) {
        const rev = applyMaterialStockIncrement(
          nextMaterials,
          {
            materialId: existing.materialId,
            materialName: existing.materialName,
            category: existing.category,
            unit: existing.unit,
            quantity: existing.quantity,
            unitCost: existing.unitCost,
            supplier: existing.supplier
          },
          -1
        );
        nextMaterials = rev.nextMaterials;
      }

      const shouldSyncNow = purStatus === 'Received' && (purAddToStock || Boolean(existing?.stockSynced));
      if (shouldSyncNow) {
        const applied = applyMaterialStockIncrement(
          nextMaterials,
          {
            materialId: resolvedMatId || undefined,
            materialName: cleanName,
            category: purCategory,
            unit: purUnit,
            quantity: qty,
            unitCost,
            supplier: purSupplier.trim()
          },
          1
        );
        nextMaterials = applied.nextMaterials;
        resolvedMatId = applied.resolvedMaterialId;
      }

      const nextPurchases = materialPurchases.map(p =>
        p.id === editingPurchaseId
          ? {
              ...p,
              date: formatIsoToDisplayDashDate(purDate),
              isoDate: purDate,
              materialId: resolvedMatId,
              materialName: cleanName,
              category: purCategory,
              quantity: qty,
              unit: purUnit,
              unitCost,
              totalCost,
              supplier: purSupplier.trim(),
              invoiceNo: purInvoiceNo.trim(),
              site: purSite.trim(),
              paymentMode: purPaymentMode,
              status: purStatus,
              notes: purNotes.trim(),
              stockSynced: shouldSyncNow,
              updatedAt: nowIso
            }
          : p
      );

      await onUpdateStore({
        ...store,
        materials: nextMaterials,
        materialPurchases: nextPurchases
      });
      showSuccess(`Updated purchase for "${cleanName}".`);
      resetPurchaseForm();
      return;
    }

    let nextMaterials = materials;
    let resolvedMatId = purMaterialId;
    const shouldSyncStock = purStatus === 'Received' && purAddToStock;

    if (shouldSyncStock) {
      const applied = applyMaterialStockIncrement(
        nextMaterials,
        {
          materialId: purMaterialId || undefined,
          materialName: cleanName,
          category: purCategory,
          unit: purUnit,
          quantity: qty,
          unitCost,
          supplier: purSupplier.trim()
        },
        1
      );
      nextMaterials = applied.nextMaterials;
      resolvedMatId = applied.resolvedMaterialId;
    }

    const newPurchase: MaterialPurchaseRecord = {
      id: `pur-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: formatIsoToDisplayDashDate(purDate),
      isoDate: purDate,
      materialId: resolvedMatId,
      materialName: cleanName,
      category: purCategory,
      quantity: qty,
      unit: purUnit,
      unitCost,
      totalCost,
      supplier: purSupplier.trim(),
      invoiceNo: purInvoiceNo.trim(),
      site: purSite.trim(),
      paymentMode: purPaymentMode,
      status: purStatus,
      notes: purNotes.trim(),
      stockSynced: shouldSyncStock,
      createdAt: nowIso
    };

    await onUpdateStore({
      ...store,
      materials: nextMaterials,
      materialPurchases: [newPurchase, ...materialPurchases]
    });
    showSuccess(
      shouldSyncStock
        ? `Recorded purchase of ${formatNumber(qty)} ${purUnit} ${cleanName} and updated Materials stock.`
        : `Recorded purchase order for ${formatNumber(qty)} ${purUnit} ${cleanName}.`
    );
    resetPurchaseForm();
  };

  const handleEditPurchase = (p: MaterialPurchaseRecord) => {
    setEditingPurchaseId(p.id);
    setPurDate(p.isoDate || getTodayIso());
    setPurMaterialId(p.materialId || '');
    setPurMaterialName(p.materialName);
    setPurCategory(p.category || MATERIAL_CATEGORIES[0]);
    setPurUnit(p.unit || MATERIAL_UNITS[0]);
    setPurQty(String(p.quantity));
    setPurUnitCost(p.unitCost ? String(p.unitCost) : '');
    setPurTotalCost(p.totalCost ? String(p.totalCost) : '');
    setPurSupplier(p.supplier || '');
    setPurInvoiceNo(p.invoiceNo || '');
    setPurSite(p.site || '');
    setPurPaymentMode(p.paymentMode || 'Cash');
    setPurStatus(p.status || 'Received');
    setPurAddToStock(p.stockSynced !== undefined ? p.stockSynced : true);
    setPurNotes(p.notes || '');
  };

  const handleMarkPurchaseReceived = async (p: MaterialPurchaseRecord) => {
    if (p.status === 'Received' && p.stockSynced) return;
    const nowIso = new Date().toISOString();
    let nextMaterials = materials;
    let resolvedMatId = p.materialId;

    if (!p.stockSynced) {
      const applied = applyMaterialStockIncrement(
        materials,
        {
          materialId: p.materialId || undefined,
          materialName: p.materialName,
          category: p.category,
          unit: p.unit,
          quantity: p.quantity,
          unitCost: p.unitCost,
          supplier: p.supplier
        },
        1
      );
      nextMaterials = applied.nextMaterials;
      resolvedMatId = applied.resolvedMaterialId;
    }

    const nextPurchases = materialPurchases.map(item =>
      item.id === p.id
        ? {
            ...item,
            status: 'Received' as MaterialPurchaseStatus,
            materialId: resolvedMatId,
            stockSynced: true,
            updatedAt: nowIso
          }
        : item
    );

    await onUpdateStore({
      ...store,
      materials: nextMaterials,
      materialPurchases: nextPurchases
    });
    showSuccess(`Marked "${p.materialName}" received and added ${formatNumber(p.quantity)} ${p.unit} to stock.`);
  };

  const handleDeletePurchase = async (p: MaterialPurchaseRecord) => {
    let nextMaterials = materials;
    if (p.stockSynced) {
      const rev = applyMaterialStockIncrement(
        materials,
        {
          materialId: p.materialId,
          materialName: p.materialName,
          category: p.category,
          unit: p.unit,
          quantity: p.quantity,
          unitCost: p.unitCost,
          supplier: p.supplier
        },
        -1
      );
      nextMaterials = rev.nextMaterials;
    }

    await onUpdateStore({
      ...store,
      materials: nextMaterials,
      materialPurchases: materialPurchases.filter(item => item.id !== p.id)
    });
    if (editingPurchaseId === p.id) resetPurchaseForm();
    showSuccess(
      p.stockSynced
        ? `Deleted purchase and adjusted "${p.materialName}" stock.`
        : 'Purchase entry deleted.'
    );
  };

  const filteredPurchases = useMemo(() => {
    const q = purSearch.trim().toLowerCase();
    return [...materialPurchases]
      .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''))
      .filter(p => {
        if (purStatusFilter !== 'ALL' && p.status !== purStatusFilter) return false;
        if (!q) return true;
        return (
          p.materialName.toLowerCase().includes(q) ||
          (p.supplier || '').toLowerCase().includes(q) ||
          (p.invoiceNo || '').toLowerCase().includes(q) ||
          (p.site || '').toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      });
  }, [materialPurchases, purSearch, purStatusFilter]);

  const lowStockMaterials = useMemo(
    () => materials.filter(m => m.stockQty <= m.reorderLevel),
    [materials]
  );

  // ==================== KPI SUMMARY METRICS ====================
  const kpis = useMemo(() => {
    const openTasks = tasks.filter(t => t.status !== 'Completed').length;
    const completedTasks = tasks.filter(t => t.status === 'Completed').length;
    const lowStockCount = lowStockMaterials.length;
    const inventoryValue = materials.reduce((sum, m) => sum + m.stockQty * m.unitCost, 0);
    const totalJobWorkAmount = mergedJobWorkRecords.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
    const totalPurchaseSpend = materialPurchases.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
    const orderedCount = materialPurchases.filter(p => p.status === 'Ordered').length;
    return {
      totalTasks: tasks.length,
      openTasks,
      completedTasks,
      totalJobs: mergedJobWorkRecords.length,
      totalJobWorkAmount,
      totalMaterials: materials.length,
      lowStockCount,
      inventoryValue,
      totalPurchases: materialPurchases.length,
      totalPurchaseSpend,
      orderedCount
    };
  }, [tasks, materials, lowStockMaterials.length, mergedJobWorkRecords, materialPurchases]);

  const handleExportCurrentTabCsv = () => {
    if (activeSubTab === 'create_task') {
      exportToCSV(
        filteredTasks.map(t => ({
          'Task Title': t.title,
          'Place of Work': t.site || '',
          'Assigned To': t.assignee,
          Priority: t.priority,
          Status: t.status,
          'Due Date': formatDDMMYY(t.dueDate),
          'Salary (INR)': t.salary ?? 0,
          'Expenses (INR)': t.expenses ?? 0,
          'Total Cost (INR)': (t.salary ?? 0) + (t.expenses ?? 0),
          Notes: t.notes || '',
          'Reply Note': t.replyNote || ''
        })),
        `estate_tasks_${getTodayIso()}.csv`
      );
      return;
    }

    if (activeSubTab === 'create_job_work') {
      if (jwLedgerView === 'worker_labour') {
        exportToCSV(
          jwVisibleSplitRows.map(row => ({
            Date: row.displayDate,
            Worker: row.worker,
            'Site // Block': row.site,
            'Job Type': row.jobType,
            'Job Total Qty': row.totalUnitsDone,
            'Split Qty': row.splitUnitsDone,
            Unit: row.unitType,
            'Material Used': row.materialUsed || '',
            'Job Material Qty': row.materialQty,
            'Split Material Qty': row.splitMaterialQty,
            'Material Cost Share (INR)': row.allocatedMaterialCost,
            'Workers Count': row.totalWorkers,
            'Split Ratio': `1/${row.totalWorkers}`,
            'Job Total Labour (INR)': row.totalLaborCost,
            'Worker Labour Share (INR)': row.allocatedLaborCost,
            'Other Exp Share (INR)': row.allocatedOtherExp,
            'Total Expense Share (INR)': row.allocatedTotalExpense,
            Status: row.status
          })),
          `job_work_worker_expenses_${getTodayIso()}.csv`
        );
        return;
      }
      exportToCSV(
        filteredJobWorks.map(j => {
          const workers = parseWorkerNames(j.worker);
          const count = Math.max(1, workers.length);
          const splitShare = splitAmountEqually(j.laborCost || 0, count)[0] ?? 0;
          return {
            Date: j.date || formatDDMMYY(j.isoDate),
            'Site // Block': j.site,
            'Job Type': j.jobType,
            Worker: j.worker,
            'Workers Count': count,
            'Monitoring Staff': j.monitoringStaff || '',
            'Accounting Staff': j.accountingStaff || '',
            'Material Used': j.materialUsed || '',
            'Material Qty': j.materialQty || 0,
            'Material Cost (INR)': j.materialCost || 0,
            'Units Done': j.unitsDone || 0,
            'Unit Type': j.unitType || '',
            'Labour Cost (INR)': j.laborCost || 0,
            'Labour / Worker (INR)': splitShare,
            'Other Exp (INR)': j.otherExp || 0,
            'Total Amount (INR)': j.totalAmount || 0,
            Status: j.status,
            Remarks: j.remarks || ''
          };
        }),
        `job_works_ledger_${getTodayIso()}.csv`
      );
      return;
    }

    if (activeSubTab === 'purchase') {
      exportToCSV(
        filteredPurchases.map(p => ({
          Date: p.date || formatDDMMYY(p.isoDate),
          'Material Name': p.materialName,
          Category: p.category,
          Quantity: p.quantity,
          Unit: p.unit,
          'Unit Cost (INR)': p.unitCost,
          'Total Cost (INR)': p.totalCost,
          Supplier: p.supplier || '',
          'Invoice No': p.invoiceNo || '',
          'Site / Store': p.site || '',
          'Payment Mode': p.paymentMode,
          Status: p.status,
          Notes: p.notes || ''
        })),
        `material_purchases_${getTodayIso()}.csv`
      );
      return;
    }

    exportToCSV(
      filteredMaterials.map(m => {
        const usage = materialUsageMap.get(m.name.trim().toLowerCase());
        return {
          'Material Name': m.name,
          Category: m.category,
          Unit: m.unit,
          'Stock Qty': m.stockQty,
          'Reorder Level': m.reorderLevel,
          'Unit Cost (INR)': m.unitCost,
          'Stock Value (INR)': Math.round(m.stockQty * m.unitCost * 100) / 100,
          'Used in Job Works Qty': usage?.usedQty || 0,
          Supplier: m.supplier || '',
          Notes: m.notes || ''
        };
      }),
      `materials_inventory_${getTodayIso()}.csv`
    );
  };

  return (
    <div className="space-y-6">
      {/* Shared Datalists */}
      <datalist id="tm-sites-list">
        {sitePageOptions.map(s => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="tm-workers-list">
        {workerOptions.map(w => (
          <option key={w} value={w} />
        ))}
      </datalist>
      <datalist id="tm-materials-list">
        {materials.map(m => (
          <option key={m.id} value={m.name} />
        ))}
      </datalist>

      {/* Workspace Header & Sub-Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Task Management</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Plan estate tasks, log job works to the job work sheet, and track field materials &amp; stock levels in one place.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* 4-Tab Switcher: Create Task | Create Job Work | Materials | Purchase */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveSubTab('create_task')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'create_task'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Create Task</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('create_job_work');
                if (!isLoadingMasters) {
                  void refreshMasterLists();
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'create_job_work'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>Create Job Work</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('materials')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'materials'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Materials</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('purchase')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'purchase'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Purchase</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => (accessToken ? void handleSyncAllTasksToSheet() : void handleConnectGoogleSheet())}
            disabled={isSyncingTasks}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
              accessToken
                ? 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                : 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
            }`}
            title={
              accessToken
                ? 'Sync Task Management tasks with Google Sheet'
                : 'Sign in with Google to save tasks directly to Task Management Google Sheet'
            }
          >
            <FileSpreadsheet className={`w-3.5 h-3.5 ${isSyncingTasks ? 'animate-pulse' : ''}`} />
            <span>
              {isSyncingTasks
                ? 'Syncing...'
                : accessToken
                ? 'Sync Tasks to Sheet'
                : 'Connect Google Sheet'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void refreshMasterLists()}
            disabled={isLoadingMasters}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            title="Refresh Sites, Office Staff & Tasks from Google Sheet"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMasters ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
            <span>Sync Lists</span>
          </button>

          <button
            type="button"
            onClick={handleExportCurrentTabCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : banner.tone === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${banner.tone === 'warn' ? 'text-amber-600' : 'text-rose-600'}`}
              />
            )}
            <span>{banner.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {banner.tone === 'warn' && !accessToken && (
              <button
                type="button"
                onClick={() => void handleConnectGoogleSheet()}
                disabled={isSyncingTasks}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3 h-3" />
                <span>{isSyncingTasks ? 'Syncing...' : 'Connect Google Sheet'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-slate-500 hover:text-slate-800 p-0.5"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Active Tasks</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{kpis.openTasks}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {kpis.completedTasks} completed · {kpis.totalTasks} total
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Job Works Logged</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{kpis.totalJobs}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Total value {formatCurrency(kpis.totalJobWorkAmount)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Materials Catalog</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{kpis.totalMaterials}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {kpis.lowStockCount > 0 ? `${kpis.lowStockCount} at or below reorder level` : 'All tracked items stocked'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            {activeSubTab === 'purchase' ? 'Material Purchases' : 'Stock Valuation'}
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {activeSubTab === 'purchase'
              ? formatCurrency(kpis.totalPurchaseSpend)
              : formatCurrency(kpis.inventoryValue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {activeSubTab === 'purchase'
              ? `${kpis.totalPurchases} orders · ${kpis.orderedCount} pending receipt`
              : `${kpis.totalPurchases} purchases · ${formatCurrency(kpis.totalPurchaseSpend)}`}
          </div>
        </div>
      </div>

      {/* ==================== TAB 1: CREATE TASK ==================== */}
      {activeSubTab === 'create_task' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Task Form */}
          <form
            onSubmit={handleSaveTask}
            className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingTaskId ? 'Edit Task' : 'Create Task'}
                </h3>
                <p className="text-xs text-slate-500">
                  Saves to the Task Management page in Google Sheet
                </p>
              </div>
              {editingTaskId && (
                <button
                  type="button"
                  onClick={resetTaskForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="space-y-2">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Task Title *</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshMasterLists()}
                      disabled={isLoadingMasters}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                      title="Reload task titles from Task Titles page in Google Sheet"
                    >
                      <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                      <span>Reload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddTaskTitle(prev => !prev);
                        setNewTaskTitleName('');
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showAddTaskTitle ? 'Close' : 'Add New'}</span>
                    </button>
                  </div>
                </div>
                <select
                  value={taskTitle}
                  onChange={e => setTaskTitle(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="">
                    {isLoadingMasters && taskTitleOptions.length === 0
                      ? 'Loading task titles from Google Sheet...'
                      : taskTitleOptions.length > 0
                      ? `Select task title (${taskTitleOptions.length})`
                      : 'No task titles yet — click Add New'}
                  </option>
                  {taskTitle &&
                    !taskTitleOptions.some(t => t.toLowerCase() === taskTitle.trim().toLowerCase()) && (
                      <option value={taskTitle}>{taskTitle}</option>
                    )}
                  {taskTitleOptions.map(title => (
                    <option key={title} value={title}>
                      {title}
                    </option>
                  ))}
                </select>
              </div>

              {showAddTaskTitle && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-700">
                    Add New Task Title (Saves to Task Titles page)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newTaskTitleName}
                      onChange={e => setNewTaskTitleName(e.target.value)}
                      placeholder="e.g. Pre-monsoon rainguard fixing..."
                      autoFocus
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddNewTaskTitle();
                        } else if (e.key === 'Escape') {
                          setShowAddTaskTitle(false);
                          setNewTaskTitleName('');
                        }
                      }}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={isSavingTaskTitle}
                      onClick={() => void handleAddNewTaskTitle()}
                      className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {isSavingTaskTitle ? 'Saving...' : 'Add'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddTaskTitle(false);
                        setNewTaskTitleName('');
                      }}
                      className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">Place of Work</label>
                <button
                  type="button"
                  onClick={() => void refreshMasterLists()}
                  disabled={isLoadingMasters}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                  title="Reload site names from Site page in Google Sheet"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                  <span>Reload</span>
                </button>
              </div>
              <select
                value={taskSite}
                onChange={e => setTaskSite(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              >
                <option value="">
                  {isLoadingMasters && sitePageOptions.length === 0
                    ? 'Loading sites from Google Sheet...'
                    : sitePageOptions.length > 0
                    ? `Select place of work (${sitePageOptions.length})`
                    : 'No sites found in Site sheet'}
                </option>
                {taskSite &&
                  !sitePageOptions.some(s => s.toLowerCase() === taskSite.trim().toLowerCase()) && (
                    <option value={taskSite}>{taskSite}</option>
                  )}
                {sitePageOptions.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div ref={taskAssigneePickerRef} className="space-y-1.5 relative">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Assign To
                  {taskAssignees.length > 0 && (
                    <span className="ml-1.5 font-medium text-blue-700">
                      ({taskAssignees.length} selected)
                    </span>
                  )}
                </label>
                <div className="flex items-center gap-2">
                  {taskAssignees.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTaskAssignees([])}
                      className="text-[11px] font-medium text-rose-600 hover:text-rose-700 whitespace-nowrap"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshMasterLists()}
                    disabled={isLoadingMasters}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload employee names from Office sheet"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                    <span>Reload</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTaskAssigneePickerOpen(prev => !prev)}
                aria-expanded={taskAssigneePickerOpen}
                aria-haspopup="listbox"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg hover:border-slate-300 focus:outline-none focus:border-blue-500 flex items-center justify-between gap-2 text-left"
              >
                <span className={taskAssignees.length > 0 ? 'text-slate-900 font-medium truncate' : 'text-slate-500 truncate'}>
                  {isLoadingMasters && availableAssigneeOptions.length === 0
                    ? 'Loading Office employees...'
                    : taskAssignees.length > 0
                    ? `${taskAssignees.length} employee${taskAssignees.length === 1 ? '' : 's'} assigned — click to add/edit`
                    : availableAssigneeOptions.length > 0
                    ? `Select employees (${availableAssigneeOptions.length})`
                    : 'No employees in Office sheet'}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                    taskAssigneePickerOpen ? 'rotate-180 text-blue-600' : ''
                  }`}
                />
              </button>

              {taskAssignees.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {taskAssignees.map(name => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-800"
                    >
                      <span>{name}</span>
                      <button
                        type="button"
                        onClick={() => toggleTaskAssignee(name)}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label={`Remove ${name}`}
                        title={`Remove ${name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {taskAssigneePickerOpen && (
                <div className="mt-1 rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
                  {availableAssigneeOptions.length > 6 && (
                    <div className="p-2 border-b border-slate-100">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={taskAssigneeSearch}
                          onChange={e => setTaskAssigneeSearch(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                            }
                          }}
                          placeholder="Search employees..."
                          autoFocus
                          className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-500"
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-50" role="listbox" aria-multiselectable="true">
                    {filteredAssigneeOptions.length === 0 ? (
                      <div className="px-3 py-3 text-[11px] text-slate-500 text-center">
                        {availableAssigneeOptions.length === 0
                          ? 'No employees loaded from Office sheet yet.'
                          : 'No matching employees.'}
                      </div>
                    ) : (
                      filteredAssigneeOptions.map(name => {
                        const checked = taskAssignees.some(
                          item => item.toLowerCase() === name.toLowerCase()
                        );
                        return (
                          <button
                            key={name}
                            type="button"
                            role="option"
                            aria-selected={checked}
                            onClick={() => toggleTaskAssignee(name)}
                            className={`w-full px-3 py-2 text-xs flex items-center gap-2 text-left transition-colors ${
                              checked
                                ? 'bg-blue-50/70 text-blue-900 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span className="truncate">{name}</span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      {filteredAssigneeOptions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextMap = new Map<string, string>();
                            taskAssignees.forEach(n => nextMap.set(n.toLowerCase(), n));
                            filteredAssigneeOptions.forEach(n => nextMap.set(n.toLowerCase(), n));
                            setTaskAssignees(Array.from(nextMap.values()));
                          }}
                          className="text-[11px] font-medium text-blue-600 hover:text-blue-700"
                        >
                          Select all
                        </button>
                      )}
                      {taskAssignees.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setTaskAssignees([])}
                          className="text-[11px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTaskAssigneePickerOpen(false);
                        setTaskAssigneeSearch('');
                      }}
                      className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={e => setTaskDueDate(e.target.value)}
                  className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
                <select
                  value={taskPriority}
                  onChange={e => setTaskPriority(e.target.value as TaskPriority)}
                  className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={taskStatus}
                  onChange={e => setTaskStatus(e.target.value as TaskStatus)}
                  className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Salary (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={taskSalary}
                    onChange={e => setTaskSalary(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expenses (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={taskExpenses}
                    onChange={e => setTaskExpenses(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                  />
                </div>
              </div>
              {((parseNonNegativeAmount(taskSalary) || 0) + (parseNonNegativeAmount(taskExpenses) || 0)) > 0 && (
                <div className="text-[11px] font-semibold text-slate-600 tabular-nums flex items-center justify-between px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200">
                  <span>Task Total Cost</span>
                  <span className="text-slate-900">
                    {formatCurrency(
                      (parseNonNegativeAmount(taskSalary) || 0) + (parseNonNegativeAmount(taskExpenses) || 0)
                    )}
                  </span>
                </div>
              )}
            </div>

            <MalayalamTextarea
              id="task-instructions-notes"
              label="Instructions / Notes"
              rows={3}
              value={taskNotes}
              onChange={setTaskNotes}
              placeholderEn="Task instructions or work scope..."
              placeholderMl="ടാസ്ക് നിർദ്ദേശങ്ങൾ മലയാളത്തിൽ ടൈപ്പ് ചെയ്യുക (ഉദാ: nale maram vettanam)..."
            />

            <MalayalamTextarea
              id="task-reply-note"
              label={taskStatus === 'Completed' ? 'Reply Note (Completion Update)' : 'Reply Note'}
              rows={2}
              value={taskReplyNote}
              onChange={setTaskReplyNote}
              placeholderEn={
                taskStatus === 'Completed'
                  ? 'Enter completion reply note...'
                  : 'Add reply note or update...'
              }
              placeholderMl={
                taskStatus === 'Completed'
                  ? 'ജോലി പൂർത്തിയായ വിവരങ്ങൾ മലയാളത്തിൽ ടൈപ്പ് ചെയ്യുക...'
                  : 'മറുപടി കുറിപ്പ് മലയാളത്തിൽ ടൈപ്പ് ചെയ്യുക...'
              }
              className={
                taskStatus === 'Completed'
                  ? 'border-emerald-300 focus:border-emerald-600'
                  : 'border-slate-200 focus:border-blue-500'
              }
            />

            <button
              type="submit"
              disabled={isSavingTask}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>
                {isSavingTask
                  ? 'Saving to Task Management Sheet...'
                  : editingTaskId
                  ? 'Save Task Changes'
                  : 'Create Task'}
              </span>
            </button>
          </form>

          {/* Task List */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Estate Task Queue</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  Showing {filteredTasks.length} of {tasks.length} tasks
                  {filteredTaskCostTotals.total > 0 && (
                    <span className="ml-2 text-slate-700 font-medium">
                      · Salary {formatCurrency(filteredTaskCostTotals.salary)} · Exp {formatCurrency(filteredTaskCostTotals.expenses)} · Total {formatCurrency(filteredTaskCostTotals.total)}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={taskSearch}
                    onChange={e => setTaskSearch(e.target.value)}
                    placeholder="Search tasks..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 w-44"
                  />
                </div>
                <select
                  value={taskStatusFilter}
                  onChange={e => setTaskStatusFilter(e.target.value as 'ALL' | TaskStatus)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
                <select
                  value={taskPriorityFilter}
                  onChange={e => setTaskPriorityFilter(e.target.value as 'ALL' | TaskPriority)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="Urgent">Urgent</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Task &amp; Details</th>
                    <th className="py-3 px-3">Assigned To</th>
                    <th className="py-3 px-3 whitespace-nowrap">Salary / Exp</th>
                    <th className="py-3 px-3 whitespace-nowrap">Due Date</th>
                    <th className="py-3 px-3">Priority</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-slate-500">
                        {tasks.length === 0
                          ? 'No tasks created yet. Use the form on the left to create your first estate task.'
                          : 'No tasks match your current filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map(t => (
                      <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{t.title}</div>
                          {t.site && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{t.site}</span>
                            </div>
                          )}
                          {t.notes && (
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{t.notes}</div>
                          )}
                          {t.replyNote && inlineReplyTaskId !== t.id && (
                            <div className="text-[11px] text-blue-700 mt-0.5 line-clamp-2">
                              <span className="font-semibold">Reply Note:</span> {t.replyNote}
                            </div>
                          )}
                          {t.status === 'Completed' && inlineReplyTaskId === t.id && (
                            <div className="mt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                              <input
                                type="text"
                                value={inlineReplyText}
                                onChange={e => setInlineReplyText(e.target.value)}
                                placeholder="Enter reply note..."
                                autoFocus
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveInlineReply(t.id);
                                  } else if (e.key === 'Escape') {
                                    setInlineReplyTaskId(null);
                                    setInlineReplyText('');
                                  }
                                }}
                                className="flex-1 min-w-[180px] px-2.5 py-1 text-[11px] bg-white border border-emerald-300 rounded-md focus:outline-none focus:border-emerald-600"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveInlineReply(t.id)}
                                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                                >
                                  Save Note
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineReplyTaskId(null);
                                    setInlineReplyText('');
                                  }}
                                  className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[11px] font-medium whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                          {t.status === 'Completed' && inlineReplyTaskId !== t.id && (
                            <button
                              type="button"
                              onClick={() => handleStartInlineReply(t)}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>{t.replyNote ? 'Edit Reply Note' : 'Add Reply Note'}</span>
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-900">
                          {(() => {
                            const list = parseAssignees(t.assignee);
                            if (list.length === 0) {
                              return <span className="text-slate-400">Unassigned</span>;
                            }
                            if (list.length === 1) {
                              return list[0];
                            }
                            return (
                              <div className="flex flex-col gap-0.5">
                                {list.map(name => (
                                  <span key={name} className="leading-snug">
                                    {name}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                          {(() => {
                            const hasSalary = typeof t.salary === 'number' && t.salary > 0;
                            const hasExp = typeof t.expenses === 'number' && t.expenses > 0;
                            if (!hasSalary && !hasExp) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleOpenCostModal(t)}
                                  className="text-[11px] font-medium text-blue-600 hover:text-blue-700 hover:underline inline-flex items-center gap-0.5"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Add</span>
                                </button>
                              );
                            }
                            const total = (t.salary || 0) + (t.expenses || 0);
                            return (
                              <button
                                type="button"
                                onClick={() => handleOpenCostModal(t)}
                                className="text-left group"
                                title="Click to edit salary & expenses"
                              >
                                <div className="text-[11px] text-slate-600">
                                  Sal: <span className="font-medium text-slate-900">{formatCurrency(t.salary || 0)}</span>
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  Exp: <span className="font-medium text-slate-900">{formatCurrency(t.expenses || 0)}</span>
                                </div>
                                <div className="text-[11px] font-semibold text-blue-700 group-hover:underline">
                                  Total: {formatCurrency(total)}
                                </div>
                              </button>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular-nums text-slate-600">
                          {formatDDMMYY(t.dueDate)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              t.priority === 'Urgent'
                                ? 'text-rose-700'
                                : t.priority === 'High'
                                ? 'text-amber-700'
                                : t.priority === 'Medium'
                                ? 'text-blue-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {t.priority}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {t.status === 'Completed' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Clock
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  t.status === 'In Progress' ? 'text-blue-600' : 'text-amber-600'
                                }`}
                              />
                            )}
                            <select
                              value={t.status}
                              onChange={e => void handleChangeTaskStatus(t, e.target.value as TaskStatus)}
                              aria-label={`Status for ${t.title}`}
                              className={`px-2 py-1 text-xs font-semibold rounded-md border bg-white focus:outline-none cursor-pointer ${
                                t.status === 'Completed'
                                  ? 'text-emerald-700 border-emerald-200'
                                  : t.status === 'In Progress'
                                  ? 'text-blue-700 border-blue-200'
                                  : 'text-amber-700 border-amber-200'
                              }`}
                            >
                              <option value="Pending">Pending</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Completed">Completed</option>
                            </select>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenCostModal(t)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-blue-50"
                              title="Add / edit salary & expenses"
                            >
                              <IndianRupee className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditTask(t)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                              title="Edit task"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTask(t.id)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                              title="Delete task"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Reply Note Modal when Status is changed to Completed */}
          {completingTask && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="complete-task-reply-title"
            >
              <form
                onSubmit={handleConfirmCompleteTask}
                className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-lg"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 id="complete-task-reply-title" className="text-sm font-bold text-slate-900">
                      Complete Task &amp; Enter Reply Note
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {completingTask.title}
                      {completingTask.site ? ` · ${completingTask.site}` : ''} · Assigned to {completingTask.assignee || 'Unassigned'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCompletingTask(null);
                      setCompletingReplyNote('');
                      setCompletingSalary('');
                      setCompletingExpenses('');
                    }}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    aria-label="Close completion dialog"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Salary (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={completingSalary}
                      onChange={e => setCompletingSalary(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expenses (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={completingExpenses}
                      onChange={e => setCompletingExpenses(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 tabular-nums"
                    />
                  </div>
                </div>

                <MalayalamTextarea
                  id="complete-task-reply-note"
                  label="Reply Note"
                  rows={3}
                  autoFocus
                  value={completingReplyNote}
                  onChange={setCompletingReplyNote}
                  placeholderEn="Enter completion details or reply note..."
                  placeholderMl="ജോലി പൂർത്തിയായ വിവരങ്ങൾ മലയാളത്തിൽ ടൈപ്പ് ചെയ്യുക..."
                  className="border-slate-200 focus:border-emerald-600"
                />

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCompletingTask(null);
                      setCompletingReplyNote('');
                      setCompletingSalary('');
                      setCompletingExpenses('');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Quick Add / Edit Salary & Expenses Modal */}
          {costModalTask && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="task-cost-modal-title"
            >
              <form
                onSubmit={handleSaveTaskCost}
                className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-lg"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 id="task-cost-modal-title" className="text-sm font-bold text-slate-900">
                      Task Salary &amp; Expenses
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {costModalTask.title}
                      {costModalTask.site ? ` · ${costModalTask.site}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCostModalTask(null);
                      setCostModalSalary('');
                      setCostModalExpenses('');
                    }}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    aria-label="Close salary and expenses dialog"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Salary (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      autoFocus
                      value={costModalSalary}
                      onChange={e => setCostModalSalary(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expenses (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={costModalExpenses}
                      onChange={e => setCostModalExpenses(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                    />
                  </div>
                </div>

                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">Total Task Cost</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {formatCurrency(
                      (parseNonNegativeAmount(costModalSalary) || 0) +
                        (parseNonNegativeAmount(costModalExpenses) || 0)
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCostModalTask(null);
                      setCostModalSalary('');
                      setCostModalExpenses('');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingTaskCost}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                  >
                    <span>{isSavingTaskCost ? 'Saving...' : 'Save Cost'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CREATE JOB WORK ==================== */}
      {activeSubTab === 'create_job_work' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Job Work Form */}
          <form
            onSubmit={handleSaveJobWork}
            className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingJobId ? 'Edit Job Work Entry' : 'Create Job Work'}
                </h3>
                <p className="text-xs text-slate-500">
                  Saves to the job work page in Google Sheet &amp; Job Work Ledger
                </p>
              </div>
              {(editingJobId || linkedTaskId) && (
                <button
                  type="button"
                  onClick={resetJobWorkForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Reset
                </button>
              )}
            </div>

            {linkedTaskId && (
              <div className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
                Linked to queued task — saving will mark the task as Completed.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={jwDate}
                  onChange={e => setJwDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Job Type *</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshMasterLists()}
                      disabled={isLoadingMasters}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                      title="Reload job types from job page in Google Sheet"
                    >
                      <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                      <span>Reload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddJobType(prev => !prev);
                        setNewJobTypeName('');
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showAddJobType ? 'Close' : 'Add New'}</span>
                    </button>
                  </div>
                </div>
                <select
                  value={jwJobType}
                  onChange={e => setJwJobType(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="">
                    {isLoadingMasters && jobTypeOptions.length === 0
                      ? 'Loading job types from job sheet...'
                      : jobTypeOptions.length > 0
                      ? `Select job type (${jobTypeOptions.length})`
                      : 'No job types in job sheet'}
                  </option>
                  {jwJobType &&
                    !jobTypeOptions.some(j => j.toLowerCase() === jwJobType.trim().toLowerCase()) && (
                      <option value={jwJobType}>{jwJobType}</option>
                    )}
                  {jobTypeOptions.map(j => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {showAddJobType && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-[11px] font-semibold text-slate-700">
                  Add New Job Type (Saves to job page)
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newJobTypeName}
                    onChange={e => setNewJobTypeName(e.target.value)}
                    placeholder="e.g. Fence Repair, Drainage..."
                    autoFocus
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddNewJobType();
                      } else if (e.key === 'Escape') {
                        setShowAddJobType(false);
                        setNewJobTypeName('');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={isSavingJobType}
                    onClick={() => void handleAddNewJobType()}
                    className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {isSavingJobType ? 'Saving...' : 'Add'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddJobType(false);
                      setNewJobTypeName('');
                    }}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Site // Block *</label>
                  <button
                    type="button"
                    onClick={() => void refreshMasterLists()}
                    disabled={isLoadingMasters}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload site names from Site page in Google Sheet"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                    <span>Reload</span>
                  </button>
                </div>
                <select
                  required
                  value={jwSite}
                  onChange={e => setJwSite(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="">
                    {isLoadingMasters && sitePageOptions.length === 0
                      ? 'Loading sites from Site sheet...'
                      : sitePageOptions.length > 0
                      ? `Select site (${sitePageOptions.length})`
                      : 'No sites in Site sheet'}
                  </option>
                  {jwSite &&
                    !sitePageOptions.some(s => s.toLowerCase() === jwSite.trim().toLowerCase()) && (
                      <option value={jwSite}>{jwSite}</option>
                    )}
                  {sitePageOptions.map(s => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div ref={jwWorkerPickerRef} className="space-y-1.5 relative">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Workers / Contractor *
                    {jwWorkers.length > 0 && (
                      <span className="ml-1.5 font-medium text-blue-700">
                        ({jwWorkers.length})
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    {jwWorkers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setJwWorkers([])}
                        className="text-[11px] font-medium text-rose-600 hover:text-rose-700 whitespace-nowrap"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void refreshMasterLists()}
                      disabled={isLoadingMasters}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                      title="Reload workers from Tapper, Office & Supervisor sheets"
                    >
                      <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                      <span>Reload</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setJwWorkerPickerOpen(prev => !prev)}
                  aria-expanded={jwWorkerPickerOpen}
                  aria-haspopup="listbox"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg hover:border-slate-300 focus:outline-none focus:border-blue-500 flex items-center justify-between gap-2 text-left"
                >
                  <span className={jwWorkers.length > 0 ? 'text-slate-900 font-medium truncate' : 'text-slate-500 truncate'}>
                    {isLoadingMasters && workerOptions.length === 0
                      ? 'Loading workers...'
                      : jwWorkers.length > 0
                      ? `${jwWorkers.length} worker${jwWorkers.length === 1 ? '' : 's'} selected`
                      : workerOptions.length > 0
                      ? `Select workers (${workerOptions.length})`
                      : 'No workers found'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      jwWorkerPickerOpen ? 'rotate-180 text-blue-600' : ''
                    }`}
                  />
                </button>

                {jwWorkers.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {jwWorkers.map(name => (
                      <span
                        key={name}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-800"
                      >
                        <span className="truncate max-w-[140px]">{name}</span>
                        <button
                          type="button"
                          onClick={() => toggleJwWorker(name)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`Remove ${name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {jwWorkerPickerOpen && (
                  <div className="absolute right-0 z-30 w-72 max-w-[calc(100vw-2rem)] mt-1 rounded-lg border border-slate-200 bg-white shadow-lg overflow-hidden">
                    {workerOptions.length > 6 && (
                      <div className="p-2 border-b border-slate-100">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={jwWorkerSearch}
                            onChange={e => setJwWorkerSearch(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') e.preventDefault();
                            }}
                            placeholder="Search workers..."
                            autoFocus
                            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                      </div>
                    )}

                    <div className="max-h-56 overflow-y-auto" role="listbox" aria-multiselectable="true">
                      {allFilteredJwWorkerFlat.length === 0 ? (
                        <div className="px-3 py-3 text-[11px] text-slate-500 text-center">
                          No matching workers found.
                        </div>
                      ) : (
                        <>
                          {[
                            { label: 'Selected (Other)', items: groupedFilteredJwWorkerOptions.legacy },
                            { label: `Tapper Sheet (${groupedFilteredJwWorkerOptions.tappers.length})`, items: groupedFilteredJwWorkerOptions.tappers },
                            { label: `Office Sheet (${groupedFilteredJwWorkerOptions.office.length})`, items: groupedFilteredJwWorkerOptions.office },
                            { label: `Supervisor Sheet (${groupedFilteredJwWorkerOptions.supervisors.length})`, items: groupedFilteredJwWorkerOptions.supervisors }
                          ]
                            .filter(sec => sec.items.length > 0)
                            .map(sec => (
                              <div key={sec.label}>
                                <div className="px-3 py-1 bg-slate-50 border-y border-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                  {sec.label}
                                </div>
                                {sec.items.map(name => {
                                  const checked = jwWorkers.some(
                                    item => item.toLowerCase() === name.toLowerCase()
                                  );
                                  return (
                                    <button
                                      key={`${sec.label}-${name}`}
                                      type="button"
                                      role="option"
                                      aria-selected={checked}
                                      onClick={() => toggleJwWorker(name)}
                                      className={`w-full px-3 py-1.5 text-xs flex items-center gap-2 text-left transition-colors ${
                                        checked
                                          ? 'bg-blue-50/70 text-blue-900 font-semibold'
                                          : 'text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span
                                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                          checked
                                            ? 'bg-blue-600 border-blue-600 text-white'
                                            : 'bg-white border-slate-300'
                                        }`}
                                      >
                                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                      </span>
                                      <span className="truncate">{name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            ))}
                        </>
                      )}
                    </div>

                    <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        {allFilteredJwWorkerFlat.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextMap = new Map<string, string>();
                              jwWorkers.forEach(w => nextMap.set(w.toLowerCase(), w));
                              allFilteredJwWorkerFlat.forEach(w => nextMap.set(w.toLowerCase(), w));
                              setJwWorkers(Array.from(nextMap.values()));
                            }}
                            className="text-[11px] font-medium text-blue-600 hover:text-blue-700"
                          >
                            Select all
                          </button>
                        )}
                        {jwWorkers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setJwWorkers([])}
                            className="text-[11px] font-medium text-slate-600 hover:text-slate-900"
                          >
                            Clear all
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setJwWorkerPickerOpen(false);
                          setJwWorkerSearch('');
                        }}
                        className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Monitoring Staff</label>
                  <button
                    type="button"
                    onClick={() => void refreshMasterLists()}
                    disabled={isLoadingMasters}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload monitoring staff from Supervisor & Office sheets"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                    <span>Reload</span>
                  </button>
                </div>
                <select
                  value={jwMonitoringStaff}
                  onChange={e => setJwMonitoringStaff(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="">
                    {isLoadingMasters &&
                    monitoringSupervisorOptions.length === 0 &&
                    monitoringOfficeOptions.length === 0
                      ? 'Loading Supervisor & Office staff...'
                      : 'Select monitoring staff (optional)'}
                  </option>
                  {jwMonitoringStaff &&
                    !monitoringSupervisorOptions.some(
                      s => s.toLowerCase() === jwMonitoringStaff.trim().toLowerCase()
                    ) &&
                    !monitoringOfficeOptions.some(
                      o => o.name.toLowerCase() === jwMonitoringStaff.trim().toLowerCase()
                    ) && <option value={jwMonitoringStaff}>{jwMonitoringStaff}</option>}
                  {monitoringSupervisorOptions.length > 0 && (
                    <optgroup label={`Supervisor Sheet (${monitoringSupervisorOptions.length})`}>
                      {monitoringSupervisorOptions.map(s => (
                        <option key={`mon-sup-${s}`} value={s}>
                          {s}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {monitoringOfficeOptions.length > 0 && (
                    <optgroup label={`Office Sheet (${monitoringOfficeOptions.length})`}>
                      {monitoringOfficeOptions.map(o => (
                        <option key={`mon-off-${o.name}`} value={o.name}>
                          {o.role ? `${o.name} — ${o.role}` : o.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Accounting Staff</label>
                  <button
                    type="button"
                    onClick={() => void refreshMasterLists()}
                    disabled={isLoadingMasters}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload accounting staff from Office sheet"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                    <span>Reload</span>
                  </button>
                </div>
                <select
                  value={jwAccountingStaff}
                  onChange={e => setJwAccountingStaff(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="">
                    {isLoadingMasters &&
                    accountingPrimaryOptions.length === 0 &&
                    accountingOtherOptions.length === 0
                      ? 'Loading Office staff...'
                      : 'Select accounting staff (optional)'}
                  </option>
                  {jwAccountingStaff &&
                    !accountingPrimaryOptions.some(
                      a => a.name.toLowerCase() === jwAccountingStaff.trim().toLowerCase()
                    ) &&
                    !accountingOtherOptions.some(
                      a => a.name.toLowerCase() === jwAccountingStaff.trim().toLowerCase()
                    ) && <option value={jwAccountingStaff}>{jwAccountingStaff}</option>}
                  {accountingPrimaryOptions.length > 0 && (
                    <optgroup label={`Accounts / Finance Staff (${accountingPrimaryOptions.length})`}>
                      {accountingPrimaryOptions.map(a => (
                        <option key={`acc-pri-${a.name}`} value={a.name}>
                          {a.role ? `${a.name} — ${a.role}` : a.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {accountingOtherOptions.length > 0 && (
                    <optgroup label={`Other Office Staff (${accountingOtherOptions.length})`}>
                      {accountingOtherOptions.map(a => (
                        <option key={`acc-oth-${a.name}`} value={a.name}>
                          {a.role ? `${a.name} — ${a.role}` : a.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">Material Name</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refreshMasterLists()}
                    disabled={isLoadingMasters}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload materials from MATERIALS page in Google Sheet"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingMasters ? 'animate-spin text-blue-600' : ''}`} />
                    <span>Reload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddJwMaterial(prev => {
                        const next = !prev;
                        if (next && jwMaterialUsed.trim()) {
                          setNewJwMatName(jwMaterialUsed.trim());
                        } else if (!next) {
                          setNewJwMatName('');
                          setNewJwMatUnitCost('');
                        }
                        return next;
                      });
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showAddJwMaterial ? 'Close' : 'Add New'}</span>
                  </button>
                </div>
              </div>
              <select
                value={jwMaterialUsed}
                onChange={e => handleSelectJwMaterial(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              >
                <option value="">
                  {isLoadingMasters && sortedMaterialOptions.length === 0
                    ? 'Loading materials from MATERIALS sheet...'
                    : sortedMaterialOptions.length > 0
                    ? `Select material (${sortedMaterialOptions.length}) — optional`
                    : 'No materials in MATERIALS sheet'}
                </option>
                {jwMaterialUsed &&
                  !sortedMaterialOptions.some(
                    m => m.name.trim().toLowerCase() === jwMaterialUsed.trim().toLowerCase()
                  ) && <option value={jwMaterialUsed}>{jwMaterialUsed}</option>}
                {sortedMaterialOptions.map(m => (
                  <option key={m.id} value={m.name}>
                    {m.stockQty > 0
                      ? `${m.name} (${formatNumber(m.stockQty)} ${m.unit})`
                      : `${m.name} (${m.unit})`}
                  </option>
                ))}
              </select>
            </div>

            {showAddJwMaterial && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-700">
                  Add New Material (Saves to MATERIALS page)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={newJwMatName}
                    onChange={e => setNewJwMatName(e.target.value)}
                    placeholder="Material name *"
                    autoFocus
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddNewJwMaterial();
                      } else if (e.key === 'Escape') {
                        setShowAddJwMaterial(false);
                        setNewJwMatName('');
                        setNewJwMatUnitCost('');
                      }
                    }}
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                  />
                  <select
                    value={newJwMatUnit}
                    onChange={e => setNewJwMatUnit(e.target.value)}
                    aria-label="Material Unit"
                    className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                  >
                    {MATERIAL_UNITS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newJwMatUnitCost}
                    onChange={e => setNewJwMatUnitCost(e.target.value)}
                    placeholder="Rate/Unit"
                    className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-500 tabular-nums"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddJwMaterial(false);
                      setNewJwMatName('');
                      setNewJwMatUnitCost('');
                    }}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingJobMaterial}
                    onClick={() => void handleAddNewJwMaterial()}
                    className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    {isSavingJobMaterial ? 'Saving...' : 'Add'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Material Qty</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={jwMaterialQty}
                  onChange={e => handleJwMaterialQtyChange(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Material Cost (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={jwMaterialCost}
                  onChange={e => setJwMaterialCost(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={jwStatus}
                  onChange={e => setJwStatus(e.target.value as 'Completed' | 'In Progress' | 'Verified')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="Completed">Completed</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Verified">Verified</option>
                </select>
              </div>
            </div>

            {!editingJobId && (jwMaterialId || jwMaterialUsed.trim()) && (
              <label className="flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductStockOnSave}
                  onChange={e => setDeductStockOnSave(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Deduct used quantity from Materials stock on save</span>
              </label>
            )}

            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Units Done</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={jwUnitsDone}
                  onChange={e => setJwUnitsDone(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={jwUnitType}
                  onChange={e => setJwUnitType(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  {WORK_UNITS.map(u => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Labour (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={jwLaborCost}
                  onChange={e => setJwLaborCost(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Other (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={jwOtherExp}
                  onChange={e => setJwOtherExp(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
              <input
                type="text"
                value={jwRemarks}
                onChange={e => setJwRemarks(e.target.value)}
                placeholder="Work notes or supervisor verification"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            {jwWorkers.length > 1 && (parseFloat(jwLaborCost) || 0) > 0 && (
              <div className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between text-[11px] text-blue-900">
                <span>
                  Equal labour split ({jwWorkers.length} workers)
                </span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(
                    splitAmountEqually(parseFloat(jwLaborCost) || 0, jwWorkers.length)[0]
                  )}{' '}
                  / worker
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 tabular-nums">
                Rate/Unit: <strong className="text-slate-800">{formatCurrency(computedJwRate)}</strong>
              </span>
              <span className="text-slate-700 font-semibold tabular-nums">
                Total Expense: <strong className="text-slate-900 text-sm">{formatCurrency(computedJwTotal)}</strong>
              </span>
            </div>

            <button
              type="submit"
              disabled={isSavingJobWork}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>
                {isSavingJobWork
                  ? 'Saving to job work page...'
                  : editingJobId
                  ? 'Update Job Work'
                  : 'Save Job Work'}
              </span>
            </button>
          </form>

          {/* Job Work Ledger Table */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Job Work Ledger</h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {filteredJobWorks.length} job{filteredJobWorks.length === 1 ? '' : 's'} · Mat. Cost{' '}
                    <strong className="text-slate-800">{formatCurrency(jwTotalMaterialCost)}</strong> · Labour{' '}
                    <strong className="text-slate-800">{formatCurrency(jwTotalLaborShare)}</strong> · Other{' '}
                    <strong className="text-slate-800">{formatCurrency(jwTotalOtherExp)}</strong> · Total Expense{' '}
                    <strong className="text-slate-900">{formatCurrency(jwTotalExpense)}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setJwLedgerView('entries')}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        jwLedgerView === 'entries'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Job Entries
                    </button>
                    <button
                      type="button"
                      onClick={() => setJwLedgerView('worker_labour')}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        jwLedgerView === 'worker_labour'
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Worker-Wise Labour
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportJobWorkPdf}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                    title="Export date-wise worker labour report as PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshMasterLists()}
                    disabled={isLoadingMasters}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50"
                    title="Reload Job Work Ledger from job work page in Google Sheet"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMasters ? 'animate-spin' : ''}`} />
                    <span>Reload</span>
                  </button>
                </div>
              </div>

              {/* Filters Row: Search, Worker, Status, Date Range */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={jwSearch}
                    onChange={e => setJwSearch(e.target.value)}
                    placeholder="Search site, worker, job..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 w-44"
                  />
                </div>
                <select
                  value={jwWorkerFilter}
                  onChange={e => setJwWorkerFilter(e.target.value)}
                  aria-label="Filter by worker"
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500 max-w-[165px]"
                >
                  <option value="ALL">All Workers ({jwLedgerWorkerOptions.length})</option>
                  {jwLedgerWorkerOptions.map(w => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
                <select
                  value={jwStatusFilter}
                  onChange={e =>
                    setJwStatusFilter(e.target.value as 'ALL' | 'Completed' | 'In Progress' | 'Verified')
                  }
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Completed">Completed</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Verified">Verified</option>
                </select>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={jwStartDate}
                    onChange={e => setJwStartDate(e.target.value)}
                    aria-label="From date"
                    title="From date"
                    className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-[11px] text-slate-400">to</span>
                  <input
                    type="date"
                    value={jwEndDate}
                    onChange={e => setJwEndDate(e.target.value)}
                    aria-label="To date"
                    title="To date"
                    className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                  />
                  {(jwStartDate || jwEndDate || jwWorkerFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setJwStartDate('');
                        setJwEndDate('');
                        setJwWorkerFilter('ALL');
                      }}
                      className="text-[11px] font-medium text-rose-600 hover:text-rose-700 whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>

            {jwLedgerView === 'entries' ? (
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold sticky top-0 z-10">
                    <tr>
                      <th className="py-3 px-2.5 whitespace-nowrap">Date</th>
                      <th className="py-3 px-2.5">Site // Job</th>
                      <th className="py-3 px-2.5">Workers</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Qty</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Mat. Qty</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Mat. Cost</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Labour</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Other</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Total Expense</th>
                      <th className="py-3 px-2.5">Status</th>
                      <th className="py-3 px-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredJobWorks.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-12 px-4 text-center text-slate-500">
                          {isLoadingMasters
                            ? 'Loading job work page from Google Sheet...'
                            : mergedJobWorkRecords.length === 0
                            ? 'No entries found in the job work page in Google Sheet yet.'
                            : 'No job work records match your filters.'}
                        </td>
                      </tr>
                    ) : (
                      filteredJobWorks.slice(0, 150).map(r => {
                        const workers = parseWorkerNames(r.worker);
                        const workerCount = Math.max(1, workers.length);
                        const perWorkerLabor = splitAmountEqually(r.laborCost || 0, workerCount)[0];
                        const rowTotal =
                          r.totalAmount > 0
                            ? r.totalAmount
                            : (r.materialCost || 0) + (r.laborCost || 0) + (r.otherExp || 0);
                        return (
                          <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-2.5 whitespace-nowrap tabular-nums text-slate-600">
                              {r.date || formatDDMMYY(r.isoDate)}
                            </td>
                            <td className="py-2.5 px-2.5">
                              <div className="font-semibold text-slate-900">{r.site}</div>
                              <div className="text-[11px] text-slate-500">{r.jobType}</div>
                            </td>
                            <td className="py-2.5 px-2.5">
                              <div className="font-medium text-slate-800">
                                {workers.length > 1 ? (
                                  <div className="flex flex-col gap-0.5">
                                    {workers.map(w => (
                                      <span key={w} className="leading-snug">{w}</span>
                                    ))}
                                  </div>
                                ) : (
                                  r.worker || 'Unassigned'
                                )}
                              </div>
                              {(r.monitoringStaff || r.accountingStaff) && (
                                <div className="text-[10px] text-slate-400">
                                  {r.monitoringStaff ? `Mon: ${r.monitoringStaff}` : ''}
                                  {r.monitoringStaff && r.accountingStaff ? ' · ' : ''}
                                  {r.accountingStaff ? `Acc: ${r.accountingStaff}` : ''}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-right whitespace-nowrap tabular-nums">
                              {r.unitsDone > 0 ? (
                                <div>
                                  <div className="font-semibold text-slate-900">
                                    {formatNumber(r.unitsDone)} {r.unitType || ''}
                                  </div>
                                  {workerCount > 1 && (
                                    <div className="text-[10px] text-slate-500">
                                      {(Math.round((r.unitsDone / workerCount) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} / worker
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-right tabular-nums">
                              {r.materialQty > 0 || r.materialUsed ? (
                                <div>
                                  <div className="font-medium text-slate-900 whitespace-nowrap">
                                    {r.materialQty > 0 ? formatNumber(r.materialQty) : '-'}
                                  </div>
                                  {r.materialUsed && (
                                    <div className="text-[10px] text-slate-500 truncate max-w-[110px] ml-auto" title={r.materialUsed}>
                                      {r.materialUsed}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap text-slate-700">
                              {formatCurrency(r.materialCost || 0)}
                            </td>
                            <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                              <div className="font-medium text-slate-900">{formatCurrency(r.laborCost || 0)}</div>
                              {workerCount > 1 && (
                                <div className="text-[10px] font-medium text-blue-700">
                                  {formatCurrency(perWorkerLabor)} × {workerCount}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap text-slate-700">
                              {formatCurrency(r.otherExp || 0)}
                            </td>
                            <td className="py-2.5 px-2.5 text-right tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(rowTotal)}
                            </td>
                            <td className="py-2.5 px-2.5 whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  r.status === 'Verified' || r.status === 'Completed'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {r.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditJobWork(r)}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                  title="Edit job work"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteJobWork(r)}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                                  title="Delete job work"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {filteredJobWorks.length > 0 && (
                    <tfoot className="bg-slate-100 border-t-2 border-slate-200 font-bold text-slate-900 sticky bottom-0">
                      <tr>
                        <td colSpan={4} className="py-2.5 px-2.5 text-xs">
                          Total ({filteredJobWorks.length} job{filteredJobWorks.length === 1 ? '' : 's'})
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                          {jwEntriesTotals.matQty > 0 ? formatNumber(jwEntriesTotals.matQty) : '-'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                          {formatCurrency(jwEntriesTotals.matCost)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                          {formatCurrency(jwEntriesTotals.labor)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                          {formatCurrency(jwEntriesTotals.other)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap text-blue-700">
                          {formatCurrency(jwEntriesTotals.total)}
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
                {/* Worker-Wise Summary */}
                <div className="p-3 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Worker-Wise Expense Summary (Equal Split Applied)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {jwWorkerSummaries.length} worker{jwWorkerSummaries.length === 1 ? '' : 's'}
                    </div>
                  </div>
                  {jwWorkerSummaries.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      No worker entries found for the selected filters.
                    </div>
                  ) : (
                    <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs text-slate-700">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                          <tr>
                            <th className="py-2 px-2.5">Worker Name</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Jobs</th>
                            <th className="py-2 px-2">Split Qty</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Mat. Qty</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Mat. Cost</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Labour</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Other</th>
                            <th className="py-2 px-2.5 text-right whitespace-nowrap">Total Expense</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {jwWorkerSummaries.map(ws => {
                            const isSelected = jwWorkerFilter.toLowerCase() === ws.worker.toLowerCase();
                            return (
                              <tr
                                key={ws.worker}
                                onClick={() =>
                                  setJwWorkerFilter(isSelected ? 'ALL' : ws.worker)
                                }
                                className={`cursor-pointer transition-colors ${
                                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                }`}
                                title={isSelected ? 'Click to show all workers' : `Click to filter date-wise list for ${ws.worker}`}
                              >
                                <td className="py-2 px-2.5 font-semibold text-slate-900">
                                  {ws.worker}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums text-slate-600">
                                  {ws.entriesCount}
                                </td>
                                <td className="py-2 px-2 text-[11px] text-slate-600 tabular-nums">
                                  {formatQtySummary(ws.qtyByUnit)}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                                  {ws.totalMaterialQtyShare > 0
                                    ? ws.totalMaterialQtyShare.toLocaleString('en-IN', { maximumFractionDigits: 2 })
                                    : '-'}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatCurrency(ws.totalMaterialCostShare)}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums font-medium text-slate-900 whitespace-nowrap">
                                  {formatCurrency(ws.totalLaborShare)}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatCurrency(ws.totalOtherExpShare)}
                                </td>
                                <td className="py-2 px-2.5 text-right font-bold text-blue-700 tabular-nums whitespace-nowrap">
                                  {formatCurrency(ws.totalExpenseShare)}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="bg-slate-100 font-bold text-slate-900">
                            <td className="py-2 px-2.5">Grand Total</td>
                            <td className="py-2 px-2 text-right tabular-nums">
                              {jwWorkerSummaries.reduce((s, w) => s + w.entriesCount, 0)}
                            </td>
                            <td className="py-2 px-2 text-[11px] text-slate-600 font-normal">
                              Equal split
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {(() => {
                                const sumMatQty = jwWorkerSummaries.reduce(
                                  (s, w) => s + w.totalMaterialQtyShare,
                                  0
                                );
                                return sumMatQty > 0
                                  ? sumMatQty.toLocaleString('en-IN', { maximumFractionDigits: 2 })
                                  : '-';
                              })()}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {formatCurrency(jwTotalMaterialCost)}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {formatCurrency(jwTotalLaborShare)}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {formatCurrency(jwTotalOtherExp)}
                            </td>
                            <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap text-blue-700">
                              {formatCurrency(jwTotalExpense)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Date-Wise Detailed Labour & Expense Charges */}
                <div>
                  <div className="px-3 py-2 bg-slate-100/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Date-Wise Worker Labour &amp; Expense List
                    </span>
                    <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                      Mat: {formatCurrency(jwTotalMaterialCost)} · Lab: {formatCurrency(jwTotalLaborShare)} · Other: {formatCurrency(jwTotalOtherExp)} · Total: {formatCurrency(jwTotalExpense)}
                    </span>
                  </div>

                  {jwDateGroups.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      No date-wise labour records match your selected filters.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-700">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold sticky top-0">
                          <tr>
                            <th className="py-2 px-2.5">Worker</th>
                            <th className="py-2 px-2.5">Site // Job</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Qty</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Mat. Qty</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Mat. Cost</th>
                            <th className="py-2 px-1.5 text-center whitespace-nowrap">Split</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Labour</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Other</th>
                            <th className="py-2 px-2.5 text-right whitespace-nowrap">Total Exp.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {jwDateGroups.map(group => (
                            <React.Fragment key={group.isoDate || group.displayDate}>
                              <tr className="bg-blue-50/70 border-y border-blue-100">
                                <td colSpan={4} className="py-1.5 px-2.5 font-bold text-blue-900 text-[11px]">
                                  Date: {group.displayDate} · {group.rows.length} worker entr{group.rows.length === 1 ? 'y' : 'ies'}
                                </td>
                                <td colSpan={5} className="py-1.5 px-2.5 text-right font-bold text-blue-900 text-[11px] tabular-nums whitespace-nowrap">
                                  Mat: {formatCurrency(group.totalMaterialCost)} · Lab: {formatCurrency(group.totalLabor)} · Other: {formatCurrency(group.totalOtherExp)} · Day Total: {formatCurrency(group.totalExpense)}
                                </td>
                              </tr>
                              {group.rows.map(row => (
                                <tr key={row.id} className="hover:bg-slate-50">
                                  <td className="py-2 px-2.5 font-semibold text-slate-900">
                                    {row.worker}
                                  </td>
                                  <td className="py-2 px-2.5">
                                    <div className="font-medium text-slate-800">{row.site}</div>
                                    <div className="text-[11px] text-slate-500">{row.jobType}</div>
                                  </td>
                                  <td className="py-2 px-2 text-right whitespace-nowrap tabular-nums">
                                    {row.totalUnitsDone > 0 ? (
                                      <div>
                                        <div className="font-medium text-slate-900">
                                          {row.splitUnitsDone.toLocaleString('en-IN', { maximumFractionDigits: 2 })} {row.unitType}
                                        </div>
                                        {row.totalWorkers > 1 && (
                                          <div className="text-[10px] text-slate-500">
                                            of {formatNumber(row.totalUnitsDone)} {row.unitType}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">-</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 text-right tabular-nums">
                                    {row.materialQty > 0 || row.materialUsed ? (
                                      <div>
                                        <div className="font-medium text-slate-900 whitespace-nowrap">
                                          {row.materialQty > 0
                                            ? row.splitMaterialQty.toLocaleString('en-IN', { maximumFractionDigits: 2 })
                                            : '-'}
                                        </div>
                                        {row.materialUsed && (
                                          <div className="text-[10px] text-slate-500 truncate max-w-[96px] ml-auto" title={row.materialUsed}>
                                            {row.materialUsed}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">-</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                                    {formatCurrency(row.allocatedMaterialCost)}
                                  </td>
                                  <td className="py-2 px-1.5 text-center whitespace-nowrap">
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        row.totalWorkers > 1 ? 'text-blue-700' : 'text-slate-500'
                                      }`}
                                      title={row.totalWorkers > 1 ? `Shared by: ${row.allWorkers.join(', ')}` : 'Single worker'}
                                    >
                                      1/{row.totalWorkers}
                                    </span>
                                  </td>
                                  <td className="py-2 px-2 text-right tabular-nums font-medium text-slate-900 whitespace-nowrap">
                                    <div>{formatCurrency(row.allocatedLaborCost)}</div>
                                    {row.totalWorkers > 1 && (
                                      <div className="text-[10px] text-slate-400 font-normal">
                                        of {formatCurrency(row.totalLaborCost)}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                                    {formatCurrency(row.allocatedOtherExp)}
                                  </td>
                                  <td className="py-2 px-2.5 text-right tabular-nums font-bold text-slate-900 whitespace-nowrap">
                                    {formatCurrency(row.allocatedTotalExpense)}
                                  </td>
                                </tr>
                              ))}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: MATERIALS ==================== */}
      {activeSubTab === 'materials' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Add / Edit Material Form */}
          <form
            onSubmit={handleSaveMaterial}
            className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingMaterialId ? 'Edit Material' : 'Add Material'}
                </h3>
                <p className="text-xs text-slate-500">Maintain field inputs, unit rates, and stock quantities</p>
              </div>
              {editingMaterialId && (
                <button
                  type="button"
                  onClick={resetMaterialForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Material Name *</label>
              <input
                type="text"
                required
                value={matName}
                onChange={e => setMatName(e.target.value)}
                placeholder="e.g. Formic Acid 85% / Rainguard Adhesive"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={matCategory}
                  onChange={e => setMatCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  {MATERIAL_CATEGORIES.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={matUnit}
                  onChange={e => setMatUnit(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  {MATERIAL_UNITS.map(u => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Current Stock</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={matStockQty}
                  onChange={e => setMatStockQty(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reorder At</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={matReorderLevel}
                  onChange={e => setMatReorderLevel(e.target.value)}
                  placeholder="5"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Cost (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={matUnitCost}
                  onChange={e => setMatUnitCost(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier / Vendor</label>
              <input
                type="text"
                value={matSupplier}
                onChange={e => setMatSupplier(e.target.value)}
                placeholder="Optional supplier name"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Store Location</label>
              <textarea
                rows={2}
                value={matNotes}
                onChange={e => setMatNotes(e.target.value)}
                placeholder="Storage shed, mixing instructions..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{editingMaterialId ? 'Save Material Changes' : 'Add Material'}</span>
            </button>
          </form>

          {/* Materials Inventory Table */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Materials Catalog &amp; Stock Ledger</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {filteredMaterials.length} items · Total Value{' '}
                  {formatCurrency(filteredMaterials.reduce((s, m) => s + m.stockQty * m.unitCost, 0))}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={matSearch}
                    onChange={e => setMatSearch(e.target.value)}
                    placeholder="Search materials..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 w-44"
                  />
                </div>
                <select
                  value={matCategoryFilter}
                  onChange={e => setMatCategoryFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="ALL">All Categories</option>
                  {MATERIAL_CATEGORIES.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Material</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">In Stock</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Unit Cost</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Stock Value</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Used (Jobs)</th>
                    <th className="py-3 px-3 whitespace-nowrap">Stock Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-slate-500">
                        {materials.length === 0
                          ? 'No materials added yet. Add chemicals, fertilizers, rainguard supplies, or tools on the left.'
                          : 'No materials match your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map(m => {
                      const isLow = m.stockQty <= m.reorderLevel;
                      const usage = materialUsageMap.get(m.name.trim().toLowerCase());
                      const stockVal = m.stockQty * m.unitCost;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{m.name}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                              {m.category && <span>{m.category}</span>}
                              {m.supplier && (
                                <>
                                  {m.category && <span aria-hidden="true">·</span>}
                                  <span>{m.supplier}</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5 tabular-nums">
                              <button
                                type="button"
                                onClick={() => void handleAdjustStock(m.id, -1)}
                                className="w-6 h-6 rounded border border-slate-200 hover:bg-slate-100 inline-flex items-center justify-center text-slate-600"
                                title="Decrease stock by 1"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-semibold text-slate-900 min-w-[4rem] text-center">
                                {formatNumber(m.stockQty)} {m.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleAdjustStock(m.id, 1)}
                                className="w-6 h-6 rounded border border-slate-200 hover:bg-slate-100 inline-flex items-center justify-center text-slate-600"
                                title="Increase stock by 1"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            {formatCurrency(m.unitCost)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-semibold text-slate-900">
                            {formatCurrency(stockVal)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            {usage ? `${formatNumber(usage.usedQty)} (${usage.jobCount})` : '0'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                isLow ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {isLow ? (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>{isLow ? 'Low Stock' : 'In Stock'}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleStartRestockPurchase(m)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-blue-700 transition-colors"
                                title="Log material purchase to restock"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                <span>Purchase</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditMaterial(m)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                title="Edit material"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteMaterial(m.id)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                                title="Delete material"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: PURCHASE ==================== */}
      {activeSubTab === 'purchase' && (
        <div className="space-y-4">
          {lowStockMaterials.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-800 font-medium">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Low stock items needing restock ({lowStockMaterials.length}):
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {lowStockMaterials.slice(0, 5).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleStartRestockPurchase(m)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800 transition-colors whitespace-nowrap"
                  >
                    <span>{m.name}</span>
                    <span className="text-slate-500 tabular-nums">
                      ({formatNumber(m.stockQty)} {m.unit})
                    </span>
                    <span className="text-blue-700 font-semibold">Restock</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Material Purchase Form */}
            <form
              onSubmit={handleSavePurchase}
              className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingPurchaseId ? 'Edit Material Purchase' : 'Record Purchase'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Log material bills and update estate inventory automatically
                  </p>
                </div>
                {editingPurchaseId && (
                  <button
                    type="button"
                    onClick={resetPurchaseForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Date *</label>
                  <input
                    type="date"
                    required
                    value={purDate}
                    onChange={e => setPurDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={purStatus}
                    onChange={e => setPurStatus(e.target.value as MaterialPurchaseStatus)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  >
                    <option value="Received">Received (In Stock)</option>
                    <option value="Ordered">Ordered (Pending)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select From Materials</label>
                <select
                  value={purMaterialId}
                  onChange={e => handleSelectPurchaseMaterial(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="">New or custom material</option>
                  {materials.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatNumber(m.stockQty)} {m.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Material Name *</label>
                <input
                  type="text"
                  required
                  list="tm-materials-list"
                  value={purMaterialName}
                  onChange={e => {
                    setPurMaterialName(e.target.value);
                    const matched = materials.find(
                      m => m.name.trim().toLowerCase() === e.target.value.trim().toLowerCase()
                    );
                    if (matched) setPurMaterialId(matched.id);
                    else setPurMaterialId('');
                  }}
                  placeholder="e.g. Formic Acid 85% / Rainguard Plastic"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={purCategory}
                    onChange={e => setPurCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  >
                    {MATERIAL_CATEGORIES.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={purUnit}
                    onChange={e => setPurUnit(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  >
                    {MATERIAL_UNITS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={purQty}
                    onChange={e => handlePurQtyOrUnitCostChange(e.target.value, purUnitCost)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Cost (INR)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={purUnitCost}
                    onChange={e => handlePurQtyOrUnitCostChange(purQty, e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Total Cost (INR)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={purTotalCost}
                    onChange={e => setPurTotalCost(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 tabular-nums font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier / Vendor</label>
                  <input
                    type="text"
                    value={purSupplier}
                    onChange={e => setPurSupplier(e.target.value)}
                    placeholder="Vendor or shop name"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bill / Invoice No.</label>
                  <input
                    type="text"
                    value={purInvoiceNo}
                    onChange={e => setPurInvoiceNo(e.target.value)}
                    placeholder="Optional bill no."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Site / Store</label>
                  <input
                    type="text"
                    list="tm-sites-list"
                    value={purSite}
                    onChange={e => setPurSite(e.target.value)}
                    placeholder="Central Store or site"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={purPaymentMode}
                    onChange={e =>
                      setPurPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit')
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
              </div>

              {purStatus === 'Received' && (
                <label className="flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={purAddToStock}
                    onChange={e => setPurAddToStock(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Add purchased quantity to Materials stock &amp; update unit rate</span>
                </label>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={purNotes}
                  onChange={e => setPurNotes(e.target.value)}
                  placeholder="Delivery remarks, batch details..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{editingPurchaseId ? 'Update Purchase' : 'Save Purchase'}</span>
              </button>
            </form>

            {/* Material Purchases Ledger */}
            <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Material Purchase Ledger</h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {filteredPurchases.length} records · Total{' '}
                    {formatCurrency(filteredPurchases.reduce((s, p) => s + (p.totalCost || 0), 0))}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={purSearch}
                      onChange={e => setPurSearch(e.target.value)}
                      placeholder="Search material, supplier, bill..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 w-48"
                    />
                  </div>
                  <select
                    value={purStatusFilter}
                    onChange={e => setPurStatusFilter(e.target.value as 'ALL' | MaterialPurchaseStatus)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Received">Received</option>
                    <option value="Ordered">Ordered</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="py-3 px-3 whitespace-nowrap">Date</th>
                      <th className="py-3 px-3">Material</th>
                      <th className="py-3 px-3">Supplier &amp; Bill</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Qty</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Rate</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Total Cost</th>
                      <th className="py-3 px-3 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPurchases.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 px-4 text-center text-slate-500">
                          {materialPurchases.length === 0
                            ? 'No material purchases recorded yet. Log a purchase on the left to track bills and replenish stock.'
                            : 'No purchases match your current filters.'}
                        </td>
                      </tr>
                    ) : (
                      filteredPurchases.map(p => (
                        <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-3 whitespace-nowrap tabular-nums text-slate-600">
                            {p.date || formatDDMMYY(p.isoDate)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900">{p.materialName}</div>
                            <div className="text-[11px] text-slate-500">
                              {p.category}
                              {p.site ? ` · ${p.site}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-800">{p.supplier || 'Direct Purchase'}</div>
                            <div className="text-[11px] text-slate-500">
                              {p.paymentMode}
                              {p.invoiceNo ? ` · #${p.invoiceNo}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums font-medium">
                            {formatNumber(p.quantity)} {p.unit}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums text-slate-600">
                            {formatCurrency(p.unitCost)}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums font-bold text-slate-900">
                            {formatCurrency(p.totalCost)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {p.status === 'Received' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Received</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                <Clock className="w-3.5 h-3.5" />
                                <span>Ordered</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {p.status === 'Ordered' && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkPurchaseReceived(p)}
                                  className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-emerald-700 transition-colors"
                                  title="Mark received and add to Materials stock"
                                >
                                  Receive
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleEditPurchase(p)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                title="Edit purchase"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePurchase(p)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                                title="Delete purchase"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteJobWork && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-jobwork-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 id="confirm-delete-jobwork-title" className="text-sm font-bold text-slate-900">
                  Delete Job Work Entry?
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  This will remove <strong>{confirmDeleteJobWork.jobType}</strong> for{' '}
                  <strong>{confirmDeleteJobWork.site}</strong> ({confirmDeleteJobWork.worker}) from
                  the Job Work Ledger and the <strong>job work</strong> page in Google Sheet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteJobWork(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
                aria-label="Cancel delete"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteJobWork(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteJobWork;
                  setConfirmDeleteJobWork(null);
                  void handleDeleteJobWork(target);
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Delete Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
