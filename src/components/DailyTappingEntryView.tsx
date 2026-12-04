import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DailyTappingEntryRecord,
  DataEntryStore,
  MasterEntityRecord,
  TappingRecord
} from '../types';
import {
  calculateMultiSiteProductionIncentives,
  calculateProductionIncentive,
  formatCurrency,
  formatDDMMYY,
  formatKg,
  formatNumber
} from '../utils/dataProcessor';
import {
  formatIsoToSheet1Date,
  normalizeMasterDirectory
} from '../utils/dataEntryStore';
import {
  fetchLiveDailyTappingEntryRecords,
  fetchLiveSiteRecords,
  fetchLiveTapperRecords,
  fetchLiveTappingRecords,
  fetchLiveTypeOfTappingRecords,
  parseDateToIso
} from '../utils/csvParser';
import {
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleSignIn,
  initGoogleAuth
} from '../utils/googleAuth';
import { readSitesFromGoogleSheet } from '../utils/siteSheetApi';
import { readTappersFromGoogleSheet } from '../utils/tapperSheetApi';
import { readTappingsFromGoogleSheet } from '../utils/tappingSheetApi';
import { readTypeOfTappingsFromGoogleSheet } from '../utils/typeOfTappingSheetApi';
import {
  appendDailyTappingEntryToGoogleSheet,
  batchUpdateDailyTappingEntriesInGoogleSheet,
  deleteDailyTappingEntryFromGoogleSheet,
  readDailyTappingEntriesFromGoogleSheet,
  syncDailyTappingEntriesToGoogleSheet,
  updateDailyTappingEntryInGoogleSheet
} from '../utils/dailyTappingEntrySheetApi';
import { syncWithAppsScript, syncBatchWithAppsScript, markAppsScriptSyncedIds } from '../utils/appsScriptSync';
import { ExtraTapperModal } from './ExtraTapperModal';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';

interface DailyTappingEntryViewProps {
  sheet1Records: TappingRecord[];
  spreadsheetId: string;
  store: DataEntryStore;
  onUpdateStore: (nextStore: DataEntryStore, options?: { skipAutoSync?: boolean }) => Promise<void> | void;
  onSyncSheet?: () => Promise<void> | void;
  isSyncingSheet?: boolean;
  initialPrefill?: { date: string; siteBlock: string } | null;
  onConsumePrefill?: () => void;
}

interface ConfirmDialogState {
  action: 'update' | 'bulk_update' | 'delete' | 'sync';
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  record?: DailyTappingEntryRecord;
  records?: DailyTappingEntryRecord[];
}

type DailySortKey =
  | 'date'
  | 'siteBlock'
  | 'tapper'
  | 'tapping'
  | 'scheme'
  | 'area'
  | 'noOfTrees'
  | 'latex'
  | 'scrap'
  | 'productionIncentive'
  | 'incentivesAndBata'
  | 'totalPayout';

interface DailyQuickEditDraft {
  sourceRecord: DailyTappingEntryRecord;
  isoDate: string;
  siteBlock: string;
  tapper: string;
  tapping: string;
  typeOfTapping: string;
  scheme: string;
  area: string;
  district: string;
  stateName: string;
  supervisor: string;
  noOfTrees: string;
  latex: string;
  scrap: string;
  salary: string;
  salaryManuallyEdited: boolean;
  incentive: string;
  productionIncentive: string;
  productionIncentiveManuallyEdited: boolean;
  excludeProductionIncentive: boolean;
  bata: string;
  groupTappingIncentive: string;
  standByTappingIncentive: string;
  remark: string;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return getTodayIso();
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export const DailyTappingEntryView: React.FC<DailyTappingEntryViewProps> = ({
  sheet1Records,
  spreadsheetId,
  store,
  onUpdateStore,
  onSyncSheet,
  isSyncingSheet = false,
  initialPrefill = null,
  onConsumePrefill
}) => {
  const formRef = useRef<HTMLFormElement | null>(null);

  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIso);
  const [logScope, setLogScope] = useState<'date' | 'recent'>('date');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortConfig, setSortConfig] = useState<{
    key: DailySortKey;
    direction: 'asc' | 'desc';
  }>({ key: 'date', direction: 'desc' });
  const [quickEditId, setQuickEditId] = useState<string | null>(null);
  const [quickEditDraft, setQuickEditDraft] = useState<DailyQuickEditDraft | null>(null);
  const [isBulkQuickEditing, setIsBulkQuickEditing] = useState<boolean>(false);
  const [bulkQuickDrafts, setBulkQuickDrafts] = useState<Record<string, DailyQuickEditDraft>>({});

  // Live Google Sheet data: Site page, Tapper page, Tapping page, Type of Tapping page, Daily Tapping Entry page
  const [googleSheetSites, setGoogleSheetSites] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetSites, setHasLoadedSheetSites] = useState<boolean>(false);
  const [googleSheetTappers, setGoogleSheetTappers] = useState<MasterEntityRecord[]>([]);
  const [googleSheetTappings, setGoogleSheetTappings] = useState<MasterEntityRecord[]>([]);
  const [googleSheetTypeOfTappings, setGoogleSheetTypeOfTappings] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetTypeOfTappings, setHasLoadedSheetTypeOfTappings] = useState<boolean>(false);
  const [googleSheetEntries, setGoogleSheetEntries] = useState<DailyTappingEntryRecord[]>([]);
  const [isLoadingSheetData, setIsLoadingSheetData] = useState<boolean>(false);

  // Form state
  const [editingRecord, setEditingRecord] = useState<DailyTappingEntryRecord | null>(null);
  const [entryDate, setEntryDate] = useState<string>(getTodayIso);
  const [siteBlock, setSiteBlock] = useState<string>('');
  const [tapper, setTapper] = useState<string>('');
  const [formExtraTappers, setFormExtraTappers] = useState<string[]>([]);
  const [noOfTrees, setNoOfTrees] = useState<string>('');
  const [latex, setLatex] = useState<string>('');
  const [scrap, setScrap] = useState<string>('0');
  const [salary, setSalary] = useState<string>('');
  const [salaryManuallyEdited, setSalaryManuallyEdited] = useState<boolean>(false);
  const [incentive, setIncentive] = useState<string>('0');
  const [productionIncentive, setProductionIncentive] = useState<string>('0');
  const [productionIncentiveManuallyEdited, setProductionIncentiveManuallyEdited] = useState<boolean>(false);
  const [excludeProductionIncentive, setExcludeProductionIncentive] = useState<boolean>(false);
  const [bata, setBata] = useState<string>('0');
  const [groupTappingIncentive, setGroupTappingIncentive] = useState<string>('0');
  const [standByTappingIncentive, setStandByTappingIncentive] = useState<string>('0');
  const [tapping, setTapping] = useState<string>('');
  const [typeOfTapping, setTypeOfTapping] = useState<string>('');
  const [area, setArea] = useState<string>('');
  const [scheme, setScheme] = useState<string>('');
  const [district, setDistrict] = useState<string>('');
  const [stateName, setStateName] = useState<string>('');
  const [supervisor, setSupervisor] = useState<string>('');
  const [sectorName, setSectorName] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [firstDayOfTapping, setFirstDayOfTapping] = useState<string>('');
  const [tappingChargePerTree, setTappingChargePerTree] = useState<string>('');
  const [remark, setRemark] = useState<string>('');

  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [bannerTone, setBannerTone] = useState<'success' | 'warn'>('success');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [extraTapperSource, setExtraTapperSource] = useState<DailyTappingEntryRecord | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (_user, token) => {
        setAccessToken(token);
      },
      () => {
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const normalizedMasters = useMemo(
    () => normalizeMasterDirectory(store.masters),
    [store.masters]
  );

  const refreshFromGoogleSheets = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    setIsLoadingSheetData(true);
    try {
      const [sitesRes, tappersRes, tappingsRes, typeOfTappingsRes, entriesRes] = await Promise.allSettled([
        token
          ? readSitesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveSiteRecords().then(r => r.data || []),
        token
          ? readTappersFromGoogleSheet(token, spreadsheetId).catch(async () => {
              const fallback = await fetchLiveTapperRecords();
              return fallback.data || [];
            })
          : fetchLiveTapperRecords().then(r => r.data || []),
        token
          ? readTappingsFromGoogleSheet(token, spreadsheetId)
          : fetchLiveTappingRecords().then(r => r.data || []),
        token
          ? readTypeOfTappingsFromGoogleSheet(token, spreadsheetId).catch(async () => {
              const fallback = await fetchLiveTypeOfTappingRecords();
              return fallback.data || [];
            })
          : fetchLiveTypeOfTappingRecords().then(r => r.data || []),
        token
          ? readDailyTappingEntriesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveDailyTappingEntryRecords().then(r => r.data || [])
      ]);

      if (sitesRes.status === 'fulfilled' && Array.isArray(sitesRes.value)) {
        setGoogleSheetSites(sitesRes.value);
        setHasLoadedSheetSites(true);
      }
      if (tappersRes.status === 'fulfilled' && Array.isArray(tappersRes.value)) {
        setGoogleSheetTappers(tappersRes.value);
      }
      if (tappingsRes.status === 'fulfilled' && Array.isArray(tappingsRes.value)) {
        setGoogleSheetTappings(tappingsRes.value);
      }
      if (typeOfTappingsRes.status === 'fulfilled' && Array.isArray(typeOfTappingsRes.value)) {
        setGoogleSheetTypeOfTappings(typeOfTappingsRes.value);
        setHasLoadedSheetTypeOfTappings(true);
      }
      if (entriesRes.status === 'fulfilled' && Array.isArray(entriesRes.value)) {
        setGoogleSheetEntries(entriesRes.value);
      }
    } catch (err) {
      console.warn('Could not refresh Daily Tapping Entry sheet data:', err);
    } finally {
      setIsLoadingSheetData(false);
    }
  };

  const refreshDailyEntriesOnly = async () => {
    try {
      const entries = accessToken
        ? await readDailyTappingEntriesFromGoogleSheet(accessToken, spreadsheetId)
        : (await fetchLiveDailyTappingEntryRecords()).data || [];
      if (Array.isArray(entries)) {
        setGoogleSheetEntries(entries);
      }
    } catch (err) {
      console.warn('Could not refresh Daily Tapping Entry records:', err);
    }
  };

  useEffect(() => {
    void refreshFromGoogleSheets();
  }, [accessToken, spreadsheetId]);

  // Authoritative Site list loaded from Google Sheet "Site" page (falls back to local masters.site if sheet empty/unavailable)
  const sitePageRecords = useMemo(() => {
    if (hasLoadedSheetSites && googleSheetSites.length > 0) {
      return googleSheetSites;
    }
    return normalizedMasters.site;
  }, [hasLoadedSheetSites, googleSheetSites, normalizedMasters.site]);

  const siteByNameMap = useMemo(() => {
    const map = new Map<string, MasterEntityRecord>();
    sitePageRecords.forEach(s => {
      if (s.name?.trim()) {
        map.set(s.name.trim().toLowerCase(), s);
      }
    });
    return map;
  }, [sitePageRecords]);

  // Dropdown options: Site-wise options loaded from Site page; Type of Tapping loaded from Type of Tapping page
  const {
    siteOptions,
    tapperOptions,
    treeCountOptions,
    tappingOptions,
    typeOfTappingOptions,
    areaOptions,
    schemeOptions,
    districtOptions,
    stateOptions,
    supervisorOptions
  } = useMemo(() => {
    const sites = new Set<string>();
    const tappers = new Set<string>();
    const trees = new Set<number>();
    const tappings = new Set<string>();
    const typesOfTapping = new Set<string>();
    const areas = new Set<string>();
    const schemes = new Set<string>();
    const districts = new Set<string>();
    const states = new Set<string>();
    const supervisors = new Set<string>();

    sitePageRecords.forEach(s => {
      if (s.name?.trim()) sites.add(s.name.trim());
      if (s.tapper?.trim()) tappers.add(s.tapper.trim());
      if (typeof s.trees === 'number' && !Number.isNaN(s.trees) && s.trees > 0) {
        trees.add(Math.round(s.trees));
      }
      if (s.tapping?.trim()) tappings.add(s.tapping.trim());
      if (s.parentName?.trim()) areas.add(s.parentName.trim());
      if (s.scheme?.trim()) schemes.add(s.scheme.trim());
      if (s.districtName?.trim()) districts.add(s.districtName.trim());
      if (s.stateName?.trim()) states.add(s.stateName.trim());
      if (s.supervisor?.trim()) supervisors.add(s.supervisor.trim());
    });

    normalizedMasters.tapper.forEach(item => {
      if (item.name?.trim()) tappers.add(item.name.trim());
    });
    googleSheetTappers.forEach(item => {
      if (item.name?.trim()) tappers.add(item.name.trim());
    });

    const typeOfTappingSource =
      hasLoadedSheetTypeOfTappings && googleSheetTypeOfTappings.length > 0
        ? googleSheetTypeOfTappings
        : normalizedMasters.typeOfTapping;
    typeOfTappingSource.forEach(item => {
      if (item.name?.trim()) typesOfTapping.add(item.name.trim());
    });

    const sortAlpha = (set: Set<string>) =>
      Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));

    return {
      siteOptions: sortAlpha(sites),
      tapperOptions: sortAlpha(tappers),
      treeCountOptions: Array.from(trees).sort((a, b) => a - b),
      tappingOptions: sortAlpha(tappings),
      typeOfTappingOptions: sortAlpha(typesOfTapping),
      areaOptions: sortAlpha(areas),
      schemeOptions: sortAlpha(schemes),
      districtOptions: sortAlpha(districts),
      stateOptions: sortAlpha(states),
      supervisorOptions: sortAlpha(supervisors)
    };
  }, [
    sitePageRecords,
    googleSheetTappers,
    normalizedMasters.tapper,
    hasLoadedSheetTypeOfTappings,
    googleSheetTypeOfTappings,
    normalizedMasters.typeOfTapping
  ]);

  // Tapping Master lookup for Next Tapping Day calculation
  const tappingMasterMap = useMemo(() => {
    const map = new Map<string, MasterEntityRecord>();
    normalizedMasters.tapping.forEach(t => {
      if (t.name?.trim()) map.set(t.name.trim().toLowerCase(), t);
    });
    googleSheetTappings.forEach(t => {
      if (t.name?.trim()) map.set(t.name.trim().toLowerCase(), t);
    });
    return map;
  }, [normalizedMasters.tapping, googleSheetTappings]);

  const matchedSite = useMemo(() => {
    const clean = siteBlock.trim().toLowerCase();
    return clean ? siteByNameMap.get(clean) || null : null;
  }, [siteBlock, siteByNameMap]);

  // Merge Google Sheet "Daily Tapping Entry" rows with local store.dailyTappingEntries
  const localEntries = useMemo(
    () => (Array.isArray(store.dailyTappingEntries) ? store.dailyTappingEntries : []),
    [store.dailyTappingEntries]
  );

  const allDailyEntries = useMemo(() => {
    const byId = new Map<string, DailyTappingEntryRecord>();
    const normalizeEntry = (r: DailyTappingEntryRecord): DailyTappingEntryRecord => {
      const normalizedIso = parseDateToIso(r.isoDate || r.date) || r.isoDate;
      return normalizedIso && normalizedIso !== r.isoDate
        ? { ...r, isoDate: normalizedIso }
        : r;
    };
    googleSheetEntries.forEach(r => {
      if (r?.id) byId.set(r.id, normalizeEntry(r));
    });
    localEntries.forEach(r => {
      if (r?.id) byId.set(r.id, normalizeEntry(r));
    });
    return Array.from(byId.values()).sort((a, b) => {
      const dateCmp = (b.isoDate || '').localeCompare(a.isoDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [googleSheetEntries, localEntries]);

  const lastSiteEntry = useMemo(() => {
    const clean = siteBlock.trim().toLowerCase();
    if (!clean) return null;
    const fromDaily = allDailyEntries.find(
      r => r.siteBlock.trim().toLowerCase() === clean && r.isoDate
    );
    if (fromDaily) return fromDaily.isoDate;
    const fromSheet1 = sheet1Records
      .filter(r => r.siteBlock.trim().toLowerCase() === clean && r.isoDate)
      .sort((a, b) => b.isoDate.localeCompare(a.isoDate))[0];
    return fromSheet1?.isoDate || null;
  }, [siteBlock, allDailyEntries, sheet1Records]);

  const nextTappingInfo = useMemo(() => {
    const cleanTapping = tapping.trim().toLowerCase();
    if (!cleanTapping || !entryDate) return null;
    const master = tappingMasterMap.get(cleanTapping);
    const daysNum = master?.parentName ? parseInt(String(master.parentName).replace(/\D/g, ''), 10) : NaN;
    if (Number.isNaN(daysNum) || daysNum <= 0) return null;
    return {
      days: daysNum,
      nextIsoDate: shiftIsoDate(entryDate, daysNum)
    };
  }, [tapping, entryDate, tappingMasterMap]);

  const liveTrees = parseInt(noOfTrees, 10) || 0;
  const liveLatex = parseFloat(latex) || 0;

  const autoProductionIncentive = useMemo(() => {
    if (excludeProductionIncentive) {
      return {
        amount: 0,
        totalPoolAmount: 0,
        totalTrees: liveTrees,
        totalLatex: liveLatex,
        yieldPercent: 0,
        ruleApplied: null as 'D3' | 'D7' | null,
        siteCount: 0,
        tapperCount: 0,
        poolType: 'excluded' as const,
        excluded: true
      };
    }

    const previewId = editingRecord?.id || '__form_preview__';
    const cleanDate = (entryDate || '').trim().slice(0, 10);
    const sameDayEntries = cleanDate
      ? allDailyEntries.filter(
          r =>
            r.id !== editingRecord?.id &&
            (r.isoDate || '').trim().slice(0, 10) === cleanDate
        )
      : [];

    const activeFormExtras =
      !editingRecord && formExtraTappers.length > 0
        ? formExtraTappers
            .map((name, idx) => ({ idx, name: name.trim() }))
            .filter(x => x.name.length > 0)
            .map(x => ({
              id: `__form_extra_preview_${x.idx}__`,
              isoDate: entryDate,
              tapper: x.name,
              siteBlock: siteBlock.trim(),
              tapping,
              noOfTrees: liveTrees,
              latex: liveLatex,
              excludeProductionIncentive: false
            }))
        : [];

    const poolItems = [
      ...sameDayEntries.map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      })),
      {
        id: previewId,
        isoDate: entryDate,
        tapper,
        siteBlock: siteBlock.trim(),
        tapping,
        noOfTrees: liveTrees,
        latex: liveLatex,
        excludeProductionIncentive: false
      },
      ...activeFormExtras
    ];

    const allocations = calculateMultiSiteProductionIncentives(poolItems);
    const alloc = allocations.get(previewId);
    if (alloc) {
      return alloc;
    }

    const single = calculateProductionIncentive(tapping, liveLatex, liveTrees);
    return {
      amount: single.amount,
      totalPoolAmount: single.amount,
      totalTrees: liveTrees,
      totalLatex: liveLatex,
      yieldPercent: single.yieldPercent,
      ruleApplied: single.ruleApplied,
      siteCount: 1,
      tapperCount: tapper.trim() ? 1 : 0,
      poolType: 'single' as const,
      excluded: false
    };
  }, [
    excludeProductionIncentive,
    editingRecord,
    allDailyEntries,
    entryDate,
    siteBlock,
    tapper,
    formExtraTappers,
    tapping,
    liveTrees,
    liveLatex
  ]);

  useEffect(() => {
    if (excludeProductionIncentive) {
      setProductionIncentive('0');
      return;
    }
    if (!productionIncentiveManuallyEdited) {
      setProductionIncentive(String(autoProductionIncentive.amount));
    }
  }, [excludeProductionIncentive, autoProductionIncentive.amount, productionIncentiveManuallyEdited]);

  const handleSelectSite = (selectedName: string) => {
    setSiteBlock(selectedName);
    const siteRec = siteByNameMap.get(selectedName.trim().toLowerCase());
    if (!siteRec) {
      return;
    }

    setTapper(siteRec.tapper || '');
    setNoOfTrees(typeof siteRec.trees === 'number' && !Number.isNaN(siteRec.trees) ? String(siteRec.trees) : '');
    setTapping(siteRec.tapping || '');
    setTypeOfTapping(siteRec.typeOfTapping || '');
    setArea(siteRec.parentName || '');
    setScheme(siteRec.scheme || '');
    setDistrict(siteRec.districtName || '');
    setStateName(siteRec.stateName || '');
    setSupervisor(siteRec.supervisor || '');
    setSectorName(siteRec.sectorName || '');
    setAddress(siteRec.address || '');
    setPhoneNumber(siteRec.codeOrPhone || '');
    setFirstDayOfTapping(siteRec.firstDayOfTapping || '');
    setTappingChargePerTree(
      typeof siteRec.tappingChargePerTree === 'number' && !Number.isNaN(siteRec.tappingChargePerTree)
        ? String(siteRec.tappingChargePerTree)
        : ''
    );

    if (
      typeof siteRec.trees === 'number' &&
      siteRec.trees > 0 &&
      typeof siteRec.tappingChargePerTree === 'number' &&
      siteRec.tappingChargePerTree > 0
    ) {
      const calcSalary = Math.round(siteRec.trees * siteRec.tappingChargePerTree * 100) / 100;
      setSalary(String(calcSalary));
      setSalaryManuallyEdited(false);
    } else {
      setSalary('');
      setSalaryManuallyEdited(false);
    }
    setProductionIncentiveManuallyEdited(false);
    setExcludeProductionIncentive(false);
  };

  useEffect(() => {
    if (!initialPrefill) return;
    if (initialPrefill.date) {
      setSelectedDate(initialPrefill.date);
      setEntryDate(initialPrefill.date);
      setLogScope('date');
    }
    if (initialPrefill.siteBlock) {
      handleSelectSite(initialPrefill.siteBlock);
    }
    if (siteByNameMap.size > 0 || hasLoadedSheetSites) {
      onConsumePrefill?.();
    }
  }, [initialPrefill, siteByNameMap, hasLoadedSheetSites]);

  const handleTreesChange = (val: string) => {
    setNoOfTrees(val);
    setProductionIncentiveManuallyEdited(false);
    const charge = parseFloat(tappingChargePerTree);
    if (!salaryManuallyEdited && !Number.isNaN(charge) && charge > 0) {
      const treesCount = parseInt(val, 10) || 0;
      const calcSalary = Math.round(treesCount * charge * 100) / 100;
      setSalary(treesCount > 0 ? String(calcSalary) : '');
    }
  };

  const resetFormFields = (keepDate: string = selectedDate) => {
    setEditingRecord(null);
    setEntryDate(keepDate);
    setSiteBlock('');
    setTapper('');
    setFormExtraTappers([]);
    setNoOfTrees('');
    setLatex('');
    setScrap('0');
    setSalary('');
    setSalaryManuallyEdited(false);
    setIncentive('0');
    setProductionIncentive('0');
    setProductionIncentiveManuallyEdited(false);
    setExcludeProductionIncentive(false);
    setBata('0');
    setGroupTappingIncentive('0');
    setStandByTappingIncentive('0');
    setTapping('');
    setTypeOfTapping('');
    setArea('');
    setScheme('');
    setDistrict('');
    setStateName('');
    setSupervisor('');
    setSectorName('');
    setAddress('');
    setPhoneNumber('');
    setFirstDayOfTapping('');
    setTappingChargePerTree('');
    setRemark('');
  };

  const buildRecordFromForm = (existing?: DailyTappingEntryRecord | null): DailyTappingEntryRecord => {
    const cleanSite = siteBlock.trim();
    const siteMeta = siteByNameMap.get(cleanSite.toLowerCase());

    const treesNum = parseInt(noOfTrees, 10) || 0;
    const latexNum = parseFloat(latex) || 0;
    const scrapNum = parseFloat(scrap) || 0;
    const salaryNum = parseFloat(salary) || 0;
    const incentiveNum = parseFloat(incentive) || 0;
    const productionIncentiveNum = excludeProductionIncentive
      ? 0
      : parseFloat(productionIncentive) || 0;
    const bataNum = parseFloat(bata) || 0;
    const groupTappingIncentiveNum = parseFloat(groupTappingIncentive) || 0;
    const standByTappingIncentiveNum = parseFloat(standByTappingIncentive) || 0;
    const totalPayout =
      Math.round(
        (salaryNum +
          incentiveNum +
          productionIncentiveNum +
          bataNum +
          groupTappingIncentiveNum +
          standByTappingIncentiveNum) *
          100
      ) / 100;

    const parsedCharge = tappingChargePerTree.trim() !== '' && !Number.isNaN(Number(tappingChargePerTree))
      ? Number(tappingChargePerTree)
      : siteMeta?.tappingChargePerTree;

    return {
      id: existing?.id || `dte-${Date.now()}`,
      date: formatIsoToSheet1Date(entryDate),
      isoDate: entryDate,
      siteBlock: cleanSite,
      tapper: tapper.trim() || siteMeta?.tapper || '',
      noOfTrees: treesNum,
      latex: latexNum,
      scrap: scrapNum,
      salary: salaryNum,
      incentive: incentiveNum,
      productionIncentive: productionIncentiveNum,
      excludeProductionIncentive,
      bata: bataNum,
      groupTappingIncentive: groupTappingIncentiveNum,
      standByTappingIncentive: standByTappingIncentiveNum,
      totalPayout,
      tapping: tapping.trim() || siteMeta?.tapping || '',
      typeOfTapping: typeOfTapping.trim() || siteMeta?.typeOfTapping || '',
      scheme: scheme.trim() || siteMeta?.scheme || '',
      supervisor: supervisor.trim() || siteMeta?.supervisor || '',
      stateName: stateName.trim() || siteMeta?.stateName || '',
      district: district.trim() || siteMeta?.districtName || '',
      sectorName: sectorName.trim() || siteMeta?.sectorName || '',
      area: area.trim() || siteMeta?.parentName || '',
      address: address.trim() || siteMeta?.address || '',
      phoneNumber: phoneNumber.trim() || siteMeta?.codeOrPhone || '',
      firstDayOfTapping: firstDayOfTapping.trim() || siteMeta?.firstDayOfTapping || '',
      tappingChargePerTree: parsedCharge,
      remark: remark.trim(),
      createdAt: existing?.createdAt || new Date().toISOString()
    };
  };

  const computeRebalancedTapperEntries = (
    allRecords: DailyTappingEntryRecord[],
    affectedPairs: Array<{ isoDate: string; tapper?: string; siteBlock?: string }>,
    lockedIds: Set<string> = new Set()
  ): DailyTappingEntryRecord[] => {
    const normDate = (d: string) => {
      const s = String(d || '').trim();
      return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
    };
    const normKey = (v: string) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();

    const affectedDates = new Set<string>();
    const tapperKeys = new Set<string>();
    const siteKeys = new Set<string>();
    affectedPairs.forEach(p => {
      const d = normDate(p.isoDate);
      if (!d) return;
      affectedDates.add(d);
      const t = normKey(p.tapper || '');
      const s = normKey(p.siteBlock || '');
      if (t) tapperKeys.add(`${d}__${t}`);
      if (s) siteKeys.add(`${d}__${s}`);
    });
    if (tapperKeys.size === 0 && siteKeys.size === 0) return [];

    let expanded = true;
    while (expanded) {
      expanded = false;
      allRecords.forEach(r => {
        const d = normDate(r.isoDate);
        if (!d || !affectedDates.has(d)) return;
        const t = normKey(r.tapper);
        const s = normKey(r.siteBlock);
        const dt = t ? `${d}__${t}` : '';
        const ds = s ? `${d}__${s}` : '';
        if ((dt && tapperKeys.has(dt)) || (ds && siteKeys.has(ds))) {
          if (dt && !tapperKeys.has(dt)) {
            tapperKeys.add(dt);
            expanded = true;
          }
          if (ds && !siteKeys.has(ds)) {
            siteKeys.add(ds);
            expanded = true;
          }
        }
      });
    }

    const candidates = allRecords.filter(r => {
      if (lockedIds.has(r.id)) return false;
      const d = normDate(r.isoDate);
      if (!d || !affectedDates.has(d)) return false;
      const t = normKey(r.tapper);
      const s = normKey(r.siteBlock);
      return (t && tapperKeys.has(`${d}__${t}`)) || (s && siteKeys.has(`${d}__${s}`));
    });
    if (candidates.length === 0) return [];

    const allocations = calculateMultiSiteProductionIncentives(
      candidates.map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      }))
    );

    const changed: DailyTappingEntryRecord[] = [];
    candidates.forEach(r => {
      const alloc = allocations.get(r.id);
      if (!alloc) return;
      if (!r.excludeProductionIncentive && !alloc.ruleApplied) return;
      const nextProd = r.excludeProductionIncentive ? 0 : alloc.amount;
      const prevProd = Number(r.productionIncentive) || 0;
      const nextTotal =
        Math.round(
          ((Number(r.salary) || 0) +
            (Number(r.incentive) || 0) +
            nextProd +
            (Number(r.bata) || 0) +
            (Number(r.groupTappingIncentive) || 0) +
            (Number(r.standByTappingIncentive) || 0)) *
            100
        ) / 100;
      if (
        Math.abs(nextProd - prevProd) > 0.001 ||
        Math.abs(nextTotal - (Number(r.totalPayout) || 0)) > 0.001
      ) {
        changed.push({
          ...r,
          productionIncentive: nextProd,
          totalPayout: nextTotal
        });
      }
    });
    return changed;
  };

  const executeUpdateEntry = async (updated: DailyTappingEntryRecord) => {
    const previous = allDailyEntries.find(r => r.id === updated.id);
    const allAfterUpdate = allDailyEntries.some(r => r.id === updated.id)
      ? allDailyEntries.map(r => (r.id === updated.id ? updated : r))
      : [updated, ...allDailyEntries];

    const lockedIds = new Set<string>();
    if (
      (editingRecord?.id === updated.id && productionIncentiveManuallyEdited && !updated.excludeProductionIncentive) ||
      (quickEditDraft?.sourceRecord.id === updated.id && quickEditDraft.productionIncentiveManuallyEdited && !updated.excludeProductionIncentive)
    ) {
      lockedIds.add(updated.id);
    }

    const rebalanced = computeRebalancedTapperEntries(
      allAfterUpdate,
      [
        { isoDate: updated.isoDate, tapper: updated.tapper, siteBlock: updated.siteBlock },
        ...(previous
          ? [{ isoDate: previous.isoDate, tapper: previous.tapper, siteBlock: previous.siteBlock }]
          : [])
      ],
      lockedIds
    );

    const updatedMap = new Map<string, DailyTappingEntryRecord>([[updated.id, updated]]);
    rebalanced.forEach(r => updatedMap.set(r.id, r));
    const recordsToSync = Array.from(updatedMap.values());
    const finalUpdated = updatedMap.get(updated.id) || updated;

    const existingLocalIds = new Set(localEntries.map(r => r.id));
    const mergedLocal = localEntries.map(r => updatedMap.get(r.id) || r);
    const missingFromLocal = recordsToSync.filter(r => !existingLocalIds.has(r.id));
    const nextLocal = [...missingFromLocal, ...mergedLocal];

    const nextStore: DataEntryStore = {
      ...store,
      dailyTappingEntries: nextLocal
    };

    setGoogleSheetEntries(prev => prev.map(r => updatedMap.get(r.id) || r));
    setSelectedDate(finalUpdated.isoDate);
    resetFormFields(finalUpdated.isoDate);
    setQuickEditId(null);
    setQuickEditDraft(null);

    setIsBusy(true);
    try {
      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));
      if (accessToken) {
        const sheetPromise =
          recordsToSync.length > 1
            ? batchUpdateDailyTappingEntriesInGoogleSheet(accessToken, recordsToSync, spreadsheetId)
            : updateDailyTappingEntryInGoogleSheet(accessToken, finalUpdated, spreadsheetId);
        await Promise.all([storePromise, sheetPromise]);
        void markAppsScriptSyncedIds(recordsToSync.map(r => r.id));
        setBannerTone('success');
        setBanner(
          recordsToSync.length > 1
            ? `DATA SAVED (updated entry + ${recordsToSync.length - 1} same-day tapper ${
                recordsToSync.length - 1 === 1 ? 'site' : 'sites'
              } production incentive split).`
            : 'DATA SAVED'
        );
      } else {
        const sheetPromise =
          recordsToSync.length > 1
            ? syncBatchWithAppsScript('dailyTappingEntry', recordsToSync, 'update')
            : syncWithAppsScript({
                action: 'update',
                sheet: 'dailyTappingEntry',
                record: finalUpdated
              });
        const [, scriptRes] = await Promise.all([storePromise, sheetPromise]);
        if (scriptRes.success) {
          setBannerTone('success');
          setBanner(
            recordsToSync.length > 1
              ? `DATA SAVED (updated entry + ${recordsToSync.length - 1} same-day tapper ${
                  recordsToSync.length - 1 === 1 ? 'site' : 'sites'
                } production incentive split).`
              : 'DATA SAVED'
          );
        } else {
          setBannerTone('warn');
          setBanner(
            'Updated locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to update the Daily Tapping Entry sheet.'
          );
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBannerTone('warn');
      setBanner(`Updated locally. Google Sheet error: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  const executeBulkUpdateEntries = async (recordsToSave: DailyTappingEntryRecord[]) => {
    if (recordsToSave.length === 0) return;

    const updatedMap = new Map<string, DailyTappingEntryRecord>();
    recordsToSave.forEach(r => updatedMap.set(r.id, r));

    const existingIds = new Set(localEntries.map(r => r.id));
    const mergedLocal = localEntries.map(r => updatedMap.get(r.id) || r);
    const missingFromLocal = recordsToSave.filter(r => !existingIds.has(r.id));
    const nextLocal = [...missingFromLocal, ...mergedLocal];

    const nextStore: DataEntryStore = {
      ...store,
      dailyTappingEntries: nextLocal
    };

    setIsBulkQuickEditing(false);
    setBulkQuickDrafts({});
    setQuickEditId(null);
    setQuickEditDraft(null);

    setIsBusy(true);
    try {
      setGoogleSheetEntries(prev => prev.map(r => updatedMap.get(r.id) || r));
      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));

      if (accessToken) {
        await Promise.all([
          storePromise,
          batchUpdateDailyTappingEntriesInGoogleSheet(accessToken, recordsToSave, spreadsheetId)
        ]);
        void markAppsScriptSyncedIds(recordsToSave.map(r => r.id));
        setBannerTone('success');
        setBanner(
          `DATA SAVED (${recordsToSave.length} ${
            recordsToSave.length === 1 ? 'entry' : 'entries'
          } updated in Daily Tapping Entry sheet).`
        );
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncBatchWithAppsScript('dailyTappingEntry', recordsToSave, 'update')
        ]);
        if (scriptRes.success) {
          setBannerTone('success');
          setBanner(
            `DATA SAVED (${recordsToSave.length} ${
              recordsToSave.length === 1 ? 'entry' : 'entries'
            } updated in Daily Tapping Entry sheet).`
          );
        } else {
          setBannerTone('warn');
          setBanner(
            `Saved ${recordsToSave.length} ${
              recordsToSave.length === 1 ? 'entry' : 'entries'
            } locally. ${
              scriptRes.message || 'Sign in with Google or configure Apps Script to update the Daily Tapping Entry sheet.'
            }`
          );
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBannerTone('warn');
      setBanner(`Saved ${recordsToSave.length} entries locally. Google Sheet error: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  const executeDeleteEntry = async (record: DailyTappingEntryRecord) => {
    setIsBusy(true);
    try {
      if (accessToken) {
        await deleteDailyTappingEntryFromGoogleSheet(accessToken, record.id, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'dailyTappingEntry',
          id: record.id
        }).catch(() => {});
      }

      const remainingAll = allDailyEntries.filter(r => r.id !== record.id);
      const rebalancedSiblings = computeRebalancedTapperEntries(remainingAll, [
        { isoDate: record.isoDate, tapper: record.tapper, siteBlock: record.siteBlock }
      ]);
      const siblingMap = new Map(rebalancedSiblings.map(r => [r.id, r]));
      const filteredLocal = localEntries.filter(r => r.id !== record.id).map(r => siblingMap.get(r.id) || r);
      const localIds = new Set(filteredLocal.map(r => r.id));
      const missingSiblings = rebalancedSiblings.filter(r => !localIds.has(r.id));
      const nextLocal = [...missingSiblings, ...filteredLocal];

      const nextStore: DataEntryStore = {
        ...store,
        dailyTappingEntries: nextLocal
      };
      setGoogleSheetEntries(prev =>
        prev.filter(r => r.id !== record.id).map(r => siblingMap.get(r.id) || r)
      );

      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));
      const siblingsPromise =
        rebalancedSiblings.length > 0
          ? accessToken
            ? batchUpdateDailyTappingEntriesInGoogleSheet(accessToken, rebalancedSiblings, spreadsheetId)
                .then(() => markAppsScriptSyncedIds(rebalancedSiblings.map(s => s.id)))
                .catch(() => {})
            : syncBatchWithAppsScript('dailyTappingEntry', rebalancedSiblings, 'update').catch(() => {})
          : Promise.resolve();

      await Promise.all([storePromise, siblingsPromise]);

      if (editingRecord?.id === record.id) {
        resetFormFields(selectedDate);
      }
      if (quickEditId === record.id) {
        setQuickEditId(null);
        setQuickEditDraft(null);
      }
      setBannerTone('success');
      setBanner(
        rebalancedSiblings.length > 0
          ? `Deleted "${record.siteBlock}" and rebalanced production incentive for ${rebalancedSiblings.length} remaining ${
              rebalancedSiblings.length === 1 ? 'site' : 'sites'
            }.`
          : `Deleted Daily Tapping Entry for "${record.siteBlock}".`
      );
    } finally {
      setIsBusy(false);
    }
  };

  const executeSyncEntriesToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncDailyTappingEntriesToGoogleSheet(
        token,
        localEntries,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      setGoogleSheetEntries(allRecords);
      setBannerTone('success');
      setBanner(
        pushedCount > 0
          ? `DATA SAVED (${pushedCount} Daily Tapping ${pushedCount === 1 ? 'entry' : 'entries'} synced to "${sheetTitle}").`
          : `Synced with "${sheetTitle}" (${allRecords.length} entries loaded).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBannerTone('warn');
      setBanner(`Google Sheet sync error: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSyncClick = async () => {
    if (accessToken) {
      setConfirmDialog({
        action: 'sync',
        title: 'Sync Daily Tapping Entry Sheet',
        description: `Push any unsynced local Daily Tapping entries to the "Daily Tapping Entry" page in Google Sheet and refresh live records?`,
        confirmLabel: 'Sync Now',
        tone: 'primary'
      });
      return;
    }
    try {
      const result = await googleSignIn();
      setAccessToken(result.accessToken);
      await refreshFromGoogleSheets(result.accessToken);
      await executeSyncEntriesToGoogleSheet(result.accessToken);
    } catch (err: any) {
      setBannerTone('warn');
      setBanner(err?.message || 'Google Sign-In failed.');
    }
  };

  const executeCreateExtraTapperCopies = async (
    copies: DailyTappingEntryRecord[],
    lockedIds: Set<string> = new Set()
  ) => {
    if (copies.length === 0) return;

    const combinedForPool = [...copies, ...allDailyEntries];
    const rebalanced = computeRebalancedTapperEntries(
      combinedForPool,
      copies.map(c => ({ isoDate: c.isoDate, tapper: c.tapper, siteBlock: c.siteBlock })),
      lockedIds
    );
    const rebalancedMap = new Map(rebalanced.map(r => [r.id, r]));
    const finalCopies = copies.map(c => rebalancedMap.get(c.id) || c);
    const copyIdSet = new Set(finalCopies.map(c => c.id));
    const changedSiblings = rebalanced.filter(r => !copyIdSet.has(r.id));
    const changedSiblingMap = new Map(changedSiblings.map(r => [r.id, r]));

    const updatedExistingLocal = localEntries.map(r => changedSiblingMap.get(r.id) || r);
    const existingLocalIds = new Set(updatedExistingLocal.map(r => r.id));
    const missingSiblings = changedSiblings.filter(r => !existingLocalIds.has(r.id));
    const nextLocal = [...finalCopies, ...missingSiblings, ...updatedExistingLocal];
    const nextStore: DataEntryStore = {
      ...store,
      dailyTappingEntries: nextLocal
    };

    setExtraTapperSource(null);
    setIsBusy(true);
    try {
      setGoogleSheetEntries(prev => [
        ...finalCopies,
        ...prev.filter(r => !copyIdSet.has(r.id)).map(r => changedSiblingMap.get(r.id) || r)
      ]);
      if (finalCopies[0]?.isoDate) {
        setSelectedDate(finalCopies[0].isoDate);
      }

      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));
      const recordsToSync = [...finalCopies, ...changedSiblings];

      if (accessToken) {
        await Promise.all([
          storePromise,
          batchUpdateDailyTappingEntriesInGoogleSheet(accessToken, recordsToSync, spreadsheetId)
        ]);
        void markAppsScriptSyncedIds(recordsToSync.map(r => r.id));
        setBannerTone('success');
        setBanner(
          `DATA SAVED (${finalCopies.length} extra tapper ${
            finalCopies.length === 1 ? 'copy' : 'copies'
          } added for "${finalCopies[0].siteBlock}"${
            changedSiblings.length > 0
              ? ` & rebalanced ${changedSiblings.length} same-day ${
                  changedSiblings.length === 1 ? 'site' : 'sites'
                }`
              : ''
          } in Daily Tapping Entry sheet).`
        );
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncBatchWithAppsScript('dailyTappingEntry', recordsToSync, 'append')
        ]);
        if (scriptRes.success) {
          setBannerTone('success');
          setBanner(
            `DATA SAVED (${finalCopies.length} extra tapper ${
              finalCopies.length === 1 ? 'copy' : 'copies'
            } added for "${finalCopies[0].siteBlock}"${
              changedSiblings.length > 0
                ? ` & rebalanced ${changedSiblings.length} same-day ${
                    changedSiblings.length === 1 ? 'site' : 'sites'
                  }`
                : ''
            } in Daily Tapping Entry sheet).`
          );
        } else {
          setBannerTone('warn');
          setBanner(
            `Saved ${finalCopies.length} extra tapper ${
              finalCopies.length === 1 ? 'copy' : 'copies'
            } locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Daily Tapping Entry sheet.`
          );
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBannerTone('warn');
      setBanner(`Saved extra tapper copy locally. Google Sheet error: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryDate || !siteBlock.trim() || !tapper.trim()) return;

    const built = buildRecordFromForm(editingRecord);

    if (editingRecord) {
      setConfirmDialog({
        action: 'update',
        title: 'Update Daily Tapping Entry',
        description: `Save changes to "${built.siteBlock}" (${built.tapper} · ${formatDDMMYY(built.isoDate)}) in the "Daily Tapping Entry" page of Google Sheet?`,
        confirmLabel: 'Save Changes',
        tone: 'primary',
        record: built
      });
      return;
    }

    const extraCopies: DailyTappingEntryRecord[] = formExtraTappers
      .map(t => t.trim())
      .filter(Boolean)
      .map((extraTapperName, idx) => ({
        ...built,
        id: `dte-${Date.now()}-et-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        tapper: extraTapperName
      }));

    const createdRaw = [built, ...extraCopies];
    const combinedForPool = [...createdRaw, ...allDailyEntries];
    const lockedIds = new Set<string>();
    if (productionIncentiveManuallyEdited && !built.excludeProductionIncentive) {
      lockedIds.add(built.id);
    }
    const rebalanced = computeRebalancedTapperEntries(
      combinedForPool,
      createdRaw.map(r => ({ isoDate: r.isoDate, tapper: r.tapper, siteBlock: r.siteBlock })),
      lockedIds
    );
    const rebalancedMap = new Map(rebalanced.map(r => [r.id, r]));
    const recordsToCreate = createdRaw.map(r => rebalancedMap.get(r.id) || r);
    const createdIds = new Set(recordsToCreate.map(r => r.id));
    const changedSiblings = rebalanced.filter(r => !createdIds.has(r.id));
    const changedSiblingMap = new Map(changedSiblings.map(r => [r.id, r]));

    const updatedExistingLocal = localEntries.map(r => changedSiblingMap.get(r.id) || r);
    const existingLocalIds = new Set(updatedExistingLocal.map(r => r.id));
    const missingChangedSiblings = changedSiblings.filter(r => !existingLocalIds.has(r.id));
    const nextLocal = [...recordsToCreate, ...missingChangedSiblings, ...updatedExistingLocal];
    const nextStore: DataEntryStore = {
      ...store,
      dailyTappingEntries: nextLocal
    };

    const primaryFinal = recordsToCreate[0];
    setSelectedDate(primaryFinal.isoDate);
    resetFormFields(primaryFinal.isoDate);

    setIsBusy(true);
    try {
      setGoogleSheetEntries(prev => {
        const updatedPrev = prev
          .filter(r => !createdIds.has(r.id))
          .map(r => changedSiblingMap.get(r.id) || r);
        return [...recordsToCreate, ...updatedPrev];
      });

      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));
      const recordsToSync = [...recordsToCreate, ...changedSiblings];

      if (accessToken) {
        const sheetPromise =
          changedSiblings.length > 0 || extraCopies.length > 0
            ? batchUpdateDailyTappingEntriesInGoogleSheet(accessToken, recordsToSync, spreadsheetId)
            : appendDailyTappingEntryToGoogleSheet(accessToken, primaryFinal, spreadsheetId);
        await Promise.all([storePromise, sheetPromise]);
        void markAppsScriptSyncedIds(recordsToSync.map(r => r.id));
        setBannerTone('success');
        if (changedSiblings.length > 0) {
          setBanner(
            `DATA SAVED (${recordsToCreate.length} ${
              recordsToCreate.length === 1 ? 'entry' : 'entries'
            } saved & production incentive split across ${changedSiblings.length + 1} same-day sites).`
          );
        } else {
          setBanner(
            extraCopies.length > 0
              ? `DATA SAVED (${recordsToCreate.length} entries saved: primary + ${extraCopies.length} extra tapper ${
                  extraCopies.length === 1 ? 'copy' : 'copies'
                }).`
              : 'DATA SAVED'
          );
        }
      } else {
        const sheetPromise =
          recordsToSync.length === 1
            ? syncWithAppsScript({
                action: 'append',
                sheet: 'dailyTappingEntry',
                record: primaryFinal
              })
            : syncBatchWithAppsScript('dailyTappingEntry', recordsToSync, 'append');
        const [, scriptRes] = await Promise.all([storePromise, sheetPromise]);
        if (scriptRes.success) {
          setBannerTone('success');
          if (changedSiblings.length > 0) {
            setBanner(
              `DATA SAVED (${recordsToCreate.length} ${
                recordsToCreate.length === 1 ? 'entry' : 'entries'
              } saved & production incentive split across ${changedSiblings.length + 1} same-day sites).`
            );
          } else {
            setBanner(
              extraCopies.length > 0
                ? `DATA SAVED (${recordsToCreate.length} entries saved: primary + ${extraCopies.length} extra tapper ${
                    extraCopies.length === 1 ? 'copy' : 'copies'
                  }).`
                : 'DATA SAVED'
            );
          }
        } else {
          setBannerTone('warn');
          setBanner(
            `Saved "${primaryFinal.siteBlock}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Daily Tapping Entry sheet.`
          );
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBannerTone('warn');
      setBanner(`Saved "${primaryFinal.siteBlock}" locally. Google Sheet error: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleEditClick = (rec: DailyTappingEntryRecord) => {
    const recIso = (rec.isoDate || selectedDate || '').trim().slice(0, 10);
    const sameDayPool = allDailyEntries
      .filter(r => (r.isoDate || '').trim().slice(0, 10) === recIso)
      .map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      }));
    const allocMap = calculateMultiSiteProductionIncentives(sameDayPool);
    const autoAmount = allocMap.get(rec.id)?.amount ?? 0;
    const storedProd = Number(rec.productionIncentive) || 0;
    const isCustomManualProd =
      !rec.excludeProductionIncentive &&
      storedProd > 0 &&
      Math.abs(storedProd - autoAmount) > 0.01;

    setEditingRecord(rec);
    setBanner(null);
    setEntryDate(rec.isoDate || selectedDate);
    setSiteBlock(rec.siteBlock || '');
    setTapper(rec.tapper || '');
    setNoOfTrees(String(rec.noOfTrees || 0));
    setLatex(String(rec.latex || 0));
    setScrap(String(rec.scrap || 0));
    setSalary(String(rec.salary || 0));
    setSalaryManuallyEdited(true);
    setIncentive(String(rec.incentive || 0));
    setProductionIncentive(String(rec.productionIncentive || 0));
    setProductionIncentiveManuallyEdited(isCustomManualProd);
    setExcludeProductionIncentive(Boolean(rec.excludeProductionIncentive));
    setBata(String(rec.bata || 0));
    setGroupTappingIncentive(String(rec.groupTappingIncentive || 0));
    setStandByTappingIncentive(String(rec.standByTappingIncentive || 0));
    setTapping(rec.tapping || '');
    setTypeOfTapping(rec.typeOfTapping || '');
    setArea(rec.area || '');
    setScheme(rec.scheme || '');
    setDistrict(rec.district || '');
    setStateName(rec.stateName || '');
    setSupervisor(rec.supervisor || '');
    setSectorName(rec.sectorName || '');
    setAddress(rec.address || '');
    setPhoneNumber(rec.phoneNumber || '');
    setFirstDayOfTapping(rec.firstDayOfTapping || '');
    setTappingChargePerTree(
      typeof rec.tappingChargePerTree === 'number' ? String(rec.tappingChargePerTree) : ''
    );
    setRemark(rec.remark || '');
    setQuickEditId(null);
    setQuickEditDraft(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSortColumn = (key: DailySortKey) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDesc =
        key === 'date' ||
        key === 'noOfTrees' ||
        key === 'latex' ||
        key === 'scrap' ||
        key === 'productionIncentive' ||
        key === 'incentivesAndBata' ||
        key === 'totalPayout';
      return { key, direction: defaultDesc ? 'desc' : 'asc' };
    });
  };

  const renderSortIcon = (key: DailySortKey) => {
    if (sortConfig.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const createQuickEditDraft = (rec: DailyTappingEntryRecord): DailyQuickEditDraft => ({
    sourceRecord: rec,
    isoDate: rec.isoDate || getTodayIso(),
    siteBlock: rec.siteBlock || '',
    tapper: rec.tapper || '',
    tapping: rec.tapping || '',
    typeOfTapping: rec.typeOfTapping || '',
    scheme: rec.scheme || '',
    area: rec.area || '',
    district: rec.district || '',
    stateName: rec.stateName || '',
    supervisor: rec.supervisor || '',
    noOfTrees: String(rec.noOfTrees || 0),
    latex: String(rec.latex || 0),
    scrap: String(rec.scrap || 0),
    salary: String(rec.salary || 0),
    salaryManuallyEdited: false,
    incentive: String(rec.incentive || 0),
    productionIncentive: String(rec.productionIncentive || 0),
    productionIncentiveManuallyEdited: false,
    excludeProductionIncentive: Boolean(rec.excludeProductionIncentive),
    bata: String(rec.bata || 0),
    groupTappingIncentive: String(rec.groupTappingIncentive || 0),
    standByTappingIncentive: String(rec.standByTappingIncentive || 0),
    remark: rec.remark || ''
  });

  const buildUpdatedRecordFromDraft = (draft: DailyQuickEditDraft): DailyTappingEntryRecord => {
    const cleanSite = draft.siteBlock.trim();
    const cleanTapper = draft.tapper.trim();
    const existing = draft.sourceRecord;
    const siteMeta = siteByNameMap.get(cleanSite.toLowerCase());
    const treesNum = parseInt(draft.noOfTrees, 10) || 0;
    const latexNum = parseFloat(draft.latex) || 0;
    const scrapNum = parseFloat(draft.scrap) || 0;
    const salaryNum = parseFloat(draft.salary) || 0;
    const incentiveNum = parseFloat(draft.incentive) || 0;
    const productionIncentiveNum = draft.excludeProductionIncentive
      ? 0
      : parseFloat(draft.productionIncentive) || 0;
    const bataNum = parseFloat(draft.bata) || 0;
    const groupTappingIncentiveNum = parseFloat(draft.groupTappingIncentive) || 0;
    const standByTappingIncentiveNum = parseFloat(draft.standByTappingIncentive) || 0;
    const totalPayout =
      Math.round(
        (salaryNum +
          incentiveNum +
          productionIncentiveNum +
          bataNum +
          groupTappingIncentiveNum +
          standByTappingIncentiveNum) *
          100
      ) / 100;

    return {
      ...existing,
      date: formatIsoToSheet1Date(draft.isoDate),
      isoDate: draft.isoDate,
      siteBlock: cleanSite,
      tapper: cleanTapper,
      noOfTrees: treesNum,
      latex: latexNum,
      scrap: scrapNum,
      salary: salaryNum,
      incentive: incentiveNum,
      productionIncentive: productionIncentiveNum,
      excludeProductionIncentive: draft.excludeProductionIncentive,
      bata: bataNum,
      groupTappingIncentive: groupTappingIncentiveNum,
      standByTappingIncentive: standByTappingIncentiveNum,
      totalPayout,
      tapping: draft.tapping.trim(),
      typeOfTapping: draft.typeOfTapping.trim(),
      scheme: draft.scheme.trim(),
      supervisor: draft.supervisor.trim() || siteMeta?.supervisor || existing.supervisor || '',
      stateName: draft.stateName.trim(),
      district: draft.district.trim(),
      sectorName: existing.sectorName || siteMeta?.sectorName || '',
      area: draft.area.trim(),
      address: existing.address || siteMeta?.address || '',
      phoneNumber: existing.phoneNumber || siteMeta?.codeOrPhone || '',
      firstDayOfTapping: existing.firstDayOfTapping || siteMeta?.firstDayOfTapping || '',
      tappingChargePerTree: existing.tappingChargePerTree ?? siteMeta?.tappingChargePerTree,
      remark: draft.remark.trim()
    };
  };

  const isDraftModified = (draft: DailyQuickEditDraft): boolean => {
    const s = draft.sourceRecord;
    return (
      (draft.isoDate || '') !== (s.isoDate || '') ||
      draft.siteBlock.trim() !== (s.siteBlock || '').trim() ||
      draft.tapper.trim() !== (s.tapper || '').trim() ||
      draft.tapping.trim() !== (s.tapping || '').trim() ||
      draft.typeOfTapping.trim() !== (s.typeOfTapping || '').trim() ||
      draft.scheme.trim() !== (s.scheme || '').trim() ||
      draft.area.trim() !== (s.area || '').trim() ||
      draft.district.trim() !== (s.district || '').trim() ||
      draft.stateName.trim() !== (s.stateName || '').trim() ||
      draft.supervisor.trim() !== (s.supervisor || '').trim() ||
      (parseInt(draft.noOfTrees, 10) || 0) !== (s.noOfTrees || 0) ||
      (parseFloat(draft.latex) || 0) !== (s.latex || 0) ||
      (parseFloat(draft.scrap) || 0) !== (s.scrap || 0) ||
      (parseFloat(draft.salary) || 0) !== (s.salary || 0) ||
      (parseFloat(draft.incentive) || 0) !== (s.incentive || 0) ||
      (parseFloat(draft.productionIncentive) || 0) !== (s.productionIncentive || 0) ||
      draft.excludeProductionIncentive !== Boolean(s.excludeProductionIncentive) ||
      (parseFloat(draft.bata) || 0) !== (s.bata || 0) ||
      (parseFloat(draft.groupTappingIncentive) || 0) !== (s.groupTappingIncentive || 0) ||
      (parseFloat(draft.standByTappingIncentive) || 0) !== (s.standByTappingIncentive || 0) ||
      draft.remark.trim() !== (s.remark || '').trim()
    );
  };

  const rebalanceDraftMapProductionIncentives = (
    draftMap: Record<string, DailyQuickEditDraft>
  ): Record<string, DailyQuickEditDraft> => {
    const entriesPool = allDailyEntries.map(r => {
      const d = draftMap[r.id];
      if (!d) {
        return {
          id: r.id,
          isoDate: r.isoDate,
          tapper: r.tapper,
          siteBlock: r.siteBlock,
          tapping: r.tapping,
          noOfTrees: r.noOfTrees || 0,
          latex: r.latex || 0,
          excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
        };
      }
      return {
        id: r.id,
        isoDate: d.isoDate,
        tapper: d.tapper,
        siteBlock: d.siteBlock,
        tapping: d.tapping,
        noOfTrees: parseInt(d.noOfTrees, 10) || 0,
        latex: parseFloat(d.latex) || 0,
        excludeProductionIncentive: d.excludeProductionIncentive
      };
    });

    const allocations = calculateMultiSiteProductionIncentives(entriesPool);
    const nextMap: Record<string, DailyQuickEditDraft> = {};
    Object.entries(draftMap).forEach(([rowId, d]) => {
      if (d.excludeProductionIncentive) {
        nextMap[rowId] = { ...d, productionIncentive: '0' };
        return;
      }
      if (d.productionIncentiveManuallyEdited) {
        nextMap[rowId] = d;
        return;
      }
      const alloc = allocations.get(rowId);
      if (alloc && alloc.ruleApplied) {
        nextMap[rowId] = { ...d, productionIncentive: String(alloc.amount) };
      } else {
        nextMap[rowId] = d;
      }
    });
    return nextMap;
  };

  const computeSingleDraftPooledProdInc = (draft: DailyQuickEditDraft): string => {
    if (draft.excludeProductionIncentive) return '0';
    if (draft.productionIncentiveManuallyEdited) return draft.productionIncentive;
    const rowId = draft.sourceRecord.id;
    const cleanDate = (draft.isoDate || '').trim().slice(0, 10);
    const others = cleanDate
      ? allDailyEntries.filter(
          r => r.id !== rowId && (r.isoDate || '').trim().slice(0, 10) === cleanDate
        )
      : [];
    const allocations = calculateMultiSiteProductionIncentives([
      ...others.map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      })),
      {
        id: rowId,
        isoDate: draft.isoDate,
        tapper: draft.tapper,
        siteBlock: draft.siteBlock,
        tapping: draft.tapping,
        noOfTrees: parseInt(draft.noOfTrees, 10) || 0,
        latex: parseFloat(draft.latex) || 0,
        excludeProductionIncentive: false
      }
    ]);
    const alloc = allocations.get(rowId);
    return alloc ? String(alloc.amount) : draft.productionIncentive;
  };

  const applyDraftSiteChange = (
    prev: DailyQuickEditDraft,
    selectedName: string,
    useSinglePooling: boolean = false
  ): DailyQuickEditDraft => {
    const siteMeta = siteByNameMap.get(selectedName.trim().toLowerCase());
    const nextTrees =
      siteMeta && typeof siteMeta.trees === 'number' && !Number.isNaN(siteMeta.trees)
        ? String(siteMeta.trees)
        : prev.noOfTrees;
    const nextTapping = siteMeta?.tapping || prev.tapping;
    let nextSalary = prev.salary;
    if (
      siteMeta &&
      typeof siteMeta.trees === 'number' &&
      siteMeta.trees > 0 &&
      typeof siteMeta.tappingChargePerTree === 'number' &&
      siteMeta.tappingChargePerTree > 0
    ) {
      nextSalary = String(Math.round(siteMeta.trees * siteMeta.tappingChargePerTree * 100) / 100);
    }

    const updatedDraft: DailyQuickEditDraft = {
      ...prev,
      siteBlock: selectedName,
      tapper: siteMeta?.tapper || prev.tapper,
      noOfTrees: nextTrees,
      tapping: nextTapping,
      typeOfTapping: siteMeta?.typeOfTapping || prev.typeOfTapping,
      scheme: siteMeta?.scheme || prev.scheme,
      area: siteMeta?.parentName || prev.area,
      district: siteMeta?.districtName || prev.district,
      stateName: siteMeta?.stateName || prev.stateName,
      supervisor: siteMeta?.supervisor || prev.supervisor,
      salary: nextSalary,
      salaryManuallyEdited: false,
      productionIncentiveManuallyEdited: false
    };

    if (useSinglePooling) {
      updatedDraft.productionIncentive = computeSingleDraftPooledProdInc(updatedDraft);
    }
    return updatedDraft;
  };

  const applyDraftRecalcField = (
    prev: DailyQuickEditDraft,
    field: 'tapping' | 'noOfTrees' | 'latex' | 'tapper' | 'isoDate',
    value: string,
    useSinglePooling: boolean = false
  ): DailyQuickEditDraft => {
    const next: DailyQuickEditDraft = {
      ...prev,
      [field]: value,
      productionIncentiveManuallyEdited: false
    };
    const siteMeta = siteByNameMap.get(next.siteBlock.trim().toLowerCase());
    const charge =
      typeof prev.sourceRecord.tappingChargePerTree === 'number' &&
      prev.sourceRecord.tappingChargePerTree > 0
        ? prev.sourceRecord.tappingChargePerTree
        : siteMeta?.tappingChargePerTree;

    if (
      field === 'noOfTrees' &&
      !prev.salaryManuallyEdited &&
      typeof charge === 'number' &&
      charge > 0
    ) {
      const treesNum = parseInt(value, 10) || 0;
      next.salary = String(Math.round(treesNum * charge * 100) / 100);
    }

    if (useSinglePooling) {
      next.productionIncentive = computeSingleDraftPooledProdInc(next);
    }
    return next;
  };

  const startQuickEdit = (rec: DailyTappingEntryRecord) => {
    setBanner(null);
    setIsBulkQuickEditing(false);
    setBulkQuickDrafts({});
    setQuickEditId(rec.id);
    setQuickEditDraft(createQuickEditDraft(rec));
  };

  const cancelQuickEdit = () => {
    setQuickEditId(null);
    setQuickEditDraft(null);
  };

  const updateQuickEditDraft = (
    updater: (prev: DailyQuickEditDraft) => DailyQuickEditDraft
  ) => {
    setQuickEditDraft(prev => (prev ? updater(prev) : null));
  };

  const handleSaveQuickEdit = () => {
    if (!quickEditDraft) return;
    const cleanSite = quickEditDraft.siteBlock.trim();
    const cleanTapper = quickEditDraft.tapper.trim();
    if (!quickEditDraft.isoDate) {
      setBannerTone('warn');
      setBanner('Please choose a valid Date in Quick Edit.');
      return;
    }
    if (!cleanSite) {
      setBannerTone('warn');
      setBanner('Please choose a Site // Block in Quick Edit.');
      return;
    }
    if (!cleanTapper) {
      setBannerTone('warn');
      setBanner('Please enter a Tapper Name in Quick Edit.');
      return;
    }

    const updatedRecord = buildUpdatedRecordFromDraft(quickEditDraft);

    setConfirmDialog({
      action: 'update',
      title: 'Save Quick Edit Entry',
      description: `Update "${updatedRecord.siteBlock}" (${updatedRecord.tapper} · ${formatDDMMYY(updatedRecord.isoDate)}) in local records and the "Daily Tapping Entry" page in Google Sheet?`,
      confirmLabel: 'Save Quick Edit',
      tone: 'primary',
      record: updatedRecord
    });
  };

  const cancelBulkQuickEdit = () => {
    setIsBulkQuickEditing(false);
    setBulkQuickDrafts({});
  };

  const updateBulkQuickDraft = (
    rowId: string,
    updater: (prev: DailyQuickEditDraft) => DailyQuickEditDraft,
    rebalanceProd: boolean = false
  ) => {
    setBulkQuickDrafts(prev => {
      const current = prev[rowId];
      if (!current) return prev;
      const nextMap = { ...prev, [rowId]: updater(current) };
      return rebalanceProd ? rebalanceDraftMapProductionIncentives(nextMap) : nextMap;
    });
  };

  const dirtyBulkDrafts = useMemo(() => {
    if (!isBulkQuickEditing) return [];
    return Object.values(bulkQuickDrafts).filter(isDraftModified);
  }, [isBulkQuickEditing, bulkQuickDrafts]);

  const handleSaveBulkQuickEdit = () => {
    if (dirtyBulkDrafts.length === 0) {
      setBannerTone('warn');
      setBanner('No changes detected yet. Edit any row field and then click Bulk Quick Edit Save.');
      return;
    }

    for (const draft of dirtyBulkDrafts) {
      if (!draft.isoDate) {
        setBannerTone('warn');
        setBanner(`Please choose a valid Date for "${draft.siteBlock || draft.sourceRecord.siteBlock}".`);
        return;
      }
      if (!draft.siteBlock.trim()) {
        setBannerTone('warn');
        setBanner('Please select a Site // Block for every modified row.');
        return;
      }
      if (!draft.tapper.trim()) {
        setBannerTone('warn');
        setBanner(`Please select a Tapper Name for "${draft.siteBlock}".`);
        return;
      }
    }

    const editedRecords = dirtyBulkDrafts.map(buildUpdatedRecordFromDraft);
    const editedMap = new Map(editedRecords.map(r => [r.id, r]));
    const lockedIds = new Set(
      dirtyBulkDrafts
        .filter(d => d.productionIncentiveManuallyEdited && !d.excludeProductionIncentive)
        .map(d => d.sourceRecord.id)
    );
    const allAfterEdits = allDailyEntries.map(r => editedMap.get(r.id) || r);
    const affectedPairs = dirtyBulkDrafts.flatMap(d => [
      { isoDate: d.isoDate, tapper: d.tapper, siteBlock: d.siteBlock },
      { isoDate: d.sourceRecord.isoDate, tapper: d.sourceRecord.tapper, siteBlock: d.sourceRecord.siteBlock }
    ]);
    const rebalanced = computeRebalancedTapperEntries(allAfterEdits, affectedPairs, lockedIds);
    rebalanced.forEach(r => editedMap.set(r.id, r));
    const recordsToSave = Array.from(editedMap.values());

    setConfirmDialog({
      action: 'bulk_update',
      title: 'Bulk Quick Edit Save',
      description: `Save ${recordsToSave.length} modified ${
        recordsToSave.length === 1 ? 'entry' : 'entries'
      } (${recordsToSave
        .slice(0, 4)
        .map(r => r.siteBlock)
        .join(', ')}${recordsToSave.length > 4 ? ` +${recordsToSave.length - 4} more` : ''}) to local records and the "Daily Tapping Entry" page in Google Sheet?`,
      confirmLabel: `Save ${recordsToSave.length} ${recordsToSave.length === 1 ? 'Change' : 'Changes'}`,
      tone: 'primary',
      records: recordsToSave
    });
  };

  const handleRecalculateDisplayedProdIncentives = () => {
    if (displayedRows.length === 0) return;
    const affectedPairs = displayedRows.map(r => ({
      isoDate: r.isoDate,
      tapper: r.tapper,
      siteBlock: r.siteBlock
    }));
    const changed = computeRebalancedTapperEntries(allDailyEntries, affectedPairs);
    if (changed.length === 0) {
      setBannerTone('success');
      setBanner('Production incentives are already balanced across all same-day site & tapper pools.');
      return;
    }
    setConfirmDialog({
      action: 'bulk_update',
      title: 'Recalculate Same-Day Pooled Production Incentives',
      description: `Update ${changed.length} ${
        changed.length === 1 ? 'entry' : 'entries'
      } using combined same-day site & tapper trees & latex divided proportionally by latex?`,
      confirmLabel: `Apply & Save (${changed.length})`,
      tone: 'primary',
      records: changed
    });
  };

  // Daily summary metrics for selectedDate
  const dateRecords = useMemo(() => {
    return allDailyEntries.filter(r => r.isoDate === selectedDate);
  }, [allDailyEntries, selectedDate]);

  const dailySummary = useMemo(() => {
    let totalTrees = 0;
    let totalLatex = 0;
    let totalScrap = 0;
    let totalPayout = 0;

    dateRecords.forEach(r => {
      totalTrees += r.noOfTrees || 0;
      totalLatex += r.latex || 0;
      totalScrap += r.scrap || 0;
      totalPayout +=
        r.totalPayout ||
        (r.salary || 0) +
          (r.incentive || 0) +
          (r.productionIncentive || 0) +
          (r.bata || 0) +
          (r.groupTappingIncentive || 0) +
          (r.standByTappingIncentive || 0);
    });

    return {
      count: dateRecords.length,
      totalTrees,
      totalLatex,
      totalScrap,
      totalProduction: totalLatex + totalScrap,
      totalPayout
    };
  }, [dateRecords]);

  // Visible rows in log table (filtered + sorted by any column heading)
  const displayedRows = useMemo(() => {
    const base = logScope === 'date' ? dateRecords : allDailyEntries.slice(0, 100);
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? [...base]
      : base.filter(
          r =>
            (r.siteBlock || '').toLowerCase().includes(q) ||
            (r.tapper || '').toLowerCase().includes(q) ||
            (r.area || '').toLowerCase().includes(q) ||
            (r.scheme || '').toLowerCase().includes(q) ||
            (r.district || '').toLowerCase().includes(q) ||
            (r.stateName || '').toLowerCase().includes(q) ||
            (r.tapping || '').toLowerCase().includes(q) ||
            (r.typeOfTapping || '').toLowerCase().includes(q) ||
            (r.isoDate || '').toLowerCase().includes(q)
        );

    const getOtherIncentivesAndBata = (r: DailyTappingEntryRecord) =>
      (r.incentive || 0) +
      (r.bata || 0) +
      (r.groupTappingIncentive || 0) +
      (r.standByTappingIncentive || 0);

    const getRowProdIncentive = (r: DailyTappingEntryRecord) =>
      r.excludeProductionIncentive ? 0 : r.productionIncentive || 0;

    const getRowTotal = (r: DailyTappingEntryRecord) =>
      r.totalPayout || (r.salary || 0) + getRowProdIncentive(r) + getOtherIncentivesAndBata(r);

    const { key, direction } = sortConfig;
    const dir = direction === 'asc' ? 1 : -1;

    return filtered.sort((a, b) => {
      let cmp = 0;
      switch (key) {
        case 'date':
          cmp = (a.isoDate || a.date || '').localeCompare(b.isoDate || b.date || '');
          break;
        case 'siteBlock':
          cmp = (a.siteBlock || '').localeCompare(b.siteBlock || '', undefined, {
            sensitivity: 'base'
          });
          break;
        case 'tapper':
          cmp = (a.tapper || '').localeCompare(b.tapper || '', undefined, {
            sensitivity: 'base'
          });
          break;
        case 'tapping':
          cmp = [a.tapping, a.typeOfTapping]
            .filter(Boolean)
            .join(' ')
            .localeCompare([b.tapping, b.typeOfTapping].filter(Boolean).join(' '), undefined, {
              sensitivity: 'base'
            });
          break;
        case 'scheme':
          cmp = (a.scheme || '').localeCompare(b.scheme || '', undefined, {
            sensitivity: 'base'
          });
          break;
        case 'area':
          cmp = [a.area, a.district, a.stateName]
            .filter(Boolean)
            .join(' ')
            .localeCompare(
              [b.area, b.district, b.stateName].filter(Boolean).join(' '),
              undefined,
              { sensitivity: 'base' }
            );
          break;
        case 'noOfTrees':
          cmp = (a.noOfTrees || 0) - (b.noOfTrees || 0);
          break;
        case 'latex':
          cmp = (a.latex || 0) - (b.latex || 0);
          break;
        case 'scrap':
          cmp = (a.scrap || 0) - (b.scrap || 0);
          break;
        case 'productionIncentive':
          cmp = getRowProdIncentive(a) - getRowProdIncentive(b);
          break;
        case 'incentivesAndBata':
          cmp = getOtherIncentivesAndBata(a) - getOtherIncentivesAndBata(b);
          break;
        case 'totalPayout':
          cmp = getRowTotal(a) - getRowTotal(b);
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [logScope, dateRecords, allDailyEntries, searchQuery, sortConfig]);

  const pooledAllocationsById = useMemo(() => {
    return calculateMultiSiteProductionIncentives(
      allDailyEntries.map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      }))
    );
  }, [allDailyEntries]);

  const formExtraTapperPreviews = useMemo(() => {
    if (editingRecord || formExtraTappers.length === 0) return [];
    const activeExtras = formExtraTappers
      .map((name, idx) => ({ idx, name: name.trim() }))
      .filter(x => x.name.length > 0);
    if (activeExtras.length === 0) return [];

    const cleanFormSite = siteBlock.trim();
    const extraPreviewItems = activeExtras.map(x => ({
      id: `__form_extra_${x.idx}__`,
      isoDate: entryDate,
      tapper: x.name,
      siteBlock: cleanFormSite,
      tapping,
      noOfTrees: liveTrees,
      latex: liveLatex,
      excludeProductionIncentive: false
    }));

    const existingSameDay = allDailyEntries
      .filter(r => (r.isoDate || '').trim().slice(0, 10) === (entryDate || '').trim().slice(0, 10))
      .map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      }));

    const primaryItem =
      tapper.trim().length > 0 && !excludeProductionIncentive
        ? [
            {
              id: '__form_primary_preview__',
              isoDate: entryDate,
              tapper: tapper.trim(),
              siteBlock: cleanFormSite,
              tapping,
              noOfTrees: liveTrees,
              latex: liveLatex,
              excludeProductionIncentive: false
            }
          ]
        : [];

    const allocs = calculateMultiSiteProductionIncentives([
      ...existingSameDay,
      ...primaryItem,
      ...extraPreviewItems
    ]);

    return activeExtras.map(x => ({
      idx: x.idx,
      name: x.name,
      alloc: allocs.get(`__form_extra_${x.idx}__`)
    }));
  }, [
    editingRecord,
    formExtraTappers,
    entryDate,
    siteBlock,
    tapping,
    liveTrees,
    liveLatex,
    allDailyEntries,
    tapper,
    excludeProductionIncentive
  ]);

  const startBulkQuickEdit = () => {
    if (displayedRows.length === 0) return;
    setBanner(null);
    setQuickEditId(null);
    setQuickEditDraft(null);
    const initialDrafts: Record<string, DailyQuickEditDraft> = {};
    displayedRows.forEach(r => {
      initialDrafts[r.id] = createQuickEditDraft(r);
    });
    setBulkQuickDrafts(initialDrafts);
    setIsBulkQuickEditing(true);
  };

  const tableTotals = useMemo(() => {
    return displayedRows.reduce(
      (acc, r) => {
        const draft = isBulkQuickEditing ? bulkQuickDrafts[r.id] : undefined;
        if (draft) {
          const salaryVal = parseFloat(draft.salary) || 0;
          const prodIncVal = draft.excludeProductionIncentive
            ? 0
            : parseFloat(draft.productionIncentive) || 0;
          const otherAllowances =
            (parseFloat(draft.incentive) || 0) +
            (parseFloat(draft.bata) || 0) +
            (parseFloat(draft.groupTappingIncentive) || 0) +
            (parseFloat(draft.standByTappingIncentive) || 0);
          acc.trees += parseInt(draft.noOfTrees, 10) || 0;
          acc.latex += parseFloat(draft.latex) || 0;
          acc.scrap += parseFloat(draft.scrap) || 0;
          acc.salary += salaryVal;
          acc.productionIncentive += prodIncVal;
          acc.otherIncentivesAndBata += otherAllowances;
          acc.incentivesAndBata += prodIncVal + otherAllowances;
          acc.totalPayout += salaryVal + prodIncVal + otherAllowances;
          return acc;
        }
        const prodIncVal = r.excludeProductionIncentive ? 0 : r.productionIncentive || 0;
        const otherAllowances =
          (r.incentive || 0) +
          (r.bata || 0) +
          (r.groupTappingIncentive || 0) +
          (r.standByTappingIncentive || 0);
        acc.trees += r.noOfTrees || 0;
        acc.latex += r.latex || 0;
        acc.scrap += r.scrap || 0;
        acc.salary += r.salary || 0;
        acc.productionIncentive += prodIncVal;
        acc.otherIncentivesAndBata += otherAllowances;
        acc.incentivesAndBata += prodIncVal + otherAllowances;
        acc.totalPayout += r.totalPayout || (r.salary || 0) + prodIncVal + otherAllowances;
        return acc;
      },
      {
        trees: 0,
        latex: 0,
        scrap: 0,
        salary: 0,
        productionIncentive: 0,
        otherIncentivesAndBata: 0,
        incentivesAndBata: 0,
        totalPayout: 0
      }
    );
  }, [displayedRows, isBulkQuickEditing, bulkQuickDrafts]);

  const livePayout =
    (parseFloat(salary) || 0) +
    (parseFloat(incentive) || 0) +
    (excludeProductionIncentive ? 0 : parseFloat(productionIncentive) || 0) +
    (parseFloat(bata) || 0) +
    (parseFloat(groupTappingIncentive) || 0) +
    (parseFloat(standByTappingIncentive) || 0);
  const liveYieldPer100 = liveTrees > 0 ? ((liveLatex / liveTrees) * 100).toFixed(2) : '0.00';

  const handleDateNavigatorChange = (nextIso: string) => {
    if (!nextIso) return;
    setSelectedDate(nextIso);
    setLogScope('date');
    setQuickEditId(null);
    setQuickEditDraft(null);
    setIsBulkQuickEditing(false);
    setBulkQuickDrafts({});
    if (!editingRecord) {
      setEntryDate(nextIso);
    }
    void refreshDailyEntriesOnly();
  };

  const handleFormDateChange = (nextIso: string) => {
    setEntryDate(nextIso);
    if (nextIso && !editingRecord) {
      setSelectedDate(nextIso);
      setLogScope('date');
      setQuickEditId(null);
      setQuickEditDraft(null);
      setIsBulkQuickEditing(false);
      setBulkQuickDrafts({});
      void refreshDailyEntriesOnly();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Date Navigator */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
            <Droplets className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Daily Tapping Entry</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a Site // Block to fill site-wise details and save each record into the Daily Tapping Entry page of Google Sheets.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-slate-100 rounded-lg p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => handleDateNavigatorChange(shiftIsoDate(selectedDate, -1))}
              className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 px-2">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="date"
                value={selectedDate}
                onChange={e => e.target.value && handleDateNavigatorChange(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => handleDateNavigatorChange(shiftIsoDate(selectedDate, 1))}
              className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleDateNavigatorChange(getTodayIso())}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
          >
            Today
          </button>

          <button
            type="button"
            onClick={() => {
              void refreshFromGoogleSheets();
              if (onSyncSheet) void onSyncSheet();
            }}
            disabled={isLoadingSheetData || isSyncingSheet}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSheetData || isSyncingSheet ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
            <span>Refresh Site Data</span>
          </button>
        </div>
      </div>

      {/* Daily Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Entries on {formatDDMMYY(selectedDate)}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {dailySummary.count}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Daily tapping records</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Trees Tapped
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatNumber(dailySummary.totalTrees)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Selected day total</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Total Yield
          </p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {formatKg(dailySummary.totalProduction)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Latex {formatKg(dailySummary.totalLatex)} · Scrap {formatKg(dailySummary.totalScrap)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Total Payout
          </p>
          <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
            {formatCurrency(dailySummary.totalPayout)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Salary, incentives &amp; bata</p>
        </div>
      </div>

      {/* Main Daily Entry Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {editingRecord ? 'Edit Daily Tapping Entry' : 'New Daily Tapping Entry'}
            </h3>
            <p className="text-xs text-slate-500">
              Fields load from the Site page and save together with site-wise details into the Daily Tapping Entry sheet.
            </p>
          </div>
          {matchedSite && (
            <div className="text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-2 tabular-nums">
              {typeof matchedSite.tappingChargePerTree === 'number' && matchedSite.tappingChargePerTree > 0 && (
                <span>Rate: <strong className="text-slate-900">{formatCurrency(matchedSite.tappingChargePerTree)}/tree</strong></span>
              )}
              {matchedSite.firstDayOfTapping && (
                <span>· First Day: <strong className="text-slate-900">{formatDDMMYY(matchedSite.firstDayOfTapping)}</strong></span>
              )}
              {lastSiteEntry && (
                <span>· Last Tapped: <strong className="text-slate-900">{formatDDMMYY(lastSiteEntry)}</strong></span>
              )}
            </div>
          )}
        </div>

        {banner && (
          <div
            className={`px-4 py-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-3 ${
              bannerTone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            <span className="flex items-center gap-2 font-semibold">
              {bannerTone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{banner}</span>
            </span>
            <div className="flex items-center gap-2">
              {bannerTone === 'warn' && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleGoogleSyncClick}
                  className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold disabled:opacity-50"
                >
                  {accessToken ? 'Sync Daily Tapping Entry Now' : 'Sign in with Google & Save'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-current/70 hover:text-current"
                aria-label="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {editingRecord && (
          <div className="px-4 py-2.5 rounded-lg border border-blue-200 bg-blue-50 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              Editing entry for <strong>{editingRecord.siteBlock}</strong> ({editingRecord.tapper} · {formatDDMMYY(editingRecord.isoDate)})
            </span>
            <button
              type="button"
              onClick={() => resetFormFields(selectedDate)}
              className="px-2.5 py-1 rounded bg-white border border-blue-200 text-blue-700 hover:bg-blue-100 font-semibold"
            >
              Cancel Edit
            </button>
          </div>
        )}

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          {/* Row 1: Date, Site // Block, Tapper Name, No. of Trees */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Date</label>
              <input
                type="date"
                value={entryDate}
                onChange={e => handleFormDateChange(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Site // Block</label>
              <select
                value={siteBlock}
                onChange={e => handleSelectSite(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Site // Block</option>
                {siteBlock && !siteOptions.includes(siteBlock) && (
                  <option value={siteBlock}>{siteBlock}</option>
                )}
                {siteOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-slate-700">Tapper Name</label>
                {!editingRecord && (
                  <button
                    type="button"
                    onClick={() => setFormExtraTappers(prev => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>+ Extra Tapper</span>
                  </button>
                )}
              </div>
              <select
                value={tapper}
                onChange={e => {
                  setTapper(e.target.value);
                  setProductionIncentiveManuallyEdited(false);
                }}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Tapper Name</option>
                {tapper && !tapperOptions.includes(tapper) && (
                  <option value={tapper}>{tapper}</option>
                )}
                {tapperOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">No. of Trees</label>
              <input
                type="number"
                min="0"
                list="dte-site-trees-list"
                placeholder="Select or enter trees"
                value={noOfTrees}
                onChange={e => handleTreesChange(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
              <datalist id="dte-site-trees-list">
                {treeCountOptions.map(cnt => (
                  <option key={cnt} value={cnt} />
                ))}
              </datalist>
            </div>
          </div>

          {!editingRecord && formExtraTappers.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  Extra Tappers for {siteBlock || 'this site'} (Creates a copy in Daily Tapping Entry Sheet on save)
                </span>
                <button
                  type="button"
                  onClick={() => setFormExtraTappers(prev => [...prev, ''])}
                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Another</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {formExtraTappers.map((extraTapperVal, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <select
                      value={extraTapperVal}
                      onChange={e =>
                        setFormExtraTappers(prev =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      <option value="">Select Extra Tapper #{idx + 1}</option>
                      {tapperOptions.map(opt => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setFormExtraTappers(prev => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-500 hover:text-rose-600"
                      aria-label={`Remove extra tapper #${idx + 1}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {formExtraTapperPreviews.length > 0 && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                  <span className="font-semibold text-slate-700">Extra Tapper Prod. Inc. Preview:</span>
                  {formExtraTapperPreviews.map(item => (
                    <span key={item.idx}>
                      <strong>{item.name}</strong>:{' '}
                      {item.alloc?.ruleApplied
                        ? item.alloc.poolType === 'site'
                          ? `₹${item.alloc.amount} (Site pool ${item.alloc.tapperCount} tappers · Pool ₹${item.alloc.totalPoolAmount})`
                          : item.alloc.siteCount > 1
                          ? `₹${item.alloc.amount} (Pooled ${item.alloc.siteCount} sites · Pool ₹${item.alloc.totalPoolAmount})`
                          : `₹${item.alloc.amount} (${item.alloc.ruleApplied})`
                        : '₹0'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Row 2: Production & Wages */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Latex (Kg)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="0.0"
                value={latex}
                onChange={e => {
                  setLatex(e.target.value);
                  setProductionIncentiveManuallyEdited(false);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Scrap (Kg)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="0.0"
                value={scrap}
                onChange={e => setScrap(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Base Salary (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={salary}
                onChange={e => {
                  setSalary(e.target.value);
                  setSalaryManuallyEdited(true);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Incentive (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={incentive}
                onChange={e => setIncentive(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Row 2B: Incentives & Bata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-slate-700">Production Incentive (₹)</label>
                {!excludeProductionIncentive &&
                  productionIncentiveManuallyEdited &&
                  autoProductionIncentive.ruleApplied &&
                  String(autoProductionIncentive.amount) !== productionIncentive && (
                    <button
                      type="button"
                      onClick={() => {
                        setProductionIncentiveManuallyEdited(false);
                        setProductionIncentive(String(autoProductionIncentive.amount));
                      }}
                      className="text-[10px] font-semibold text-blue-600 hover:text-blue-800"
                    >
                      Use Auto (₹{autoProductionIncentive.amount})
                    </button>
                  )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                disabled={excludeProductionIncentive}
                value={excludeProductionIncentive ? '0' : productionIncentive}
                onChange={e => {
                  setProductionIncentive(e.target.value);
                  setProductionIncentiveManuallyEdited(true);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
              />
              <label className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={excludeProductionIncentive}
                  onChange={e => {
                    const checked = e.target.checked;
                    setExcludeProductionIncentive(checked);
                    setProductionIncentiveManuallyEdited(false);
                    if (checked) {
                      setProductionIncentive('0');
                    }
                  }}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Exclude Production Incentive</span>
              </label>
              {excludeProductionIncentive ? (
                <p className="text-[10px] text-amber-700">
                  Production incentive excluded for this entry (₹0).
                </p>
              ) : autoProductionIncentive.poolType === 'site' && autoProductionIncentive.ruleApplied ? (
                <p className="text-[10px] text-blue-700 tabular-nums">
                  {autoProductionIncentive.ruleApplied} site pool ({autoProductionIncentive.tapperCount} tappers ·{' '}
                  {formatNumber(autoProductionIncentive.totalTrees)} trees ·{' '}
                  {formatKg(autoProductionIncentive.totalLatex)} ·{' '}
                  {autoProductionIncentive.yieldPercent.toFixed(2)}%): Site Total ₹
                  {autoProductionIncentive.totalPoolAmount} → Tapper share ₹{autoProductionIncentive.amount}
                </p>
              ) : autoProductionIncentive.siteCount > 1 && autoProductionIncentive.ruleApplied ? (
                <p className="text-[10px] text-blue-700 tabular-nums">
                  {autoProductionIncentive.ruleApplied} combined ({autoProductionIncentive.siteCount} sites ·{' '}
                  {formatNumber(autoProductionIncentive.totalTrees)} trees ·{' '}
                  {formatKg(autoProductionIncentive.totalLatex)} ·{' '}
                  {autoProductionIncentive.yieldPercent.toFixed(2)}%): Total ₹
                  {autoProductionIncentive.totalPoolAmount} → Site share ₹{autoProductionIncentive.amount}
                </p>
              ) : (
                autoProductionIncentive.ruleApplied &&
                liveTrees > 0 && (
                  <p className="text-[10px] text-slate-500 tabular-nums">
                    {autoProductionIncentive.ruleApplied}: {autoProductionIncentive.yieldPercent.toFixed(1)}% of trees → Auto ₹{autoProductionIncentive.amount}
                  </p>
                )
              )}
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Bata (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={bata}
                onChange={e => setBata(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Group Tapping Incentive (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={groupTappingIncentive}
                onChange={e => setGroupTappingIncentive(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Stand By Tapping Incentive (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={standByTappingIncentive}
                onChange={e => setStandByTappingIncentive(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Row 3: Tapping, Type of Tapping, Scheme, Area, District, State */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Tapping</label>
              <select
                value={tapping}
                onChange={e => {
                  setTapping(e.target.value);
                  setProductionIncentiveManuallyEdited(false);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Tapping</option>
                {tapping && !tappingOptions.includes(tapping) && (
                  <option value={tapping}>{tapping}</option>
                )}
                {tappingOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Type of Tapping</label>
              <select
                value={typeOfTapping}
                onChange={e => setTypeOfTapping(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Type of Tapping</option>
                {typeOfTapping && !typeOfTappingOptions.includes(typeOfTapping) && (
                  <option value={typeOfTapping}>{typeOfTapping}</option>
                )}
                {typeOfTappingOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Scheme</label>
              <select
                value={scheme}
                onChange={e => setScheme(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Scheme</option>
                {scheme && !schemeOptions.includes(scheme) && (
                  <option value={scheme}>{scheme}</option>
                )}
                {schemeOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Area</label>
              <select
                value={area}
                onChange={e => setArea(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Area</option>
                {area && !areaOptions.includes(area) && (
                  <option value={area}>{area}</option>
                )}
                {areaOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">District</label>
              <select
                value={district}
                onChange={e => setDistrict(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select District</option>
                {district && !districtOptions.includes(district) && (
                  <option value={district}>{district}</option>
                )}
                {districtOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">State</label>
              <select
                value={stateName}
                onChange={e => setStateName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select State</option>
                {stateName && !stateOptions.includes(stateName) && (
                  <option value={stateName}>{stateName}</option>
                )}
                {stateOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 4: Additional Site-wise Fields + Remark */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Supervisor</label>
              <select
                value={supervisor}
                onChange={e => setSupervisor(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Supervisor</option>
                {supervisor && !supervisorOptions.includes(supervisor) && (
                  <option value={supervisor}>{supervisor}</option>
                )}
                {supervisorOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Sector</label>
              <input
                type="text"
                placeholder="Auto-filled from Site"
                value={sectorName}
                onChange={e => setSectorName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Phone Number</label>
              <input
                type="text"
                placeholder="Auto-filled from Site"
                value={phoneNumber}
                onChange={e => setPhoneNumber(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Remark</label>
              <input
                type="text"
                placeholder="Optional note"
                value={remark}
                onChange={e => setRemark(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {siteBlock && (address || firstDayOfTapping || tappingChargePerTree) && (
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-slate-800">Site-Wise Row Data:</span>
              {address && <span>Address: <strong className="text-slate-900">{address}</strong></span>}
              {firstDayOfTapping && (
                <span>First Day of Tapping: <strong className="text-slate-900">{formatDDMMYY(firstDayOfTapping)}</strong></span>
              )}
              {tappingChargePerTree && (
                <span>Charges/Tree: <strong className="text-slate-900">{formatCurrency(Number(tappingChargePerTree) || 0)}</strong></span>
              )}
            </div>
          )}

          {/* Live Metrics & Submit Footer */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3 tabular-nums">
              <span>
                Total Payout: <strong className="text-slate-900">{formatCurrency(livePayout)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Yield / 100 Trees: <strong className="text-slate-900">{liveYieldPer100} Kg</strong>
              </span>
              {nextTappingInfo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Next Tapping Due: <strong className="text-blue-700">{formatDDMMYY(nextTappingInfo.nextIsoDate)}</strong> (every {nextTappingInfo.days} {nextTappingInfo.days === 1 ? 'day' : 'days'})
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => resetFormFields(selectedDate)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {editingRecord ? 'Cancel Edit' : 'Clear'}
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isBusy
                    ? 'Saving to Sheet...'
                    : editingRecord
                    ? 'Update Daily Tapping Entry'
                    : 'Save Daily Tapping Entry'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Daily Tapping Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {logScope === 'date'
                ? `Daily Tapping Entry Sheet · ${formatDDMMYY(selectedDate)}`
                : 'Daily Tapping Entry Sheet · Recent Entries'}
            </h3>
            <p className="text-xs text-slate-500">
              {displayedRows.length} {displayedRows.length === 1 ? 'entry' : 'entries'} displayed
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={e => e.target.value && handleDateNavigatorChange(e.target.value)}
                title="Select date to load that day's entries"
                className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
              />
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleGoogleSyncClick}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 whitespace-nowrap"
            >
              {accessToken ? 'Sync Daily Tapping Entry Page' : 'Sign in with Google & Sync'}
            </button>

            {!isBulkQuickEditing && (
              <button
                type="button"
                disabled={displayedRows.length === 0 || isBusy}
                onClick={handleRecalculateDisplayedProdIncentives}
                title="Recalculate production incentives by pooling same-day tapper trees and latex across sites"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-800 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recalc Prod. Inc.</span>
              </button>
            )}

            {isBulkQuickEditing ? (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleSaveBulkQuickEdit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    Bulk Quick Edit Save
                    {dirtyBulkDrafts.length > 0 ? ` (${dirtyBulkDrafts.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={cancelBulkQuickEdit}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={displayedRows.length === 0 || isBusy}
                onClick={startBulkQuickEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Bulk Quick Edit</span>
              </button>
            )}

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setLogScope('date');
                  cancelBulkQuickEdit();
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  logScope === 'date'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Selected Day ({dateRecords.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogScope('recent');
                  cancelBulkQuickEdit();
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  logScope === 'recent'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Recent ({allDailyEntries.length})
              </button>
            </div>

            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search site, tapper, area..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
              <tr>
                {(
                  [
                    { key: 'date', label: 'Date', align: 'left' },
                    { key: 'siteBlock', label: 'Site // Block', align: 'left' },
                    { key: 'tapper', label: 'Tapper', align: 'left' },
                    { key: 'tapping', label: 'Tapping / Type', align: 'left' },
                    { key: 'scheme', label: 'Scheme', align: 'left' },
                    { key: 'area', label: 'Area / District / State', align: 'left' },
                    { key: 'noOfTrees', label: 'Trees', align: 'right' },
                    { key: 'latex', label: 'Latex', align: 'right' },
                    { key: 'scrap', label: 'Scrap', align: 'right' },
                    { key: 'productionIncentive', label: 'Prod. Incentive', align: 'right' },
                    { key: 'incentivesAndBata', label: 'Other Inc. & Bata', align: 'right' },
                    { key: 'totalPayout', label: 'Total', align: 'right' }
                  ] as const
                ).map(col => (
                  <th
                    key={col.key}
                    className={`py-3 px-3 whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSortColumn(col.key)}
                      title={`Sort by ${col.label}`}
                      className={`group inline-flex items-center gap-1 font-semibold hover:text-slate-900 transition-colors ${
                        sortConfig.key === col.key ? 'text-blue-700' : 'text-slate-500'
                      } ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(col.key)}
                    </button>
                  </th>
                ))}
                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-slate-500">
                    {logScope === 'date'
                      ? `No Daily Tapping entries for ${formatDDMMYY(selectedDate)} yet. Use the form above to add one.`
                      : 'No Daily Tapping Entry records found yet.'}
                  </td>
                </tr>
              ) : (
                displayedRows.map(r => {
                  const activeDraft =
                    isBulkQuickEditing && bulkQuickDrafts[r.id]
                      ? bulkQuickDrafts[r.id]
                      : quickEditId === r.id && quickEditDraft
                      ? quickEditDraft
                      : null;

                  if (activeDraft) {
                    const isBulkRow = isBulkQuickEditing && Boolean(bulkQuickDrafts[r.id]);
                    const isRowModified = isBulkRow && isDraftModified(activeDraft);
                    const updateActiveDraft = (
                      updater: (prev: DailyQuickEditDraft) => DailyQuickEditDraft,
                      rebalanceProd: boolean = false
                    ) => {
                      if (isBulkRow) {
                        updateBulkQuickDraft(r.id, updater, rebalanceProd);
                      } else {
                        updateQuickEditDraft(updater);
                      }
                    };

                    const draftExtraAllowances =
                      (parseFloat(activeDraft.incentive) || 0) +
                      (activeDraft.excludeProductionIncentive
                        ? 0
                        : parseFloat(activeDraft.productionIncentive) || 0) +
                      (parseFloat(activeDraft.bata) || 0) +
                      (parseFloat(activeDraft.groupTappingIncentive) || 0) +
                      (parseFloat(activeDraft.standByTappingIncentive) || 0);
                    const draftTotalPayout =
                      Math.round(
                        ((parseFloat(activeDraft.salary) || 0) + draftExtraAllowances) * 100
                      ) / 100;

                    return (
                      <tr
                        key={r.id}
                        className={`${
                          isRowModified ? 'bg-amber-50/70' : 'bg-blue-50/70'
                        } align-top`}
                      >
                        <td className="py-2 px-2 whitespace-nowrap">
                          <input
                            type="date"
                            value={activeDraft.isoDate}
                            onChange={e =>
                              updateActiveDraft(
                                prev =>
                                  applyDraftRecalcField(
                                    prev,
                                    'isoDate',
                                    e.target.value,
                                    !isBulkRow
                                  ),
                                true
                              )
                            }
                            className="w-32 px-2 py-1 bg-white border border-blue-300 rounded text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-2 min-w-[160px]">
                          <select
                            value={activeDraft.siteBlock}
                            onChange={e =>
                              updateActiveDraft(
                                prev => applyDraftSiteChange(prev, e.target.value, !isBulkRow),
                                true
                              )
                            }
                            className="w-full px-2 py-1 bg-white border border-blue-300 rounded text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">-- Select Site --</option>
                            {activeDraft.siteBlock &&
                              !siteOptions.includes(activeDraft.siteBlock) && (
                                <option value={activeDraft.siteBlock}>
                                  {activeDraft.siteBlock}
                                </option>
                              )}
                            {siteOptions.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Supervisor"
                            value={activeDraft.supervisor}
                            onChange={e =>
                              updateActiveDraft(prev => ({
                                ...prev,
                                supervisor: e.target.value
                              }))
                            }
                            className="mt-1 w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px] text-slate-700 focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-2 min-w-[130px]">
                          <select
                            value={activeDraft.tapper}
                            onChange={e =>
                              updateActiveDraft(
                                prev =>
                                  applyDraftRecalcField(
                                    prev,
                                    'tapper',
                                    e.target.value,
                                    !isBulkRow
                                  ),
                                true
                              )
                            }
                            className="w-full px-2 py-1 bg-white border border-blue-300 rounded text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">-- Tapper --</option>
                            {activeDraft.tapper &&
                              !tapperOptions.includes(activeDraft.tapper) && (
                                <option value={activeDraft.tapper}>
                                  {activeDraft.tapper}
                                </option>
                              )}
                            {tapperOptions.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 min-w-[135px] space-y-1">
                          <select
                            value={activeDraft.tapping}
                            onChange={e =>
                              updateActiveDraft(
                                prev =>
                                  applyDraftRecalcField(
                                    prev,
                                    'tapping',
                                    e.target.value,
                                    !isBulkRow
                                  ),
                                true
                              )
                            }
                            className="w-full px-2 py-1 bg-white border border-blue-300 rounded text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">-- Tapping --</option>
                            {activeDraft.tapping &&
                              !tappingOptions.includes(activeDraft.tapping) && (
                                <option value={activeDraft.tapping}>
                                  {activeDraft.tapping}
                                </option>
                              )}
                            {tappingOptions.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          <select
                            value={activeDraft.typeOfTapping}
                            onChange={e =>
                              updateActiveDraft(prev => ({
                                ...prev,
                                typeOfTapping: e.target.value
                              }))
                            }
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px] text-slate-800 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">-- Type --</option>
                            {activeDraft.typeOfTapping &&
                              !typeOfTappingOptions.includes(activeDraft.typeOfTapping) && (
                                <option value={activeDraft.typeOfTapping}>
                                  {activeDraft.typeOfTapping}
                                </option>
                              )}
                            {typeOfTappingOptions.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 min-w-[115px]">
                          <select
                            value={activeDraft.scheme}
                            onChange={e =>
                              updateActiveDraft(prev => ({ ...prev, scheme: e.target.value }))
                            }
                            className="w-full px-2 py-1 bg-white border border-blue-300 rounded text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">-- Scheme --</option>
                            {activeDraft.scheme &&
                              !schemeOptions.includes(activeDraft.scheme) && (
                                <option value={activeDraft.scheme}>
                                  {activeDraft.scheme}
                                </option>
                              )}
                            {schemeOptions.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 min-w-[150px] space-y-1">
                          <select
                            value={activeDraft.area}
                            onChange={e =>
                              updateActiveDraft(prev => ({ ...prev, area: e.target.value }))
                            }
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px] text-slate-800 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">-- Area --</option>
                            {activeDraft.area && !areaOptions.includes(activeDraft.area) && (
                              <option value={activeDraft.area}>{activeDraft.area}</option>
                            )}
                            {areaOptions.map(opt => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          <div className="grid grid-cols-2 gap-1">
                            <select
                              value={activeDraft.district}
                              onChange={e =>
                                updateActiveDraft(prev => ({ ...prev, district: e.target.value }))
                              }
                              className="w-full px-1.5 py-1 bg-white border border-slate-300 rounded text-[11px] text-slate-800 focus:outline-none focus:border-blue-600"
                            >
                              <option value="">District</option>
                              {activeDraft.district &&
                                !districtOptions.includes(activeDraft.district) && (
                                  <option value={activeDraft.district}>
                                    {activeDraft.district}
                                  </option>
                                )}
                              {districtOptions.map(opt => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                            <select
                              value={activeDraft.stateName}
                              onChange={e =>
                                updateActiveDraft(prev => ({
                                  ...prev,
                                  stateName: e.target.value
                                }))
                              }
                              className="w-full px-1.5 py-1 bg-white border border-slate-300 rounded text-[11px] text-slate-800 focus:outline-none focus:border-blue-600"
                            >
                              <option value="">State</option>
                              {activeDraft.stateName &&
                                !stateOptions.includes(activeDraft.stateName) && (
                                  <option value={activeDraft.stateName}>
                                    {activeDraft.stateName}
                                  </option>
                                )}
                              {stateOptions.map(opt => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={activeDraft.noOfTrees}
                            onChange={e =>
                              updateActiveDraft(
                                prev =>
                                  applyDraftRecalcField(
                                    prev,
                                    'noOfTrees',
                                    e.target.value,
                                    !isBulkRow
                                  ),
                                true
                              )
                            }
                            className="w-20 px-2 py-1 bg-white border border-blue-300 rounded text-xs text-right tabular-nums text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={activeDraft.latex}
                            onChange={e =>
                              updateActiveDraft(
                                prev =>
                                  applyDraftRecalcField(
                                    prev,
                                    'latex',
                                    e.target.value,
                                    !isBulkRow
                                  ),
                                true
                              )
                            }
                            className="w-20 px-2 py-1 bg-white border border-blue-300 rounded text-xs text-right tabular-nums text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={activeDraft.scrap}
                            onChange={e =>
                              updateActiveDraft(prev => ({ ...prev, scrap: e.target.value }))
                            }
                            className="w-20 px-2 py-1 bg-white border border-blue-300 rounded text-xs text-right tabular-nums text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-2 min-w-[125px]">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                disabled={activeDraft.excludeProductionIncentive}
                                value={
                                  activeDraft.excludeProductionIncentive
                                    ? '0'
                                    : activeDraft.productionIncentive
                                }
                                onChange={e =>
                                  updateActiveDraft(prev => ({
                                    ...prev,
                                    productionIncentive: e.target.value,
                                    productionIncentiveManuallyEdited: true
                                  }))
                                }
                                className="w-full px-2 py-1 bg-white border border-blue-300 rounded text-xs text-right tabular-nums text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                              />
                              {activeDraft.productionIncentiveManuallyEdited &&
                                !activeDraft.excludeProductionIncentive && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateActiveDraft(
                                        prev => {
                                          const nextDraft: DailyQuickEditDraft = {
                                            ...prev,
                                            productionIncentiveManuallyEdited: false
                                          };
                                          if (!isBulkRow) {
                                            nextDraft.productionIncentive =
                                              computeSingleDraftPooledProdInc(nextDraft);
                                          }
                                          return nextDraft;
                                        },
                                        true
                                      )
                                    }
                                    className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap"
                                  >
                                    Auto
                                  </button>
                                )}
                            </div>
                            <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={activeDraft.excludeProductionIncentive}
                                onChange={e => {
                                  const checked = e.target.checked;
                                  updateActiveDraft(
                                    prev => {
                                      const nextDraft: DailyQuickEditDraft = {
                                        ...prev,
                                        excludeProductionIncentive: checked,
                                        productionIncentiveManuallyEdited: false,
                                        productionIncentive: checked ? '0' : prev.productionIncentive
                                      };
                                      if (!isBulkRow && !checked) {
                                        nextDraft.productionIncentive =
                                          computeSingleDraftPooledProdInc(nextDraft);
                                      }
                                      return nextDraft;
                                    },
                                    true
                                  );
                                }}
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                              />
                              <span>Exclude</span>
                            </label>
                          </div>
                        </td>
                        <td className="py-2 px-2 min-w-[205px]">
                          <div className="grid grid-cols-2 gap-1 text-[10px]">
                            <label className="flex flex-col text-slate-600">
                              <span>Salary</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={activeDraft.salary}
                                onChange={e =>
                                  updateActiveDraft(prev => ({
                                    ...prev,
                                    salary: e.target.value,
                                    salaryManuallyEdited: true
                                  }))
                                }
                                className="w-full px-1.5 py-0.5 bg-white border border-slate-300 rounded text-xs text-right tabular-nums text-slate-900"
                              />
                            </label>
                            <label className="flex flex-col text-slate-600">
                              <span>Incentive</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={activeDraft.incentive}
                                onChange={e =>
                                  updateActiveDraft(prev => ({
                                    ...prev,
                                    incentive: e.target.value
                                  }))
                                }
                                className="w-full px-1.5 py-0.5 bg-white border border-slate-300 rounded text-xs text-right tabular-nums text-slate-900"
                              />
                            </label>
                            <label className="flex flex-col text-slate-600">
                              <span>Bata</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={activeDraft.bata}
                                onChange={e =>
                                  updateActiveDraft(prev => ({ ...prev, bata: e.target.value }))
                                }
                                className="w-full px-1.5 py-0.5 bg-white border border-slate-300 rounded text-xs text-right tabular-nums text-slate-900"
                              />
                            </label>
                            <label className="flex flex-col text-slate-600">
                              <span>Group Inc.</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={activeDraft.groupTappingIncentive}
                                onChange={e =>
                                  updateActiveDraft(prev => ({
                                    ...prev,
                                    groupTappingIncentive: e.target.value
                                  }))
                                }
                                className="w-full px-1.5 py-0.5 bg-white border border-slate-300 rounded text-xs text-right tabular-nums text-slate-900"
                              />
                            </label>
                            <label className="flex flex-col text-slate-600 col-span-2">
                              <span>Stand By</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={activeDraft.standByTappingIncentive}
                                onChange={e =>
                                  updateActiveDraft(prev => ({
                                    ...prev,
                                    standByTappingIncentive: e.target.value
                                  }))
                                }
                                className="w-full px-1.5 py-0.5 bg-white border border-slate-300 rounded text-xs text-right tabular-nums text-slate-900"
                              />
                            </label>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-blue-900 tabular-nums whitespace-nowrap">
                          <div>{formatCurrency(draftTotalPayout)}</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            Allow: {formatCurrency(draftExtraAllowances)}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          {isBulkRow ? (
                            <div className="inline-flex flex-col gap-1.5 items-end">
                              <span
                                className={`text-[11px] font-semibold ${
                                  isRowModified ? 'text-amber-700' : 'text-slate-500'
                                }`}
                              >
                                {isRowModified ? 'Modified' : 'Unchanged'}
                              </span>
                              {isRowModified && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBulkQuickDrafts(prev => ({
                                      ...prev,
                                      [r.id]: createQuickEditDraft(r)
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px]"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Reset</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="inline-flex flex-col gap-1.5 items-end">
                              <button
                                type="button"
                                onClick={handleSaveQuickEdit}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs"
                              >
                                <Check className="w-3 h-3" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                onClick={cancelQuickEdit}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs"
                              >
                                <X className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  }

                  const rowProdInc = r.excludeProductionIncentive ? 0 : r.productionIncentive || 0;
                  const rowOtherAllowances =
                    (r.incentive || 0) +
                    (r.bata || 0) +
                    (r.groupTappingIncentive || 0) +
                    (r.standByTappingIncentive || 0);
                  const rowTotalPayout = r.totalPayout || (r.salary || 0) + rowProdInc + rowOtherAllowances;
                  const poolMeta = pooledAllocationsById.get(r.id);
                  return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                      {formatDDMMYY(r.isoDate || r.date)}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      <div>{r.siteBlock}</div>
                      {r.supervisor && (
                        <div className="text-[11px] font-normal text-slate-500">
                          Sup: {r.supervisor}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">{r.tapper}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                      {[r.tapping, r.typeOfTapping].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">{r.scheme || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {[r.area, r.district, r.stateName].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(r.noOfTrees || 0)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatKg(r.latex || 0)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatKg(r.scrap || 0)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <div className={r.excludeProductionIncentive ? 'text-slate-400' : 'font-semibold text-blue-800'}>
                        {formatCurrency(rowProdInc)}
                      </div>
                      {r.excludeProductionIncentive ? (
                        <div className="text-[10px] text-amber-700 whitespace-nowrap">Excluded</div>
                      ) : poolMeta && poolMeta.poolType === 'site' && poolMeta.ruleApplied ? (
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">
                          {poolMeta.tapperCount} tappers · Pool {formatCurrency(poolMeta.totalPoolAmount)}
                        </div>
                      ) : poolMeta && poolMeta.siteCount > 1 && poolMeta.ruleApplied ? (
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">
                          {poolMeta.siteCount} sites · Pool {formatCurrency(poolMeta.totalPoolAmount)}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                      <div>{formatCurrency(rowOtherAllowances)}</div>
                      {(r.incentive || r.bata || r.groupTappingIncentive || r.standByTappingIncentive) ? (
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">
                          {[
                            r.incentive ? `Inc ${formatCurrency(r.incentive)}` : '',
                            r.bata ? `Bata ${formatCurrency(r.bata)}` : '',
                            r.groupTappingIncentive ? `Grp ${formatCurrency(r.groupTappingIncentive)}` : '',
                            r.standByTappingIncentive ? `StdBy ${formatCurrency(r.standByTappingIncentive)}` : ''
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums">
                      <div>{formatCurrency(rowTotalPayout)}</div>
                      {Boolean(r.salary) && (
                        <div className="text-[10px] font-normal text-slate-500 whitespace-nowrap">
                          Sal: {formatCurrency(r.salary)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setExtraTapperSource(r)}
                        title="Add extra tapper and create a copy of this entry"
                        className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold mr-2.5"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>+ Extra Tapper</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startQuickEdit(r)}
                        className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold mr-2.5"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Quick Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditClick(r)}
                        className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold mr-2.5"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDialog({
                            action: 'delete',
                            title: 'Delete Daily Tapping Entry',
                            description: `Delete "${r.siteBlock}" (${r.tapper} · ${formatDDMMYY(r.isoDate)}) from local records and the "Daily Tapping Entry" page in Google Sheet?`,
                            confirmLabel: 'Delete Entry',
                            tone: 'danger',
                            record: r
                          })
                        }
                        className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
            {displayedRows.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                <tr>
                  <td colSpan={6} className="py-3 px-4 text-xs">
                    Totals ({displayedRows.length} {displayedRows.length === 1 ? 'entry' : 'entries'})
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatNumber(tableTotals.trees)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatKg(tableTotals.latex)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatKg(tableTotals.scrap)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-blue-800">{formatCurrency(tableTotals.productionIncentive)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatCurrency(tableTotals.otherIncentivesAndBata)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatCurrency(tableTotals.totalPayout)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {isBulkQuickEditing && displayedRows.length > 0 && (
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600 tabular-nums">
              <strong className="text-slate-900">{dirtyBulkDrafts.length}</strong> of{' '}
              {displayedRows.length} {displayedRows.length === 1 ? 'row' : 'rows'} modified
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={cancelBulkQuickEdit}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap"
              >
                Cancel Bulk Edit
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveBulkQuickEdit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  Bulk Quick Edit Save
                  {dirtyBulkDrafts.length > 0 ? ` (${dirtyBulkDrafts.length})` : ''}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Extra Tapper Modal (Create Copy in Daily Tapping Entry Sheet) */}
      {extraTapperSource && (
        <ExtraTapperModal
          sourceRecord={extraTapperSource}
          tapperOptions={tapperOptions}
          existingEntries={allDailyEntries}
          isSaving={isBusy}
          onClose={() => setExtraTapperSource(null)}
          onConfirm={executeCreateExtraTapperCopies}
        />
      )}

      {/* Confirmation Modal */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{confirmDialog.title}</h4>
                <p className="text-xs text-slate-600 mt-1">{confirmDialog.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const current = confirmDialog;
                  setConfirmDialog(null);
                  if (current.action === 'update' && current.record) {
                    await executeUpdateEntry(current.record);
                  } else if (current.action === 'bulk_update' && current.records) {
                    await executeBulkUpdateEntries(current.records);
                  } else if (current.action === 'delete' && current.record) {
                    await executeDeleteEntry(current.record);
                  } else if (current.action === 'sync') {
                    await executeSyncEntriesToGoogleSheet();
                  }
                }}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
