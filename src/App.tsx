import React, { useState, useEffect, useMemo, useRef } from 'react';
import { TappingRecord, FilterState, ActiveTab, PurchaseRecord, JobWorkRecord, AdvanceRecord, DataEntryStore, AuthUser, MasterEntityType, MasterEntityRecord } from './types';
import defaultSheetData from './data/defaultSheetData.json';
import defaultPurchaseData from './data/defaultPurchaseData.json';
import defaultJobWorkData from './data/defaultJobWorkData.json';
import {
  filterRecords,
  calculateKPIs,
  calculateSiteBlockSummaries,
  calculateTapperSummaries,
  calculateDateSummaries,
  exportToCSV,
  exportPurchaseToCSV
} from './utils/dataProcessor';
import {
  MASTER_SPREADSHEET_ID,
  DEFAULT_SHEET_URL,
  fetchLiveSheetRecords,
  fetchLivePurchaseRecords,
  fetchLiveJobWorkRecords,
  fetchLiveAdvanceRecords,
  fetchLiveSupervisorRecords,
  fetchLiveTapperRecords,
  fetchLiveStateRecords,
  fetchLiveSchemeRecords,
  fetchLiveDistrictRecords,
  fetchLiveSectorRecords,
  fetchLiveAreaRecords,
  fetchLiveSiteRecords,
  fetchLiveTappingRecords,
  fetchLiveTypeOfTappingRecords
} from './utils/csvParser';
import {
  loadLocalDataEntryStore,
  fetchServerDataEntryStore,
  persistDataEntryStore,
  normalizeMasterDirectory,
  applySheet1Overlay,
  applySheet2Overlay,
  applySheet3Overlay
} from './utils/dataEntryStore';
import {
  changeOwnPassword,
  logoutCurrentSession,
  setUnauthorizedHandler
} from './utils/authSession';
import { idbGet, idbSet, idbDelete } from './utils/idbCache';
import { syncWithAppsScript, markAppsScriptSyncedIds } from './utils/appsScriptSync';

import { SidebarNav, TopBar } from './components/Navbar';
import { FilterBar } from './components/FilterBar';
import { KPICards } from './components/KPICards';
import { OverviewView } from './components/OverviewView';
import { SiteBlockView } from './components/SiteBlockView';
import { TapperView } from './components/TapperView';
import { DateView } from './components/DateView';
import { RawDataView } from './components/RawDataView';
import { SiteBlockA4ReportView } from './components/SiteBlockA4ReportView';
import { Sheet2AnalysisView } from './components/Sheet2AnalysisView';
import { PurchaseAnalysisView } from './components/PurchaseAnalysisView';
import { SiteWiseWorksView } from './components/SiteWiseWorksView';
import { ReportsView } from './components/ReportsView';
import { DataEntryView } from './components/DataEntryView';
import { DailyTappingEntryView } from './components/DailyTappingEntryView';
import { TappingPlannerView } from './components/TappingPlannerView';
import { LatexPurchaseView } from './components/LatexPurchaseView';
import { TappingPlannerReportView } from './components/TappingPlannerReportView';
import { TaskManagementView } from './components/TaskManagementView';
import { UserManagementView } from './components/UserManagementView';
import { AttendancePayrollView } from './components/AttendancePayrollView';
import { LoginView } from './components/LoginView';
import { AIInsightsModal } from './components/AIInsightsModal';

import { SheetLinkModal } from './components/SheetLinkModal';

export default function App() {
  const [records, setRecords] = useState<TappingRecord[]>(defaultSheetData as TappingRecord[]);
  const [purchaseRecords, setPurchaseRecords] = useState<PurchaseRecord[]>(() => {
    try {
      const cached = localStorage.getItem('cached_purchase_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse cached purchase data:', e);
    }
    return defaultPurchaseData as PurchaseRecord[];
  });
  const [jobWorkRecords, setJobWorkRecords] = useState<JobWorkRecord[]>(() => {
    try {
      const cached = localStorage.getItem('cached_jobwork_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse cached job work data:', e);
    }
    return defaultJobWorkData as JobWorkRecord[];
  });
  const [dataEntryStore, setDataEntryStore] = useState<DataEntryStore>(() => loadLocalDataEntryStore());
  const dataEntryStoreRef = useRef<DataEntryStore>(dataEntryStore);
  dataEntryStoreRef.current = dataEntryStore;
  const markedRemoteIdsRef = useRef<Set<string>>(new Set());
  const [sheet4Advances, setSheet4Advances] = useState<AdvanceRecord[]>(() => {
    try {
      const cached = localStorage.getItem('cached_advance_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse cached advance data:', e);
    }
    return [];
  });

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState<boolean>(false);
  const [pwdCurrent, setPwdCurrent] = useState('');
  const [pwdNext, setPwdNext] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [pwdStatus, setPwdStatus] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [isUpdatingPwd, setIsUpdatingPwd] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sheetUrl, setSheetUrl] = useState<string>(DEFAULT_SHEET_URL);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [dataSource, setDataSource] = useState<string>('cached_fallback');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Modals & Cross-tab prefill
  const [showSheetModal, setShowSheetModal] = useState<boolean>(false);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);
  const [plannerPrefill, setPlannerPrefill] = useState<{ date: string; siteBlock: string } | null>(null);

  // Filters State
  const [filters, setFilters] = useState<FilterState>({
    searchQuery: '',
    startDate: '',
    endDate: '',
    district: 'ALL',
    scheme: 'ALL',
    tapping: 'ALL',
    tapper: 'ALL',
    siteBlock: 'ALL',
    area: 'ALL'
  });

  // Fetch live Google Sheet data (server or client-side direct fallback)
  const syncLiveData = async (
    targetUrl: string = sheetUrl,
    options: { clearCustomCsv?: boolean; preserveCustomSheet1?: boolean; pushPendingAppsScript?: boolean } = {}
  ) => {
    setIsSyncing(true);
    try {
      const now = new Date().toLocaleTimeString();

      if (options.clearCustomCsv) {
        await idbDelete('idb_custom_csv_data');
      }

      // Parallel sync for main sheet (unless preserving custom CSV), purchase sheet (sheet 2), jobwork sheet (sheet 3), advance sheet (sheet 4), supervisor page, tapper page, state page, scheme page, district page, sector page, area page, site page, tapping page, and type of tapping page
      const [sheet1Res, purchaseRes, jobWorkRes, advanceRes, supervisorRes, tapperRes, stateRes, schemeRes, districtRes, sectorRes, areaRes, siteRes, tappingRes, typeOfTappingRes] = await Promise.allSettled([
        options.preserveCustomSheet1
          ? Promise.resolve<{ data: TappingRecord[]; source: string }>({ data: [], source: 'custom_csv_upload' })
          : fetchLiveSheetRecords(targetUrl),
        fetchLivePurchaseRecords(targetUrl),
        fetchLiveJobWorkRecords(targetUrl),
        fetchLiveAdvanceRecords(targetUrl),
        fetchLiveSupervisorRecords(targetUrl),
        fetchLiveTapperRecords(targetUrl),
        fetchLiveStateRecords(targetUrl),
        fetchLiveSchemeRecords(targetUrl),
        fetchLiveDistrictRecords(targetUrl),
        fetchLiveSectorRecords(targetUrl),
        fetchLiveAreaRecords(targetUrl),
        fetchLiveSiteRecords(targetUrl),
        fetchLiveTappingRecords(targetUrl),
        fetchLiveTypeOfTappingRecords(targetUrl)
      ]);

      if (
        !options.preserveCustomSheet1 &&
        sheet1Res.status === 'fulfilled' &&
        sheet1Res.value.data &&
        sheet1Res.value.data.length > 0
      ) {
        const nextSource = sheet1Res.value.source || 'live_google_sheet';
        setRecords(sheet1Res.value.data);
        setDataSource(nextSource);
        setLastSyncedAt(now);

        void idbSet('idb_cached_sheet_data', sheet1Res.value.data);
        try {
          localStorage.removeItem('cached_sheet_data');
          localStorage.setItem('cached_sheet_url', targetUrl);
          localStorage.setItem('cached_sheet_time', now);
          localStorage.setItem('cached_sheet_source', nextSource);
        } catch (e) {
          console.warn('Storage quota notice:', e);
        }
      }

      if (purchaseRes.status === 'fulfilled' && purchaseRes.value.data && purchaseRes.value.data.length > 0) {
        setPurchaseRecords(purchaseRes.value.data);
        try {
          localStorage.setItem('cached_purchase_data', JSON.stringify(purchaseRes.value.data));
          localStorage.setItem('cached_purchase_sheet_url', targetUrl);
          localStorage.setItem('cached_purchase_time', now);
        } catch (e) {
          console.warn('Storage quota exceeded:', e);
        }
      }

      if (jobWorkRes.status === 'fulfilled' && jobWorkRes.value.data && jobWorkRes.value.data.length > 0) {
        setJobWorkRecords(jobWorkRes.value.data);
        try {
          localStorage.setItem('cached_jobwork_data', JSON.stringify(jobWorkRes.value.data));
          localStorage.setItem('cached_jobwork_sheet_url', targetUrl);
          localStorage.setItem('cached_jobwork_time', now);
        } catch (e) {
          console.warn('Storage quota exceeded:', e);
        }
      }

      if (advanceRes.status === 'fulfilled' && Array.isArray(advanceRes.value.data)) {
        setSheet4Advances(advanceRes.value.data);
        try {
          localStorage.setItem('cached_advance_data', JSON.stringify(advanceRes.value.data));
        } catch (e) {
          console.warn('Storage quota exceeded:', e);
        }
      }

      const remoteMasterBatches: Array<{ category: MasterEntityType; rows: MasterEntityRecord[] }> = [];
      if (supervisorRes.status === 'fulfilled' && Array.isArray(supervisorRes.value.data) && supervisorRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'supervisor', rows: supervisorRes.value.data });
      }
      if (tapperRes.status === 'fulfilled' && Array.isArray(tapperRes.value.data) && tapperRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'tapper', rows: tapperRes.value.data });
      }
      if (stateRes.status === 'fulfilled' && Array.isArray(stateRes.value.data) && stateRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'state', rows: stateRes.value.data });
      }
      if (schemeRes.status === 'fulfilled' && Array.isArray(schemeRes.value.data) && schemeRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'scheme', rows: schemeRes.value.data });
      }
      if (districtRes.status === 'fulfilled' && Array.isArray(districtRes.value.data) && districtRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'district', rows: districtRes.value.data });
      }
      if (sectorRes.status === 'fulfilled' && Array.isArray(sectorRes.value.data) && sectorRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'sector', rows: sectorRes.value.data });
      }
      if (areaRes.status === 'fulfilled' && Array.isArray(areaRes.value.data) && areaRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'area', rows: areaRes.value.data });
      }
      if (siteRes.status === 'fulfilled' && Array.isArray(siteRes.value.data) && siteRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'site', rows: siteRes.value.data });
      }
      if (tappingRes.status === 'fulfilled' && Array.isArray(tappingRes.value.data) && tappingRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'tapping', rows: tappingRes.value.data });
      }
      if (typeOfTappingRes.status === 'fulfilled' && Array.isArray(typeOfTappingRes.value.data) && typeOfTappingRes.value.data.length > 0) {
        remoteMasterBatches.push({ category: 'typeOfTapping', rows: typeOfTappingRes.value.data });
      }

      if (remoteMasterBatches.length > 0) {
        const allRemoteIds: string[] = [];
        remoteMasterBatches.forEach(batch => {
          batch.rows.forEach(r => {
            if (r?.id) allRemoteIds.push(r.id);
          });
        });

        const baseStore = dataEntryStoreRef.current;
        const baseMasters = normalizeMasterDirectory(baseStore.masters);
        const additionsByCategory = new Map<MasterEntityType, MasterEntityRecord[]>();
        const mergedMasters = { ...baseMasters };

        for (const batch of remoteMasterBatches) {
          const existingList = mergedMasters[batch.category];
          const existingIds = new Set(existingList.map(item => item.id));
          const existingNames = new Set(existingList.map(item => item.name.trim().toLowerCase()));
          const additions = batch.rows.filter(
            r => !existingIds.has(r.id) && !existingNames.has(r.name.trim().toLowerCase())
          );
          if (additions.length > 0) {
            additionsByCategory.set(batch.category, additions);
            mergedMasters[batch.category] = [...existingList, ...additions];
          }
        }

        const unmarkedRemoteIds = allRemoteIds.filter(id => !markedRemoteIdsRef.current.has(id));
        if (unmarkedRemoteIds.length > 0) {
          unmarkedRemoteIds.forEach(id => markedRemoteIdsRef.current.add(id));
          await markAppsScriptSyncedIds(unmarkedRemoteIds);
        }

        if (additionsByCategory.size > 0) {
          const nextStoreSnapshot: DataEntryStore = {
            ...baseStore,
            masters: mergedMasters
          };
          dataEntryStoreRef.current = nextStoreSnapshot;
          setDataEntryStore(prev => {
            const prevMasters = normalizeMasterDirectory(prev.masters);
            const nextMasters = { ...prevMasters };
            let mutated = false;
            additionsByCategory.forEach((additions, category) => {
              const prevList = nextMasters[category];
              const pIds = new Set(prevList.map(x => x.id));
              const pNames = new Set(prevList.map(x => x.name.trim().toLowerCase()));
              const uniqueAdditions = additions.filter(
                a => !pIds.has(a.id) && !pNames.has(a.name.trim().toLowerCase())
              );
              if (uniqueAdditions.length > 0) {
                nextMasters[category] = [...prevList, ...uniqueAdditions];
                mutated = true;
              }
            });
            return mutated ? { ...prev, masters: nextMasters } : prev;
          });
          await persistDataEntryStore(nextStoreSnapshot, { skipAutoSync: true });
        }
      }

      if (options.pushPendingAppsScript) {
        await syncWithAppsScript({ action: 'syncStore' }).catch(() => {});
      }
    } catch (err) {
      console.warn('Live sync notice, keeping current dataset:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
      setSessionNotice('Your session expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    let initialUrl = DEFAULT_SHEET_URL;
    let savedSource: string | null = null;
    try {
      // Clear legacy multi-MB localStorage blobs so quota remains available for Data Entry & Sheets 2-4
      localStorage.removeItem('cached_sheet_data');
      localStorage.removeItem('cached_sheet2_data');

      const savedUrl = localStorage.getItem('cached_sheet_url');
      if (savedUrl && !savedUrl.includes('1Xu_Tknuv4')) {
        setSheetUrl(savedUrl);
        initialUrl = savedUrl;
      } else {
        setSheetUrl(DEFAULT_SHEET_URL);
        initialUrl = DEFAULT_SHEET_URL;
      }

      savedSource = localStorage.getItem('cached_sheet_source');
      const savedTime = localStorage.getItem('cached_sheet_time');
      if (savedTime) setLastSyncedAt(savedTime);
    } catch (e) {
      console.warn('Could not read settings from localStorage:', e);
    }

    const bootstrap = async () => {
      let hasCustomCsv = false;
      if (savedSource === 'custom_csv_upload') {
        const customRows = await idbGet<TappingRecord[]>('idb_custom_csv_data');
        if (!cancelled && Array.isArray(customRows) && customRows.length > 0) {
          hasCustomCsv = true;
          setRecords(customRows);
          setDataSource('custom_csv_upload');
        }
      }

      if (!hasCustomCsv) {
        const cachedRows = await idbGet<TappingRecord[]>('idb_cached_sheet_data');
        if (!cancelled && Array.isArray(cachedRows) && cachedRows.length > 0) {
          setRecords(cachedRows);
          setDataSource('idb_cache');
        }
      }

      if (!cancelled) {
        const serverStore = await fetchServerDataEntryStore();
        if (!cancelled && serverStore) {
          dataEntryStoreRef.current = serverStore;
          setDataEntryStore(serverStore);
        }
      }

      if (!cancelled) {
        void syncLiveData(initialUrl, {
          preserveCustomSheet1: hasCustomCsv,
          pushPendingAppsScript: true
        });
      }
    };

    void bootstrap();

    const autoSyncTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      let isCustomCsv = false;
      try {
        isCustomCsv = localStorage.getItem('cached_sheet_source') === 'custom_csv_upload';
      } catch {
        // ignore
      }
      void syncLiveData(initialUrl, {
        preserveCustomSheet1: isCustomCsv,
        pushPendingAppsScript: true
      });
    }, 180000);

    return () => {
      cancelled = true;
      window.clearInterval(autoSyncTimer);
    };
  }, [currentUser]);

  const handleUpdateDataEntryStore = (
    nextStore: DataEntryStore,
    options?: { skipAutoSync?: boolean }
  ): Promise<void> => {
    dataEntryStoreRef.current = nextStore;
    setDataEntryStore(nextStore);
    return persistDataEntryStore(nextStore, options);
  };

  const handleUpdateSheet4Advances = (nextAdvances: AdvanceRecord[]) => {
    setSheet4Advances(nextAdvances);
    try {
      localStorage.setItem('cached_advance_data', JSON.stringify(nextAdvances));
    } catch (e) {
      console.warn('Storage quota exceeded:', e);
    }
  };

  const activeSpreadsheetId = useMemo(() => {
    const match = sheetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    return match?.[1] || MASTER_SPREADSHEET_ID;
  }, [sheetUrl]);

  // Merge created/edited/deleted Data Entry changes with live sheet datasets
  const effectiveSheet1Records = useMemo(
    () => applySheet1Overlay(records, dataEntryStore),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, dataEntryStore.createdSheet1, dataEntryStore.editedSheet1, dataEntryStore.deletedSheet1Ids]
  );
  const effectivePurchaseRecords = useMemo(
    () => applySheet2Overlay(purchaseRecords, dataEntryStore),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [purchaseRecords, dataEntryStore.createdSheet2, dataEntryStore.editedSheet2, dataEntryStore.deletedSheet2Ids]
  );
  const effectiveJobWorkRecords = useMemo(
    () => applySheet3Overlay(jobWorkRecords, dataEntryStore),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [jobWorkRecords, dataEntryStore.createdSheet3, dataEntryStore.editedSheet3, dataEntryStore.deletedSheet3Ids]
  );
  const effectiveAdvances = useMemo(() => {
    const sheet4Ids = new Set(sheet4Advances.map(a => a.id));
    const localOnly = dataEntryStore.advances.filter(a => !sheet4Ids.has(a.id));
    return [...localOnly, ...sheet4Advances];
  }, [sheet4Advances, dataEntryStore.advances]);

  // Compute unique lists for filter dropdowns from all records
  const districtsList = useMemo(() => {
    const set = new Set<string>();
    effectiveSheet1Records.forEach(r => r.district && set.add(r.district.trim()));
    return Array.from(set).sort();
  }, [effectiveSheet1Records]);

  const schemesList = useMemo(() => {
    const set = new Set<string>();
    effectiveSheet1Records.forEach(r => r.scheme && set.add(r.scheme.trim()));
    return Array.from(set).sort();
  }, [effectiveSheet1Records]);

  const tappingsList = useMemo(() => {
    const set = new Set<string>();
    effectiveSheet1Records.forEach(r => r.tapping && set.add(r.tapping.trim()));
    return Array.from(set).sort();
  }, [effectiveSheet1Records]);

  const tappersList = useMemo(() => {
    const set = new Set<string>();
    effectiveSheet1Records.forEach(r => r.tapper && set.add(r.tapper.trim()));
    return Array.from(set).sort();
  }, [effectiveSheet1Records]);

  const sitesList = useMemo(() => {
    const set = new Set<string>();
    effectiveSheet1Records.forEach(r => r.siteBlock && set.add(r.siteBlock.trim()));
    return Array.from(set).sort();
  }, [effectiveSheet1Records]);

  const areasList = useMemo(() => {
    const set = new Set<string>();
    effectiveSheet1Records.forEach(r => r.area && set.add(r.area.trim()));
    return Array.from(set).sort();
  }, [effectiveSheet1Records]);

  // Derived date bounds & available months for FilterBar presets
  const { minIsoDate, maxIsoDate, availableMonths } = useMemo(() => {
    let minIso = '';
    let maxIso = '';
    const monthSet = new Set<string>();
    effectiveSheet1Records.forEach(r => {
      const iso = r.isoDate;
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        if (!minIso || iso < minIso) minIso = iso;
        if (!maxIso || iso > maxIso) maxIso = iso;
        monthSet.add(iso.slice(0, 7));
      }
    });
    const months = Array.from(monthSet)
      .sort((a, b) => b.localeCompare(a))
      .map(ym => {
        const [yStr, mStr] = ym.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10);
        const lastDay = new Date(y, m, 0).getDate();
        const label = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        return {
          key: ym,
          label,
          start: `${ym}-01`,
          end: `${ym}-${String(lastDay).padStart(2, '0')}`
        };
      });
    return { minIsoDate: minIso, maxIsoDate: maxIso, availableMonths: months };
  }, [effectiveSheet1Records]);

  // Derived filtered data
  const filteredRecords = useMemo(() => {
    return filterRecords(effectiveSheet1Records, filters);
  }, [effectiveSheet1Records, filters]);

  // Metrics & Summaries
  const stats = useMemo(() => calculateKPIs(filteredRecords), [filteredRecords]);
  const siteSummaries = useMemo(() => calculateSiteBlockSummaries(filteredRecords), [filteredRecords]);
  const tapperSummaries = useMemo(() => calculateTapperSummaries(filteredRecords), [filteredRecords]);
  const dateSummaries = useMemo(() => calculateDateSummaries(filteredRecords), [filteredRecords]);

  // Highlights for AI insights
  const topSite = siteSummaries[0]?.siteBlock || 'N/A';
  const topSiteYield = siteSummaries[0]?.totalLatexKg || 0;
  const topTapper = tapperSummaries[0]?.tapper || 'N/A';
  const topTapperYield = tapperSummaries[0]?.totalLatexKg || 0;

  const handleResetFilters = () => {
    setFilters({
      searchQuery: '',
      startDate: '',
      endDate: '',
      district: 'ALL',
      scheme: 'ALL',
      tapping: 'ALL',
      tapper: 'ALL',
      siteBlock: 'ALL',
      area: 'ALL'
    });
  };

  const handleExportCSV = () => {
    if (activeTab === 'latex_purchase') {
      exportPurchaseToCSV(
        effectivePurchaseRecords,
        `latex_purchase_report_${new Date().toISOString().slice(0, 10)}.csv`
      );
      return;
    }
    exportToCSV(filteredRecords, `rubber_tapping_report_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const handleAddRecord = (newRec: Omit<TappingRecord, 'id'>) => {
    const created: TappingRecord = {
      ...newRec,
      id: `custom-${Date.now()}`
    };
    const nextStore: DataEntryStore = {
      ...dataEntryStore,
      createdSheet1: [created, ...dataEntryStore.createdSheet1],
      auditLog: [
        {
          id: `aud-${Date.now()}`,
          sheetType: 'sheet1',
          action: 'create',
          recordId: created.id,
          summary: `${created.tapper} · ${created.siteBlock} (${created.latex} Kg)`,
          amount: (created.salary || 0) + (created.incentive || 0),
          isoDate: created.isoDate,
          timestamp: new Date().toISOString()
        },
        ...dataEntryStore.auditLog
      ]
    };
    handleUpdateDataEntryStore(nextStore);
  };

  const handleLoginSuccess = (user: AuthUser) => {
    setSessionNotice(null);
    setCurrentUser(user);
    const allowed = user.allowedTabs || [];
    if (allowed.length > 0 && !allowed.includes(activeTab)) {
      setActiveTab(allowed[0]);
    }
  };

  const handleLogout = async () => {
    await logoutCurrentSession();
    setCurrentUser(null);
    setSessionNotice(null);
    setShowChangePasswordModal(false);
  };

  const handleSubmitOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdStatus(null);
    if (pwdNext.length < 4) {
      setPwdStatus({ tone: 'error', text: 'New password must be at least 4 characters.' });
      return;
    }
    if (pwdNext !== pwdConfirm) {
      setPwdStatus({ tone: 'error', text: 'New passwords do not match.' });
      return;
    }
    setIsUpdatingPwd(true);
    try {
      await changeOwnPassword(pwdCurrent, pwdNext);
      setPwdStatus({ tone: 'success', text: 'Password updated successfully.' });
      setPwdCurrent('');
      setPwdNext('');
      setPwdConfirm('');
    } catch (err: any) {
      setPwdStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to update password.'
      });
    } finally {
      setIsUpdatingPwd(false);
    }
  };

  if (!currentUser) {
    return <LoginView onLoginSuccess={handleLoginSuccess} sessionNotice={sessionNotice} />;
  }

  const isAdminUser =
    currentUser.category.toLowerCase() === 'super admin' ||
    currentUser.category.toLowerCase() === 'admin';
  const allowedTabsSet = new Set<ActiveTab>(currentUser.allowedTabs || []);
  const effectiveActiveTab: ActiveTab =
    (activeTab === 'user_management' ? isAdminUser : allowedTabsSet.has(activeTab))
      ? activeTab
      : (currentUser.allowedTabs?.[0] || 'overview');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex font-sans selection:bg-blue-600 selection:text-white">
      {/* Left Navigation Sidebar */}
      <SidebarNav
        activeTab={effectiveActiveTab}
        setActiveTab={setActiveTab}
        onRefresh={() => syncLiveData(sheetUrl, { clearCustomCsv: true, pushPendingAppsScript: true })}
        onOpenSheetModal={() => setShowSheetModal(true)}
        onExport={handleExportCSV}
        onOpenAiInsights={() => setShowAiModal(true)}
        isSyncing={isSyncing}
        dataSource={dataSource}
        totalRecords={effectiveSheet1Records.length}
        lastSyncedAt={lastSyncedAt}
        currentUser={currentUser}
        onLogout={() => void handleLogout()}
        onOpenChangePassword={() => {
          setPwdStatus(null);
          setShowChangePasswordModal(true);
        }}
      />

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={effectiveActiveTab}
          onRefresh={() => syncLiveData(sheetUrl, { clearCustomCsv: true, pushPendingAppsScript: true })}
          onExport={handleExportCSV}
          onOpenAiInsights={() => setShowAiModal(true)}
          isSyncing={isSyncing}
          currentUser={currentUser}
          onLogout={() => void handleLogout()}
        />

        {/* Filter Control Bar (hidden on dedicated operational workspaces) */}
        {effectiveActiveTab !== 'attendance' && effectiveActiveTab !== 'data_entry' && effectiveActiveTab !== 'daily_tapping_entry' && effectiveActiveTab !== 'tapping_planner' && effectiveActiveTab !== 'latex_purchase' && effectiveActiveTab !== 'tapping_report' && effectiveActiveTab !== 'task_management' && effectiveActiveTab !== 'user_management' && (
          <FilterBar
            filters={filters}
            setFilters={setFilters}
            districtsList={districtsList}
            schemesList={schemesList}
            tappingsList={tappingsList}
            tappersList={tappersList}
            sitesList={sitesList}
            areasList={areasList}
            totalFilteredCount={filteredRecords.length}
            totalRecordsCount={effectiveSheet1Records.length}
            minIsoDate={minIsoDate}
            maxIsoDate={maxIsoDate}
            availableMonths={availableMonths}
            onReset={handleResetFilters}
          />
        )}

        {/* Main Content Area */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {/* Executive KPI Summary Row */}
          {effectiveActiveTab !== 'attendance' && effectiveActiveTab !== 'data_entry' && effectiveActiveTab !== 'daily_tapping_entry' && effectiveActiveTab !== 'tapping_planner' && effectiveActiveTab !== 'latex_purchase' && effectiveActiveTab !== 'tapping_report' && effectiveActiveTab !== 'task_management' && effectiveActiveTab !== 'user_management' && <KPICards stats={stats} />}

        {/* Tab Content Views */}
        {effectiveActiveTab === 'attendance' && (
          <AttendancePayrollView
            store={dataEntryStore}
            onUpdateStore={handleUpdateDataEntryStore}
            advances={effectiveAdvances}
            spreadsheetId={activeSpreadsheetId}
            syncTrigger={lastSyncedAt}
            currentUser={currentUser}
          />
        )}

        {effectiveActiveTab === 'user_management' && isAdminUser && (
          <UserManagementView currentUser={currentUser} spreadsheetId={activeSpreadsheetId} />
        )}

        {effectiveActiveTab === 'data_entry' && (
          <DataEntryView
            sheet1Records={effectiveSheet1Records}
            sheet2Records={effectivePurchaseRecords}
            sheet3Records={effectiveJobWorkRecords}
            sheet4Advances={sheet4Advances}
            spreadsheetId={activeSpreadsheetId}
            onUpdateSheet4Advances={handleUpdateSheet4Advances}
            store={dataEntryStore}
            onUpdateStore={handleUpdateDataEntryStore}
          />
        )}

        {effectiveActiveTab === 'daily_tapping_entry' && (
          <DailyTappingEntryView
            sheet1Records={effectiveSheet1Records}
            spreadsheetId={activeSpreadsheetId}
            store={dataEntryStore}
            onUpdateStore={handleUpdateDataEntryStore}
            onSyncSheet={() => syncLiveData(sheetUrl, { clearCustomCsv: true, pushPendingAppsScript: true })}
            isSyncingSheet={isSyncing}
            initialPrefill={plannerPrefill}
            onConsumePrefill={() => setPlannerPrefill(null)}
          />
        )}

        {effectiveActiveTab === 'tapping_planner' && (
          <TappingPlannerView
            spreadsheetId={activeSpreadsheetId}
            store={dataEntryStore}
            advances={effectiveAdvances}
            onUpdateStore={handleUpdateDataEntryStore}
            onSyncSheet={() => syncLiveData(sheetUrl, { clearCustomCsv: true, pushPendingAppsScript: true })}
            isSyncingSheet={isSyncing}
            onOpenDailyEntry={(dateIso, siteBlock) => {
              setPlannerPrefill({ date: dateIso, siteBlock });
              setActiveTab('daily_tapping_entry');
            }}
            onOpenTappingReport={() => setActiveTab('tapping_report')}
          />
        )}

        {effectiveActiveTab === 'latex_purchase' && (
          <LatexPurchaseView
            sheet1Records={effectiveSheet1Records}
            store={dataEntryStore}
            onUpdateStore={handleUpdateDataEntryStore}
            spreadsheetId={activeSpreadsheetId}
            onSyncSheet={() => syncLiveData(sheetUrl, { clearCustomCsv: true, pushPendingAppsScript: true })}
            isSyncingSheet={isSyncing}
          />
        )}

        {effectiveActiveTab === 'tapping_report' && (
          <TappingPlannerReportView
            store={dataEntryStore}
            advances={effectiveAdvances}
            spreadsheetId={activeSpreadsheetId}
            isLoading={isSyncing}
            onRefresh={() => syncLiveData(sheetUrl, { clearCustomCsv: true, pushPendingAppsScript: true })}
            onBackToPlanner={() => setActiveTab('tapping_planner')}
          />
        )}

        {effectiveActiveTab === 'reports' && (
          <ReportsView
            mainSheetRecords={filteredRecords}
            purchaseRecords={effectivePurchaseRecords}
            jobWorkRecords={effectiveJobWorkRecords}
          />
        )}

        {effectiveActiveTab === 'task_management' && (
          <TaskManagementView
            store={dataEntryStore}
            onUpdateStore={handleUpdateDataEntryStore}
            sheet1Records={effectiveSheet1Records}
            sheet3Records={effectiveJobWorkRecords}
            spreadsheetId={activeSpreadsheetId}
          />
        )}

        {effectiveActiveTab === 'site_wise_works' && (
          <SiteWiseWorksView initialRecords={effectiveJobWorkRecords} />
        )}

        {effectiveActiveTab === 'purchase_analysis' && (
          <PurchaseAnalysisView />
        )}

        {effectiveActiveTab === 'overview' && (
          <OverviewView
            stats={stats}
            siteSummaries={siteSummaries}
            tapperSummaries={tapperSummaries}
            dateSummaries={dateSummaries}
            records={filteredRecords}
            purchaseRecords={effectivePurchaseRecords}
            jobWorkRecords={effectiveJobWorkRecords}
            onSelectSite={siteName => {
              setFilters(prev => ({ ...prev, siteBlock: siteName }));
              setActiveTab('site_block');
            }}
            onSelectTapper={tapperName => {
              setFilters(prev => ({ ...prev, tapper: tapperName }));
              setActiveTab('tapper');
            }}
            onOpenAiInsights={() => setShowAiModal(true)}
          />
        )}

        {effectiveActiveTab === 'sheet2' && (
          <Sheet2AnalysisView mainSheetRecords={filteredRecords} />
        )}

        {effectiveActiveTab === 'site_block' && (
          <SiteBlockView siteSummaries={siteSummaries} allRecords={filteredRecords} onOpenA4Report={(siteName) => {
            if (siteName) {
              setFilters(prev => ({ ...prev, siteBlock: siteName }));
            }
            setActiveTab('report');
          }} />
        )}

        {effectiveActiveTab === 'report' && (
          <SiteBlockA4ReportView
            siteSummaries={siteSummaries}
            allRecords={filteredRecords}
            initialSite={filters.siteBlock}
          />
        )}

        {effectiveActiveTab === 'tapper' && (
          <TapperView
            tapperSummaries={tapperSummaries}
            allRecords={filteredRecords}
            advances={effectiveAdvances}
            globalStartDate={filters.startDate}
            globalEndDate={filters.endDate}
          />
        )}

        {effectiveActiveTab === 'date' && (
          <DateView dateSummaries={dateSummaries} allRecords={filteredRecords} />
        )}

        {effectiveActiveTab === 'ledger' && (
          <RawDataView
            records={filteredRecords}
            onAddRecord={handleAddRecord}
            onExport={handleExportCSV}
          />
        )}
        </main>
      </div>

      {/* Modals */}
      <AIInsightsModal
        isOpen={showAiModal}
        onClose={() => setShowAiModal(false)}
        stats={stats}
        topSite={topSite}
        topSiteYield={topSiteYield}
        topTapper={topTapper}
        topTapperYield={topTapperYield}
      />

      <SheetLinkModal
        isOpen={showSheetModal}
        onClose={() => setShowSheetModal(false)}
        currentSheetUrl={sheetUrl}
        onSyncWithUrl={async newUrl => {
          setSheetUrl(newUrl);
          await syncLiveData(newUrl, { clearCustomCsv: true });
        }}
        onFileUpload={uploadedRecords => {
          const now = new Date().toLocaleTimeString();
          setRecords(uploadedRecords);
          setDataSource('custom_csv_upload');
          setLastSyncedAt(now);
          handleResetFilters();
          void idbSet('idb_custom_csv_data', uploadedRecords);
          try {
            localStorage.setItem('cached_sheet_source', 'custom_csv_upload');
            localStorage.setItem('cached_sheet_time', now);
          } catch (e) {
            console.warn('Storage quota notice:', e);
          }
        }}
        isSyncing={isSyncing}
        dataSource={dataSource}
      />

      {showChangePasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSubmitOwnPassword}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">Change Password</h4>
              <button
                type="button"
                onClick={() => setShowChangePasswordModal(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            {pwdStatus && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs font-medium ${
                  pwdStatus.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {pwdStatus.text}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwdCurrent}
                onChange={e => setPwdCurrent(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={4}
                value={pwdNext}
                onChange={e => setPwdNext(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={4}
                value={pwdConfirm}
                onChange={e => setPwdConfirm(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowChangePasswordModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdatingPwd}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {isUpdatingPwd ? 'Saving...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
