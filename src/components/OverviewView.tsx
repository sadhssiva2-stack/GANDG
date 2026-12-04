import React, { useState, useMemo } from 'react';
import {
  KPIStats,
  SiteBlockSummary,
  TapperSummary,
  DateSummary,
  TappingRecord,
  PurchaseRecord,
  JobWorkRecord
} from '../types';
import {
  formatCurrency,
  formatKg,
  formatNumber,
  calculateConsolidatedSummaries,
  exportConsolidatedToCSV
} from '../utils/dataProcessor';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  TrendingUp,
  Award,
  MapPin,
  Layers,
  Sparkles,
  ChevronRight,
  DollarSign,
  ShoppingBag,
  Wrench,
  Scale,
  PieChart as PieIcon,
  BarChart3,
  Download,
  Filter,
  Search,
  FileSpreadsheet,
  ArrowUpDown,
  CheckCircle2,
  Building2,
  Table,
  Layers3
} from 'lucide-react';

interface OverviewViewProps {
  stats: KPIStats;
  siteSummaries: SiteBlockSummary[];
  tapperSummaries: TapperSummary[];
  dateSummaries: DateSummary[];
  records: TappingRecord[];
  purchaseRecords?: PurchaseRecord[];
  jobWorkRecords?: JobWorkRecord[];
  onSelectSite: (siteName: string) => void;
  onSelectTapper: (tapperName: string) => void;
  onOpenAiInsights: () => void;
}

const COLORS = ['#059669', '#2563eb', '#7c3aed', '#d97706', '#db2777', '#0284c7'];

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  siteSummaries,
  tapperSummaries,
  dateSummaries,
  records,
  purchaseRecords = [],
  jobWorkRecords = [],
  onSelectSite,
  onSelectTapper,
  onOpenAiInsights
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState<'totalOutlay' | 'totalRubberKg' | 'effectiveCostPerKg' | 'siteName'>('totalOutlay');
  const [sortAsc, setSortAsc] = useState(false);
  const [subTab, setSubTab] = useState<'all' | 'sheet1' | 'sheet2' | 'sheet3'>('all');

  // Consolidated Analytics across Sheet 1 + Sheet 2 + Sheet 3
  const { kpis, siteSummaries: consolidatedSites } = useMemo(() => {
    return calculateConsolidatedSummaries(records || [], purchaseRecords || [], jobWorkRecords || []);
  }, [records, purchaseRecords, jobWorkRecords]);

  // Filtered and Sorted Site Matrix
  const filteredConsolidatedSites = useMemo(() => {
    let list = consolidatedSites;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(s => s.siteName.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];
      if (typeof valA === 'string') {
        return sortAsc
          ? (valA as string).localeCompare(valB as string)
          : (valB as string).localeCompare(valA as string);
      }
      return sortAsc ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
    });
  }, [consolidatedSites, searchTerm, sortField, sortAsc]);

  // Financial Outlay Share Chart Data
  const financialAllocationData = useMemo(() => {
    return [
      { name: 'Sheet 1: Tapping Salary', value: Math.round(kpis.s1TotalSalary), color: '#059669', code: 'Sheet 1' },
      { name: 'Sheet 2: Direct Purchases', value: Math.round(kpis.s2TotalPurchaseAmount), color: '#2563eb', code: 'Sheet 2' },
      { name: 'Sheet 3: Maintenance Works', value: Math.round(kpis.s3TotalJobWorkAmount), color: '#7c3aed', code: 'Sheet 3' }
    ].filter(d => d.value > 0);
  }, [kpis]);

  // Rubber Volume Source Share
  const rubberSourceData = useMemo(() => {
    return [
      { name: 'Sheet 1: Tapped Latex', value: Math.round(kpis.s1TotalLatexKg), color: '#10b981' },
      { name: 'Sheet 2: Purchase Dry Wt', value: Math.round(kpis.s2TotalDryWeightKg), color: '#3b82f6' }
    ].filter(d => d.value > 0);
  }, [kpis]);

  // Top 10 Sites Stacked Chart
  const top10ConsolidatedSitesChart = useMemo(() => {
    return consolidatedSites.slice(0, 10).map(s => ({
      name: s.siteName.length > 16 ? s.siteName.substring(0, 16) + '...' : s.siteName,
      fullName: s.siteName,
      s1Salary: Math.round(s.s1Salary),
      s2Amount: Math.round(s.s2Amount),
      s3Amount: Math.round(s.s3TotalAmount),
      totalOutlay: Math.round(s.totalOutlay)
    }));
  }, [consolidatedSites]);

  // Single Field Sort Toggle Handler
  const handleSort = (field: 'totalOutlay' | 'totalRubberKg' | 'effectiveCostPerKg' | 'siteName') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top AI Briefing & Consolidated Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm text-white flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="p-2.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex-shrink-0">
            <Layers3 className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase">
                Sheet 1 + Sheet 2 + Sheet 3
              </span>
              <h3 className="text-base font-bold text-white uppercase tracking-wide">
                Consolidated Executive Intelligence
              </h3>
            </div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Unified cross-dataset audit combining <strong className="text-emerald-400">{kpis.s1RecordsCount}</strong> Tapping Logs (Sheet 1),{' '}
              <strong className="text-blue-400">{kpis.s2BarrelsCount}</strong> Purchase Barrels (Sheet 2), and{' '}
              <strong className="text-purple-400">{kpis.s3JobsCount}</strong> Site Works (Sheet 3) across{' '}
              <strong className="text-amber-400">{kpis.totalSitesCount}</strong> plantation locations.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 flex-shrink-0">
          <button
            onClick={() => exportConsolidatedToCSV(consolidatedSites)}
            className="flex items-center space-x-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition-all shadow-sm"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={onOpenAiInsights}
            className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-all shadow-sm whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>Executive AI Briefing</span>
          </button>
        </div>
      </div>

      {/* 5 Consolidated Key Financial & Volume Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card 1: Total Outlay */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Grand Total Outlay</span>
              <DollarSign className="w-4 h-4 text-slate-700" />
            </div>
            <div className="text-xl font-extrabold text-slate-900 tracking-tight">
              {formatCurrency(kpis.grandTotalOutlay)}
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-emerald-700">
              <span>S1 Tapping:</span>
              <span className="font-bold">{formatCurrency(kpis.s1TotalSalary)} ({kpis.s1SalaryPercent.toFixed(0)}%)</span>
            </div>
            <div className="flex items-center justify-between text-blue-700">
              <span>S2 Purchases:</span>
              <span className="font-bold">{formatCurrency(kpis.s2TotalPurchaseAmount)} ({kpis.s2PurchasePercent.toFixed(0)}%)</span>
            </div>
            <div className="flex items-center justify-between text-purple-700">
              <span>S3 Job Works:</span>
              <span className="font-bold">{formatCurrency(kpis.s3TotalJobWorkAmount)} ({kpis.s3JobWorkPercent.toFixed(0)}%)</span>
            </div>
          </div>
        </div>

        {/* Card 2: Combined Rubber Yield */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Combined Rubber Vol</span>
              <Scale className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-extrabold text-emerald-700 tracking-tight">
              {formatKg(kpis.grandTotalRubberKg)}
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-600">
              <span>S1 Tapped Latex:</span>
              <span className="font-semibold text-slate-800">{formatKg(kpis.s1TotalLatexKg)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>S2 Procured Dry Wt:</span>
              <span className="font-semibold text-slate-800">{formatKg(kpis.s2TotalDryWeightKg)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>S1 Tapped Scrap:</span>
              <span className="font-semibold text-slate-800">{formatKg(kpis.s1TotalScrapKg)}</span>
            </div>
          </div>
        </div>

        {/* Card 3: Sheet 2 Purchases */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Sheet 2 Direct Purchases</span>
              <ShoppingBag className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-xl font-extrabold text-blue-700 tracking-tight">
              {formatCurrency(kpis.s2TotalPurchaseAmount)}
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-600">
              <span>Total Barrels:</span>
              <span className="font-semibold text-slate-800">{kpis.s2BarrelsCount} Barrels</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Average DRC %:</span>
              <span className="font-semibold text-slate-800">
                {kpis.s2TotalWetWeightKg > 0 ? ((kpis.s2TotalDryWeightKg / kpis.s2TotalWetWeightKg) * 100).toFixed(1) : '0'}%
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Procured Dry Wt:</span>
              <span className="font-semibold text-slate-800">{formatKg(kpis.s2TotalDryWeightKg)}</span>
            </div>
          </div>
        </div>

        {/* Card 4: Sheet 3 Works */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">Sheet 3 Site Works</span>
              <Wrench className="w-4 h-4 text-purple-600" />
            </div>
            <div className="text-xl font-extrabold text-purple-700 tracking-tight">
              {formatCurrency(kpis.s3TotalJobWorkAmount)}
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-600">
              <span>Jobs Completed:</span>
              <span className="font-semibold text-slate-800">{kpis.s3JobsCount} Tasks</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Active Sites:</span>
              <span className="font-semibold text-slate-800">{kpis.s3ActiveSitesCount} Sites</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Maintenance Spend:</span>
              <span className="font-semibold text-slate-800">{formatCurrency(kpis.s3TotalJobWorkAmount)}</span>
            </div>
          </div>
        </div>

        {/* Card 5: Overall Cost Efficiency */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Unit Cost / Rubber Kg</span>
              <TrendingUp className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl font-extrabold text-amber-700 tracking-tight">
              {formatCurrency(kpis.overallEffectiveCostPerKg)} <span className="text-xs text-slate-500 font-normal">/ kg</span>
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-600">
              <span>Total Active Sites:</span>
              <span className="font-semibold text-slate-800">{kpis.totalSitesCount} Locations</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Tapping Logs:</span>
              <span className="font-semibold text-slate-800">{kpis.s1RecordsCount} Entries</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>All-In Outlay/Kg:</span>
              <span className="font-semibold text-emerald-700">₹{kpis.overallEffectiveCostPerKg.toFixed(1)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tab Navigation inside Executive Overview */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center space-x-1 overflow-x-auto">
          <button
            onClick={() => setSubTab('all')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 whitespace-nowrap ${
              subTab === 'all'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>Consolidated Matrix (S1+S2+S3)</span>
          </button>

          <button
            onClick={() => setSubTab('sheet1')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 whitespace-nowrap ${
              subTab === 'sheet1'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Sheet 1: Tapping Yield ({records.length})</span>
          </button>

          <button
            onClick={() => setSubTab('sheet2')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 whitespace-nowrap ${
              subTab === 'sheet2'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Sheet 2: Direct Purchases ({purchaseRecords.length})</span>
          </button>

          <button
            onClick={() => setSubTab('sheet3')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 whitespace-nowrap ${
              subTab === 'sheet3'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Sheet 3: Site Works ({jobWorkRecords.length})</span>
          </button>
        </div>

        {/* Search Input for Consolidated Table */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search location/site..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
          />
        </div>
      </div>

      {/* Main Consolidated Visual Charts Section (When Sub-Tab === 'all') */}
      {subTab === 'all' && (
        <>
          {/* Charts Row: Financial Outlay Distribution & Top 10 Sites */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Financial Outlay Share Pie Chart */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center space-x-2">
                  <PieIcon className="w-4 h-4 text-emerald-600" />
                  <span>Outlay Distribution (S1 vs S2 vs S3)</span>
                </h3>
                <p className="text-xs text-slate-500 mb-3">Relative expenditure percentage breakdown</p>
              </div>

              <div className="h-56 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={financialAllocationData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={75}
                      innerRadius={45}
                      paddingAngle={4}
                      label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                    >
                      {financialAllocationData.map((entry, idx) => (
                        <Cell key={`cell-f-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#cbd5e1',
                        borderRadius: '0.5rem',
                        fontSize: '12px'
                      }}
                      formatter={(val: any) => [formatCurrency(Number(val)), 'Amount']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 pt-3 border-t border-slate-100 text-xs">
                {financialAllocationData.map(item => (
                  <div key={item.name} className="flex items-center justify-between text-slate-700">
                    <span className="flex items-center space-x-2">
                      <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: item.color }} />
                      <span className="font-medium text-slate-800">{item.name}</span>
                    </span>
                    <span className="font-bold">{formatCurrency(item.value)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Top 10 Sites by Total Consolidated Outlay */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm lg:col-span-2 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
                      <BarChart3 className="w-4 h-4 text-blue-600" />
                      <span>Top 10 Locations by Consolidated Outlay</span>
                    </h3>
                    <p className="text-xs text-slate-500">Combined expenditure across Tapping Wages, Procurement & Works</p>
                  </div>
                  <div className="flex items-center space-x-3 text-[11px] font-semibold">
                    <span className="flex items-center space-x-1 text-emerald-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                      <span>S1 Tapping</span>
                    </span>
                    <span className="flex items-center space-x-1 text-blue-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                      <span>S2 Purchases</span>
                    </span>
                    <span className="flex items-center space-x-1 text-purple-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-600 inline-block" />
                      <span>S3 Job Works</span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={top10ConsolidatedSitesChart} layout="vertical" margin={{ top: 5, right: 10, left: 15, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" stroke="#64748b" fontSize={10} tickFormatter={val => `₹${(val / 1000).toFixed(0)}k`} />
                    <YAxis dataKey="name" type="category" stroke="#334155" fontSize={11} width={115} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#cbd5e1',
                        borderRadius: '0.5rem',
                        color: '#0f172a',
                        fontSize: '12px'
                      }}
                      formatter={(val: any, name: any) => [
                        formatCurrency(Number(val)),
                        name === 's1Salary' ? 'S1 Salary' : name === 's2Amount' ? 'S2 Purchase' : 'S3 Job Work'
                      ]}
                    />
                    <Bar dataKey="s1Salary" stackId="a" fill="#059669" />
                    <Bar dataKey="s2Amount" stackId="a" fill="#2563eb" />
                    <Bar dataKey="s3Amount" stackId="a" fill="#7c3aed" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Master Consolidated Matrix Table (Sheet 1 + Sheet 2 + Sheet 3) */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider flex items-center space-x-2">
                  <Building2 className="w-4 h-4 text-emerald-400" />
                  <span>Consolidated Location Matrix (Sheet 1 + Sheet 2 + Sheet 3)</span>
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Unified view matching sites across daily tapping, latex purchasing, and field work tasks
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-slate-800 text-slate-300 rounded-lg border border-slate-700">
                {filteredConsolidatedSites.length} Active Locations
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th
                      onClick={() => handleSort('siteName')}
                      className="py-3 px-3 cursor-pointer hover:bg-slate-200 transition-colors whitespace-nowrap"
                    >
                      <div className="flex items-center space-x-1">
                        <span>Location / Site Name</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>

                    <th className="py-3 px-3 text-right bg-emerald-50/60 text-emerald-900 border-l border-emerald-100 whitespace-nowrap">
                      S1 Tapping Latex (Kg)
                    </th>
                    <th className="py-3 px-3 text-right bg-emerald-50/60 text-emerald-900 whitespace-nowrap">
                      S1 Tapping Salary (₹)
                    </th>

                    <th className="py-3 px-3 text-right bg-blue-50/60 text-blue-900 border-l border-blue-100 whitespace-nowrap">
                      S2 Purchase Dry Wt (Kg)
                    </th>
                    <th className="py-3 px-3 text-right bg-blue-50/60 text-blue-900 whitespace-nowrap">
                      S2 Purchase Spend (₹)
                    </th>

                    <th className="py-3 px-3 text-right bg-purple-50/60 text-purple-900 border-l border-purple-100 whitespace-nowrap">
                      S3 Job Work Spend (₹)
                    </th>

                    <th
                      onClick={() => handleSort('totalOutlay')}
                      className="py-3 px-3 text-right bg-slate-200 text-slate-900 cursor-pointer hover:bg-slate-300 border-l border-slate-300 font-extrabold whitespace-nowrap"
                    >
                      <div className="flex items-center justify-end space-x-1">
                        <span>Total Outlay (₹)</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-500" />
                      </div>
                    </th>

                    <th
                      onClick={() => handleSort('totalRubberKg')}
                      className="py-3 px-3 text-right bg-slate-200 text-slate-900 cursor-pointer hover:bg-slate-300 font-extrabold whitespace-nowrap"
                    >
                      <div className="flex items-center justify-end space-x-1">
                        <span>Total Rubber (Kg)</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-500" />
                      </div>
                    </th>

                    <th
                      onClick={() => handleSort('effectiveCostPerKg')}
                      className="py-3 px-3 text-right bg-amber-100 text-amber-900 cursor-pointer hover:bg-amber-200 font-extrabold whitespace-nowrap"
                    >
                      <div className="flex items-center justify-end space-x-1">
                        <span>Cost / Kg (₹)</span>
                        <ArrowUpDown className="w-3 h-3 text-amber-600" />
                      </div>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 text-slate-800">
                  {filteredConsolidatedSites.map((site, index) => (
                    <tr key={site.siteName} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        <button
                          onClick={() => onSelectSite(site.siteName)}
                          className="hover:text-blue-600 hover:underline flex items-center space-x-1 text-left"
                        >
                          <span>{site.siteName}</span>
                        </button>
                      </td>

                      {/* Sheet 1: Tapping */}
                      <td className="py-2.5 px-3 text-right font-medium text-emerald-800 bg-emerald-50/20 border-l border-emerald-100">
                        {site.s1LatexKg > 0 ? formatNumber(site.s1LatexKg, 1) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-800 bg-emerald-50/20">
                        {site.s1Salary > 0 ? formatCurrency(site.s1Salary) : '-'}
                      </td>

                      {/* Sheet 2: Purchase */}
                      <td className="py-2.5 px-3 text-right font-medium text-blue-800 bg-blue-50/20 border-l border-blue-100">
                        {site.s2DryWeight > 0 ? formatNumber(site.s2DryWeight, 1) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-blue-800 bg-blue-50/20">
                        {site.s2Amount > 0 ? formatCurrency(site.s2Amount) : '-'}
                      </td>

                      {/* Sheet 3: Works */}
                      <td className="py-2.5 px-3 text-right font-semibold text-purple-800 bg-purple-50/20 border-l border-purple-100">
                        {site.s3TotalAmount > 0 ? formatCurrency(site.s3TotalAmount) : '-'}
                      </td>

                      {/* Consolidated Totals */}
                      <td className="py-2.5 px-3 text-right font-extrabold text-slate-900 bg-slate-100/80 border-l border-slate-200">
                        {formatCurrency(site.totalOutlay)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-emerald-700 bg-slate-100/80">
                        {formatKg(site.totalRubberKg)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-amber-800 bg-amber-50">
                        {site.effectiveCostPerKg > 0 ? `₹${site.effectiveCostPerKg.toFixed(1)}` : '-'}
                      </td>
                    </tr>
                  ))}

                  {/* Summary Totals Row */}
                  <tr className="bg-slate-900 text-white font-bold text-xs border-t-2 border-slate-800">
                    <td className="py-3 px-3 uppercase tracking-wider">Grand Total ({consolidatedSites.length} Sites)</td>
                    <td className="py-3 px-3 text-right text-emerald-400">{formatNumber(kpis.s1TotalLatexKg, 1)} kg</td>
                    <td className="py-3 px-3 text-right text-emerald-400">{formatCurrency(kpis.s1TotalSalary)}</td>
                    <td className="py-3 px-3 text-right text-blue-400">{formatNumber(kpis.s2TotalDryWeightKg, 1)} kg</td>
                    <td className="py-3 px-3 text-right text-blue-400">{formatCurrency(kpis.s2TotalPurchaseAmount)}</td>
                    <td className="py-3 px-3 text-right text-purple-400">{formatCurrency(kpis.s3TotalJobWorkAmount)}</td>
                    <td className="py-3 px-3 text-right text-amber-300 font-extrabold">{formatCurrency(kpis.grandTotalOutlay)}</td>
                    <td className="py-3 px-3 text-right text-emerald-300 font-extrabold">{formatKg(kpis.grandTotalRubberKg)}</td>
                    <td className="py-3 px-3 text-right text-amber-400 font-extrabold">₹{kpis.overallEffectiveCostPerKg.toFixed(1)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Sub-Tab: Sheet 1 (Tapping Production) Deep Dive */}
      {subTab === 'sheet1' && (
        <div className="space-y-6">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-emerald-600 text-white rounded-lg">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-emerald-950 text-sm">Sheet 1: Tapping Yield & Wages Analytics</h4>
                <p className="text-xs text-emerald-700">Daily harvest logs, tapper performance, and salary distribution</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-base font-extrabold text-emerald-900">{formatKg(kpis.s1TotalLatexKg)}</div>
              <div className="text-xs text-emerald-700 font-medium">Latex | Salary: {formatCurrency(kpis.s1TotalSalary)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>Top Tapping Locations by Latex Volume</span>
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={siteSummaries.slice(0, 10)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" fontSize={11} />
                    <YAxis dataKey="siteBlock" type="category" fontSize={10} width={110} />
                    <Tooltip formatter={(val: any) => [`${val} kg`, 'Latex Yield']} />
                    <Bar dataKey="totalLatexKg" fill="#059669" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-2">
                <Award className="w-4 h-4 text-amber-600" />
                <span>Top Performing Tappers</span>
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tapperSummaries.slice(0, 10)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" fontSize={11} />
                    <YAxis dataKey="tapper" type="category" fontSize={10} width={110} />
                    <Tooltip formatter={(val: any) => [`${val} kg`, 'Latex Harvested']} />
                    <Bar dataKey="totalLatexKg" fill="#d97706" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab: Sheet 2 (Direct Purchases) Deep Dive */}
      {subTab === 'sheet2' && (
        <div className="space-y-6">
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-blue-600 text-white rounded-lg">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-blue-950 text-sm">Sheet 2: Direct Purchase & Latex Barrel Procurements</h4>
                <p className="text-xs text-blue-700">Direct barrel purchases, wet weight, DRC % testing, and dry rubber weight</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-base font-extrabold text-blue-900">{formatCurrency(kpis.s2TotalPurchaseAmount)}</div>
              <div className="text-xs text-blue-700 font-medium">{kpis.s2BarrelsCount} Barrels | {formatKg(kpis.s2TotalDryWeightKg)} Dry Wt</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>Purchase Spend & Dry Rubber Weight by Location</span>
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={consolidatedSites.filter(s => s.s2Amount > 0).slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="siteName" fontSize={10} />
                  <YAxis fontSize={11} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Purchase Amount']} />
                  <Bar dataKey="s2Amount" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab: Sheet 3 (Site Works) Deep Dive */}
      {subTab === 'sheet3' && (
        <div className="space-y-6">
          <div className="bg-purple-50 border border-purple-200 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-purple-600 text-white rounded-lg">
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-purple-950 text-sm">Sheet 3: Site Wise Maintenance & Field Works</h4>
                <p className="text-xs text-purple-700">Job work tasks, labor wages, material costs, and site maintenance expenditure</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-base font-extrabold text-purple-900">{formatCurrency(kpis.s3TotalJobWorkAmount)}</div>
              <div className="text-xs text-purple-700 font-medium">{kpis.s3JobsCount} Work Tasks Completed</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-2">
              <Wrench className="w-4 h-4 text-purple-600" />
              <span>Site Maintenance Spend by Location</span>
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={consolidatedSites.filter(s => s.s3TotalAmount > 0).slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="siteName" fontSize={10} />
                  <YAxis fontSize={11} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Job Work Spend']} />
                  <Bar dataKey="s3TotalAmount" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
