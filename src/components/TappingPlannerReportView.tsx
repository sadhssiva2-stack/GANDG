import React, { useEffect, useMemo, useState } from 'react';
import {
  AdvanceRecord,
  DailyTappingEntryRecord,
  DataEntryStore,
  LatexPurchaseRecord
} from '../types';
import {
  exportToCSV,
  formatCurrency,
  formatDDMMYY,
  formatKg,
  formatNumber
} from '../utils/dataProcessor';
import {
  fetchLiveAdvanceRecords,
  fetchLiveDailyTappingEntryRecords,
  fetchLiveLatexPurchaseRecords,
  parseDateToIso
} from '../utils/csvParser';
import { getGoogleAccessToken, initGoogleAuth } from '../utils/googleAuth';
import { readDailyTappingEntriesFromGoogleSheet } from '../utils/dailyTappingEntrySheetApi';
import { readLatexPurchasesFromGoogleSheet } from '../utils/latexPurchaseSheetApi';
import { readAdvancesFromSheet4 } from '../utils/sheet4Api';
import { downloadTappingReportA4Pdf } from '../utils/tappingReportPdf';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  FileBarChart2,
  FileText,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  Users
} from 'lucide-react';

interface TappingPlannerReportViewProps {
  entries?: DailyTappingEntryRecord[];
  advances?: AdvanceRecord[];
  store?: DataEntryStore;
  spreadsheetId?: string;
  planningDate?: string;
  isLoading?: boolean;
  onRefresh?: () => Promise<void> | void;
  onBackToPlanner?: () => void;
}

type ReportKind = 'site_wise' | 'tapper_wise' | 'site_difference';

type DifferenceSiteSortKey =
  | 'siteBlock'
  | 'tappingDaysCount'
  | 'purchaseDatesCount'
  | 'totalTappedWetKg'
  | 'totalPurchaseWetKg'
  | 'totalBalanceStockKg'
  | 'totalDifferenceKg'
  | 'totalDryWeightKg'
  | 'totalAmount';

type SiteSortKey =
  | 'siteBlock'
  | 'tapperCount'
  | 'tapping'
  | 'totalTrees'
  | 'totalLatex'
  | 'totalScrap'
  | 'yieldPer100Trees'
  | 'totalSalary'
  | 'totalProductionIncentive'
  | 'totalOtherIncentivesAndBata'
  | 'totalPayout';

type TapperSortKey =
  | 'tapper'
  | 'sitesCount'
  | 'totalTrees'
  | 'totalLatex'
  | 'totalScrap'
  | 'yieldPer100Trees'
  | 'totalSalary'
  | 'totalProductionIncentive'
  | 'totalOtherIncentivesAndBata'
  | 'totalAdvance'
  | 'totalPayout'
  | 'avgPayoutPerDay';

interface ConsolidatedTapperInSite {
  tapper: string;
  entriesCount: number;
  daysCount: number;
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  totalPayout: number;
}

interface ConsolidatedSiteReportRow {
  siteKey: string;
  siteBlock: string;
  area: string;
  district: string;
  stateName: string;
  scheme: string;
  supervisor: string;
  tapping: string;
  typeOfTapping: string;
  tappersList: string[];
  tapperCount: number;
  isConsolidated: boolean;
  daysCount: number;
  entriesCount: number;
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  totalRubber: number;
  yieldPer100Trees: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalBata: number;
  totalOtherIncentives: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  totalPayout: number;
  tapperBreakdown: ConsolidatedTapperInSite[];
}

interface TapperSiteBreakdownRow {
  siteBlock: string;
  tapping: string;
  entriesCount: number;
  daysCount: number;
  datesList: string[];
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  totalPayout: number;
}

interface TapperReportRow {
  tapperKey: string;
  tapper: string;
  sitesList: string[];
  sitesCount: number;
  daysCount: number;
  entriesCount: number;
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  totalRubber: number;
  yieldPer100Trees: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalBata: number;
  totalOtherIncentives: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  grossPayout: number;
  totalAdvance: number;
  totalPayout: number;
  avgPayoutPerDay: number;
  siteBreakdown: TapperSiteBreakdownRow[];
}

interface PurchaseDateDifferenceRow {
  rowKey: string;
  isoDate: string;
  dateLabel: string;
  windowLabel: string;
  isPendingAfterPurchase: boolean;
  tappingEntries: DailyTappingEntryRecord[];
  purchaseRecords: LatexPurchaseRecord[];
  tappingEntriesCount: number;
  barrelsCount: number;
  tappedWetKg: number;
  purchaseWetKg: number;
  balanceStockKg: number;
  differenceKg: number;
  dryWeightKg: number;
  avgDrc: number;
  amount: number;
}

interface SiteDifferenceReportRow {
  siteKey: string;
  siteBlock: string;
  area: string;
  district: string;
  supervisor: string;
  tappingDaysCount: number;
  tappingEntriesCount: number;
  purchaseDatesCount: number;
  purchaseCount: number;
  totalBarrels: number;
  totalTappedWetKg: number;
  totalPurchaseWetKg: number;
  totalBalanceStockKg: number;
  totalDifferenceKg: number;
  totalDryWeightKg: number;
  avgDrc: number;
  totalAmount: number;
  currentSiteStockKg: number | null;
  purchaseDateRows: PurchaseDateDifferenceRow[];
}

function normalizeTapperKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeSiteKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function getEntryIncentivesAndBata(
  r: DailyTappingEntryRecord,
  excludeProductionIncentive: boolean = false
): {
  salary: number;
  productionIncentive: number;
  bata: number;
  otherIncentives: number;
  totalIncentivesAndBata: number;
  totalPayout: number;
} {
  const salary = Number(r.salary) || 0;
  const incentive = Number(r.incentive) || 0;
  const rawProductionIncentive = Number(r.productionIncentive) || 0;
  const productionIncentive = excludeProductionIncentive ? 0 : rawProductionIncentive;
  const bata = Number(r.bata) || 0;
  const groupTappingIncentive = Number(r.groupTappingIncentive) || 0;
  const standByTappingIncentive = Number(r.standByTappingIncentive) || 0;
  const otherIncentives = incentive + groupTappingIncentive + standByTappingIncentive;
  const totalIncentivesAndBata = productionIncentive + bata + otherIncentives;
  const computedTotal = salary + totalIncentivesAndBata;
  const hasStoredTotal =
    r.totalPayout !== undefined && !Number.isNaN(Number(r.totalPayout)) && Number(r.totalPayout) > 0;
  const totalPayout = excludeProductionIncentive
    ? hasStoredTotal
      ? Math.max(0, Number(r.totalPayout) - rawProductionIncentive)
      : computedTotal
    : hasStoredTotal
    ? Number(r.totalPayout)
    : computedTotal;

  return {
    salary,
    productionIncentive,
    bata,
    otherIncentives,
    totalIncentivesAndBata,
    totalPayout
  };
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getMonthBounds(isoAnchor: string): { start: string; end: string } {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(isoAnchor) ? isoAnchor : new Date().toISOString().slice(0, 10);
  const [yStr, mStr] = valid.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${yStr}-${mStr}-01`,
    end: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`
  };
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const TappingPlannerReportView: React.FC<TappingPlannerReportViewProps> = ({
  entries: propEntries,
  advances: propAdvances,
  store,
  spreadsheetId,
  planningDate: propPlanningDate,
  isLoading: propIsLoading = false,
  onRefresh,
  onBackToPlanner
}) => {
  const planningDate = propPlanningDate || getTodayIso();
  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [sheetEntries, setSheetEntries] = useState<DailyTappingEntryRecord[]>([]);
  const [sheetLatexPurchases, setSheetLatexPurchases] = useState<LatexPurchaseRecord[]>([]);
  const [sheet4Advances, setSheet4Advances] = useState<AdvanceRecord[]>([]);
  const [hasLoadedSheet4, setHasLoadedSheet4] = useState<boolean>(false);
  const [isLoadingLocal, setIsLoadingLocal] = useState<boolean>(false);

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

  const loadSheet4Advances = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    try {
      if (token) {
        const rows = await readAdvancesFromSheet4(token, spreadsheetId);
        if (Array.isArray(rows)) {
          setSheet4Advances(rows);
          setHasLoadedSheet4(true);
          return;
        }
      }
      const res = await fetchLiveAdvanceRecords(targetSheetUrl);
      if (res.source !== 'empty_sheet4' && Array.isArray(res.data)) {
        setSheet4Advances(res.data);
        setHasLoadedSheet4(true);
      }
    } catch (err) {
      console.warn('Could not load Sheet4 Advances directly, trying live fallback:', err);
      try {
        const res = await fetchLiveAdvanceRecords(targetSheetUrl);
        if (res.source !== 'empty_sheet4' && Array.isArray(res.data)) {
          setSheet4Advances(res.data);
          setHasLoadedSheet4(true);
        }
      } catch {
        // Keep existing prop/store advances on fallback error
      }
    }
  };

  const loadStandaloneEntries = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    setIsLoadingLocal(true);
    try {
      const data = token
        ? await readDailyTappingEntriesFromGoogleSheet(token, spreadsheetId)
        : (await fetchLiveDailyTappingEntryRecords(targetSheetUrl)).data || [];
      if (Array.isArray(data)) {
        setSheetEntries(data);
      }
    } catch (err) {
      console.warn('Could not load Daily Tapping Entry sheet for Tapping Report:', err);
      try {
        const fallback = await fetchLiveDailyTappingEntryRecords(targetSheetUrl);
        if (Array.isArray(fallback.data)) {
          setSheetEntries(fallback.data);
        }
      } catch {
        // Ignore fallback error
      }
    } finally {
      setIsLoadingLocal(false);
    }
  };

  const loadLatexPurchases = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    try {
      const data = token
        ? await readLatexPurchasesFromGoogleSheet(token, spreadsheetId)
        : (await fetchLiveLatexPurchaseRecords(targetSheetUrl)).data || [];
      if (Array.isArray(data)) {
        setSheetLatexPurchases(data);
      }
    } catch (err) {
      console.warn('Could not load Latex Purchase sheet for Tapping Report:', err);
      try {
        const fallback = await fetchLiveLatexPurchaseRecords(targetSheetUrl);
        if (Array.isArray(fallback.data)) {
          setSheetLatexPurchases(fallback.data);
        }
      } catch {
        // Ignore fallback error
      }
    }
  };

  useEffect(() => {
    void loadSheet4Advances();
    void loadLatexPurchases();
    if (propEntries === undefined) {
      void loadStandaloneEntries();
    }
  }, [propEntries, accessToken, spreadsheetId]);

  const entries = useMemo(() => {
    if (propEntries !== undefined) return propEntries;
    const byId = new Map<string, DailyTappingEntryRecord>();
    const normalizeEntry = (r: DailyTappingEntryRecord): DailyTappingEntryRecord => {
      const normalizedIso = parseDateToIso(r.isoDate || r.date) || r.isoDate;
      return normalizedIso && normalizedIso !== r.isoDate
        ? { ...r, isoDate: normalizedIso }
        : r;
    };
    sheetEntries.forEach(r => {
      if (r?.id) byId.set(r.id, normalizeEntry(r));
    });
    (store?.dailyTappingEntries || []).forEach(r => {
      if (r?.id) byId.set(r.id, normalizeEntry(r));
    });
    return Array.from(byId.values()).sort((a, b) => {
      const dateCmp = (b.isoDate || '').localeCompare(a.isoDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [propEntries, sheetEntries, store?.dailyTappingEntries]);

  const effectiveLatexPurchases = useMemo(() => {
    const byId = new Map<string, LatexPurchaseRecord>();
    const normalizeLp = (r: LatexPurchaseRecord): LatexPurchaseRecord => {
      const normalizedIso = parseDateToIso(r.isoDate || r.date) || r.isoDate;
      return normalizedIso && normalizedIso !== r.isoDate
        ? { ...r, isoDate: normalizedIso }
        : r;
    };
    sheetLatexPurchases.forEach(r => {
      if (r?.id) byId.set(r.id, normalizeLp(r));
    });
    (store?.latexPurchases || []).forEach(r => {
      if (r?.id) byId.set(r.id, normalizeLp(r));
    });
    return Array.from(byId.values()).sort((a, b) => {
      const dateCmp = (b.isoDate || '').localeCompare(a.isoDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [sheetLatexPurchases, store?.latexPurchases]);

  const effectiveAdvances = useMemo(() => {
    const remoteSource = hasLoadedSheet4 ? sheet4Advances : propAdvances || [];
    const byId = new Map<string, AdvanceRecord>();
    remoteSource.forEach(a => {
      if (a?.id) byId.set(a.id, a);
    });
    if (!hasLoadedSheet4 && propAdvances) {
      propAdvances.forEach(a => {
        if (a?.id && !byId.has(a.id)) byId.set(a.id, a);
      });
    }
    (store?.advances || []).forEach(a => {
      if (a?.id && !byId.has(a.id)) byId.set(a.id, a);
    });
    return Array.from(byId.values());
  }, [hasLoadedSheet4, sheet4Advances, propAdvances, store?.advances]);

  const isLoading = propIsLoading || isLoadingLocal;

  const { minIsoDate, maxIsoDate } = useMemo(() => {
    let minIso = '';
    let maxIso = '';
    const consider = (iso?: string) => {
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        if (!minIso || iso < minIso) minIso = iso;
        if (!maxIso || iso > maxIso) maxIso = iso;
      }
    };
    entries.forEach(r => consider(r.isoDate));
    effectiveLatexPurchases.forEach(r => consider(r.isoDate));
    return { minIsoDate: minIso, maxIsoDate: maxIso };
  }, [entries, effectiveLatexPurchases]);

  const initialBounds = useMemo(() => {
    const month = getMonthBounds(planningDate);
    const hasInPlanningMonth =
      entries.some(r => r.isoDate >= month.start && r.isoDate <= month.end) ||
      effectiveLatexPurchases.some(r => r.isoDate >= month.start && r.isoDate <= month.end);
    if (hasInPlanningMonth) return month;
    if (minIsoDate && maxIsoDate) return { start: minIsoDate, end: maxIsoDate };
    return month;
  }, [entries, effectiveLatexPurchases, planningDate, minIsoDate, maxIsoDate]);

  const [reportKind, setReportKind] = useState<ReportKind>('site_wise');
  const [hasUserSelectedRange, setHasUserSelectedRange] = useState<boolean>(false);
  const [draftStartDate, setDraftStartDate] = useState<string>(() => initialBounds.start);
  const [draftEndDate, setDraftEndDate] = useState<string>(() => initialBounds.end);
  const [appliedStartDate, setAppliedStartDate] = useState<string>(() => initialBounds.start);
  const [appliedEndDate, setAppliedEndDate] = useState<string>(() => initialBounds.end);

  useEffect(() => {
    if (hasUserSelectedRange) return;
    setDraftStartDate(initialBounds.start);
    setDraftEndDate(initialBounds.end);
    setAppliedStartDate(initialBounds.start);
    setAppliedEndDate(initialBounds.end);
  }, [hasUserSelectedRange, initialBounds.start, initialBounds.end]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [tappingFilter, setTappingFilter] = useState<string>('ALL');
  const [onlyConsolidatedSites, setOnlyConsolidatedSites] = useState<boolean>(false);
  const [excludeProductionIncentive, setExcludeProductionIncentive] = useState<boolean>(false);

  const [siteSort, setSiteSort] = useState<{ key: SiteSortKey; direction: 'asc' | 'desc' }>({
    key: 'totalLatex',
    direction: 'desc'
  });
  const [tapperSort, setTapperSort] = useState<{ key: TapperSortKey; direction: 'asc' | 'desc' }>({
    key: 'totalLatex',
    direction: 'desc'
  });
  const [diffSiteSort, setDiffSiteSort] = useState<{
    key: DifferenceSiteSortKey;
    direction: 'asc' | 'desc';
  }>({
    key: 'totalDifferenceKg',
    direction: 'desc'
  });

  const [expandedSiteKeys, setExpandedSiteKeys] = useState<string[]>([]);
  const [expandedTapperKeys, setExpandedTapperKeys] = useState<string[]>([]);
  const [selectedDiffSiteKey, setSelectedDiffSiteKey] = useState<string | null>(null);
  const [expandedDiffDateKeys, setExpandedDiffDateKeys] = useState<string[]>([]);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const { districtOptions, tappingOptions } = useMemo(() => {
    const dSet = new Set<string>();
    const tSet = new Set<string>();
    entries.forEach(r => {
      if (r.district?.trim()) dSet.add(r.district.trim());
      if (r.tapping?.trim()) tSet.add(r.tapping.trim());
    });
    return {
      districtOptions: Array.from(dSet).sort((a, b) => a.localeCompare(b)),
      tappingOptions: Array.from(tSet).sort((a, b) => a.localeCompare(b))
    };
  }, [entries]);

  const applyRange = (start: string, end: string) => {
    setHasUserSelectedRange(true);
    let nextStart = start;
    let nextEnd = end;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      const tmp = nextStart;
      nextStart = nextEnd;
      nextEnd = tmp;
    }
    setDraftStartDate(nextStart);
    setDraftEndDate(nextEnd);
    setAppliedStartDate(nextStart);
    setAppliedEndDate(nextEnd);
  };

  const handlePreset = (preset: 'selected_date' | 'last_7_days' | 'this_month' | 'last_month' | 'all_dates') => {
    setReportNotice(null);
    const anchor = planningDate || maxIsoDate || new Date().toISOString().slice(0, 10);
    if (preset === 'selected_date') {
      applyRange(anchor, anchor);
      return;
    }
    if (preset === 'last_7_days') {
      applyRange(shiftIsoDate(anchor, -6), anchor);
      return;
    }
    if (preset === 'this_month') {
      const bounds = getMonthBounds(anchor);
      applyRange(bounds.start, bounds.end);
      return;
    }
    if (preset === 'last_month') {
      const [yStr, mStr] = anchor.split('-');
      const prevDate = new Date(Date.UTC(parseInt(yStr, 10), parseInt(mStr, 10) - 2, 1));
      const prevIso = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const bounds = getMonthBounds(prevIso);
      applyRange(bounds.start, bounds.end);
      return;
    }
    applyRange(minIsoDate, maxIsoDate);
  };

  const handleRefreshAll = async () => {
    await Promise.all([
      loadSheet4Advances(),
      loadLatexPurchases(),
      propEntries === undefined ? loadStandaloneEntries() : Promise.resolve(),
      onRefresh ? Promise.resolve(onRefresh()) : Promise.resolve()
    ]);
  };

  const handleGenerateReport = async () => {
    setReportNotice(null);
    applyRange(draftStartDate, draftEndDate);
    await handleRefreshAll();
    const rangeText =
      draftStartDate && draftEndDate
        ? `${formatDDMMYY(draftStartDate)} to ${formatDDMMYY(draftEndDate)}`
        : draftStartDate
        ? `From ${formatDDMMYY(draftStartDate)}`
        : draftEndDate
        ? `Up to ${formatDDMMYY(draftEndDate)}`
        : 'All Available Dates';
    setReportNotice(`Generated report for ${rangeText}.`);
  };

  const hasPendingDateChanges =
    draftStartDate !== appliedStartDate || draftEndDate !== appliedEndDate;

  // Filter Daily Tapping Entries by generated Date Range + filters
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter(r => {
      const iso = r.isoDate || '';
      if (appliedStartDate && (!iso || iso < appliedStartDate)) return false;
      if (appliedEndDate && (!iso || iso > appliedEndDate)) return false;
      if (
        districtFilter !== 'ALL' &&
        (r.district || '').trim().toLowerCase() !== districtFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        tappingFilter !== 'ALL' &&
        (r.tapping || '').trim().toLowerCase() !== tappingFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (r.siteBlock || '').toLowerCase().includes(q) ||
        (r.tapper || '').toLowerCase().includes(q) ||
        (r.area || '').toLowerCase().includes(q) ||
        (r.district || '').toLowerCase().includes(q) ||
        (r.supervisor || '').toLowerCase().includes(q) ||
        (r.scheme || '').toLowerCase().includes(q) ||
        (r.tapping || '').toLowerCase().includes(q)
      );
    });
  }, [entries, appliedStartDate, appliedEndDate, districtFilter, tappingFilter, searchQuery]);

  // 1. Site Wise Report (consolidates multiple tappers in the same site)
  const siteReportRows = useMemo(() => {
    interface SiteAcc {
      siteKey: string;
      siteBlock: string;
      area: string;
      district: string;
      stateName: string;
      scheme: string;
      supervisor: string;
      tappingSet: Set<string>;
      typeOfTappingSet: Set<string>;
      datesSet: Set<string>;
      entriesCount: number;
      totalTrees: number;
      totalLatex: number;
      totalScrap: number;
      totalSalary: number;
      totalProductionIncentive: number;
      totalBata: number;
      totalOtherIncentives: number;
      totalIncentivesAndBata: number;
      totalPayout: number;
      tappersMap: Map<
        string,
        {
          tapper: string;
          datesSet: Set<string>;
          entriesCount: number;
          totalTrees: number;
          totalLatex: number;
          totalScrap: number;
          totalSalary: number;
          totalProductionIncentive: number;
          totalOtherIncentivesAndBata: number;
          totalIncentivesAndBata: number;
          totalPayout: number;
        }
      >;
    }

    const map = new Map<string, SiteAcc>();

    filteredEntries.forEach(r => {
      const siteDisplay = (r.siteBlock || '').trim() || 'Unspecified Site';
      const siteKey = siteDisplay.toLowerCase();
      const tapperDisplay = (r.tapper || '').trim() || 'Unassigned';
      const tapperKey = tapperDisplay.toLowerCase();
      const fin = getEntryIncentivesAndBata(r, excludeProductionIncentive);

      let siteAcc = map.get(siteKey);
      if (!siteAcc) {
        siteAcc = {
          siteKey,
          siteBlock: siteDisplay,
          area: r.area || '',
          district: r.district || '',
          stateName: r.stateName || '',
          scheme: r.scheme || '',
          supervisor: r.supervisor || '',
          tappingSet: new Set<string>(),
          typeOfTappingSet: new Set<string>(),
          datesSet: new Set<string>(),
          entriesCount: 0,
          totalTrees: 0,
          totalLatex: 0,
          totalScrap: 0,
          totalSalary: 0,
          totalProductionIncentive: 0,
          totalBata: 0,
          totalOtherIncentives: 0,
          totalIncentivesAndBata: 0,
          totalPayout: 0,
          tappersMap: new Map()
        };
        map.set(siteKey, siteAcc);
      }

      if (!siteAcc.area && r.area) siteAcc.area = r.area;
      if (!siteAcc.district && r.district) siteAcc.district = r.district;
      if (!siteAcc.stateName && r.stateName) siteAcc.stateName = r.stateName;
      if (!siteAcc.scheme && r.scheme) siteAcc.scheme = r.scheme;
      if (!siteAcc.supervisor && r.supervisor) siteAcc.supervisor = r.supervisor;
      if (r.tapping?.trim()) siteAcc.tappingSet.add(r.tapping.trim());
      if (r.typeOfTapping?.trim()) siteAcc.typeOfTappingSet.add(r.typeOfTapping.trim());
      if (r.isoDate) siteAcc.datesSet.add(r.isoDate);

      siteAcc.entriesCount += 1;
      siteAcc.totalTrees += Number(r.noOfTrees) || 0;
      siteAcc.totalLatex += Number(r.latex) || 0;
      siteAcc.totalScrap += Number(r.scrap) || 0;
      siteAcc.totalSalary += fin.salary;
      siteAcc.totalProductionIncentive += fin.productionIncentive;
      siteAcc.totalBata += fin.bata;
      siteAcc.totalOtherIncentives += fin.otherIncentives;
      siteAcc.totalIncentivesAndBata += fin.totalIncentivesAndBata;
      siteAcc.totalPayout += fin.totalPayout;

      let tAcc = siteAcc.tappersMap.get(tapperKey);
      if (!tAcc) {
        tAcc = {
          tapper: tapperDisplay,
          datesSet: new Set<string>(),
          entriesCount: 0,
          totalTrees: 0,
          totalLatex: 0,
          totalScrap: 0,
          totalSalary: 0,
          totalProductionIncentive: 0,
          totalOtherIncentivesAndBata: 0,
          totalIncentivesAndBata: 0,
          totalPayout: 0
        };
        siteAcc.tappersMap.set(tapperKey, tAcc);
      }
      if (r.isoDate) tAcc.datesSet.add(r.isoDate);
      tAcc.entriesCount += 1;
      tAcc.totalTrees += Number(r.noOfTrees) || 0;
      tAcc.totalLatex += Number(r.latex) || 0;
      tAcc.totalScrap += Number(r.scrap) || 0;
      tAcc.totalSalary += fin.salary;
      tAcc.totalProductionIncentive += fin.productionIncentive;
      tAcc.totalOtherIncentivesAndBata += fin.bata + fin.otherIncentives;
      tAcc.totalIncentivesAndBata += fin.totalIncentivesAndBata;
      tAcc.totalPayout += fin.totalPayout;
    });

    const rows: ConsolidatedSiteReportRow[] = Array.from(map.values()).map(acc => {
      const tapperBreakdown: ConsolidatedTapperInSite[] = Array.from(acc.tappersMap.values())
        .map(t => ({
          tapper: t.tapper,
          entriesCount: t.entriesCount,
          daysCount: t.datesSet.size,
          totalTrees: t.totalTrees,
          totalLatex: t.totalLatex,
          totalScrap: t.totalScrap,
          totalSalary: t.totalSalary,
          totalProductionIncentive: t.totalProductionIncentive,
          totalOtherIncentivesAndBata: t.totalOtherIncentivesAndBata,
          totalIncentivesAndBata: t.totalIncentivesAndBata,
          totalPayout: t.totalPayout
        }))
        .sort((a, b) => b.totalLatex - a.totalLatex || a.tapper.localeCompare(b.tapper));

      const tappersList = tapperBreakdown.map(t => t.tapper);
      const totalRubber = acc.totalLatex + acc.totalScrap;
      const yieldPer100Trees = acc.totalTrees > 0 ? (acc.totalLatex / acc.totalTrees) * 100 : 0;

      return {
        siteKey: acc.siteKey,
        siteBlock: acc.siteBlock,
        area: acc.area,
        district: acc.district,
        stateName: acc.stateName,
        scheme: acc.scheme,
        supervisor: acc.supervisor,
        tapping: Array.from(acc.tappingSet).sort().join(', ') || '—',
        typeOfTapping: Array.from(acc.typeOfTappingSet).sort().join(', '),
        tappersList,
        tapperCount: tappersList.length,
        isConsolidated: tappersList.length > 1,
        daysCount: acc.datesSet.size,
        entriesCount: acc.entriesCount,
        totalTrees: acc.totalTrees,
        totalLatex: acc.totalLatex,
        totalScrap: acc.totalScrap,
        totalRubber,
        yieldPer100Trees,
        totalSalary: acc.totalSalary,
        totalProductionIncentive: acc.totalProductionIncentive,
        totalBata: acc.totalBata,
        totalOtherIncentives: acc.totalOtherIncentives,
        totalOtherIncentivesAndBata: acc.totalBata + acc.totalOtherIncentives,
        totalIncentivesAndBata: acc.totalIncentivesAndBata,
        totalPayout: acc.totalPayout,
        tapperBreakdown
      };
    });

    return rows;
  }, [filteredEntries, excludeProductionIncentive]);

  const displayedSiteRows = useMemo(() => {
    const base = onlyConsolidatedSites
      ? siteReportRows.filter(r => r.isConsolidated)
      : siteReportRows;
    const dir = siteSort.direction === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      let cmp = 0;
      switch (siteSort.key) {
        case 'siteBlock':
          cmp = a.siteBlock.localeCompare(b.siteBlock, undefined, { sensitivity: 'base' });
          break;
        case 'tapperCount':
          cmp = a.tapperCount - b.tapperCount;
          break;
        case 'tapping':
          cmp = a.tapping.localeCompare(b.tapping, undefined, { sensitivity: 'base' });
          break;
        case 'totalTrees':
          cmp = a.totalTrees - b.totalTrees;
          break;
        case 'totalLatex':
          cmp = a.totalLatex - b.totalLatex;
          break;
        case 'totalScrap':
          cmp = a.totalScrap - b.totalScrap;
          break;
        case 'yieldPer100Trees':
          cmp = a.yieldPer100Trees - b.yieldPer100Trees;
          break;
        case 'totalSalary':
          cmp = a.totalSalary - b.totalSalary;
          break;
        case 'totalProductionIncentive':
          cmp = a.totalProductionIncentive - b.totalProductionIncentive;
          break;
        case 'totalOtherIncentivesAndBata':
          cmp = a.totalOtherIncentivesAndBata - b.totalOtherIncentivesAndBata;
          break;
        case 'totalPayout':
          cmp = a.totalPayout - b.totalPayout;
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return a.siteBlock.localeCompare(b.siteBlock, undefined, { sensitivity: 'base' });
    });
  }, [siteReportRows, onlyConsolidatedSites, siteSort]);

  // Net Advance (Sheet4) aggregated per tapper within the active date range
  const advanceByTapper = useMemo(() => {
    const map = new Map<string, number>();
    effectiveAdvances.forEach(a => {
      if (!a.workerName) return;
      const iso = parseDateToIso(a.isoDate || a.date) || a.isoDate || '';
      if (appliedStartDate && (!iso || iso < appliedStartDate)) return;
      if (appliedEndDate && (!iso || iso > appliedEndDate)) return;
      const key = normalizeTapperKey(a.workerName);
      const amt = Number(a.amount) || 0;
      const delta = a.type === 'repayment' ? -amt : amt;
      map.set(key, (map.get(key) || 0) + delta);
    });
    return map;
  }, [effectiveAdvances, appliedStartDate, appliedEndDate]);

  // 2. Tapper Wise Report
  const tapperReportRows = useMemo(() => {
    interface TapperAcc {
      tapperKey: string;
      tapper: string;
      datesSet: Set<string>;
      entriesCount: number;
      totalTrees: number;
      totalLatex: number;
      totalScrap: number;
      totalSalary: number;
      totalProductionIncentive: number;
      totalBata: number;
      totalOtherIncentives: number;
      totalIncentivesAndBata: number;
      grossPayout: number;
      sitesMap: Map<
        string,
        {
          siteBlock: string;
          tappingSet: Set<string>;
          datesSet: Set<string>;
          entriesCount: number;
          totalTrees: number;
          totalLatex: number;
          totalScrap: number;
          totalSalary: number;
          totalProductionIncentive: number;
          totalOtherIncentivesAndBata: number;
          totalIncentivesAndBata: number;
          totalPayout: number;
        }
      >;
    }

    const map = new Map<string, TapperAcc>();

    filteredEntries.forEach(r => {
      const tapperDisplay = (r.tapper || '').trim() || 'Unassigned';
      const tapperKey = normalizeTapperKey(tapperDisplay);
      const siteDisplay = (r.siteBlock || '').trim() || 'Unspecified Site';
      const siteKey = siteDisplay.toLowerCase();
      const fin = getEntryIncentivesAndBata(r, excludeProductionIncentive);

      let tAcc = map.get(tapperKey);
      if (!tAcc) {
        tAcc = {
          tapperKey,
          tapper: tapperDisplay,
          datesSet: new Set<string>(),
          entriesCount: 0,
          totalTrees: 0,
          totalLatex: 0,
          totalScrap: 0,
          totalSalary: 0,
          totalProductionIncentive: 0,
          totalBata: 0,
          totalOtherIncentives: 0,
          totalIncentivesAndBata: 0,
          grossPayout: 0,
          sitesMap: new Map()
        };
        map.set(tapperKey, tAcc);
      }

      if (r.isoDate) tAcc.datesSet.add(r.isoDate);
      tAcc.entriesCount += 1;
      tAcc.totalTrees += Number(r.noOfTrees) || 0;
      tAcc.totalLatex += Number(r.latex) || 0;
      tAcc.totalScrap += Number(r.scrap) || 0;
      tAcc.totalSalary += fin.salary;
      tAcc.totalProductionIncentive += fin.productionIncentive;
      tAcc.totalBata += fin.bata;
      tAcc.totalOtherIncentives += fin.otherIncentives;
      tAcc.totalIncentivesAndBata += fin.totalIncentivesAndBata;
      tAcc.grossPayout += fin.totalPayout;

      let sAcc = tAcc.sitesMap.get(siteKey);
      if (!sAcc) {
        sAcc = {
          siteBlock: siteDisplay,
          tappingSet: new Set<string>(),
          datesSet: new Set<string>(),
          entriesCount: 0,
          totalTrees: 0,
          totalLatex: 0,
          totalScrap: 0,
          totalSalary: 0,
          totalProductionIncentive: 0,
          totalOtherIncentivesAndBata: 0,
          totalIncentivesAndBata: 0,
          totalPayout: 0
        };
        tAcc.sitesMap.set(siteKey, sAcc);
      }
      if (r.tapping?.trim()) sAcc.tappingSet.add(r.tapping.trim());
      if (r.isoDate) sAcc.datesSet.add(r.isoDate);
      sAcc.entriesCount += 1;
      sAcc.totalTrees += Number(r.noOfTrees) || 0;
      sAcc.totalLatex += Number(r.latex) || 0;
      sAcc.totalScrap += Number(r.scrap) || 0;
      sAcc.totalSalary += fin.salary;
      sAcc.totalProductionIncentive += fin.productionIncentive;
      sAcc.totalOtherIncentivesAndBata += fin.bata + fin.otherIncentives;
      sAcc.totalIncentivesAndBata += fin.totalIncentivesAndBata;
      sAcc.totalPayout += fin.totalPayout;
    });

    const rows: TapperReportRow[] = Array.from(map.values()).map(acc => {
      const siteBreakdown: TapperSiteBreakdownRow[] = Array.from(acc.sitesMap.values())
        .map(s => ({
          siteBlock: s.siteBlock,
          tapping: Array.from(s.tappingSet).sort().join(', ') || '—',
          entriesCount: s.entriesCount,
          daysCount: s.datesSet.size,
          datesList: Array.from(s.datesSet).sort(),
          totalTrees: s.totalTrees,
          totalLatex: s.totalLatex,
          totalScrap: s.totalScrap,
          totalSalary: s.totalSalary,
          totalProductionIncentive: s.totalProductionIncentive,
          totalOtherIncentivesAndBata: s.totalOtherIncentivesAndBata,
          totalIncentivesAndBata: s.totalIncentivesAndBata,
          totalPayout: s.totalPayout
        }))
        .sort((a, b) => b.totalLatex - a.totalLatex || a.siteBlock.localeCompare(b.siteBlock));

      const sitesList = siteBreakdown.map(s => s.siteBlock);
      const daysCount = acc.datesSet.size;
      const totalRubber = acc.totalLatex + acc.totalScrap;
      const yieldPer100Trees = acc.totalTrees > 0 ? (acc.totalLatex / acc.totalTrees) * 100 : 0;
      const totalAdvance = advanceByTapper.get(acc.tapperKey) || 0;
      const totalPayout = acc.grossPayout - totalAdvance;
      const avgPayoutPerDay = daysCount > 0 ? totalPayout / daysCount : 0;

      return {
        tapperKey: acc.tapperKey,
        tapper: acc.tapper,
        sitesList,
        sitesCount: sitesList.length,
        daysCount,
        entriesCount: acc.entriesCount,
        totalTrees: acc.totalTrees,
        totalLatex: acc.totalLatex,
        totalScrap: acc.totalScrap,
        totalRubber,
        yieldPer100Trees,
        totalSalary: acc.totalSalary,
        totalProductionIncentive: acc.totalProductionIncentive,
        totalBata: acc.totalBata,
        totalOtherIncentives: acc.totalOtherIncentives,
        totalOtherIncentivesAndBata: acc.totalBata + acc.totalOtherIncentives,
        totalIncentivesAndBata: acc.totalIncentivesAndBata,
        grossPayout: acc.grossPayout,
        totalAdvance,
        totalPayout,
        avgPayoutPerDay,
        siteBreakdown
      };
    });

    return rows;
  }, [filteredEntries, excludeProductionIncentive, advanceByTapper]);

  const displayedTapperRows = useMemo(() => {
    const dir = tapperSort.direction === 'asc' ? 1 : -1;
    return [...tapperReportRows].sort((a, b) => {
      let cmp = 0;
      switch (tapperSort.key) {
        case 'tapper':
          cmp = a.tapper.localeCompare(b.tapper, undefined, { sensitivity: 'base' });
          break;
        case 'sitesCount':
          cmp = a.sitesCount - b.sitesCount;
          break;
        case 'totalTrees':
          cmp = a.totalTrees - b.totalTrees;
          break;
        case 'totalLatex':
          cmp = a.totalLatex - b.totalLatex;
          break;
        case 'totalScrap':
          cmp = a.totalScrap - b.totalScrap;
          break;
        case 'yieldPer100Trees':
          cmp = a.yieldPer100Trees - b.yieldPer100Trees;
          break;
        case 'totalSalary':
          cmp = a.totalSalary - b.totalSalary;
          break;
        case 'totalProductionIncentive':
          cmp = a.totalProductionIncentive - b.totalProductionIncentive;
          break;
        case 'totalOtherIncentivesAndBata':
          cmp = a.totalOtherIncentivesAndBata - b.totalOtherIncentivesAndBata;
          break;
        case 'totalAdvance':
          cmp = a.totalAdvance - b.totalAdvance;
          break;
        case 'totalPayout':
          cmp = a.totalPayout - b.totalPayout;
          break;
        case 'avgPayoutPerDay':
          cmp = a.avgPayoutPerDay - b.avgPayoutPerDay;
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return a.tapper.localeCompare(b.tapper, undefined, { sensitivity: 'base' });
    });
  }, [tapperReportRows, tapperSort]);

  // 3. Site Wise Difference Report (Daily Tapping Entry vs Latex Purchase + Site Balance Stock)
  const differenceSiteRows = useMemo<SiteDifferenceReportRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const hasTappingFilter = districtFilter !== 'ALL' || tappingFilter !== 'ALL';

    const tappingBySite = new Map<string, DailyTappingEntryRecord[]>();
    const purchasesBySite = new Map<string, LatexPurchaseRecord[]>();
    const siteMetaMap = new Map<
      string,
      { siteBlock: string; area: string; district: string; supervisor: string }
    >();

    // Collect date-filtered (and district/tapping-filtered) tapping entries
    entries.forEach(r => {
      const iso = r.isoDate || '';
      if (appliedStartDate && (!iso || iso < appliedStartDate)) return;
      if (appliedEndDate && (!iso || iso > appliedEndDate)) return;
      if (
        districtFilter !== 'ALL' &&
        (r.district || '').trim().toLowerCase() !== districtFilter.toLowerCase()
      ) {
        return;
      }
      if (
        tappingFilter !== 'ALL' &&
        (r.tapping || '').trim().toLowerCase() !== tappingFilter.toLowerCase()
      ) {
        return;
      }

      const siteDisplay = (r.siteBlock || '').trim() || 'Unspecified Site';
      const key = normalizeSiteKey(siteDisplay);
      const list = tappingBySite.get(key) || [];
      list.push(r);
      tappingBySite.set(key, list);

      const prevMeta = siteMetaMap.get(key);
      if (!prevMeta) {
        siteMetaMap.set(key, {
          siteBlock: siteDisplay,
          area: r.area || '',
          district: r.district || '',
          supervisor: r.supervisor || ''
        });
      } else {
        if (!prevMeta.area && r.area) prevMeta.area = r.area;
        if (!prevMeta.district && r.district) prevMeta.district = r.district;
        if (!prevMeta.supervisor && r.supervisor) prevMeta.supervisor = r.supervisor;
      }
    });

    // Collect date-filtered latex purchases
    effectiveLatexPurchases.forEach(lp => {
      const iso = lp.isoDate || '';
      if (appliedStartDate && (!iso || iso < appliedStartDate)) return;
      if (appliedEndDate && (!iso || iso > appliedEndDate)) return;

      const siteDisplay = (lp.site || '').trim() || 'Unspecified Site';
      const key = normalizeSiteKey(siteDisplay);
      if (hasTappingFilter && !tappingBySite.has(key)) return;

      const list = purchasesBySite.get(key) || [];
      list.push(lp);
      purchasesBySite.set(key, list);

      if (!siteMetaMap.has(key)) {
        siteMetaMap.set(key, {
          siteBlock: siteDisplay,
          area: '',
          district: '',
          supervisor: ''
        });
      }
    });

    const allSiteKeys = new Set<string>([
      ...Array.from(tappingBySite.keys()),
      ...Array.from(purchasesBySite.keys())
    ]);

    const rows: SiteDifferenceReportRow[] = [];

    allSiteKeys.forEach(siteKey => {
      const meta = siteMetaMap.get(siteKey) || {
        siteBlock: 'Unspecified Site',
        area: '',
        district: '',
        supervisor: ''
      };
      const siteEntries = [...(tappingBySite.get(siteKey) || [])].sort((a, b) => {
        const dc = (a.isoDate || '').localeCompare(b.isoDate || '');
        if (dc !== 0) return dc;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
      const sitePurchases = [...(purchasesBySite.get(siteKey) || [])].sort((a, b) => {
        const dc = (a.isoDate || '').localeCompare(b.isoDate || '');
        if (dc !== 0) return dc;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

      if (q) {
        const matchesSite =
          meta.siteBlock.toLowerCase().includes(q) ||
          meta.area.toLowerCase().includes(q) ||
          meta.district.toLowerCase().includes(q) ||
          meta.supervisor.toLowerCase().includes(q) ||
          siteEntries.some(e => (e.tapper || '').toLowerCase().includes(q)) ||
          sitePurchases.some(p => (p.remarks || '').toLowerCase().includes(q));
        if (!matchesSite) return;
      }

      const tappingDatesSet = new Set<string>();
      siteEntries.forEach(e => {
        if (e.isoDate) tappingDatesSet.add(e.isoDate);
      });

      // Group latex purchases chronologically by purchase date (isoDate)
      const purchasesByDate = new Map<string, LatexPurchaseRecord[]>();
      sitePurchases.forEach(lp => {
        const dKey = lp.isoDate || lp.date || 'unknown';
        const grp = purchasesByDate.get(dKey) || [];
        grp.push(lp);
        purchasesByDate.set(dKey, grp);
      });

      const purchaseDatesSorted = Array.from(purchasesByDate.keys()).sort((a, b) =>
        a.localeCompare(b)
      );

      const purchaseDateRows: PurchaseDateDifferenceRow[] = [];
      let prevCutoffIso = '';

      purchaseDatesSorted.forEach(pDate => {
        const datePurchases = purchasesByDate.get(pDate) || [];
        const windowEntries = siteEntries.filter(e => {
          const d = e.isoDate || '';
          if (!d) return !prevCutoffIso;
          if (prevCutoffIso && d <= prevCutoffIso) return false;
          return d <= pDate;
        });

        const tappedWetKg = Math.round(
          windowEntries.reduce((s, e) => s + (Number(e.latex) || 0), 0) * 100
        ) / 100;
        const purchaseWetKg = Math.round(
          datePurchases.reduce((s, p) => s + (Number(p.wetWeight) || 0), 0) * 100
        ) / 100;
        const recordedBalanceStockKg = Math.round(
          datePurchases.reduce((s, p) => s + (Number(p.addedBalanceStock) || 0), 0) * 100
        ) / 100;
        const balanceStockKg = purchaseWetKg === 0 ? tappedWetKg : recordedBalanceStockKg;
        const differenceKg =
          purchaseWetKg === 0
            ? 0
            : Math.round((tappedWetKg - purchaseWetKg - balanceStockKg) * 100) / 100;
        const dryWeightKg = Math.round(
          datePurchases.reduce((s, p) => s + (Number(p.dryWeight) || 0), 0) * 100
        ) / 100;
        const amount = Math.round(
          datePurchases.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
        ) / 100;
        const barrelsCount = datePurchases.reduce((s, p) => s + (Number(p.noOfBarrels) || 0), 0);
        const avgDrc = purchaseWetKg > 0 ? (dryWeightKg / purchaseWetKg) * 100 : 0;

        let windowLabel = 'No tapping entries in period';
        if (windowEntries.length > 0) {
          const wStart = windowEntries[0].isoDate;
          const wEnd = windowEntries[windowEntries.length - 1].isoDate;
          windowLabel =
            wStart === wEnd
              ? formatDDMMYY(wStart)
              : `${formatDDMMYY(wStart)} – ${formatDDMMYY(wEnd)}`;
        } else if (prevCutoffIso) {
          windowLabel = `${formatDDMMYY(shiftIsoDate(prevCutoffIso, 1))} – ${formatDDMMYY(pDate)}`;
        } else if (appliedStartDate) {
          windowLabel = `${formatDDMMYY(appliedStartDate)} – ${formatDDMMYY(pDate)}`;
        }

        purchaseDateRows.push({
          rowKey: `${siteKey}::${pDate}`,
          isoDate: pDate,
          dateLabel: /^\d{4}-\d{2}-\d{2}$/.test(pDate) ? formatDDMMYY(pDate) : pDate,
          windowLabel,
          isPendingAfterPurchase: false,
          tappingEntries: windowEntries,
          purchaseRecords: datePurchases,
          tappingEntriesCount: windowEntries.length,
          barrelsCount,
          tappedWetKg,
          purchaseWetKg,
          balanceStockKg,
          differenceKg,
          dryWeightKg,
          avgDrc,
          amount
        });

        prevCutoffIso = pDate;
      });

      // Include any tapping entries after the last purchase date (or when no purchase exists yet)
      const trailingEntries = siteEntries.filter(e => {
        const d = e.isoDate || '';
        if (!prevCutoffIso) return true;
        return d > prevCutoffIso;
      });

      if (trailingEntries.length > 0) {
        const tappedWetKg = Math.round(
          trailingEntries.reduce((s, e) => s + (Number(e.latex) || 0), 0) * 100
        ) / 100;
        const tStart = trailingEntries[0].isoDate;
        const tEnd = trailingEntries[trailingEntries.length - 1].isoDate;
        const windowLabel =
          tStart === tEnd
            ? formatDDMMYY(tStart)
            : `${formatDDMMYY(tStart)} – ${formatDDMMYY(tEnd)}`;

        purchaseDateRows.push({
          rowKey: `${siteKey}::pending`,
          isoDate: '9999-12-31',
          dateLabel:
            purchaseDatesSorted.length === 0
              ? 'No Purchase Yet'
              : 'After Last Purchase',
          windowLabel,
          isPendingAfterPurchase: true,
          tappingEntries: trailingEntries,
          purchaseRecords: [],
          tappingEntriesCount: trailingEntries.length,
          barrelsCount: 0,
          tappedWetKg,
          purchaseWetKg: 0,
          balanceStockKg: tappedWetKg,
          differenceKg: 0,
          dryWeightKg: 0,
          avgDrc: 0,
          amount: 0
        });
      }

      const totalTappedWetKg = Math.round(
        siteEntries.reduce((s, e) => s + (Number(e.latex) || 0), 0) * 100
      ) / 100;
      const totalPurchaseWetKg = Math.round(
        sitePurchases.reduce((s, p) => s + (Number(p.wetWeight) || 0), 0) * 100
      ) / 100;
      const totalBalanceStockKg = Math.round(
        purchaseDateRows.reduce((s, r) => s + r.balanceStockKg, 0) * 100
      ) / 100;
      const totalDifferenceKg = Math.round(
        purchaseDateRows.reduce((s, r) => s + r.differenceKg, 0) * 100
      ) / 100;
      const totalDryWeightKg = Math.round(
        sitePurchases.reduce((s, p) => s + (Number(p.dryWeight) || 0), 0) * 100
      ) / 100;
      const totalAmount = Math.round(
        sitePurchases.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
      ) / 100;
      const totalBarrels = sitePurchases.reduce((s, p) => s + (Number(p.noOfBarrels) || 0), 0);
      const avgDrc = totalPurchaseWetKg > 0 ? (totalDryWeightKg / totalPurchaseWetKg) * 100 : 0;
      const storedStock = store?.siteBalanceStocks?.[siteKey];

      rows.push({
        siteKey,
        siteBlock: meta.siteBlock,
        area: meta.area,
        district: meta.district,
        supervisor: meta.supervisor,
        tappingDaysCount: tappingDatesSet.size,
        tappingEntriesCount: siteEntries.length,
        purchaseDatesCount: purchaseDatesSorted.length,
        purchaseCount: sitePurchases.length,
        totalBarrels,
        totalTappedWetKg,
        totalPurchaseWetKg,
        totalBalanceStockKg,
        totalDifferenceKg,
        totalDryWeightKg,
        avgDrc,
        totalAmount,
        currentSiteStockKg: storedStock ? storedStock.latexBalanceKg : null,
        purchaseDateRows
      });
    });

    return rows;
  }, [
    entries,
    effectiveLatexPurchases,
    appliedStartDate,
    appliedEndDate,
    districtFilter,
    tappingFilter,
    searchQuery,
    store?.siteBalanceStocks
  ]);

  const displayedDifferenceSiteRows = useMemo(() => {
    const dir = diffSiteSort.direction === 'asc' ? 1 : -1;
    return [...differenceSiteRows].sort((a, b) => {
      let cmp = 0;
      switch (diffSiteSort.key) {
        case 'siteBlock':
          cmp = a.siteBlock.localeCompare(b.siteBlock, undefined, { sensitivity: 'base' });
          break;
        case 'tappingDaysCount':
          cmp = a.tappingDaysCount - b.tappingDaysCount;
          break;
        case 'purchaseDatesCount':
          cmp = a.purchaseDatesCount - b.purchaseDatesCount;
          break;
        case 'totalTappedWetKg':
          cmp = a.totalTappedWetKg - b.totalTappedWetKg;
          break;
        case 'totalPurchaseWetKg':
          cmp = a.totalPurchaseWetKg - b.totalPurchaseWetKg;
          break;
        case 'totalBalanceStockKg':
          cmp = a.totalBalanceStockKg - b.totalBalanceStockKg;
          break;
        case 'totalDifferenceKg':
          cmp = a.totalDifferenceKg - b.totalDifferenceKg;
          break;
        case 'totalDryWeightKg':
          cmp = a.totalDryWeightKg - b.totalDryWeightKg;
          break;
        case 'totalAmount':
          cmp = a.totalAmount - b.totalAmount;
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return a.siteBlock.localeCompare(b.siteBlock, undefined, { sensitivity: 'base' });
    });
  }, [differenceSiteRows, diffSiteSort]);

  const selectedDiffSiteReport = useMemo(() => {
    if (!selectedDiffSiteKey) return null;
    return differenceSiteRows.find(r => r.siteKey === selectedDiffSiteKey) || null;
  }, [differenceSiteRows, selectedDiffSiteKey]);

  const differenceSummaryTotals = useMemo(() => {
    return displayedDifferenceSiteRows.reduce(
      (acc, r) => {
        acc.sitesCount += 1;
        acc.purchaseDatesCount += r.purchaseDatesCount;
        acc.purchaseCount += r.purchaseCount;
        acc.tappingEntriesCount += r.tappingEntriesCount;
        acc.totalTappedWetKg += r.totalTappedWetKg;
        acc.totalPurchaseWetKg += r.totalPurchaseWetKg;
        acc.totalBalanceStockKg += r.totalBalanceStockKg;
        acc.totalDifferenceKg += r.totalDifferenceKg;
        acc.totalDryWeightKg += r.totalDryWeightKg;
        acc.totalAmount += r.totalAmount;
        return acc;
      },
      {
        sitesCount: 0,
        purchaseDatesCount: 0,
        purchaseCount: 0,
        tappingEntriesCount: 0,
        totalTappedWetKg: 0,
        totalPurchaseWetKg: 0,
        totalBalanceStockKg: 0,
        totalDifferenceKg: 0,
        totalDryWeightKg: 0,
        totalAmount: 0
      }
    );
  }, [displayedDifferenceSiteRows]);

  // Overall Summary KPIs for the generated report
  const reportSummary = useMemo(() => {
    const consolidatedSitesCount = siteReportRows.filter(s => s.isConsolidated).length;
    const totals = filteredEntries.reduce(
      (acc, r) => {
        const fin = getEntryIncentivesAndBata(r, excludeProductionIncentive);
        acc.trees += Number(r.noOfTrees) || 0;
        acc.latex += Number(r.latex) || 0;
        acc.scrap += Number(r.scrap) || 0;
        acc.salary += fin.salary;
        acc.productionIncentive += fin.productionIncentive;
        acc.otherIncentivesAndBata += fin.bata + fin.otherIncentives;
        acc.incentivesAndBata += fin.totalIncentivesAndBata;
        acc.totalPayout += fin.totalPayout;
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
    const totalRubber = totals.latex + totals.scrap;
    const yieldPer100 = totals.trees > 0 ? (totals.latex / totals.trees) * 100 : 0;

    return {
      sitesCount: siteReportRows.length,
      consolidatedSitesCount,
      tappersCount: tapperReportRows.length,
      entriesCount: filteredEntries.length,
      ...totals,
      totalRubber,
      yieldPer100
    };
  }, [filteredEntries, siteReportRows, tapperReportRows, excludeProductionIncentive]);

  const activeTableTotals = useMemo(() => {
    if (reportKind === 'site_wise') {
      return displayedSiteRows.reduce(
        (acc, r) => {
          acc.entriesCount += r.entriesCount;
          acc.totalTrees += r.totalTrees;
          acc.totalLatex += r.totalLatex;
          acc.totalScrap += r.totalScrap;
          acc.totalRubber += r.totalRubber;
          acc.totalSalary += r.totalSalary;
          acc.totalProductionIncentive += r.totalProductionIncentive;
          acc.totalOtherIncentivesAndBata += r.totalOtherIncentivesAndBata;
          acc.totalIncentivesAndBata += r.totalIncentivesAndBata;
          acc.totalGrossPayout += r.totalPayout;
          acc.totalPayout += r.totalPayout;
          return acc;
        },
        {
          entriesCount: 0,
          totalTrees: 0,
          totalLatex: 0,
          totalScrap: 0,
          totalRubber: 0,
          totalSalary: 0,
          totalProductionIncentive: 0,
          totalOtherIncentivesAndBata: 0,
          totalIncentivesAndBata: 0,
          totalGrossPayout: 0,
          totalAdvance: 0,
          totalPayout: 0
        }
      );
    }

    return displayedTapperRows.reduce(
      (acc, r) => {
        acc.entriesCount += r.entriesCount;
        acc.totalTrees += r.totalTrees;
        acc.totalLatex += r.totalLatex;
        acc.totalScrap += r.totalScrap;
        acc.totalRubber += r.totalRubber;
        acc.totalSalary += r.totalSalary;
        acc.totalProductionIncentive += r.totalProductionIncentive;
        acc.totalOtherIncentivesAndBata += r.totalOtherIncentivesAndBata;
        acc.totalIncentivesAndBata += r.totalIncentivesAndBata;
        acc.totalGrossPayout += r.grossPayout;
        acc.totalAdvance += r.totalAdvance;
        acc.totalPayout += r.totalPayout;
        return acc;
      },
      {
        entriesCount: 0,
        totalTrees: 0,
        totalLatex: 0,
        totalScrap: 0,
        totalRubber: 0,
        totalSalary: 0,
        totalProductionIncentive: 0,
        totalOtherIncentivesAndBata: 0,
        totalIncentivesAndBata: 0,
        totalGrossPayout: 0,
        totalAdvance: 0,
        totalPayout: 0
      }
    );
  }, [reportKind, displayedSiteRows, displayedTapperRows]);

  const toggleSiteSort = (key: SiteSortKey) => {
    setSiteSort(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const textCols: SiteSortKey[] = ['siteBlock', 'tapping'];
      return { key, direction: textCols.includes(key) ? 'asc' : 'desc' };
    });
  };

  const toggleTapperSort = (key: TapperSortKey) => {
    setTapperSort(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const textCols: TapperSortKey[] = ['tapper'];
      return { key, direction: textCols.includes(key) ? 'asc' : 'desc' };
    });
  };

  const renderSiteSortIcon = (key: SiteSortKey) => {
    if (siteSort.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0" />;
    }
    return siteSort.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const renderTapperSortIcon = (key: TapperSortKey) => {
    if (tapperSort.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0" />;
    }
    return tapperSort.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const toggleDiffSiteSort = (key: DifferenceSiteSortKey) => {
    setDiffSiteSort(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const textCols: DifferenceSiteSortKey[] = ['siteBlock'];
      return { key, direction: textCols.includes(key) ? 'asc' : 'desc' };
    });
  };

  const renderDiffSiteSortIcon = (key: DifferenceSiteSortKey) => {
    if (diffSiteSort.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0" />;
    }
    return diffSiteSort.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const toggleExpandSite = (siteKey: string) => {
    setExpandedSiteKeys(prev =>
      prev.includes(siteKey) ? prev.filter(k => k !== siteKey) : [...prev, siteKey]
    );
  };

  const toggleExpandTapper = (tapperKey: string) => {
    setExpandedTapperKeys(prev =>
      prev.includes(tapperKey) ? prev.filter(k => k !== tapperKey) : [...prev, tapperKey]
    );
  };

  const toggleExpandDiffDate = (rowKey: string) => {
    setExpandedDiffDateKeys(prev =>
      prev.includes(rowKey) ? prev.filter(k => k !== rowKey) : [...prev, rowKey]
    );
  };

  const dateRangeSlug = `${appliedStartDate || 'start'}_to_${appliedEndDate || 'end'}`;
  const dateRangeLabel =
    appliedStartDate && appliedEndDate
      ? `${formatDDMMYY(appliedStartDate)} – ${formatDDMMYY(appliedEndDate)}`
      : appliedStartDate
      ? `From ${formatDDMMYY(appliedStartDate)}`
      : appliedEndDate
      ? `Up to ${formatDDMMYY(appliedEndDate)}`
      : 'All Dates';

  const handleExportReportCsv = () => {
    if (reportKind === 'site_difference') {
      if (selectedDiffSiteReport) {
        const safeSiteSlug = selectedDiffSiteReport.siteBlock
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '');
        const exportRows = selectedDiffSiteReport.purchaseDateRows.map(r => ({
          'Date Range': dateRangeLabel,
          'Site // Block': selectedDiffSiteReport.siteBlock,
          'Purchase Date': r.dateLabel,
          'Tapping Period': r.windowLabel,
          'Tapping Entries': r.tappingEntriesCount,
          'Barrels': r.barrelsCount,
          'Tapped Wet Weight (Kg)': Number(r.tappedWetKg.toFixed(2)),
          'Latex Purchase (Kg)': Number(r.purchaseWetKg.toFixed(2)),
          'Site Balance Stock (Kg)': Number(r.balanceStockKg.toFixed(2)),
          'Difference (Kg)': Number(r.differenceKg.toFixed(2)),
          'Dry Weight (Kg)': Number(r.dryWeightKg.toFixed(2)),
          'Avg DRC (%)': Number(r.avgDrc.toFixed(2)),
          'Purchase Amount (INR)': Number(r.amount.toFixed(2))
        }));
        exportToCSV(exportRows, `${safeSiteSlug}_purchase_date_difference_${dateRangeSlug}.csv`);
        return;
      }

      const exportRows = displayedDifferenceSiteRows.map(r => ({
        'Date Range': dateRangeLabel,
        'Site // Block': r.siteBlock,
        'Tapping Days': r.tappingDaysCount,
        'Purchase Dates': r.purchaseDatesCount,
        'Tapped Wet Weight (Kg)': Number(r.totalTappedWetKg.toFixed(2)),
        'Latex Purchase (Kg)': Number(r.totalPurchaseWetKg.toFixed(2)),
        'Site Balance Stock (Kg)': Number(r.totalBalanceStockKg.toFixed(2)),
        'Difference (Kg)': Number(r.totalDifferenceKg.toFixed(2)),
        'Dry Weight (Kg)': Number(r.totalDryWeightKg.toFixed(2)),
        'Purchase Amount (INR)': Number(r.totalAmount.toFixed(2))
      }));
      exportToCSV(exportRows, `site_wise_difference_report_${dateRangeSlug}.csv`);
      return;
    }

    if (reportKind === 'site_wise') {
      const exportRows = displayedSiteRows.map(r => ({
        'Date Range': dateRangeLabel,
        'Site // Block': r.siteBlock,
        'Consolidated Tappers': r.tappersList.join(', '),
        'Tapper Count': r.tapperCount,
        'Consolidated (>1 Tapper)': r.isConsolidated ? 'Yes' : 'No',
        'Tapping': r.tapping,
        'Area': r.area,
        'District': r.district,
        'Supervisor': r.supervisor,
        'Total Trees': r.totalTrees,
        'Latex (Kg)': Number(r.totalLatex.toFixed(2)),
        'Scrap (Kg)': Number(r.totalScrap.toFixed(2)),
        'Yield / 100T': Number(r.yieldPer100Trees.toFixed(2)),
        'Base Salary (INR)': Number(r.totalSalary.toFixed(2)),
        'Production Incentive (INR)': Number(r.totalProductionIncentive.toFixed(2)),
        'Bata (INR)': Number(r.totalBata.toFixed(2)),
        'Other Incentives (INR)': Number(r.totalOtherIncentives.toFixed(2)),
        'Total Incentives & Bata (INR)': Number(r.totalIncentivesAndBata.toFixed(2)),
        'Total Payout (INR)': Number(r.totalPayout.toFixed(2))
      }));
      exportToCSV(exportRows, `site_wise_tapping_report_${dateRangeSlug}.csv`);
      return;
    }

    const exportRows = displayedTapperRows.map(r => ({
      'Date Range': dateRangeLabel,
      'Tapper Name': r.tapper,
      'Sites Worked': r.sitesList.join(', '),
      'Sites Count': r.sitesCount,
      'Total Trees': r.totalTrees,
      'Latex (Kg)': Number(r.totalLatex.toFixed(2)),
      'Scrap (Kg)': Number(r.totalScrap.toFixed(2)),
      'Yield / 100T': Number(r.yieldPer100Trees.toFixed(2)),
      'Base Salary (INR)': Number(r.totalSalary.toFixed(2)),
      'Production Incentive (INR)': Number(r.totalProductionIncentive.toFixed(2)),
      'Bata (INR)': Number(r.totalBata.toFixed(2)),
      'Other Incentives (INR)': Number(r.totalOtherIncentives.toFixed(2)),
      'Total Incentives & Bata (INR)': Number(r.totalIncentivesAndBata.toFixed(2)),
      'Gross Payout (INR)': Number(r.grossPayout.toFixed(2)),
      'Advance (INR)': Number(r.totalAdvance.toFixed(2)),
      'Total Payout (INR)': Number(r.totalPayout.toFixed(2)),
      'Avg Payout / Day (INR)': Number(r.avgPayoutPerDay.toFixed(2))
    }));
    exportToCSV(exportRows, `tapper_wise_tapping_report_${dateRangeSlug}.csv`);
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    setReportNotice(null);
    try {
      const prefix =
        reportKind === 'site_difference'
          ? selectedDiffSiteReport
            ? `${selectedDiffSiteReport.siteBlock
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_+|_+$/g, '')}_difference_report`
            : 'site_wise_difference_report'
          : reportKind === 'site_wise'
          ? 'site_wise_tapping_report'
          : 'tapper_wise_tapping_report';

      const activeTappersSet = new Set<string>();
      const activeSitesSet = new Set<string>();
      if (reportKind === 'site_wise') {
        displayedSiteRows.forEach(s => {
          activeSitesSet.add(s.siteKey);
          s.tappersList.forEach(t => activeTappersSet.add(normalizeTapperKey(t)));
        });
      } else {
        displayedTapperRows.forEach(t => {
          activeTappersSet.add(t.tapperKey);
          t.sitesList.forEach(s => activeSitesSet.add(s.toLowerCase()));
        });
      }

      const consolidatedCount =
        reportKind === 'site_wise'
          ? displayedSiteRows.filter(s => s.isConsolidated).length
          : reportSummary.consolidatedSitesCount;

      const downloadedName = downloadTappingReportA4Pdf({
        reportKind,
        startDate: appliedStartDate,
        endDate: appliedEndDate,
        districtFilter,
        tappingFilter,
        searchQuery,
        onlyConsolidatedSites,
        excludeProductionIncentive,
        siteRows: displayedSiteRows,
        tapperRows: displayedTapperRows,
        totals: {
          sitesCount: activeSitesSet.size,
          consolidatedSitesCount: consolidatedCount,
          tappersCount: activeTappersSet.size,
          entriesCount: activeTableTotals.entriesCount,
          totalTrees: activeTableTotals.totalTrees,
          totalLatex: activeTableTotals.totalLatex,
          totalScrap: activeTableTotals.totalScrap,
          totalSalary: activeTableTotals.totalSalary,
          totalProductionIncentive: activeTableTotals.totalProductionIncentive,
          totalOtherIncentivesAndBata: activeTableTotals.totalOtherIncentivesAndBata,
          totalIncentivesAndBata: activeTableTotals.totalIncentivesAndBata,
          totalGrossPayout: activeTableTotals.totalGrossPayout,
          totalAdvance: activeTableTotals.totalAdvance,
          totalPayout: activeTableTotals.totalPayout
        },
        differenceSiteRows: displayedDifferenceSiteRows,
        differenceSelectedSite: selectedDiffSiteReport ? selectedDiffSiteReport.siteBlock : null,
        differenceDateRows: selectedDiffSiteReport ? selectedDiffSiteReport.purchaseDateRows : [],
        differenceTotals: selectedDiffSiteReport
          ? {
              sitesCount: 1,
              purchaseDatesCount: selectedDiffSiteReport.purchaseDatesCount,
              totalTappedWetKg: selectedDiffSiteReport.totalTappedWetKg,
              totalPurchaseWetKg: selectedDiffSiteReport.totalPurchaseWetKg,
              totalBalanceStockKg: selectedDiffSiteReport.totalBalanceStockKg,
              totalDifferenceKg: selectedDiffSiteReport.totalDifferenceKg,
              totalDryWeightKg: selectedDiffSiteReport.totalDryWeightKg,
              totalAmount: selectedDiffSiteReport.totalAmount
            }
          : {
              sitesCount: differenceSummaryTotals.sitesCount,
              purchaseDatesCount: differenceSummaryTotals.purchaseDatesCount,
              totalTappedWetKg: differenceSummaryTotals.totalTappedWetKg,
              totalPurchaseWetKg: differenceSummaryTotals.totalPurchaseWetKg,
              totalBalanceStockKg: differenceSummaryTotals.totalBalanceStockKg,
              totalDifferenceKg: differenceSummaryTotals.totalDifferenceKg,
              totalDryWeightKg: differenceSummaryTotals.totalDryWeightKg,
              totalAmount: differenceSummaryTotals.totalAmount
            },
        fileName: `${prefix}_${dateRangeSlug}.pdf`
      });
      setReportNotice(`A4 PDF downloaded: ${downloadedName}`);
    } catch (err: any) {
      setReportNotice(`Error: ${err?.message || 'Unable to generate A4 PDF report.'}`);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <FileBarChart2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Tapping Report</h2>
              <span className="text-xs text-slate-400" aria-hidden="true">·</span>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {dateRangeLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Site Wise, Tapper Wise, and Site Wise Difference reports (Daily Tapping Entry vs Latex Purchase) generated by date range.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBackToPlanner && (
            <button
              type="button"
              onClick={onBackToPlanner}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tapping Planner</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
            <span>Refresh Data</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={
              isExportingPdf ||
              (reportKind === 'site_difference'
                ? selectedDiffSiteReport
                  ? selectedDiffSiteReport.purchaseDateRows.length === 0
                  : displayedDifferenceSiteRows.length === 0
                : reportKind === 'site_wise'
                ? displayedSiteRows.length === 0
                : displayedTapperRows.length === 0)
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            {isExportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>Download A4 PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportReportCsv}
            disabled={
              reportKind === 'site_difference'
                ? selectedDiffSiteReport
                  ? selectedDiffSiteReport.purchaseDateRows.length === 0
                  : displayedDifferenceSiteRows.length === 0
                : reportKind === 'site_wise'
                ? displayedSiteRows.length === 0
                : displayedTapperRows.length === 0
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Date Range & Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="tapping-report-start"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                From Date
              </label>
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg">
                <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <input
                  id="tapping-report-start"
                  type="date"
                  value={draftStartDate}
                  onChange={e => {
                    const val = e.target.value;
                    applyRange(val, draftEndDate);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="tapping-report-end"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                To Date
              </label>
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg">
                <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <input
                  id="tapping-report-end"
                  type="date"
                  value={draftEndDate}
                  onChange={e => {
                    const val = e.target.value;
                    applyRange(draftStartDate, val);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="tapping-report-district"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                District
              </label>
              <select
                id="tapping-report-district"
                value={districtFilter}
                onChange={e => setDistrictFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="ALL">All Districts</option>
                {districtOptions.map(opt => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tapping-report-tapping"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Tapping
              </label>
              <select
                id="tapping-report-tapping"
                value={tappingFilter}
                onChange={e => setTappingFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="ALL">All Tappings</option>
                {tappingOptions.map(opt => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[210px]">
              <label
                htmlFor="tapping-report-search"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Search
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="tapping-report-search"
                  type="text"
                  placeholder="Site, tapper, area, supervisor..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateReport()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              <span>{hasPendingDateChanges ? 'Apply & Generate Report' : 'Generate Report'}</span>
            </button>
          </div>
        </div>

        {/* Date Range Quick Presets */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-600 mr-1">Date Presets:</span>
            <button
              type="button"
              onClick={() => handlePreset('selected_date')}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap"
            >
              Planner Date ({formatDDMMYY(planningDate)})
            </button>
            <button
              type="button"
              onClick={() => handlePreset('last_7_days')}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap"
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => handlePreset('this_month')}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap"
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => handlePreset('last_month')}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap"
            >
              Last Month
            </button>
            <button
              type="button"
              onClick={() => handlePreset('all_dates')}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap"
            >
              All Dates
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {reportKind !== 'site_difference' && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={excludeProductionIncentive}
                  onChange={e => setExcludeProductionIncentive(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Exclude Production Incentive</span>
              </label>
            )}

            {reportNotice && (
              <span
                className={`font-medium ${
                  reportNotice.startsWith('Error:') ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {reportNotice}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Printable Report Content */}
      <div id="tapping-planner-report-pdf" className="space-y-6">
        {/* KPI Summary Strip */}
        {reportKind === 'site_difference' ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">
                {selectedDiffSiteReport ? 'Selected Site' : 'Sites Compared'}
              </p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {selectedDiffSiteReport
                  ? selectedDiffSiteReport.purchaseDatesCount
                  : differenceSummaryTotals.sitesCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                {selectedDiffSiteReport
                  ? `${selectedDiffSiteReport.siteBlock} · ${selectedDiffSiteReport.tappingDaysCount} tapping days`
                  : `${differenceSummaryTotals.purchaseCount} purchases · ${differenceSummaryTotals.tappingEntriesCount} tapping entries`}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">Tapped Wet Weight</p>
              <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                {formatKg(
                  selectedDiffSiteReport
                    ? selectedDiffSiteReport.totalTappedWetKg
                    : differenceSummaryTotals.totalTappedWetKg
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                From Daily Tapping Entry
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">Latex Purchase &amp; Balance</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {formatKg(
                  selectedDiffSiteReport
                    ? selectedDiffSiteReport.totalPurchaseWetKg
                    : differenceSummaryTotals.totalPurchaseWetKg
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                Site Bal. Stock{' '}
                {formatKg(
                  selectedDiffSiteReport
                    ? selectedDiffSiteReport.totalBalanceStockKg
                    : differenceSummaryTotals.totalBalanceStockKg
                )}{' '}
                · Dry{' '}
                {formatKg(
                  selectedDiffSiteReport
                    ? selectedDiffSiteReport.totalDryWeightKg
                    : differenceSummaryTotals.totalDryWeightKg
                )}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">Total Difference</p>
              {(() => {
                const diffVal = selectedDiffSiteReport
                  ? selectedDiffSiteReport.totalDifferenceKg
                  : differenceSummaryTotals.totalDifferenceKg;
                return (
                  <p
                    className={`text-2xl font-bold mt-1 tabular-nums ${
                      diffVal > 0
                        ? 'text-amber-700'
                        : diffVal < 0
                        ? 'text-blue-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatKg(diffVal)}
                  </p>
                );
              })()}
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tapped − Purchase − Site Balance Stock
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">Sites Covered</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {reportSummary.sitesCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {reportSummary.consolidatedSitesCount} multi-tapper consolidated · {reportSummary.entriesCount} entries
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">Active Tappers</p>
              <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                {reportSummary.tappersCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {formatNumber(reportSummary.trees)} trees tapped
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">Total Production</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {formatKg(reportSummary.latex)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                Scrap {formatKg(reportSummary.scrap)} · Yield {reportSummary.yieldPer100.toFixed(1)} kg/100T
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-500">
                {reportKind === 'tapper_wise' ? 'Net Total Payout' : 'Total Payout'}
              </p>
              <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {formatCurrency(
                  reportKind === 'tapper_wise'
                    ? activeTableTotals.totalPayout
                    : reportSummary.totalPayout
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {reportKind === 'tapper_wise'
                  ? `Gross ${formatCurrency(activeTableTotals.totalGrossPayout)} − Adv ${formatCurrency(activeTableTotals.totalAdvance)}`
                  : `Sal ${formatCurrency(reportSummary.salary)} + Prod.Inc ${formatCurrency(reportSummary.productionIncentive)} + Other ${formatCurrency(reportSummary.otherIncentivesAndBata)}`}
              </p>
            </div>
          </div>
        )}

        {/* Report Table Card */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {reportKind === 'site_difference'
                  ? selectedDiffSiteReport
                    ? `Purchase Date Wise Difference Report · ${selectedDiffSiteReport.siteBlock} · ${dateRangeLabel}`
                    : `Site Wise Difference Report (Total Consolidation) · ${dateRangeLabel}`
                  : reportKind === 'site_wise'
                  ? `Site Wise Consolidated Report · ${dateRangeLabel}`
                  : `Tapper Wise Report · ${dateRangeLabel}`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {reportKind === 'site_difference'
                  ? selectedDiffSiteReport
                    ? `${selectedDiffSiteReport.purchaseDateRows.length} purchase-date periods · Difference = Tapped Wet Weight − Latex Purchase − Site Balance Stock`
                    : `${displayedDifferenceSiteRows.length} ${displayedDifferenceSiteRows.length === 1 ? 'site' : 'sites'} · Click any site row to generate its Purchase Date Wise Difference Report`
                  : reportKind === 'site_wise'
                  ? `${displayedSiteRows.length} ${displayedSiteRows.length === 1 ? 'site' : 'sites'} (${reportSummary.consolidatedSitesCount} with multiple tappers consolidated) · Click any site row to inspect tapper breakdown`
                  : `${displayedTapperRows.length} ${displayedTapperRows.length === 1 ? 'tapper' : 'tappers'} · Click any tapper row to inspect site breakdown`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {reportKind === 'site_wise' && reportSummary.consolidatedSitesCount > 0 && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyConsolidatedSites}
                    onChange={e => setOnlyConsolidatedSites(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Multi-tapper consolidated only ({reportSummary.consolidatedSitesCount})</span>
                </label>
              )}

              {/* Report Type Switcher */}
              <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setReportKind('site_wise')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    reportKind === 'site_wise'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Site Wise Report ({siteReportRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportKind('tapper_wise')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    reportKind === 'tapper_wise'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Tapper Wise Report ({tapperReportRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportKind('site_difference')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    reportKind === 'site_difference'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Site Wise Difference Report ({differenceSiteRows.length})</span>
                </button>
              </div>
            </div>
          </div>

          {reportKind === 'site_difference' && selectedDiffSiteReport && (
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDiffSiteKey(null);
                    setExpandedDiffDateKeys([]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Total Consolidation Report</span>
                </button>

                <select
                  aria-label="Switch site for purchase date wise difference report"
                  value={selectedDiffSiteReport.siteKey}
                  onChange={e => {
                    setSelectedDiffSiteKey(e.target.value || null);
                    setExpandedDiffDateKeys([]);
                  }}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  {displayedDifferenceSiteRows.map(s => (
                    <option key={s.siteKey} value={s.siteKey}>
                      {s.siteBlock} (Diff: {formatKg(s.totalDifferenceKg)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 tabular-nums">
                <span>
                  Tapped: <strong className="text-slate-900">{formatKg(selectedDiffSiteReport.totalTappedWetKg)}</strong>
                </span>
                <span>
                  Purchased: <strong className="text-slate-900">{formatKg(selectedDiffSiteReport.totalPurchaseWetKg)}</strong>
                </span>
                <span>
                  Balance Stock: <strong className="text-slate-900">{formatKg(selectedDiffSiteReport.totalBalanceStockKg)}</strong>
                </span>
                <span>
                  Difference:{' '}
                  <strong
                    className={
                      selectedDiffSiteReport.totalDifferenceKg > 0
                        ? 'text-amber-700'
                        : selectedDiffSiteReport.totalDifferenceKg < 0
                        ? 'text-blue-700'
                        : 'text-emerald-700'
                    }
                  >
                    {formatKg(selectedDiffSiteReport.totalDifferenceKg)}
                  </strong>
                </span>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            {reportKind === 'site_difference' ? (
              selectedDiffSiteReport ? (
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="py-3 px-3 w-8" />
                      <th className="py-3 px-3 whitespace-nowrap">Purchase Date</th>
                      <th className="py-3 px-3 whitespace-nowrap">Tapping Period Covered</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Tapping Entries</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Barrels</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Tapped Wet Weight (Kg)</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Latex Purchase (Kg)</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Site Balance Stock (Kg)</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Difference (Kg)</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Dry Weight (Kg)</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Avg DRC (%)</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Purchase Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedDiffSiteReport.purchaseDateRows.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-10 px-4 text-center text-slate-500">
                          No Daily Tapping Entry or Latex Purchase records found for {selectedDiffSiteReport.siteBlock} in {dateRangeLabel}.
                        </td>
                      </tr>
                    ) : (
                      selectedDiffSiteReport.purchaseDateRows.map(dRow => {
                        const isExpanded = expandedDiffDateKeys.includes(dRow.rowKey);
                        return (
                          <React.Fragment key={dRow.rowKey}>
                            <tr
                              onClick={() => toggleExpandDiffDate(dRow.rowKey)}
                              className={`cursor-pointer transition-colors ${
                                dRow.isPendingAfterPurchase
                                  ? 'bg-amber-50/40 hover:bg-amber-50/80'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-slate-400">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-blue-600" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                                {dRow.dateLabel}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                                {dRow.windowLabel}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums">
                                {formatNumber(dRow.tappingEntriesCount)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums">
                                {formatNumber(dRow.barrelsCount)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-blue-800">
                                {formatKg(dRow.tappedWetKg)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">
                                {formatKg(dRow.purchaseWetKg)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-700">
                                {formatKg(dRow.balanceStockKg)}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                                  dRow.differenceKg > 0
                                    ? 'text-amber-700'
                                    : dRow.differenceKg < 0
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {formatKg(dRow.differenceKg)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                {formatKg(dRow.dryWeightKg)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                                {dRow.avgDrc > 0 ? `${dRow.avgDrc.toFixed(1)}%` : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-900">
                                {formatCurrency(dRow.amount)}
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-slate-50/90">
                                <td colSpan={12} className="px-6 py-3">
                                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    <div>
                                      <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                                        Daily Tapping Entries ({dRow.tappingEntries.length})
                                      </p>
                                      {dRow.tappingEntries.length === 0 ? (
                                        <p className="text-[11px] text-slate-500 bg-white border border-slate-200 px-3 py-2">
                                          No tapping entries in this window.
                                        </p>
                                      ) : (
                                        <table className="w-full text-left text-[11px] text-slate-700 border border-slate-200 bg-white">
                                          <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                                            <tr>
                                              <th className="py-1.5 px-2.5">Date</th>
                                              <th className="py-1.5 px-2.5">Tapper</th>
                                              <th className="py-1.5 px-2.5 text-right">Trees</th>
                                              <th className="py-1.5 px-2.5 text-right">Latex Wet (Kg)</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {dRow.tappingEntries.map(te => (
                                              <tr key={te.id}>
                                                <td className="py-1.5 px-2.5 tabular-nums whitespace-nowrap">
                                                  {formatDDMMYY(te.isoDate || te.date)}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-medium text-slate-900">
                                                  {te.tapper || '—'}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums">
                                                  {formatNumber(te.noOfTrees)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                                                  {formatKg(te.latex)}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>

                                    <div>
                                      <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                                        Latex Purchase Entries ({dRow.purchaseRecords.length})
                                      </p>
                                      {dRow.purchaseRecords.length === 0 ? (
                                        <p className="text-[11px] text-slate-500 bg-white border border-slate-200 px-3 py-2">
                                          Purchase is zero — tapped wet weight ({formatKg(dRow.tappedWetKg)}) is counted as Site Balance Stock with 0 difference.
                                        </p>
                                      ) : (
                                        <table className="w-full text-left text-[11px] text-slate-700 border border-slate-200 bg-white">
                                          <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                                            <tr>
                                              <th className="py-1.5 px-2.5">Date</th>
                                              <th className="py-1.5 px-2.5 text-right">Barrels</th>
                                              <th className="py-1.5 px-2.5 text-right">Wet (Kg)</th>
                                              <th className="py-1.5 px-2.5 text-right">Bal Stock (Kg)</th>
                                              <th className="py-1.5 px-2.5 text-right">Dry (Kg)</th>
                                              <th className="py-1.5 px-2.5 text-right">Amount</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {dRow.purchaseRecords.map(lp => (
                                              <tr key={lp.id}>
                                                <td className="py-1.5 px-2.5 tabular-nums whitespace-nowrap">
                                                  {formatDDMMYY(lp.isoDate || lp.date)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums">
                                                  {formatNumber(lp.noOfBarrels)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                                                  {formatKg(lp.wetWeight)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums">
                                                  {formatKg(lp.addedBalanceStock)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums">
                                                  {formatKg(lp.dryWeight)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                                                  {formatCurrency(lp.amount)}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                  {selectedDiffSiteReport.purchaseDateRows.length > 0 && (
                    <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                      <tr>
                        <td colSpan={3} className="py-3 px-4 text-xs">
                          Site Totals ({selectedDiffSiteReport.siteBlock})
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatNumber(selectedDiffSiteReport.tappingEntriesCount)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatNumber(selectedDiffSiteReport.totalBarrels)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-blue-800">
                          {formatKg(selectedDiffSiteReport.totalTappedWetKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatKg(selectedDiffSiteReport.totalPurchaseWetKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatKg(selectedDiffSiteReport.totalBalanceStockKg)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right tabular-nums ${
                            selectedDiffSiteReport.totalDifferenceKg > 0
                              ? 'text-amber-700'
                              : selectedDiffSiteReport.totalDifferenceKg < 0
                              ? 'text-blue-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatKg(selectedDiffSiteReport.totalDifferenceKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatKg(selectedDiffSiteReport.totalDryWeightKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {selectedDiffSiteReport.avgDrc > 0
                            ? `${selectedDiffSiteReport.avgDrc.toFixed(1)}%`
                            : '—'}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatCurrency(selectedDiffSiteReport.totalAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              ) : (
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      {(
                        [
                          { key: 'siteBlock', label: 'Site // Block', align: 'left' },
                          { key: 'tappingDaysCount', label: 'Tapping Days', align: 'right' },
                          { key: 'purchaseDatesCount', label: 'Purchase Dates', align: 'right' },
                          { key: 'totalTappedWetKg', label: 'Tapped Wet Weight (Kg)', align: 'right' },
                          { key: 'totalPurchaseWetKg', label: 'Latex Purchase (Kg)', align: 'right' },
                          { key: 'totalBalanceStockKg', label: 'Site Balance Stock (Kg)', align: 'right' },
                          { key: 'totalDifferenceKg', label: 'Difference (Kg)', align: 'right' },
                          { key: 'totalDryWeightKg', label: 'Dry Weight (Kg)', align: 'right' },
                          { key: 'totalAmount', label: 'Purchase Amount', align: 'right' }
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
                            onClick={() => toggleDiffSiteSort(col.key)}
                            className={`group inline-flex items-center gap-1 font-semibold hover:text-slate-900 transition-colors ${
                              diffSiteSort.key === col.key ? 'text-blue-700' : 'text-slate-500'
                            } ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                          >
                            <span>{col.label}</span>
                            {renderDiffSiteSortIcon(col.key)}
                          </button>
                        </th>
                      ))}
                      <th className="py-3 px-3 text-right whitespace-nowrap">Date Report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedDifferenceSiteRows.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-10 px-4 text-center text-slate-500">
                          No Daily Tapping Entry or Latex Purchase records found for {dateRangeLabel}. Select a different date range or clear filters.
                        </td>
                      </tr>
                    ) : (
                      displayedDifferenceSiteRows.map(row => (
                        <tr
                          key={row.siteKey}
                          onClick={() => {
                            setSelectedDiffSiteKey(row.siteKey);
                            setExpandedDiffDateKeys([]);
                          }}
                          className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">{row.siteBlock}</div>
                            {(row.area || row.district || row.supervisor) && (
                              <div className="text-[11px] text-slate-500">
                                {[row.area, row.district].filter(Boolean).join(' · ') || '—'}
                                {row.supervisor ? ` · Sup: ${row.supervisor}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            {formatNumber(row.tappingDaysCount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            {formatNumber(row.purchaseDatesCount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-blue-800">
                            {formatKg(row.totalTappedWetKg)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">
                            {formatKg(row.totalPurchaseWetKg)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-700">
                            {formatKg(row.totalBalanceStockKg)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                              row.totalDifferenceKg > 0
                                ? 'text-amber-700'
                                : row.totalDifferenceKg < 0
                                ? 'text-blue-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {formatKg(row.totalDifferenceKg)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {formatKg(row.totalDryWeightKg)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-900">
                            {formatCurrency(row.totalAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
                              <span>Date Wise</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {displayedDifferenceSiteRows.length > 0 && (
                    <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                      <tr>
                        <td className="py-3 px-3 text-xs">
                          Consolidated Totals ({differenceSummaryTotals.sitesCount}{' '}
                          {differenceSummaryTotals.sitesCount === 1 ? 'site' : 'sites'})
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-500">
                          {formatNumber(differenceSummaryTotals.tappingEntriesCount)} entries
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatNumber(differenceSummaryTotals.purchaseDatesCount)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-blue-800">
                          {formatKg(differenceSummaryTotals.totalTappedWetKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatKg(differenceSummaryTotals.totalPurchaseWetKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatKg(differenceSummaryTotals.totalBalanceStockKg)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right tabular-nums ${
                            differenceSummaryTotals.totalDifferenceKg > 0
                              ? 'text-amber-700'
                              : differenceSummaryTotals.totalDifferenceKg < 0
                              ? 'text-blue-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatKg(differenceSummaryTotals.totalDifferenceKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatKg(differenceSummaryTotals.totalDryWeightKg)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatCurrency(differenceSummaryTotals.totalAmount)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              )
            ) : reportKind === 'site_wise' ? (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-3 w-8" />
                    {(
                      [
                        { key: 'siteBlock', label: 'Site // Block', align: 'left' },
                        { key: 'tapperCount', label: 'Tapper(s) Consolidated', align: 'left' },
                        { key: 'tapping', label: 'Tapping', align: 'left' },
                        { key: 'totalTrees', label: 'Trees', align: 'right' },
                        { key: 'totalLatex', label: 'Latex (Kg)', align: 'right' },
                        { key: 'totalScrap', label: 'Scrap (Kg)', align: 'right' },
                        { key: 'yieldPer100Trees', label: 'Yield / 100T', align: 'right' },
                        { key: 'totalSalary', label: 'Base Salary', align: 'right' },
                        { key: 'totalProductionIncentive', label: 'Prod. Incentive', align: 'right' },
                        { key: 'totalOtherIncentivesAndBata', label: 'Other Inc. & Bata', align: 'right' },
                        { key: 'totalPayout', label: 'Total Payout', align: 'right' }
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
                          onClick={() => toggleSiteSort(col.key)}
                          className={`group inline-flex items-center gap-1 font-semibold hover:text-slate-900 transition-colors ${
                            siteSort.key === col.key ? 'text-blue-700' : 'text-slate-500'
                          } ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                        >
                          <span>{col.label}</span>
                          {renderSiteSortIcon(col.key)}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedSiteRows.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-10 px-4 text-center text-slate-500">
                        No Daily Tapping Entry records found for {dateRangeLabel}. Select a different date range or clear filters.
                      </td>
                    </tr>
                  ) : (
                    displayedSiteRows.map(row => {
                      const isExpanded = expandedSiteKeys.includes(row.siteKey);
                      return (
                        <React.Fragment key={row.siteKey}>
                          <tr
                            onClick={() => toggleExpandSite(row.siteKey)}
                            className={`cursor-pointer transition-colors ${
                              row.isConsolidated
                                ? 'bg-blue-50/35 hover:bg-blue-50/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-slate-400">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-blue-600" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{row.siteBlock}</div>
                              <div className="text-[11px] text-slate-500">
                                {[row.area, row.district].filter(Boolean).join(' · ') || '—'}
                                {row.supervisor ? ` · Sup: ${row.supervisor}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-800">
                                {row.tappersList.join(', ')}
                              </div>
                              {row.isConsolidated && (
                                <div className="text-[11px] font-semibold text-blue-700 tabular-nums">
                                  Consolidated · {row.tapperCount} tappers
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                              {row.tapping}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-medium">
                              {formatNumber(row.totalTrees)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">
                              {formatKg(row.totalLatex)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {formatKg(row.totalScrap)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {row.yieldPer100Trees.toFixed(1)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                              {formatCurrency(row.totalSalary)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-medium text-blue-800">
                              {formatCurrency(row.totalProductionIncentive)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                              {formatCurrency(row.totalOtherIncentivesAndBata)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                              {formatCurrency(row.totalPayout)}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/90">
                              <td colSpan={12} className="px-6 py-3">
                                <div className="text-[11px] font-semibold text-slate-600 mb-2">
                                  Tapper Breakdown Consolidated into {row.siteBlock} ({row.tapperBreakdown.length}{' '}
                                  {row.tapperBreakdown.length === 1 ? 'tapper' : 'tappers'})
                                </div>
                                <table className="w-full text-left text-[11px] text-slate-700 border border-slate-200 bg-white">
                                  <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                                    <tr>
                                      <th className="py-2 px-3">Tapper</th>
                                      <th className="py-2 px-3 text-right">Trees</th>
                                      <th className="py-2 px-3 text-right">Latex (Kg)</th>
                                      <th className="py-2 px-3 text-right">Scrap (Kg)</th>
                                      <th className="py-2 px-3 text-right">Yield / 100T</th>
                                      <th className="py-2 px-3 text-right">Base Salary</th>
                                      <th className="py-2 px-3 text-right">Prod. Incentive</th>
                                      <th className="py-2 px-3 text-right">Other Inc. &amp; Bata</th>
                                      <th className="py-2 px-3 text-right">Total Payout</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.tapperBreakdown.map(tb => (
                                      <tr key={tb.tapper}>
                                        <td className="py-1.5 px-3 font-semibold text-slate-900">
                                          {tb.tapper}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatNumber(tb.totalTrees)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums font-semibold">
                                          {formatKg(tb.totalLatex)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatKg(tb.totalScrap)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {(tb.totalTrees > 0 ? (tb.totalLatex / tb.totalTrees) * 100 : 0).toFixed(1)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatCurrency(tb.totalSalary)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums font-medium text-blue-800">
                                          {formatCurrency(tb.totalProductionIncentive)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatCurrency(tb.totalOtherIncentivesAndBata)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums font-bold text-slate-900">
                                          {formatCurrency(tb.totalPayout)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                {displayedSiteRows.length > 0 && (
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                    <tr>
                      <td colSpan={4} className="py-3 px-4 text-xs">
                        Consolidated Totals ({displayedSiteRows.length}{' '}
                        {displayedSiteRows.length === 1 ? 'site' : 'sites'})
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatNumber(activeTableTotals.totalTrees)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatKg(activeTableTotals.totalLatex)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatKg(activeTableTotals.totalScrap)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {activeTableTotals.totalTrees > 0
                          ? ((activeTableTotals.totalLatex / activeTableTotals.totalTrees) * 100).toFixed(1)
                          : '0.0'}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatCurrency(activeTableTotals.totalSalary)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-blue-800">
                        {formatCurrency(activeTableTotals.totalProductionIncentive)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatCurrency(activeTableTotals.totalOtherIncentivesAndBata)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatCurrency(activeTableTotals.totalPayout)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            ) : (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-3 w-8" />
                    {(
                      [
                        { key: 'tapper', label: 'Tapper Name', align: 'left' },
                        { key: 'sitesCount', label: 'Sites Worked', align: 'left' },
                        { key: 'totalTrees', label: 'Trees', align: 'right' },
                        { key: 'totalLatex', label: 'Latex (Kg)', align: 'right' },
                        { key: 'totalScrap', label: 'Scrap (Kg)', align: 'right' },
                        { key: 'yieldPer100Trees', label: 'Yield / 100T', align: 'right' },
                        { key: 'totalSalary', label: 'Base Salary', align: 'right' },
                        { key: 'totalProductionIncentive', label: 'Prod. Incentive', align: 'right' },
                        { key: 'totalOtherIncentivesAndBata', label: 'Other Inc. & Bata', align: 'right' },
                        { key: 'totalAdvance', label: 'Advance', align: 'right' },
                        { key: 'totalPayout', label: 'Total Payout', align: 'right' },
                        { key: 'avgPayoutPerDay', label: 'Avg / Day', align: 'right' }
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
                          onClick={() => toggleTapperSort(col.key)}
                          className={`group inline-flex items-center gap-1 font-semibold hover:text-slate-900 transition-colors ${
                            tapperSort.key === col.key ? 'text-blue-700' : 'text-slate-500'
                          } ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                        >
                          <span>{col.label}</span>
                          {renderTapperSortIcon(col.key)}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedTapperRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-10 px-4 text-center text-slate-500">
                        No Daily Tapping Entry records found for {dateRangeLabel}. Select a different date range or clear filters.
                      </td>
                    </tr>
                  ) : (
                    displayedTapperRows.map(row => {
                      const isExpanded = expandedTapperKeys.includes(row.tapperKey);
                      return (
                        <React.Fragment key={row.tapperKey}>
                          <tr
                            onClick={() => toggleExpandTapper(row.tapperKey)}
                            className="cursor-pointer hover:bg-slate-50 transition-colors"
                          >
                            <td className="py-2.5 px-3 text-slate-400">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-blue-600" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              {row.tapper}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-800">
                                {row.sitesList.join(', ')}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {row.sitesCount} {row.sitesCount === 1 ? 'site' : 'sites'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-medium">
                              {formatNumber(row.totalTrees)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">
                              {formatKg(row.totalLatex)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {formatKg(row.totalScrap)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {row.yieldPer100Trees.toFixed(1)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                              {formatCurrency(row.totalSalary)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-medium text-blue-800">
                              {formatCurrency(row.totalProductionIncentive)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                              {formatCurrency(row.totalOtherIncentivesAndBata)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right tabular-nums font-medium ${
                                row.totalAdvance > 0
                                  ? 'text-amber-700'
                                  : row.totalAdvance < 0
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {formatCurrency(row.totalAdvance)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                                row.totalPayout < 0 ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {formatCurrency(row.totalPayout)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {formatCurrency(row.avgPayoutPerDay)}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/90">
                              <td colSpan={13} className="px-6 py-3">
                                <div className="text-[11px] font-semibold text-slate-600 mb-2">
                                  Site Breakdown for {row.tapper} ({row.siteBreakdown.length}{' '}
                                  {row.siteBreakdown.length === 1 ? 'site' : 'sites'})
                                </div>
                                <table className="w-full text-left text-[11px] text-slate-700 border border-slate-200 bg-white">
                                  <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                                    <tr>
                                      <th className="py-2 px-3">Site // Block</th>
                                      <th className="py-2 px-3">Tapping</th>
                                      <th className="py-2 px-3 text-right">Trees</th>
                                      <th className="py-2 px-3 text-right">Latex (Kg)</th>
                                      <th className="py-2 px-3 text-right">Scrap (Kg)</th>
                                      <th className="py-2 px-3 text-right">Yield / 100T</th>
                                      <th className="py-2 px-3 text-right">Base Salary</th>
                                      <th className="py-2 px-3 text-right">Prod. Incentive</th>
                                      <th className="py-2 px-3 text-right">Other Inc. &amp; Bata</th>
                                      <th className="py-2 px-3 text-right">Site Payout</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.siteBreakdown.map(sb => (
                                      <tr key={sb.siteBlock}>
                                        <td className="py-1.5 px-3 font-semibold text-slate-900">
                                          {sb.siteBlock}
                                        </td>
                                        <td className="py-1.5 px-3 text-slate-600">
                                          {sb.tapping}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatNumber(sb.totalTrees)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums font-semibold">
                                          {formatKg(sb.totalLatex)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatKg(sb.totalScrap)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {(sb.totalTrees > 0 ? (sb.totalLatex / sb.totalTrees) * 100 : 0).toFixed(1)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatCurrency(sb.totalSalary)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums font-medium text-blue-800">
                                          {formatCurrency(sb.totalProductionIncentive)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums">
                                          {formatCurrency(sb.totalOtherIncentivesAndBata)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right tabular-nums font-bold text-slate-900">
                                          {formatCurrency(sb.totalPayout)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                  <tfoot className="bg-slate-50 border-t border-slate-200 text-[11px] font-semibold text-slate-800">
                                    <tr>
                                      <td colSpan={9} className="py-1.5 px-3 text-right text-slate-600">
                                        Gross Payout ({formatCurrency(row.grossPayout)}) − Advance from Sheet4 ({formatCurrency(row.totalAdvance)}) = Net Total Payout
                                      </td>
                                      <td className={`py-1.5 px-3 text-right tabular-nums font-bold ${row.totalPayout < 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                                        {formatCurrency(row.totalPayout)}
                                      </td>
                                    </tr>
                                  </tfoot>
                                </table>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                {displayedTapperRows.length > 0 && (
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                    <tr>
                      <td colSpan={3} className="py-3 px-4 text-xs">
                        Tapper Totals ({displayedTapperRows.length}{' '}
                        {displayedTapperRows.length === 1 ? 'tapper' : 'tappers'})
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatNumber(activeTableTotals.totalTrees)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatKg(activeTableTotals.totalLatex)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatKg(activeTableTotals.totalScrap)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {activeTableTotals.totalTrees > 0
                          ? ((activeTableTotals.totalLatex / activeTableTotals.totalTrees) * 100).toFixed(1)
                          : '0.0'}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatCurrency(activeTableTotals.totalSalary)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-blue-800">
                        {formatCurrency(activeTableTotals.totalProductionIncentive)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatCurrency(activeTableTotals.totalOtherIncentivesAndBata)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-amber-700">
                        {formatCurrency(activeTableTotals.totalAdvance)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatCurrency(activeTableTotals.totalPayout)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
