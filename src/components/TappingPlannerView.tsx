import React, { useEffect, useMemo, useState } from 'react';
import {
  AdvanceRecord,
  DailyTappingEntryRecord,
  DataEntryStore,
  MasterEntityRecord
} from '../types';
import {
  calculateMultiSiteProductionIncentives,
  exportToCSV,
  formatDDMMYY,
  formatKg,
  formatNumber
} from '../utils/dataProcessor';
import {
  normalizeMasterDirectory,
  formatIsoToSheet1Date
} from '../utils/dataEntryStore';
import {
  fetchLiveDailyTappingEntryRecords,
  fetchLiveSiteRecords,
  fetchLiveTapperRecords,
  fetchLiveTappingRecords,
  parseDateToIso
} from '../utils/csvParser';
import { getGoogleAccessToken, initGoogleAuth } from '../utils/googleAuth';
import {
  batchUpdateDailyTappingEntriesInGoogleSheet,
  readDailyTappingEntriesFromGoogleSheet,
  syncDailyTappingEntriesToGoogleSheet
} from '../utils/dailyTappingEntrySheetApi';
import { readSitesFromGoogleSheet } from '../utils/siteSheetApi';
import { readTappersFromGoogleSheet } from '../utils/tapperSheetApi';
import { readTappingsFromGoogleSheet } from '../utils/tappingSheetApi';
import { syncBatchWithAppsScript, markAppsScriptSyncedIds } from '../utils/appsScriptSync';
import { ExtraTapperModal } from './ExtraTapperModal';
import { TappingPlannerReportView } from './TappingPlannerReportView';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileBarChart2,
  RefreshCw,
  Search,
  Send,
  UserPlus,
  X
} from 'lucide-react';

interface TappingPlannerViewProps {
  spreadsheetId: string;
  store: DataEntryStore;
  advances?: AdvanceRecord[];
  onUpdateStore: (nextStore: DataEntryStore, options?: { skipAutoSync?: boolean }) => Promise<void> | void;
  onSyncSheet?: () => Promise<void> | void;
  isSyncingSheet?: boolean;
  onOpenDailyEntry?: (dateIso: string, siteBlock: string) => void;
  onOpenTappingReport?: () => void;
}

type PlannerScope = 'due' | 'due_and_overdue' | 'all_cycles';

type PlannerSortKey =
  | 'plannedDate'
  | 'lastTappedDate'
  | 'tapping'
  | 'siteBlock'
  | 'tapper'
  | 'scheme'
  | 'area'
  | 'noOfTrees'
  | 'lastLatex'
  | 'status';

interface TappingCycleRule {
  name: string;
  nextDays: number;
  remarks?: string;
}

interface PlannedSiteRow {
  key: string;
  siteBlock: string;
  tapper: string;
  tapping: string;
  typeOfTapping: string;
  cycleDays: number | null;
  lastTappedDate: string;
  plannedDate: string;
  daysOverdue: number;
  status: 'logged' | 'due' | 'overdue' | 'upcoming' | 'no_cycle';
  scheme: string;
  area: string;
  district: string;
  stateName: string;
  supervisor: string;
  noOfTrees: number;
  lastLatex: number;
  lastScrap: number;
  tappingChargePerTree?: number;
  referenceEntry?: DailyTappingEntryRecord;
  loggedEntry?: DailyTappingEntryRecord;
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

function diffIsoDays(laterIso: string, earlierIso: string): number {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(laterIso) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(earlierIso)
  ) {
    return 0;
  }
  const [y1, m1, d1] = laterIso.split('-').map(Number);
  const [y2, m2, d2] = earlierIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / 86400000);
}

export const TappingPlannerView: React.FC<TappingPlannerViewProps> = ({
  spreadsheetId,
  store,
  advances,
  onUpdateStore,
  onSyncSheet,
  isSyncingSheet = false,
  onOpenDailyEntry,
  onOpenTappingReport
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [planningDate, setPlanningDate] = useState<string>(getTodayIso);
  const [scope, setScope] = useState<PlannerScope>('due');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [tappingFilter, setTappingFilter] = useState<string>('ALL');
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [sortConfig, setSortConfig] = useState<{
    key: PlannerSortKey;
    direction: 'asc' | 'desc';
  }>({ key: 'plannedDate', direction: 'asc' });

  const [googleSheetEntries, setGoogleSheetEntries] = useState<DailyTappingEntryRecord[]>([]);
  const [googleSheetTappings, setGoogleSheetTappings] = useState<MasterEntityRecord[]>([]);
  const [googleSheetSites, setGoogleSheetSites] = useState<MasterEntityRecord[]>([]);
  const [googleSheetTappers, setGoogleSheetTappers] = useState<MasterEntityRecord[]>([]);
  const [isLoadingSheet, setIsLoadingSheet] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [transferBanner, setTransferBanner] = useState<{
    tone: 'success' | 'warn';
    text: string;
    dateIso?: string;
  } | null>(null);
  const [confirmTransferRows, setConfirmTransferRows] = useState<PlannedSiteRow[] | null>(null);
  const [extraTapperSource, setExtraTapperSource] = useState<DailyTappingEntryRecord | null>(null);
  const [activeSubView, setActiveSubView] = useState<'planner' | 'report'>('planner');

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (_user, token) => setAccessToken(token),
      () => setAccessToken(null)
    );
    return () => unsubscribe();
  }, []);

  const normalizedMasters = useMemo(
    () => normalizeMasterDirectory(store.masters),
    [store.masters]
  );

  const refreshPlannerData = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    setIsLoadingSheet(true);
    setLoadError(null);
    try {
      const [entriesRes, tappingsRes, sitesRes, tappersRes] = await Promise.allSettled([
        token
          ? readDailyTappingEntriesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveDailyTappingEntryRecords().then(r => r.data || []),
        token
          ? readTappingsFromGoogleSheet(token, spreadsheetId)
          : fetchLiveTappingRecords().then(r => r.data || []),
        token
          ? readSitesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveSiteRecords().then(r => r.data || []),
        token
          ? readTappersFromGoogleSheet(token, spreadsheetId).catch(async () => {
              const fallback = await fetchLiveTapperRecords();
              return fallback.data || [];
            })
          : fetchLiveTapperRecords().then(r => r.data || [])
      ]);

      if (entriesRes.status === 'fulfilled' && Array.isArray(entriesRes.value)) {
        setGoogleSheetEntries(entriesRes.value);
      }
      if (tappingsRes.status === 'fulfilled' && Array.isArray(tappingsRes.value)) {
        setGoogleSheetTappings(tappingsRes.value);
      }
      if (sitesRes.status === 'fulfilled' && Array.isArray(sitesRes.value)) {
        setGoogleSheetSites(sitesRes.value);
      }
      if (tappersRes.status === 'fulfilled' && Array.isArray(tappersRes.value)) {
        setGoogleSheetTappers(tappersRes.value);
      }

      if (entriesRes.status === 'rejected' && tappingsRes.status === 'rejected') {
        setLoadError('Unable to reach Google Sheets right now. Showing locally cached records.');
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load live Google Sheet data.');
    } finally {
      setIsLoadingSheet(false);
    }
  };

  useEffect(() => {
    void refreshPlannerData();
  }, [accessToken, spreadsheetId]);

  // Authoritative Tapping rules from Tapping page Column C ("Next Tapping Day")
  const { tappingCycleMap, tappingRulesList } = useMemo(() => {
    const map = new Map<string, TappingCycleRule>();
    const applyRule = (rec: MasterEntityRecord) => {
      const cleanName = (rec.name || '').trim();
      if (!cleanName) return;
      const digits = rec.parentName ? parseInt(String(rec.parentName).replace(/\D/g, ''), 10) : NaN;
      if (!Number.isNaN(digits) && digits > 0) {
        map.set(cleanName.toLowerCase(), {
          name: cleanName,
          nextDays: digits,
          remarks: rec.extraInfo
        });
      }
    };

    normalizedMasters.tapping.forEach(applyRule);
    googleSheetTappings.forEach(applyRule);

    const list = Array.from(map.values()).sort((a, b) => a.nextDays - b.nextDays || a.name.localeCompare(b.name));
    return { tappingCycleMap: map, tappingRulesList: list };
  }, [normalizedMasters.tapping, googleSheetTappings]);

  // Site metadata lookup for optional fallback enrichment
  const siteByNameMap = useMemo(() => {
    const map = new Map<string, MasterEntityRecord>();
    normalizedMasters.site.forEach(s => {
      if (s.name?.trim()) map.set(s.name.trim().toLowerCase(), s);
    });
    googleSheetSites.forEach(s => {
      if (s.name?.trim()) map.set(s.name.trim().toLowerCase(), s);
    });
    return map;
  }, [normalizedMasters.site, googleSheetSites]);

  // Merged Tapper dropdown options (Tapper sheet + Site sheet + local masters)
  const tapperOptions = useMemo(() => {
    const set = new Set<string>();
    normalizedMasters.tapper.forEach(t => {
      if (t.name?.trim()) set.add(t.name.trim());
    });
    googleSheetTappers.forEach(t => {
      if (t.name?.trim()) set.add(t.name.trim());
    });
    siteByNameMap.forEach(s => {
      if (s.tapper?.trim()) set.add(s.tapper.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [normalizedMasters.tapper, googleSheetTappers, siteByNameMap]);

  // Merge Google Sheet & local Daily Tapping Entries with normalized YYYY-MM-DD isoDates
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
    (store.dailyTappingEntries || []).forEach(r => {
      if (r?.id) byId.set(r.id, normalizeEntry(r));
    });
    return Array.from(byId.values()).sort((a, b) => {
      const dateCmp = (b.isoDate || '').localeCompare(a.isoDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [googleSheetEntries, store.dailyTappingEntries]);

  // Group all entries by siteBlock for fast lookup
  const entriesBySite = useMemo(() => {
    const grouped = new Map<string, DailyTappingEntryRecord[]>();
    allDailyEntries.forEach(r => {
      const key = (r.siteBlock || '').trim().toLowerCase();
      if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(r.isoDate || '')) return;
      const list = grouped.get(key) || [];
      list.push(r);
      grouped.set(key, list);
    });
    grouped.forEach(list => {
      list.sort((a, b) => {
        const dc = (b.isoDate || '').localeCompare(a.isoDate || '');
        if (dc !== 0) return dc;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
    });
    return grouped;
  }, [allDailyEntries]);

  // Compute planned rows relative to selected planningDate
  const computedSitePlans = useMemo(() => {
    const rows: PlannedSiteRow[] = [];

    entriesBySite.forEach((siteEntries, siteKey) => {
      const loggedOnPlanningDate = siteEntries.find(r => r.isoDate === planningDate);
      const priorEntry = siteEntries.find(r => r.isoDate < planningDate);
      const referenceEntry = priorEntry || siteEntries[0];
      if (!referenceEntry) return;

      const siteMeta = siteByNameMap.get(siteKey);
      const tappingName = (referenceEntry.tapping || siteMeta?.tapping || '').trim();
      const rule = tappingName ? tappingCycleMap.get(tappingName.toLowerCase()) : undefined;
      const cycleDays = rule?.nextDays ?? null;

      let plannedDate = '';
      let daysOverdue = 0;
      let status: PlannedSiteRow['status'] = 'no_cycle';

      if (cycleDays && cycleDays > 0) {
        plannedDate = shiftIsoDate(referenceEntry.isoDate, cycleDays);
        if (plannedDate === planningDate) {
          status = loggedOnPlanningDate ? 'logged' : 'due';
        } else if (plannedDate < planningDate) {
          daysOverdue = diffIsoDays(planningDate, plannedDate);
          status = loggedOnPlanningDate ? 'logged' : 'overdue';
        } else {
          status = 'upcoming';
        }
      }

      rows.push({
        key: `${siteKey}-${referenceEntry.id}`,
        siteBlock: referenceEntry.siteBlock || siteMeta?.name || siteKey,
        tapper: referenceEntry.tapper || siteMeta?.tapper || '—',
        tapping: tappingName || '—',
        typeOfTapping: referenceEntry.typeOfTapping || siteMeta?.typeOfTapping || '',
        cycleDays,
        lastTappedDate: referenceEntry.isoDate,
        plannedDate,
        daysOverdue,
        status,
        scheme: referenceEntry.scheme || siteMeta?.scheme || '',
        area: referenceEntry.area || siteMeta?.parentName || '',
        district: referenceEntry.district || siteMeta?.districtName || '',
        stateName: referenceEntry.stateName || siteMeta?.stateName || '',
        supervisor: referenceEntry.supervisor || siteMeta?.supervisor || '',
        noOfTrees: referenceEntry.noOfTrees || siteMeta?.trees || 0,
        lastLatex: referenceEntry.latex || 0,
        lastScrap: referenceEntry.scrap || 0,
        tappingChargePerTree:
          referenceEntry.tappingChargePerTree ?? siteMeta?.tappingChargePerTree,
        referenceEntry,
        loggedEntry: loggedOnPlanningDate
      });
    });

    return rows;
  }, [entriesBySite, planningDate, siteByNameMap, tappingCycleMap]);

  // Quick-jump summary of upcoming scheduled dates (based on each site's overall latest entry)
  const scheduledDateJumpList = useMemo(() => {
    const counts = new Map<string, number>();
    entriesBySite.forEach((siteEntries, siteKey) => {
      const latest = siteEntries[0];
      if (!latest) return;
      const siteMeta = siteByNameMap.get(siteKey);
      const tappingName = (latest.tapping || siteMeta?.tapping || '').trim();
      const rule = tappingName ? tappingCycleMap.get(tappingName.toLowerCase()) : undefined;
      if (!rule || rule.nextDays <= 0) return;
      const nextIso = shiftIsoDate(latest.isoDate, rule.nextDays);
      counts.set(nextIso, (counts.get(nextIso) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([isoDate, count]) => ({ isoDate, count }))
      .sort((a, b) => a.isoDate.localeCompare(b.isoDate));
  }, [entriesBySite, siteByNameMap, tappingCycleMap]);

  // Scope counts
  const scopeCounts = useMemo(() => {
    let due = 0;
    let dueAndOverdue = 0;
    computedSitePlans.forEach(r => {
      if (r.plannedDate === planningDate) {
        due += 1;
        dueAndOverdue += 1;
      } else if (r.status === 'overdue') {
        dueAndOverdue += 1;
      }
    });
    return {
      due,
      dueAndOverdue,
      allCycles: computedSitePlans.length
    };
  }, [computedSitePlans, planningDate]);

  // Dropdown filter lists
  const { tappingFilterOptions, districtFilterOptions } = useMemo(() => {
    const tSet = new Set<string>();
    const dSet = new Set<string>();
    computedSitePlans.forEach(r => {
      if (r.tapping && r.tapping !== '—') tSet.add(r.tapping);
      if (r.district) dSet.add(r.district);
    });
    return {
      tappingFilterOptions: Array.from(tSet).sort((a, b) => a.localeCompare(b)),
      districtFilterOptions: Array.from(dSet).sort((a, b) => a.localeCompare(b))
    };
  }, [computedSitePlans]);

  const handleSortColumn = (key: PlannerSortKey) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDesc = key === 'noOfTrees' || key === 'lastLatex';
      return { key, direction: defaultDesc ? 'desc' : 'asc' };
    });
  };

  const renderSortIcon = (key: PlannerSortKey) => {
    if (sortConfig.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  // Filtered + sorted rows
  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const scoped = computedSitePlans.filter(r => {
      if (scope === 'due' && r.plannedDate !== planningDate) return false;
      if (
        scope === 'due_and_overdue' &&
        r.plannedDate !== planningDate &&
        r.status !== 'overdue'
      ) {
        return false;
      }
      if (tappingFilter !== 'ALL' && r.tapping.toLowerCase() !== tappingFilter.toLowerCase()) {
        return false;
      }
      if (districtFilter !== 'ALL' && r.district.toLowerCase() !== districtFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        r.siteBlock.toLowerCase().includes(q) ||
        r.tapper.toLowerCase().includes(q) ||
        r.tapping.toLowerCase().includes(q) ||
        r.typeOfTapping.toLowerCase().includes(q) ||
        r.area.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.supervisor.toLowerCase().includes(q) ||
        r.scheme.toLowerCase().includes(q)
      );
    });

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    return [...scoped].sort((a, b) => {
      let cmp = 0;
      switch (sortConfig.key) {
        case 'plannedDate':
          cmp = (a.plannedDate || '9999-99-99').localeCompare(b.plannedDate || '9999-99-99');
          break;
        case 'lastTappedDate':
          cmp = a.lastTappedDate.localeCompare(b.lastTappedDate);
          break;
        case 'tapping':
          cmp = a.tapping.localeCompare(b.tapping, undefined, { sensitivity: 'base' });
          break;
        case 'siteBlock':
          cmp = a.siteBlock.localeCompare(b.siteBlock, undefined, { sensitivity: 'base' });
          break;
        case 'tapper':
          cmp = a.tapper.localeCompare(b.tapper, undefined, { sensitivity: 'base' });
          break;
        case 'scheme':
          cmp = a.scheme.localeCompare(b.scheme, undefined, { sensitivity: 'base' });
          break;
        case 'area':
          cmp = [a.area, a.district, a.stateName]
            .filter(Boolean)
            .join(' ')
            .localeCompare([b.area, b.district, b.stateName].filter(Boolean).join(' '), undefined, {
              sensitivity: 'base'
            });
          break;
        case 'noOfTrees':
          cmp = a.noOfTrees - b.noOfTrees;
          break;
        case 'lastLatex':
          cmp = a.lastLatex - b.lastLatex;
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return a.siteBlock.localeCompare(b.siteBlock, undefined, { sensitivity: 'base' });
    });
  }, [
    computedSitePlans,
    scope,
    planningDate,
    tappingFilter,
    districtFilter,
    searchQuery,
    sortConfig
  ]);

  // KPI metrics for selected planningDate
  const kpiMetrics = useMemo(() => {
    const dueRows = computedSitePlans.filter(r => r.plannedDate === planningDate);
    let totalTrees = 0;
    let loggedCount = 0;
    const tappers = new Set<string>();
    dueRows.forEach(r => {
      totalTrees += r.noOfTrees || 0;
      if (r.tapper && r.tapper !== '—') tappers.add(r.tapper.trim().toLowerCase());
      if (r.status === 'logged') loggedCount += 1;
    });
    return {
      plannedCount: dueRows.length,
      totalTrees,
      tapperCount: tappers.size,
      loggedCount,
      pendingCount: Math.max(0, dueRows.length - loggedCount)
    };
  }, [computedSitePlans, planningDate]);

  const tableTotals = useMemo(() => {
    return displayedRows.reduce(
      (acc, r) => {
        acc.trees += r.noOfTrees || 0;
        acc.lastLatex += r.lastLatex || 0;
        acc.lastScrap += r.lastScrap || 0;
        return acc;
      },
      { trees: 0, lastLatex: 0, lastScrap: 0 }
    );
  }, [displayedRows]);

  const handleExportPlanCsv = () => {
    const exportRows = displayedRows.map(r => ({
      'Planned Date': r.plannedDate ? formatDDMMYY(r.plannedDate) : '—',
      'Last Tapped Date': formatDDMMYY(r.lastTappedDate),
      'Tapping': r.tapping,
      'Next Tapping Day (Cols C)': r.cycleDays ?? '',
      'Type of Tapping': r.typeOfTapping,
      'Site // Block': r.siteBlock,
      'Tapper': r.tapper,
      'Supervisor': r.supervisor,
      'Scheme': r.scheme,
      'Area': r.area,
      'District': r.district,
      'State': r.stateName,
      'No. of Trees': r.noOfTrees,
      'Last Latex (Kg)': r.lastLatex,
      'Status':
        r.status === 'logged'
          ? 'Logged'
          : r.status === 'due'
          ? 'Scheduled'
          : r.status === 'overdue'
          ? `Overdue (${r.daysOverdue}d)`
          : r.status === 'upcoming'
          ? 'Upcoming'
          : 'No Tapping Rule'
    }));
    exportToCSV(exportRows, `tapping_planner_${planningDate}.csv`);
  };

  const handleSelectDate = (nextIso: string) => {
    if (!nextIso) return;
    setPlanningDate(nextIso);
    setSelectedRowKeys([]);
    setTransferBanner(null);
  };

  // Eligible rows for bulk transfer (exclude rows already logged on planningDate)
  const transferableDisplayedRows = useMemo(
    () => displayedRows.filter(r => r.status !== 'logged'),
    [displayedRows]
  );

  const selectedTransferRows = useMemo(() => {
    if (selectedRowKeys.length === 0) return [];
    const selectedSet = new Set(selectedRowKeys);
    return transferableDisplayedRows.filter(r => selectedSet.has(r.key));
  }, [selectedRowKeys, transferableDisplayedRows]);

  const rowsToTransfer =
    selectedTransferRows.length > 0 ? selectedTransferRows : transferableDisplayedRows;

  const allTransferableSelected =
    transferableDisplayedRows.length > 0 &&
    transferableDisplayedRows.every(r => selectedRowKeys.includes(r.key));

  const toggleSelectAllTransferable = () => {
    if (allTransferableSelected) {
      setSelectedRowKeys([]);
    } else {
      setSelectedRowKeys(transferableDisplayedRows.map(r => r.key));
    }
  };

  const toggleSelectRow = (rowKey: string) => {
    setSelectedRowKeys(prev =>
      prev.includes(rowKey) ? prev.filter(k => k !== rowKey) : [...prev, rowKey]
    );
  };

  const executeBulkTransfer = async (rows: PlannedSiteRow[]) => {
    if (rows.length === 0) return;
    setIsTransferring(true);
    setTransferBanner(null);
    const nowTs = Date.now();
    const createdAtIso = new Date().toISOString();

    const newRecords: DailyTappingEntryRecord[] = rows.map((r, idx) => {
      const siteKey = r.siteBlock.trim().toLowerCase();
      const siteMeta = siteByNameMap.get(siteKey);
      const ref = r.referenceEntry;
      const trees = r.noOfTrees || siteMeta?.trees || 0;
      const charge =
        typeof r.tappingChargePerTree === 'number' && r.tappingChargePerTree > 0
          ? r.tappingChargePerTree
          : siteMeta?.tappingChargePerTree;
      const computedSalary =
        typeof charge === 'number' && charge > 0 && trees > 0
          ? Math.round(trees * charge * 100) / 100
          : 0;

      return {
        id: `dte-${nowTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        date: formatIsoToSheet1Date(planningDate),
        isoDate: planningDate,
        siteBlock: r.siteBlock,
        tapper: r.tapper === '—' ? siteMeta?.tapper || '' : r.tapper,
        noOfTrees: trees,
        latex: 0,
        scrap: 0,
        salary: computedSalary,
        incentive: 0,
        productionIncentive: 0,
        bata: 0,
        groupTappingIncentive: 0,
        standByTappingIncentive: 0,
        totalPayout: computedSalary,
        tapping: r.tapping === '—' ? siteMeta?.tapping || '' : r.tapping,
        typeOfTapping: r.typeOfTapping || siteMeta?.typeOfTapping || '',
        scheme: r.scheme || siteMeta?.scheme || '',
        supervisor: r.supervisor || siteMeta?.supervisor || '',
        stateName: r.stateName || siteMeta?.stateName || '',
        district: r.district || siteMeta?.districtName || '',
        sectorName: ref?.sectorName || siteMeta?.sectorName || '',
        area: r.area || siteMeta?.parentName || '',
        address: ref?.address || siteMeta?.address || '',
        phoneNumber: ref?.phoneNumber || siteMeta?.codeOrPhone || '',
        firstDayOfTapping: ref?.firstDayOfTapping || siteMeta?.firstDayOfTapping || '',
        tappingChargePerTree: charge,
        remark: '',
        createdAt: createdAtIso
      };
    });

    const existingLocal = Array.isArray(store.dailyTappingEntries)
      ? store.dailyTappingEntries
      : [];
    const nextLocal = [...newRecords, ...existingLocal];
    const nextStore: DataEntryStore = {
      ...store,
      dailyTappingEntries: nextLocal
    };

    try {
      setGoogleSheetEntries(prev => [...newRecords, ...prev]);
      setSelectedRowKeys([]);
      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));

      if (accessToken) {
        await Promise.all([
          storePromise,
          syncDailyTappingEntriesToGoogleSheet(accessToken, nextLocal, spreadsheetId)
        ]);
        void markAppsScriptSyncedIds(newRecords.map(r => r.id));
        setTransferBanner({
          tone: 'success',
          text: `Saved ${newRecords.length} ${
            newRecords.length === 1 ? 'entry' : 'entries'
          } to Daily Tapping Entry (${formatDDMMYY(planningDate)}) and synced to Google Sheets.`,
          dateIso: planningDate
        });
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncBatchWithAppsScript('dailyTappingEntry', newRecords, 'append')
        ]);
        if (scriptRes.success) {
          setTransferBanner({
            tone: 'success',
            text: `Saved ${newRecords.length} ${
              newRecords.length === 1 ? 'entry' : 'entries'
            } to Daily Tapping Entry (${formatDDMMYY(planningDate)}) and synced to Google Sheets.`,
            dateIso: planningDate
          });
        } else {
          setTransferBanner({
            tone: 'warn',
            text: `Saved ${newRecords.length} ${
              newRecords.length === 1 ? 'entry' : 'entries'
            } to Daily Tapping Entry locally (${formatDDMMYY(
              planningDate
            )}). Sign in with Google or configure Apps Script to push to the Daily Tapping Entry sheet.`,
            dateIso: planningDate
          });
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      setTransferBanner({
        tone: 'warn',
        text: `Saved ${newRecords.length} ${
          newRecords.length === 1 ? 'entry' : 'entries'
        } in Daily Tapping Entry locally, but Google Sheet sync reported: ${msg}`,
        dateIso: planningDate
      });
    } finally {
      setIsTransferring(false);
    }
  };

  const openExtraTapperForPlannedSite = (row: PlannedSiteRow) => {
    const targetIso = row.plannedDate || planningDate;
    const logged = row.loggedEntry;
    const base = logged || row.referenceEntry;
    const siteKey = row.siteBlock.trim().toLowerCase();
    const siteMeta = siteByNameMap.get(siteKey);
    const trees = base?.noOfTrees ?? row.noOfTrees ?? siteMeta?.trees ?? 0;
    const charge =
      base?.tappingChargePerTree ?? row.tappingChargePerTree ?? siteMeta?.tappingChargePerTree;
    const defaultSalary =
      logged?.salary !== undefined
        ? logged.salary
        : typeof charge === 'number' && charge > 0 && trees > 0
        ? Math.round(trees * charge * 100) / 100
        : 0;

    setExtraTapperSource({
      id: logged?.id || `dte-template-${Date.now()}`,
      date: formatIsoToSheet1Date(targetIso),
      isoDate: targetIso,
      siteBlock: row.siteBlock,
      tapper: row.tapper === '—' ? siteMeta?.tapper || '' : row.tapper,
      noOfTrees: trees,
      latex: logged?.latex ?? 0,
      scrap: logged?.scrap ?? 0,
      salary: defaultSalary,
      incentive: logged?.incentive ?? 0,
      productionIncentive: logged?.productionIncentive ?? 0,
      excludeProductionIncentive: logged?.excludeProductionIncentive ?? false,
      bata: logged?.bata ?? 0,
      groupTappingIncentive: logged?.groupTappingIncentive ?? 0,
      standByTappingIncentive: logged?.standByTappingIncentive ?? 0,
      totalPayout: logged?.totalPayout ?? defaultSalary,
      tapping: row.tapping === '—' ? siteMeta?.tapping || '' : row.tapping,
      typeOfTapping: row.typeOfTapping || siteMeta?.typeOfTapping || '',
      scheme: row.scheme || siteMeta?.scheme || '',
      supervisor: row.supervisor || siteMeta?.supervisor || '',
      stateName: row.stateName || siteMeta?.stateName || '',
      district: row.district || siteMeta?.districtName || '',
      sectorName: base?.sectorName || siteMeta?.sectorName || '',
      area: row.area || siteMeta?.parentName || '',
      address: base?.address || siteMeta?.address || '',
      phoneNumber: base?.phoneNumber || siteMeta?.codeOrPhone || '',
      firstDayOfTapping: base?.firstDayOfTapping || siteMeta?.firstDayOfTapping || '',
      tappingChargePerTree: charge,
      remark: logged?.remark || '',
      createdAt: new Date().toISOString()
    });
  };

  const executeCreateExtraTapperCopies = async (
    copies: DailyTappingEntryRecord[],
    lockedIds: Set<string> = new Set()
  ) => {
    if (copies.length === 0) return;
    setExtraTapperSource(null);
    setIsTransferring(true);
    setTransferBanner(null);

    const normKey = (v: string) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const normDate = (d: string) => {
      const s = String(d || '').trim();
      return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
    };

    const combinedForPool = [...copies, ...allDailyEntries];
    const affectedDates = new Set<string>();
    const affectedTapperKeys = new Set<string>();
    const affectedSiteKeys = new Set<string>();

    copies.forEach(c => {
      const d = normDate(c.isoDate);
      if (!d) return;
      affectedDates.add(d);
      const t = normKey(c.tapper);
      const s = normKey(c.siteBlock);
      if (t) affectedTapperKeys.add(`${d}__${t}`);
      if (s) affectedSiteKeys.add(`${d}__${s}`);
    });

    let expanded = true;
    while (expanded) {
      expanded = false;
      combinedForPool.forEach(r => {
        const d = normDate(r.isoDate);
        if (!d || !affectedDates.has(d)) return;
        const t = normKey(r.tapper);
        const s = normKey(r.siteBlock);
        const dt = t ? `${d}__${t}` : '';
        const ds = s ? `${d}__${s}` : '';
        if ((dt && affectedTapperKeys.has(dt)) || (ds && affectedSiteKeys.has(ds))) {
          if (dt && !affectedTapperKeys.has(dt)) {
            affectedTapperKeys.add(dt);
            expanded = true;
          }
          if (ds && !affectedSiteKeys.has(ds)) {
            affectedSiteKeys.add(ds);
            expanded = true;
          }
        }
      });
    }

    const poolCandidates = combinedForPool.filter(r => {
      if (lockedIds.has(r.id)) return false;
      const d = normDate(r.isoDate);
      if (!d || !affectedDates.has(d)) return false;
      const t = normKey(r.tapper);
      const s = normKey(r.siteBlock);
      return (
        (t && affectedTapperKeys.has(`${d}__${t}`)) ||
        (s && affectedSiteKeys.has(`${d}__${s}`))
      );
    });
    const allocations = calculateMultiSiteProductionIncentives(
      poolCandidates.map(r => ({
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

    const copyIdSet = new Set(copies.map(c => c.id));
    const rebalancedMap = new Map<string, DailyTappingEntryRecord>();
    poolCandidates.forEach(r => {
      const alloc = allocations.get(r.id);
      if (!alloc || (!r.excludeProductionIncentive && !alloc.ruleApplied)) return;
      const nextProd = r.excludeProductionIncentive ? 0 : alloc.amount;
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
        copyIdSet.has(r.id) ||
        Math.abs(nextProd - (Number(r.productionIncentive) || 0)) > 0.001 ||
        Math.abs(nextTotal - (Number(r.totalPayout) || 0)) > 0.001
      ) {
        rebalancedMap.set(r.id, {
          ...r,
          productionIncentive: nextProd,
          totalPayout: nextTotal
        });
      }
    });

    const finalCopies = copies.map(c => rebalancedMap.get(c.id) || c);
    const changedSiblings = Array.from(rebalancedMap.values()).filter(r => !copyIdSet.has(r.id));
    const siblingMap = new Map(changedSiblings.map(r => [r.id, r]));

    const existingLocal = Array.isArray(store.dailyTappingEntries)
      ? store.dailyTappingEntries
      : [];
    const updatedLocal = existingLocal.map(r => siblingMap.get(r.id) || r);
    const existingLocalIds = new Set(updatedLocal.map(r => r.id));
    const missingSiblings = changedSiblings.filter(r => !existingLocalIds.has(r.id));
    const nextLocal = [...finalCopies, ...missingSiblings, ...updatedLocal];
    const nextStore: DataEntryStore = {
      ...store,
      dailyTappingEntries: nextLocal
    };
    const targetIso = finalCopies[0]?.isoDate || planningDate;

    try {
      setGoogleSheetEntries(prev => [
        ...finalCopies,
        ...prev.filter(r => !copyIdSet.has(r.id)).map(r => siblingMap.get(r.id) || r)
      ]);
      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));
      const recordsToSync = [...finalCopies, ...changedSiblings];

      if (accessToken) {
        await Promise.all([
          storePromise,
          batchUpdateDailyTappingEntriesInGoogleSheet(accessToken, recordsToSync, spreadsheetId)
        ]);
        void markAppsScriptSyncedIds(recordsToSync.map(r => r.id));
        setTransferBanner({
          tone: 'success',
          text: `Saved ${finalCopies.length} extra tapper ${
            finalCopies.length === 1 ? 'copy' : 'copies'
          } for "${finalCopies[0].siteBlock}" in Daily Tapping Entry (${formatDDMMYY(targetIso)})${
            changedSiblings.length > 0
              ? ` and rebalanced ${changedSiblings.length} same-day ${
                  changedSiblings.length === 1 ? 'site' : 'sites'
                }`
              : ''
          } in Google Sheets.`,
          dateIso: targetIso
        });
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncBatchWithAppsScript('dailyTappingEntry', recordsToSync, 'append')
        ]);
        if (scriptRes.success) {
          setTransferBanner({
            tone: 'success',
            text: `Saved ${finalCopies.length} extra tapper ${
              finalCopies.length === 1 ? 'copy' : 'copies'
            } for "${finalCopies[0].siteBlock}" in Daily Tapping Entry (${formatDDMMYY(targetIso)})${
              changedSiblings.length > 0
                ? ` and rebalanced ${changedSiblings.length} same-day ${
                    changedSiblings.length === 1 ? 'site' : 'sites'
                  }`
                : ''
            } in Google Sheets.`,
            dateIso: targetIso
          });
        } else {
          setTransferBanner({
            tone: 'warn',
            text: `Saved ${finalCopies.length} extra tapper ${
              finalCopies.length === 1 ? 'copy' : 'copies'
            } for "${finalCopies[0].siteBlock}" in Daily Tapping Entry locally (${formatDDMMYY(
              targetIso
            )}). Sign in with Google or configure Apps Script to push to Google Sheets.`,
            dateIso: targetIso
          });
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      setTransferBanner({
        tone: 'warn',
        text: `Saved extra tapper copy locally, but Google Sheet sync reported: ${msg}`,
        dateIso: targetIso
      });
    } finally {
      setIsTransferring(false);
    }
  };

  if (activeSubView === 'report') {
    return (
      <TappingPlannerReportView
        entries={allDailyEntries}
        advances={advances}
        store={store}
        spreadsheetId={spreadsheetId}
        planningDate={planningDate}
        isLoading={isLoadingSheet || isSyncingSheet}
        onRefresh={async () => {
          await refreshPlannerData();
          if (onSyncSheet) await onSyncSheet();
        }}
        onBackToPlanner={() => setActiveSubView('planner')}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Planning Date Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Tapping Planner</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a planning date to load sites due for tapping based on each site&apos;s Daily Tapping Entry date plus Next Tapping Day from the Tapping sheet.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-slate-100 rounded-lg p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => handleSelectDate(shiftIsoDate(planningDate, -1))}
              className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 px-2">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="date"
                value={planningDate}
                onChange={e => e.target.value && handleSelectDate(e.target.value)}
                aria-label="Select Tapping Planning Date"
                className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => handleSelectDate(shiftIsoDate(planningDate, 1))}
              className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSelectDate(getTodayIso())}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            Today
          </button>

          <button
            type="button"
            onClick={() => {
              void refreshPlannerData();
              if (onSyncSheet) void onSyncSheet();
            }}
            disabled={isLoadingSheet || isSyncingSheet}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                isLoadingSheet || isSyncingSheet ? 'animate-spin text-blue-600' : 'text-slate-500'
              }`}
            />
            <span>Refresh Sheet</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmTransferRows(rowsToTransfer)}
            disabled={rowsToTransfer.length === 0 || isTransferring}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {isTransferring
                ? 'Transferring...'
                : selectedTransferRows.length > 0
                ? `Bulk Transfer Selected (${selectedTransferRows.length})`
                : `Bulk Transfer to Daily Entry (${rowsToTransfer.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportPlanCsv}
            disabled={displayedRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Plan</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenTappingReport) {
                onOpenTappingReport();
              } else {
                setActiveSubView('report');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileBarChart2 className="w-3.5 h-3.5" />
            <span>Tapping Report</span>
          </button>
        </div>
      </div>

      {transferBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
            transferBanner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span className="flex items-center gap-2 font-semibold">
            {transferBanner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            )}
            <span>{transferBanner.text}</span>
          </span>
          <div className="flex items-center gap-2">
            {onOpenDailyEntry && transferBanner.dateIso && (
              <button
                type="button"
                onClick={() => onOpenDailyEntry(transferBanner.dateIso!, '')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold whitespace-nowrap shrink-0"
              >
                <span>Open Daily Tapping Entry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setTransferBanner(null)}
              className="text-current/70 hover:text-current"
              aria-label="Dismiss transfer message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">
            Planned Sites on {formatDDMMYY(planningDate)}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {kpiMetrics.plannedCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {kpiMetrics.pendingCount} pending · {kpiMetrics.loggedCount} logged
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">Planned Trees</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatNumber(kpiMetrics.totalTrees)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Scheduled tree count</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">Tappers Scheduled</p>
          <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
            {kpiMetrics.tapperCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Distinct tappers due</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">Overdue Across Estate</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {Math.max(0, scopeCounts.dueAndOverdue - scopeCounts.due)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Due before {formatDDMMYY(planningDate)}
          </p>
        </div>
      </div>

      {/* Tapping Cycle Rules & Quick Upcoming Date Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
            <span className="font-semibold text-slate-800">Tapping Cycles (Column C):</span>
            {tappingRulesList.length === 0 ? (
              <span className="text-slate-500">No tapping cycle intervals loaded yet.</span>
            ) : (
              tappingRulesList.map((rule, idx) => (
                <React.Fragment key={rule.name}>
                  {idx > 0 && <span className="text-slate-300" aria-hidden="true">·</span>}
                  <span className="tabular-nums">
                    <strong className="text-slate-900">{rule.name}</strong> = {rule.nextDays}{' '}
                    {rule.nextDays === 1 ? 'day' : 'days'}
                  </span>
                </React.Fragment>
              ))
            )}
          </div>
          {loadError && (
            <span className="text-amber-700 font-medium">{loadError}</span>
          )}
        </div>

        {scheduledDateJumpList.length > 0 && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">Scheduled Dates:</span>
            {scheduledDateJumpList.slice(0, 10).map(item => {
              const isSelected = item.isoDate === planningDate && scope === 'due';
              return (
                <button
                  key={item.isoDate}
                  type="button"
                  onClick={() => {
                    setPlanningDate(item.isoDate);
                    setScope('due');
                  }}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium tabular-nums whitespace-nowrap transition-colors ${
                    isSelected
                      ? 'bg-blue-600 border-blue-600 text-white font-semibold'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {formatDDMMYY(item.isoDate)} · {item.count} {item.count === 1 ? 'site' : 'sites'}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Planner Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {scope === 'due'
                ? `Tapping Plan · ${formatDDMMYY(planningDate)}`
                : scope === 'due_and_overdue'
                ? `Due & Overdue Plan · As of ${formatDDMMYY(planningDate)}`
                : 'All Sites Tapping Cycle Overview'}
            </h3>
            <p className="text-xs text-slate-500">
              {displayedRows.length} {displayedRows.length === 1 ? 'site' : 'sites'} matching selection
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setScope('due')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  scope === 'due'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Selected Date ({scopeCounts.due})
              </button>
              <button
                type="button"
                onClick={() => setScope('due_and_overdue')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  scope === 'due_and_overdue'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Due &amp; Overdue ({scopeCounts.dueAndOverdue})
              </button>
              <button
                type="button"
                onClick={() => setScope('all_cycles')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  scope === 'all_cycles'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Sites ({scopeCounts.allCycles})
              </button>
            </div>

            <select
              value={tappingFilter}
              onChange={e => setTappingFilter(e.target.value)}
              aria-label="Filter by Tapping"
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">All Tappings</option>
              {tappingFilterOptions.map(opt => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            <select
              value={districtFilter}
              onChange={e => setDistrictFilter(e.target.value)}
              aria-label="Filter by District"
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">All Districts</option>
              {districtFilterOptions.map(opt => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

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
                <th className="py-3 px-3 w-9 text-center">
                  <input
                    type="checkbox"
                    checked={allTransferableSelected}
                    disabled={transferableDisplayedRows.length === 0}
                    onChange={toggleSelectAllTransferable}
                    aria-label="Select all transferable sites"
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                  />
                </th>
                {(
                  [
                    { key: 'plannedDate', label: 'Planned Date', align: 'left' },
                    { key: 'lastTappedDate', label: 'Last Tapped', align: 'left' },
                    { key: 'tapping', label: 'Tapping / Cycle', align: 'left' },
                    { key: 'siteBlock', label: 'Site // Block', align: 'left' },
                    { key: 'tapper', label: 'Tapper', align: 'left' },
                    { key: 'scheme', label: 'Scheme', align: 'left' },
                    { key: 'area', label: 'Area / District / State', align: 'left' },
                    { key: 'noOfTrees', label: 'Trees', align: 'right' },
                    { key: 'lastLatex', label: 'Last Latex', align: 'right' },
                    { key: 'status', label: 'Status', align: 'left' }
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
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 px-4 text-center text-slate-500">
                    {isLoadingSheet ? (
                      'Loading Tapping Planner records from Google Sheet...'
                    ) : scope === 'due' ? (
                      <div className="space-y-2">
                        <p>
                          No sites are scheduled for tapping on{' '}
                          <strong className="text-slate-800">{formatDDMMYY(planningDate)}</strong>.
                        </p>
                        {scheduledDateJumpList.length > 0 && (
                          <p className="text-[11px] text-slate-400">
                            Try selecting one of the scheduled dates above or switch to &ldquo;All Sites&rdquo; to inspect every site&apos;s next due date.
                          </p>
                        )}
                      </div>
                    ) : (
                      'No tapping schedule records match the current filters.'
                    )}
                  </td>
                </tr>
              ) : (
                displayedRows.map(r => {
                  const isLogged = r.status === 'logged';
                  const isSelected = selectedRowKeys.includes(r.key);
                  return (
                  <tr key={r.key} className={isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={isLogged}
                        onChange={() => toggleSelectRow(r.key)}
                        aria-label={`Select ${r.siteBlock} for bulk transfer`}
                        title={
                          isLogged
                            ? 'Already saved in Daily Tapping Entry for this date'
                            : 'Select for bulk transfer'
                        }
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-35"
                      />
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                      {r.plannedDate ? formatDDMMYY(r.plannedDate) : '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 tabular-nums">
                      {formatDDMMYY(r.lastTappedDate)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {r.tapping}
                        {r.cycleDays ? ` (+${r.cycleDays}d)` : ''}
                      </div>
                      {r.typeOfTapping && (
                        <div className="text-[11px] text-slate-500">{r.typeOfTapping}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      <div>{r.siteBlock}</div>
                      {r.supervisor && (
                        <div className="text-[11px] font-normal text-slate-500">
                          Sup: {r.supervisor}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-800">
                      {r.tapper}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                      {r.scheme || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {[r.area, r.district, r.stateName].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatNumber(r.noOfTrees)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                      {formatKg(r.lastLatex)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {r.status === 'logged' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Logged</span>
                        </span>
                      ) : r.status === 'due' ? (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                          <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Due</span>
                        </span>
                      ) : r.status === 'overdue' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-semibold tabular-nums">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Overdue ({r.daysOverdue}d)</span>
                        </span>
                      ) : r.status === 'upcoming' ? (
                        <span className="text-slate-500 font-medium">Upcoming</span>
                      ) : (
                        <span className="text-slate-400">No cycle</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openExtraTapperForPlannedSite(r)}
                        title="Add extra tapper and create a copy in Daily Tapping Entry Sheet"
                        className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold whitespace-nowrap shrink-0 mr-3"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>+ Extra Tapper</span>
                      </button>
                      {onOpenDailyEntry && (
                        <button
                          type="button"
                          onClick={() => onOpenDailyEntry(r.plannedDate || planningDate, r.siteBlock)}
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold whitespace-nowrap shrink-0"
                        >
                          <span>{r.status === 'logged' ? 'View Entry' : 'Log Entry'}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
            {displayedRows.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                <tr>
                  <td colSpan={8} className="py-3 px-4 text-xs">
                    Totals ({displayedRows.length} {displayedRows.length === 1 ? 'site' : 'sites'})
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatNumber(tableTotals.trees)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatKg(tableTotals.lastLatex)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Bulk Transfer Confirmation Modal */}
      {confirmTransferRows && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Bulk Transfer to Daily Tapping Entry
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Save {confirmTransferRows.length}{' '}
                  {confirmTransferRows.length === 1 ? 'planned site' : 'planned sites'} into the{' '}
                  <strong>Daily Tapping Entry</strong> page and Google Sheet for{' '}
                  <strong className="tabular-nums">{formatDDMMYY(planningDate)}</strong>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmTransferRows(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {confirmTransferRows.map(row => (
                <div
                  key={row.key}
                  className="px-3 py-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {row.siteBlock}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {row.tapper} · {row.tapping}
                    </div>
                  </div>
                  <div className="text-right tabular-nums text-slate-700 shrink-0">
                    {formatNumber(row.noOfTrees)} trees
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmTransferRows(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const batch = confirmTransferRows;
                  setConfirmTransferRows(null);
                  await executeBulkTransfer(batch);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Save {confirmTransferRows.length} {confirmTransferRows.length === 1 ? 'Entry' : 'Entries'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Extra Tapper Modal */}
      {extraTapperSource && (
        <ExtraTapperModal
          sourceRecord={extraTapperSource}
          tapperOptions={tapperOptions}
          existingEntries={allDailyEntries}
          isSaving={isTransferring}
          onClose={() => setExtraTapperSource(null)}
          onConfirm={executeCreateExtraTapperCopies}
        />
      )}
    </div>
  );
};
