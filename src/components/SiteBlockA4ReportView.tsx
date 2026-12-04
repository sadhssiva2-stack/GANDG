import React, { useState, useMemo } from 'react';
import { TappingRecord, SiteBlockSummary } from '../types';
import { formatCurrency, formatNumber, formatKg, exportToCSV } from '../utils/dataProcessor';
import { generateAndDownloadPdf, printReportElement } from '../utils/pdfGenerator';
import { 
  Printer, 
  Download, 
  Calendar, 
  MapPin, 
  FileText, 
  Building2, 
  TreePine, 
  CheckCircle2, 
  Clock, 
  DollarSign, 
  Filter, 
  ChevronRight,
  Sparkles,
  RefreshCw,
  Award,
  MessageSquare,
  Loader2,
  FileCheck
} from 'lucide-react';

interface SiteBlockA4ReportViewProps {
  allRecords: TappingRecord[];
  siteSummaries: SiteBlockSummary[];
  initialSite?: string;
}

export const SiteBlockA4ReportView: React.FC<SiteBlockA4ReportViewProps> = ({
  allRecords,
  siteSummaries,
  initialSite = 'ALL'
}) => {
  // State for filters specific to this A4 report
  const [selectedSite, setSelectedSite] = useState<string>(initialSite);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedTapper, setSelectedTapper] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [reportType, setReportType] = useState<'date_wise' | 'site_wise' | 'tapper_wise' | 'month_wise'>('date_wise');

  // Extract min and max dates from dataset for default date bounds
  const { minIsoDate, maxIsoDate } = useMemo(() => {
    if (!allRecords.length) return { minIsoDate: '', maxIsoDate: '' };
    const dates = allRecords.map(r => r.isoDate).filter(Boolean).sort();
    return {
      minIsoDate: dates[0] || '',
      maxIsoDate: dates[dates.length - 1] || ''
    };
  }, [allRecords]);

  // Unique lists for selectors
  const allSitesList = useMemo(() => {
    const list = siteSummaries.map(s => s.siteBlock).sort();
    return list;
  }, [siteSummaries]);

  const allTappersList = useMemo(() => {
    const set = new Set<string>();
    allRecords.forEach(r => r.tapper && set.add(r.tapper.trim()));
    return Array.from(set).sort();
  }, [allRecords]);

  // Filter records based on selected site, date range, tapper, and search term
  const reportRecords = useMemo(() => {
    return allRecords.filter(r => {
      // Site filter
      if (selectedSite !== 'ALL' && r.siteBlock.toLowerCase() !== selectedSite.toLowerCase()) {
        return false;
      }
      // Date range filter
      if (startDate && r.isoDate && r.isoDate < startDate) return false;
      if (endDate && r.isoDate && r.isoDate > endDate) return false;

      // Tapper filter
      if (selectedTapper !== 'ALL' && r.tapper.toLowerCase() !== selectedTapper.toLowerCase()) {
        return false;
      }

      // Search term
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const match =
          r.tapper.toLowerCase().includes(q) ||
          r.siteBlock.toLowerCase().includes(q) ||
          r.remark.toLowerCase().includes(q) ||
          r.area.toLowerCase().includes(q) ||
          r.supervisor.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [allRecords, selectedSite, startDate, endDate, selectedTapper, searchTerm]);

  // Compute Totals for the report
  const reportTotals = useMemo(() => {
    let totalTrees = 0;
    let totalLatex = 0;
    let totalScrap = 0;
    let totalSalary = 0;
    let totalIncentive = 0;
    const tapperSet = new Set<string>();
    const siteSet = new Set<string>();

    reportRecords.forEach(r => {
      totalTrees += r.noOfTrees || 0;
      totalLatex += r.latex || 0;
      totalScrap += r.scrap || 0;
      totalSalary += r.salary || 0;
      totalIncentive += r.incentive || 0;
      if (r.tapper) tapperSet.add(r.tapper);
      if (r.siteBlock) siteSet.add(r.siteBlock);
    });

    const totalYield = totalLatex + totalScrap;
    const grandTotalPay = totalSalary + totalIncentive;
    const avgYieldPerShift = reportRecords.length > 0 ? totalLatex / reportRecords.length : 0;

    return {
      totalShifts: reportRecords.length,
      totalTrees,
      totalLatex,
      totalScrap,
      totalYield,
      totalSalary,
      totalIncentive,
      grandTotalPay,
      activeTappersCount: tapperSet.size,
      activeSitesCount: siteSet.size,
      avgYieldPerShift
    };
  }, [reportRecords]);

  // Aggregation for Site-wise Report
  const siteWiseReportData = useMemo(() => {
    const map = new Map<string, {
      siteBlock: string;
      tappersList: string[];
      shifts: number;
      trees: number;
      latex: number;
      scrap: number;
      salary: number;
      incentive: number;
    }>();

    reportRecords.forEach(r => {
      const site = r.siteBlock || 'Unknown Site';
      if (!map.has(site)) {
        map.set(site, {
          siteBlock: site,
          tappersList: [],
          shifts: 0,
          trees: 0,
          latex: 0,
          scrap: 0,
          salary: 0,
          incentive: 0
        });
      }
      const item = map.get(site)!;
      if (r.tapper && !item.tappersList.includes(r.tapper.trim())) {
        item.tappersList.push(r.tapper.trim());
      }
      item.shifts += 1;
      item.trees += r.noOfTrees || 0;
      item.latex += r.latex || 0;
      item.scrap += r.scrap || 0;
      item.salary += r.salary || 0;
      item.incentive += r.incentive || 0;
    });

    return Array.from(map.values()).sort((a, b) => b.latex - a.latex);
  }, [reportRecords]);

  // Aggregation for Tapper-wise Report
  const tapperWiseReportData = useMemo(() => {
    const map = new Map<string, {
      tapper: string;
      sitesList: string[];
      days: number;
      trees: number;
      latex: number;
      scrap: number;
      salary: number;
      incentive: number;
    }>();

    reportRecords.forEach(r => {
      const tapper = r.tapper || 'Unknown Tapper';
      if (!map.has(tapper)) {
        map.set(tapper, {
          tapper,
          sitesList: [],
          days: 0,
          trees: 0,
          latex: 0,
          scrap: 0,
          salary: 0,
          incentive: 0
        });
      }
      const item = map.get(tapper)!;
      if (r.siteBlock && !item.sitesList.includes(r.siteBlock.trim())) {
        item.sitesList.push(r.siteBlock.trim());
      }
      item.days += 1;
      item.trees += r.noOfTrees || 0;
      item.latex += r.latex || 0;
      item.scrap += r.scrap || 0;
      item.salary += r.salary || 0;
      item.incentive += r.incentive || 0;
    });

    return Array.from(map.values()).sort((a, b) => b.latex - a.latex);
  }, [reportRecords]);

  // Aggregation for Month-wise Report (Sites & Tappers breakdown per month)
  const monthWiseReportData = useMemo(() => {
    const map = new Map<string, {
      monthKey: string;
      monthName: string;
      shifts: number;
      trees: number;
      latex: number;
      scrap: number;
      salary: number;
      incentive: number;
      siteMap: Map<string, { siteBlock: string; shifts: number; trees: number; latex: number; scrap: number; salary: number; incentive: number }>;
      tapperMap: Map<string, { tapper: string; days: number; trees: number; latex: number; scrap: number; salary: number; incentive: number }>;
    }>();

    reportRecords.forEach(r => {
      const iso = r.isoDate || (r.date ? new Date(r.date).toISOString().split('T')[0] : '2026-04-01');
      const yearMonth = iso.length >= 7 ? iso.slice(0, 7) : '2026-04';
      const [y, m] = yearMonth.split('-');
      const dateObj = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      const monthName = !isNaN(dateObj.getTime())
        ? dateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
        : yearMonth;

      if (!map.has(yearMonth)) {
        map.set(yearMonth, {
          monthKey: yearMonth,
          monthName,
          shifts: 0,
          trees: 0,
          latex: 0,
          scrap: 0,
          salary: 0,
          incentive: 0,
          siteMap: new Map(),
          tapperMap: new Map()
        });
      }

      const mData = map.get(yearMonth)!;
      mData.shifts += 1;
      mData.trees += r.noOfTrees || 0;
      mData.latex += r.latex || 0;
      mData.scrap += r.scrap || 0;
      mData.salary += r.salary || 0;
      mData.incentive += r.incentive || 0;

      // Site breakdown
      const site = r.siteBlock || 'Unknown Site';
      if (!mData.siteMap.has(site)) {
        mData.siteMap.set(site, { siteBlock: site, shifts: 0, trees: 0, latex: 0, scrap: 0, salary: 0, incentive: 0 });
      }
      const sItem = mData.siteMap.get(site)!;
      sItem.shifts += 1;
      sItem.trees += r.noOfTrees || 0;
      sItem.latex += r.latex || 0;
      sItem.scrap += r.scrap || 0;
      sItem.salary += r.salary || 0;
      sItem.incentive += r.incentive || 0;

      // Tapper breakdown
      const tapper = r.tapper || 'Unknown Tapper';
      if (!mData.tapperMap.has(tapper)) {
        mData.tapperMap.set(tapper, { tapper, days: 0, trees: 0, latex: 0, scrap: 0, salary: 0, incentive: 0 });
      }
      const tItem = mData.tapperMap.get(tapper)!;
      tItem.days += 1;
      tItem.trees += r.noOfTrees || 0;
      tItem.latex += r.latex || 0;
      tItem.scrap += r.scrap || 0;
      tItem.salary += r.salary || 0;
      tItem.incentive += r.incentive || 0;
    });

    return Array.from(map.values())
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
      .map(m => ({
        ...m,
        sitesList: Array.from(m.siteMap.values()).sort((a, b) => b.latex - a.latex),
        tappersList: Array.from(m.tapperMap.values()).sort((a, b) => b.latex - a.latex)
      }));
  }, [reportRecords]);

  const latestMonthBounds = useMemo(() => {
    const anchor = maxIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(maxIsoDate) ? maxIsoDate : '2026-10-31';
    const [yStr, mStr] = anchor.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const lastDay = new Date(y, m, 0).getDate();
    const ym = `${yStr}-${mStr}`;
    const fullLabel = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const shortMonth = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' });
    return {
      monthStart: `${ym}-01`,
      firstHalfEnd: `${ym}-15`,
      secondHalfStart: `${ym}-16`,
      monthEnd: `${ym}-${String(lastDay).padStart(2, '0')}`,
      lastDay,
      fullLabel,
      shortMonth
    };
  }, [maxIsoDate]);

  // Quick preset helper
  const handleDatePreset = (preset: 'ALL' | 'THIS_MONTH' | 'FIRST_HALF' | 'SECOND_HALF') => {
    if (preset === 'ALL') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'THIS_MONTH') {
      setStartDate(latestMonthBounds.monthStart);
      setEndDate(latestMonthBounds.monthEnd);
    } else if (preset === 'FIRST_HALF') {
      setStartDate(latestMonthBounds.monthStart);
      setEndDate(latestMonthBounds.firstHalfEnd);
    } else if (preset === 'SECOND_HALF') {
      setStartDate(latestMonthBounds.secondHalfStart);
      setEndDate(latestMonthBounds.monthEnd);
    }
  };

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfSuccessToast, setPdfSuccessToast] = useState<string | null>(null);

  // Generate & Download direct A4 PDF file using pdfGenerator utility
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfSuccessToast(null);

      const siteNameSlug = selectedSite === 'ALL' ? 'all_sites' : selectedSite.replace(/[^a-zA-Z0-9]/g, '_');
      const dateStr = new Date().toISOString().split('T')[0];
      const fileName = `Site_Block_A4_Report_${siteNameSlug}_${dateStr}.pdf`;

      await generateAndDownloadPdf('printable-a4-sheet', fileName);
      setPdfSuccessToast(`A4 PDF document downloaded successfully as ${fileName}`);
      setTimeout(() => setPdfSuccessToast(null), 7000);
    } catch (err) {
      console.error('PDF Generation failed:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Robust Print Handler (Opens clean print document & launches system printer selection dialog)
  const handlePrint = () => {
    printReportElement('printable-a4-sheet', 'G_AND_G_RUBBERS_ESTATE_Site_Block_A4_Report');
  };

  // Export report CSV
  const handleExportCSV = () => {
    const siteNameSlug = selectedSite === 'ALL' ? 'all_sites' : selectedSite.replace(/[^a-zA-Z0-9]/g, '_');
    exportToCSV(reportRecords, `site_block_a4_report_${siteNameSlug}.csv`);
  };

  // Selected site metadata summary
  const selectedSiteInfo = useMemo(() => {
    if (selectedSite === 'ALL') return null;
    return siteSummaries.find(s => s.siteBlock === selectedSite) || null;
  }, [selectedSite, siteSummaries]);

  // Helper function to format any date string or Date object into DD-MM-YY format
  const formatDDMMYY = (val?: string | Date): string => {
    if (!val) return '';
    if (val instanceof Date) {
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      const dd = String(val.getDate()).padStart(2, '0');
      const yy = String(val.getFullYear()).slice(-2);
      return `${dd}-${mm}-${yy}`;
    }
    const str = String(val).trim();
    // If ISO format YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [yyyy, mm, dd] = str.split('-');
      return `${dd}-${mm}-${yyyy.slice(-2)}`;
    }
    // Try parsing standard Date
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      const mm = String(parsed.getMonth() + 1).padStart(2, '0');
      const dd = String(parsed.getDate()).padStart(2, '0');
      const yy = String(parsed.getFullYear()).slice(-2);
      return `${dd}-${mm}-${yy}`;
    }
    return str;
  };

  return (
    <div className="space-y-6">
      {/* Printable CSS Rules (Only prints the A4 report sheet) */}
      <style>{`
        @media print {
          body {
            background-color: white !important;
            color: black !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          /* Hide non-printable UI elements */
          header, nav, .no-print, button, .filter-control-bar {
            display: none !important;
          }
          /* Make container fit full width print page */
          .printable-a4-sheet {
            box-shadow: none !important;
            border: none !important;
            margin: 0 auto !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          @page {
            size: A4 portrait;
            margin: 12mm 10mm 12mm 10mm;
          }
        }
      `}</style>

      {/* Top Controls Bar (Hidden during print) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 text-white shadow-md no-print space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white uppercase tracking-wider">
                A4 PRINT & PDF GENERATOR
              </span>
              <span className="text-xs text-blue-400 font-medium flex items-center space-x-1">
                <FileText className="w-3.5 h-3.5" />
                <span>Formal Estate Statement</span>
              </span>
            </div>
            <h2 className="text-xl font-extrabold text-white mt-1">Site // Block Wise Official Report</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Generate formatted A4 sheets with site yield totals, itemized tapper logs, incentives, and remarks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleExportCSV}
              className="flex items-center space-x-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span>Export CSV</span>
            </button>

            <button
              disabled={isGeneratingPdf}
              onClick={handleDownloadPdf}
              className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-600/20 transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 text-white animate-spin" />
                  <span>Generating A4 PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-white" />
                  <span>Save as A4 PDF (.pdf)</span>
                </>
              )}
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center space-x-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/30 transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-white" />
              <span>Print Document</span>
            </button>
          </div>
        </div>

        {pdfSuccessToast && (
          <div className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 p-3 rounded-xl text-xs font-semibold flex items-center space-x-2 animate-in fade-in duration-300">
            <FileCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{pdfSuccessToast}</span>
          </div>
        )}

        {/* Report Format Selector */}
        <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
          <label className="block text-slate-400 font-semibold text-xs flex items-center space-x-1">
            <FileText className="w-3.5 h-3.5 text-blue-400" />
            <span>Select Report Format / Grouping Mode</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setReportType('date_wise')}
              className={`p-2.5 rounded-lg border text-left font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                reportType === 'date_wise'
                  ? 'bg-blue-600/20 border-blue-500 text-white shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Calendar className={`w-4 h-4 ${reportType === 'date_wise' ? 'text-blue-400' : 'text-slate-500'}`} />
              <div>
                <span className="block text-xs">Date-Wise Itemized Log</span>
                <span className="text-[10px] font-normal text-slate-400 block">Daily chronological shift entries</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setReportType('site_wise')}
              className={`p-2.5 rounded-lg border text-left font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                reportType === 'site_wise'
                  ? 'bg-blue-600/20 border-blue-500 text-white shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <MapPin className={`w-4 h-4 ${reportType === 'site_wise' ? 'text-blue-400' : 'text-slate-500'}`} />
              <div>
                <span className="block text-xs">Site-Wise Summary Report</span>
                <span className="text-[10px] font-normal text-slate-400 block">Grouped harvest totals by site</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setReportType('tapper_wise')}
              className={`p-2.5 rounded-lg border text-left font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                reportType === 'tapper_wise'
                  ? 'bg-blue-600/20 border-blue-500 text-white shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Filter className={`w-4 h-4 ${reportType === 'tapper_wise' ? 'text-blue-400' : 'text-slate-500'}`} />
              <div>
                <span className="block text-xs">Tapper-Wise Summary Report</span>
                <span className="text-[10px] font-normal text-slate-400 block">Tapper yield & payroll breakdown</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setReportType('month_wise')}
              className={`p-2.5 rounded-lg border text-left font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                reportType === 'month_wise'
                  ? 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Building2 className={`w-4 h-4 ${reportType === 'month_wise' ? 'text-emerald-400' : 'text-slate-500'}`} />
              <div>
                <span className="block text-xs">Month-Wise Report</span>
                <span className="text-[10px] font-normal text-slate-400 block">Monthly breakdown of sites & tappers</span>
              </div>
            </button>
          </div>
        </div>

        {/* Filter Selection Panel */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Site / Block Selection Dropdown */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
              <MapPin className="w-3.5 h-3.5 text-blue-400" />
              <span>Select Site // Block</span>
            </label>
            <select
              value={selectedSite}
              onChange={e => setSelectedSite(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-medium focus:ring-2 focus:ring-blue-500/40 outline-none cursor-pointer"
            >
              <option value="ALL">-- ALL SITES // BLOCKS ({allSitesList.length}) --</option>
              {allSitesList.map(site => (
                <option key={site} value={site}>
                  {site}
                </option>
              ))}
            </select>
          </div>

          {/* Start Date Picker */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
              <Calendar className="w-3.5 h-3.5 text-blue-400" />
              <span>Start Date</span>
            </label>
            <input
              type="date"
              value={startDate}
              min={minIsoDate}
              max={maxIsoDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-medium focus:ring-2 focus:ring-blue-500/40 outline-none"
            />
          </div>

          {/* End Date Picker */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
              <Calendar className="w-3.5 h-3.5 text-blue-400" />
              <span>End Date</span>
            </label>
            <input
              type="date"
              value={endDate}
              min={minIsoDate}
              max={maxIsoDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-medium focus:ring-2 focus:ring-blue-500/40 outline-none"
            />
          </div>

          {/* Tapper Selection */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
              <Filter className="w-3.5 h-3.5 text-blue-400" />
              <span>Filter Tapper</span>
            </label>
            <select
              value={selectedTapper}
              onChange={e => setSelectedTapper(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-medium focus:ring-2 focus:ring-blue-500/40 outline-none cursor-pointer"
            >
              <option value="ALL">-- ALL TAPPERS ({allTappersList.length}) --</option>
              {allTappersList.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Date Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800 text-xs">
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 font-semibold">Quick Date Ranges:</span>
            <button
              onClick={() => handleDatePreset('ALL')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                !startDate && !endDate
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              All Time
            </button>
            <button
              onClick={() => handleDatePreset('THIS_MONTH')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                startDate === latestMonthBounds.monthStart && endDate === latestMonthBounds.monthEnd
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {latestMonthBounds.fullLabel}
            </button>
            <button
              onClick={() => handleDatePreset('FIRST_HALF')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                startDate === latestMonthBounds.monthStart && endDate === latestMonthBounds.firstHalfEnd
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              1st - 15th {latestMonthBounds.shortMonth}
            </button>
            <button
              onClick={() => handleDatePreset('SECOND_HALF')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                startDate === latestMonthBounds.secondHalfStart && endDate === latestMonthBounds.monthEnd
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              16th - {latestMonthBounds.lastDay}th {latestMonthBounds.shortMonth}
            </button>
          </div>

          <div className="text-slate-400 text-xs">
            Showing <strong className="text-blue-400">{reportRecords.length}</strong> matching entries
          </div>
        </div>
      </div>

      {/* A4 SHEET DOCUMENT CONTAINER */}
      <div className="flex justify-center">
        <div id="printable-a4-sheet" className="printable-a4-sheet bg-white text-slate-900 border border-slate-300 shadow-2xl rounded-none w-full max-w-[850px] p-8 sm:p-10 font-sans relative my-2">
          
          {/* Document Header Bar */}
          <div className="border-b-2 border-slate-900 pb-4 mb-6">
            <div className="flex items-start justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-12 h-12 bg-slate-900 text-white rounded-lg flex items-center justify-center font-bold text-xl shadow-sm">
                  <TreePine className="w-7 h-7 text-emerald-400" />
                </div>
                <div>
                  <h1 className="text-xl font-black uppercase tracking-wider text-slate-900">
                    G AND G RUBBERS
                  </h1>
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                    SITE // BLOCK HARVEST & PAYROLL STATEMENT
                  </p>
                </div>
              </div>

              <div className="text-right text-[11px] text-slate-600 space-y-0.5">
                <p className="font-bold text-slate-900">FORM REF: GGR-A4-2026</p>
                <p>Generated: {formatDDMMYY(new Date())}</p>
                <p className="font-semibold text-blue-700">STATUS: OFFICIAL RECORD</p>
              </div>
            </div>

            {/* Document Metadata Box */}
            <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block">Site // Block Filter</span>
                <span className="font-extrabold text-slate-900 truncate block">
                  {selectedSite === 'ALL' ? 'ALL SITES / BLOCKS' : selectedSite}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block">Date Period</span>
                <span className="font-bold text-slate-900 block">
                  {startDate && endDate
                    ? `${formatDDMMYY(startDate)} to ${formatDDMMYY(endDate)}`
                    : startDate
                    ? `From ${formatDDMMYY(startDate)}`
                    : endDate
                    ? `Until ${formatDDMMYY(endDate)}`
                    : 'Full Dataset Period'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block">District / Area</span>
                <span className="font-bold text-slate-900 truncate block">
                  {selectedSiteInfo ? `${selectedSiteInfo.district} // ${selectedSiteInfo.area}` : 'Multi-District / Estate'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block">Tapping Scheme</span>
                <span className="font-bold text-slate-900 truncate block">
                  {selectedSiteInfo ? `${selectedSiteInfo.scheme} (${selectedSiteInfo.tapping})` : 'Standard Plantation Scheme'}
                </span>
              </div>
            </div>
          </div>

          {/* REPORT CONTENT SECTION BASED ON REPORT TYPE */}
          <div className="mb-8">
            {/* 1. DATE-WISE ITEMIZED LEDGER */}
            {reportType === 'date_wise' && (
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-200 pb-1 flex items-center justify-between">
                  <span>DATE-WISE ITEMIZED HARVEST LOG</span>
                  <span className="text-[10px] text-slate-500 font-normal">{reportRecords.length} Entries</span>
                </h3>

                {reportRecords.length === 0 ? (
                  <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 text-slate-500">
                    <p className="font-bold text-sm">No tapping records found matching the selected filters.</p>
                  </div>
                ) : (
                  <div className="border border-slate-900 rounded-none overflow-hidden">
                    <table className="w-full text-left text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white font-bold uppercase text-[10px] border-b border-slate-900">
                          <th className="p-2 w-8 text-center border-r border-slate-800">#</th>
                          <th className="p-2 border-r border-slate-800">Date (DD-MM-YY)</th>
                          <th className="p-2 border-r border-slate-800">Site // Block</th>
                          <th className="p-2 border-r border-slate-800">Tapper Name</th>
                          <th className="p-2 text-right border-r border-slate-800">Trees</th>
                          <th className="p-2 text-right border-r border-slate-800">Latex</th>
                          <th className="p-2 text-right border-r border-slate-800">Scrap</th>
                          <th className="p-2 text-right border-r border-slate-800">Salary</th>
                          <th className="p-2 text-right border-r border-slate-800">Incentive</th>
                          <th className="p-2 text-right border-r border-slate-800">Total Pay</th>
                          <th className="p-2">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-slate-800">
                        {reportRecords.map((r, idx) => {
                          const totalRowPay = (r.salary || 0) + (r.incentive || 0);
                          return (
                            <tr key={r.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                              <td className="p-1.5 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                              <td className="p-1.5 font-medium whitespace-nowrap border-r border-slate-200">{formatDDMMYY(r.isoDate || r.date)}</td>
                              <td className="p-1.5 font-bold text-slate-900 border-r border-slate-200 truncate max-w-[140px]">{r.siteBlock}</td>
                              <td className="p-1.5 font-medium text-slate-800 border-r border-slate-200 truncate max-w-[120px]">{r.tapper}</td>
                              <td className="p-1.5 text-right font-medium border-r border-slate-200">{r.noOfTrees}</td>
                              <td className="p-1.5 text-right font-bold text-emerald-800 border-r border-slate-200">{r.latex} kg</td>
                              <td className="p-1.5 text-right font-medium text-amber-800 border-r border-slate-200">{r.scrap || 0} kg</td>
                              <td className="p-1.5 text-right font-medium border-r border-slate-200">₹{r.salary || 0}</td>
                              <td className={`p-1.5 text-right font-bold border-r border-slate-200 ${r.incentive > 0 ? 'text-blue-700 bg-blue-50/50' : 'text-slate-400'}`}>₹{r.incentive || 0}</td>
                              <td className="p-1.5 text-right font-extrabold text-slate-900 border-r border-slate-200">₹{totalRowPay}</td>
                              <td className="p-1.5 text-slate-600 text-[10px] truncate max-w-[100px]">{r.remark || '-'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-900 text-white font-extrabold text-[11px] border-t-2 border-slate-900">
                          <td colSpan={4} className="p-2 text-right uppercase tracking-wider">TOTALS ({reportRecords.length} ENTRIES):</td>
                          <td className="p-2 text-right">{formatNumber(reportTotals.totalTrees)}</td>
                          <td className="p-2 text-right text-emerald-400">{formatNumber(reportTotals.totalLatex, 1)} kg</td>
                          <td className="p-2 text-right text-amber-400">{formatNumber(reportTotals.totalScrap, 1)} kg</td>
                          <td className="p-2 text-right">₹{formatNumber(reportTotals.totalSalary)}</td>
                          <td className="p-2 text-right text-blue-300">₹{formatNumber(reportTotals.totalIncentive)}</td>
                          <td className="p-2 text-right text-green-300 text-xs">₹{formatNumber(reportTotals.grandTotalPay)}</td>
                          <td className="p-2"></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 2. SITE-WISE SUMMARY REPORT */}
            {reportType === 'site_wise' && (
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-200 pb-1 flex items-center justify-between">
                  <span>SITE // BLOCK HARVEST SUMMARY STATEMENT</span>
                  <span className="text-[10px] text-slate-500 font-normal">{siteWiseReportData.length} Sites</span>
                </h3>

                {siteWiseReportData.length === 0 ? (
                  <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 text-slate-500">
                    <p className="font-bold text-sm">No site records found matching the selected filters.</p>
                  </div>
                ) : (
                  <div className="border border-slate-900 rounded-none overflow-hidden">
                    <table className="w-full text-left text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white font-bold uppercase text-[10px] border-b border-slate-900">
                          <th className="p-2 w-8 text-center border-r border-slate-800">#</th>
                          <th className="p-2 border-r border-slate-800">Site // Block Name</th>
                          <th className="p-2 border-r border-slate-800">Assigned Tappers</th>
                          <th className="p-2 text-center border-r border-slate-800">Shifts</th>
                          <th className="p-2 text-right border-r border-slate-800">Trees Tapped</th>
                          <th className="p-2 text-right border-r border-slate-800">Latex (Kg)</th>
                          <th className="p-2 text-right border-r border-slate-800">Scrap (Kg)</th>
                          <th className="p-2 text-right border-r border-slate-800">Total Yield</th>
                          <th className="p-2 text-right">Total Payout</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-slate-800">
                        {siteWiseReportData.map((s, idx) => {
                          const siteYield = s.latex + s.scrap;
                          const sitePayout = s.salary + s.incentive;
                          return (
                            <tr key={s.siteBlock} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                              <td className="p-2 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                              <td className="p-2 font-black text-slate-900 border-r border-slate-200">{s.siteBlock}</td>
                              <td className="p-2 text-slate-700 text-[10px] border-r border-slate-200">{s.tappersList.join(', ') || 'N/A'}</td>
                              <td className="p-2 text-center font-bold border-r border-slate-200">{s.shifts}</td>
                              <td className="p-2 text-right font-medium border-r border-slate-200">{formatNumber(s.trees)}</td>
                              <td className="p-2 text-right font-bold text-emerald-800 border-r border-slate-200">{formatNumber(s.latex, 1)} kg</td>
                              <td className="p-2 text-right font-medium text-amber-800 border-r border-slate-200">{formatNumber(s.scrap, 1)} kg</td>
                              <td className="p-2 text-right font-black text-slate-900 border-r border-slate-200">{formatNumber(siteYield, 1)} kg</td>
                              <td className="p-2 text-right font-extrabold text-blue-900">₹{formatNumber(sitePayout)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-900 text-white font-extrabold text-[11px] border-t-2 border-slate-900">
                          <td colSpan={3} className="p-2 text-right uppercase tracking-wider">ALL SITES TOTAL:</td>
                          <td className="p-2 text-center">{reportTotals.totalShifts}</td>
                          <td className="p-2 text-right">{formatNumber(reportTotals.totalTrees)}</td>
                          <td className="p-2 text-right text-emerald-400">{formatNumber(reportTotals.totalLatex, 1)} kg</td>
                          <td className="p-2 text-right text-amber-400">{formatNumber(reportTotals.totalScrap, 1)} kg</td>
                          <td className="p-2 text-right text-white font-black">{formatNumber(reportTotals.totalYield, 1)} kg</td>
                          <td className="p-2 text-right text-green-300 text-xs">₹{formatNumber(reportTotals.grandTotalPay)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 3. TAPPER-WISE SUMMARY REPORT */}
            {reportType === 'tapper_wise' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-200 pb-1 flex items-center justify-between">
                    <span>{selectedTapper === 'ALL' ? 'ALL TAPPERS SUMMARY STATEMENT' : `INDIVIDUAL TAPPER SUMMARY — ${selectedTapper}`}</span>
                    <span className="text-[10px] text-slate-500 font-normal">{tapperWiseReportData.length} Tappers</span>
                  </h3>

                  {tapperWiseReportData.length === 0 ? (
                    <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 text-slate-500">
                      <p className="font-bold text-sm">No tapper records found matching the selected filters.</p>
                    </div>
                  ) : (
                    <div className="border border-slate-900 rounded-none overflow-hidden">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead>
                          <tr className="bg-slate-900 text-white font-bold uppercase text-[10px] border-b border-slate-900">
                            <th className="p-2 w-8 text-center border-r border-slate-800">#</th>
                            <th className="p-2 border-r border-slate-800">Tapper Name</th>
                            <th className="p-2 border-r border-slate-800">Assigned Sites</th>
                            <th className="p-2 text-center border-r border-slate-800">Active Days</th>
                            <th className="p-2 text-right border-r border-slate-800">Trees Tapped</th>
                            <th className="p-2 text-right border-r border-slate-800">Latex (Kg)</th>
                            <th className="p-2 text-right border-r border-slate-800">Scrap (Kg)</th>
                            <th className="p-2 text-right border-r border-slate-800">Base Salary</th>
                            <th className="p-2 text-right border-r border-slate-800">Incentive</th>
                            <th className="p-2 text-right">Net Payout</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-slate-800">
                          {tapperWiseReportData.map((t, idx) => {
                            const netPay = t.salary + t.incentive;
                            return (
                              <tr key={t.tapper} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                                <td className="p-2 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                                <td className="p-2 font-black text-slate-900 border-r border-slate-200">{t.tapper}</td>
                                <td className="p-2 text-slate-700 text-[10px] border-r border-slate-200">{t.sitesList.join(', ') || 'N/A'}</td>
                                <td className="p-2 text-center font-bold border-r border-slate-200">{t.days}</td>
                                <td className="p-2 text-right font-medium border-r border-slate-200">{formatNumber(t.trees)}</td>
                                <td className="p-2 text-right font-bold text-emerald-800 border-r border-slate-200">{formatNumber(t.latex, 1)} kg</td>
                                <td className="p-2 text-right font-medium text-amber-800 border-r border-slate-200">{formatNumber(t.scrap, 1)} kg</td>
                                <td className="p-2 text-right font-medium border-r border-slate-200">₹{formatNumber(t.salary)}</td>
                                <td className="p-2 text-right font-bold text-blue-700 border-r border-slate-200">₹{formatNumber(t.incentive)}</td>
                                <td className="p-2 text-right font-extrabold text-emerald-900">₹{formatNumber(netPay)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-900 text-white font-extrabold text-[11px] border-t-2 border-slate-900">
                            <td colSpan={3} className="p-2 text-right uppercase tracking-wider">TOTAL:</td>
                            <td className="p-2 text-center">{reportTotals.totalShifts}</td>
                            <td className="p-2 text-right">{formatNumber(reportTotals.totalTrees)}</td>
                            <td className="p-2 text-right text-emerald-400">{formatNumber(reportTotals.totalLatex, 1)} kg</td>
                            <td className="p-2 text-right text-amber-400">{formatNumber(reportTotals.totalScrap, 1)} kg</td>
                            <td className="p-2 text-right">₹{formatNumber(reportTotals.totalSalary)}</td>
                            <td className="p-2 text-right text-blue-300">₹{formatNumber(reportTotals.totalIncentive)}</td>
                            <td className="p-2 text-right text-green-300 text-xs">₹{formatNumber(reportTotals.grandTotalPay)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>

                {/* If an individual tapper is selected, render itemized daily shift log below */}
                {selectedTapper !== 'ALL' && reportRecords.length > 0 && (
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-2 border-b border-slate-300 pb-1 flex items-center justify-between">
                      <span>ITEMIZED DAILY SHIFT LEDGER FOR {selectedTapper.toUpperCase()}</span>
                      <span className="text-[10px] text-slate-500 font-normal">{reportRecords.length} Shifts Recorded</span>
                    </h4>

                    <div className="border border-slate-900 rounded-none overflow-hidden">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead>
                          <tr className="bg-slate-800 text-white font-bold uppercase text-[10px] border-b border-slate-800">
                            <th className="p-2 w-8 text-center border-r border-slate-700">#</th>
                            <th className="p-2 border-r border-slate-700">Date (DD-MM-YY)</th>
                            <th className="p-2 border-r border-slate-700">Site // Block</th>
                            <th className="p-2 text-right border-r border-slate-700">Trees</th>
                            <th className="p-2 text-right border-r border-slate-700">Latex (Kg)</th>
                            <th className="p-2 text-right border-r border-slate-700">Scrap (Kg)</th>
                            <th className="p-2 text-right border-r border-slate-700">Salary</th>
                            <th className="p-2 text-right border-r border-slate-700">Incentive</th>
                            <th className="p-2 text-right border-r border-slate-700">Total Pay</th>
                            <th className="p-2">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-slate-800">
                          {reportRecords.map((r, idx) => {
                            const totalRowPay = (r.salary || 0) + (r.incentive || 0);
                            return (
                              <tr key={r.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                                <td className="p-1.5 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                                <td className="p-1.5 font-bold whitespace-nowrap border-r border-slate-200">{formatDDMMYY(r.isoDate || r.date)}</td>
                                <td className="p-1.5 font-bold text-slate-900 border-r border-slate-200 truncate max-w-[140px]">{r.siteBlock}</td>
                                <td className="p-1.5 text-right font-medium border-r border-slate-200">{r.noOfTrees}</td>
                                <td className="p-1.5 text-right font-bold text-emerald-800 border-r border-slate-200">{r.latex} kg</td>
                                <td className="p-1.5 text-right font-medium text-amber-800 border-r border-slate-200">{r.scrap || 0} kg</td>
                                <td className="p-1.5 text-right font-medium border-r border-slate-200">₹{r.salary || 0}</td>
                                <td className={`p-1.5 text-right font-bold border-r border-slate-200 ${r.incentive > 0 ? 'text-blue-700 bg-blue-50/50' : 'text-slate-400'}`}>₹{r.incentive || 0}</td>
                                <td className="p-1.5 text-right font-extrabold text-slate-900 border-r border-slate-200">₹{totalRowPay}</td>
                                <td className="p-1.5 text-slate-600 text-[10px] truncate max-w-[100px]">{r.remark || '-'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-900 text-white font-extrabold text-[11px] border-t-2 border-slate-900">
                            <td colSpan={3} className="p-2 text-right uppercase tracking-wider">TAPPER SHIFTS TOTAL:</td>
                            <td className="p-2 text-right">{formatNumber(reportTotals.totalTrees)}</td>
                            <td className="p-2 text-right text-emerald-400">{formatNumber(reportTotals.totalLatex, 1)} kg</td>
                            <td className="p-2 text-right text-amber-400">{formatNumber(reportTotals.totalScrap, 1)} kg</td>
                            <td className="p-2 text-right">₹{formatNumber(reportTotals.totalSalary)}</td>
                            <td className="p-2 text-right text-blue-300">₹{formatNumber(reportTotals.totalIncentive)}</td>
                            <td className="p-2 text-right text-green-300 text-xs">₹{formatNumber(reportTotals.grandTotalPay)}</td>
                            <td className="p-2"></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. MONTH-WISE REPORT (SITES AND TAPPERS) */}
            {reportType === 'month_wise' && (
              <div className="space-y-8">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 flex items-center justify-between">
                  <span>MONTH-WISE HARVEST STATEMENT (SITES & TAPPERS BREAKDOWN)</span>
                  <span className="text-[10px] text-slate-500 font-normal">{monthWiseReportData.length} Months Logged</span>
                </h3>

                {monthWiseReportData.length === 0 ? (
                  <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 text-slate-500">
                    <p className="font-bold text-sm">No monthly data found matching the selected filters.</p>
                  </div>
                ) : (
                  monthWiseReportData.map(m => {
                    const monthTotalPayout = m.salary + m.incentive;
                    return (
                      <div key={m.monthKey} className="border border-slate-900 rounded-none overflow-hidden space-y-3 p-3 bg-slate-50/50">
                        {/* Month Header Banner */}
                        <div className="bg-slate-900 text-white p-2.5 flex flex-wrap items-center justify-between font-bold text-xs">
                          <span className="uppercase text-sm tracking-wide text-emerald-400 font-black">
                            MONTH: {m.monthName} ({m.monthKey})
                          </span>
                          <div className="flex items-center space-x-4 text-[11px]">
                            <span>Shifts: <strong>{m.shifts}</strong></span>
                            <span>Latex: <strong className="text-emerald-400">{formatNumber(m.latex, 1)} kg</strong></span>
                            <span>Scrap: <strong className="text-amber-400">{formatNumber(m.scrap, 1)} kg</strong></span>
                            <span>Total Pay: <strong className="text-green-300">₹{formatNumber(monthTotalPayout)}</strong></span>
                          </div>
                        </div>

                        {/* Month Site Breakdown */}
                        <div>
                          <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-800 mb-1">
                            Site // Block Breakdown for {m.monthName}
                          </h4>
                          <table className="w-full text-left text-[10px] border-collapse bg-white border border-slate-300">
                            <thead>
                              <tr className="bg-slate-800 text-white font-bold uppercase border-b border-slate-800">
                                <th className="p-1.5 w-6 text-center border-r border-slate-700">#</th>
                                <th className="p-1.5 border-r border-slate-700">Site // Block</th>
                                <th className="p-1.5 text-center border-r border-slate-700">Shifts</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Trees</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Latex (Kg)</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Scrap (Kg)</th>
                                <th className="p-1.5 text-right">Payout (₹)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {m.sitesList.map((s, idx) => (
                                <tr key={s.siteBlock} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                                  <td className="p-1 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                                  <td className="p-1 font-bold text-slate-900 border-r border-slate-200">{s.siteBlock}</td>
                                  <td className="p-1 text-center border-r border-slate-200">{s.shifts}</td>
                                  <td className="p-1 text-right border-r border-slate-200">{formatNumber(s.trees)}</td>
                                  <td className="p-1 text-right font-bold text-emerald-800 border-r border-slate-200">{formatNumber(s.latex, 1)} kg</td>
                                  <td className="p-1 text-right text-amber-800 border-r border-slate-200">{formatNumber(s.scrap, 1)} kg</td>
                                  <td className="p-1 text-right font-extrabold text-blue-900">₹{formatNumber(s.salary + s.incentive)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Month Tapper Breakdown */}
                        <div>
                          <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-800 mb-1">
                            Tapper Work & Payout Breakdown for {m.monthName}
                          </h4>
                          <table className="w-full text-left text-[10px] border-collapse bg-white border border-slate-300">
                            <thead>
                              <tr className="bg-slate-800 text-white font-bold uppercase border-b border-slate-800">
                                <th className="p-1.5 w-6 text-center border-r border-slate-700">#</th>
                                <th className="p-1.5 border-r border-slate-700">Tapper Name</th>
                                <th className="p-1.5 text-center border-r border-slate-700">Days Tapped</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Trees</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Latex (Kg)</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Scrap (Kg)</th>
                                <th className="p-1.5 text-right border-r border-slate-700">Incentive</th>
                                <th className="p-1.5 text-right">Net Pay (₹)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {m.tappersList.map((t, idx) => (
                                <tr key={t.tapper} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                                  <td className="p-1 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                                  <td className="p-1 font-bold text-slate-900 border-r border-slate-200">{t.tapper}</td>
                                  <td className="p-1 text-center border-r border-slate-200">{t.days}</td>
                                  <td className="p-1 text-right border-r border-slate-200">{formatNumber(t.trees)}</td>
                                  <td className="p-1 text-right font-bold text-emerald-800 border-r border-slate-200">{formatNumber(t.latex, 1)} kg</td>
                                  <td className="p-1 text-right text-amber-800 border-r border-slate-200">{formatNumber(t.scrap, 1)} kg</td>
                                  <td className="p-1 text-right font-bold text-blue-700 border-r border-slate-200">₹{formatNumber(t.incentive)}</td>
                                  <td className="p-1 text-right font-extrabold text-emerald-900">₹{formatNumber(t.salary + t.incentive)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* OFFICIAL SIGNATURES & STAMPS FOOTER */}
          <div className="mt-12 pt-6 border-t-2 border-slate-800 grid grid-cols-3 gap-6 text-center text-[10px] text-slate-700">
            <div>
              <div className="h-10 border-b border-slate-400 mb-1 flex items-end justify-center pb-1 font-serif text-slate-400 italic">
                Supervisor Sign
              </div>
              <p className="font-bold text-slate-900 uppercase">Prepared By</p>
              <p className="text-[9px] text-slate-500">Estate Tapping Supervisor</p>
            </div>

            <div>
              <div className="h-10 border-b border-slate-400 mb-1 flex items-end justify-center pb-1 font-serif text-slate-400 italic">
                Accounts Stamp
              </div>
              <p className="font-bold text-slate-900 uppercase">Verified By</p>
              <p className="text-[9px] text-slate-500">Accounts & Payroll Officer</p>
            </div>

            <div>
              <div className="h-10 border-b border-slate-400 mb-1 flex items-end justify-center pb-1 font-serif text-slate-400 italic">
                Manager Signature
              </div>
              <p className="font-bold text-slate-900 uppercase">Approved By</p>
              <p className="text-[9px] text-slate-500">General Estate Manager</p>
            </div>
          </div>

          {/* Page Watermark Footer */}
          <div className="mt-8 pt-3 border-t border-slate-200 flex items-center justify-between text-[9px] text-slate-400 font-mono">
            <span>CONFIDENTIAL • G AND G RUBBERS YIELD INTELLIGENCE SYSTEM</span>
            <span>END OF STATEMENT</span>
          </div>
        </div>
      </div>
    </div>
  );
};
