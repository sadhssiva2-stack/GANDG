import React, { useEffect, useMemo, useState } from 'react';
import {
  DataEntryStore,
  LatexPurchaseRecord,
  MasterEntityRecord,
  ScrapPurchaseRecord,
  SiteBalanceStockRecord,
  TappingRecord
} from '../types';
import {
  exportToCSV,
  formatCurrency,
  formatDDMMYY,
  formatKg,
  formatNumber
} from '../utils/dataProcessor';
import {
  formatIsoToDisplayDashDate,
  normalizeMasterDirectory
} from '../utils/dataEntryStore';
import {
  fetchLiveLatexPurchaseRecords,
  fetchLiveScrapPurchaseRecords,
  fetchLiveSiteRecords
} from '../utils/csvParser';
import {
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleSignIn,
  initGoogleAuth
} from '../utils/googleAuth';
import { readSitesFromGoogleSheet } from '../utils/siteSheetApi';
import {
  appendLatexPurchaseToGoogleSheet,
  deleteLatexPurchaseFromGoogleSheet,
  readLatexPurchasesFromGoogleSheet,
  syncLatexPurchasesToGoogleSheet,
  updateLatexPurchaseInGoogleSheet
} from '../utils/latexPurchaseSheetApi';
import {
  appendScrapPurchaseToGoogleSheet,
  deleteScrapPurchaseFromGoogleSheet,
  readScrapPurchasesFromGoogleSheet,
  syncScrapPurchasesToGoogleSheet,
  updateScrapPurchaseInGoogleSheet
} from '../utils/scrapPurchaseSheetApi';
import { syncWithAppsScript, markAppsScriptSyncedIds } from '../utils/appsScriptSync';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Droplet,
  Layers,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Table,
  Trash2,
  X
} from 'lucide-react';

interface LatexPurchaseViewProps {
  sheet1Records: TappingRecord[];
  store: DataEntryStore;
  onUpdateStore: (nextStore: DataEntryStore, options?: { skipAutoSync?: boolean }) => Promise<void> | void;
  spreadsheetId: string;
  onSyncSheet?: () => Promise<void> | void;
  isSyncingSheet?: boolean;
}

type PurchaseCategoryTab = 'latex' | 'scrap';
type SubViewMode = 'ledger' | 'sites';
type LatexSortField =
  | 'isoDate'
  | 'site'
  | 'noOfBarrels'
  | 'wetWeight'
  | 'drc'
  | 'dryWeight'
  | 'rate'
  | 'amount'
  | 'addedBalanceStock'
  | 'siteBalanceStock';

type ScrapSortField =
  | 'isoDate'
  | 'site'
  | 'noOfBags'
  | 'scrapWeight'
  | 'rate'
  | 'amount'
  | 'addedBalanceStock'
  | 'siteBalanceStock';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeSiteKey(name: string): string {
  return name.trim().toLowerCase();
}

export const LatexPurchaseView: React.FC<LatexPurchaseViewProps> = ({
  sheet1Records,
  store,
  onUpdateStore,
  spreadsheetId,
  onSyncSheet,
  isSyncingSheet = false
}) => {
  const [categoryTab, setCategoryTab] = useState<PurchaseCategoryTab>('latex');
  const [subView, setSubView] = useState<SubViewMode>('ledger');
  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());

  // Google Sheet live data states
  const [googleSites, setGoogleSites] = useState<MasterEntityRecord[]>([]);
  const [googleLatexRows, setGoogleLatexRows] = useState<LatexPurchaseRecord[]>([]);
  const [googleScrapRows, setGoogleScrapRows] = useState<ScrapPurchaseRecord[]>([]);
  const [isLoadingSheetData, setIsLoadingSheetData] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ tone: 'success' | 'warn' | 'error'; text: string } | null>(null);

  // Latex Purchase Form State
  const [editingLatex, setEditingLatex] = useState<LatexPurchaseRecord | null>(null);
  const [lDateIso, setLDateIso] = useState<string>(getTodayIso);
  const [lSiteSelect, setLSiteSelect] = useState<string>('');
  const [lCustomSite, setLCustomSite] = useState<string>('');
  const [lBarrels, setLBarrels] = useState<string>('');
  const [lWetWeight, setLWetWeight] = useState<string>('');
  const [lDrc, setLDrc] = useState<string>('32');
  const [lDryWeight, setLDryWeight] = useState<string>('');
  const [lRate, setLRate] = useState<string>('');
  const [lAmount, setLAmount] = useState<string>('');
  const [lAutoCalc, setLAutoCalc] = useState<boolean>(true);
  const [lAddBalanceKg, setLAddBalanceKg] = useState<string>('');
  const [lRemarks, setLRemarks] = useState<string>('');

  // Scrap Purchase Form State
  const [editingScrap, setEditingScrap] = useState<ScrapPurchaseRecord | null>(null);
  const [sDateIso, setSDateIso] = useState<string>(getTodayIso);
  const [sSiteSelect, setSSiteSelect] = useState<string>('');
  const [sCustomSite, setSCustomSite] = useState<string>('');
  const [sBags, setSBags] = useState<string>('');
  const [sScrapWeight, setSScrapWeight] = useState<string>('');
  const [sRate, setSRate] = useState<string>('');
  const [sAmount, setSAmount] = useState<string>('');
  const [sAutoCalc, setSAutoCalc] = useState<boolean>(true);
  const [sAddBalanceKg, setSAddBalanceKg] = useState<string>('');
  const [sRemarks, setSRemarks] = useState<string>('');

  // Standalone "Add Balance Stock in Site" Panel State
  const [showStockPanel, setShowStockPanel] = useState<boolean>(false);
  const [stockSite, setStockSite] = useState<string>('');
  const [stockMode, setStockMode] = useState<'add' | 'set'>('add');
  const [stockLatexKg, setStockLatexKg] = useState<string>('');
  const [stockScrapKg, setStockScrapKg] = useState<string>('');
  const [stockNote, setStockNote] = useState<string>('');

  // Filter, Sort, Pagination
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [latexSortField, setLatexSortField] = useState<LatexSortField>('isoDate');
  const [latexSortDir, setLatexSortDir] = useState<'asc' | 'desc'>('desc');
  const [scrapSortField, setScrapSortField] = useState<ScrapSortField>('isoDate');
  const [scrapSortDir, setScrapSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;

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

  const refreshAllFromGoogleSheet = async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    setIsLoadingSheetData(true);
    try {
      const [sitesRes, latexRes, scrapRes] = await Promise.allSettled([
        token
          ? readSitesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveSiteRecords(targetSheetUrl).then(r => r.data || []),
        token
          ? readLatexPurchasesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveLatexPurchaseRecords(targetSheetUrl).then(r => r.data || []),
        token
          ? readScrapPurchasesFromGoogleSheet(token, spreadsheetId)
          : fetchLiveScrapPurchaseRecords(targetSheetUrl).then(r => r.data || [])
      ]);

      if (sitesRes.status === 'fulfilled' && Array.isArray(sitesRes.value)) {
        setGoogleSites(sitesRes.value);
      }
      if (latexRes.status === 'fulfilled' && Array.isArray(latexRes.value)) {
        setGoogleLatexRows(latexRes.value);
      }
      if (scrapRes.status === 'fulfilled' && Array.isArray(scrapRes.value)) {
        setGoogleScrapRows(scrapRes.value);
      }
    } catch (err) {
      console.warn('Error refreshing Google Sheet data:', err);
    } finally {
      setIsLoadingSheetData(false);
    }
  };

  useEffect(() => {
    void refreshAllFromGoogleSheet();
  }, [accessToken, spreadsheetId]);

  const normalizedMasters = useMemo(() => normalizeMasterDirectory(store.masters), [store.masters]);

  // Site / Supplier list loaded from Google Sheet Site page (+ fallback masters.site)
  const sitePageOptions = useMemo(() => {
    const map = new Map<string, string>();
    googleSites.forEach(s => {
      const n = (s.name || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    normalizedMasters.site.forEach(s => {
      const n = (s.name || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [googleSites, normalizedMasters.site]);

  // Merge local store records + Google Sheet Latex Purchase rows
  const allLatexPurchases = useMemo<LatexPurchaseRecord[]>(() => {
    const map = new Map<string, LatexPurchaseRecord>();
    googleLatexRows.forEach(r => map.set(r.id, r));
    (store.latexPurchases || []).forEach(r => map.set(r.id, r));
    return Array.from(map.values()).sort((a, b) => {
      const cmp = (b.isoDate || '').localeCompare(a.isoDate || '');
      if (cmp !== 0) return cmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [googleLatexRows, store.latexPurchases]);

  // Merge local store records + Google Sheet Scrap Purchase rows
  const allScrapPurchases = useMemo<ScrapPurchaseRecord[]>(() => {
    const map = new Map<string, ScrapPurchaseRecord>();
    googleScrapRows.forEach(r => map.set(r.id, r));
    (store.scrapPurchases || []).forEach(r => map.set(r.id, r));
    return Array.from(map.values()).sort((a, b) => {
      const cmp = (b.isoDate || '').localeCompare(a.isoDate || '');
      if (cmp !== 0) return cmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [googleScrapRows, store.scrapPurchases]);

  // Effective Site Balance Stock map (combines store.siteBalanceStocks + latest recorded siteBalanceStock from purchases)
  const siteBalanceMap = useMemo<Map<string, SiteBalanceStockRecord>>(() => {
    const map = new Map<string, SiteBalanceStockRecord>();
    const saved = store.siteBalanceStocks || {};
    Object.values(saved).forEach(entry => {
      if (entry?.site) {
        map.set(normalizeSiteKey(entry.site), entry);
      }
    });
    // Ensure any site from Google Sheet purchases with stored siteBalanceStock is visible if not explicitly set
    [...allLatexPurchases].reverse().forEach(lp => {
      const k = normalizeSiteKey(lp.site);
      if (!k) return;
      if (!map.has(k) && lp.siteBalanceStock > 0) {
        map.set(k, {
          site: lp.site,
          latexBalanceKg: lp.siteBalanceStock,
          scrapBalanceKg: 0,
          updatedAt: lp.updatedAt || lp.createdAt
        });
      }
    });
    [...allScrapPurchases].reverse().forEach(sp => {
      const k = normalizeSiteKey(sp.site);
      if (!k) return;
      const existing = map.get(k);
      if (!existing && sp.siteBalanceStock > 0) {
        map.set(k, {
          site: sp.site,
          latexBalanceKg: 0,
          scrapBalanceKg: sp.siteBalanceStock,
          updatedAt: sp.updatedAt || sp.createdAt
        });
      } else if (existing && existing.scrapBalanceKg === 0 && sp.siteBalanceStock > 0 && !saved[k]) {
        map.set(k, {
          ...existing,
          scrapBalanceKg: sp.siteBalanceStock
        });
      }
    });
    return map;
  }, [store.siteBalanceStocks, allLatexPurchases, allScrapPurchases]);

  const activeLatexSite = lSiteSelect === '__CUSTOM__' ? lCustomSite.trim() : lSiteSelect.trim();
  const activeScrapSite = sSiteSelect === '__CUSTOM__' ? sCustomSite.trim() : sSiteSelect.trim();

  const currentLatexSiteBalance = useMemo(() => {
    if (!activeLatexSite) return 0;
    return siteBalanceMap.get(normalizeSiteKey(activeLatexSite))?.latexBalanceKg || 0;
  }, [activeLatexSite, siteBalanceMap]);

  const currentScrapSiteBalance = useMemo(() => {
    if (!activeScrapSite) return 0;
    return siteBalanceMap.get(normalizeSiteKey(activeScrapSite))?.scrapBalanceKg || 0;
  }, [activeScrapSite, siteBalanceMap]);

  // Field tapped Latex & Scrap matching date + site
  const getTappedMatch = (targetSite: string, targetIsoDate: string) => {
    const key = normalizeSiteKey(targetSite);
    if (!key || !targetIsoDate) return null;
    let totalLatex = 0;
    let totalScrap = 0;
    let totalTrees = 0;
    let count = 0;

    (store.dailyTappingEntries || []).forEach(entry => {
      if (entry.isoDate === targetIsoDate && normalizeSiteKey(entry.siteBlock) === key) {
        totalLatex += Number(entry.latex) || 0;
        totalScrap += Number(entry.scrap) || 0;
        totalTrees += Number(entry.noOfTrees) || 0;
        count += 1;
      }
    });

    if (count === 0) {
      sheet1Records.forEach(rec => {
        if (rec.isoDate === targetIsoDate && normalizeSiteKey(rec.siteBlock) === key) {
          totalLatex += Number(rec.latex) || 0;
          totalScrap += Number(rec.scrap) || 0;
          totalTrees += Number(rec.noOfTrees) || 0;
          count += 1;
        }
      });
    }

    return count > 0 ? { totalLatex, totalScrap, totalTrees, count } : null;
  };

  const latexTappedMatch = useMemo(
    () => getTappedMatch(activeLatexSite, lDateIso),
    [activeLatexSite, lDateIso, store.dailyTappingEntries, sheet1Records]
  );

  const scrapTappedMatch = useMemo(
    () => getTappedMatch(activeScrapSite, sDateIso),
    [activeScrapSite, sDateIso, store.dailyTappingEntries, sheet1Records]
  );

  // Calculations
  const recalcLatex = (nextWet: string, nextDrc: string, nextRate: string, shouldAuto: boolean) => {
    if (!shouldAuto) return;
    const w = parseFloat(nextWet);
    const d = parseFloat(nextDrc);
    const r = parseFloat(nextRate);
    if (!isNaN(w) && !isNaN(d)) {
      const calcDry = Math.round(((w * d) / 100) * 100) / 100;
      setLDryWeight(calcDry.toString());
      if (!isNaN(r)) {
        setLAmount((Math.round(calcDry * r * 100) / 100).toString());
      } else {
        setLAmount('');
      }
    } else {
      setLDryWeight('');
      setLAmount('');
    }
  };

  const recalcScrap = (nextWeight: string, nextRate: string, shouldAuto: boolean) => {
    if (!shouldAuto) return;
    const w = parseFloat(nextWeight);
    const r = parseFloat(nextRate);
    if (!isNaN(w) && !isNaN(r)) {
      setSAmount((Math.round(w * r * 100) / 100).toString());
    } else {
      setSAmount('');
    }
  };

  const resetLatexForm = () => {
    setEditingLatex(null);
    setLDateIso(getTodayIso());
    setLSiteSelect('');
    setLCustomSite('');
    setLBarrels('');
    setLWetWeight('');
    setLDrc('32');
    setLDryWeight('');
    setLRate('');
    setLAmount('');
    setLAutoCalc(true);
    setLAddBalanceKg('');
    setLRemarks('');
  };

  const resetScrapForm = () => {
    setEditingScrap(null);
    setSDateIso(getTodayIso());
    setSSiteSelect('');
    setSCustomSite('');
    setSBags('');
    setSScrapWeight('');
    setSRate('');
    setSAmount('');
    setSAutoCalc(true);
    setSAddBalanceKg('');
    setSRemarks('');
  };

  const handleConnectGoogle = async () => {
    try {
      const result = await googleSignIn();
      setAccessToken(result.accessToken);
      setBanner({ tone: 'success', text: `Connected to Google Sheet as ${result.user.email}.` });
      await refreshAllFromGoogleSheet(result.accessToken);
    } catch (err: any) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Google Sign-In failed.'
      });
    }
  };

  const startEditLatex = (rec: LatexPurchaseRecord) => {
    setCategoryTab('latex');
    setEditingLatex(rec);
    setLDateIso(rec.isoDate || getTodayIso());
    const matchedSite = sitePageOptions.find(s => normalizeSiteKey(s) === normalizeSiteKey(rec.site));
    if (matchedSite) {
      setLSiteSelect(matchedSite);
      setLCustomSite('');
    } else {
      setLSiteSelect('__CUSTOM__');
      setLCustomSite(rec.site || '');
    }
    setLBarrels(rec.noOfBarrels ? String(rec.noOfBarrels) : '');
    setLWetWeight(rec.wetWeight ? String(rec.wetWeight) : '');
    setLDrc(rec.drc ? String(rec.drc) : '');
    setLDryWeight(rec.dryWeight ? String(rec.dryWeight) : '');
    setLRate(rec.rate ? String(rec.rate) : '');
    setLAmount(rec.amount ? String(rec.amount) : '');
    setLAutoCalc(false);
    setLAddBalanceKg(String(rec.addedBalanceStock ?? 0));
    setLRemarks(rec.remarks || '');
    setBanner(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEditScrap = (rec: ScrapPurchaseRecord) => {
    setCategoryTab('scrap');
    setEditingScrap(rec);
    setSDateIso(rec.isoDate || getTodayIso());
    const matchedSite = sitePageOptions.find(s => normalizeSiteKey(s) === normalizeSiteKey(rec.site));
    if (matchedSite) {
      setSSiteSelect(matchedSite);
      setSCustomSite('');
    } else {
      setSSiteSelect('__CUSTOM__');
      setSCustomSite(rec.site || '');
    }
    setSBags(rec.noOfBags ? String(rec.noOfBags) : '');
    setSScrapWeight(rec.scrapWeight ? String(rec.scrapWeight) : '');
    setSRate(rec.rate ? String(rec.rate) : '');
    setSAmount(rec.amount ? String(rec.amount) : '');
    setSAutoCalc(false);
    setSAddBalanceKg(String(rec.addedBalanceStock ?? 0));
    setSRemarks(rec.remarks || '');
    setBanner(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveLatexPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLatexSite || !lDateIso) {
      setBanner({ tone: 'error', text: 'Select a Purchase Date and a Site / Supplier from the Site list.' });
      return;
    }

    const rawAddBalance = lAddBalanceKg.trim();
    const parsedAddBalance = rawAddBalance === '' ? NaN : Number(rawAddBalance);
    if (rawAddBalance === '' || Number.isNaN(parsedAddBalance) || parsedAddBalance < 0) {
      setBanner({
        tone: 'error',
        text: 'Add Balance Stock in Site (Kg) is required. Enter 0 if there is no balance stock to add.'
      });
      return;
    }

    const barrelsVal = parseFloat(lBarrels) || 0;
    const wetVal = parseFloat(lWetWeight) || 0;
    const drcVal = parseFloat(lDrc) || 0;
    const dryVal = parseFloat(lDryWeight) || 0;
    const rateVal = parseFloat(lRate) || 0;
    const amountVal = parseFloat(lAmount) || 0;
    const addedBalVal = Math.round(parsedAddBalance * 100) / 100;

    if (wetVal <= 0 && dryVal <= 0 && amountVal <= 0 && addedBalVal <= 0) {
      setBanner({ tone: 'error', text: 'Enter wet weight, dry weight, amount, or balance stock before saving.' });
      return;
    }

    const siteKey = normalizeSiteKey(activeLatexSite);
    const prevStockRec = store.siteBalanceStocks?.[siteKey];
    const baseSiteLatexStock = currentLatexSiteBalance;
    const prevAdded = editingLatex ? Number(editingLatex.addedBalanceStock) || 0 : 0;
    const nextSiteLatexStock = Math.max(
      0,
      Math.round((baseSiteLatexStock - prevAdded + addedBalVal) * 100) / 100
    );

    const nowIso = new Date().toISOString();
    const record: LatexPurchaseRecord = editingLatex
      ? {
          ...editingLatex,
          date: formatIsoToDisplayDashDate(lDateIso),
          isoDate: lDateIso,
          site: activeLatexSite,
          noOfBarrels: barrelsVal,
          wetWeight: wetVal,
          drc: drcVal,
          dryWeight: dryVal,
          rate: rateVal,
          amount: amountVal,
          addedBalanceStock: addedBalVal,
          siteBalanceStock: nextSiteLatexStock,
          remarks: lRemarks.trim(),
          updatedAt: nowIso
        }
      : {
          id: `lp-${Date.now()}`,
          date: formatIsoToDisplayDashDate(lDateIso),
          isoDate: lDateIso,
          site: activeLatexSite,
          noOfBarrels: barrelsVal,
          wetWeight: wetVal,
          drc: drcVal,
          dryWeight: dryVal,
          rate: rateVal,
          amount: amountVal,
          addedBalanceStock: addedBalVal,
          siteBalanceStock: nextSiteLatexStock,
          remarks: lRemarks.trim(),
          createdAt: nowIso
        };

    const nextStocks: Record<string, SiteBalanceStockRecord> = {
      ...(store.siteBalanceStocks || {}),
      [siteKey]: {
        site: activeLatexSite,
        latexBalanceKg: nextSiteLatexStock,
        scrapBalanceKg: prevStockRec?.scrapBalanceKg ?? (siteBalanceMap.get(siteKey)?.scrapBalanceKg || 0),
        updatedAt: nowIso,
        note: addedBalVal > 0 ? `Updated via Latex Purchase (${formatDDMMYY(lDateIso)})` : prevStockRec?.note
      }
    };

    const existingList = store.latexPurchases || [];
    const nextList = editingLatex
      ? existingList.some(r => r.id === record.id)
        ? existingList.map(r => (r.id === record.id ? record : r))
        : [record, ...existingList]
      : [record, ...existingList];

    const nextStore: DataEntryStore = {
      ...store,
      latexPurchases: nextList,
      siteBalanceStocks: nextStocks
    };

    setIsSaving(true);
    try {
      setGoogleLatexRows(prev => {
        const exists = prev.some(r => r.id === record.id);
        return exists ? prev.map(r => (r.id === record.id ? record : r)) : [record, ...prev];
      });
      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));

      if (accessToken) {
        const sheetPromise = editingLatex
          ? updateLatexPurchaseInGoogleSheet(accessToken, record, spreadsheetId)
          : appendLatexPurchaseToGoogleSheet(accessToken, record, spreadsheetId);
        await Promise.all([storePromise, sheetPromise]);
        void markAppsScriptSyncedIds([record.id]);
        setBanner({
          tone: 'success',
          text: `Saved in Latex Purchase Google Sheet page: ${record.site} (${formatKg(record.dryWeight)} dry · ${formatCurrency(record.amount)}).`
        });
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncWithAppsScript({
            action: editingLatex ? 'update' : 'append',
            sheet: 'latexPurchase',
            record
          })
        ]);
        if (scriptRes.success) {
          setBanner({
            tone: 'success',
            text: `Saved in Latex Purchase Google Sheet page: ${record.site} (${formatKg(record.dryWeight)} dry · ${formatCurrency(record.amount)}).`
          });
        } else {
          setBanner({
            tone: 'warn',
            text: `Saved locally (${record.site} · ${formatKg(record.dryWeight)} dry). Connect Google Sheet or update Code.gs to push directly to the Latex Purchase page.`
          });
        }
      }
      resetLatexForm();
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBanner({
        tone: 'warn',
        text: `Saved locally, but Google Sheet sync failed: ${msg}`
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveScrapPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScrapSite || !sDateIso) {
      setBanner({ tone: 'error', text: 'Select a Purchase Date and a Site / Supplier from the Site list.' });
      return;
    }

    const rawAddBalance = sAddBalanceKg.trim();
    const parsedAddBalance = rawAddBalance === '' ? NaN : Number(rawAddBalance);
    if (rawAddBalance === '' || Number.isNaN(parsedAddBalance) || parsedAddBalance < 0) {
      setBanner({
        tone: 'error',
        text: 'Add Balance Stock in Site (Kg) is required. Enter 0 if there is no balance stock to add.'
      });
      return;
    }

    const bagsVal = parseFloat(sBags) || 0;
    const weightVal = parseFloat(sScrapWeight) || 0;
    const rateVal = parseFloat(sRate) || 0;
    const amountVal = parseFloat(sAmount) || 0;
    const addedBalVal = Math.round(parsedAddBalance * 100) / 100;

    if (weightVal <= 0 && amountVal <= 0 && addedBalVal <= 0) {
      setBanner({ tone: 'error', text: 'Enter scrap weight, amount, or balance stock before saving.' });
      return;
    }

    const siteKey = normalizeSiteKey(activeScrapSite);
    const prevStockRec = store.siteBalanceStocks?.[siteKey];
    const baseSiteScrapStock = currentScrapSiteBalance;
    const prevAdded = editingScrap ? Number(editingScrap.addedBalanceStock) || 0 : 0;
    const nextSiteScrapStock = Math.max(
      0,
      Math.round((baseSiteScrapStock - prevAdded + addedBalVal) * 100) / 100
    );

    const nowIso = new Date().toISOString();
    const record: ScrapPurchaseRecord = editingScrap
      ? {
          ...editingScrap,
          date: formatIsoToDisplayDashDate(sDateIso),
          isoDate: sDateIso,
          site: activeScrapSite,
          noOfBags: bagsVal,
          scrapWeight: weightVal,
          rate: rateVal,
          amount: amountVal,
          addedBalanceStock: addedBalVal,
          siteBalanceStock: nextSiteScrapStock,
          remarks: sRemarks.trim(),
          updatedAt: nowIso
        }
      : {
          id: `sp-${Date.now()}`,
          date: formatIsoToDisplayDashDate(sDateIso),
          isoDate: sDateIso,
          site: activeScrapSite,
          noOfBags: bagsVal,
          scrapWeight: weightVal,
          rate: rateVal,
          amount: amountVal,
          addedBalanceStock: addedBalVal,
          siteBalanceStock: nextSiteScrapStock,
          remarks: sRemarks.trim(),
          createdAt: nowIso
        };

    const nextStocks: Record<string, SiteBalanceStockRecord> = {
      ...(store.siteBalanceStocks || {}),
      [siteKey]: {
        site: activeScrapSite,
        latexBalanceKg: prevStockRec?.latexBalanceKg ?? (siteBalanceMap.get(siteKey)?.latexBalanceKg || 0),
        scrapBalanceKg: nextSiteScrapStock,
        updatedAt: nowIso,
        note: addedBalVal > 0 ? `Updated via Scrap Purchase (${formatDDMMYY(sDateIso)})` : prevStockRec?.note
      }
    };

    const existingList = store.scrapPurchases || [];
    const nextList = editingScrap
      ? existingList.some(r => r.id === record.id)
        ? existingList.map(r => (r.id === record.id ? record : r))
        : [record, ...existingList]
      : [record, ...existingList];

    const nextStore: DataEntryStore = {
      ...store,
      scrapPurchases: nextList,
      siteBalanceStocks: nextStocks
    };

    setIsSaving(true);
    try {
      setGoogleScrapRows(prev => {
        const exists = prev.some(r => r.id === record.id);
        return exists ? prev.map(r => (r.id === record.id ? record : r)) : [record, ...prev];
      });
      const storePromise = Promise.resolve(onUpdateStore(nextStore, { skipAutoSync: true }));

      if (accessToken) {
        const sheetPromise = editingScrap
          ? updateScrapPurchaseInGoogleSheet(accessToken, record, spreadsheetId)
          : appendScrapPurchaseToGoogleSheet(accessToken, record, spreadsheetId);
        await Promise.all([storePromise, sheetPromise]);
        void markAppsScriptSyncedIds([record.id]);
        setBanner({
          tone: 'success',
          text: `Saved in Scrap Purchase Google Sheet page: ${record.site} (${formatKg(record.scrapWeight)} scrap · ${formatCurrency(record.amount)}).`
        });
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncWithAppsScript({
            action: editingScrap ? 'update' : 'append',
            sheet: 'scrapPurchase',
            record
          })
        ]);
        if (scriptRes.success) {
          setBanner({
            tone: 'success',
            text: `Saved in Scrap Purchase Google Sheet page: ${record.site} (${formatKg(record.scrapWeight)} scrap · ${formatCurrency(record.amount)}).`
          });
        } else {
          setBanner({
            tone: 'warn',
            text: `Saved locally (${record.site} · ${formatKg(record.scrapWeight)}). Connect Google Sheet or update Code.gs to push directly to the Scrap Purchase page.`
          });
        }
      }
      resetScrapForm();
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setBanner({
        tone: 'warn',
        text: `Saved locally, but Google Sheet sync failed: ${msg}`
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLatex = async (rec: LatexPurchaseRecord) => {
    setIsSaving(true);
    try {
      const siteKey = normalizeSiteKey(rec.site);
      const currentBal = siteBalanceMap.get(siteKey)?.latexBalanceKg || 0;
      const nextBal = Math.max(0, Math.round((currentBal - (rec.addedBalanceStock || 0)) * 100) / 100);
      const nextStocks: Record<string, SiteBalanceStockRecord> = {
        ...(store.siteBalanceStocks || {})
      };
      if (rec.site && (rec.addedBalanceStock || 0) > 0) {
        nextStocks[siteKey] = {
          site: rec.site,
          latexBalanceKg: nextBal,
          scrapBalanceKg: siteBalanceMap.get(siteKey)?.scrapBalanceKg || 0,
          updatedAt: new Date().toISOString(),
          note: 'Adjusted after deleting Latex Purchase'
        };
      }

      const sheetPromise = accessToken
        ? deleteLatexPurchaseFromGoogleSheet(accessToken, rec.id, spreadsheetId).catch(() => false)
        : syncWithAppsScript({ action: 'delete', sheet: 'latexPurchase', id: rec.id }).catch(() => {});

      const storePromise = Promise.resolve(
        onUpdateStore(
          {
            ...store,
            latexPurchases: (store.latexPurchases || []).filter(r => r.id !== rec.id),
            siteBalanceStocks: nextStocks
          },
          { skipAutoSync: true }
        )
      );
      await Promise.all([sheetPromise, storePromise]);
      setGoogleLatexRows(prev => prev.filter(r => r.id !== rec.id));
      if (editingLatex?.id === rec.id) resetLatexForm();
      setBanner({ tone: 'success', text: `Deleted Latex Purchase for ${rec.site}.` });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteScrap = async (rec: ScrapPurchaseRecord) => {
    setIsSaving(true);
    try {
      const siteKey = normalizeSiteKey(rec.site);
      const currentBal = siteBalanceMap.get(siteKey)?.scrapBalanceKg || 0;
      const nextBal = Math.max(0, Math.round((currentBal - (rec.addedBalanceStock || 0)) * 100) / 100);
      const nextStocks: Record<string, SiteBalanceStockRecord> = {
        ...(store.siteBalanceStocks || {})
      };
      if (rec.site && (rec.addedBalanceStock || 0) > 0) {
        nextStocks[siteKey] = {
          site: rec.site,
          latexBalanceKg: siteBalanceMap.get(siteKey)?.latexBalanceKg || 0,
          scrapBalanceKg: nextBal,
          updatedAt: new Date().toISOString(),
          note: 'Adjusted after deleting Scrap Purchase'
        };
      }

      const sheetPromise = accessToken
        ? deleteScrapPurchaseFromGoogleSheet(accessToken, rec.id, spreadsheetId).catch(() => false)
        : syncWithAppsScript({ action: 'delete', sheet: 'scrapPurchase', id: rec.id }).catch(() => {});

      const storePromise = Promise.resolve(
        onUpdateStore(
          {
            ...store,
            scrapPurchases: (store.scrapPurchases || []).filter(r => r.id !== rec.id),
            siteBalanceStocks: nextStocks
          },
          { skipAutoSync: true }
        )
      );
      await Promise.all([sheetPromise, storePromise]);
      setGoogleScrapRows(prev => prev.filter(r => r.id !== rec.id));
      if (editingScrap?.id === rec.id) resetScrapForm();
      setBanner({ tone: 'success', text: `Deleted Scrap Purchase for ${rec.site}.` });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSiteBalanceStock = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSite = stockSite.trim();
    if (!targetSite) {
      setBanner({ tone: 'error', text: 'Select a Site from the Google Sheet Site list first.' });
      return;
    }

    const inputLatex = parseFloat(stockLatexKg) || 0;
    const inputScrap = parseFloat(stockScrapKg) || 0;
    if (stockMode === 'add' && inputLatex === 0 && inputScrap === 0) {
      setBanner({ tone: 'error', text: 'Enter Latex or Scrap stock quantity (Kg) to add.' });
      return;
    }

    const siteKey = normalizeSiteKey(targetSite);
    const prev = siteBalanceMap.get(siteKey);
    const nextLatex =
      stockMode === 'add'
        ? Math.max(0, Math.round(((prev?.latexBalanceKg || 0) + inputLatex) * 100) / 100)
        : Math.max(0, Math.round(inputLatex * 100) / 100);
    const nextScrap =
      stockMode === 'add'
        ? Math.max(0, Math.round(((prev?.scrapBalanceKg || 0) + inputScrap) * 100) / 100)
        : Math.max(0, Math.round(inputScrap * 100) / 100);

    const nextStocks: Record<string, SiteBalanceStockRecord> = {
      ...(store.siteBalanceStocks || {}),
      [siteKey]: {
        site: targetSite,
        latexBalanceKg: nextLatex,
        scrapBalanceKg: nextScrap,
        updatedAt: new Date().toISOString(),
        note: stockNote.trim() || (stockMode === 'add' ? 'Manual balance stock addition' : 'Manual balance stock update')
      }
    };

    await onUpdateStore(
      {
        ...store,
        siteBalanceStocks: nextStocks
      },
      { skipAutoSync: true }
    );

    setBanner({
      tone: 'success',
      text: `Updated site balance stock for ${targetSite}: ${formatKg(nextLatex)} latex · ${formatKg(nextScrap)} scrap.`
    });
    setStockLatexKg('');
    setStockScrapKg('');
    setStockNote('');
    setShowStockPanel(false);
  };

  const handleSyncPurchasesWithSheet = async () => {
    setIsSaving(true);
    try {
      if (accessToken) {
        const [lpSync, spSync] = await Promise.all([
          syncLatexPurchasesToGoogleSheet(accessToken, store.latexPurchases || [], spreadsheetId),
          syncScrapPurchasesToGoogleSheet(accessToken, store.scrapPurchases || [], spreadsheetId)
        ]);
        void markAppsScriptSyncedIds([
          ...lpSync.allRecords.map(r => r.id),
          ...spSync.allRecords.map(r => r.id)
        ]);
        setGoogleLatexRows(lpSync.allRecords);
        setGoogleScrapRows(spSync.allRecords);
        await refreshAllFromGoogleSheet(accessToken);
        setBanner({
          tone: 'success',
          text: `Synced with Google Sheet (${lpSync.pushedCount} Latex, ${spSync.pushedCount} Scrap entries pushed).`
        });
      } else {
        const res = await syncWithAppsScript({ action: 'syncStore', forceResync: false });
        await refreshAllFromGoogleSheet(null);
        if (onSyncSheet) await onSyncSheet();
        setBanner({
          tone: res.success ? 'success' : 'warn',
          text: res.message || 'Refreshed Google Sheet records.'
        });
      }
    } catch (err: any) {
      setBanner({
        tone: 'warn',
        text: err instanceof Error ? err.message : 'Google Sheet sync failed.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Site options in filter dropdown (combines Site sheet + logged purchases)
  const filterSiteOptions = useMemo(() => {
    const set = new Set<string>(sitePageOptions);
    allLatexPurchases.forEach(r => r.site && set.add(r.site.trim()));
    allScrapPurchases.forEach(r => r.site && set.add(r.site.trim()));
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [sitePageOptions, allLatexPurchases, allScrapPurchases]);

  // Filtered & Sorted Latex Records
  const filteredLatex = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allLatexPurchases.filter(r => {
      if (siteFilter !== 'ALL' && normalizeSiteKey(r.site) !== normalizeSiteKey(siteFilter)) return false;
      if (startDate && r.isoDate && r.isoDate < startDate) return false;
      if (endDate && r.isoDate && r.isoDate > endDate) return false;
      if (q) {
        const hay = `${r.site} ${r.date} ${r.isoDate} ${r.remarks} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allLatexPurchases, siteFilter, startDate, endDate, searchQuery]);

  const sortedLatex = useMemo(() => {
    return [...filteredLatex].sort((a, b) => {
      const vA = a[latexSortField];
      const vB = b[latexSortField];
      if (typeof vA === 'string' && typeof vB === 'string') {
        const cmp = vA.toLowerCase().localeCompare(vB.toLowerCase());
        return latexSortDir === 'asc' ? cmp : -cmp;
      }
      const nA = Number(vA) || 0;
      const nB = Number(vB) || 0;
      return latexSortDir === 'asc' ? nA - nB : nB - nA;
    });
  }, [filteredLatex, latexSortField, latexSortDir]);

  // Filtered & Sorted Scrap Records
  const filteredScrap = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allScrapPurchases.filter(r => {
      if (siteFilter !== 'ALL' && normalizeSiteKey(r.site) !== normalizeSiteKey(siteFilter)) return false;
      if (startDate && r.isoDate && r.isoDate < startDate) return false;
      if (endDate && r.isoDate && r.isoDate > endDate) return false;
      if (q) {
        const hay = `${r.site} ${r.date} ${r.isoDate} ${r.remarks} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allScrapPurchases, siteFilter, startDate, endDate, searchQuery]);

  const sortedScrap = useMemo(() => {
    return [...filteredScrap].sort((a, b) => {
      const vA = a[scrapSortField];
      const vB = b[scrapSortField];
      if (typeof vA === 'string' && typeof vB === 'string') {
        const cmp = vA.toLowerCase().localeCompare(vB.toLowerCase());
        return scrapSortDir === 'asc' ? cmp : -cmp;
      }
      const nA = Number(vA) || 0;
      const nB = Number(vB) || 0;
      return scrapSortDir === 'asc' ? nA - nB : nB - nA;
    });
  }, [filteredScrap, scrapSortField, scrapSortDir]);

  useEffect(() => {
    setPage(1);
  }, [categoryTab, subView, searchQuery, siteFilter, startDate, endDate]);

  const activeRowsCount = categoryTab === 'latex' ? sortedLatex.length : sortedScrap.length;
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedLatex = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return sortedLatex.slice(startIdx, startIdx + pageSize);
  }, [sortedLatex, safePage]);

  const paginatedScrap = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return sortedScrap.slice(startIdx, startIdx + pageSize);
  }, [sortedScrap, safePage]);

  // KPI Metrics for active sub-tab
  const latexKPIs = useMemo(() => {
    let barrels = 0;
    let wet = 0;
    let dry = 0;
    let amount = 0;
    let drcSum = 0;
    let rateSum = 0;
    const sites = new Set<string>();
    filteredLatex.forEach(r => {
      barrels += r.noOfBarrels;
      wet += r.wetWeight;
      dry += r.dryWeight;
      amount += r.amount;
      drcSum += r.drc;
      rateSum += r.rate;
      if (r.site) sites.add(r.site);
    });
    const count = filteredLatex.length;
    let totalBalance = 0;
    siteBalanceMap.forEach(v => {
      totalBalance += v.latexBalanceKg || 0;
    });
    return {
      count,
      barrels,
      wet,
      dry,
      amount,
      avgDrc: count > 0 ? drcSum / count : 0,
      avgRate: count > 0 ? rateSum / count : 0,
      sitesCount: sites.size,
      totalBalance
    };
  }, [filteredLatex, siteBalanceMap]);

  const scrapKPIs = useMemo(() => {
    let bags = 0;
    let weight = 0;
    let amount = 0;
    let rateSum = 0;
    const sites = new Set<string>();
    filteredScrap.forEach(r => {
      bags += r.noOfBags;
      weight += r.scrapWeight;
      amount += r.amount;
      rateSum += r.rate;
      if (r.site) sites.add(r.site);
    });
    const count = filteredScrap.length;
    let totalBalance = 0;
    siteBalanceMap.forEach(v => {
      totalBalance += v.scrapBalanceKg || 0;
    });
    return {
      count,
      bags,
      weight,
      amount,
      avgRate: count > 0 ? rateSum / count : 0,
      sitesCount: sites.size,
      totalBalance
    };
  }, [filteredScrap, siteBalanceMap]);

  // Site-wise combined summary + Site Balance Stock
  const siteSummaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        site: string;
        latexLots: number;
        latexBarrels: number;
        latexWetKg: number;
        latexDryKg: number;
        latexAmount: number;
        latexBalanceKg: number;
        scrapLots: number;
        scrapBags: number;
        scrapKg: number;
        scrapAmount: number;
        scrapBalanceKg: number;
      }
    >();

    const ensureSite = (name: string) => {
      const k = normalizeSiteKey(name);
      if (!map.has(k)) {
        const bal = siteBalanceMap.get(k);
        map.set(k, {
          site: name,
          latexLots: 0,
          latexBarrels: 0,
          latexWetKg: 0,
          latexDryKg: 0,
          latexAmount: 0,
          latexBalanceKg: bal?.latexBalanceKg || 0,
          scrapLots: 0,
          scrapBags: 0,
          scrapKg: 0,
          scrapAmount: 0,
          scrapBalanceKg: bal?.scrapBalanceKg || 0
        });
      }
      return map.get(k)!;
    };

    filteredLatex.forEach(r => {
      if (!r.site) return;
      const cur = ensureSite(r.site);
      cur.latexLots += 1;
      cur.latexBarrels += r.noOfBarrels;
      cur.latexWetKg += r.wetWeight;
      cur.latexDryKg += r.dryWeight;
      cur.latexAmount += r.amount;
    });

    filteredScrap.forEach(r => {
      if (!r.site) return;
      const cur = ensureSite(r.site);
      cur.scrapLots += 1;
      cur.scrapBags += r.noOfBags;
      cur.scrapKg += r.scrapWeight;
      cur.scrapAmount += r.amount;
    });

    siteBalanceMap.forEach(bal => {
      if (bal.latexBalanceKg > 0 || bal.scrapBalanceKg > 0) {
        ensureSite(bal.site);
      }
    });

    return Array.from(map.values()).sort(
      (a, b) => b.latexAmount + b.scrapAmount - (a.latexAmount + a.scrapAmount)
    );
  }, [filteredLatex, filteredScrap, siteBalanceMap]);

  const handleSortLatex = (field: LatexSortField) => {
    if (latexSortField === field) {
      setLatexSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setLatexSortField(field);
      setLatexSortDir(field === 'isoDate' ? 'desc' : 'asc');
    }
  };

  const handleSortScrap = (field: ScrapSortField) => {
    if (scrapSortField === field) {
      setScrapSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setScrapSortField(field);
      setScrapSortDir(field === 'isoDate' ? 'desc' : 'asc');
    }
  };

  const handleExportActiveCsv = () => {
    if (categoryTab === 'latex') {
      const headers = [
        'ID',
        'DATE',
        'SITE / SUPPLIER',
        'NO OF BARRELS',
        'WET WEIGHT (KG)',
        'DRC (%)',
        'DRY WEIGHT (KG)',
        'RATE (INR/KG)',
        'TOTAL AMOUNT (INR)',
        'ADD BALANCE STOCK (KG)',
        'SITE BALANCE STOCK (KG)',
        'REMARKS'
      ];
      const rows = sortedLatex.map(r => [
        r.id,
        r.isoDate || r.date,
        `"${(r.site || '').replace(/"/g, '""')}"`,
        r.noOfBarrels,
        r.wetWeight,
        r.drc,
        r.dryWeight,
        r.rate,
        r.amount,
        r.addedBalanceStock,
        r.siteBalanceStock,
        `"${(r.remarks || '').replace(/"/g, '""')}"`
      ]);
      const csv = [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `latex_purchase_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    const headers = [
      'ID',
      'DATE',
      'SITE / SUPPLIER',
      'NO OF BAGS',
      'SCRAP WEIGHT (KG)',
      'RATE (INR/KG)',
      'TOTAL AMOUNT (INR)',
      'ADD BALANCE STOCK (KG)',
      'SITE BALANCE STOCK (KG)',
      'REMARKS'
    ];
    const rows = sortedScrap.map(r => [
      r.id,
      r.isoDate || r.date,
      `"${(r.site || '').replace(/"/g, '""')}"`,
      r.noOfBags,
      r.scrapWeight,
      r.rate,
      r.amount,
      r.addedBalanceStock,
      r.siteBalanceStock,
      `"${(r.remarks || '').replace(/"/g, '""')}"`
    ]);
    const csv = [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scrap_purchase_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderLatexSortIcon = (field: LatexSortField) => {
    if (latexSortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />;
    return latexSortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const renderScrapSortIcon = (field: ScrapSortField) => {
    if (scrapSortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />;
    return scrapSortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar & Primary Sub-Tabs (Latex Purchase | Scrap Purchase) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Latex and Scrap Purchase
            </h2>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Google Sheet Sync: Latex Purchase &amp; Scrap Purchase pages</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatNumber(sitePageOptions.length)} sites loaded from Site sheet
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatNumber(allLatexPurchases.length)} latex · {formatNumber(allScrapPurchases.length)} scrap
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!accessToken ? (
              <button
                type="button"
                onClick={handleConnectGoogle}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Connect Google Sheet</span>
              </button>
            ) : (
              <span className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1.5 px-2.5 py-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Google Sheet Connected</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowStockPanel(prev => !prev)}
              className={`px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                showStockPanel
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
              }`}
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>Add Balance Stock in Site</span>
            </button>

            <button
              type="button"
              onClick={handleSyncPurchasesWithSheet}
              disabled={isSaving || isLoadingSheetData || isSyncingSheet}
              className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isSaving || isLoadingSheetData || isSyncingSheet ? 'animate-spin text-blue-600' : 'text-slate-500'
                }`}
              />
              <span>Sync Sheet</span>
            </button>

            <button
              type="button"
              onClick={handleExportActiveCsv}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Sub-Tab Switcher Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => setCategoryTab('latex')}
              className={`px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                categoryTab === 'latex'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Droplet className={`w-3.5 h-3.5 ${categoryTab === 'latex' ? 'text-blue-600' : 'text-slate-400'}`} />
              <span>Latex Purchase</span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                ({formatNumber(allLatexPurchases.length)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCategoryTab('scrap')}
              className={`px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                categoryTab === 'scrap'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className={`w-3.5 h-3.5 ${categoryTab === 'scrap' ? 'text-amber-600' : 'text-slate-400'}`} />
              <span>Scrap Purchase</span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                ({formatNumber(allScrapPurchases.length)})
              </span>
            </button>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSubView('ledger')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                subView === 'ledger'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table className="w-3.5 h-3.5" />
              <span>Purchase Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('sites')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                subView === 'sites'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Site Summary &amp; Balance Stock</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            banner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : banner.tone === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {banner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle
                className={`w-4 h-4 shrink-0 ${banner.tone === 'warn' ? 'text-amber-600' : 'text-red-600'}`}
              />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-md hover:bg-black/5 shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Standalone Site Balance Stock Panel (when toggled) */}
      {showStockPanel && (
        <form
          onSubmit={handleSaveSiteBalanceStock}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Add / Adjust Balance Stock in Site</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track unpurchased latex or scrap remaining at each site from the Google Sheet Site list.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowStockPanel(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close balance stock panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
            <div className="space-y-1 lg:col-span-2">
              <label className="block font-semibold text-slate-700">Site (Google Sheet Site Page)</label>
              <select
                value={stockSite}
                onChange={e => setStockSite(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="">Select Site ({sitePageOptions.length})</option>
                {sitePageOptions.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              {stockSite && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Current Stock: {formatKg(siteBalanceMap.get(normalizeSiteKey(stockSite))?.latexBalanceKg || 0)} latex ·{' '}
                  {formatKg(siteBalanceMap.get(normalizeSiteKey(stockSite))?.scrapBalanceKg || 0)} scrap
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Action Mode</label>
              <select
                value={stockMode}
                onChange={e => setStockMode(e.target.value as 'add' | 'set')}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="add">Add (+ Kg) to Site Stock</option>
                <option value="set">Set Exact Stock (Kg)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Latex Balance (Kg)</label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={stockLatexKg}
                onChange={e => setStockLatexKg(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Scrap Balance (Kg)</label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={stockScrapKg}
                onChange={e => setStockScrapKg(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <input
              type="text"
              placeholder="Optional note (e.g. Leftover barrel at site)"
              value={stockNote}
              onChange={e => setStockNote(e.target.value)}
              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>Save Site Balance Stock</span>
            </button>
          </div>
        </form>
      )}

      {/* 4-Column KPI Strip */}
      {categoryTab === 'latex' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Latex Lots</span>
              <Scale className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatNumber(latexKPIs.count)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {formatNumber(latexKPIs.barrels, 1)} barrels · {formatNumber(latexKPIs.sitesCount)} sites
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Wet &amp; Dry Latex</span>
              <Droplet className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
              {formatKg(latexKPIs.dry)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Wet {formatKg(latexKPIs.wet)} · Avg DRC {formatNumber(latexKPIs.avgDrc, 2)}%
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Total Latex Purchase Value</span>
              <Calendar className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatCurrency(latexKPIs.amount)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Avg rate {formatCurrency(latexKPIs.avgRate)} / Dry Kg
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Site Latex Balance Stock</span>
              <PackagePlus className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
              {formatKg(latexKPIs.totalBalance)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Pending stock across sites
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Scrap Lots</span>
              <Layers className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatNumber(scrapKPIs.count)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {formatNumber(scrapKPIs.bags, 1)} bags · {formatNumber(scrapKPIs.sitesCount)} sites
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Total Scrap Weight</span>
              <Scale className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatKg(scrapKPIs.weight)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Avg rate {formatCurrency(scrapKPIs.avgRate)} / Kg
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Total Scrap Purchase Value</span>
              <Calendar className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatCurrency(scrapKPIs.amount)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Saved in Scrap Purchase sheet
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Site Scrap Balance Stock</span>
              <PackagePlus className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
              {formatKg(scrapKPIs.totalBalance)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Pending scrap stock across sites
            </div>
          </div>
        </div>
      )}

      {/* RECORD LATEX PURCHASE FORM */}
      {categoryTab === 'latex' && (
        <form
          onSubmit={handleSaveLatexPurchase}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingLatex ? `Edit Latex Purchase (${editingLatex.site})` : 'Record Latex Purchase'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Saves directly to the Latex Purchase page in Google Sheet · Site loaded from Google Sheet Site page.
              </p>
            </div>
            {editingLatex && (
              <button
                type="button"
                onClick={resetLatexForm}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Purchase Date</label>
              <input
                type="date"
                value={lDateIso}
                onChange={e => setLDateIso(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-slate-700">
                  Site / Supplier Name (From Google Sheet Site Page)
                </label>
                <div className="flex items-center gap-2">
                  {latexTappedMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextWet = String(Math.round(latexTappedMatch.totalLatex * 100) / 100);
                        setLWetWeight(nextWet);
                        recalcLatex(nextWet, lDrc, lRate, lAutoCalc);
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
                    >
                      Use Tapped Latex ({formatKg(latexTappedMatch.totalLatex)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshAllFromGoogleSheet()}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload sites from Google Sheet Site page"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingSheetData ? 'animate-spin' : ''}`} />
                    <span>Reload Sites</span>
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <select
                  value={lSiteSelect}
                  onChange={e => setLSiteSelect(e.target.value)}
                  required={lSiteSelect !== '__CUSTOM__'}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">
                    {isLoadingSheetData
                      ? 'Loading sites from Google Sheet...'
                      : `Select Site from Google Sheet (${sitePageOptions.length})`}
                  </option>
                  {sitePageOptions.map(s => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Supplier / Site Name</option>
                </select>
                {lSiteSelect === '__CUSTOM__' && (
                  <input
                    type="text"
                    placeholder="Enter custom supplier / site"
                    value={lCustomSite}
                    onChange={e => setLCustomSite(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                )}
              </div>
              {activeLatexSite && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Current Site Balance Stock: {formatKg(currentLatexSiteBalance)} latex
                  {latexTappedMatch
                    ? ` · Tapped on ${formatDDMMYY(lDateIso)}: ${formatKg(latexTappedMatch.totalLatex)}`
                    : ''}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">No. of Barrels</label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="0"
                value={lBarrels}
                onChange={e => setLBarrels(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Wet Weight (Kg)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={lWetWeight}
                onChange={e => {
                  setLWetWeight(e.target.value);
                  recalcLatex(e.target.value, lDrc, lRate, lAutoCalc);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">DRC (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                placeholder="32.00"
                value={lDrc}
                onChange={e => {
                  setLDrc(e.target.value);
                  recalcLatex(lWetWeight, e.target.value, lRate, lAutoCalc);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Dry Weight (Kg)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={lDryWeight}
                onChange={e => {
                  setLAutoCalc(false);
                  setLDryWeight(e.target.value);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Rate (₹ / Dry Kg)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={lRate}
                onChange={e => {
                  setLRate(e.target.value);
                  recalcLatex(lWetWeight, lDrc, e.target.value, lAutoCalc);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1 col-span-2 sm:col-span-1">
              <label className="block font-semibold text-slate-700">Total Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={lAmount}
                onChange={e => {
                  setLAutoCalc(false);
                  setLAmount(e.target.value);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Mandatory Add Balance Stock in Site + Remarks */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-slate-800">
                  Add Balance Stock in Site (Kg) <span className="text-red-600">*</span>
                </label>
                {latexTappedMatch && (parseFloat(lWetWeight) || 0) < latexTappedMatch.totalLatex && (
                  <button
                    type="button"
                    onClick={() => {
                      const diff = Math.max(
                        0,
                        Math.round((latexTappedMatch.totalLatex - (parseFloat(lWetWeight) || 0)) * 100) / 100
                      );
                      setLAddBalanceKg(String(diff));
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                  >
                    Use Remaining ({formatKg(Math.max(0, latexTappedMatch.totalLatex - (parseFloat(lWetWeight) || 0)))})
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="Required: Balance stock to add (Kg, e.g. 0)"
                value={lAddBalanceKg}
                onChange={e => setLAddBalanceKg(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
              {activeLatexSite && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Updated Site Stock after save:{' '}
                  {formatKg(
                    Math.max(
                      0,
                      currentLatexSiteBalance -
                        (editingLatex?.addedBalanceStock || 0) +
                        (parseFloat(lAddBalanceKg) || 0)
                    )
                  )}
                </p>
              )}
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="block font-semibold text-slate-700">Remarks (Optional)</label>
              <input
                type="text"
                placeholder="Barrel condition, transport, or stock notes..."
                value={lRemarks}
                onChange={e => setLRemarks(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={lAutoCalc}
                onChange={e => {
                  const checked = e.target.checked;
                  setLAutoCalc(checked);
                  recalcLatex(lWetWeight, lDrc, lRate, checked);
                }}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Auto-calculate Dry Weight &amp; Total Amount from Wet Weight, DRC %, and Rate</span>
            </label>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={resetLatexForm}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isSaving
                    ? 'Saving...'
                    : editingLatex
                    ? 'Update Latex Purchase'
                    : 'Save Latex Purchase'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* RECORD SCRAP PURCHASE FORM */}
      {categoryTab === 'scrap' && (
        <form
          onSubmit={handleSaveScrapPurchase}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingScrap ? `Edit Scrap Purchase (${editingScrap.site})` : 'Record Scrap Purchase'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Saves directly to the Scrap Purchase page in Google Sheet · Site loaded from Google Sheet Site page.
              </p>
            </div>
            {editingScrap && (
              <button
                type="button"
                onClick={resetScrapForm}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Purchase Date</label>
              <input
                type="date"
                value={sDateIso}
                onChange={e => setSDateIso(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-slate-700">
                  Site / Supplier Name (From Google Sheet Site Page)
                </label>
                <div className="flex items-center gap-2">
                  {scrapTappedMatch && scrapTappedMatch.totalScrap > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextW = String(Math.round(scrapTappedMatch.totalScrap * 100) / 100);
                        setSScrapWeight(nextW);
                        recalcScrap(nextW, sRate, sAutoCalc);
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
                    >
                      Use Tapped Scrap ({formatKg(scrapTappedMatch.totalScrap)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshAllFromGoogleSheet()}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reload sites from Google Sheet Site page"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingSheetData ? 'animate-spin' : ''}`} />
                    <span>Reload Sites</span>
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <select
                  value={sSiteSelect}
                  onChange={e => setSSiteSelect(e.target.value)}
                  required={sSiteSelect !== '__CUSTOM__'}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">
                    {isLoadingSheetData
                      ? 'Loading sites from Google Sheet...'
                      : `Select Site from Google Sheet (${sitePageOptions.length})`}
                  </option>
                  {sitePageOptions.map(s => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Supplier / Site Name</option>
                </select>
                {sSiteSelect === '__CUSTOM__' && (
                  <input
                    type="text"
                    placeholder="Enter custom supplier / site"
                    value={sCustomSite}
                    onChange={e => setSCustomSite(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                )}
              </div>
              {activeScrapSite && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Current Site Balance Stock: {formatKg(currentScrapSiteBalance)} scrap
                  {scrapTappedMatch && scrapTappedMatch.totalScrap > 0
                    ? ` · Tapped on ${formatDDMMYY(sDateIso)}: ${formatKg(scrapTappedMatch.totalScrap)}`
                    : ''}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">No. of Bags / Lots</label>
              <input
                type="number"
                step="1"
                min="0"
                placeholder="0"
                value={sBags}
                onChange={e => setSBags(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Scrap Weight (Kg)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={sScrapWeight}
                onChange={e => {
                  setSScrapWeight(e.target.value);
                  recalcScrap(e.target.value, sRate, sAutoCalc);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Rate (₹ / Kg)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={sRate}
                onChange={e => {
                  setSRate(e.target.value);
                  recalcScrap(sScrapWeight, e.target.value, sAutoCalc);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">Total Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={sAmount}
                onChange={e => {
                  setSAutoCalc(false);
                  setSAmount(e.target.value);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Mandatory Add Balance Stock in Site + Remarks */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-slate-800">
                  Add Balance Stock in Site (Kg) <span className="text-red-600">*</span>
                </label>
                {scrapTappedMatch && (parseFloat(sScrapWeight) || 0) < scrapTappedMatch.totalScrap && (
                  <button
                    type="button"
                    onClick={() => {
                      const diff = Math.max(
                        0,
                        Math.round((scrapTappedMatch.totalScrap - (parseFloat(sScrapWeight) || 0)) * 100) / 100
                      );
                      setSAddBalanceKg(String(diff));
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                  >
                    Use Remaining ({formatKg(Math.max(0, scrapTappedMatch.totalScrap - (parseFloat(sScrapWeight) || 0)))})
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="Required: Balance scrap stock to add (Kg, e.g. 0)"
                value={sAddBalanceKg}
                onChange={e => setSAddBalanceKg(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
              />
              {activeScrapSite && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Updated Site Stock after save:{' '}
                  {formatKg(
                    Math.max(
                      0,
                      currentScrapSiteBalance -
                        (editingScrap?.addedBalanceStock || 0) +
                        (parseFloat(sAddBalanceKg) || 0)
                    )
                  )}
                </p>
              )}
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="block font-semibold text-slate-700">Remarks (Optional)</label>
              <input
                type="text"
                placeholder="Scrap grade, moisture notes, or stock remarks..."
                value={sRemarks}
                onChange={e => setSRemarks(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sAutoCalc}
                onChange={e => {
                  const checked = e.target.checked;
                  setSAutoCalc(checked);
                  recalcScrap(sScrapWeight, sRate, checked);
                }}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Auto-calculate Total Amount from Scrap Weight and Rate</span>
            </label>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={resetScrapForm}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isSaving
                    ? 'Saving...'
                    : editingScrap
                    ? 'Update Scrap Purchase'
                    : 'Save Scrap Purchase'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search site, remarks, or date..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={siteFilter}
            onChange={e => setSiteFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
            aria-label="Filter by site"
          >
            <option value="ALL">All Sites ({filterSiteOptions.length})</option>
            {filterSiteOptions.map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            aria-label="Start date"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
          />

          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            aria-label="End date"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
          />
        </div>

        {(searchQuery || siteFilter !== 'ALL' || startDate || endDate) && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSiteFilter('ALL');
              setStartDate('');
              setEndDate('');
            }}
            className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear Filters</span>
          </button>
        )}
      </div>

      {/* Main Content Table */}
      {subView === 'sites' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Site Summary &amp; Balance Stock
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {formatNumber(siteSummaryRows.length)} sites
            </span>
          </div>

          {siteSummaryRows.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">No site purchases or balance stock logged yet</p>
              <p className="text-xs text-slate-500">
                Save a Latex or Scrap Purchase above, or click Add Balance Stock in Site.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4 whitespace-nowrap">Site / Supplier</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Latex Wet Wt</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Latex Dry Wt</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Latex Value</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Latex Balance Stock</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Scrap Wt</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Scrap Value</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Scrap Balance Stock</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {siteSummaryRows.map(row => (
                    <tr key={row.site} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{row.site}</td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatKg(row.latexWetKg)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatKg(row.latexDryKg)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(row.latexAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                        {formatKg(row.latexBalanceKg)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatKg(row.scrapKg)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(row.scrapAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                        {formatKg(row.scrapBalanceKg)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setStockSite(row.site);
                            setStockMode('add');
                            setShowStockPanel(true);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-[11px] whitespace-nowrap"
                        >
                          Add Stock
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : categoryTab === 'latex' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">Latex Purchase Ledger</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              Showing {paginatedLatex.length} of {formatNumber(sortedLatex.length)} entries
            </span>
          </div>

          {paginatedLatex.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">No latex purchase records found</p>
              <p className="text-xs text-slate-500">
                Use the Record Latex Purchase form above to save entries directly to the Latex Purchase page in Google Sheet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4 whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('isoDate')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        <span>Date</span>
                        {renderLatexSortIcon('isoDate')}
                      </button>
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('site')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        <span>Site / Supplier</span>
                        {renderLatexSortIcon('site')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('noOfBarrels')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Barrels</span>
                        {renderLatexSortIcon('noOfBarrels')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('wetWeight')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Wet Wt</span>
                        {renderLatexSortIcon('wetWeight')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('drc')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>DRC %</span>
                        {renderLatexSortIcon('drc')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('dryWeight')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Dry Wt</span>
                        {renderLatexSortIcon('dryWeight')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('rate')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Rate</span>
                        {renderLatexSortIcon('rate')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('amount')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Amount</span>
                        {renderLatexSortIcon('amount')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('addedBalanceStock')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Added Stock</span>
                        {renderLatexSortIcon('addedBalanceStock')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortLatex('siteBalanceStock')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Site Stock</span>
                        {renderLatexSortIcon('siteBalanceStock')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedLatex.map(rec => (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap tabular-nums">
                        {rec.isoDate ? formatDDMMYY(rec.isoDate) : rec.date}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div>{rec.site}</div>
                        {rec.remarks && <div className="text-[11px] text-slate-500">{rec.remarks}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatNumber(rec.noOfBarrels, 1)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatKg(rec.wetWeight)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatNumber(rec.drc, 2)}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatKg(rec.dryWeight)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(rec.rate)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(rec.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-600 tabular-nums whitespace-nowrap">
                        {rec.addedBalanceStock > 0 ? `+${formatKg(rec.addedBalanceStock)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-amber-700 tabular-nums whitespace-nowrap">
                        {formatKg(rec.siteBalanceStock)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditLatex(rec)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="Edit latex purchase"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLatex(rec)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title="Delete latex purchase"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">Scrap Purchase Ledger</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              Showing {paginatedScrap.length} of {formatNumber(sortedScrap.length)} entries
            </span>
          </div>

          {paginatedScrap.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">No scrap purchase records found</p>
              <p className="text-xs text-slate-500">
                Use the Record Scrap Purchase form above to save entries directly to the Scrap Purchase page in Google Sheet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4 whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('isoDate')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        <span>Date</span>
                        {renderScrapSortIcon('isoDate')}
                      </button>
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('site')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        <span>Site / Supplier</span>
                        {renderScrapSortIcon('site')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('noOfBags')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Bags</span>
                        {renderScrapSortIcon('noOfBags')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('scrapWeight')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Scrap Wt</span>
                        {renderScrapSortIcon('scrapWeight')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('rate')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Rate</span>
                        {renderScrapSortIcon('rate')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('amount')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Amount</span>
                        {renderScrapSortIcon('amount')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('addedBalanceStock')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Added Stock</span>
                        {renderScrapSortIcon('addedBalanceStock')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => handleSortScrap('siteBalanceStock')} className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto">
                        <span>Site Stock</span>
                        {renderScrapSortIcon('siteBalanceStock')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedScrap.map(rec => (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap tabular-nums">
                        {rec.isoDate ? formatDDMMYY(rec.isoDate) : rec.date}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div>{rec.site}</div>
                        {rec.remarks && <div className="text-[11px] text-slate-500">{rec.remarks}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatNumber(rec.noOfBags)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatKg(rec.scrapWeight)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(rec.rate)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(rec.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-600 tabular-nums whitespace-nowrap">
                        {rec.addedBalanceStock > 0 ? `+${formatKg(rec.addedBalanceStock)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-amber-700 tabular-nums whitespace-nowrap">
                        {formatKg(rec.siteBalanceStock)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditScrap(rec)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="Edit scrap purchase"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteScrap(rec)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title="Delete scrap purchase"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
