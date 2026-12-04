import React, { useState, useMemo, useEffect } from 'react';
import { 
  TappingRecord, 
  PurchaseRecord, 
  JobWorkRecord 
} from '../types';
import { 
  fetchLivePurchaseRecords, 
  fetchLiveJobWorkRecords, 
  DEFAULT_PURCHASE_SHEET_URL, 
  DEFAULT_SHEET3_JOBWORK_URL 
} from '../utils/csvParser';
import { 
  formatCurrency, 
  formatNumber, 
  formatKg, 
  formatDDMMYY 
} from '../utils/dataProcessor';
import { printReportElement } from '../utils/pdfGenerator';
import { 
  FileText, 
  Calendar, 
  Search, 
  Printer, 
  Users, 
  Building2, 
  X, 
  FileSpreadsheet,
  BarChart3,
  UserCheck,
  Filter,
  CheckCircle2,
  ChevronRight
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Legend 
} from 'recharts';

import defaultPurchaseData from '../data/defaultPurchaseData.json';
import defaultJobWorkData from '../data/defaultJobWorkData.json';

interface ReportsViewProps {
  mainSheetRecords: TappingRecord[];
  purchaseRecords?: PurchaseRecord[];
  jobWorkRecords?: JobWorkRecord[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  mainSheetRecords,
  purchaseRecords: propPurchaseRecords,
  jobWorkRecords: propJobWorkRecords
}) => {
  // Active Report Sub-Tab
  const [activeReportTab, setActiveReportTab] = useState<'site_wise' | 'labour_salary'>('site_wise');

  // Sheet 2 & Sheet 3 State
  const [purchaseRecords, setPurchaseRecords] = useState<PurchaseRecord[]>(() => {
    if (propPurchaseRecords && propPurchaseRecords.length > 0) return propPurchaseRecords;
    try {
      const cachedPur = localStorage.getItem('cached_purchase_data');
      if (cachedPur) {
        const parsed = JSON.parse(cachedPur);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return (defaultPurchaseData as PurchaseRecord[]) || [];
  });
  const [jobWorkRecords, setJobWorkRecords] = useState<JobWorkRecord[]>(() => {
    if (propJobWorkRecords && propJobWorkRecords.length > 0) return propJobWorkRecords;
    try {
      const cachedJob = localStorage.getItem('cached_jobwork_data');
      if (cachedJob) {
        const parsed = JSON.parse(cachedJob);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return (defaultJobWorkData as JobWorkRecord[]) || [];
  });
  const [isLoadingSheets, setIsLoadingSheets] = useState<boolean>(false);

  // Sync with parent App state whenever live Sheet 2 / Sheet 3 data updates
  useEffect(() => {
    if (propPurchaseRecords && propPurchaseRecords.length > 0) {
      setPurchaseRecords(propPurchaseRecords);
    }
  }, [propPurchaseRecords]);

  useEffect(() => {
    if (propJobWorkRecords && propJobWorkRecords.length > 0) {
      setJobWorkRecords(propJobWorkRecords);
    }
  }, [propJobWorkRecords]);

  // 1. SITE-WISE REPORT FILTERS (Default to All Time so Sheet 1, 2 & 3 all load)
  const [siteStartDate, setSiteStartDate] = useState<string>('');
  const [siteEndDate, setSiteEndDate] = useState<string>('');
  const [siteDatePreset, setSiteDatePreset] = useState<string>('ALL');
  const [selectedSite, setSelectedSite] = useState<string>('ALL');
  const [siteSearch, setSiteSearch] = useState<string>('');

  // 2. LABOUR SALARY REPORT FILTERS (Default to All Time)
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [datePreset, setDatePreset] = useState<string>('ALL');
  const [selectedWorker, setSelectedWorker] = useState<string>('ALL');
  const [workerSearch, setWorkerSearch] = useState<string>('');

  // Selected Pay Slip Modal Worker State
  const [selectedPaySlipWorker, setSelectedPaySlipWorker] = useState<any>(null);

  // Ensure live Sheet 2 & Sheet 3 data are fetched if parent did not supply them
  useEffect(() => {
    let isMounted = true;
    async function loadAllSheetsData() {
      setIsLoadingSheets(true);
      try {
        const [purRes, jobRes] = await Promise.allSettled([
          fetchLivePurchaseRecords(DEFAULT_PURCHASE_SHEET_URL),
          fetchLiveJobWorkRecords(DEFAULT_SHEET3_JOBWORK_URL)
        ]);

        if (isMounted) {
          if (purRes.status === 'fulfilled' && purRes.value.data && purRes.value.data.length > 0) {
            setPurchaseRecords(purRes.value.data);
          }
          if (jobRes.status === 'fulfilled' && jobRes.value.data && jobRes.value.data.length > 0) {
            setJobWorkRecords(jobRes.value.data);
          }
        }
      } catch (err) {
        console.warn('Error loading multi-sheet data for Reports:', err);
      } finally {
        if (isMounted) setIsLoadingSheets(false);
      }
    }
    loadAllSheetsData();
    return () => { isMounted = false; };
  }, []);

  // Compute dynamic latest date across all 3 sheets for presets
  const latestDatasetDate = useMemo(() => {
    let maxIso = '';
    const checkIso = (iso?: string) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const month = Number(iso.slice(5, 7));
      const day = Number(iso.slice(8, 10));
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && iso > maxIso) {
        maxIso = iso;
      }
    };
    mainSheetRecords.forEach(r => checkIso(r.isoDate));
    purchaseRecords.forEach(p => checkIso(p.isoDate));
    jobWorkRecords.forEach(j => checkIso(j.isoDate));
    if (maxIso) {
      const [y, m, d] = maxIso.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [mainSheetRecords, purchaseRecords, jobWorkRecords]);

  const toLocalIso = (dt: Date) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Presets helper for Site Wise Report
  const handleApplySitePreset = (preset: 'THIS_MONTH' | 'LAST_30' | 'LAST_90' | 'ALL') => {
    setSiteDatePreset(preset);
    if (preset === 'ALL') {
      setSiteStartDate('');
      setSiteEndDate('');
      return;
    }
    const anchor = new Date(latestDatasetDate);
    let start = new Date(anchor);
    if (preset === 'THIS_MONTH') {
      start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    } else if (preset === 'LAST_30') {
      start.setDate(anchor.getDate() - 30);
    } else if (preset === 'LAST_90') {
      start.setDate(anchor.getDate() - 90);
    }
    setSiteStartDate(toLocalIso(start));
    setSiteEndDate(toLocalIso(anchor));
  };

  // Presets helper for Labour Salary Report
  const handleApplyWorkerPreset = (preset: 'THIS_MONTH' | 'LAST_30' | 'LAST_90' | 'ALL') => {
    setDatePreset(preset);
    if (preset === 'ALL') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const anchor = new Date(latestDatasetDate);
    let start = new Date(anchor);
    if (preset === 'THIS_MONTH') {
      start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    } else if (preset === 'LAST_30') {
      start.setDate(anchor.getDate() - 30);
    } else if (preset === 'LAST_90') {
      start.setDate(anchor.getDate() - 90);
    }
    setStartDate(toLocalIso(start));
    setEndDate(toLocalIso(anchor));
  };

  // =========================================================
  // EXTRACT ALL UNIQUE SITES FROM ALL 3 SHEETS
  // =========================================================
  const allSiteOptions = useMemo(() => {
    const set = new Set<string>();
    mainSheetRecords.forEach(r => { if (r.siteBlock) set.add(r.siteBlock.trim()); });
    purchaseRecords.forEach(p => { if (p.site) set.add(p.site.trim()); });
    jobWorkRecords.forEach(j => { if (j.site) set.add(j.site.trim()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mainSheetRecords, purchaseRecords, jobWorkRecords]);

  // =========================================================
  // EXTRACT ALL UNIQUE EMPLOYEES/WORKERS FROM SHEETS 1 & 3
  // =========================================================
  const allWorkerOptions = useMemo(() => {
    const set = new Set<string>();
    mainSheetRecords.forEach(r => { if (r.tapper) set.add(r.tapper.trim()); });
    jobWorkRecords.forEach(j => { if (j.worker) set.add(j.worker.trim()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mainSheetRecords, jobWorkRecords]);

  // =========================================================
  // 1. SITE-WISE REPORT AGGREGATION (WITH DATE RANGE & SITE FILTER)
  // =========================================================
  const siteFilteredSheet1 = useMemo(() => {
    return mainSheetRecords.filter(r => {
      if (!siteStartDate && !siteEndDate) return true;
      const d = r.isoDate;
      if (!d) return true;
      if (siteStartDate && d < siteStartDate) return false;
      if (siteEndDate && d > siteEndDate) return false;
      return true;
    });
  }, [mainSheetRecords, siteStartDate, siteEndDate]);

  const siteFilteredSheet2 = useMemo(() => {
    return purchaseRecords.filter(p => {
      if (!siteStartDate && !siteEndDate) return true;
      const d = p.isoDate;
      if (!d) return true;
      if (siteStartDate && d < siteStartDate) return false;
      if (siteEndDate && d > siteEndDate) return false;
      return true;
    });
  }, [purchaseRecords, siteStartDate, siteEndDate]);

  const siteFilteredSheet3 = useMemo(() => {
    return jobWorkRecords.filter(j => {
      if (!siteStartDate && !siteEndDate) return true;
      const d = j.isoDate;
      if (!d) return true;
      if (siteStartDate && d < siteStartDate) return false;
      if (siteEndDate && d > siteEndDate) return false;
      return true;
    });
  }, [jobWorkRecords, siteStartDate, siteEndDate]);

  const siteWiseCombinedData = useMemo(() => {
    const siteMap = new Map<string, {
      siteName: string;
      tappingEntriesCount: number;
      tappingLatexKg: number;
      tappingScrapKg: number;
      tappingTrees: number;
      tapperSalaryExpense: number;
      tappingProductionValue: number;
      purchaseCount: number;
      purchaseBarrels: number;
      purchaseWetWeight: number;
      purchaseDryWeight: number;
      purchaseDrcSum: number;
      purchaseAmount: number;
      jobWorkCount: number;
      jobWorkUnits: number;
      jobWorkLaborCost: number;
      jobWorkMaterialCost: number;
      jobWorkTotalAmount: number;
    }>();

    const getOrCreate = (rawName: string) => {
      const cleanName = (rawName || 'Unspecified Site').trim() || 'Unspecified Site';
      if (!siteMap.has(cleanName)) {
        siteMap.set(cleanName, {
          siteName: cleanName,
          tappingEntriesCount: 0,
          tappingLatexKg: 0,
          tappingScrapKg: 0,
          tappingTrees: 0,
          tapperSalaryExpense: 0,
          tappingProductionValue: 0,
          purchaseCount: 0,
          purchaseBarrels: 0,
          purchaseWetWeight: 0,
          purchaseDryWeight: 0,
          purchaseDrcSum: 0,
          purchaseAmount: 0,
          jobWorkCount: 0,
          jobWorkUnits: 0,
          jobWorkLaborCost: 0,
          jobWorkMaterialCost: 0,
          jobWorkTotalAmount: 0,
        });
      }
      return siteMap.get(cleanName)!;
    };

    // Aggregate Sheet 1
    siteFilteredSheet1.forEach((r) => {
      const item = getOrCreate(r.siteBlock);
      item.tappingEntriesCount += 1;
      item.tappingLatexKg += (r.latex || 0);
      item.tappingScrapKg += (r.scrap || 0);
      item.tappingTrees += (r.noOfTrees || 0);
      item.tapperSalaryExpense += (r.salary || 0) + (r.incentive || 0);
      item.tappingProductionValue += (r.latex || 0) * 180;
    });

    // Aggregate Sheet 2
    siteFilteredSheet2.forEach((p) => {
      const item = getOrCreate(p.site);
      item.purchaseCount += 1;
      item.purchaseBarrels += (p.noOfBarrels || 0);
      item.purchaseWetWeight += (p.wetWeight || 0);
      item.purchaseDryWeight += (p.dryWeight || 0);
      item.purchaseDrcSum += (p.drc || 0);
      item.purchaseAmount += (p.amount || 0);
    });

    // Aggregate Sheet 3
    siteFilteredSheet3.forEach((j) => {
      const item = getOrCreate(j.site);
      item.jobWorkCount += 1;
      item.jobWorkUnits += (j.unitsDone || 0);
      item.jobWorkLaborCost += (j.laborCost || 0);
      item.jobWorkMaterialCost += (j.materialCost || 0);
      item.jobWorkTotalAmount += (j.totalAmount || 0);
    });

    return Array.from(siteMap.values())
      .map(s => {
        const avgDrc = s.purchaseWetWeight > 0 
          ? (s.purchaseDryWeight / s.purchaseWetWeight) * 100 
          : (s.purchaseCount > 0 ? s.purchaseDrcSum / s.purchaseCount : 0);
        // Requirement 1: Total site expense = salary + job work
        const totalExpenses = s.tapperSalaryExpense + s.jobWorkTotalAmount;
        return {
          ...s,
          avgDrc,
          totalExpenses
        };
      })
      .sort((a, b) => b.totalExpenses - a.totalExpenses);
  }, [siteFilteredSheet1, siteFilteredSheet2, siteFilteredSheet3]);

  // Filtered Site Wise Data (by selectedSite dropdown & siteSearch text)
  const filteredSiteWiseData = useMemo(() => {
    return siteWiseCombinedData.filter(s => {
      if (selectedSite !== 'ALL' && s.siteName.trim().toUpperCase() !== selectedSite.trim().toUpperCase()) return false;
      if (siteSearch.trim()) {
        const q = siteSearch.toLowerCase();
        if (!s.siteName.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [siteWiseCombinedData, selectedSite, siteSearch]);

  // Site Level Overall Totals
  const siteTotals = useMemo(() => {
    return filteredSiteWiseData.reduce((acc, curr) => {
      acc.totalTrees += curr.tappingTrees;
      acc.totalLatex += curr.tappingLatexKg;
      acc.totalScrap += curr.tappingScrapKg;
      acc.totalTapperSalary += curr.tapperSalaryExpense;
      acc.totalPurchaseBarrels += curr.purchaseBarrels;
      acc.totalPurchaseWetWeight += curr.purchaseWetWeight;
      acc.totalPurchaseDryWeight += curr.purchaseDryWeight;
      acc.totalPurchases += curr.purchaseAmount;
      acc.totalJobWorkUnits += curr.jobWorkUnits;
      acc.totalJobWorkLaborCost += curr.jobWorkLaborCost;
      acc.totalJobWorkMaterialCost += curr.jobWorkMaterialCost;
      acc.totalJobWorks += curr.jobWorkTotalAmount;
      acc.totalExpenses += curr.totalExpenses;
      return acc;
    }, {
      totalTrees: 0,
      totalLatex: 0,
      totalScrap: 0,
      totalTapperSalary: 0,
      totalPurchaseBarrels: 0,
      totalPurchaseWetWeight: 0,
      totalPurchaseDryWeight: 0,
      totalPurchases: 0,
      totalJobWorkUnits: 0,
      totalJobWorkLaborCost: 0,
      totalJobWorkMaterialCost: 0,
      totalJobWorks: 0,
      totalExpenses: 0
    });
  }, [filteredSiteWiseData]);

  const overallAvgDrc = siteTotals.totalPurchaseWetWeight > 0
    ? (siteTotals.totalPurchaseDryWeight / siteTotals.totalPurchaseWetWeight) * 100
    : 0;

  // Itemized Detailed Records for Sheet 1 (Tapping), Sheet 2 (Purchases), Sheet 3 (Job Works)
  const detailedSheet1ForSite = useMemo(() => {
    return siteFilteredSheet1.filter(r => {
      if (selectedSite !== 'ALL' && (r.siteBlock || '').trim().toUpperCase() !== selectedSite.trim().toUpperCase()) return false;
      if (siteSearch.trim()) {
        const q = siteSearch.toLowerCase();
        if (!(r.siteBlock || '').toLowerCase().includes(q) && !(r.tapper || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [siteFilteredSheet1, selectedSite, siteSearch]);

  const detailedSheet2ForSite = useMemo(() => {
    return siteFilteredSheet2.filter(p => {
      if (selectedSite !== 'ALL' && (p.site || '').trim().toUpperCase() !== selectedSite.trim().toUpperCase()) return false;
      if (siteSearch.trim()) {
        const q = siteSearch.toLowerCase();
        if (!(p.site || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [siteFilteredSheet2, selectedSite, siteSearch]);

  const detailedSheet3ForSite = useMemo(() => {
    return siteFilteredSheet3.filter(j => {
      if (selectedSite !== 'ALL' && (j.site || '').trim().toUpperCase() !== selectedSite.trim().toUpperCase()) return false;
      if (siteSearch.trim()) {
        const q = siteSearch.toLowerCase();
        if (!(j.site || '').toLowerCase().includes(q) && !(j.worker || '').toLowerCase().includes(q) && !(j.jobType || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [siteFilteredSheet3, selectedSite, siteSearch]);

  const detailedSheet1Totals = useMemo(() => {
    return detailedSheet1ForSite.reduce((acc, r) => {
      acc.trees += (r.noOfTrees || 0);
      acc.latex += (r.latex || 0);
      acc.scrap += (r.scrap || 0);
      acc.salary += (r.salary || 0);
      acc.incentive += (r.incentive || 0);
      acc.totalSalary += (r.salary || 0) + (r.incentive || 0);
      return acc;
    }, { trees: 0, latex: 0, scrap: 0, salary: 0, incentive: 0, totalSalary: 0 });
  }, [detailedSheet1ForSite]);

  const detailedSheet2Totals = useMemo(() => {
    return detailedSheet2ForSite.reduce((acc, p) => {
      acc.barrels += (p.noOfBarrels || 0);
      acc.wetWeight += (p.wetWeight || 0);
      acc.dryWeight += (p.dryWeight || 0);
      acc.amount += (p.amount || 0);
      return acc;
    }, { barrels: 0, wetWeight: 0, dryWeight: 0, amount: 0 });
  }, [detailedSheet2ForSite]);

  const detailedSheet3Totals = useMemo(() => {
    return detailedSheet3ForSite.reduce((acc, j) => {
      acc.units += (j.unitsDone || 0);
      acc.laborCost += (j.laborCost || 0);
      acc.materialCost += (j.materialCost || 0);
      acc.totalAmount += (j.totalAmount || 0);
      return acc;
    }, { units: 0, laborCost: 0, materialCost: 0, totalAmount: 0 });
  }, [detailedSheet3ForSite]);

  // =========================================================
  // 2. LABOUR SALARY REPORT AGGREGATION (WITH DATE RANGE & EMPLOYEE SELECT)
  // =========================================================
  const filteredTappingByDate = useMemo(() => {
    return mainSheetRecords.filter(r => {
      if (!startDate && !endDate) return true;
      const d = r.isoDate;
      if (!d) return true;
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
  }, [mainSheetRecords, startDate, endDate]);

  const filteredJobWorkByDate = useMemo(() => {
    return jobWorkRecords.filter(j => {
      if (!startDate && !endDate) return true;
      const d = j.isoDate;
      if (!d) return true;
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
  }, [jobWorkRecords, startDate, endDate]);

  // Worker Wise Compensation Mapping
  const workerSalaryData = useMemo(() => {
    const workerMap = new Map<string, {
      workerName: string;
      roles: Set<string>;
      sites: Set<string>;
      tappingDays: number;
      jobWorkDays: number;
      tappingOutputKg: number;
      jobWorkUnits: number;
      tappingBaseSalary: number;
      tappingIncentive: number;
      tappingSalary: number;
      jobWorkSalary: number;
      tappingEntries: TappingRecord[];
      jobWorkEntries: JobWorkRecord[];
    }>();

    const getOrCreateWorker = (name: string) => {
      const clean = (name || 'Unassigned Worker').trim() || 'Unassigned Worker';
      if (!workerMap.has(clean)) {
        workerMap.set(clean, {
          workerName: clean,
          roles: new Set<string>(),
          sites: new Set<string>(),
          tappingDays: 0,
          jobWorkDays: 0,
          tappingOutputKg: 0,
          jobWorkUnits: 0,
          tappingBaseSalary: 0,
          tappingIncentive: 0,
          tappingSalary: 0,
          jobWorkSalary: 0,
          tappingEntries: [],
          jobWorkEntries: []
        });
      }
      return workerMap.get(clean)!;
    };

    // Add Tapping Records in date range
    filteredTappingByDate.forEach((r) => {
      const w = getOrCreateWorker(r.tapper);
      w.roles.add('Rubber Tapper');
      if (r.siteBlock) w.sites.add(r.siteBlock);
      w.tappingDays += 1;
      w.tappingOutputKg += (r.latex || 0);
      const sal = (r.salary || 0);
      const inc = (r.incentive || 0);
      w.tappingBaseSalary += sal;
      w.tappingIncentive += inc;
      w.tappingSalary += sal + inc;
      w.tappingEntries.push(r);
    });

    // Add Job Work Records in date range
    filteredJobWorkByDate.forEach((j) => {
      const w = getOrCreateWorker(j.worker);
      w.roles.add(`Job Worker (${j.jobType || 'General'})`);
      if (j.site) w.sites.add(j.site);
      w.jobWorkDays += 1;
      w.jobWorkUnits += (j.unitsDone || 0);
      w.jobWorkSalary += (j.laborCost || 0);
      w.jobWorkEntries.push(j);
    });

    return Array.from(workerMap.values())
      .map(w => {
        const totalSalary = w.tappingSalary + w.jobWorkSalary;
        return {
          ...w,
          rolesList: Array.from(w.roles),
          sitesList: Array.from(w.sites),
          totalSalary
        };
      })
      .sort((a, b) => b.totalSalary - a.totalSalary);
  }, [filteredTappingByDate, filteredJobWorkByDate]);

  // Filtered Worker Salary Data (by selectedWorker dropdown & workerSearch text)
  const filteredWorkerSalaryData = useMemo(() => {
    return workerSalaryData.filter(w => {
      if (selectedWorker !== 'ALL' && w.workerName !== selectedWorker) return false;
      if (workerSearch.trim()) {
        const q = workerSearch.toLowerCase();
        if (!w.workerName.toLowerCase().includes(q) && !w.sitesList.some(s => s.toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });
  }, [workerSalaryData, selectedWorker, workerSearch]);

  // Single Worker Spotlight Data if an employee is selected
  const singleWorkerSpotlight = useMemo(() => {
    if (selectedWorker === 'ALL') return null;
    return workerSalaryData.find(w => w.workerName === selectedWorker) || null;
  }, [workerSalaryData, selectedWorker]);

  // Salary KPI Totals
  const salaryTotals = useMemo(() => {
    return filteredWorkerSalaryData.reduce((acc, curr) => {
      acc.totalPaid += curr.totalSalary;
      acc.tappingBasePaid += curr.tappingBaseSalary;
      acc.tappingIncentivePaid += curr.tappingIncentive;
      acc.tappingPaid += curr.tappingSalary;
      acc.jobWorkPaid += curr.jobWorkSalary;
      acc.totalWorkers += 1;
      return acc;
    }, {
      totalPaid: 0,
      tappingBasePaid: 0,
      tappingIncentivePaid: 0,
      tappingPaid: 0,
      jobWorkPaid: 0,
      totalWorkers: 0
    });
  }, [filteredWorkerSalaryData]);

  // Print Salary Slip Handler
  const handlePrintSalarySlip = () => {
    printReportElement('salary-slip-modal-container', `Labour_Salary_Slip_${selectedPaySlipWorker?.workerName.replace(/[^a-zA-Z0-9]/g, '_') || 'Worker'}`);
  };

  // Print Site Consolidated Report Handler
  const handlePrintSiteReport = () => {
    printReportElement('site-consolidated-report-container', `Site_Consolidated_Financial_Statement_${selectedSite}_${siteStartDate || 'Start'}_to_${siteEndDate || 'End'}`, 'landscape');
  };

  // Print Labour Salary Report Handler
  const handlePrintLabourSalaryReport = () => {
    printReportElement('labour-salary-report-container', `Labour_Salary_Payout_Statement_${selectedWorker === 'ALL' ? 'All_Workers' : selectedWorker.replace(/[^a-zA-Z0-9]/g, '_')}_${startDate || 'Start'}_to_${endDate || 'End'}`);
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 rounded-2xl p-6 text-white shadow-xl border border-indigo-500/20 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold mb-2 border border-blue-500/30">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Unified Enterprise Report Center
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Executive Management Reports
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-2xl">
              Site-wise Financial Statements and Employee Labour Salary Reports with custom Site & Worker selection and Date Range filtering.
            </p>
          </div>

          {/* Sub-Tab Toggle */}
          <div className="flex items-center bg-slate-950/80 p-1 rounded-xl border border-slate-800 shadow-inner">
            <button
              onClick={() => setActiveReportTab('site_wise')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeReportTab === 'site_wise'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Building2 className="w-4 h-4 text-blue-300" />
              <span>Site Wise Consolidated Report</span>
            </button>

            <button
              onClick={() => setActiveReportTab('labour_salary')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeReportTab === 'labour_salary'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4 text-emerald-300" />
              <span>Labour Salary Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 1. SITE-WISE CONSOLIDATED REPORT VIEW                     */}
      {/* ========================================================= */}
      {activeReportTab === 'site_wise' && (
        <div className="space-y-6">
          {/* Site Filter & Date Range Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Site-Wise Report Controls & Date Range
                </h3>
                <p className="text-xs text-slate-500">Select a specific site from the list and apply custom date range filtering</p>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400 font-medium text-[11px] mr-1">Presets:</span>
                <button
                  onClick={() => handleApplySitePreset('THIS_MONTH')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    siteDatePreset === 'THIS_MONTH' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  This Month
                </button>
                <button
                  onClick={() => handleApplySitePreset('LAST_30')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    siteDatePreset === 'LAST_30' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Last 30 Days
                </button>
                <button
                  onClick={() => handleApplySitePreset('LAST_90')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    siteDatePreset === 'LAST_90' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Last 90 Days
                </button>
                <button
                  onClick={() => handleApplySitePreset('ALL')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    siteDatePreset === 'ALL' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All Time
                </button>
                <button
                  onClick={handlePrintSiteReport}
                  className="ml-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-all no-print"
                  title="Print Site Consolidated Statement"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Report</span>
                </button>
              </div>
            </div>

            {/* Controls Row: Site Dropdown + Date Range Inputs + Search */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
              {/* Site Select Dropdown */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  Select Site:
                </label>
                <select
                  value={selectedSite}
                  onChange={(e) => setSelectedSite(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="ALL">All Sites (Consolidated View)</option>
                  {allSiteOptions.map((site, idx) => (
                    <option key={idx} value={site}>
                      {site}
                    </option>
                  ))}
                </select>
              </div>

              {/* From Date */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  From Date:
                </label>
                <input
                  type="date"
                  value={siteStartDate}
                  onChange={(e) => { setSiteStartDate(e.target.value); setSiteDatePreset('CUSTOM'); }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* To Date */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  To Date:
                </label>
                <input
                  type="date"
                  value={siteEndDate}
                  onChange={(e) => { setSiteEndDate(e.target.value); setSiteDatePreset('CUSTOM'); }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Site Name Search Input */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Search className="w-3.5 h-3.5 text-slate-500" />
                  Search Text:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Search site name..."
                    value={siteSearch}
                    onChange={(e) => setSiteSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>

            {/* Active Filter Badges */}
            {(selectedSite !== 'ALL' || siteStartDate || siteEndDate || siteSearch) && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-400 font-bold text-[11px]">Active Filters:</span>
                {selectedSite !== 'ALL' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                    Site: {selectedSite}
                    <X className="w-3 h-3 cursor-pointer hover:text-blue-900" onClick={() => setSelectedSite('ALL')} />
                  </span>
                )}
                {(siteStartDate || siteEndDate) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold">
                    Range: {siteStartDate || 'Start'} to {siteEndDate || 'End'}
                    <X className="w-3 h-3 cursor-pointer hover:text-indigo-900" onClick={() => handleApplySitePreset('ALL')} />
                  </span>
                )}
                {siteSearch && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 font-bold">
                    Query: "{siteSearch}"
                    <X className="w-3 h-3 cursor-pointer hover:text-slate-900" onClick={() => setSiteSearch('')} />
                  </span>
                )}
                <button
                  onClick={() => {
                    setSelectedSite('ALL');
                    setSiteSearch('');
                    handleApplySitePreset('ALL');
                  }}
                  className="text-xs text-rose-600 hover:underline font-bold ml-auto"
                >
                  Reset All Filters
                </button>
              </div>
            )}
          </div>

          {/* Executive KPI Summary Grid for Sites */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Tapper Total Salary</p>
              <p className="text-2xl font-black text-blue-700">{formatCurrency(siteTotals.totalTapperSalary)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Sheet 1 (Salary + Incentive)</p>
            </div>

            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Sheet 2 Material Purchases</p>
              <p className="text-2xl font-black text-rose-600">{formatCurrency(siteTotals.totalPurchases)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Wet: {formatKg(siteTotals.totalPurchaseWetWeight)} | Dry: {formatKg(siteTotals.totalPurchaseDryWeight)}</p>
            </div>

            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Sheet 3 Job Work Expenses</p>
              <p className="text-2xl font-black text-amber-600">{formatCurrency(siteTotals.totalJobWorks)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Labour & Maintenance</p>
            </div>

            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Site Expenses</p>
              <p className="text-2xl font-black text-slate-900">{formatCurrency(siteTotals.totalExpenses)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Tapper Salary + Sheet 3 Job Work</p>
            </div>
          </div>

          {/* Visual Chart: Site Expenses Breakdown */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  Site Expense Breakdown Chart ({selectedSite === 'ALL' ? 'All Sites' : selectedSite})
                </h3>
                <p className="text-xs text-slate-500">Comparing Tapper Total Salary (Salary + Incentive), Material Purchases (Sheet 2), and Job Works (Sheet 3)</p>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={filteredSiteWiseData.slice(0, 10)} margin={{ top: 10, right: 10, left: 10, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="siteName" tick={{ fontSize: 11, fill: '#64748b' }} angle={-15} textAnchor="end" interval={0} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip 
                    formatter={(val: any) => [formatCurrency(Number(val)), '']}
                    contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  <Bar dataKey="tapperSalaryExpense" name="Tapper Salary (Sheet 1)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="purchaseAmount" name="Purchases (Sheet 2)" fill="#ef4444" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="jobWorkTotalAmount" name="Job Works (Sheet 3)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Site Wise Detailed Master Table Container for Print */}
          <div id="site-consolidated-report-container" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden p-5 space-y-6">
            
            {/* Printed Header & Controls Filter Info Banner - Simple Format */}
            <div className="bg-slate-50 border border-slate-300 p-5 rounded-xl space-y-3 text-slate-800 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-300 pb-3">
                <div>
                  <div className="text-[11px] font-black tracking-widest text-slate-600 uppercase">G & G RUBBERS ESTATE</div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight uppercase">
                    SITE-WISE CONSOLIDATED FINANCIAL & OPERATIONAL STATEMENT
                  </h2>
                </div>
                <div className="text-left md:text-right text-xs text-slate-600">
                  <p className="font-bold text-slate-800">Generated: {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} at {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</p>
                  <p className="text-[11px] text-slate-500 font-medium">Official Consolidated A4 Statement</p>
                </div>
              </div>

              {/* Filter Controls & Date Range Metadata Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs bg-white p-3 rounded-lg border border-slate-200 shadow-inner">
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Selected Site Filter</p>
                  <p className="font-extrabold text-blue-700 text-sm">{selectedSite === 'ALL' ? 'ALL SITES (Consolidated)' : selectedSite}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Date Range Period</p>
                  <p className="font-bold text-emerald-700">{siteStartDate || 'Start'} to {siteEndDate || 'End'}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Filter Preset / Search</p>
                  <p className="font-semibold text-slate-800">
                    {siteDatePreset === 'THIS_MONTH' ? 'This Month' : siteDatePreset === 'LAST_30' ? 'Last 30 Days' : siteDatePreset === 'LAST_90' ? 'Last 90 Days' : siteDatePreset === 'ALL' ? 'All Time' : 'Custom Dates'}
                    {siteSearch ? ` | "${siteSearch}"` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Total Sites Evaluated</p>
                  <p className="font-bold text-slate-900">{filteredSiteWiseData.length} Site(s)</p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                <p className="italic font-medium">* Formula: Total Site Expenses = Tapper Total Salary (Salary + Incentive) + Sheet 3 Job Work Expenses.</p>
                <button
                  onClick={handlePrintSiteReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-colors no-print self-start sm:self-auto shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Full Statement</span>
                </button>
              </div>
            </div>

            {/* Consolidated Site Financial Master Table - All Data Included */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Master Consolidated Site Financial Summary
                </h4>
                <span className="text-xs font-medium text-slate-500">
                  {filteredSiteWiseData.length} site(s) evaluated across Sheet 1, Sheet 2 & Sheet 3
                </span>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700 border-collapse">
                  <thead className="bg-slate-800 text-white font-bold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-2.5 border-r border-slate-700">Site Name</th>
                      
                      {/* Sheet 1 Operational Data */}
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-blue-200">Sheet 1 Trees</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-blue-200">Sheet 1 Latex (Kg)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-blue-200">Sheet 1 Scrap (Kg)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-blue-200 bg-blue-900/60">
                        Tapper Salary (₹)<br/>
                        <span className="text-[9px] font-normal normal-case text-blue-300">(Salary + Incentive)</span>
                      </th>

                      {/* Sheet 2 Material & Purchase Data */}
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-purple-200">Sheet 2 Barrels</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-purple-200">Wet Wt (Kg)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-purple-200">DRC (%)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-purple-200">Dry Wt (Kg)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-rose-200 bg-rose-950/60">Sheet 2 Purchases (₹)</th>

                      {/* Sheet 3 Job Work Data */}
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-amber-200">Job Units</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-amber-200">Labor Cost (₹)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-amber-200">Material Cost (₹)</th>
                      <th className="py-3 px-2.5 text-right border-r border-slate-700 text-amber-200 bg-amber-950/60">Sheet 3 Job Works (₹)</th>

                      {/* Total Net Expenses */}
                      <th className="py-3 px-2.5 text-right bg-emerald-900 text-emerald-100 font-extrabold">
                        Total Site Expenses (₹)<br/>
                        <span className="text-[9px] font-normal normal-case text-emerald-200">(Salary + Job Work)</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSiteWiseData.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="py-8 text-center text-slate-400 font-medium">
                          No site records match the selected site filter or date range.
                        </td>
                      </tr>
                    ) : (
                      filteredSiteWiseData.map((s, idx) => (
                        <tr key={idx} className="hover:bg-blue-50/40 transition-colors">
                          <td className="py-2.5 px-2.5 font-bold text-slate-900 whitespace-nowrap border-r border-slate-100 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            {s.siteName}
                          </td>

                          {/* Sheet 1 */}
                          <td className="py-2.5 px-2.5 text-right font-medium text-slate-700 border-r border-slate-100">{s.tappingTrees > 0 ? formatNumber(s.tappingTrees) : '-'}</td>
                          <td className="py-2.5 px-2.5 text-right font-semibold text-slate-900 border-r border-slate-100">{s.tappingLatexKg > 0 ? formatKg(s.tappingLatexKg) : '-'}</td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-slate-600 border-r border-slate-100">{s.tappingScrapKg > 0 ? formatKg(s.tappingScrapKg) : '-'}</td>
                          <td className="py-2.5 px-2.5 text-right font-bold text-blue-900 bg-blue-50/40 border-r border-slate-100">{formatCurrency(s.tapperSalaryExpense)}</td>

                          {/* Sheet 2 */}
                          <td className="py-2.5 px-2.5 text-right font-medium text-purple-900 border-r border-slate-100 whitespace-nowrap">
                            {s.purchaseBarrels > 0 ? `${s.purchaseBarrels} Bbls` : '-'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-purple-900 border-r border-slate-100 whitespace-nowrap">
                            {s.purchaseWetWeight > 0 ? formatKg(s.purchaseWetWeight) : '-'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-purple-900 border-r border-slate-100 whitespace-nowrap">
                            {s.avgDrc > 0 ? `${s.avgDrc.toFixed(1)}%` : '-'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-purple-900 border-r border-slate-100 whitespace-nowrap">
                            {s.purchaseDryWeight > 0 ? formatKg(s.purchaseDryWeight) : '-'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-bold text-rose-700 bg-rose-50/30 border-r border-slate-100">{formatCurrency(s.purchaseAmount)}</td>

                          {/* Sheet 3 */}
                          <td className="py-2.5 px-2.5 text-right font-medium text-amber-900 border-r border-slate-100">{s.jobWorkUnits > 0 ? formatNumber(s.jobWorkUnits) : '-'}</td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-amber-900 border-r border-slate-100">{s.jobWorkLaborCost > 0 ? formatCurrency(s.jobWorkLaborCost) : '-'}</td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-amber-900 border-r border-slate-100">{s.jobWorkMaterialCost > 0 ? formatCurrency(s.jobWorkMaterialCost) : '-'}</td>
                          <td className="py-2.5 px-2.5 text-right font-bold text-amber-900 bg-amber-50/40 border-r border-slate-100">{formatCurrency(s.jobWorkTotalAmount)}</td>

                          {/* Total Site Expenses */}
                          <td className="py-2.5 px-2.5 text-right font-black text-slate-900 bg-emerald-50/70">{formatCurrency(s.totalExpenses)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-900 text-white font-bold text-xs border-t-2 border-slate-700">
                    <tr>
                      <td className="py-3 px-2.5 uppercase text-slate-300 border-r border-slate-700">Total Consolidated Summary:</td>
                      <td className="py-3 px-2.5 text-right text-blue-300 border-r border-slate-700">{siteTotals.totalTrees > 0 ? formatNumber(siteTotals.totalTrees) : '-'}</td>
                      <td className="py-3 px-2.5 text-right text-emerald-400 border-r border-slate-700">{formatKg(siteTotals.totalLatex)}</td>
                      <td className="py-3 px-2.5 text-right text-slate-300 border-r border-slate-700">{formatKg(siteTotals.totalScrap)}</td>
                      <td className="py-3 px-2.5 text-right text-blue-300 border-r border-slate-700 font-black">{formatCurrency(siteTotals.totalTapperSalary)}</td>
                      <td className="py-3 px-2.5 text-right text-purple-300 border-r border-slate-700 whitespace-nowrap">
                        {siteTotals.totalPurchaseBarrels > 0 ? `${siteTotals.totalPurchaseBarrels} Bbls` : '-'}
                      </td>
                      <td className="py-3 px-3 text-right text-purple-300 border-r border-slate-700">{formatKg(siteTotals.totalPurchaseWetWeight)}</td>
                      <td className="py-3 px-2.5 text-right text-purple-300 border-r border-slate-700">{overallAvgDrc > 0 ? `${overallAvgDrc.toFixed(1)}%` : '-'}</td>
                      <td className="py-3 px-2.5 text-right text-purple-300 border-r border-slate-700">{formatKg(siteTotals.totalPurchaseDryWeight)}</td>
                      <td className="py-3 px-2.5 text-right text-rose-300 border-r border-slate-700 font-black">{formatCurrency(siteTotals.totalPurchases)}</td>
                      <td className="py-3 px-2.5 text-right text-amber-300 border-r border-slate-700">{siteTotals.totalJobWorkUnits > 0 ? formatNumber(siteTotals.totalJobWorkUnits) : '-'}</td>
                      <td className="py-3 px-2.5 text-right text-amber-300 border-r border-slate-700">{formatCurrency(siteTotals.totalJobWorkLaborCost)}</td>
                      <td className="py-3 px-2.5 text-right text-amber-300 border-r border-slate-700">{formatCurrency(siteTotals.totalJobWorkMaterialCost)}</td>
                      <td className="py-3 px-2.5 text-right text-amber-300 border-r border-slate-700 font-black">{formatCurrency(siteTotals.totalJobWorks)}</td>
                      <td className="py-3 px-2.5 text-right text-emerald-300 font-black text-sm bg-slate-800">
                        {formatCurrency(siteTotals.totalExpenses)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Detailed Itemized Section 1: Sheet 1 (Tapping Production & Salaries) */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                  Sheet 1 Detailed Log: Tapping Production & Tapper Salaries ({detailedSheet1ForSite.length} entries)
                </h4>
                <span className="text-xs font-semibold text-slate-500">
                  Site: {selectedSite === 'ALL' ? 'All Sites' : selectedSite} | Range: {siteStartDate || 'Start'} to {siteEndDate || 'End'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-blue-900 text-white font-bold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Site Block</th>
                      <th className="py-2.5 px-3">Tapper Name</th>
                      <th className="py-2.5 px-3 text-right">Trees</th>
                      <th className="py-2.5 px-3 text-right">Latex (Kg)</th>
                      <th className="py-2.5 px-3 text-right">Scrap (Kg)</th>
                      <th className="py-2.5 px-3 text-right">Salary (₹)</th>
                      <th className="py-2.5 px-3 text-right">Incentive (₹)</th>
                      <th className="py-2.5 px-3 text-right bg-blue-950 text-blue-200">Total Salary (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailedSheet1ForSite.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-4 text-center text-slate-400 font-medium">
                          No Sheet 1 tapping entries match the selected site filter or date range.
                        </td>
                      </tr>
                    ) : (
                      detailedSheet1ForSite.map((r, i) => (
                        <tr key={i} className="hover:bg-blue-50/30 transition-colors">
                          <td className="py-2 px-3 font-medium whitespace-nowrap">{r.date}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{r.siteBlock}</td>
                          <td className="py-2 px-3 font-medium text-slate-800">{r.tapper}</td>
                          <td className="py-2 px-3 text-right">{r.noOfTrees}</td>
                          <td className="py-2 px-3 text-right font-medium text-slate-900">{formatKg(r.latex)}</td>
                          <td className="py-2 px-3 text-right text-slate-600">{formatKg(r.scrap)}</td>
                          <td className="py-2 px-3 text-right">{formatCurrency(r.salary)}</td>
                          <td className="py-2 px-3 text-right text-emerald-700">{formatCurrency(r.incentive)}</td>
                          <td className="py-2 px-3 text-right font-bold text-blue-900 bg-blue-50/50">{formatCurrency(r.salary + r.incentive)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-800 text-white font-bold text-xs">
                    <tr>
                      <td colSpan={3} className="py-2.5 px-3 uppercase text-slate-300">Sheet 1 Total Summary:</td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{detailedSheet1Totals.trees}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-300">{formatKg(detailedSheet1Totals.latex)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-300">{formatKg(detailedSheet1Totals.scrap)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{formatCurrency(detailedSheet1Totals.salary)}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-300">{formatCurrency(detailedSheet1Totals.incentive)}</td>
                      <td className="py-2.5 px-3 text-right text-blue-300 font-black">{formatCurrency(detailedSheet1Totals.totalSalary)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Detailed Itemized Section 2: Sheet 2 (Material & Latex Purchases) */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-purple-600" />
                  Sheet 2 Detailed Log: Material & Latex Purchases ({detailedSheet2ForSite.length} transactions)
                </h4>
                <span className="text-xs font-semibold text-slate-500">
                  Site: {selectedSite === 'ALL' ? 'All Sites' : selectedSite} | Range: {siteStartDate || 'Start'} to {siteEndDate || 'End'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-purple-900 text-white font-bold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Site</th>
                      <th className="py-2.5 px-3 text-right">Barrels</th>
                      <th className="py-2.5 px-3 text-right">Wet Weight (Kg)</th>
                      <th className="py-2.5 px-3 text-right">DRC (%)</th>
                      <th className="py-2.5 px-3 text-right">Dry Weight (Kg)</th>
                      <th className="py-2.5 px-3 text-right">Rate (₹)</th>
                      <th className="py-2.5 px-3 text-right bg-purple-950 text-purple-200">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailedSheet2ForSite.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-4 text-center text-slate-400 font-medium">
                          No Sheet 2 purchase transactions match the selected site filter or date range.
                        </td>
                      </tr>
                    ) : (
                      detailedSheet2ForSite.map((p, i) => (
                        <tr key={i} className="hover:bg-purple-50/30 transition-colors">
                          <td className="py-2 px-3 font-medium whitespace-nowrap">{p.date}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{p.site}</td>
                          <td className="py-2 px-3 text-right font-medium">{p.noOfBarrels}</td>
                          <td className="py-2 px-3 text-right">{formatKg(p.wetWeight)}</td>
                          <td className="py-2 px-3 text-right font-semibold text-purple-700">{p.drc ? `${p.drc.toFixed(1)}%` : '-'}</td>
                          <td className="py-2 px-3 text-right font-medium">{formatKg(p.dryWeight)}</td>
                          <td className="py-2 px-3 text-right">{formatCurrency(p.rate)}</td>
                          <td className="py-2 px-3 text-right font-bold text-purple-900 bg-purple-50/50">{formatCurrency(p.amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-800 text-white font-bold text-xs">
                    <tr>
                      <td colSpan={2} className="py-2.5 px-3 uppercase text-slate-300">Sheet 2 Total Summary:</td>
                      <td className="py-2.5 px-3 text-right text-purple-300">{detailedSheet2Totals.barrels} Bbls</td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{formatKg(detailedSheet2Totals.wetWeight)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-400">-</td>
                      <td className="py-2.5 px-3 text-right text-emerald-300">{formatKg(detailedSheet2Totals.dryWeight)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-400">-</td>
                      <td className="py-2.5 px-3 text-right text-purple-300 font-black">{formatCurrency(detailedSheet2Totals.amount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Detailed Itemized Section 3: Sheet 3 (Job Works & Maintenance Expenses) */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-amber-600" />
                  Sheet 3 Detailed Log: Job Works & Maintenance Expenses ({detailedSheet3ForSite.length} records)
                </h4>
                <span className="text-xs font-semibold text-slate-500">
                  Site: {selectedSite === 'ALL' ? 'All Sites' : selectedSite} | Range: {siteStartDate || 'Start'} to {siteEndDate || 'End'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-amber-900 text-white font-bold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Site</th>
                      <th className="py-2.5 px-3">Worker Name</th>
                      <th className="py-2.5 px-3">Job Type / Particulars</th>
                      <th className="py-2.5 px-3 text-right">Units</th>
                      <th className="py-2.5 px-3 text-right">Labor Cost (₹)</th>
                      <th className="py-2.5 px-3 text-right">Material Cost (₹)</th>
                      <th className="py-2.5 px-3 text-right bg-amber-950 text-amber-200">Total Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailedSheet3ForSite.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-4 text-center text-slate-400 font-medium">
                          No Sheet 3 job work records match the selected site filter or date range.
                        </td>
                      </tr>
                    ) : (
                      detailedSheet3ForSite.map((j, i) => (
                        <tr key={i} className="hover:bg-amber-50/30 transition-colors">
                          <td className="py-2 px-3 font-medium whitespace-nowrap">{j.date}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{j.site}</td>
                          <td className="py-2 px-3 font-medium text-slate-800">{j.worker || '-'}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{j.jobType}</td>
                          <td className="py-2 px-3 text-right">{j.unitsDone}</td>
                          <td className="py-2 px-3 text-right">{formatCurrency(j.laborCost)}</td>
                          <td className="py-2 px-3 text-right">{formatCurrency(j.materialCost)}</td>
                          <td className="py-2 px-3 text-right font-bold text-amber-900 bg-amber-50/50">{formatCurrency(j.totalAmount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-800 text-white font-bold text-xs">
                    <tr>
                      <td colSpan={4} className="py-2.5 px-3 uppercase text-slate-300">Sheet 3 Total Summary:</td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{detailedSheet3Totals.units}</td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{formatCurrency(detailedSheet3Totals.laborCost)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{formatCurrency(detailedSheet3Totals.materialCost)}</td>
                      <td className="py-2.5 px-3 text-right text-amber-300 font-black">{formatCurrency(detailedSheet3Totals.totalAmount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 2. LABOUR SALARY & WAGES REPORT VIEW (WITH EMPLOYEE & DATE) */}
      {/* ========================================================= */}
      {activeReportTab === 'labour_salary' && (
        <div className="space-y-6">
          {/* Employee Select & Date Range Filter Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  Labour Salary Controls & Date Range Filter
                </h3>
                <p className="text-xs text-slate-500">Select a specific employee from the list and filter payouts across Sheet 1 & Sheet 3</p>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400 font-medium text-[11px] mr-1">Presets:</span>
                <button
                  onClick={() => handleApplyWorkerPreset('THIS_MONTH')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    datePreset === 'THIS_MONTH' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  This Month
                </button>
                <button
                  onClick={() => handleApplyWorkerPreset('LAST_30')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    datePreset === 'LAST_30' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Last 30 Days
                </button>
                <button
                  onClick={() => handleApplyWorkerPreset('LAST_90')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    datePreset === 'LAST_90' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Last 90 Days
                </button>
                <button
                  onClick={() => handleApplyWorkerPreset('ALL')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                    datePreset === 'ALL' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All Time
                </button>
                <button
                  onClick={handlePrintLabourSalaryReport}
                  className="ml-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all no-print"
                  title="Print Labour Salary Payout Statement"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Report</span>
                </button>
              </div>
            </div>

            {/* Controls Row: Employee Select + Date Range Inputs + Search */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
              {/* Employee Dropdown Select */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Select Employee / Labourer:
                </label>
                <select
                  value={selectedWorker}
                  onChange={(e) => setSelectedWorker(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="ALL">All Employees / Workers</option>
                  {allWorkerOptions.map((worker, idx) => (
                    <option key={idx} value={worker}>
                      {worker}
                    </option>
                  ))}
                </select>
              </div>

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

              {/* Worker Search Box */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Search className="w-3.5 h-3.5 text-slate-500" />
                  Search Worker/Site:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Search name or site..."
                    value={workerSearch}
                    onChange={(e) => setWorkerSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-800 focus:outline-none focus:border-emerald-500"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>

            {/* Active Filter Badges */}
            {(selectedWorker !== 'ALL' || startDate || endDate || workerSearch) && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-400 font-bold text-[11px]">Active Filters:</span>
                {selectedWorker !== 'ALL' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    Employee: {selectedWorker}
                    <X className="w-3 h-3 cursor-pointer hover:text-emerald-900" onClick={() => setSelectedWorker('ALL')} />
                  </span>
                )}
                {(startDate || endDate) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                    Range: {startDate || 'Start'} to {endDate || 'End'}
                    <X className="w-3 h-3 cursor-pointer hover:text-blue-900" onClick={() => handleApplyWorkerPreset('ALL')} />
                  </span>
                )}
                {workerSearch && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 font-bold">
                    Query: "{workerSearch}"
                    <X className="w-3 h-3 cursor-pointer hover:text-slate-900" onClick={() => setWorkerSearch('')} />
                  </span>
                )}
                <button
                  onClick={() => {
                    setSelectedWorker('ALL');
                    setWorkerSearch('');
                    handleApplyWorkerPreset('ALL');
                  }}
                  className="text-xs text-rose-600 hover:underline font-bold ml-auto"
                >
                  Reset All Filters
                </button>
              </div>
            )}
          </div>

          {/* SINGLE WORKER SPOTLIGHT CARD WHEN AN EMPLOYEE IS SELECTED */}
          {singleWorkerSpotlight && (
            <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 rounded-2xl p-5 text-white shadow-lg border border-emerald-500/30 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-500/20 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center font-black text-xl">
                    {singleWorkerSpotlight.workerName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-extrabold text-white">{singleWorkerSpotlight.workerName}</h3>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/30 text-emerald-200 text-[10px] font-extrabold border border-emerald-400/30 uppercase">
                        Selected Employee
                      </span>
                    </div>
                    <p className="text-xs text-emerald-200/80 mt-0.5">
                      Roles: {singleWorkerSpotlight.rolesList.join(', ')} | Sites: {singleWorkerSpotlight.sitesList.join(', ') || 'General'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedPaySlipWorker(singleWorkerSpotlight)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-2 shadow-md transition-all self-start sm:self-auto shrink-0"
                >
                  <FileText className="w-4 h-4" />
                  <span>Generate Full Pay Slip</span>
                </button>
              </div>

              {/* Employee Quick Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-950/40 p-3 rounded-xl border border-emerald-500/20">
                  <span className="text-slate-400 text-[10px] font-bold uppercase block">Date Range</span>
                  <span className="font-extrabold text-white">{startDate || 'Start'} to {endDate || 'End'}</span>
                </div>

                <div className="bg-slate-950/40 p-3 rounded-xl border border-emerald-500/20">
                  <span className="text-slate-400 text-[10px] font-bold uppercase block">Work Sessions</span>
                  <span className="font-extrabold text-white">{singleWorkerSpotlight.tappingDays + singleWorkerSpotlight.jobWorkDays} Days</span>
                </div>

                <div className="bg-slate-950/40 p-3 rounded-xl border border-emerald-500/20">
                  <span className="text-slate-400 text-[10px] font-bold uppercase block">Tapper Wages (Sheet 1)</span>
                  <span className="font-extrabold text-teal-300">{formatCurrency(singleWorkerSpotlight.tappingSalary)}</span>
                </div>

                <div className="bg-slate-950/40 p-3 rounded-xl border border-emerald-500/20">
                  <span className="text-slate-400 text-[10px] font-bold uppercase block">Net Salary Payable</span>
                  <span className="font-black text-emerald-400 text-base">{formatCurrency(singleWorkerSpotlight.totalSalary)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Salary KPIs Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Salary Payable</p>
              <p className="text-2xl font-black text-emerald-600">{formatCurrency(salaryTotals.totalPaid)}</p>
              <p className="text-[11px] text-slate-400 font-medium">In Selected Date Range</p>
            </div>

            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Sheet 1 Tapper Wages</p>
              <p className="text-2xl font-black text-blue-600">{formatCurrency(salaryTotals.tappingPaid)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Rubber Tapping Salary</p>
            </div>

            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Sheet 3 Job Work Wages</p>
              <p className="text-2xl font-black text-indigo-600">{formatCurrency(salaryTotals.jobWorkPaid)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Site Labour Charges</p>
            </div>

            <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Active Labourers</p>
              <p className="text-2xl font-black text-slate-900">{formatNumber(salaryTotals.totalWorkers)}</p>
              <p className="text-[11px] text-slate-400 font-medium">Avg: {salaryTotals.totalWorkers > 0 ? formatCurrency(Math.round(salaryTotals.totalPaid / salaryTotals.totalWorkers)) : '₹0'}</p>
            </div>
          </div>

          {/* Worker Wise Salary Master Table Container for Print */}
          <div id="labour-salary-report-container" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden p-5 space-y-5">
            
            {/* Printed Header & Controls Filter Info Banner */}
            <div className="bg-slate-900 text-white p-5 rounded-xl space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-700 pb-3">
                <div>
                  <div className="text-[10px] font-black tracking-widest text-emerald-400 uppercase">G & G RUBBERS ESTATE</div>
                  <h2 className="text-base sm:text-lg font-black text-white tracking-tight">LABOURER SALARY PAYOUT STATEMENT TABLE</h2>
                </div>
                <div className="text-left md:text-right text-xs text-slate-300">
                  <p className="font-semibold text-slate-200">Generated: {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} at {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</p>
                  <p className="text-[11px] text-slate-400">Official Labour Payout Statement</p>
                </div>
              </div>

              {/* Filter Controls & Date Range Metadata Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs bg-slate-800/80 p-3 rounded-lg border border-slate-700">
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-400">Selected Employee Filter</p>
                  <p className="font-extrabold text-emerald-300 text-sm">{selectedWorker === 'ALL' ? 'ALL EMPLOYEES / LABOURERS' : selectedWorker}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-400">Date Range Period</p>
                  <p className="font-bold text-blue-300">{startDate || 'Start'} to {endDate || 'End'}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-400">Filter Preset / Search</p>
                  <p className="font-semibold text-slate-200">
                    {datePreset === 'THIS_MONTH' ? 'This Month' : datePreset === 'LAST_30' ? 'Last 30 Days' : datePreset === 'LAST_90' ? 'Last 90 Days' : datePreset === 'ALL' ? 'All Time' : 'Custom Dates'}
                    {workerSearch ? ` | "${workerSearch}"` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-400">Total Labourers / Payout</p>
                  <p className="font-bold text-amber-300">{filteredWorkerSalaryData.length} Worker(s) | {formatCurrency(salaryTotals.totalPaid)}</p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                <p className="italic">* Formula: Total Net Salary = Sheet 1 Tapper Base Salary + Tapper Incentive + Sheet 3 Job Work Wages.</p>
                <button
                  onClick={handlePrintLabourSalaryReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-colors no-print self-start sm:self-auto shrink-0"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Labour Statement</span>
                </button>
              </div>
            </div>

            {/* Labourer Salary Payout Master Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600 border-collapse">
                <thead className="bg-slate-800 text-white font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-3.5 border border-slate-700">Worker Name</th>
                    <th className="py-3 px-3.5 border border-slate-700">Role / Category</th>
                    <th className="py-3 px-3.5 border border-slate-700 no-print">Assigned Sites</th>
                    <th className="py-3 px-3.5 border border-slate-700 text-center">Days Worked</th>
                    <th className="py-3 px-3.5 border border-slate-700 text-right text-blue-200">Tapper Base Salary (₹)</th>
                    <th className="py-3 px-3.5 border border-slate-700 text-right text-teal-200">Incentive (₹)</th>
                    <th className="py-3 px-3.5 border border-slate-700 text-right text-indigo-200">Job Work Wages (₹)</th>
                    <th className="py-3 px-3.5 border border-slate-700 text-right bg-emerald-900 text-emerald-100 font-extrabold">Total Net Salary (₹)</th>
                    <th className="py-3 px-3.5 border border-slate-700 text-center no-print">Pay Slip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredWorkerSalaryData.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-medium border border-slate-200">
                        No worker records match the selected employee or date range filter.
                      </td>
                    </tr>
                  ) : (
                    filteredWorkerSalaryData.map((w, idx) => (
                      <tr key={idx} className="hover:bg-emerald-50/40 transition-colors">
                        <td className="py-2.5 px-3.5 font-bold text-slate-900 whitespace-nowrap border border-slate-200">
                          {w.workerName}
                        </td>
                        <td className="py-2.5 px-3.5 border border-slate-200">
                          <div className="flex flex-wrap gap-1">
                            {w.rolesList.map((r, i) => (
                              <span key={i} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[10px] border border-slate-200">
                                {r}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-500 font-medium border border-slate-200 no-print">
                          {w.sitesList.join(', ') || '-'}
                        </td>
                        <td className="py-2.5 px-3.5 text-center font-bold text-slate-800 border border-slate-200">
                          {w.tappingDays + w.jobWorkDays} days
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-medium text-slate-700 border border-slate-200">
                          {formatCurrency(w.tappingBaseSalary)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-teal-700 border border-slate-200">
                          {formatCurrency(w.tappingIncentive)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-medium text-indigo-600 border border-slate-200">
                          {formatCurrency(w.jobWorkSalary)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-black text-emerald-700 bg-emerald-50/50 border border-slate-200">
                          {formatCurrency(w.totalSalary)}
                        </td>
                        <td className="py-2.5 px-3.5 text-center border border-slate-200 no-print">
                          <button
                            onClick={() => setSelectedPaySlipWorker(w)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[11px] border border-emerald-200 transition-colors"
                          >
                            <FileText className="w-3 h-3" />
                            <span>View Pay Slip</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-bold text-xs border-t-2 border-slate-700">
                  <tr>
                    <td className="py-3 px-3.5 uppercase text-slate-300 border border-slate-700" colSpan={2}>Total Salary Payout Summary:</td>
                    <td className="py-3 px-3.5 border border-slate-700 no-print"></td>
                    <td className="py-3 px-3.5 text-center text-slate-200 font-black border border-slate-700">{salaryTotals.totalWorkers} workers</td>
                    <td className="py-3 px-3.5 text-right text-blue-300 border border-slate-700">{formatCurrency(salaryTotals.tappingBasePaid)}</td>
                    <td className="py-3 px-3.5 text-right text-teal-300 border border-slate-700">{formatCurrency(salaryTotals.tappingIncentivePaid)}</td>
                    <td className="py-3 px-3.5 text-right text-indigo-300 border border-slate-700">{formatCurrency(salaryTotals.jobWorkPaid)}</td>
                    <td className="py-3 px-3.5 text-right text-emerald-300 font-black text-sm bg-slate-800 border border-slate-700">{formatCurrency(salaryTotals.totalPaid)}</td>
                    <td className="py-3 px-3.5 border border-slate-700 no-print"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* WORKER PAY SLIP MODAL                                     */}
      {/* ========================================================= */}
      {selectedPaySlipWorker && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPaySlipWorker(null);
          }}
        >
          <div id="salary-slip-modal-container" className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-6 border border-slate-200 my-8 relative">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="inline-block px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-extrabold text-[10px] uppercase tracking-wider mb-1">
                    G AND G RUBBERS ESTATE
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900">Official Labour Salary Slip</h3>
                  <p className="text-xs text-slate-500">Period: {startDate || 'Start'} to {endDate || 'End'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 no-print">
                <button
                  onClick={handlePrintSalarySlip}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-300" />
                  <span>Print Slip</span>
                </button>
                <button
                  onClick={() => setSelectedPaySlipWorker(null)}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center gap-1 border border-rose-200 transition-colors"
                  title="Close Salary Slip"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            {/* Pay Slip Details */}
            <div className="space-y-4">
              {/* Employee Info Box */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-400 font-medium block">Worker Name</span>
                  <span className="font-extrabold text-slate-900 text-sm">{selectedPaySlipWorker.workerName}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Assigned Sites</span>
                  <span className="font-bold text-slate-800">{selectedPaySlipWorker.sitesList.join(', ') || 'General'}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Days Worked</span>
                  <span className="font-bold text-slate-800">{selectedPaySlipWorker.tappingDays + selectedPaySlipWorker.jobWorkDays} Sessions</span>
                </div>
              </div>

              {/* Earnings Breakdown */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Salary Component Breakdown</h4>
                <div className="border border-slate-200 rounded-2xl overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Work Type</th>
                        <th className="py-2.5 px-3 text-center">Entries</th>
                        <th className="py-2.5 px-3 text-right">Output / Units</th>
                        <th className="py-2.5 px-3 text-right">Earnings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">Sheet 1 Rubber Tapping Base Salary</td>
                        <td className="py-2.5 px-3 text-center">{selectedPaySlipWorker.tappingDays}</td>
                        <td className="py-2.5 px-3 text-right">{formatKg(selectedPaySlipWorker.tappingOutputKg)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-blue-600">{formatCurrency(selectedPaySlipWorker.tappingBaseSalary)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">Sheet 1 Tapper Incentive</td>
                        <td className="py-2.5 px-3 text-center">{selectedPaySlipWorker.tappingDays}</td>
                        <td className="py-2.5 px-3 text-right">-</td>
                        <td className="py-2.5 px-3 text-right font-bold text-teal-600">{formatCurrency(selectedPaySlipWorker.tappingIncentive)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">Sheet 3 Site Job Work Wages</td>
                        <td className="py-2.5 px-3 text-center">{selectedPaySlipWorker.jobWorkDays}</td>
                        <td className="py-2.5 px-3 text-right">{selectedPaySlipWorker.jobWorkUnits} Units</td>
                        <td className="py-2.5 px-3 text-right font-bold text-indigo-600">{formatCurrency(selectedPaySlipWorker.jobWorkSalary)}</td>
                      </tr>
                    </tbody>
                    <tfoot className="bg-emerald-50 border-t border-emerald-200">
                      <tr>
                        <td colSpan={3} className="py-3 px-3 font-extrabold text-slate-900 text-sm">Gross Net Payable Salary</td>
                        <td className="py-3 px-3 text-right font-black text-emerald-700 text-base">{formatCurrency(selectedPaySlipWorker.totalSalary)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Daily Itemized Logs Sample */}
              {(selectedPaySlipWorker.tappingEntries.length > 0 || selectedPaySlipWorker.jobWorkEntries.length > 0) && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Itemized Daily Work Log</h4>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl text-xs divide-y divide-slate-100">
                    {selectedPaySlipWorker.tappingEntries.map((e, idx) => (
                      <div key={`t-${idx}`} className="p-2.5 flex items-center justify-between text-slate-700">
                        <div>
                          <span className="font-bold text-slate-900">{formatDDMMYY(e.date)}</span>
                          <span className="text-slate-400 ml-2">[{e.siteBlock}] Rubber Tapping</span>
                        </div>
                        <span className="font-bold text-blue-600">{formatCurrency((e.salary || 0) + (e.incentive || 0))}</span>
                      </div>
                    ))}
                    {selectedPaySlipWorker.jobWorkEntries.map((j, idx) => (
                      <div key={`j-${idx}`} className="p-2.5 flex items-center justify-between text-slate-700">
                        <div>
                          <span className="font-bold text-slate-900">{formatDDMMYY(j.date)}</span>
                          <span className="text-slate-400 ml-2">[{j.site}] {j.jobType}</span>
                        </div>
                        <span className="font-bold text-indigo-600">{formatCurrency(j.laborCost || 0)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Signatures Row */}
              <div className="pt-6 grid grid-cols-2 gap-8 text-xs text-center">
                <div className="border-t border-slate-300 pt-2 text-slate-500 font-medium">
                  Worker Signature
                </div>
                <div className="border-t border-slate-300 pt-2 text-slate-500 font-medium">
                  Authorized Manager / Supervisor Signature
                </div>
              </div>
            </div>

            {/* Modal Bottom Footer with Close Button */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 no-print">
              <p className="text-xs text-slate-500">
                Click outside or press Close to return to reports.
              </p>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={handlePrintSalarySlip}
                  className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                >
                  <Printer className="w-4 h-4 text-slate-300" />
                  <span>Print Pay Slip</span>
                </button>
                <button
                  onClick={() => setSelectedPaySlipWorker(null)}
                  className="flex-1 sm:flex-none px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-md transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span>Close Salary Slip</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
