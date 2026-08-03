import React, { useState, useMemo, useEffect } from 'react';
import { TappingRecord } from '../types';
import { 
  formatCurrency, 
  formatNumber, 
  formatKg, 
  exportToCSV, 
  calculateKPIs, 
  calculateSiteBlockSummaries, 
  calculateTapperSummaries, 
  calculateDateSummaries 
} from '../utils/dataProcessor';
import { 
  fetchLiveSheetRecords, 
  DEFAULT_SHEET2_URL, 
  getCsvExportUrl 
} from '../utils/csvParser';
import { 
  FileSpreadsheet, 
  RefreshCw, 
  BarChart3, 
  PieChart as PieIcon, 
  MapPin, 
  UserCheck, 
  Calendar, 
  Printer, 
  Download, 
  Table, 
  Sliders, 
  Layers, 
  CheckCircle2, 
  AlertTriangle, 
  TrendingUp, 
  Building2, 
  Sparkles, 
  Filter, 
  DollarSign, 
  TreePine, 
  ExternalLink,
  ChevronRight,
  Info,
  ShieldCheck,
  Search
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  Legend, 
  BarChart, 
  Bar, 
  PieChart, 
  Pie, 
  Cell 
} from 'recharts';

interface Sheet2AnalysisViewProps {
  mainSheetRecords: TappingRecord[];
}

type Sheet2SubTab = 'overview' | 'sites' | 'tappers' | 'hierarchy' | 'schemes' | 'pivot' | 'a4_report';

const COLORS = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#4f46e5', '#ca8a04'];

export const Sheet2AnalysisView: React.FC<Sheet2AnalysisViewProps> = ({ mainSheetRecords }) => {
  const [sheet2Url, setSheet2Url] = useState<string>(() => {
    return localStorage.getItem('cached_sheet2_url') || DEFAULT_SHEET2_URL;
  });
  const [sheet2Records, setSheet2Records] = useState<TappingRecord[]>(() => {
    try {
      const cached = localStorage.getItem('cached_sheet2_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to load cached sheet2 data:', e);
    }
    // Default fallback to main records if sheet2 not yet loaded
    return mainSheetRecords;
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [dataSource, setDataSource] = useState<string>(() => {
    return localStorage.getItem('cached_sheet2_source') || 'main_sheet_fallback';
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => {
    return localStorage.getItem('cached_sheet2_time') || null;
  });
  const [activeSubTab, setActiveSubTab] = useState<Sheet2SubTab>('overview');
  const [gidInput, setGidInput] = useState<string>('1');
  const [customUrlInput, setCustomUrlInput] = useState<string>('');
  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Pivot Table state
  const [pivotRowDim, setPivotRowDim] = useState<'siteBlock' | 'tapper' | 'supervisor' | 'scheme' | 'district' | 'area' | 'tapping'>('siteBlock');
  const [pivotMetric, setPivotMetric] = useState<'latex' | 'scrap' | 'totalProduction' | 'trees' | 'salary' | 'costPerKg'>('latex');

  // Sync Sheet 2 data
  const syncSheet2 = async (targetUrl: string = sheet2Url) => {
    setIsSyncing(true);
    try {
      const result = await fetchLiveSheetRecords(targetUrl);
      if (result.data && result.data.length > 0) {
        setSheet2Records(result.data);
        const sourceLabel = result.source || 'live_google_sheet_2';
        setDataSource(sourceLabel);
        const nowStr = new Date().toLocaleTimeString();
        setLastSyncedAt(nowStr);

        try {
          localStorage.setItem('cached_sheet2_data', JSON.stringify(result.data));
          localStorage.setItem('cached_sheet2_url', targetUrl);
          localStorage.setItem('cached_sheet2_source', sourceLabel);
          localStorage.setItem('cached_sheet2_time', nowStr);
        } catch (e) {
          console.warn('Storage quota limit:', e);
        }
      }
    } catch (err) {
      console.warn('Sheet 2 sync fallback notice:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    // Initial fetch if no cached sheet2 data found
    if (!localStorage.getItem('cached_sheet2_data')) {
      syncSheet2(sheet2Url);
    }
  }, []);

  // Compute stats on Sheet 2 data
  const stats = useMemo(() => calculateKPIs(sheet2Records), [sheet2Records]);
  const siteSummaries = useMemo(() => calculateSiteBlockSummaries(sheet2Records), [sheet2Records]);
  const tapperSummaries = useMemo(() => calculateTapperSummaries(sheet2Records), [sheet2Records]);
  const dateSummaries = useMemo(() => calculateDateSummaries(sheet2Records), [sheet2Records]);

  // Derived Supervisor Breakdown
  const supervisorSummaries = useMemo(() => {
    const map = new Map<string, {
      supervisor: string;
      recordsCount: number;
      trees: number;
      latex: number;
      scrap: number;
      salary: number;
      sites: Set<string>;
      tappers: Set<string>;
    }>();

    sheet2Records.forEach(r => {
      const sup = r.supervisor || 'SUBASH';
      if (!map.has(sup)) {
        map.set(sup, {
          supervisor: sup,
          recordsCount: 0,
          trees: 0,
          latex: 0,
          scrap: 0,
          salary: 0,
          sites: new Set(),
          tappers: new Set()
        });
      }
      const entry = map.get(sup)!;
      entry.recordsCount += 1;
      entry.trees += r.noOfTrees;
      entry.latex += r.latex;
      entry.scrap += r.scrap;
      entry.salary += r.salary;
      if (r.siteBlock) entry.sites.add(r.siteBlock);
      if (r.tapper) entry.tappers.add(r.tapper);
    });

    return Array.from(map.values()).map(e => ({
      ...e,
      totalProduction: e.latex + e.scrap,
      costPerKg: e.latex > 0 ? e.salary / e.latex : 0,
      sitesCount: e.sites.size,
      tappersCount: e.tappers.size
    })).sort((a, b) => b.latex - a.latex);
  }, [sheet2Records]);

  // Derived Scheme Breakdown
  const schemeSummaries = useMemo(() => {
    const map = new Map<string, { scheme: string; latex: number; scrap: number; trees: number; salary: number; count: number }>();
    sheet2Records.forEach(r => {
      const sch = r.scheme || 'ADOPTION';
      if (!map.has(sch)) {
        map.set(sch, { scheme: sch, latex: 0, scrap: 0, trees: 0, salary: 0, count: 0 });
      }
      const cur = map.get(sch)!;
      cur.latex += r.latex;
      cur.scrap += r.scrap;
      cur.trees += r.noOfTrees;
      cur.salary += r.salary;
      cur.count += 1;
    });
    return Array.from(map.values()).map(s => ({
      ...s,
      totalProd: s.latex + s.scrap,
      yieldRate: s.trees > 0 ? (s.latex / s.trees) * 100 : 0
    })).sort((a, b) => b.latex - a.latex);
  }, [sheet2Records]);

  // Derived Tapping Cycle (D3 vs D2)
  const tappingSummaries = useMemo(() => {
    const map = new Map<string, { tapping: string; latex: number; scrap: number; trees: number; salary: number; count: number }>();
    sheet2Records.forEach(r => {
      const tap = r.tapping || 'D3';
      if (!map.has(tap)) {
        map.set(tap, { tapping: tap, latex: 0, scrap: 0, trees: 0, salary: 0, count: 0 });
      }
      const cur = map.get(tap)!;
      cur.latex += r.latex;
      cur.scrap += r.scrap;
      cur.trees += r.noOfTrees;
      cur.salary += r.salary;
      cur.count += 1;
    });
    return Array.from(map.values()).map(t => ({
      ...t,
      totalProd: t.latex + t.scrap,
      yieldRate: t.trees > 0 ? (t.latex / t.trees) * 100 : 0
    })).sort((a, b) => b.latex - a.latex);
  }, [sheet2Records]);

  // Recharts trend data
  const trendChartData = useMemo(() => {
    return dateSummaries.slice(-20).map(d => ({
      date: d.displayDate || d.date,
      Latex: Math.round(d.totalLatexKg * 10) / 10,
      Scrap: Math.round(d.totalScrapKg * 10) / 10,
      Production: Math.round(d.totalProductionKg * 10) / 10
    }));
  }, [dateSummaries]);

  // Recharts top 8 sites
  const topSitesChartData = useMemo(() => {
    return siteSummaries.slice(0, 8).map(s => ({
      site: s.siteBlock,
      Latex: Math.round(s.totalLatexKg),
      Scrap: Math.round(s.totalScrapKg),
      YieldRate: Math.round(s.yieldRate * 10) / 10
    }));
  }, [siteSummaries]);

  // Pie chart latex vs scrap ratio
  const ratioPieData = useMemo(() => [
    { name: 'Latex Kg', value: Math.round(stats.totalLatexKg) },
    { name: 'Scrap Kg', value: Math.round(stats.totalScrapKg) }
  ], [stats]);

  // Dynamic Pivot Matrix calculation
  const pivotMatrix = useMemo(() => {
    const map = new Map<string, {
      key: string;
      count: number;
      trees: number;
      latex: number;
      scrap: number;
      totalProduction: number;
      salary: number;
      incentive: number;
    }>();

    sheet2Records.forEach(r => {
      const keyVal = String(r[pivotRowDim] || 'Unspecified').trim() || 'Unspecified';
      if (!map.has(keyVal)) {
        map.set(keyVal, {
          key: keyVal,
          count: 0,
          trees: 0,
          latex: 0,
          scrap: 0,
          totalProduction: 0,
          salary: 0,
          incentive: 0
        });
      }
      const cur = map.get(keyVal)!;
      cur.count += 1;
      cur.trees += r.noOfTrees;
      cur.latex += r.latex;
      cur.scrap += r.scrap;
      cur.totalProduction += (r.latex + r.scrap);
      cur.salary += r.salary;
      cur.incentive += r.incentive;
    });

    return Array.from(map.values()).map(item => {
      const yieldRate = item.trees > 0 ? (item.latex / item.trees) * 100 : 0;
      const costPerKg = item.latex > 0 ? item.salary / item.latex : 0;
      const scrapPct = item.totalProduction > 0 ? (item.scrap / item.totalProduction) * 100 : 0;
      return {
        ...item,
        yieldRate,
        costPerKg,
        scrapPct
      };
    }).sort((a, b) => b.latex - a.latex);
  }, [sheet2Records, pivotRowDim]);

  // Apply custom sheet 2 GID or URL
  const handleApplyGid = (gid: string) => {
    let newUrl = DEFAULT_SHEET2_URL;
    if (gid) {
      const match = DEFAULT_SHEET2_URL.match(/\/d\/([a-zA-Z0-9-_]+)/);
      if (match && match[1]) {
        newUrl = `https://docs.google.com/spreadsheets/d/${match[1]}/edit#gid=${gid}`;
      }
    }
    setSheet2Url(newUrl);
    setShowConfigModal(false);
    syncSheet2(newUrl);
  };

  const handleApplyCustomUrl = () => {
    if (customUrlInput.trim()) {
      setSheet2Url(customUrlInput.trim());
      setShowConfigModal(false);
      syncSheet2(customUrlInput.trim());
    }
  };

  const handleExportSheet2CSV = () => {
    exportToCSV(sheet2Records, `google_sheet2_analysis_report_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const handlePrintA4Report = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top Sheet 2 Sync & Status Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 rounded-2xl p-5 border border-slate-700 shadow-xl text-white">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-xl bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shadow-inner">
              <FileSpreadsheet className="w-6 h-6 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2.5">
                <h2 className="text-lg font-bold tracking-tight text-white">Master Data Analysis Module</h2>
                <span className="px-2.5 py-0.5 text-[10px] font-extrabold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 rounded-full tracking-wider">
                  Master Analytics
                </span>
              </div>
              <p className="text-xs text-slate-300 flex items-center space-x-2 mt-0.5">
                <span>Multi-Dimensional Master Analytics</span>
                <span>•</span>
                <span className="text-emerald-400 font-semibold">{sheet2Records.length} Records Analyzed</span>
                {lastSyncedAt && (
                  <>
                    <span>•</span>
                    <span className="text-slate-400">Synced: {lastSyncedAt}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto justify-end">
            <button
              onClick={() => setShowConfigModal(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-medium text-slate-200 transition-colors"
            >
              <Sliders className="w-3.5 h-3.5 text-indigo-400" />
              <span>Change Sheet Tab / GID</span>
            </button>

            <button
              onClick={() => syncSheet2(sheet2Url)}
              disabled={isSyncing}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all disabled:opacity-50 shadow-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing Sheet 2...' : 'Re-sync Sheet 2'}</span>
            </button>

            <button
              onClick={handleExportSheet2CSV}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-600 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Sub-Navigation Tabs inside Sheet 2 Module */}
        <div className="mt-5 pt-4 border-t border-slate-700/60 flex items-center space-x-1 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveSubTab('overview')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'overview'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Executive Overview</span>
          </button>

          <button
            onClick={() => setActiveSubTab('sites')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'sites'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Site // Block Matrix</span>
          </button>

          <button
            onClick={() => setActiveSubTab('tappers')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'tappers'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Tapper Productivity</span>
          </button>

          <button
            onClick={() => setActiveSubTab('hierarchy')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'hierarchy'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Supervisor & Area</span>
          </button>

          <button
            onClick={() => setActiveSubTab('schemes')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'schemes'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Scheme & Cycle</span>
          </button>

          <button
            onClick={() => setActiveSubTab('pivot')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'pivot'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Table className="w-3.5 h-3.5 text-amber-400" />
            <span>Custom Pivot Matrix</span>
          </button>

          <button
            onClick={() => setActiveSubTab('a4_report')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'a4_report'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Printer className="w-3.5 h-3.5 text-emerald-400" />
            <span>A4 Printable Report</span>
          </button>
        </div>
      </div>

      {/* Sheet 2 Config Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-base">Configure Google Sheet 2 Link</h3>
              </div>
              <button
                onClick={() => setShowConfigModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Select Tab GID (e.g. 1 for Sheet2, 0 for Sheet1)
                </label>
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleApplyGid('1')}
                    className="flex-1 py-2 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold transition-colors"
                  >
                    Sheet 2 (GID=1)
                  </button>

                  <button
                    onClick={() => handleApplyGid('0')}
                    className="flex-1 py-2 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-bold transition-colors"
                  >
                    Sheet 1 (GID=0)
                  </button>

                  <button
                    onClick={() => handleApplyGid('2')}
                    className="flex-1 py-2 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-bold transition-colors"
                  >
                    Sheet 3 (GID=2)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Or Enter Custom Google Sheet URL
                </label>
                <input
                  type="text"
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=1"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowConfigModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>

              <button
                onClick={handleApplyCustomUrl}
                disabled={!customUrlInput.trim()}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50 shadow-md transition-colors"
              >
                Apply Custom Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 1: EXECUTIVE OVERVIEW */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          {/* Key KPI Stats Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Latex Yield</p>
              <p className="text-xl font-extrabold text-blue-600">{formatKg(stats.totalLatexKg)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Primary Crop Yield</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Scrap Latex Yield</p>
              <p className="text-xl font-extrabold text-amber-600">{formatKg(stats.totalScrapKg)}</p>
              <p className="text-[11px] text-slate-400 font-medium">{stats.scrapPercentage.toFixed(1)}% Scrap Ratio</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Tapped Trees</p>
              <p className="text-xl font-extrabold text-slate-900">{formatNumber(stats.totalTrees)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Across {stats.activeSitesCount} Sites</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Yield / 100 Trees</p>
              <p className="text-xl font-extrabold text-emerald-600">{stats.yieldEfficiency100Trees.toFixed(2)} Kg</p>
              <p className="text-[11px] text-slate-400 font-medium">Yield Efficiency</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Gross Pay</p>
              <p className="text-xl font-extrabold text-purple-600">{formatCurrency(stats.totalCost)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Salary + Incentives</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Avg Cost / Kg Latex</p>
              <p className="text-xl font-extrabold text-slate-900">
                {stats.totalLatexKg > 0 ? formatCurrency(stats.totalCost / stats.totalLatexKg) : '₹0'}
              </p>
              <p className="text-[11px] text-slate-400 font-medium">Production Cost</p>
            </div>
          </div>

          {/* Visual Recharts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Daily Production Area Chart */}
            <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-800">Daily Production Timeline</h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-400">Last 20 Logged Days</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorLatex" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.8}/>
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorScrap" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#d97706" stopOpacity={0.8}/>
                        <stop offset="95%" stopColor="#d97706" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                    <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
                    <RechartsTooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area type="monotone" dataKey="Latex" stroke="#2563eb" fillOpacity={1} fill="url(#colorLatex)" />
                    <Area type="monotone" dataKey="Scrap" stroke="#d97706" fillOpacity={1} fill="url(#colorScrap)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Ratio Pie Chart */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3 flex flex-col justify-between">
              <div className="flex items-center space-x-2">
                <PieIcon className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-800">Latex vs Scrap Output Ratio</h3>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={ratioPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      <Cell fill="#2563eb" />
                      <Cell fill="#d97706" />
                    </Pie>
                    <RechartsTooltip formatter={(val: any) => [`${val} Kg`, '']} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 flex justify-around text-center text-xs">
                <div>
                  <p className="text-slate-400 font-medium">Latex Share</p>
                  <p className="font-bold text-blue-600">{(100 - stats.scrapPercentage).toFixed(1)}%</p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Scrap Share</p>
                  <p className="font-bold text-amber-600">{stats.scrapPercentage.toFixed(1)}%</p>
                </div>
              </div>
            </div>
          </div>

          {/* Top Sites Bar Chart */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-800">Top 8 Site // Blocks Yield Comparison (Kg)</h3>
              </div>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topSitesChartData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="site" tick={{ fontSize: 10 }} stroke="#94a3b8" interval={0} angle={-15} textAnchor="end" />
                  <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
                  <RechartsTooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="Latex" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Scrap" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SITE BLOCK MATRIX */}
      {activeSubTab === 'sites' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                <MapPin className="w-4 h-4 text-indigo-600" />
                <span>Site // Block Yield & Cost Performance Matrix</span>
              </h3>
              <p className="text-xs text-slate-500">Comprehensive yield, density and wage cost analysis per block</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search site or block..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white font-semibold">
                  <th className="p-3 border-b border-slate-700">Site // Block</th>
                  <th className="p-3 border-b border-slate-700">Area & District</th>
                  <th className="p-3 border-b border-slate-700 text-right">Trees</th>
                  <th className="p-3 border-b border-slate-700 text-right">Latex (Kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Scrap (Kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Yield/100 Trees</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Pay</th>
                  <th className="p-3 border-b border-slate-700 text-right">Cost/Kg Latex</th>
                  <th className="p-3 border-b border-slate-700 text-center">Efficiency Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {siteSummaries
                  .filter(s => !searchTerm || s.siteBlock.toLowerCase().includes(searchTerm.toLowerCase()))
                  .map((site, i) => {
                    const isHighYield = site.yieldRate >= stats.yieldEfficiency100Trees;
                    return (
                      <tr key={site.siteBlock} className="hover:bg-indigo-50/50 transition-colors">
                        <td className="p-3 font-bold text-slate-900">{site.siteBlock}</td>
                        <td className="p-3 text-slate-500">{site.area || 'Subash'} • {site.district}</td>
                        <td className="p-3 text-right font-mono text-slate-700">{formatNumber(site.totalTrees)}</td>
                        <td className="p-3 text-right font-bold text-blue-600">{formatKg(site.totalLatexKg)}</td>
                        <td className="p-3 text-right font-semibold text-amber-600">{formatKg(site.totalScrapKg)}</td>
                        <td className="p-3 text-right font-bold text-emerald-600">{site.yieldRate.toFixed(2)} Kg</td>
                        <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(site.totalSalary)}</td>
                        <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(site.costPerKg)}</td>
                        <td className="p-3 text-center">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            isHighYield 
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}>
                            {isHighYield ? 'Top Yield' : 'Standard'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: TAPPER PRODUCTIVITY */}
      {activeSubTab === 'tappers' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div>
            <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <span>Tapper Productivity & Wage Benchmark Matrix</span>
            </h3>
            <p className="text-xs text-slate-500">Individual worker yield, attendance days, and daily output rates</p>
          </div>

          <div className="overflow-x-auto border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white font-semibold">
                  <th className="p-3 border-b border-slate-700">Tapper Name</th>
                  <th className="p-3 border-b border-slate-700 text-center">Work Days</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Trees</th>
                  <th className="p-3 border-b border-slate-700 text-right">Latex Output (Kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Avg Trees/Day</th>
                  <th className="p-3 border-b border-slate-700 text-right">Avg Latex/Day</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Salary</th>
                  <th className="p-3 border-b border-slate-700 text-right">Incentive</th>
                  <th className="p-3 border-b border-slate-700 text-right">Yield Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {tapperSummaries.map((tap) => (
                  <tr key={tap.tapper} className="hover:bg-indigo-50/50 transition-colors">
                    <td className="p-3 font-bold text-slate-900">{tap.tapper}</td>
                    <td className="p-3 text-center text-slate-700 font-mono">{tap.daysWorked} Days</td>
                    <td className="p-3 text-right font-mono text-slate-700">{formatNumber(tap.totalTrees)}</td>
                    <td className="p-3 text-right font-bold text-blue-600">{formatKg(tap.totalLatexKg)}</td>
                    <td className="p-3 text-right text-slate-800 font-mono">{Math.round(tap.avgTreesPerDay)}</td>
                    <td className="p-3 text-right font-semibold text-emerald-600">{tap.avgLatexPerDay.toFixed(1)} Kg</td>
                    <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(tap.totalSalary)}</td>
                    <td className="p-3 text-right text-purple-600 font-mono">{formatCurrency(tap.totalIncentive)}</td>
                    <td className="p-3 text-right font-bold text-indigo-600">{tap.yieldRate.toFixed(2)} Kg/100 Trees</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: HIERARCHY ANALYSIS */}
      {activeSubTab === 'hierarchy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Supervisor Card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
              <Building2 className="w-4 h-4 text-indigo-600" />
              <span>Supervisor Area Allocation & Production</span>
            </h3>

            <div className="space-y-3">
              {supervisorSummaries.map(sup => (
                <div key={sup.supervisor} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-900 text-sm">{sup.supervisor}</span>
                    <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                      {sup.sitesCount} Sites • {sup.tappersCount} Workers
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-slate-200">
                    <div>
                      <p className="text-slate-400">Total Latex</p>
                      <p className="font-bold text-blue-600">{formatKg(sup.latex)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Total Pay</p>
                      <p className="font-bold text-slate-800">{formatCurrency(sup.salary)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Cost / Kg</p>
                      <p className="font-bold text-emerald-600">{formatCurrency(sup.costPerKg)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Scheme & Cycle Overview */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>Tapping Cycle (D3/D2) Yield Benchmark</span>
            </h3>

            <div className="space-y-3">
              {tappingSummaries.map(tap => (
                <div key={tap.tapping} className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-900 text-sm">System: {tap.tapping}</span>
                    <span className="text-xs font-bold text-emerald-700">{tap.count} Harvesting Logs</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-emerald-200/60">
                    <div>
                      <p className="text-slate-500">Latex Yield</p>
                      <p className="font-bold text-blue-600">{formatKg(tap.latex)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Trees Tapped</p>
                      <p className="font-bold text-slate-800">{formatNumber(tap.trees)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Yield Efficiency</p>
                      <p className="font-bold text-emerald-700">{tap.yieldRate.toFixed(2)} Kg/100 Trees</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: SCHEMES */}
      {activeSubTab === 'schemes' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Scheme Comparative Analysis (Adoption vs Standard)</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {schemeSummaries.map(sch => (
              <div key={sch.scheme} className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="font-extrabold text-slate-900 text-base">Scheme: {sch.scheme}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                    {sch.count} Logged Records
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Total Latex</p>
                    <p className="text-lg font-bold text-blue-600">{formatKg(sch.latex)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Total Scrap</p>
                    <p className="text-lg font-bold text-amber-600">{formatKg(sch.scrap)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Trees Tapped</p>
                    <p className="text-sm font-bold text-slate-800">{formatNumber(sch.trees)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Yield / 100 Trees</p>
                    <p className="text-sm font-bold text-emerald-600">{sch.yieldRate.toFixed(2)} Kg</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 6: DYNAMIC CUSTOM PIVOT MATRIX */}
      {activeSubTab === 'pivot' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex items-center space-x-2">
              <Table className="w-5 h-5 text-indigo-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Custom Pivot Table Generator</h3>
                <p className="text-xs text-slate-500">Group Sheet 2 data dynamically by any dimension and calculate metrics</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Row Dimension</label>
                <select
                  value={pivotRowDim}
                  onChange={(e: any) => setPivotRowDim(e.target.value)}
                  className="text-xs bg-white border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                >
                  <option value="siteBlock">Site // Block</option>
                  <option value="tapper">Tapper</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="scheme">Scheme</option>
                  <option value="district">District</option>
                  <option value="area">Area</option>
                  <option value="tapping">Tapping Cycle</option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white font-semibold">
                  <th className="p-3 border-b border-slate-700 capitalize">{pivotRowDim.replace(/([A-Z])/g, ' $1')}</th>
                  <th className="p-3 border-b border-slate-700 text-center">Records</th>
                  <th className="p-3 border-b border-slate-700 text-right">Trees</th>
                  <th className="p-3 border-b border-slate-700 text-right">Latex (Kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Scrap (Kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Production</th>
                  <th className="p-3 border-b border-slate-700 text-right">Yield / 100 Trees</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Pay</th>
                  <th className="p-3 border-b border-slate-700 text-right">Cost / Kg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {pivotMatrix.map(row => (
                  <tr key={row.key} className="hover:bg-indigo-50/50 transition-colors">
                    <td className="p-3 font-bold text-slate-900">{row.key}</td>
                    <td className="p-3 text-center text-slate-500 font-mono">{row.count}</td>
                    <td className="p-3 text-right text-slate-700 font-mono">{formatNumber(row.trees)}</td>
                    <td className="p-3 text-right font-bold text-blue-600">{formatKg(row.latex)}</td>
                    <td className="p-3 text-right font-semibold text-amber-600">{formatKg(row.scrap)}</td>
                    <td className="p-3 text-right font-bold text-slate-900">{formatKg(row.totalProduction)}</td>
                    <td className="p-3 text-right font-bold text-emerald-600">{row.yieldRate.toFixed(2)} Kg</td>
                    <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(row.salary)}</td>
                    <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(row.costPerKg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 7: PRINTABLE A4 REPORT */}
      {activeSubTab === 'a4_report' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center space-x-2">
              <Printer className="w-5 h-5 text-indigo-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Master Executive A4 Printable Report</h3>
                <p className="text-xs text-slate-500">Official formatted print layout for multi-dimensional data analysis</p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={handlePrintA4Report}
                className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 font-bold text-xs shadow-md transition-all"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print A4 Report</span>
              </button>
            </div>
          </div>

          {/* Printable Container */}
          <div id="sheet2-a4-report" className="bg-white p-8 rounded-xl border border-slate-300 shadow-lg space-y-6 text-slate-900 font-sans max-w-4xl mx-auto">
            {/* Report Header */}
            <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-start">
              <div>
                <h1 className="text-xl font-extrabold uppercase tracking-tight text-slate-900">G AND G RUBBERS</h1>
                <p className="text-xs text-slate-600 font-medium">RUBBER TAPPING MANAGEMENT & ANALYSIS SYSTEM</p>
                <p className="text-xs font-bold text-indigo-700 mt-1">MODULE: MASTER DATA ANALYSIS REPORT</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold text-slate-800">Date Generated: {new Date().toLocaleDateString()}</p>
                <p className="text-slate-500">Source: Google Sheet Tab #2 (GID=1)</p>
                <p className="text-slate-500">Total Records: {sheet2Records.length}</p>
              </div>
            </div>

            {/* KPI Summary Grid */}
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1 mb-2">
                I. Executive Key Metrics Summary
              </h2>
              <div className="grid grid-cols-4 gap-3 text-xs border border-slate-300 rounded p-3 bg-slate-50">
                <div>
                  <span className="text-slate-500 block">Total Latex Output</span>
                  <span className="font-bold text-blue-700 text-sm">{formatKg(stats.totalLatexKg)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Total Scrap Output</span>
                  <span className="font-bold text-amber-700 text-sm">{formatKg(stats.totalScrapKg)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Total Trees Tapped</span>
                  <span className="font-bold text-slate-900 text-sm">{formatNumber(stats.totalTrees)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Yield / 100 Trees</span>
                  <span className="font-bold text-emerald-700 text-sm">{stats.yieldEfficiency100Trees.toFixed(2)} Kg</span>
                </div>
              </div>
            </div>

            {/* Site Summary Table */}
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1 mb-2">
                II. Site // Block Performance Breakdown
              </h2>
              <table className="w-full text-xs text-left border border-slate-300">
                <thead className="bg-slate-100 font-bold border-b border-slate-300">
                  <tr>
                    <th className="p-2 border-r border-slate-300">Site // Block</th>
                    <th className="p-2 border-r border-slate-300 text-right">Trees</th>
                    <th className="p-2 border-r border-slate-300 text-right">Latex (Kg)</th>
                    <th className="p-2 border-r border-slate-300 text-right">Scrap (Kg)</th>
                    <th className="p-2 border-r border-slate-300 text-right">Yield/100 Trees</th>
                    <th className="p-2 text-right">Total Pay (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {siteSummaries.map(site => (
                    <tr key={site.siteBlock}>
                      <td className="p-2 border-r border-slate-300 font-bold">{site.siteBlock}</td>
                      <td className="p-2 border-r border-slate-300 text-right">{formatNumber(site.totalTrees)}</td>
                      <td className="p-2 border-r border-slate-300 text-right font-bold text-blue-700">{formatKg(site.totalLatexKg)}</td>
                      <td className="p-2 border-r border-slate-300 text-right">{formatKg(site.totalScrapKg)}</td>
                      <td className="p-2 border-r border-slate-300 text-right font-bold text-emerald-700">{site.yieldRate.toFixed(2)}</td>
                      <td className="p-2 text-right font-mono">{formatCurrency(site.totalSalary)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Report Signoff Footer */}
            <div className="pt-8 grid grid-cols-2 gap-8 text-xs font-medium border-t border-slate-200">
              <div>
                <p className="text-slate-500">Prepared By:</p>
                <div className="h-10"></div>
                <p className="font-bold border-t border-slate-400 pt-1">Estate Supervisor / Analyst</p>
              </div>
              <div className="text-right">
                <p className="text-slate-500">Approved By:</p>
                <div className="h-10"></div>
                <p className="font-bold border-t border-slate-400 pt-1">G AND G RUBBERS Management</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
