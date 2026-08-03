export interface TappingRecord {
  id: string;
  date: string;
  isoDate: string;
  tapper: string;
  siteBlock: string;
  noOfTrees: number;
  latex: number;
  scrap: number;
  salary: number;
  incentive: number;
  remark: string;
  supervisor: string;
  area: string;
  tapping: string;
  scheme: string;
  district: string;
}

export interface FilterState {
  searchQuery: string;
  startDate: string;
  endDate: string;
  district: string;
  scheme: string;
  tapping: string;
  tapper: string;
  siteBlock: string;
  area: string;
}

export interface KPIStats {
  totalRecords: number;
  totalTrees: number;
  totalLatexKg: number;
  totalScrapKg: number;
  totalProductionKg: number;
  totalSalary: number;
  totalIncentive: number;
  totalCost: number;
  avgTreesPerTapperDay: number;
  yieldEfficiency100Trees: number;
  activeTappersCount: number;
  activeSitesCount: number;
  scrapPercentage: number;
}

export interface SiteBlockSummary {
  siteBlock: string;
  district: string;
  area: string;
  tapping: string;
  scheme: string;
  totalTrees: number;
  totalLatexKg: number;
  totalScrapKg: number;
  totalProductionKg: number;
  totalSalary: number;
  yieldRate: number; // kg latex per 100 trees
  costPerKg: number;
  tapperCount: number;
  tappersList: string[];
  activeDays: number;
}

export interface TapperSummary {
  tapper: string;
  totalTrees: number;
  totalLatexKg: number;
  totalScrapKg: number;
  totalProductionKg: number;
  totalSalary: number;
  totalIncentive: number;
  yieldRate: number;
  daysWorked: number;
  avgTreesPerDay: number;
  avgLatexPerDay: number;
  avgDailySalary: number;
  sitesWorked: string[];
}

export interface DateSummary {
  date: string;
  isoDate: string;
  displayDate: string;
  totalTrees: number;
  totalLatexKg: number;
  totalScrapKg: number;
  totalProductionKg: number;
  totalSalary: number;
  activeTappersCount: number;
  activeSitesCount: number;
}

export type ActiveTab = 'overview' | 'reports' | 'purchase_analysis' | 'site_wise_works' | 'site_block' | 'tapper' | 'date' | 'ledger' | 'report' | 'insights' | 'sheet2';

export interface CustomSheetColumnSummary {
  header: string;
  isNumeric: boolean;
  isDate: boolean;
  sum: number;
  avg: number;
  min: number;
  max: number;
  distinctCount: number;
  sampleValues: string[];
}

export interface CustomSheetAnalysisResult {
  sourceUrl: string;
  fetchedAt: string;
  totalRows: number;
  headers: string[];
  numericHeaders: string[];
  categoricalHeaders: string[];
  columnSummaries: CustomSheetColumnSummary[];
  rows: Record<string, any>[];
  groupings: {
    groupByHeader: string;
    metricHeader: string;
    data: { name: string; value: number; count: number }[];
  }[];
}

export interface PurchaseRecord {
  id: string;
  rawId: string | number;
  date: string;
  isoDate: string;
  site: string;
  noOfBarrels: number;
  wetWeight: number;
  drc: number;
  dryWeight: number;
  rate: number;
  amount: number;
}

export interface PurchaseKPIs {
  totalPurchases: number;
  totalAmount: number;
  totalDryWeight: number;
  totalWetWeight: number;
  totalBarrels: number;
  avgDrc: number;
  avgRate: number;
  costPerDryKg: number;
  uniqueSitesCount: number;
}

export interface PurchaseSiteSummary {
  site: string;
  count: number;
  totalBarrels: number;
  totalWetWeight: number;
  totalDryWeight: number;
  avgDrc: number;
  avgRate: number;
  totalAmount: number;
  percentOfTotalSpend: number;
}

export interface JobWorkRecord {
  id: string;
  rawId: string | number;
  date: string;
  isoDate: string;
  site: string;
  jobType: string;
  worker: string;
  unitsDone: number;
  unitType: string;
  ratePerUnit: number;
  laborCost: number;
  materialCost: number;
  totalAmount: number;
  status: 'Completed' | 'In Progress' | 'Verified';
  remarks: string;
}

export interface JobWorkKPIs {
  totalJobs: number;
  totalJobCost: number;
  totalLaborCost: number;
  totalMaterialCost: number;
  totalUnitsCompleted: number;
  uniqueSitesCount: number;
  uniqueWorkersCount: number;
  avgCostPerJob: number;
}

export interface SiteWorkSummary {
  site: string;
  totalJobs: number;
  totalUnits: number;
  totalLaborCost: number;
  totalMaterialCost: number;
  totalAmount: number;
  percentOfTotalCost: number;
  jobTypesList: string[];
  workersList: string[];
}

