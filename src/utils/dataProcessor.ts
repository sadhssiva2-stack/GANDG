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
  SiteWorkSummary 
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
    // If string matches YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
      const parts = val.split('T')[0].split('-');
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
    totalLaborCost += r.laborCost;
    totalMaterialCost += r.materialCost;
    totalJobCost += r.totalAmount;
    totalUnitsCompleted += r.unitsDone;
    if (r.site) sites.add(r.site);
    if (r.worker) workers.add(r.worker);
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
    const siteKey = r.site || 'Unspecified Site';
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
    cur.totalJobs += 1;
    cur.totalUnits += r.unitsDone;
    cur.totalLaborCost += r.laborCost;
    cur.totalMaterialCost += r.materialCost;
    cur.totalAmount += r.totalAmount;
    grandTotalAmount += r.totalAmount;

    if (r.jobType) cur.jobTypes.add(r.jobType);
    if (r.worker) cur.workers.add(r.worker);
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


