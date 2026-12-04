import { 
  TappingRecord, 
  FilterState, 
  KPIStats, 
  SiteBlockSummary, 
  TapperSummary, 
  DateSummary, 
  PurchaseRecord, 
  PurchaseKPIs, 
  PurchaseSiteSummary,
  JobWorkRecord,
  JobWorkKPIs,
  SiteWorkSummary,
  ConsolidatedSiteSummary,
  ConsolidatedKPIs
} from '../types';


export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount);
}

export function formatNumber(val: number, decimals: number = 0): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals
  }).format(val);
}

export function formatKg(val: number): string {
  return `${formatNumber(val, val % 1 === 0 ? 0 : 1)} kg`;
}

export function formatDDMMYY(val: string | Date | null | undefined): string {
  if (!val) return '-';
  
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
      const dt = new Date(trimmed);
      if (!Number.isNaN(dt.getTime())) {
        const ist = new Date(dt.getTime() + 330 * 60 * 1000);
        const dd = String(ist.getUTCDate()).padStart(2, '0');
        const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
        const yy = String(ist.getUTCFullYear()).slice(-2);
        return `${dd}-${mm}-${yy}`;
      }
    }
    // If string matches YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      const parts = trimmed.split('T')[0].split('-');
      if (parts.length === 3) {
        const yyyy = parts[0];
        const mm = parts[1];
        const dd = parts[2];
        const yy = yyyy.length === 4 ? yyyy.slice(-2) : yyyy;
        return `${dd}-${mm}-${yy}`;
      }
    }
    // If string matches M/D/YYYY or MM/DD/YYYY format
    if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(val)) {
      const parts = val.split('/');
      const mm = parts[0].padStart(2, '0');
      const dd = parts[1].padStart(2, '0');
      const yy = parts[2].slice(-2);
      return `${dd}-${mm}-${yy}`;
    }
  }

  const dateObj = typeof val === 'string' ? new Date(val) : val;
  if (isNaN(dateObj.getTime())) return String(val);

  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yy = String(dateObj.getFullYear()).slice(-2);

  return `${dd}-${mm}-${yy}`;
}

export function filterRecords(records: TappingRecord[], filters: FilterState): TappingRecord[] {
  return records.filter(r => {
    // Search query match
    if (filters.searchQuery) {
      const q = filters.searchQuery.toLowerCase();
      const matchSearch =
        r.tapper.toLowerCase().includes(q) ||
        r.siteBlock.toLowerCase().includes(q) ||
        r.area.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.supervisor.toLowerCase().includes(q) ||
        r.scheme.toLowerCase().includes(q);
      if (!matchSearch) return false;
    }

    // Date range filter
    if (filters.startDate && r.isoDate && r.isoDate < filters.startDate) return false;
    if (filters.endDate && r.isoDate && r.isoDate > filters.endDate) return false;

    // District filter
    if (filters.district && filters.district !== 'ALL') {
      if (r.district.toUpperCase() !== filters.district.toUpperCase()) return false;
    }

    // Scheme filter
    if (filters.scheme && filters.scheme !== 'ALL') {
      if (r.scheme.toUpperCase() !== filters.scheme.toUpperCase()) return false;
    }

    // Tapping filter
    if (filters.tapping && filters.tapping !== 'ALL') {
      if (r.tapping.toUpperCase() !== filters.tapping.toUpperCase()) return false;
    }

    // Tapper filter
    if (filters.tapper && filters.tapper !== 'ALL') {
      if (r.tapper.toLowerCase() !== filters.tapper.toLowerCase()) return false;
    }

    // Site/Block filter
    if (filters.siteBlock && filters.siteBlock !== 'ALL') {
      if (r.siteBlock.toLowerCase() !== filters.siteBlock.toLowerCase()) return false;
    }

    // Area filter
    if (filters.area && filters.area !== 'ALL') {
      if (r.area.toLowerCase() !== filters.area.toLowerCase()) return false;
    }

    return true;
  });
}

export function calculateKPIs(records: TappingRecord[]): KPIStats {
  if (records.length === 0) {
    return {
      totalRecords: 0,
      totalTrees: 0,
      totalLatexKg: 0,
      totalScrapKg: 0,
      totalProductionKg: 0,
      totalSalary: 0,
      totalIncentive: 0,
      totalCost: 0,
      avgTreesPerTapperDay: 0,
      yieldEfficiency100Trees: 0,
      activeTappersCount: 0,
      activeSitesCount: 0,
      scrapPercentage: 0
    };
  }

  let totalTrees = 0;
  let totalLatexKg = 0;
  let totalScrapKg = 0;
  let totalSalary = 0;
  let totalIncentive = 0;

  const tapperSet = new Set<string>();
  const siteSet = new Set<string>();

  records.forEach(r => {
    totalTrees += r.noOfTrees || 0;
    totalLatexKg += r.latex || 0;
    totalScrapKg += r.scrap || 0;
    totalSalary += r.salary || 0;
    totalIncentive += r.incentive || 0;

    if (r.tapper) tapperSet.add(r.tapper.trim().toLowerCase());
    if (r.siteBlock) siteSet.add(r.siteBlock.trim().toLowerCase());
  });

  const totalProductionKg = totalLatexKg + totalScrapKg;
  const totalCost = totalSalary + totalIncentive;
  const avgTreesPerTapperDay = records.length > 0 ? Math.round(totalTrees / records.length) : 0;
  const yieldEfficiency100Trees = totalTrees > 0 ? (totalLatexKg / totalTrees) * 100 : 0;
  const scrapPercentage = totalProductionKg > 0 ? (totalScrapKg / totalProductionKg) * 100 : 0;

  return {
    totalRecords: records.length,
    totalTrees,
    totalLatexKg,
    totalScrapKg,
    totalProductionKg,
    totalSalary,
    totalIncentive,
    totalCost,
    avgTreesPerTapperDay,
    yieldEfficiency100Trees,
    activeTappersCount: tapperSet.size,
    activeSitesCount: siteSet.size,
    scrapPercentage
  };
}

export function calculateSiteBlockSummaries(records: TappingRecord[]): SiteBlockSummary[] {
  const map = new Map<string, {
    siteBlock: string;
    district: string;
    area: string;
    tapping: string;
    scheme: string;
    totalTrees: number;
    totalLatexKg: number;
    totalScrapKg: number;
    totalSalary: number;
    tappers: Set<string>;
    dates: Set<string>;
  }>();

  records.forEach(r => {
    const key = r.siteBlock.trim() || 'Unspecified';
    if (!map.has(key)) {
      map.set(key, {
        siteBlock: key,
        district: r.district || 'N/A',
        area: r.area || 'N/A',
        tapping: r.tapping || 'N/A',
        scheme: r.scheme || 'N/A',
        totalTrees: 0,
        totalLatexKg: 0,
        totalScrapKg: 0,
        totalSalary: 0,
        tappers: new Set(),
        dates: new Set()
      });
    }

    const item = map.get(key)!;
    item.totalTrees += r.noOfTrees || 0;
    item.totalLatexKg += r.latex || 0;
    item.totalScrapKg += r.scrap || 0;
    item.totalSalary += r.salary || 0;
    if (r.tapper) item.tappers.add(r.tapper.trim());
    if (r.date) item.dates.add(r.date.trim());
  });

  const summaries: SiteBlockSummary[] = Array.from(map.values()).map(item => {
    const totalProductionKg = item.totalLatexKg + item.totalScrapKg;
    const yieldRate = item.totalTrees > 0 ? (item.totalLatexKg / item.totalTrees) * 100 : 0;
    const costPerKg = totalProductionKg > 0 ? item.totalSalary / totalProductionKg : 0;

    return {
      siteBlock: item.siteBlock,
      district: item.district,
      area: item.area,
      tapping: item.tapping,
      scheme: item.scheme,
      totalTrees: item.totalTrees,
      totalLatexKg: item.totalLatexKg,
      totalScrapKg: item.totalScrapKg,
      totalProductionKg,
      totalSalary: item.totalSalary,
      yieldRate,
      costPerKg,
      tapperCount: item.tappers.size,
      tappersList: Array.from(item.tappers),
      activeDays: item.dates.size
    };
  });

  // Sort by Total Latex descending
  return summaries.sort((a, b) => b.totalLatexKg - a.totalLatexKg);
}

export function calculateTapperSummaries(records: TappingRecord[]): TapperSummary[] {
  const map = new Map<string, {
    tapper: string;
    totalTrees: number;
    totalLatexKg: number;
    totalScrapKg: number;
    totalSalary: number;
    totalIncentive: number;
    dates: Set<string>;
    sites: Set<string>;
  }>();

  records.forEach(r => {
    const key = r.tapper.trim() || 'Unknown';
    if (!map.has(key)) {
      map.set(key, {
        tapper: key,
        totalTrees: 0,
        totalLatexKg: 0,
        totalScrapKg: 0,
        totalSalary: 0,
        totalIncentive: 0,
        dates: new Set(),
        sites: new Set()
      });
    }

    const item = map.get(key)!;
    item.totalTrees += r.noOfTrees || 0;
    item.totalLatexKg += r.latex || 0;
    item.totalScrapKg += r.scrap || 0;
    item.totalSalary += r.salary || 0;
    item.totalIncentive += r.incentive || 0;
    if (r.date) item.dates.add(r.date.trim());
    if (r.siteBlock) item.sites.add(r.siteBlock.trim());
  });

  const summaries: TapperSummary[] = Array.from(map.values()).map(item => {
    const totalProductionKg = item.totalLatexKg + item.totalScrapKg;
    const daysWorked = item.dates.size || 1;
    const yieldRate = item.totalTrees > 0 ? (item.totalLatexKg / item.totalTrees) * 100 : 0;

    return {
      tapper: item.tapper,
      totalTrees: item.totalTrees,
      totalLatexKg: item.totalLatexKg,
      totalScrapKg: item.totalScrapKg,
      totalProductionKg,
      totalSalary: item.totalSalary,
      totalIncentive: item.totalIncentive,
      yieldRate,
      daysWorked,
      avgTreesPerDay: Math.round(item.totalTrees / daysWorked),
      avgLatexPerDay: Math.round((item.totalLatexKg / daysWorked) * 10) / 10,
      avgDailySalary: Math.round((item.totalSalary + item.totalIncentive) / daysWorked),
      sitesWorked: Array.from(item.sites)
    };
  });

  // Sort by Total Production descending
  return summaries.sort((a, b) => b.totalProductionKg - a.totalProductionKg);
}

export function calculateDateSummaries(records: TappingRecord[]): DateSummary[] {
  const map = new Map<string, {
    date: string;
    isoDate: string;
    totalTrees: number;
    totalLatexKg: number;
    totalScrapKg: number;
    totalSalary: number;
    tappers: Set<string>;
    sites: Set<string>;
  }>();

  records.forEach(r => {
    const key = r.isoDate || r.date || 'Unknown';
    if (!map.has(key)) {
      map.set(key, {
        date: r.date,
        isoDate: r.isoDate,
        totalTrees: 0,
        totalLatexKg: 0,
        totalScrapKg: 0,
        totalSalary: 0,
        tappers: new Set(),
        sites: new Set()
      });
    }

    const item = map.get(key)!;
    item.totalTrees += r.noOfTrees || 0;
    item.totalLatexKg += r.latex || 0;
    item.totalScrapKg += r.scrap || 0;
    item.totalSalary += r.salary || 0;
    if (r.tapper) item.tappers.add(r.tapper.trim());
    if (r.siteBlock) item.sites.add(r.siteBlock.trim());
  });

  const summaries: DateSummary[] = Array.from(map.values()).map(item => {
    // Format display date e.g. "Apr 01, 2026"
    let displayDate = item.date;
    if (item.isoDate && item.isoDate.includes('-')) {
      const [y, m, d] = item.isoDate.split('-');
      const dateObj = new Date(parseInt(y), parseInt(m) - 1, parseInt(d));
      if (!isNaN(dateObj.getTime())) {
        displayDate = dateObj.toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
          year: 'numeric'
        });
      }
    }

    return {
      date: item.date,
      isoDate: item.isoDate,
      displayDate,
      totalTrees: item.totalTrees,
      totalLatexKg: item.totalLatexKg,
      totalScrapKg: item.totalScrapKg,
      totalProductionKg: item.totalLatexKg + item.totalScrapKg,
      totalSalary: item.totalSalary,
      activeTappersCount: item.tappers.size,
      activeSitesCount: item.sites.size
    };
  });

  // Sort by isoDate ascending
  return summaries.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
}

export function exportToCSV(records: any[], filename: string = 'rubber_tapping_report.csv') {
  if (!records || records.length === 0) return;

  const first = records[0];
  let headers: string[] = [];
  let csvRows: string[] = [];

  if (first && typeof first === 'object' && 'tapper' in first && 'siteBlock' in first) {
    headers = [
      'DATE',
      'NAME OF TAPPER',
      'SITE//BLOCK',
      'NO OF TREES',
      'LATEX (KG)',
      'SCRAP (KG)',
      'SALARY (INR)',
      'INCENTIVE (INR)',
      'SUPERVISOR',
      'AREA',
      'TAPPING',
      'SCHEME',
      'DISTRICT',
      'REMARK'
    ];
    csvRows.push(headers.join(','));
    records.forEach(r => {
      const row = [
        `"${r.date}"`,
        `"${(r.tapper || '').replace(/"/g, '""')}"`,
        `"${(r.siteBlock || '').replace(/"/g, '""')}"`,
        r.noOfTrees || 0,
        r.latex || 0,
        r.scrap || 0,
        r.salary || 0,
        r.incentive || 0,
        `"${(r.supervisor || '').replace(/"/g, '""')}"`,
        `"${(r.area || '').replace(/"/g, '""')}"`,
        `"${r.tapping || ''}"`,
        `"${r.scheme || ''}"`,
        `"${r.district || ''}"`,
        `"${(r.remark || '').replace(/"/g, '""')}"`
      ];
      csvRows.push(row.join(','));
    });
  } else if (first && typeof first === 'object') {
    headers = Object.keys(first);
    csvRows.push(headers.map(h => `"${h.replace(/"/g, '""')}"`).join(','));
    records.forEach(r => {
      const row = headers.map(h => {
        const val = r[h];
        if (typeof val === 'number') return val;
        return `"${String(val ?? '').replace(/"/g, '""')}"`;
      });
      csvRows.push(row.join(','));
    });
  } else {
    return;
  }

  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function calculatePurchaseKPIs(records: PurchaseRecord[]): PurchaseKPIs {
  let totalAmount = 0;
  let totalDryWeight = 0;
  let totalWetWeight = 0;
  let totalBarrels = 0;
  let sumDrc = 0;
  let sumRate = 0;
  const sites = new Set<string>();

  records.forEach(r => {
    totalAmount += r.amount;
    totalDryWeight += r.dryWeight;
    totalWetWeight += r.wetWeight;
    totalBarrels += r.noOfBarrels;
    sumDrc += r.drc;
    sumRate += r.rate;
    if (r.site) sites.add(r.site);
  });

  const count = records.length;
  const avgDrc = count > 0 ? sumDrc / count : 0;
  const avgRate = count > 0 ? sumRate / count : 0;
  const costPerDryKg = totalDryWeight > 0 ? totalAmount / totalDryWeight : 0;

  return {
    totalPurchases: count,
    totalAmount,
    totalDryWeight,
    totalWetWeight,
    totalBarrels,
    avgDrc,
    avgRate,
    costPerDryKg,
    uniqueSitesCount: sites.size
  };
}

export function calculatePurchaseSiteSummaries(records: PurchaseRecord[]): PurchaseSiteSummary[] {
  const map = new Map<string, {
    site: string;
    count: number;
    totalBarrels: number;
    totalWetWeight: number;
    totalDryWeight: number;
    sumDrc: number;
    sumRate: number;
    totalAmount: number;
  }>();

  let grandTotalAmount = 0;

  records.forEach(r => {
    const siteKey = r.site || 'Unspecified Site';
    if (!map.has(siteKey)) {
      map.set(siteKey, {
        site: siteKey,
        count: 0,
        totalBarrels: 0,
        totalWetWeight: 0,
        totalDryWeight: 0,
        sumDrc: 0,
        sumRate: 0,
        totalAmount: 0
      });
    }
    const cur = map.get(siteKey)!;
    cur.count += 1;
    cur.totalBarrels += r.noOfBarrels;
    cur.totalWetWeight += r.wetWeight;
    cur.totalDryWeight += r.dryWeight;
    cur.sumDrc += r.drc;
    cur.sumRate += r.rate;
    cur.totalAmount += r.amount;
    grandTotalAmount += r.amount;
  });

  return Array.from(map.values()).map(s => ({
    site: s.site,
    count: s.count,
    totalBarrels: s.totalBarrels,
    totalWetWeight: s.totalWetWeight,
    totalDryWeight: s.totalDryWeight,
    avgDrc: s.count > 0 ? s.sumDrc / s.count : 0,
    avgRate: s.count > 0 ? s.sumRate / s.count : 0,
    totalAmount: s.totalAmount,
    percentOfTotalSpend: grandTotalAmount > 0 ? (s.totalAmount / grandTotalAmount) * 100 : 0
  })).sort((a, b) => b.totalAmount - a.totalAmount);
}

export function exportPurchaseToCSV(records: PurchaseRecord[], filename: string = 'rubber_purchase_report.csv') {
  const headers = [
    'ID',
    'DATE',
    'SITE / SUPPLIER',
    'NO OF BARRELS',
    'WET WEIGHT (KG)',
    'DRC (%)',
    'DRY WEIGHT (KG)',
    'RATE (INR/KG)',
    'TOTAL AMOUNT (INR)'
  ];

  const csvRows = [headers.join(',')];

  records.forEach(r => {
    const row = [
      `"${r.rawId}"`,
      `"${r.date}"`,
      `"${r.site.replace(/"/g, '""')}"`,
      r.noOfBarrels,
      r.wetWeight,
      r.drc,
      r.dryWeight,
      r.rate,
      r.amount
    ];
    csvRows.push(row.join(','));
  });

  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function calculateJobWorkKPIs(records: JobWorkRecord[]): JobWorkKPIs {
  let totalLaborCost = 0;
  let totalMaterialCost = 0;
  let totalJobCost = 0;
  let totalUnitsCompleted = 0;
  const sites = new Set<string>();
  const workers = new Set<string>();

  records.forEach(r => {
    const labor = Number(r.laborCost) || 0;
    const material = Number(r.materialCost) || 0;
    let amount = Number(r.totalAmount) || 0;
    if (amount === 0 && (labor > 0 || material > 0)) {
      amount = labor + material;
    }
    const units = Number(r.unitsDone) || 0;

    totalLaborCost += labor;
    totalMaterialCost += material;
    totalJobCost += amount;
    totalUnitsCompleted += units;
    if (r.site) sites.add(r.site.trim());
    if (r.worker) workers.add(r.worker.trim());
  });

  const count = records.length;
  const avgCostPerJob = count > 0 ? totalJobCost / count : 0;

  return {
    totalJobs: count,
    totalJobCost,
    totalLaborCost,
    totalMaterialCost,
    totalUnitsCompleted,
    uniqueSitesCount: sites.size,
    uniqueWorkersCount: workers.size,
    avgCostPerJob
  };
}

export function calculateSiteWorkSummaries(records: JobWorkRecord[]): SiteWorkSummary[] {
  const map = new Map<string, {
    site: string;
    totalJobs: number;
    totalUnits: number;
    totalLaborCost: number;
    totalMaterialCost: number;
    totalAmount: number;
    jobTypes: Set<string>;
    workers: Set<string>;
  }>();

  let grandTotalAmount = 0;

  records.forEach(r => {
    const siteKey = (r.site || 'Unspecified Site').trim();
    if (!map.has(siteKey)) {
      map.set(siteKey, {
        site: siteKey,
        totalJobs: 0,
        totalUnits: 0,
        totalLaborCost: 0,
        totalMaterialCost: 0,
        totalAmount: 0,
        jobTypes: new Set(),
        workers: new Set()
      });
    }

    const cur = map.get(siteKey)!;
    const labor = Number(r.laborCost) || 0;
    const material = Number(r.materialCost) || 0;
    let amount = Number(r.totalAmount) || 0;
    if (amount === 0 && (labor > 0 || material > 0)) {
      amount = labor + material;
    }
    const units = Number(r.unitsDone) || 0;

    cur.totalJobs += 1;
    cur.totalUnits += units;
    cur.totalLaborCost += labor;
    cur.totalMaterialCost += material;
    cur.totalAmount += amount;
    grandTotalAmount += amount;

    if (r.jobType) cur.jobTypes.add(r.jobType.trim());
    if (r.worker) cur.workers.add(r.worker.trim());
  });

  return Array.from(map.values()).map(s => ({
    site: s.site,
    totalJobs: s.totalJobs,
    totalUnits: s.totalUnits,
    totalLaborCost: s.totalLaborCost,
    totalMaterialCost: s.totalMaterialCost,
    totalAmount: s.totalAmount,
    percentOfTotalCost: grandTotalAmount > 0 ? (s.totalAmount / grandTotalAmount) * 100 : 0,
    jobTypesList: Array.from(s.jobTypes),
    workersList: Array.from(s.workers)
  })).sort((a, b) => b.totalAmount - a.totalAmount);
}

export function exportJobWorkToCSV(records: JobWorkRecord[], filename: string = 'site_wise_job_work_report.csv') {
  const headers = [
    'JOB ID',
    'DATE',
    'SITE / LOCATION',
    'JOB TYPE',
    'WORKER / CONTRACTOR',
    'UNITS DONE',
    'UNIT TYPE',
    'RATE PER UNIT',
    'LABOUR COST PER TREE (INR)',
    'LABOR COST (INR)',
    'MATERIAL COST (INR)',
    'TOTAL AMOUNT (INR)',
    'STATUS',
    'REMARKS'
  ];

  const csvRows = [headers.join(',')];

  records.forEach(r => {
    const laborCostPerTree = r.unitsDone > 0 ? Number((r.laborCost / r.unitsDone).toFixed(2)) : r.ratePerUnit;
    const row = [
      `"${r.rawId}"`,
      `"${r.date}"`,
      `"${r.site.replace(/"/g, '""')}"`,
      `"${r.jobType.replace(/"/g, '""')}"`,
      `"${r.worker.replace(/"/g, '""')}"`,
      r.unitsDone,
      `"${r.unitType}"`,
      r.ratePerUnit,
      laborCostPerTree,
      r.laborCost,
      r.materialCost,
      r.totalAmount,
      `"${r.status}"`,
      `"${(r.remarks || '').replace(/"/g, '""')}"`
    ];
    csvRows.push(row.join(','));
  });

  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function calculateConsolidatedSummaries(
  s1Records: TappingRecord[],
  s2Records: PurchaseRecord[],
  s3Records: JobWorkRecord[]
): { kpis: ConsolidatedKPIs; siteSummaries: ConsolidatedSiteSummary[] } {
  const siteMap = new Map<string, ConsolidatedSiteSummary>();

  const getOrCreateSite = (rawSite: string): ConsolidatedSiteSummary => {
    const cleanName = (rawSite || 'Unspecified').trim();
    if (!siteMap.has(cleanName)) {
      siteMap.set(cleanName, {
        siteName: cleanName,
        s1LatexKg: 0,
        s1ScrapKg: 0,
        s1ProductionKg: 0,
        s1Salary: 0,
        s1Trees: 0,
        s1RecordCount: 0,
        s2Barrels: 0,
        s2WetWeight: 0,
        s2DryWeight: 0,
        s2Amount: 0,
        s2AvgDrc: 0,
        s2RecordCount: 0,
        s3JobsCount: 0,
        s3LaborCost: 0,
        s3MaterialCost: 0,
        s3TotalAmount: 0,
        totalOutlay: 0,
        totalRubberKg: 0,
        effectiveCostPerKg: 0,
        percentOfTotalOutlay: 0
      });
    }
    return siteMap.get(cleanName)!;
  };

  // 1. Process Sheet 1 (Tapping)
  (s1Records || []).forEach(r => {
    const site = getOrCreateSite(r.siteBlock);
    site.s1LatexKg += r.latex || 0;
    site.s1ScrapKg += r.scrap || 0;
    site.s1ProductionKg += (r.latex || 0) + (r.scrap || 0);
    site.s1Salary += r.salary || 0;
    site.s1Trees += r.noOfTrees || 0;
    site.s1RecordCount += 1;
  });

  // 2. Process Sheet 2 (Purchases)
  (s2Records || []).forEach(r => {
    const site = getOrCreateSite(r.site);
    site.s2Barrels += r.noOfBarrels || 0;
    site.s2WetWeight += r.wetWeight || 0;
    site.s2DryWeight += r.dryWeight || 0;
    site.s2Amount += r.amount || 0;
    site.s2RecordCount += 1;
  });

  // 3. Process Sheet 3 (Job Work)
  (s3Records || []).forEach(r => {
    const site = getOrCreateSite(r.site);
    site.s3JobsCount += 1;
    site.s3LaborCost += r.laborCost || 0;
    site.s3MaterialCost += r.materialCost || 0;
    site.s3TotalAmount += r.totalAmount || 0;
  });

  let grandTotalOutlay = 0;
  let s1TotalSalary = 0;
  let s2TotalPurchaseAmount = 0;
  let s3TotalJobWorkAmount = 0;

  let s1TotalLatexKg = 0;
  let s1TotalScrapKg = 0;
  let s2TotalDryWeightKg = 0;
  let s2TotalWetWeightKg = 0;

  let s1RecordsCount = (s1Records || []).length;
  let s2BarrelsCount = 0;
  let s3JobsCount = (s3Records || []).length;

  const siteList = Array.from(siteMap.values());

  siteList.forEach(site => {
    site.totalOutlay = site.s1Salary + site.s2Amount + site.s3TotalAmount;
    site.totalRubberKg = site.s1LatexKg + site.s2DryWeight;
    site.effectiveCostPerKg = site.totalRubberKg > 0 ? site.totalOutlay / site.totalRubberKg : 0;

    if (site.s2RecordCount > 0 && site.s2WetWeight > 0) {
      site.s2AvgDrc = (site.s2DryWeight / site.s2WetWeight) * 100;
    }

    grandTotalOutlay += site.totalOutlay;
    s1TotalSalary += site.s1Salary;
    s2TotalPurchaseAmount += site.s2Amount;
    s3TotalJobWorkAmount += site.s3TotalAmount;

    s1TotalLatexKg += site.s1LatexKg;
    s1TotalScrapKg += site.s1ScrapKg;
    s2TotalDryWeightKg += site.s2DryWeight;
    s2TotalWetWeightKg += site.s2WetWeight;

    s2BarrelsCount += site.s2Barrels;
  });

  const grandTotalRubberKg = s1TotalLatexKg + s2TotalDryWeightKg;

  siteList.forEach(site => {
    site.percentOfTotalOutlay = grandTotalOutlay > 0 ? (site.totalOutlay / grandTotalOutlay) * 100 : 0;
  });

  // Sort site summaries by total outlay descending
  siteList.sort((a, b) => b.totalOutlay - a.totalOutlay);

  const kpis: ConsolidatedKPIs = {
    grandTotalOutlay,
    s1TotalSalary,
    s2TotalPurchaseAmount,
    s3TotalJobWorkAmount,
    s1SalaryPercent: grandTotalOutlay > 0 ? (s1TotalSalary / grandTotalOutlay) * 100 : 0,
    s2PurchasePercent: grandTotalOutlay > 0 ? (s2TotalPurchaseAmount / grandTotalOutlay) * 100 : 0,
    s3JobWorkPercent: grandTotalOutlay > 0 ? (s3TotalJobWorkAmount / grandTotalOutlay) * 100 : 0,
    s1TotalLatexKg,
    s1TotalScrapKg,
    s2TotalDryWeightKg,
    s2TotalWetWeightKg,
    grandTotalRubberKg,
    totalSitesCount: siteList.length,
    s1ActiveSitesCount: siteList.filter(s => s.s1RecordCount > 0).length,
    s2ActiveSitesCount: siteList.filter(s => s.s2RecordCount > 0).length,
    s3ActiveSitesCount: siteList.filter(s => s.s3JobsCount > 0).length,
    s1RecordsCount,
    s2BarrelsCount,
    s3JobsCount,
    overallEffectiveCostPerKg: grandTotalRubberKg > 0 ? grandTotalOutlay / grandTotalRubberKg : 0
  };

  return { kpis, siteSummaries: siteList };
}

export function exportConsolidatedToCSV(
  siteSummaries: ConsolidatedSiteSummary[],
  filename: string = 'consolidated_sheet1_sheet2_sheet3_report.csv'
) {
  const headers = [
    'SITE / LOCATION',
    'SHEET 1 TAPPING LATEX (KG)',
    'SHEET 1 TAPPING SCRAP (KG)',
    'SHEET 1 TAPPING SALARY (INR)',
    'SHEET 2 PURCHASE BARRELS',
    'SHEET 2 PURCHASE WET WT (KG)',
    'SHEET 2 PURCHASE DRY WT (KG)',
    'SHEET 2 PURCHASE AMOUNT (INR)',
    'SHEET 3 JOB WORK TASKS',
    'SHEET 3 LABOR COST (INR)',
    'SHEET 3 MATERIAL COST (INR)',
    'SHEET 3 TOTAL AMOUNT (INR)',
    'TOTAL CONSOLIDATED OUTLAY (INR)',
    'TOTAL RUBBER KG (S1 LATEX + S2 DRY WT)',
    'EFFECTIVE COST PER KG (INR)'
  ];

  const csvRows = [headers.join(',')];

  siteSummaries.forEach(s => {
    const row = [
      `"${s.siteName.replace(/"/g, '""')}"`,
      s.s1LatexKg,
      s.s1ScrapKg,
      s.s1Salary,
      s.s2Barrels,
      s.s2WetWeight,
      s.s2DryWeight,
      s.s2Amount,
      s.s3JobsCount,
      s.s3LaborCost,
      s.s3MaterialCost,
      s.s3TotalAmount,
      s.totalOutlay,
      s.totalRubberKg,
      s.effectiveCostPerKg.toFixed(2)
    ];
    csvRows.push(row.join(','));
  });

  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export interface ProductionIncentiveCalculation {
  amount: number;
  yieldPercent: number;
  ruleApplied: 'D3' | 'D7' | null;
}

export function calculateProductionIncentive(
  tapping: string,
  latexKg: number,
  noOfTrees: number
): ProductionIncentiveCalculation {
  const cleanTapping = String(tapping || '').trim().toUpperCase();
  const trees = Number(noOfTrees) || 0;
  const latex = Number(latexKg) || 0;
  const yieldPercent = trees > 0 && latex > 0 ? (latex / trees) * 100 : 0;

  const isD3 =
    cleanTapping === 'D3' ||
    cleanTapping.endsWith('D3') ||
    /(?:^|[^A-Z0-9])D3(?:$|[^A-Z0-9])/.test(cleanTapping);
  const isD7 =
    cleanTapping === 'D7' ||
    cleanTapping.endsWith('D7') ||
    /(?:^|[^A-Z0-9])D7(?:$|[^A-Z0-9])/.test(cleanTapping);

  if (!isD3 && !isD7) {
    return { amount: 0, yieldPercent, ruleApplied: null };
  }

  if (trees <= 0 || latex <= 0) {
    return { amount: 0, yieldPercent: 0, ruleApplied: isD3 ? 'D3' : 'D7' };
  }

  if (isD3) {
    let amount = 0;
    if (yieldPercent >= 20 && yieldPercent < 25) amount = 100;
    else if (yieldPercent >= 25 && yieldPercent < 30) amount = 150;
    else if (yieldPercent >= 30 && yieldPercent < 35) amount = 200;
    else if (yieldPercent >= 35 && yieldPercent < 40) amount = 250;
    else if (yieldPercent >= 40 && yieldPercent < 45) amount = 300;
    else if (yieldPercent >= 45) amount = 350;
    return { amount, yieldPercent, ruleApplied: 'D3' };
  }

  let amount = 0;
  if (yieldPercent >= 25 && yieldPercent < 30) amount = 100;
  else if (yieldPercent >= 30 && yieldPercent < 35) amount = 150;
  else if (yieldPercent >= 35 && yieldPercent < 40) amount = 200;
  else if (yieldPercent >= 40 && yieldPercent < 45) amount = 250;
  else if (yieldPercent >= 45) amount = 300;
  return { amount, yieldPercent, ruleApplied: 'D7' };
}

export interface ProductionIncentivePoolItem {
  id: string;
  isoDate: string;
  tapper: string;
  siteBlock?: string;
  tapping: string;
  noOfTrees: number;
  latex: number;
  excludeProductionIncentive?: boolean;
}

export interface ProductionIncentiveAllocation {
  id: string;
  amount: number;
  totalPoolAmount: number;
  totalTrees: number;
  totalLatex: number;
  yieldPercent: number;
  ruleApplied: 'D3' | 'D7' | null;
  siteCount: number;
  tapperCount: number;
  poolType: 'site' | 'tapper' | 'single' | 'excluded';
  excluded: boolean;
}

/**
 * Computes pooled production incentives in two phases:
 * 1. One site with multiple tappers on the same day: sums total trees and total latex
 *    of that site, calculates the production incentive once from combined yield, and
 *    divides it across the site's tappers proportionally by latex.
 * 2. One tapper across multiple sites on the same day (remaining non-site-pooled entries):
 *    sums total trees and total latex for the tapper, calculates the incentive once,
 *    and divides it across the tapper's sites proportionally by latex.
 * Uses exact 2-decimal paise remainder reconciliation so split shares sum to the pool total.
 */
export function calculateMultiSiteProductionIncentives(
  items: ProductionIncentivePoolItem[]
): Map<string, ProductionIncentiveAllocation> {
  const result = new Map<string, ProductionIncentiveAllocation>();

  interface NormalizedItem {
    item: ProductionIncentivePoolItem;
    cleanDate: string;
    cleanTapper: string;
    cleanSite: string;
    trees: number;
    latex: number;
    ruleApplied: 'D3' | 'D7';
  }

  const eligible: NormalizedItem[] = [];

  items.forEach(item => {
    const trees = Number(item.noOfTrees) || 0;
    const latex = Number(item.latex) || 0;

    if (item.excludeProductionIncentive) {
      result.set(item.id, {
        id: item.id,
        amount: 0,
        totalPoolAmount: 0,
        totalTrees: trees,
        totalLatex: latex,
        yieldPercent: 0,
        ruleApplied: null,
        siteCount: 0,
        tapperCount: 0,
        poolType: 'excluded',
        excluded: true
      });
      return;
    }

    const probe = calculateProductionIncentive(item.tapping, latex, trees);
    const rawDate = String(item.isoDate || '').trim();
    const cleanDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : rawDate;
    const cleanTapper = String(item.tapper || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const cleanSite = String(item.siteBlock || '').trim().replace(/\s+/g, ' ').toLowerCase();

    if (!probe.ruleApplied || !cleanDate || (!cleanTapper && !cleanSite)) {
      result.set(item.id, {
        id: item.id,
        amount: 0,
        totalPoolAmount: 0,
        totalTrees: trees,
        totalLatex: latex,
        yieldPercent: probe.yieldPercent,
        ruleApplied: probe.ruleApplied,
        siteCount: 1,
        tapperCount: cleanTapper ? 1 : 0,
        poolType: 'single',
        excluded: false
      });
      return;
    }

    eligible.push({
      item,
      cleanDate,
      cleanTapper,
      cleanSite,
      trees,
      latex,
      ruleApplied: probe.ruleApplied
    });
  });

  const allocateGroup = (
    groupItems: ProductionIncentivePoolItem[],
    sampleTapping: string,
    poolType: 'site' | 'tapper' | 'single',
    siteCount: number,
    tapperCount: number
  ) => {
    const totalTrees = groupItems.reduce((sum, it) => sum + (Number(it.noOfTrees) || 0), 0);
    const totalLatex = groupItems.reduce((sum, it) => sum + Math.max(0, Number(it.latex) || 0), 0);
    const poolCalc = calculateProductionIncentive(sampleTapping, totalLatex, totalTrees);
    const totalPoolAmount = poolCalc.amount;

    if (totalPoolAmount <= 0 || totalLatex <= 0) {
      groupItems.forEach(it => {
        result.set(it.id, {
          id: it.id,
          amount: 0,
          totalPoolAmount: 0,
          totalTrees,
          totalLatex,
          yieldPercent: poolCalc.yieldPercent,
          ruleApplied: poolCalc.ruleApplied,
          siteCount,
          tapperCount,
          poolType,
          excluded: false
        });
      });
      return;
    }

    const totalPaise = Math.round(totalPoolAmount * 100);
    const shares = groupItems.map((it, idx) => {
      const siteLatex = Math.max(0, Number(it.latex) || 0);
      const exactPaise = totalLatex > 0 ? (totalPaise * siteLatex) / totalLatex : 0;
      const floorPaise = Math.floor(exactPaise);
      return {
        idx,
        id: it.id,
        siteLatex,
        paise: floorPaise,
        remainder: exactPaise - floorPaise
      };
    });

    const allocatedPaise = shares.reduce((sum, s) => sum + s.paise, 0);
    let diff = totalPaise - allocatedPaise;
    if (diff > 0) {
      const byRemainder = [...shares].sort(
        (a, b) => b.remainder - a.remainder || b.siteLatex - a.siteLatex || a.idx - b.idx
      );
      for (let i = 0; i < byRemainder.length && diff > 0; i++) {
        if (byRemainder[i].siteLatex > 0) {
          byRemainder[i].paise += 1;
          diff -= 1;
        }
      }
    }

    shares.forEach(s => {
      result.set(s.id, {
        id: s.id,
        amount: Math.round(s.paise) / 100,
        totalPoolAmount,
        totalTrees,
        totalLatex,
        yieldPercent: poolCalc.yieldPercent,
        ruleApplied: poolCalc.ruleApplied,
        siteCount,
        tapperCount,
        poolType,
        excluded: false
      });
    });
  };

  // Phase 1: One site with multiple tappers on the same day
  const siteGroups = new Map<
    string,
    { sampleTapping: string; entries: NormalizedItem[]; distinctTappers: Set<string> }
  >();
  eligible.forEach(entry => {
    if (!entry.cleanSite || !entry.cleanTapper) return;
    const siteKey = `${entry.cleanDate}__${entry.cleanSite}__${entry.ruleApplied}`;
    let grp = siteGroups.get(siteKey);
    if (!grp) {
      grp = {
        sampleTapping: entry.item.tapping,
        entries: [],
        distinctTappers: new Set<string>()
      };
      siteGroups.set(siteKey, grp);
    }
    grp.entries.push(entry);
    grp.distinctTappers.add(entry.cleanTapper);
  });

  const allocatedIds = new Set<string>();
  siteGroups.forEach(grp => {
    if (grp.distinctTappers.size > 1) {
      const rawItems = grp.entries.map(e => e.item);
      allocateGroup(rawItems, grp.sampleTapping, 'site', 1, grp.distinctTappers.size);
      rawItems.forEach(it => allocatedIds.add(it.id));
    }
  });

  // Phase 2: One tapper across multiple sites on the same day (remaining entries)
  const tapperGroups = new Map<
    string,
    { sampleTapping: string; entries: NormalizedItem[] }
  >();
  eligible.forEach(entry => {
    if (allocatedIds.has(entry.item.id)) return;
    if (!entry.cleanTapper) {
      allocateGroup([entry.item], entry.item.tapping, 'single', 1, 0);
      allocatedIds.add(entry.item.id);
      return;
    }
    const tapperKey = `${entry.cleanDate}__${entry.cleanTapper}__${entry.ruleApplied}`;
    let grp = tapperGroups.get(tapperKey);
    if (!grp) {
      grp = {
        sampleTapping: entry.item.tapping,
        entries: []
      };
      tapperGroups.set(tapperKey, grp);
    }
    grp.entries.push(entry);
  });

  tapperGroups.forEach(grp => {
    const rawItems = grp.entries.map(e => e.item);
    const poolType = rawItems.length > 1 ? 'tapper' : 'single';
    allocateGroup(rawItems, grp.sampleTapping, poolType, rawItems.length, 1);
  });

  return result;
}





