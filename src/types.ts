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

export type ActiveTab = 'overview' | 'site_block' | 'tapper' | 'date' | 'ledger' | 'report' | 'insights';
