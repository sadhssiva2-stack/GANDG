import React, { useState, useMemo } from 'react';
import { TapperSummary, TappingRecord, AdvanceRecord } from '../types';
import { formatCurrency, formatKg, formatNumber, formatDDMMYY, calculateTapperSummaries, exportToCSV } from '../utils/dataProcessor';
import { generateAndDownloadPdf, printReportElement } from '../utils/pdfGenerator';
import { 
  UserCheck, 
  Search, 
  Award, 
  TreePine, 
  Droplets, 
  Coins, 
  Calendar, 
  MapPin, 
  ChevronRight, 
  X, 
  ArrowUpDown,
  Zap,
  Scale,
  LayoutGrid,
  Table as TableIcon,
  Filter,
  Download,
  FileSpreadsheet,
  User,
  Clock,
  Printer,
  FileText,
  Loader2,
  Building2,
  CheckCircle2
} from 'lucide-react';

interface TapperViewProps {
  tapperSummaries: TapperSummary[];
  allRecords: TappingRecord[];
  advances?: AdvanceRecord[];
  globalStartDate?: string;
  globalEndDate?: string;
}

const normalizeWorkerKey = (name: string) =>
  name.trim().replace(/\s+/g, ' ').toUpperCase();

export const TapperView: React.FC<TapperViewProps> = ({
  tapperSummaries,
  allRecords,
  advances = [],
  globalStartDate = '',
  globalEndDate = ''
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTapperName, setSelectedTapperName] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'all_table' | 'individual_table' | 'cards_grid'>('all_table');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [compareList, setCompareList] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [sortBy, setSortBy] = useState<'latex' | 'trees' | 'salary' | 'yieldRate' | 'days'>('latex');

  // Derive Min & Max Iso Dates from dataset
  const { minIsoDate, maxIsoDate } = useMemo(() => {
    let minIso = '2099-12-31';
    let maxIso = '1900-01-01';
    allRecords.forEach(r => {
      const iso = r.isoDate || (r.date ? new Date(r.date).toISOString().split('T')[0] : '');
      if (iso) {
        if (iso < minIso) minIso = iso;
        if (iso > maxIso) maxIso = iso;
      }
    });
    return {
      minIsoDate: minIso === '2099-12-31' ? '' : minIso,
      maxIsoDate: maxIso === '1900-01-01' ? '' : maxIso
    };
  }, [allRecords]);

  // Unique list of tappers
  const uniqueTappersList = useMemo(() => {
    const set = new Set<string>();
    allRecords.forEach(r => r.tapper && set.add(r.tapper.trim()));
    return Array.from(set).sort();
  }, [allRecords]);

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

  // Quick Preset Helper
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

  // Filter Records by Custom Date Range
  const dateFilteredRecords = useMemo(() => {
    return allRecords.filter(r => {
      const iso = r.isoDate || (r.date ? new Date(r.date).toISOString().split('T')[0] : '');
      if (startDate && iso < startDate) return false;
      if (endDate && iso > endDate) return false;
      return true;
    });
  }, [allRecords, startDate, endDate]);

  // Dynamically compute Tapper Summaries for current custom date range
  const activeTapperSummaries = useMemo(() => {
    return calculateTapperSummaries(dateFilteredRecords);
  }, [dateFilteredRecords]);

  // Filter tappers list by search query & sort order
  const filteredTappers = useMemo(() => {
    return activeTapperSummaries
      .filter(t => t.tapper.toLowerCase().includes(searchTerm.toLowerCase()))
      .sort((a, b) => {
        if (sortBy === 'latex') return b.totalLatexKg - a.totalLatexKg;
        if (sortBy === 'trees') return b.totalTrees - a.totalTrees;
        if (sortBy === 'salary') return b.totalSalary - a.totalSalary;
        if (sortBy === 'yieldRate') return b.yieldRate - a.yieldRate;
        if (sortBy === 'days') return b.daysWorked - a.daysWorked;
        return 0;
      });
  }, [activeTapperSummaries, searchTerm, sortBy]);

  // Itemized records for selected individual tapper
  const individualTapperRecords = useMemo(() => {
    if (!selectedTapperName || selectedTapperName === 'ALL') return [];
    return dateFilteredRecords
      .filter(r => r.tapper.trim().toLowerCase() === selectedTapperName.trim().toLowerCase())
      .sort((a, b) => {
        const isoA = a.isoDate || a.date || '';
        const isoB = b.isoDate || b.date || '';
        return isoA.localeCompare(isoB);
      });
  }, [dateFilteredRecords, selectedTapperName]);

  // Summary card for selected individual tapper
  const individualTapperSummary = useMemo(() => {
    if (!selectedTapperName || selectedTapperName === 'ALL') return null;
    return activeTapperSummaries.find(
      t => t.tapper.trim().toLowerCase() === selectedTapperName.trim().toLowerCase()
    ) || null;
  }, [activeTapperSummaries, selectedTapperName]);

  // Aggregate net Advance deduction per tapper within the active date window
  const advanceByTapper = useMemo(() => {
    const map = new Map<string, number>();
    const effStart =
      startDate && globalStartDate
        ? startDate > globalStartDate
          ? startDate
          : globalStartDate
        : startDate || globalStartDate;
    const effEnd =
      endDate && globalEndDate
        ? endDate < globalEndDate
          ? endDate
          : globalEndDate
        : endDate || globalEndDate;

    advances.forEach(a => {
      if (!a.workerName) return;
      const iso = a.isoDate || '';
      if (effStart && iso && iso < effStart) return;
      if (effEnd && iso && iso > effEnd) return;
      const key = normalizeWorkerKey(a.workerName);
      const delta = a.type === 'repayment' ? -(a.amount || 0) : (a.amount || 0);
      map.set(key, (map.get(key) || 0) + delta);
    });
    return map;
  }, [advances, startDate, endDate, globalStartDate, globalEndDate]);

  const getTapperAdvance = (tapperName: string): number => {
    return advanceByTapper.get(normalizeWorkerKey(tapperName)) || 0;
  };

  // Totals for Individual Tapper View
  const individualTotals = useMemo(() => {
    let trees = 0, latex = 0, scrap = 0, salary = 0, incentive = 0;
    individualTapperRecords.forEach(r => {
      trees += r.noOfTrees || 0;
      latex += r.latex || 0;
      scrap += r.scrap || 0;
      salary += r.salary || 0;
      incentive += r.incentive || 0;
    });
    const advance =
      selectedTapperName && selectedTapperName !== 'ALL'
        ? advanceByTapper.get(normalizeWorkerKey(selectedTapperName)) || 0
        : 0;
    return {
      shifts: individualTapperRecords.length,
      trees,
      latex,
      scrap,
      salary,
      incentive,
      advance,
      grossPay: salary + incentive,
      totalPay: salary + incentive - advance,
      totalYield: latex + scrap
    };
  }, [individualTapperRecords, selectedTapperName, advanceByTapper]);

  // Totals for ALL Tappers Table
  const allTappersTotals = useMemo(() => {
    let totalShifts = 0, totalTrees = 0, totalLatex = 0, totalScrap = 0, totalSalary = 0, totalIncentive = 0, totalAdvance = 0;
    filteredTappers.forEach(t => {
      totalShifts += t.daysWorked;
      totalTrees += t.totalTrees;
      totalLatex += t.totalLatexKg;
      totalScrap += t.totalScrapKg;
      totalSalary += t.totalSalary;
      totalIncentive += t.totalIncentive;
      totalAdvance += advanceByTapper.get(normalizeWorkerKey(t.tapper)) || 0;
    });
    const totalPay = totalSalary + totalIncentive - totalAdvance;
    const totalYield = totalLatex + totalScrap;
    return {
      tapperCount: filteredTappers.length,
      totalShifts,
      totalTrees,
      totalLatex,
      totalScrap,
      totalYield,
      totalSalary,
      totalIncentive,
      totalAdvance,
      totalPay,
      // Aliased fields for fallback support
      trees: totalTrees,
      latex: totalLatex,
      scrap: totalScrap,
      salary: totalSalary,
      incentive: totalIncentive,
      advance: totalAdvance,
      netPay: totalPay
    };
  }, [filteredTappers, advanceByTapper]);

  const toggleCompare = (tapperName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCompareList(prev => {
      if (prev.includes(tapperName)) return prev.filter(n => n !== tapperName);
      if (prev.length >= 3) return prev; // max 3
      return [...prev, tapperName];
    });
  };

  const compareSummaries = activeTapperSummaries.filter(t => compareList.includes(t.tapper));

  // Export Individual Tapper CSV
  const handleExportIndividualCSV = () => {
    if (!individualTapperRecords.length) return;
    const exportData = individualTapperRecords.map(r => ({
      'Tapper Name': r.tapper,
      'Date': formatDDMMYY(r.isoDate || r.date),
      'Site / Block': r.siteBlock,
      'Trees Tapped': r.noOfTrees,
      'Latex (Kg)': r.latex,
      'Scrap (Kg)': r.scrap || 0,
      'Salary (INR)': r.salary || 0,
      'Incentive (INR)': r.incentive || 0,
      'Total Pay (INR)': (r.salary || 0) + (r.incentive || 0),
      'Remarks': r.remark || ''
    }));
    exportToCSV(exportData, `${selectedTapperName}_Harvest_Report`);
  };

  // Export All Tappers Summary CSV
  const handleExportAllTappersCSV = () => {
    if (!filteredTappers.length) return;
    const exportData = filteredTappers.map(t => {
      const adv = getTapperAdvance(t.tapper);
      return {
        'Tapper Name': t.tapper,
        'Active Shifts': t.daysWorked,
        'Assigned Sites': t.sitesWorked.join(' | '),
        'Trees Tapped': t.totalTrees,
        'Latex (Kg)': t.totalLatexKg,
        'Scrap (Kg)': t.totalScrapKg,
        'Total Yield (Kg)': t.totalLatexKg + t.totalScrapKg,
        'Avg Latex/Day (Kg)': t.avgLatexPerDay,
        'Base Salary (INR)': t.totalSalary,
        'Incentive (INR)': t.totalIncentive,
        'Advance (INR)': adv,
        'Net Payout (INR)': t.totalSalary + t.totalIncentive - adv
      };
    });
    exportToCSV(exportData, `All_Tappers_Summary_Report`);
  };

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfToast, setPdfToast] = useState<string | null>(null);

  const handlePrintSheet = (sheetId: string) => {
    const title = sheetId === 'all-tappers-pdf-sheet' 
      ? 'G AND G RUBBERS ESTATE — All Tappers Wise Summary Statement' 
      : `G AND G RUBBERS ESTATE — Tapper Performance Ledger (${selectedTapperName})`;
    printReportElement(sheetId, title);
  };

  // Export All Tappers Wise Report as PDF
  const handleExportAllTappersPDF = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfToast(null);

      const dateStr = new Date().toISOString().split('T')[0];
      const fileName = `All_Tappers_Wise_Report_${dateStr}.pdf`;

      await generateAndDownloadPdf('all-tappers-pdf-sheet', fileName);
      setPdfToast(`All Tapper Wise Report PDF downloaded as ${fileName}`);
      setTimeout(() => setPdfToast(null), 5000);
    } catch (err) {
      console.error('PDF generation failed:', err);
      handlePrintSheet('all-tappers-pdf-sheet');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Export Individual Tapper Wise Report as PDF
  const handleExportIndividualPDF = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfToast(null);

      const tapperSlug = selectedTapperName.replace(/[^a-zA-Z0-9]/g, '_');
      const dateStr = new Date().toISOString().split('T')[0];
      const fileName = `Individual_Tapper_Report_${tapperSlug}_${dateStr}.pdf`;

      await generateAndDownloadPdf('individual-tapper-pdf-sheet', fileName);
      setPdfToast(`Individual Tapper PDF downloaded as ${fileName}`);
      setTimeout(() => setPdfToast(null), 5000);
    } catch (err) {
      console.error('PDF generation failed:', err);
      handlePrintSheet('individual-tapper-pdf-sheet');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Center */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center space-x-2 uppercase tracking-wide">
              <UserCheck className="w-5 h-5 text-blue-400" />
              <span>Tapper-Wise Performance & Payroll Report</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Comprehensive tapper yield logs, individual custom range statements, and table ledgers
            </p>
          </div>

          {/* View Mode Switching Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
            <button
              onClick={() => setViewMode('all_table')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'all_table'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>All Tappers Summary Table</span>
            </button>

            <button
              onClick={() => {
                setViewMode('individual_table');
                if (selectedTapperName === 'ALL' && uniqueTappersList.length > 0) {
                  setSelectedTapperName(uniqueTappersList[0]);
                }
              }}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'individual_table'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Individual Tapper Ledger</span>
            </button>

            <button
              onClick={() => setViewMode('cards_grid')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'cards_grid'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards & Compare</span>
            </button>
          </div>
        </div>

        {/* Filters Bar: Custom Date Range & Tapper Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-800">
          {/* Tapper Dropdown Selector */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1 text-[11px]">
              <User className="w-3.5 h-3.5 text-blue-400" />
              <span>Select Tapper</span>
            </label>
            <select
              value={selectedTapperName}
              onChange={e => {
                setSelectedTapperName(e.target.value);
                if (e.target.value !== 'ALL' && viewMode === 'all_table') {
                  setViewMode('individual_table');
                }
              }}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
            >
              <option value="ALL">-- ALL TAPPERS ({uniqueTappersList.length}) --</option>
              {uniqueTappersList.map(tName => (
                <option key={tName} value={tName}>
                  {tName}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Date Range: From Date */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1 text-[11px]">
              <Calendar className="w-3.5 h-3.5 text-blue-400" />
              <span>From Date</span>
            </label>
            <input
              type="date"
              value={startDate}
              min={minIsoDate}
              max={maxIsoDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          {/* Custom Date Range: To Date */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1 text-[11px]">
              <Calendar className="w-3.5 h-3.5 text-blue-400" />
              <span>To Date</span>
            </label>
            <input
              type="date"
              value={endDate}
              min={minIsoDate}
              max={maxIsoDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          {/* Search Box */}
          <div>
            <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1 text-[11px]">
              <Search className="w-3.5 h-3.5 text-blue-400" />
              <span>Search Tapper</span>
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Type tapper name..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 placeholder-slate-500 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quick Date Presets Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs border-t border-slate-800/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400 font-semibold text-[11px] mr-1">Quick Presets:</span>
            <button
              onClick={() => handleDatePreset('ALL')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                !startDate && !endDate
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              All Time
            </button>
            <button
              onClick={() => handleDatePreset('THIS_MONTH')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                startDate === latestMonthBounds.monthStart && endDate === latestMonthBounds.monthEnd
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Latest Month ({latestMonthBounds.fullLabel})
            </button>
            <button
              onClick={() => handleDatePreset('FIRST_HALF')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                startDate === latestMonthBounds.monthStart && endDate === latestMonthBounds.firstHalfEnd
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              1st - 15th {latestMonthBounds.shortMonth}
            </button>
            <button
              onClick={() => handleDatePreset('SECOND_HALF')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                startDate === latestMonthBounds.secondHalfStart && endDate === latestMonthBounds.monthEnd
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              16th - {latestMonthBounds.lastDay}th {latestMonthBounds.shortMonth}
            </button>
          </div>

          <div className="text-slate-400 text-[11px] font-medium">
            Active Period: <strong className="text-blue-400">
              {startDate && endDate
                ? `${formatDDMMYY(startDate)} to ${formatDDMMYY(endDate)}`
                : startDate
                ? `From ${formatDDMMYY(startDate)}`
                : endDate
                ? `Until ${formatDDMMYY(endDate)}`
                : 'All Recorded Dates'}
            </strong> ({dateFilteredRecords.length} entries)
          </div>
        </div>
      </div>

      {/* PDF Toast Alert Notification */}
      {pdfToast && (
        <div className="bg-emerald-600 text-white p-3.5 rounded-xl font-bold text-xs flex items-center space-x-2.5 shadow-md animate-in fade-in duration-300">
          <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
          <span>{pdfToast}</span>
        </div>
      )}

      {/* VIEW MODE 1: ALL TAPPER WISE SUMMARY REPORT (TABLE VIEW) */}
      {viewMode === 'all_table' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden text-slate-900">
          {/* Table Action Bar */}
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center space-x-2">
                <TableIcon className="w-4 h-4 text-blue-600" />
                <span>All Tapper Performance & Payroll Summary Table</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregated harvest stats, yield, and compensation across {allTappersTotals.tapperCount} tappers
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handlePrintSheet('all-tappers-pdf-sheet')}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-blue-400" />
                <span>Print PDF</span>
              </button>

              <button
                onClick={handleExportAllTappersCSV}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* ALL TAPPERS SUMMARY TABLE */}
          {filteredTappers.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              <p className="font-bold text-sm">No tappers found matching your active range or search.</p>
              <p className="text-xs mt-1">Try clearing date bounds or searching for another name.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white font-bold uppercase text-[10px] tracking-wider border-b border-slate-900">
                    <th className="p-3 w-10 text-center border-r border-slate-800">#</th>
                    <th className="p-3 border-r border-slate-800">Tapper Name</th>
                    <th className="p-3 border-r border-slate-800">Assigned Sites / Blocks</th>
                    <th className="p-3 text-center border-r border-slate-800">Active Shifts</th>
                    <th className="p-3 text-right border-r border-slate-800">Trees Tapped</th>
                    <th className="p-3 text-right border-r border-slate-800">Latex (Kg)</th>
                    <th className="p-3 text-right border-r border-slate-800">Scrap (Kg)</th>
                    <th className="p-3 text-right border-r border-slate-800">Total Yield</th>
                    <th className="p-3 text-right border-r border-slate-800">Avg/Day (Kg)</th>
                    <th className="p-3 text-right border-r border-slate-800">Base Salary</th>
                    <th className="p-3 text-right border-r border-slate-800">Incentive</th>
                    <th className="p-3 text-right border-r border-slate-800">Advance</th>
                    <th className="p-3 text-right">Net Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-800">
                  {filteredTappers.map((t, idx) => {
                    const totalYield = t.totalLatexKg + t.totalScrapKg;
                    const tapperAdvance = getTapperAdvance(t.tapper);
                    const netPay = t.totalSalary + t.totalIncentive - tapperAdvance;
                    return (
                      <tr 
                        key={t.tapper}
                        onClick={() => {
                          setSelectedTapperName(t.tapper);
                          setViewMode('individual_table');
                        }}
                        className={`hover:bg-blue-50/60 transition-colors cursor-pointer ${
                          idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'
                        }`}
                      >
                        <td className="p-2.5 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                        <td className="p-2.5 font-black text-slate-900 border-r border-slate-200 text-xs flex items-center justify-between">
                          <span>{t.tapper}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-blue-500 opacity-60" />
                        </td>
                        <td className="p-2.5 text-slate-700 text-[11px] border-r border-slate-200 max-w-[200px] truncate">
                          {t.sitesWorked.join(', ') || 'N/A'}
                        </td>
                        <td className="p-2.5 text-center font-bold border-r border-slate-200">{t.daysWorked}</td>
                        <td className="p-2.5 text-right font-medium border-r border-slate-200">{formatNumber(t.totalTrees)}</td>
                        <td className="p-2.5 text-right font-bold text-emerald-700 border-r border-slate-200">{formatNumber(t.totalLatexKg, 1)} kg</td>
                        <td className="p-2.5 text-right font-semibold text-amber-700 border-r border-slate-200">{formatNumber(t.totalScrapKg, 1)} kg</td>
                        <td className="p-2.5 text-right font-black text-slate-900 border-r border-slate-200">{formatNumber(totalYield, 1)} kg</td>
                        <td className="p-2.5 text-right font-bold text-blue-600 border-r border-slate-200">{t.avgLatexPerDay} kg</td>
                        <td className="p-2.5 text-right font-medium border-r border-slate-200 tabular-nums">₹{formatNumber(t.totalSalary)}</td>
                        <td className="p-2.5 text-right font-bold text-blue-700 border-r border-slate-200 tabular-nums">
                          {t.totalIncentive > 0 ? `₹${formatNumber(t.totalIncentive)}` : '-'}
                        </td>
                        <td className={`p-2.5 text-right font-bold border-r border-slate-200 tabular-nums ${
                          tapperAdvance > 0 ? 'text-amber-700' : tapperAdvance < 0 ? 'text-emerald-700' : 'text-slate-400'
                        }`}>
                          {tapperAdvance !== 0
                            ? `${tapperAdvance < 0 ? '-' : ''}₹${formatNumber(Math.abs(tapperAdvance))}`
                            : '-'}
                        </td>
                        <td className="p-2.5 text-right font-black text-emerald-900 text-xs bg-emerald-50/30 tabular-nums">
                          ₹{formatNumber(netPay)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white font-extrabold text-xs border-t-2 border-slate-900">
                    <td colSpan={3} className="p-3 text-right uppercase tracking-wider">
                      TOTAL ({allTappersTotals.tapperCount} TAPPERS):
                    </td>
                    <td className="p-3 text-center">{allTappersTotals.totalShifts}</td>
                    <td className="p-3 text-right">{formatNumber(allTappersTotals.totalTrees)}</td>
                    <td className="p-3 text-right text-emerald-400">{formatNumber(allTappersTotals.totalLatex, 1)} kg</td>
                    <td className="p-3 text-right text-amber-400">{formatNumber(allTappersTotals.totalScrap, 1)} kg</td>
                    <td className="p-3 text-right text-white font-black">{formatNumber(allTappersTotals.totalYield, 1)} kg</td>
                    <td className="p-3 text-right text-blue-300">-</td>
                    <td className="p-3 text-right tabular-nums">₹{formatNumber(allTappersTotals.totalSalary)}</td>
                    <td className="p-3 text-right text-blue-300 tabular-nums">₹{formatNumber(allTappersTotals.totalIncentive)}</td>
                    <td className="p-3 text-right text-amber-300 tabular-nums">₹{formatNumber(allTappersTotals.totalAdvance)}</td>
                    <td className="p-3 text-right text-green-300 text-sm font-black tabular-nums">
                      ₹{formatNumber(allTappersTotals.totalPay)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 2: INDIVIDUAL TAPPER WISE REPORT STATEMENT (TABLE VIEW) */}
      {viewMode === 'individual_table' && (
        <div className="space-y-4">
          {/* Individual Selector & Stats Header Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4 text-slate-900">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <span className="text-[10px] font-extrabold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 uppercase tracking-wider">
                  INDIVIDUAL TAPPER STATEMENT
                </span>
                <h3 className="text-xl font-extrabold text-slate-900 mt-1 flex items-center space-x-2">
                  <span>{selectedTapperName === 'ALL' ? 'Select a Tapper' : selectedTapperName}</span>
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  {individualTotals.shifts} Shift entries recorded in current date range
                </p>
              </div>

              <div className="flex items-center space-x-2 w-full sm:w-auto">
                <select
                  value={selectedTapperName}
                  onChange={e => setSelectedTapperName(e.target.value)}
                  className="px-3 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer w-full sm:w-64"
                >
                  <option value="ALL">-- Select Individual Tapper --</option>
                  {uniqueTappersList.map(tName => (
                    <option key={tName} value={tName}>
                      {tName}
                    </option>
                  ))}
                </select>

                {selectedTapperName !== 'ALL' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={handleExportIndividualPDF}
                      disabled={isGeneratingPdf}
                      className="px-3 py-2 bg-red-700 hover:bg-red-600 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                      <span>Export PDF</span>
                    </button>

                    <button
                      onClick={() => handlePrintSheet('individual-tapper-pdf-sheet')}
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap shadow-xs transition-colors cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-blue-400" />
                      <span>Print</span>
                    </button>

                    <button
                      onClick={handleExportIndividualCSV}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap shadow-xs transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Individual Tapper KPI Summary Bar */}
            {selectedTapperName !== 'ALL' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase">Shifts Worked</span>
                  <span className="text-sm font-black text-slate-900">{individualTotals.shifts} Days</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase">Trees Tapped</span>
                  <span className="text-sm font-black text-slate-900">{formatNumber(individualTotals.trees)}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase">Latex Yield</span>
                  <span className="text-sm font-black text-emerald-700">{formatNumber(individualTotals.latex, 1)} kg</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase">Scrap Yield</span>
                  <span className="text-sm font-black text-amber-700">{formatNumber(individualTotals.scrap, 1)} kg</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase">Basic Salary</span>
                  <span className="text-sm font-black text-slate-900 tabular-nums">₹{formatNumber(individualTotals.salary)}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase">Incentive</span>
                  <span className="text-sm font-black text-blue-600 tabular-nums">₹{formatNumber(individualTotals.incentive)}</span>
                </div>
                <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                  <span className="text-[10px] font-bold text-amber-800 block uppercase">Advance</span>
                  <span className="text-sm font-black text-amber-900 tabular-nums">₹{formatNumber(individualTotals.advance)}</span>
                </div>
                <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
                  <span className="text-[10px] font-bold text-blue-700 block uppercase">Net Payout</span>
                  <span className="text-sm font-black text-blue-900 tabular-nums">₹{formatNumber(individualTotals.totalPay)}</span>
                </div>
              </div>
            )}
          </div>

          {/* INDIVIDUAL TAPPER SHIFT-BY-SHIFT TABLE */}
          {selectedTapperName === 'ALL' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500 shadow-sm">
              <User className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="font-bold text-base text-slate-800">Please select an individual tapper from the dropdown menu above.</p>
              <p className="text-xs text-slate-500 mt-1">
                You will get a clean, itemized shift-by-shift ledger with DD-MM-YY dates and complete payout breakdown.
              </p>
            </div>
          ) : individualTapperRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500 shadow-sm">
              <p className="font-bold text-base text-slate-800">No shift entries found for {selectedTapperName} in selected date range.</p>
              <p className="text-xs text-slate-500 mt-1">Try expanding your date filter or selecting 'All Time'.</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden text-slate-900">
              <div className="p-3.5 bg-slate-900 text-white flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                <span>ITEMIZED TAPPING SHIFT LEDGER — {selectedTapperName}</span>
                <span className="text-blue-400 font-medium">
                  {startDate && endDate
                    ? `${formatDDMMYY(startDate)} TO ${formatDDMMYY(endDate)}`
                    : 'FULL DATASET PERIOD'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider border-b border-slate-200">
                      <th className="p-2.5 w-10 text-center border-r border-slate-200">#</th>
                      <th className="p-2.5 border-r border-slate-200">Date (DD-MM-YY)</th>
                      <th className="p-2.5 border-r border-slate-200">Site // Block</th>
                      <th className="p-2.5 text-right border-r border-slate-200">Trees</th>
                      <th className="p-2.5 text-right border-r border-slate-200">Latex (Kg)</th>
                      <th className="p-2.5 text-right border-r border-slate-200">Scrap (Kg)</th>
                      <th className="p-2.5 text-right border-r border-slate-200">Salary</th>
                      <th className="p-2.5 text-right border-r border-slate-200">Incentive</th>
                      <th className="p-2.5 text-right border-r border-slate-200">Total Pay</th>
                      <th className="p-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-800 font-medium">
                    {individualTapperRecords.map((r, idx) => {
                      const rowPay = (r.salary || 0) + (r.incentive || 0);
                      return (
                        <tr key={r.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          <td className="p-2 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                          <td className="p-2 font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                            <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[11px] text-blue-900">
                              {formatDDMMYY(r.isoDate || r.date)}
                            </span>
                          </td>
                          <td className="p-2 font-bold text-slate-900 border-r border-slate-200 truncate max-w-[180px]">
                            {r.siteBlock}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200">{r.noOfTrees}</td>
                          <td className="p-2 text-right font-bold text-emerald-800 border-r border-slate-200">{r.latex} kg</td>
                          <td className="p-2 text-right font-semibold text-amber-800 border-r border-slate-200">{r.scrap || 0} kg</td>
                          <td className="p-2 text-right border-r border-slate-200">₹{r.salary || 0}</td>
                          <td className={`p-2 text-right font-bold border-r border-slate-200 ${
                            r.incentive > 0 ? 'text-blue-700 bg-blue-50/60' : 'text-slate-400'
                          }`}>
                            ₹{r.incentive || 0}
                          </td>
                          <td className="p-2 text-right font-extrabold text-slate-900 border-r border-slate-200">
                            ₹{rowPay}
                          </td>
                          <td className="p-2 text-slate-500 text-[11px] truncate max-w-[120px]">
                            {r.remark || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-800 text-white font-bold text-xs border-t-2 border-slate-900">
                      <td colSpan={3} className="p-2.5 text-right uppercase tracking-wider">
                        SHIFT GROSS TOTAL ({individualTotals.shifts} SHIFTS):
                      </td>
                      <td className="p-2.5 text-right">{formatNumber(individualTotals.trees)}</td>
                      <td className="p-2.5 text-right text-emerald-400">{formatNumber(individualTotals.latex, 1)} kg</td>
                      <td className="p-2.5 text-right text-amber-400">{formatNumber(individualTotals.scrap, 1)} kg</td>
                      <td className="p-2.5 text-right tabular-nums">₹{formatNumber(individualTotals.salary)}</td>
                      <td className="p-2.5 text-right text-blue-300 tabular-nums">₹{formatNumber(individualTotals.incentive)}</td>
                      <td className="p-2.5 text-right text-slate-200 tabular-nums">
                        ₹{formatNumber(individualTotals.grossPay)}
                      </td>
                      <td className="p-2.5"></td>
                    </tr>
                    <tr className="bg-slate-900 text-white font-extrabold text-xs border-t border-slate-700">
                      <td colSpan={6} className="p-2.5 text-right uppercase tracking-wider text-amber-300">
                        LESS ADVANCE DEDUCTION:
                      </td>
                      <td colSpan={2} className="p-2.5 text-right text-amber-300 tabular-nums">
                        -₹{formatNumber(individualTotals.advance)}
                      </td>
                      <td className="p-2.5 text-right text-green-300 text-sm font-black tabular-nums">
                        ₹{formatNumber(individualTotals.totalPay)}
                      </td>
                      <td className="p-2.5 text-[10px] text-slate-400 font-semibold uppercase">Net Payout</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 3: CARDS GRID & SIDE-BY-SIDE COMPARE */}
      {viewMode === 'cards_grid' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
              <LayoutGrid className="w-4 h-4 text-blue-600" />
              <span>Showing {filteredTappers.length} Tappers Cards</span>
            </div>

            <div className="flex items-center space-x-3">
              {compareList.length > 0 && (
                <button
                  onClick={() => setShowCompareModal(true)}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold shadow-xs"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Compare Selected ({compareList.length})</span>
                </button>
              )}

              {/* Sort By Dropdown */}
              <div className="flex items-center space-x-1 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as any)}
                  className="bg-transparent font-bold text-slate-700 focus:outline-none pr-1 cursor-pointer"
                >
                  <option value="latex">Sort: Total Latex</option>
                  <option value="trees">Sort: Trees Count</option>
                  <option value="yieldRate">Sort: Yield Rate</option>
                  <option value="salary">Sort: Earnings</option>
                  <option value="days">Sort: Shifts Worked</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tappers Grid Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTappers.map((tapper, idx) => {
              const isSelectedForCompare = compareList.includes(tapper.tapper);

              return (
                <div
                  key={tapper.tapper}
                  onClick={() => {
                    setSelectedTapperName(tapper.tapper);
                    setViewMode('individual_table');
                  }}
                  className={`bg-white border ${
                    isSelectedForCompare ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200 hover:border-blue-500'
                  } rounded-xl p-4 shadow-sm transition-all cursor-pointer group flex flex-col justify-between text-slate-800 relative overflow-hidden`}
                >
                  <div>
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center space-x-2.5">
                        <div className={`w-9 h-9 rounded-lg ${idx < 3 ? 'bg-amber-50 text-amber-700 border border-amber-200 font-bold' : 'bg-slate-100 text-slate-600'} flex items-center justify-center text-xs`}>
                          {idx < 3 ? <Award className="w-4 h-4 text-amber-600" /> : `#${idx + 1}`}
                        </div>
                        <div>
                          <h3 className="text-sm font-black text-slate-900 group-hover:text-blue-600 transition-colors">
                            {tapper.tapper}
                          </h3>
                          <p className="text-[11px] text-slate-500 font-medium">
                            {tapper.daysWorked} Shifts • {tapper.sitesWorked.length} Sites
                          </p>
                        </div>
                      </div>

                      {/* Compare Checkbox Button */}
                      <button
                        onClick={e => toggleCompare(tapper.tapper, e)}
                        className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                          isSelectedForCompare
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {isSelectedForCompare ? 'Selected' : '+ Compare'}
                      </button>
                    </div>

                    {/* Key Metrics Row */}
                    <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 mb-3 text-center">
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold block uppercase">Latex</span>
                        <span className="text-xs font-bold text-emerald-700">{formatKg(tapper.totalLatexKg)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold block uppercase">Trees</span>
                        <span className="text-xs font-bold text-slate-800">{formatNumber(tapper.totalTrees)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold block uppercase">Avg/Day</span>
                        <span className="text-xs font-bold text-blue-600">{tapper.avgLatexPerDay} kg</span>
                      </div>
                    </div>

                    {/* Earnings info */}
                    <div className="space-y-1 text-xs text-slate-500 font-medium">
                      {getTapperAdvance(tapper.tapper) !== 0 && (
                        <div className="flex items-center justify-between text-[11px] text-amber-700">
                          <span>Advance Deducted:</span>
                          <span className="font-bold tabular-nums">-{formatCurrency(getTapperAdvance(tapper.tapper))}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span>Net Payout:</span>
                        <span className="font-extrabold text-blue-700 tabular-nums">
                          {formatCurrency(tapper.totalSalary + tapper.totalIncentive - getTapperAdvance(tapper.tapper))}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-blue-600 font-bold group-hover:translate-x-1 transition-transform">
                    <span>View Individual Ledger ({tapper.daysWorked} shifts)</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Compare Modal */}
      {showCompareModal && compareSummaries.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-slate-900">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center space-x-2">
                <Scale className="w-5 h-5 text-blue-400" />
                <h3 className="text-base font-bold uppercase tracking-wide">Side-by-Side Tapper Comparison</h3>
              </div>
              <button
                onClick={() => setShowCompareModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-x-auto overflow-y-auto bg-slate-50">
              <table className="w-full text-left text-xs border-collapse bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100">
                    <th className="p-3.5 text-slate-700 font-bold w-48 uppercase text-[10px]">Metric</th>
                    {compareSummaries.map(t => (
                      <th key={t.tapper} className="p-3.5 text-center text-blue-700 font-bold text-sm">
                        {t.tapper}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Total Latex Collected</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-bold text-emerald-700 text-sm">
                        {formatKg(t.totalLatexKg)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Total Trees Tapped</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-bold text-slate-900">
                        {formatNumber(t.totalTrees)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Shifts Worked</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-semibold">{t.daysWorked} days</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Avg Latex per Day</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-bold text-blue-600">
                        {t.avgLatexPerDay} kg/day
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Basic Salary + Incentive</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-semibold text-slate-800 tabular-nums">
                        {formatCurrency(t.totalSalary + t.totalIncentive)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Advance Deducted</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-bold text-amber-700 tabular-nums">
                        {formatCurrency(getTapperAdvance(t.tapper))}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Net Payout</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center font-bold text-blue-600 tabular-nums">
                        {formatCurrency(t.totalSalary + t.totalIncentive - getTapperAdvance(t.tapper))}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-600">Sites Covered</td>
                    {compareSummaries.map(t => (
                      <td key={t.tapper} className="p-3.5 text-center text-slate-700 font-semibold">
                        {t.sitesWorked.length} sites
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* PRINTABLE DOM SHEET FOR ALL TAPPERS WISE REPORT */}
      <div className="absolute top-0 left-0 -z-50 opacity-100 pointer-events-none w-[210mm] bg-white text-slate-900 p-8 space-y-4 font-sans text-xs min-h-[297mm]" id="all-tappers-pdf-sheet">
        {/* Official Header */}
        <div className="border-b-2 border-slate-900 pb-3 flex items-center justify-between">
          <div>
            <h1 className="text-base font-black text-slate-900 uppercase tracking-tight">G AND G RUBBERS ESTATE</h1>
            <p className="text-[10px] text-slate-600 font-bold uppercase tracking-wider">HARVEST YIELD INTELLIGENCE & PAYROLL STATEMENT</p>
          </div>
          <div className="text-right text-[10px] text-slate-600 font-mono space-y-0.5">
            <p className="font-bold text-slate-900 uppercase">OFFICIAL REPORT</p>
            <p>Scope: All Tappers Wise Report</p>
            <p>Date: {new Date().toLocaleDateString('en-IN')}</p>
          </div>
        </div>

        {/* Report Subtitle Banner */}
        <div className="bg-slate-900 text-white p-2.5 flex items-center justify-between font-bold text-xs uppercase tracking-wider">
          <span>ALL TAPPER WORK & PAYROLL SUMMARY STATEMENT</span>
          <span className="text-[10px] font-normal text-emerald-400">
            {startDate && endDate ? `${formatDDMMYY(startDate)} to ${formatDDMMYY(endDate)}` : 'All Dates'}
          </span>
        </div>

        {/* Overview Stats Bar */}
        <div className="grid grid-cols-5 gap-2 text-center text-[10px] bg-slate-50 p-2 border border-slate-300 font-semibold">
          <div>
            <span className="text-slate-500 block uppercase">Total Tappers</span>
            <strong className="text-slate-900 text-xs">{allTappersTotals.tapperCount}</strong>
          </div>
          <div>
            <span className="text-slate-500 block uppercase">Total Trees</span>
            <strong className="text-slate-900 text-xs">{formatNumber(allTappersTotals.totalTrees)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block uppercase">Latex Yield</span>
            <strong className="text-emerald-800 text-xs">{formatNumber(allTappersTotals.totalLatex, 1)} kg</strong>
          </div>
          <div>
            <span className="text-slate-500 block uppercase">Scrap Yield</span>
            <strong className="text-amber-800 text-xs">{formatNumber(allTappersTotals.totalScrap, 1)} kg</strong>
          </div>
          <div>
            <span className="text-slate-500 block uppercase">Grand Net Payout</span>
            <strong className="text-blue-900 text-xs">₹{formatNumber(allTappersTotals.totalPay)}</strong>
          </div>
        </div>

        {/* Summary Table */}
        <div className="border border-slate-900 overflow-hidden">
          <table className="w-full text-left text-[10px] border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white font-bold uppercase text-[9px] border-b border-slate-900">
                <th className="p-2 w-7 text-center border-r border-slate-800">#</th>
                <th className="p-2 border-r border-slate-800">Tapper Name</th>
                <th className="p-2 border-r border-slate-800">Assigned Sites</th>
                <th className="p-2 text-center border-r border-slate-800">Shifts</th>
                <th className="p-2 text-right border-r border-slate-800">Trees</th>
                <th className="p-2 text-right border-r border-slate-800">Latex (Kg)</th>
                <th className="p-2 text-right border-r border-slate-800">Scrap (Kg)</th>
                <th className="p-2 text-right border-r border-slate-800">Base Salary</th>
                <th className="p-2 text-right border-r border-slate-800">Incentive</th>
                <th className="p-2 text-right border-r border-slate-800">Advance</th>
                <th className="p-2 text-right">Net Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 text-slate-800">
              {filteredTappers.map((t, idx) => {
                const tapperAdvance = getTapperAdvance(t.tapper);
                const netPay = t.totalSalary + t.totalIncentive - tapperAdvance;
                return (
                  <tr key={t.tapper} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                    <td className="p-1.5 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                    <td className="p-1.5 font-bold text-slate-900 border-r border-slate-200">{t.tapper}</td>
                    <td className="p-1.5 text-slate-700 text-[9px] border-r border-slate-200">{t.sitesWorked.join(', ') || 'N/A'}</td>
                    <td className="p-1.5 text-center font-bold border-r border-slate-200">{t.daysWorked}</td>
                    <td className="p-1.5 text-right font-medium border-r border-slate-200">{formatNumber(t.totalTrees)}</td>
                    <td className="p-1.5 text-right font-bold text-emerald-800 border-r border-slate-200">{formatNumber(t.totalLatexKg, 1)} kg</td>
                    <td className="p-1.5 text-right font-semibold text-amber-800 border-r border-slate-200">{formatNumber(t.totalScrapKg, 1)} kg</td>
                    <td className="p-1.5 text-right font-medium border-r border-slate-200">₹{formatNumber(t.totalSalary)}</td>
                    <td className="p-1.5 text-right font-bold text-blue-700 border-r border-slate-200">₹{formatNumber(t.totalIncentive)}</td>
                    <td className="p-1.5 text-right font-bold text-amber-800 border-r border-slate-200">₹{formatNumber(tapperAdvance)}</td>
                    <td className="p-1.5 text-right font-extrabold text-emerald-900">₹{formatNumber(netPay)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-900 text-white font-extrabold text-[10px]">
                <td colSpan={3} className="p-2 text-right uppercase tracking-wider">ALL TAPPERS GRAND TOTAL:</td>
                <td className="p-2 text-center">{allTappersTotals.totalShifts}</td>
                <td className="p-2 text-right">{formatNumber(allTappersTotals.totalTrees)}</td>
                <td className="p-2 text-right text-emerald-400">{formatNumber(allTappersTotals.totalLatex, 1)} kg</td>
                <td className="p-2 text-right text-amber-400">{formatNumber(allTappersTotals.totalScrap, 1)} kg</td>
                <td className="p-2 text-right">₹{formatNumber(allTappersTotals.totalSalary)}</td>
                <td className="p-2 text-right text-blue-300">₹{formatNumber(allTappersTotals.totalIncentive)}</td>
                <td className="p-2 text-right text-amber-300">₹{formatNumber(allTappersTotals.totalAdvance)}</td>
                <td className="p-2 text-right text-green-300 text-xs">₹{formatNumber(allTappersTotals.totalPay)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Signatures */}
        <div className="mt-8 pt-6 border-t-2 border-slate-900 grid grid-cols-3 gap-6 text-center text-[10px] text-slate-700">
          <div>
            <div className="h-8 border-b border-slate-400 mb-1"></div>
            <p className="font-bold text-slate-900 uppercase">Supervisor Sign</p>
          </div>
          <div>
            <div className="h-8 border-b border-slate-400 mb-1"></div>
            <p className="font-bold text-slate-900 uppercase">Accounts Officer</p>
          </div>
          <div>
            <div className="h-8 border-b border-slate-400 mb-1"></div>
            <p className="font-bold text-slate-900 uppercase">Estate Manager</p>
          </div>
        </div>
      </div>

      {/* PRINTABLE DOM SHEET FOR INDIVIDUAL TAPPER REPORT */}
      {selectedTapperName !== 'ALL' && (
        <div className="absolute top-0 left-0 -z-50 opacity-100 pointer-events-none w-[210mm] bg-white text-slate-900 p-8 space-y-4 font-sans text-xs min-h-[297mm]" id="individual-tapper-pdf-sheet">
          <div className="border-b-2 border-slate-900 pb-3 flex items-center justify-between">
            <div>
              <h1 className="text-base font-black text-slate-900 uppercase tracking-tight">G AND G RUBBERS ESTATE</h1>
              <p className="text-[10px] text-slate-600 font-bold uppercase tracking-wider">INDIVIDUAL TAPPER PERFORMANCE STATEMENT</p>
            </div>
            <div className="text-right text-[10px] text-slate-600 font-mono space-y-0.5">
              <p className="font-bold text-slate-900 uppercase">PAYROLL LEDGER</p>
              <p>Tapper: {selectedTapperName}</p>
              <p>Date: {new Date().toLocaleDateString('en-IN')}</p>
            </div>
          </div>

          <div className="bg-slate-900 text-white p-2.5 flex items-center justify-between font-bold text-xs uppercase tracking-wider">
            <span>INDIVIDUAL TAPPER HARVEST LEDGER — {selectedTapperName.toUpperCase()}</span>
            <span className="text-[10px] font-normal text-emerald-400">
              {startDate && endDate ? `${formatDDMMYY(startDate)} to ${formatDDMMYY(endDate)}` : 'All Recorded Shifts'}
            </span>
          </div>

          <div className="grid grid-cols-6 gap-2 text-center text-[10px] bg-slate-50 p-2 border border-slate-300 font-semibold">
            <div>
              <span className="text-slate-500 block uppercase">Shifts Worked</span>
              <strong className="text-slate-900 text-xs">{individualTotals.shifts} Days</strong>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">Latex Yield</span>
              <strong className="text-emerald-800 text-xs">{formatNumber(individualTotals.latex, 1)} kg</strong>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">Basic Salary</span>
              <strong className="text-slate-900 text-xs">₹{formatNumber(individualTotals.salary)}</strong>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">Incentive</span>
              <strong className="text-blue-800 text-xs">₹{formatNumber(individualTotals.incentive)}</strong>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">Advance (-)</span>
              <strong className="text-amber-800 text-xs">₹{formatNumber(individualTotals.advance)}</strong>
            </div>
            <div>
              <span className="text-slate-500 block uppercase">Net Payout</span>
              <strong className="text-blue-900 text-xs">₹{formatNumber(individualTotals.totalPay)}</strong>
            </div>
          </div>

          <div className="border border-slate-900 overflow-hidden">
            <table className="w-full text-left text-[10px] border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white font-bold uppercase text-[9px] border-b border-slate-900">
                  <th className="p-2 w-7 text-center border-r border-slate-800">#</th>
                  <th className="p-2 border-r border-slate-800">Date</th>
                  <th className="p-2 border-r border-slate-800">Site // Block</th>
                  <th className="p-2 text-right border-r border-slate-800">Trees</th>
                  <th className="p-2 text-right border-r border-slate-800">Latex (Kg)</th>
                  <th className="p-2 text-right border-r border-slate-800">Scrap (Kg)</th>
                  <th className="p-2 text-right border-r border-slate-800">Salary</th>
                  <th className="p-2 text-right border-r border-slate-800">Incentive</th>
                  <th className="p-2 text-right border-r border-slate-800">Total Pay</th>
                  <th className="p-2">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 text-slate-800">
                {individualTapperRecords.map((r, idx) => {
                  const pay = (r.salary || 0) + (r.incentive || 0);
                  return (
                    <tr key={r.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="p-1.5 text-center font-bold text-slate-500 border-r border-slate-200">{idx + 1}</td>
                      <td className="p-1.5 font-bold border-r border-slate-200">{formatDDMMYY(r.isoDate || r.date)}</td>
                      <td className="p-1.5 font-bold text-slate-900 border-r border-slate-200">{r.siteBlock}</td>
                      <td className="p-1.5 text-right border-r border-slate-200">{r.noOfTrees}</td>
                      <td className="p-1.5 text-right font-bold text-emerald-800 border-r border-slate-200">{r.latex} kg</td>
                      <td className="p-1.5 text-right text-amber-800 border-r border-slate-200">{r.scrap || 0} kg</td>
                      <td className="p-1.5 text-right border-r border-slate-200">₹{r.salary || 0}</td>
                      <td className="p-1.5 text-right font-bold text-blue-700 border-r border-slate-200">₹{r.incentive || 0}</td>
                      <td className="p-1.5 text-right font-extrabold text-emerald-900 border-r border-slate-200">₹{pay}</td>
                      <td className="p-1.5 text-slate-600 text-[9px]">{r.remark || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-800 text-white font-bold text-[10px]">
                  <td colSpan={3} className="p-2 text-right uppercase tracking-wider">SHIFT GROSS TOTAL:</td>
                  <td className="p-2 text-right">{formatNumber(individualTotals.trees)}</td>
                  <td className="p-2 text-right text-emerald-400">{formatNumber(individualTotals.latex, 1)} kg</td>
                  <td className="p-2 text-right text-amber-400">{formatNumber(individualTotals.scrap, 1)} kg</td>
                  <td className="p-2 text-right">₹{formatNumber(individualTotals.salary)}</td>
                  <td className="p-2 text-right text-blue-300">₹{formatNumber(individualTotals.incentive)}</td>
                  <td className="p-2 text-right text-slate-200">₹{formatNumber(individualTotals.grossPay)}</td>
                  <td className="p-2"></td>
                </tr>
                <tr className="bg-slate-900 text-white font-extrabold text-[10px]">
                  <td colSpan={6} className="p-2 text-right uppercase tracking-wider text-amber-300">LESS ADVANCE DEDUCTION:</td>
                  <td colSpan={2} className="p-2 text-right text-amber-300">-₹{formatNumber(individualTotals.advance)}</td>
                  <td className="p-2 text-right text-green-300 text-xs">₹{formatNumber(individualTotals.totalPay)}</td>
                  <td className="p-2 text-[9px] text-slate-400 uppercase">Net Payout</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-8 pt-6 border-t-2 border-slate-900 grid grid-cols-3 gap-6 text-center text-[10px] text-slate-700">
            <div>
              <div className="h-8 border-b border-slate-400 mb-1"></div>
              <p className="font-bold text-slate-900 uppercase">Tapper Signature</p>
            </div>
            <div>
              <div className="h-8 border-b border-slate-400 mb-1"></div>
              <p className="font-bold text-slate-900 uppercase">Supervisor Verification</p>
            </div>
            <div>
              <div className="h-8 border-b border-slate-400 mb-1"></div>
              <p className="font-bold text-slate-900 uppercase">Accounts Approval</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

