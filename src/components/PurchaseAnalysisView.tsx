import React, { useState, useMemo, useEffect } from 'react';
import { PurchaseRecord } from '../types';
import defaultPurchaseData from '../data/defaultPurchaseData.json';
import { 
  formatCurrency, 
  formatNumber, 
  formatKg, 
  calculatePurchaseKPIs, 
  calculatePurchaseSiteSummaries, 
  exportPurchaseToCSV 
} from '../utils/dataProcessor';
import { 
  fetchLivePurchaseRecords, 
  DEFAULT_PURCHASE_SHEET_URL 
} from '../utils/csvParser';
import { 
  ShoppingBag, 
  RefreshCw, 
  BarChart3, 
  PieChart as PieIcon, 
  MapPin, 
  Calendar, 
  Printer, 
  Download, 
  Table, 
  Sliders, 
  DollarSign, 
  TrendingUp, 
  Building2, 
  Filter, 
  Search, 
  Truck, 
  Percent, 
  Scale, 
  Droplet, 
  Layers, 
  CheckCircle2, 
  ArrowUpDown,
  FileSpreadsheet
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

type PurchaseSubTab = 'overview' | 'sites' | 'ledger' | 'a4_report';

export const PurchaseAnalysisView: React.FC = () => {
  const [sheetUrl, setSheetUrl] = useState<string>(() => {
    const cached = localStorage.getItem('cached_purchase_sheet_url');
    if (cached && !cached.includes('1Xu_Tknuv4')) return cached;
    return DEFAULT_PURCHASE_SHEET_URL;
  });

  const [records, setRecords] = useState<PurchaseRecord[]>(() => {
    try {
      const cached = localStorage.getItem('cached_purchase_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to load cached purchase data:', e);
    }
    return defaultPurchaseData as PurchaseRecord[];
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => {
    return localStorage.getItem('cached_purchase_time') || null;
  });
  const [activeSubTab, setActiveSubTab] = useState<PurchaseSubTab>('overview');
  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);
  const [customUrlInput, setCustomUrlInput] = useState<string>('');
  const [gidInput, setGidInput] = useState<string>('1010856880');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [siteFilter, setSiteFilter] = useState<string>('ALL');

  // Sorting for Ledger
  const [sortField, setSortField] = useState<keyof PurchaseRecord>('isoDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  const syncPurchaseData = async (targetUrl: string = sheetUrl) => {
    setIsSyncing(true);
    try {
      const result = await fetchLivePurchaseRecords(targetUrl);
      if (result.data && result.data.length > 0) {
        setRecords(result.data);
        const nowStr = new Date().toLocaleTimeString();
        setLastSyncedAt(nowStr);

        try {
          localStorage.setItem('cached_purchase_data', JSON.stringify(result.data));
          localStorage.setItem('cached_purchase_sheet_url', targetUrl);
          localStorage.setItem('cached_purchase_time', nowStr);
        } catch (e) {
          console.warn('Storage limit for purchase cache:', e);
        }
      }
    } catch (err) {
      console.warn('Sync notice:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    syncPurchaseData(sheetUrl);
  }, []);

  // Filtered Records
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      const matchesSearch = !searchTerm || 
        r.site.toLowerCase().includes(searchTerm.toLowerCase()) || 
        String(r.rawId).includes(searchTerm) ||
        r.date.includes(searchTerm);
      const matchesSite = siteFilter === 'ALL' || r.site === siteFilter;
      return matchesSearch && matchesSite;
    });
  }, [records, searchTerm, siteFilter]);

  // Unique sites for dropdown
  const uniqueSites = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => {
      if (r.site) set.add(r.site);
    });
    return Array.from(set).sort();
  }, [records]);

  // Sorted Ledger Records
  const sortedLedgerRecords = useMemo(() => {
    return [...filteredRecords].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];

      if (typeof valA === 'string') valA = (valA as string).toLowerCase();
      if (typeof valB === 'string') valB = (valB as string).toLowerCase();

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredRecords, sortField, sortDirection]);

  // KPI Calculations
  const kpis = useMemo(() => calculatePurchaseKPIs(filteredRecords), [filteredRecords]);
  const siteSummaries = useMemo(() => calculatePurchaseSiteSummaries(filteredRecords), [filteredRecords]);

  // Chart 1: Date Trend Data (Dry Wt, Amount, Rate)
  const trendData = useMemo(() => {
    const map = new Map<string, { date: string; dryWeight: number; amount: number; rate: number; count: number }>();
    records.forEach(r => {
      const dKey = r.date || '05-05-2026';
      if (!map.has(dKey)) {
        map.set(dKey, { date: dKey, dryWeight: 0, amount: 0, rate: 0, count: 0 });
      }
      const cur = map.get(dKey)!;
      cur.dryWeight += r.dryWeight;
      cur.amount += r.amount;
      cur.rate += r.rate;
      cur.count += 1;
    });

    return Array.from(map.values()).map(d => ({
      date: d.date,
      'Dry Wt (kg)': Math.round(d.dryWeight),
      'Amount (₹)': Math.round(d.amount),
      'Avg Rate (₹)': d.count > 0 ? Math.round(d.rate / d.count) : 0
    }));
  }, [records]);

  // Chart 2: Top Sites by Total Amount
  const topSitesData = useMemo(() => {
    return siteSummaries.slice(0, 8).map(s => ({
      site: s.site.length > 15 ? s.site.slice(0, 15) + '...' : s.site,
      fullSite: s.site,
      'Amount (₹)': Math.round(s.totalAmount),
      'Dry Wt (kg)': Math.round(s.totalDryWeight),
      'Avg DRC %': Math.round(s.avgDrc * 10) / 10
    }));
  }, [siteSummaries]);

  // Handler for sorting column
  const handleSort = (field: keyof PurchaseRecord) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleApplyGid = (gid: string) => {
    const baseUrl = 'https://docs.google.com/spreadsheets/d/1Xu_Tknuv4_CtShvb_YScSWbfqks1R47uqdJ_ZXX7ato/edit';
    const newUrl = `${baseUrl}#gid=${gid}`;
    setSheetUrl(newUrl);
    setShowConfigModal(false);
    syncPurchaseData(newUrl);
  };

  const handleApplyCustomUrl = () => {
    if (customUrlInput.trim()) {
      setSheetUrl(customUrlInput.trim());
      setShowConfigModal(false);
      syncPurchaseData(customUrlInput.trim());
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Navigation Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 rounded-2xl p-5 border border-emerald-700/50 shadow-xl text-white">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shadow-inner">
              <ShoppingBag className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2.5">
                <h2 className="text-lg font-bold tracking-tight text-white">Rubber Purchase Analysis</h2>
                <span className="px-2.5 py-0.5 text-[10px] font-extrabold uppercase bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 rounded-full tracking-wider">
                  Sheet 2 Data (GID=1010856880)
                </span>
              </div>
              <p className="text-xs text-emerald-200/80 flex items-center space-x-2 mt-0.5">
                <span>Procurement, DRC %, Wet/Dry Weight & Rate Matrix</span>
                <span>•</span>
                <span className="text-amber-300 font-semibold">{records.length} Purchase Logs</span>
                {lastSyncedAt && (
                  <>
                    <span>•</span>
                    <span className="text-slate-300">Synced: {lastSyncedAt}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto justify-end">
            <button
              onClick={() => setShowConfigModal(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-600 text-xs font-medium text-slate-200 transition-colors"
            >
              <Sliders className="w-3.5 h-3.5 text-emerald-400" />
              <span>Change Sheet Link</span>
            </button>

            <button
              onClick={() => syncPurchaseData(sheetUrl)}
              disabled={isSyncing}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all disabled:opacity-50 shadow-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing Sheet2...' : 'Re-sync Sheet2 Data'}</span>
            </button>

            <button
              onClick={() => exportPurchaseToCSV(filteredRecords)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-600 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Sub Navigation Bar */}
        <div className="mt-5 pt-4 border-t border-emerald-800/60 flex items-center space-x-1 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveSubTab('overview')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'overview'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-emerald-200 hover:bg-emerald-800/60 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Procurement Overview</span>
          </button>

          <button
            onClick={() => setActiveSubTab('sites')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'sites'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-emerald-200 hover:bg-emerald-800/60 hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Supplier / Site Matrix</span>
          </button>

          <button
            onClick={() => setActiveSubTab('ledger')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'ledger'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-emerald-200 hover:bg-emerald-800/60 hover:text-white'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>Transactions Ledger</span>
          </button>

          <button
            onClick={() => setActiveSubTab('a4_report')}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'a4_report'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-emerald-200 hover:bg-emerald-800/60 hover:text-white'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Printable Statement</span>
          </button>
        </div>
      </div>

      {/* Sheet Configuration Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-base">Configure Google Sheet2 (Purchase Data)</h3>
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
                  Select Preset Tab GID
                </label>
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleApplyGid('1010856880')}
                    className="flex-1 py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold transition-colors"
                  >
                    Sheet2 (GID=1010856880)
                  </button>

                  <button
                    onClick={() => handleApplyGid('1')}
                    className="flex-1 py-2 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-bold transition-colors"
                  >
                    Tab 2 (GID=1)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Or Paste Custom Google Sheet URL
                </label>
                <input
                  type="text"
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=1010856880"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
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
                className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 shadow-md transition-colors"
              >
                Apply Custom Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search site, ID or date..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full md:w-auto">
          <div className="flex items-center space-x-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-bold text-slate-600">Site Filter:</span>
          </div>
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">All Sites ({uniqueSites.length})</option>
            {uniqueSites.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Purchase Spend</p>
          <p className="text-xl font-extrabold text-emerald-600">{formatCurrency(kpis.totalAmount)}</p>
          <p className="text-[11px] text-slate-400 font-medium">{kpis.totalPurchases} Logged Purchases</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Dry Weight</p>
          <p className="text-xl font-extrabold text-blue-600">{formatKg(kpis.totalDryWeight)}</p>
          <p className="text-[11px] text-slate-400 font-medium">Net Dry Rubber</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Wet Weight</p>
          <p className="text-xl font-extrabold text-amber-600">{formatKg(kpis.totalWetWeight)}</p>
          <p className="text-[11px] text-slate-400 font-medium">Raw Latex Weight</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Average DRC %</p>
          <p className="text-xl font-extrabold text-purple-600">{kpis.avgDrc.toFixed(1)}%</p>
          <p className="text-[11px] text-slate-400 font-medium">Dry Content Ratio</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Avg Rate / Kg</p>
          <p className="text-xl font-extrabold text-slate-900">{formatCurrency(kpis.avgRate)}</p>
          <p className="text-[11px] text-slate-400 font-medium">Effective Purchase Rate</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Barrels</p>
          <p className="text-xl font-extrabold text-indigo-600">{formatNumber(kpis.totalBarrels)} Brls</p>
          <p className="text-[11px] text-slate-400 font-medium">Across {kpis.uniqueSitesCount} Suppliers</p>
        </div>
      </div>

      {/* SUB-TAB 1: OVERVIEW & CHARTS */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Daily Trend Chart */}
            <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-bold text-slate-800">Dry Weight & Purchase Expenditure Timeline</h3>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorAmount" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.8}/>
                        <stop offset="95%" stopColor="#059669" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorDryWeight" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.8}/>
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                    <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
                    <RechartsTooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area type="monotone" dataKey="Amount (₹)" stroke="#059669" fillOpacity={1} fill="url(#colorAmount)" />
                    <Area type="monotone" dataKey="Dry Wt (kg)" stroke="#2563eb" fillOpacity={1} fill="url(#colorDryWeight)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Suppliers / Sites Breakdown */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center space-x-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-800">Top Sites Spend Share</h3>
              </div>
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {siteSummaries.map((s, idx) => (
                  <div key={s.site} className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                    <div className="space-y-0.5 max-w-[160px] truncate">
                      <p className="font-bold text-slate-900 truncate">{s.site}</p>
                      <p className="text-[10px] text-slate-500">{s.totalBarrels} Barrels • DRC {s.avgDrc.toFixed(0)}%</p>
                    </div>
                    <div className="text-right">
                      <p className="font-extrabold text-emerald-600">{formatCurrency(s.totalAmount)}</p>
                      <p className="text-[10px] font-bold text-slate-400">{s.percentOfTotalSpend.toFixed(1)}% Share</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bar Chart comparing Sites by Dry Wt and Amount */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center space-x-2">
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-800">Site Procurement Comparison (Amount ₹ vs Dry Weight Kg)</h3>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topSitesData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="site" tick={{ fontSize: 10 }} stroke="#94a3b8" interval={0} angle={-15} textAnchor="end" />
                  <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
                  <RechartsTooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="Amount (₹)" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Dry Wt (kg)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SUPPLIER / SITE MATRIX */}
      {activeSubTab === 'sites' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden p-5 space-y-4">
          <div>
            <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
              <Building2 className="w-4 h-4 text-emerald-600" />
              <span>Supplier & Site Procurement Matrix</span>
            </h3>
            <p className="text-xs text-slate-500">Breakdown of purchases grouped by supplier site</p>
          </div>

          <div className="overflow-x-auto border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white font-semibold">
                  <th className="p-3 border-b border-slate-700">Site / Supplier</th>
                  <th className="p-3 border-b border-slate-700 text-center">Orders</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Barrels</th>
                  <th className="p-3 border-b border-slate-700 text-right">Wet Weight (kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Avg DRC %</th>
                  <th className="p-3 border-b border-slate-700 text-right">Dry Weight (kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Avg Rate (₹)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Total Spend (₹)</th>
                  <th className="p-3 border-b border-slate-700 text-right">% Spend Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {siteSummaries.map((site) => (
                  <tr key={site.site} className="hover:bg-emerald-50/50 transition-colors">
                    <td className="p-3 font-bold text-slate-900">{site.site}</td>
                    <td className="p-3 text-center text-slate-600 font-mono">{site.count}</td>
                    <td className="p-3 text-right text-slate-700 font-mono">{site.totalBarrels} Brls</td>
                    <td className="p-3 text-right font-semibold text-amber-600">{formatKg(site.totalWetWeight)}</td>
                    <td className="p-3 text-right font-bold text-purple-600">{site.avgDrc.toFixed(1)}%</td>
                    <td className="p-3 text-right font-bold text-blue-600">{formatKg(site.totalDryWeight)}</td>
                    <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(site.avgRate)}</td>
                    <td className="p-3 text-right font-extrabold text-emerald-600">{formatCurrency(site.totalAmount)}</td>
                    <td className="p-3 text-right font-bold text-slate-500">{site.percentOfTotalSpend.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: TRANSACTIONS LEDGER */}
      {activeSubTab === 'ledger' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                <Table className="w-4 h-4 text-emerald-600" />
                <span>All Purchase Transactions Ledger (Sheet 2)</span>
              </h3>
              <p className="text-xs text-slate-500">Itemized purchase records from Google Sheet 2</p>
            </div>
            <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
              Showing {sortedLedgerRecords.length} Records
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white font-semibold">
                  <th 
                    onClick={() => handleSort('rawId')} 
                    className="p-3 border-b border-slate-700 cursor-pointer hover:bg-slate-700 transition-colors"
                  >
                    <div className="flex items-center space-x-1">
                      <span>ID</span>
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('isoDate')} 
                    className="p-3 border-b border-slate-700 cursor-pointer hover:bg-slate-700 transition-colors"
                  >
                    <div className="flex items-center space-x-1">
                      <span>Date</span>
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    </div>
                  </th>

                  <th 
                    onClick={() => handleSort('site')} 
                    className="p-3 border-b border-slate-700 cursor-pointer hover:bg-slate-700 transition-colors"
                  >
                    <div className="flex items-center space-x-1">
                      <span>Site / Supplier</span>
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    </div>
                  </th>

                  <th className="p-3 border-b border-slate-700 text-right">No. Brls</th>
                  <th className="p-3 border-b border-slate-700 text-right">Wet Wt (kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">DRC %</th>
                  <th className="p-3 border-b border-slate-700 text-right">Dry Wt (kg)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Rate (₹)</th>
                  <th className="p-3 border-b border-slate-700 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {sortedLedgerRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-emerald-50/50 transition-colors">
                    <td className="p-3 font-mono text-slate-600">{rec.rawId}</td>
                    <td className="p-3 font-semibold text-slate-900">{rec.date}</td>
                    <td className="p-3 font-bold text-slate-900">{rec.site}</td>
                    <td className="p-3 text-right text-slate-700 font-mono">{rec.noOfBarrels}</td>
                    <td className="p-3 text-right text-amber-600 font-semibold">{formatKg(rec.wetWeight)}</td>
                    <td className="p-3 text-right font-bold text-purple-600">{rec.drc}%</td>
                    <td className="p-3 text-right font-bold text-blue-600">{formatKg(rec.dryWeight)}</td>
                    <td className="p-3 text-right text-slate-800 font-mono">{formatCurrency(rec.rate)}</td>
                    <td className="p-3 text-right font-extrabold text-emerald-600">{formatCurrency(rec.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: PRINTABLE A4 STATEMENT */}
      {activeSubTab === 'a4_report' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center space-x-2">
              <Printer className="w-5 h-5 text-emerald-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Purchase Master A4 Printable Statement</h3>
                <p className="text-xs text-slate-500">Formatted print layout for rubber procurement records</p>
              </div>
            </div>

            <button
              onClick={() => window.print()}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 font-bold text-xs shadow-md transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4 Statement</span>
            </button>
          </div>

          <div id="purchase-a4-report" className="bg-white p-8 rounded-xl border border-slate-300 shadow-lg space-y-6 text-slate-900 font-sans max-w-4xl mx-auto">
            {/* Header */}
            <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-start">
              <div>
                <h1 className="text-xl font-extrabold uppercase tracking-tight text-slate-900">G AND G RUBBERS</h1>
                <p className="text-xs text-slate-600 font-medium">RUBBER PROCUREMENT & PURCHASE ANALYSIS STATEMENT</p>
                <p className="text-xs font-bold text-emerald-700 mt-1">SHEET 2 MASTER PROCUREMENT REPORT</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold text-slate-800">Date Generated: {new Date().toLocaleDateString()}</p>
                <p className="text-slate-500">Total Suppliers: {kpis.uniqueSitesCount}</p>
              </div>
            </div>

            {/* KPI Summary Banner */}
            <div className="grid grid-cols-4 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200 text-center text-xs">
              <div>
                <p className="text-slate-500 font-medium">Total Spend</p>
                <p className="text-base font-extrabold text-emerald-700">{formatCurrency(kpis.totalAmount)}</p>
              </div>
              <div>
                <p className="text-slate-500 font-medium">Total Dry Weight</p>
                <p className="text-base font-extrabold text-blue-700">{formatKg(kpis.totalDryWeight)}</p>
              </div>
              <div>
                <p className="text-slate-500 font-medium">Average DRC</p>
                <p className="text-base font-extrabold text-purple-700">{kpis.avgDrc.toFixed(1)}%</p>
              </div>
              <div>
                <p className="text-slate-500 font-medium">Total Barrels</p>
                <p className="text-base font-extrabold text-slate-900">{kpis.totalBarrels} Brls</p>
              </div>
            </div>

            {/* Procurement Table */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase text-slate-700 tracking-wider">Itemized Purchase Logs</h4>
              <table className="w-full text-left border-collapse text-xs border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300">ID</th>
                    <th className="p-2 border-r border-slate-300">Date</th>
                    <th className="p-2 border-r border-slate-300">Site / Supplier</th>
                    <th className="p-2 border-r border-slate-300 text-right">No. Brls</th>
                    <th className="p-2 border-r border-slate-300 text-right">Wet Wt</th>
                    <th className="p-2 border-r border-slate-300 text-right">DRC %</th>
                    <th className="p-2 border-r border-slate-300 text-right">Dry Wt</th>
                    <th className="p-2 border-r border-slate-300 text-right">Rate</th>
                    <th className="p-2 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {filteredRecords.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2 border-r border-slate-200">{r.rawId}</td>
                      <td className="p-2 border-r border-slate-200">{r.date}</td>
                      <td className="p-2 border-r border-slate-200 font-bold">{r.site}</td>
                      <td className="p-2 border-r border-slate-200 text-right">{r.noOfBarrels}</td>
                      <td className="p-2 border-r border-slate-200 text-right">{formatKg(r.wetWeight)}</td>
                      <td className="p-2 border-r border-slate-200 text-right">{r.drc}%</td>
                      <td className="p-2 border-r border-slate-200 text-right font-bold text-blue-700">{formatKg(r.dryWeight)}</td>
                      <td className="p-2 border-r border-slate-200 text-right">{formatCurrency(r.rate)}</td>
                      <td className="p-2 text-right font-extrabold text-emerald-800">{formatCurrency(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="pt-6 border-t border-slate-200 flex justify-between items-center text-[10px] text-slate-500">
              <p>Generated by G and G Rubbers Management System</p>
              <p>Page 1 of 1</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
