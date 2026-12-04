import React, { useState, useMemo, useEffect } from 'react';
import { 
  JobWorkRecord, 
  SiteWorkSummary, 
  JobWorkKPIs 
} from '../types';
import defaultJobWorkData from '../data/defaultJobWorkData.json';
import { 
  calculateJobWorkKPIs, 
  calculateSiteWorkSummaries, 
  formatCurrency, 
  formatNumber, 
  exportJobWorkToCSV 
} from '../utils/dataProcessor';
import { fetchLiveJobWorkRecords, DEFAULT_SHEET3_JOBWORK_URL } from '../utils/csvParser';
import { generateAndDownloadPdf, printReportElement } from '../utils/pdfGenerator';
import { 
  Briefcase, 
  Search, 
  RefreshCw, 
  Download, 
  ExternalLink, 
  Filter, 
  TrendingUp, 
  DollarSign, 
  Wrench, 
  Users, 
  MapPin, 
  Layers, 
  Plus, 
  CheckCircle2, 
  Clock, 
  FileSpreadsheet,
  AlertCircle,
  Printer,
  Calendar,
  X,
  Loader2,
  FileCheck
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  Legend 
} from 'recharts';

interface SiteWiseWorksViewProps {
  initialRecords?: JobWorkRecord[];
}

export const SiteWiseWorksView: React.FC<SiteWiseWorksViewProps> = ({ initialRecords }) => {
  const [sheetUrl, setSheetUrl] = useState<string>(() => {
    const cached = localStorage.getItem('cached_jobwork_sheet_url');
    if (cached && !cached.includes('1Xu_Tknuv4')) return cached;
    return DEFAULT_SHEET3_JOBWORK_URL;
  });

  const [records, setRecords] = useState<JobWorkRecord[]>(() => {
    if (initialRecords && initialRecords.length > 0) return initialRecords;
    try {
      const cached = localStorage.getItem('cached_jobwork_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse cached job work data:', e);
    }
    return (defaultJobWorkData as JobWorkRecord[]) || [];
  });

  useEffect(() => {
    if (initialRecords && initialRecords.length > 0) {
      setRecords(initialRecords);
    }
  }, [initialRecords]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSite, setSelectedSite] = useState<string>('ALL');
  const [selectedJobType, setSelectedJobType] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ message: string; isError?: boolean } | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Date Range Filter State - Default to ALL (no date restriction)
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [datePreset, setDatePreset] = useState<string>('ALL');

  // Print A4 Modal State
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [pdfToast, setPdfToast] = useState<string | null>(null);

  // Print A4 Document Handler (Opens clean print document & launches system printer selection dialog)
  const handlePrint = () => {
    printReportElement('printable-a4-sheet', 'Site_Wise_Works_A4_Report_G_AND_G_RUBBERS');
  };

  // Download A4 PDF Handler
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfToast(null);
      const siteNameSlug = selectedSite === 'ALL' ? 'all_sites' : selectedSite.replace(/[^a-zA-Z0-9]/g, '_');
      const dateStr = new Date().toISOString().split('T')[0];
      const fileName = `Site_Wise_Works_A4_Report_${siteNameSlug}_${dateStr}.pdf`;

      await generateAndDownloadPdf('printable-a4-sheet', fileName);
      setPdfToast(`A4 PDF report downloaded successfully as ${fileName}`);
      setTimeout(() => setPdfToast(null), 7000);
    } catch (err) {
      console.error('PDF Generation error:', err);
      const msg = err instanceof Error ? err.message : 'Unable to generate PDF.';
      setPdfToast(`PDF generation failed: ${msg}`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // New Record Form State
  const [newEntry, setNewEntry] = useState<Partial<JobWorkRecord>>({
    site: 'SHITHA VAYAKAL(AD D3)',
    jobType: 'Tree Scraping & Chemical Coating',
    worker: 'Raju Contractor',
    unitsDone: 100,
    unitType: 'Trees',
    ratePerUnit: 15,
    laborCost: 1500,
    materialCost: 500,
    totalAmount: 2000,
    status: 'Verified',
    date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
    remarks: ''
  });

  // Handle Syncing from Google Sheet 3
  const handleSyncSheet = async (targetUrl: string = sheetUrl) => {
    setIsSyncing(true);
    setSyncStatus({ message: 'Syncing Sheet 3 Job Work data from Google Sheets...' });
    try {
      const result = await fetchLiveJobWorkRecords(targetUrl);
      if (result.data && result.data.length > 0) {
        setRecords(result.data);
        setSyncStatus({ message: `Successfully loaded ${result.data.length} job work records from ${result.source}` });
        try {
          localStorage.setItem('cached_jobwork_data', JSON.stringify(result.data));
          localStorage.setItem('cached_jobwork_sheet_url', targetUrl);
        } catch (e) {
          console.warn('Storage limit for job work cache:', e);
        }
      } else {
        setSyncStatus({ message: 'No records found in sheet. Using cached fallback.', isError: true });
      }
    } catch (err: any) {
      setSyncStatus({ message: err?.message || 'Sync failed. Check spreadsheet share settings.', isError: true });
    } finally {
      setIsSyncing(false);
    }
  };

  // Auto-sync on initial component mount so correct Google Sheet 3 data loads immediately
  useEffect(() => {
    handleSyncSheet(sheetUrl);
  }, []);

  // Quick Preset Handler for Date Range
  const handleApplyPreset = (preset: 'THIS_MONTH' | 'LAST_30' | 'LAST_90' | 'ALL') => {
    setDatePreset(preset);
    if (preset === 'ALL') {
      setStartDate('');
      setEndDate('');
      return;
    }

    // Determine reference date: use latest date in records if available (e.g., July 2026)
    let refDate = new Date(2026, 6, 31); // Default July 31, 2026
    if (records.length > 0) {
      const dates = records
        .map(r => r.isoDate)
        .filter((d): d is string => !!d && d.length === 10)
        .sort();
      if (dates.length > 0) {
        const latestIso = dates[dates.length - 1];
        const [y, m, d] = latestIso.split('-').map(Number);
        if (y && m && d) {
          refDate = new Date(y, m - 1, d);
        }
      }
    }

    let start = new Date(refDate);
    if (preset === 'THIS_MONTH') {
      start = new Date(refDate.getFullYear(), refDate.getMonth(), 1);
    } else if (preset === 'LAST_30') {
      start.setDate(refDate.getDate() - 30);
    } else if (preset === 'LAST_90') {
      start.setDate(refDate.getDate() - 90);
    }
    setStartDate(start.toISOString().slice(0, 10));
    setEndDate(refDate.toISOString().slice(0, 10));
  };

  // Extract normalized YYYY-MM-DD ISO string from record
  const getRecordIsoDate = (r: JobWorkRecord): string => {
    if (r.isoDate && r.isoDate.length === 10 && r.isoDate.includes('-')) {
      const parts = r.isoDate.split('-');
      if (parts[0].length === 2 && parts[2].length === 4) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      return r.isoDate;
    }
    if (r.date) {
      if (r.date.includes('-')) {
        const parts = r.date.split('-');
        if (parts.length === 3) {
          if (parts[2].length === 4) return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
          if (parts[0].length === 4) return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
        }
      }
      if (r.date.includes('/')) {
        const parts = r.date.split('/');
        if (parts.length === 3) {
          if (parts[2].length === 4) return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        }
      }
    }
    return '';
  };

  // Unique Filter Options
  const sitesList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => { if (r.site) set.add(r.site.trim()); });
    return Array.from(set).sort();
  }, [records]);

  const jobTypesList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => { if (r.jobType) set.add(r.jobType.trim()); });
    return Array.from(set).sort();
  }, [records]);

  // Filtered Records (including Date Range)
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (selectedSite !== 'ALL' && r.site !== selectedSite) return false;
      if (selectedJobType !== 'ALL' && r.jobType !== selectedJobType) return false;
      if (selectedStatus !== 'ALL' && r.status !== selectedStatus) return false;

      // Date Range Filtering
      if (startDate || endDate) {
        const recIso = getRecordIsoDate(r);
        if (recIso) {
          if (startDate && recIso < startDate) return false;
          if (endDate && recIso > endDate) return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match = 
          r.site.toLowerCase().includes(q) ||
          r.jobType.toLowerCase().includes(q) ||
          r.worker.toLowerCase().includes(q) ||
          (r.remarks && r.remarks.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [records, selectedSite, selectedJobType, selectedStatus, startDate, endDate, searchQuery]);

  // Calculated Stats & Summaries
  const kpis: JobWorkKPIs = useMemo(() => calculateJobWorkKPIs(filteredRecords), [filteredRecords]);
  const siteSummaries: SiteWorkSummary[] = useMemo(() => calculateSiteWorkSummaries(filteredRecords), [filteredRecords]);

  // Chart Data: Cost Breakdown by Site
  const siteChartData = useMemo(() => {
    return siteSummaries.map(s => ({
      name: s.site.length > 18 ? s.site.substring(0, 15) + '...' : s.site,
      fullSiteName: s.site,
      laborCost: s.totalLaborCost,
      materialCost: s.totalMaterialCost,
      totalAmount: s.totalAmount
    })).slice(0, 8);
  }, [siteSummaries]);

  // Chart Data: Job Type Breakdown
  const jobTypeChartData = useMemo(() => {
    const map = new Map<string, number>();
    filteredRecords.forEach(r => {
      const jt = r.jobType || 'Other';
      map.set(jt, (map.get(jt) || 0) + r.totalAmount);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredRecords]);

  const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#64748b'];

  const handleAddEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const labor = Number(newEntry.laborCost) || 0;
    const mat = Number(newEntry.materialCost) || 0;
    const total = labor + mat;

    const record: JobWorkRecord = {
      id: `job-custom-${Date.now()}`,
      rawId: records.length + 101,
      date: newEntry.date || '05-05-2026',
      isoDate: new Date().toISOString().split('T')[0],
      site: newEntry.site || 'Unspecified Site',
      jobType: newEntry.jobType || 'Job Work',
      worker: newEntry.worker || 'General Labour',
      unitsDone: Number(newEntry.unitsDone) || 0,
      unitType: newEntry.unitType || 'Trees',
      ratePerUnit: Number(newEntry.ratePerUnit) || 0,
      laborCost: labor,
      materialCost: mat,
      totalAmount: total,
      status: (newEntry.status as any) || 'Verified',
      remarks: newEntry.remarks || ''
    };

    setRecords([record, ...records]);
    setIsAddModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner & Live Sheet Control */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 relative z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold mb-2 border border-emerald-500/30">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Sheet 3 — Site wise Job Work Analysis
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Site wise Works & Maintenance
            </h1>
            <p className="text-slate-300 text-sm mt-1 max-w-2xl">
              Comprehensive labor cost, chemical treatment, weeding, rain guarding & job work expense analytics across all rubber estate sites.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              onClick={() => setIsPrintModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm transition-all shadow-md hover:shadow-lg"
            >
              <Printer className="w-4 h-4" />
              Print A4 Sheet
            </button>

            <button
              onClick={() => handleSyncSheet()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-all shadow-md hover:shadow-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing...' : 'Sync Sheet 3'}
            </button>

            <button
              onClick={() => exportJobWorkToCSV(filteredRecords, 'site_wise_job_works.csv')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold text-sm transition-all shadow-md"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              Export CSV
            </button>

            <button
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-sm transition-all shadow-md"
            >
              <Plus className="w-4 h-4" />
              New Work Entry
            </button>
          </div>
        </div>

        {/* Live Sheet Link Box */}
        <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-300">
          <div className="flex items-center gap-2 overflow-hidden w-full sm:w-auto">
            <span className="text-slate-400 shrink-0 font-medium">Source Sheet URL:</span>
            <input 
              type="text" 
              value={sheetUrl} 
              onChange={(e) => setSheetUrl(e.target.value)}
              className="bg-slate-950/60 border border-slate-700/80 rounded-lg px-2.5 py-1 text-slate-200 text-xs w-full sm:w-80 truncate focus:outline-none focus:border-emerald-500"
            />
          </div>
          <a
            href={sheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium shrink-0"
          >
            Open Google Sheet <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {syncStatus && (
          <div className={`mt-3 p-2.5 rounded-lg text-xs flex items-center gap-2 ${
            syncStatus.isError ? 'bg-rose-500/20 text-rose-200 border border-rose-500/30' : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30'
          }`}>
            {syncStatus.isError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{syncStatus.message}</span>
          </div>
        )}
      </div>

      {/* KPI Stats Grid - 4 Primary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Material Cost */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700 uppercase tracking-wider">Total Material Cost</span>
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-100">
              <Wrench className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-black text-slate-900">{formatCurrency(kpis.totalMaterialCost)}</div>
            <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
              <span>Chemicals, rain guards, tools</span>
              <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md text-[11px]">
                {kpis.totalJobCost > 0 ? `${((kpis.totalMaterialCost / kpis.totalJobCost) * 100).toFixed(1)}%` : '0%'}
              </span>
            </div>
          </div>
        </div>

        {/* Metric 2: Salaries / Labour Wages */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">Salaries (Labour Cost)</span>
            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-black text-slate-900">{formatCurrency(kpis.totalLaborCost)}</div>
            <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
              <span>Worker wages & contract fees</span>
              <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md text-[11px]">
                {kpis.totalJobCost > 0 ? `${((kpis.totalLaborCost / kpis.totalJobCost) * 100).toFixed(1)}%` : '0%'}
              </span>
            </div>
          </div>
        </div>

        {/* Metric 3: Total Units Done */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-700 uppercase tracking-wider">Total Units Done</span>
            <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600 border border-purple-100">
              <Briefcase className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-black text-slate-900">{formatNumber(kpis.totalUnitsCompleted)} <span className="text-sm font-semibold text-slate-500">Units</span></div>
            <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
              <span>Trees & maintenance tasks</span>
              <span className="font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md text-[11px]">
                {formatNumber(kpis.totalJobs)} Jobs
              </span>
            </div>
          </div>
        </div>

        {/* Metric 4: Total Expense (Material Cost + Salaries) */}
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50/50 rounded-2xl p-5 border-2 border-emerald-200 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-emerald-900 uppercase tracking-wider">Total Expense</span>
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-sm">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-black text-emerald-950">{formatCurrency(kpis.totalJobCost)}</div>
            <div className="text-[11px] font-semibold text-emerald-800 mt-1 flex items-center gap-1">
              <span>(Material Cost + Salaries)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Formula & Expense Equation Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3 text-xs border border-slate-800">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="bg-emerald-500/20 text-emerald-300 font-bold px-2.5 py-1 rounded-lg border border-emerald-500/30 text-[11px]">
            Expense Formula
          </span>
          <span className="text-slate-300 font-medium">
            Total Expense = <strong className="text-amber-400">Total Material Cost ({formatCurrency(kpis.totalMaterialCost)})</strong> + <strong className="text-blue-400">Salaries ({formatCurrency(kpis.totalLaborCost)})</strong> = <strong className="text-emerald-400 text-sm">{formatCurrency(kpis.totalJobCost)}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-300 shrink-0">
          <span className="bg-slate-800 px-3 py-1 rounded-lg border border-slate-700 font-semibold text-slate-200">
            Workload: <strong className="text-purple-300">{formatNumber(kpis.totalUnitsCompleted)}</strong> Total Units Done
          </span>
        </div>
      </div>

      {/* Filter Control & Date Range Bar */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-4">
        {/* Date Range Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-600" />
              Filter Works by Date Range & Quick Presets
            </h3>
            <p className="text-xs text-slate-500">Select custom work date range for site statement & A4 sheet printing</p>
          </div>

          {/* Date Presets */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-400 font-medium text-[11px] mr-1">Presets:</span>
            <button
              onClick={() => handleApplyPreset('THIS_MONTH')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                datePreset === 'THIS_MONTH' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              This Month
            </button>
            <button
              onClick={() => handleApplyPreset('LAST_30')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                datePreset === 'LAST_30' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Last 30 Days
            </button>
            <button
              onClick={() => handleApplyPreset('LAST_90')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                datePreset === 'LAST_90' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Last 90 Days
            </button>
            <button
              onClick={() => handleApplyPreset('ALL')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                datePreset === 'ALL' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Time
            </button>
          </div>
        </div>

        {/* Inputs & Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {/* From Date */}
          <div className="space-y-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              From Date:
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setDatePreset('CUSTOM'); }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* To Date */}
          <div className="space-y-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              To Date:
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setDatePreset('CUSTOM'); }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Site Filter */}
          <div className="space-y-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              Site / Location:
            </label>
            <select
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">All Sites ({sitesList.length})</option>
              {sitesList.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Job Type Filter */}
          <div className="space-y-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-emerald-600" />
              Job Type:
            </label>
            <select
              value={selectedJobType}
              onChange={(e) => setSelectedJobType(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">All Job Types ({jobTypesList.length})</option>
              {jobTypesList.map(jt => <option key={jt} value={jt}>{jt}</option>)}
            </select>
          </div>

          {/* Search Input */}
          <div className="space-y-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <Search className="w-3.5 h-3.5 text-slate-500" />
              Search Query:
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Worker, job..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-emerald-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        {/* Active Filter Badges Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-bold text-[11px]">Active Filters:</span>
            {(startDate || endDate) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                Date Range: {startDate || 'Start'} to {endDate || 'End'}
                <X className="w-3 h-3 cursor-pointer hover:text-emerald-900" onClick={() => handleApplyPreset('ALL')} />
              </span>
            )}
            {selectedSite !== 'ALL' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                Site: {selectedSite}
                <X className="w-3 h-3 cursor-pointer hover:text-blue-900" onClick={() => setSelectedSite('ALL')} />
              </span>
            )}
            {selectedJobType !== 'ALL' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 font-bold">
                Type: {selectedJobType}
                <X className="w-3 h-3 cursor-pointer hover:text-purple-900" onClick={() => setSelectedJobType('ALL')} />
              </span>
            )}
            {searchQuery && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 font-bold">
                Query: "{searchQuery}"
                <X className="w-3 h-3 cursor-pointer hover:text-slate-900" onClick={() => setSearchQuery('')} />
              </span>
            )}
            {(startDate || endDate || selectedSite !== 'ALL' || selectedJobType !== 'ALL' || searchQuery) && (
              <button
                onClick={() => {
                  setSelectedSite('ALL');
                  setSelectedJobType('ALL');
                  setSelectedStatus('ALL');
                  setSearchQuery('');
                  handleApplyPreset('ALL');
                }}
                className="text-xs text-rose-600 hover:underline font-bold ml-1"
              >
                Reset All Filters
              </button>
            )}
          </div>

          <button
            onClick={() => setIsPrintModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm ml-auto"
          >
            <Printer className="w-3.5 h-3.5" />
            Print A4 Sheet ({filteredRecords.length} Entries)
          </button>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cost Breakdown by Site (2 columns) */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Site-wise Job Work Cost Breakdown (Labour vs Material)
              </h3>
              <p className="text-xs text-slate-500">Comparison of labor wages and material expense per site</p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={siteChartData} margin={{ top: 10, right: 10, left: 10, bottom: 25 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis 
                  dataKey="name" 
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  angle={-15}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `₹${v/1000}k`} />
                <Tooltip 
                  formatter={(val: any) => [formatCurrency(Number(val)), '']}
                  labelFormatter={(lbl, arr) => arr && arr[0]?.payload?.fullSiteName ? arr[0].payload.fullSiteName : lbl}
                  contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', color: '#fff', fontSize: '12px', border: 'none' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                <Bar dataKey="laborCost" name="Labour Cost (₹)" fill="#3b82f6" radius={[4, 4, 0, 0]} stackId="a" />
                <Bar dataKey="materialCost" name="Material Cost (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Job Type Share (1 column) */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-600" />
              Expense by Job Category
            </h3>
            <p className="text-xs text-slate-500">Proportion of total job work budget</p>
          </div>

          <div className="h-64 w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={jobTypeChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {jobTypeChartData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: any) => formatCurrency(Number(val))} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 mt-2 max-h-28 overflow-y-auto pr-1">
            {jobTypeChartData.map((item, idx) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 truncate">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                  <span className="text-slate-600 truncate">{item.name}</span>
                </div>
                <span className="font-semibold text-slate-900 shrink-0">{formatCurrency(item.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Site-wise Summary Aggregated Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-600" />
              Site wise Works Summary Matrix
            </h3>
            <p className="text-xs text-slate-500">Aggregated site expenditure, units accomplished, and worker assignments</p>
          </div>
          <span className="text-xs bg-slate-100 text-slate-600 px-3 py-1 rounded-full font-semibold">
            {siteSummaries.length} Active Sites
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Site Name</th>
                <th className="py-3 px-4 text-center">Jobs</th>
                <th className="py-3 px-4 text-right">Total Units Done</th>
                <th className="py-3 px-4 text-right">Salaries / Labour (₹)</th>
                <th className="py-3 px-4 text-right">Material Cost (₹)</th>
                <th className="py-3 px-4 text-right font-extrabold text-slate-900 bg-emerald-50/50">Total Expense (₹)</th>
                <th className="py-3 px-4 text-right">% Budget Share</th>
                <th className="py-3 px-4">Key Job Types</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {siteSummaries.map((s) => (
                <tr key={s.site} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-slate-900 max-w-xs truncate">
                    {s.site}
                  </td>
                  <td className="py-3.5 px-4 text-center font-medium">
                    <span className="inline-block bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md text-[11px] font-semibold">
                      {s.totalJobs}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-medium text-slate-800">
                    {formatNumber(s.totalUnits)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-medium text-blue-700">
                    {formatCurrency(s.totalLaborCost)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-medium text-amber-700">
                    {formatCurrency(s.totalMaterialCost)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-emerald-950 bg-emerald-50/30">
                    {formatCurrency(s.totalAmount)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-16 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div 
                          className="bg-emerald-500 h-1.5 rounded-full" 
                          style={{ width: `${Math.min(100, s.percentOfTotalCost)}%` }} 
                        />
                      </div>
                      <span className="font-medium text-slate-600 w-10 text-right">
                        {s.percentOfTotalCost.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 max-w-xs">
                    <div className="flex flex-wrap gap-1">
                      {s.jobTypesList.slice(0, 2).map((jt) => (
                        <span key={jt} className="bg-purple-50 text-purple-700 px-2 py-0.5 rounded text-[10px] font-medium border border-purple-100">
                          {jt}
                        </span>
                      ))}
                      {s.jobTypesList.length > 2 && (
                        <span className="text-[10px] text-slate-400 font-medium">+ {s.jobTypesList.length - 2} more</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-100/90 font-bold border-t-2 border-slate-300 text-slate-900 text-xs">
              <tr>
                <td className="py-3 px-4 uppercase font-extrabold text-slate-800">
                  Total Matrix Summary ({siteSummaries.length} Sites)
                </td>
                <td className="py-3 px-4 text-center font-bold text-slate-700">
                  {formatNumber(kpis.totalJobs)}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-purple-900">
                  {formatNumber(kpis.totalUnitsCompleted)}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-blue-800">
                  {formatCurrency(kpis.totalLaborCost)}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-amber-800">
                  {formatCurrency(kpis.totalMaterialCost)}
                </td>
                <td className="py-3 px-4 text-right font-black text-emerald-900 bg-emerald-100/60">
                  {formatCurrency(kpis.totalJobCost)}
                </td>
                <td className="py-3 px-4 text-right text-slate-600 font-bold">100.0%</td>
                <td className="py-3 px-4 text-slate-500 font-normal">Material + Salaries</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Detailed Job Work Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-teal-600" />
              Detailed Job Work Transactions Ledger
            </h3>
            <p className="text-xs text-slate-500">Individual entries parsed from Sheet 3 ({filteredRecords.length} records)</p>
          </div>

          <button
            onClick={() => setIsPrintModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Ledger in A4
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Job ID</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Site / Estate</th>
                <th className="py-3 px-4">Job Work Description</th>
                <th className="py-3 px-4">Worker / Employee</th>
                <th className="py-3 px-4">Material Used (Qty)</th>
                <th className="py-3 px-4 text-right bg-amber-50 text-amber-900 border-x border-amber-100 font-bold">Material Cost (Col H) (₹)</th>
                <th className="py-3 px-4 text-right bg-blue-50 text-blue-900 border-r border-blue-100 font-bold">Salary (Col I) (₹)</th>
                <th className="py-3 px-4 text-right">Units Done (Col K)</th>
                <th className="py-3 px-4 text-right bg-emerald-50 text-emerald-900 border-x border-emerald-100 font-bold">Labour Cost / Tree (₹)</th>
                <th className="py-3 px-4 text-right font-extrabold text-slate-900 bg-emerald-100/50">Total Expense (₹)</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-400">
                    No job work records found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => {
                  const laborCostPerTree = r.unitsDone > 0 ? (r.laborCost / r.unitsDone) : r.ratePerUnit;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-medium text-slate-500">#{r.rawId}</td>
                      <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">{r.date}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">{r.site}</td>
                      <td className="py-3 px-4 font-medium text-purple-900 whitespace-nowrap">{r.jobType}</td>
                      <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">{r.worker}</td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {r.materialUsed ? (
                          <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 px-2 py-0.5 rounded border border-amber-200/60 font-medium text-[11px]">
                            {r.materialUsed} {r.materialQty ? `(${r.materialQty})` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-amber-800 bg-amber-50/30 border-x border-amber-100/50 whitespace-nowrap">
                        ₹{formatNumber(r.materialCost, 2)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-blue-800 bg-blue-50/30 border-r border-blue-100/50 whitespace-nowrap">
                        ₹{formatNumber(r.laborCost, 2)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-purple-950 whitespace-nowrap">
                        {formatNumber(r.unitsDone)} <span className="text-[10px] text-slate-400 font-normal">{r.unitType}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-700 bg-emerald-50/50 border-x border-emerald-100/60 whitespace-nowrap">
                        ₹{formatNumber(laborCostPerTree, 2)}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-emerald-950 bg-emerald-50/30 whitespace-nowrap">
                        ₹{formatNumber(r.totalAmount, 2)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                          r.status === 'Verified' ? 'bg-emerald-100 text-emerald-800' :
                          r.status === 'Completed' ? 'bg-blue-100 text-blue-800' :
                          'bg-amber-100 text-amber-800'
                        }`}>
                          {r.status === 'Verified' && <CheckCircle2 className="w-3 h-3" />}
                          {r.status === 'In Progress' && <Clock className="w-3 h-3" />}
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 max-w-xs truncate text-[11px]">{r.remarks || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="bg-slate-100/90 font-bold border-t-2 border-slate-300 text-slate-900 text-xs">
              <tr>
                <td colSpan={6} className="py-3 px-4 uppercase font-extrabold text-slate-800">
                  Total Ledger Summary ({filteredRecords.length} Records)
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-amber-800 bg-amber-100/60 whitespace-nowrap">
                  ₹{formatNumber(kpis.totalMaterialCost, 2)}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-blue-800 bg-blue-100/60 whitespace-nowrap">
                  ₹{formatNumber(kpis.totalLaborCost, 2)}
                </td>
                <td className="py-3 px-4 text-right font-extrabold text-purple-900 whitespace-nowrap">
                  {formatNumber(kpis.totalUnitsCompleted)} Units
                </td>
                <td className="py-3 px-4 text-right font-bold text-emerald-800 bg-emerald-100/50 whitespace-nowrap">
                  ₹{kpis.totalUnitsCompleted > 0 ? (kpis.totalLaborCost / kpis.totalUnitsCompleted).toFixed(2) : '0.00'} / tree
                </td>
                <td className="py-3 px-4 text-right font-black text-emerald-900 bg-emerald-100/80 whitespace-nowrap">
                  ₹{formatNumber(kpis.totalJobCost, 2)}
                </td>
                <td colSpan={2} className="py-3 px-4 text-slate-500 text-[11px] font-normal">
                  (Material + Salaries)
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Add New Work Entry Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-1 flex items-center gap-2">
              <Plus className="w-5 h-5 text-emerald-600" />
              Add Site Job Work Entry
            </h3>
            <p className="text-xs text-slate-500 mb-4">Record a new site work task, chemical spray, or maintenance activity</p>

            <form onSubmit={handleAddEntrySubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Site / Location</label>
                <input
                  type="text"
                  required
                  value={newEntry.site}
                  onChange={(e) => setNewEntry({ ...newEntry, site: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Job Work Type</label>
                  <input
                    type="text"
                    required
                    value={newEntry.jobType}
                    onChange={(e) => setNewEntry({ ...newEntry, jobType: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Worker / Contractor</label>
                  <input
                    type="text"
                    required
                    value={newEntry.worker}
                    onChange={(e) => setNewEntry({ ...newEntry, worker: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Units Done</label>
                  <input
                    type="number"
                    value={newEntry.unitsDone}
                    onChange={(e) => setNewEntry({ ...newEntry, unitsDone: Number(e.target.value) })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Unit Type</label>
                  <select
                    value={newEntry.unitType}
                    onChange={(e) => setNewEntry({ ...newEntry, unitType: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm"
                  >
                    <option value="Trees">Trees</option>
                    <option value="Acres">Acres</option>
                    <option value="Hours">Hours</option>
                    <option value="Pits">Pits</option>
                    <option value="Bags">Bags</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Rate / Unit (₹)</label>
                  <input
                    type="number"
                    value={newEntry.ratePerUnit}
                    onChange={(e) => setNewEntry({ ...newEntry, ratePerUnit: Number(e.target.value) })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Labour Wages (₹)</label>
                  <input
                    type="number"
                    value={newEntry.laborCost}
                    onChange={(e) => setNewEntry({ ...newEntry, laborCost: Number(e.target.value) })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm font-semibold text-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Material Expenses (₹)</label>
                  <input
                    type="number"
                    value={newEntry.materialCost}
                    onChange={(e) => setNewEntry({ ...newEntry, materialCost: Number(e.target.value) })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm font-semibold text-amber-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Remarks / Details</label>
                <input
                  type="text"
                  value={newEntry.remarks}
                  onChange={(e) => setNewEntry({ ...newEntry, remarks: e.target.value })}
                  placeholder="e.g. Chemical brand, weather conditions..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* A4 PRINT REPORT MODAL */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-slate-100 rounded-2xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl border border-slate-300 max-h-[95vh] flex flex-col">
            {/* Modal Controls Toolbar (no-print) */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-300 shrink-0 no-print">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    A4 Print Preview — Site Wise Works Statement
                  </h3>
                  <p className="text-xs text-slate-500">Official formatted print layout with date range and site summary</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleDownloadPdf}
                  disabled={isGeneratingPdf}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-md transition-all disabled:opacity-50"
                >
                  {isGeneratingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating PDF...
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      Download A4 PDF
                    </>
                  )}
                </button>

                <button
                  onClick={handlePrint}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all"
                >
                  <Printer className="w-4 h-4" />
                  Print A4 Document Now
                </button>

                <button
                  onClick={() => setIsPrintModalOpen(false)}
                  className="p-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {pdfToast && (
              <div className="mt-2 p-2.5 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-semibold flex items-center gap-2 shrink-0">
                <FileCheck className="w-4 h-4 shrink-0 text-emerald-700" />
                <span>{pdfToast}</span>
              </div>
            )}

            {/* Printable Document Container */}
            <div className="overflow-y-auto flex-1 mt-4 pr-1">
              <div 
                id="printable-a4-sheet" 
                className="bg-white p-6 sm:p-10 rounded-xl shadow-md border border-slate-200 text-slate-900 font-sans mx-auto max-w-[210mm] space-y-6 text-xs print:p-0 print:border-none print:shadow-none print:max-w-none print:w-full"
              >
                {/* Document Header / Letterhead */}
                <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3">
                  <div>
                    <div className="inline-block px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase tracking-widest mb-1">
                      G AND G RUBBERS ESTATE
                    </div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight">
                      Site Wise Works & Maintenance Statement
                    </h1>
                    <p className="text-slate-500 text-[11px] font-medium mt-0.5">
                      Official Labor Wages, Chemical Treatments, Weeding & Job Work Expense Ledger (Sheet 3)
                    </p>
                  </div>
                  <div className="text-left sm:text-right text-[11px] text-slate-600 space-y-0.5 font-medium">
                    <div><strong className="text-slate-900">Generated On:</strong> {new Date().toLocaleDateString('en-GB')}</div>
                    <div><strong className="text-slate-900">Date Range:</strong> {startDate || 'Start'} to {endDate || 'End'}</div>
                    <div><strong className="text-slate-900">Site Selected:</strong> {selectedSite === 'ALL' ? 'All Estate Sites' : selectedSite}</div>
                    <div><strong className="text-slate-900">Job Type Filter:</strong> {selectedJobType === 'ALL' ? 'All Categories' : selectedJobType}</div>
                  </div>
                </div>

                {/* Key Financial KPIs Summary Grid */}
                <div className="grid grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">Total Material Cost</span>
                    <span className="text-base font-black text-amber-900">{formatCurrency(kpis.totalMaterialCost)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-800 block">Salaries (Labour)</span>
                    <span className="text-base font-black text-blue-900">{formatCurrency(kpis.totalLaborCost)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-800 block">Total Units Done</span>
                    <span className="text-base font-black text-purple-950">{formatNumber(kpis.totalUnitsCompleted)} Units ({formatNumber(kpis.totalJobs)} Jobs)</span>
                  </div>
                  <div className="bg-emerald-100/60 -m-2 p-2 rounded-lg border border-emerald-300">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-950 block">Total Expense</span>
                    <span className="text-base font-black text-emerald-950">{formatCurrency(kpis.totalJobCost)}</span>
                    <span className="text-[9px] text-emerald-800 font-medium block">Material + Salaries</span>
                  </div>
                </div>

                {/* Section 1: Site Wise Aggregated Table */}
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] border-b border-slate-200 pb-1 flex items-center justify-between">
                    <span>1. Site-Wise Works Summary Breakdown</span>
                    <span className="text-slate-500 font-normal">{siteSummaries.length} Sites Included</span>
                  </h3>
                  <table className="w-full text-left border-collapse border border-slate-300 text-[11px]">
                    <thead className="bg-slate-100 text-slate-800 font-bold uppercase text-[9px] tracking-wider border-b border-slate-300">
                      <tr>
                        <th className="py-2 px-2.5 border-r border-slate-300">Site Name</th>
                        <th className="py-2 px-2.5 border-r border-slate-300 text-center">Jobs</th>
                        <th className="py-2 px-2.5 border-r border-slate-300 text-right">Units Done</th>
                        <th className="py-2 px-2.5 border-r border-slate-300 text-right">Salaries / Labour (₹)</th>
                        <th className="py-2 px-2.5 border-r border-slate-300 text-right">Material Cost (₹)</th>
                        <th className="py-2 px-2.5 text-right">Total Expense (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {siteSummaries.map((s, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2.5 border-r border-slate-200 font-bold text-slate-900">{s.site}</td>
                          <td className="py-1.5 px-2.5 border-r border-slate-200 text-center">{s.totalJobs}</td>
                          <td className="py-1.5 px-2.5 border-r border-slate-200 text-right">{formatNumber(s.totalUnits)}</td>
                          <td className="py-1.5 px-2.5 border-r border-slate-200 text-right font-medium text-blue-700">{formatCurrency(s.totalLaborCost)}</td>
                          <td className="py-1.5 px-2.5 border-r border-slate-200 text-right font-medium text-amber-700">{formatCurrency(s.totalMaterialCost)}</td>
                          <td className="py-1.5 px-2.5 text-right font-black text-slate-900">{formatCurrency(s.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900 text-[10px]">
                      <tr>
                        <td className="py-1.5 px-2.5 border-r border-slate-300 uppercase">Total ({siteSummaries.length} Sites)</td>
                        <td className="py-1.5 px-2.5 border-r border-slate-300 text-center">{kpis.totalJobs}</td>
                        <td className="py-1.5 px-2.5 border-r border-slate-300 text-right text-purple-900">{formatNumber(kpis.totalUnitsCompleted)}</td>
                        <td className="py-1.5 px-2.5 border-r border-slate-300 text-right text-blue-800">₹{formatNumber(kpis.totalLaborCost)}</td>
                        <td className="py-1.5 px-2.5 border-r border-slate-300 text-right text-amber-800">₹{formatNumber(kpis.totalMaterialCost)}</td>
                        <td className="py-1.5 px-2.5 text-right text-emerald-950 font-black">₹{formatNumber(kpis.totalJobCost)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Section 2: Itemized Job Work Transactions Table */}
                <div className="space-y-2 pt-2">
                  <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] border-b border-slate-200 pb-1 flex items-center justify-between">
                    <span>2. Itemized Job Work Transactions Ledger</span>
                    <span className="text-slate-500 font-normal">{filteredRecords.length} Entries</span>
                  </h3>
                  <table className="w-full text-left border-collapse border border-slate-300 text-[10px]">
                    <thead className="bg-slate-100 text-slate-800 font-bold uppercase text-[9px] tracking-wider border-b border-slate-300">
                      <tr>
                        <th className="py-1.5 px-2 border-r border-slate-300">ID</th>
                        <th className="py-1.5 px-2 border-r border-slate-300">Date</th>
                        <th className="py-1.5 px-2 border-r border-slate-300">Site / Location</th>
                        <th className="py-1.5 px-2 border-r border-slate-300">Job Description</th>
                        <th className="py-1.5 px-2 border-r border-slate-300">Worker / Employee</th>
                        <th className="py-1.5 px-2 border-r border-slate-300">Material (Qty)</th>
                        <th className="py-1.5 px-2 border-r border-slate-300 text-right">Material Cost (₹)</th>
                        <th className="py-1.5 px-2 border-r border-slate-300 text-right">Salaries / Labour (₹)</th>
                        <th className="py-1.5 px-2 border-r border-slate-300 text-right">Units Done</th>
                        <th className="py-1.5 px-2 border-r border-slate-300 text-right bg-emerald-50 text-emerald-950 font-bold">Labour Cost / Tree (₹)</th>
                        <th className="py-1.5 px-2 border-r border-slate-300 text-right">Total Expense (₹)</th>
                        <th className="py-1.5 px-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRecords.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="py-4 text-center text-slate-400">
                            No records found for selected date range and filters.
                          </td>
                        </tr>
                      ) : (
                        filteredRecords.map((r) => {
                          const laborCostPerTree = r.unitsDone > 0 ? (r.laborCost / r.unitsDone) : r.ratePerUnit;
                          return (
                            <tr key={r.id} className="hover:bg-slate-50">
                              <td className="py-1.5 px-2 border-r border-slate-200 font-mono text-slate-500">#{r.rawId}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 whitespace-nowrap">{r.date}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 font-semibold">{r.site}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200">{r.jobType}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200">{r.worker}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                                {r.materialUsed ? `${r.materialUsed}${r.materialQty ? ` (${r.materialQty})` : ''}` : '—'}
                              </td>
                              <td className="py-1.5 px-2 border-r border-slate-200 text-right font-medium text-amber-700">₹{formatNumber(r.materialCost, 2)}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 text-right font-medium text-blue-700">₹{formatNumber(r.laborCost, 2)}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 text-right font-medium">{formatNumber(r.unitsDone)} {r.unitType}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 text-right font-bold text-emerald-800 bg-emerald-50/60 whitespace-nowrap">₹{formatNumber(laborCostPerTree, 2)}</td>
                              <td className="py-1.5 px-2 border-r border-slate-200 text-right font-bold">₹{formatNumber(r.totalAmount, 2)}</td>
                              <td className="py-1.5 px-2 text-center font-medium">{r.status}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                      <tr>
                        <td colSpan={6} className="py-2 px-2 border-r border-slate-300 text-right uppercase">Total Statement Summary:</td>
                        <td className="py-2 px-2 border-r border-slate-300 text-right text-amber-800">₹{formatNumber(kpis.totalMaterialCost, 2)}</td>
                        <td className="py-2 px-2 border-r border-slate-300 text-right text-blue-800">₹{formatNumber(kpis.totalLaborCost, 2)}</td>
                        <td className="py-2 px-2 border-r border-slate-300 text-right text-purple-900">{formatNumber(kpis.totalUnitsCompleted)} Units</td>
                        <td className="py-2 px-2 border-r border-slate-300 text-right text-emerald-800 font-bold">
                          ₹{kpis.totalUnitsCompleted > 0 ? (kpis.totalLaborCost / kpis.totalUnitsCompleted).toFixed(2) : '0.00'}/tree
                        </td>
                        <td className="py-2 px-2 border-r border-slate-300 text-right text-slate-900 text-xs font-black">₹{formatNumber(kpis.totalJobCost, 2)}</td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Signatures & Approval Footer */}
                <div className="pt-8 mt-6 border-t border-slate-300 grid grid-cols-3 gap-6 text-[10px] text-slate-600">
                  <div className="text-center space-y-8">
                    <div className="border-b border-slate-400 pb-1 font-semibold text-slate-800">Prepared By</div>
                    <p>Accountant / Data Clerk</p>
                  </div>
                  <div className="text-center space-y-8">
                    <div className="border-b border-slate-400 pb-1 font-semibold text-slate-800">Verified By</div>
                    <p>Field Supervisor</p>
                  </div>
                  <div className="text-center space-y-8">
                    <div className="border-b border-slate-400 pb-1 font-semibold text-slate-800">Approved By</div>
                    <p>Estate Manager / Owner</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
