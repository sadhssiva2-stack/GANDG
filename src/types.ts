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

export type ActiveTab = 'overview' | 'attendance' | 'data_entry' | 'daily_tapping_entry' | 'tapping_planner' | 'latex_purchase' | 'tapping_report' | 'reports' | 'task_management' | 'purchase_analysis' | 'site_wise_works' | 'site_block' | 'tapper' | 'date' | 'ledger' | 'report' | 'insights' | 'sheet2' | 'user_management';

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
  materialUsed?: string;
  materialQty?: number;
  unitsDone: number;
  unitType: string;
  ratePerUnit: number;
  laborCost: number;
  materialCost: number;
  otherExp?: number;
  totalAmount: number;
  status: 'Completed' | 'In Progress' | 'Verified';
  monitoringStaff?: string;
  accountingStaff?: string;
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

export interface ConsolidatedSiteSummary {
  siteName: string;
  // Sheet 1: Tapping Records
  s1LatexKg: number;
  s1ScrapKg: number;
  s1ProductionKg: number;
  s1Salary: number;
  s1Trees: number;
  s1RecordCount: number;
  
  // Sheet 2: Purchase Records
  s2Barrels: number;
  s2WetWeight: number;
  s2DryWeight: number;
  s2Amount: number;
  s2AvgDrc: number;
  s2RecordCount: number;

  // Sheet 3: Job Work Records
  s3JobsCount: number;
  s3LaborCost: number;
  s3MaterialCost: number;
  s3TotalAmount: number;

  // Consolidated
  totalOutlay: number;
  totalRubberKg: number;
  effectiveCostPerKg: number;
  percentOfTotalOutlay: number;
}

export interface ConsolidatedKPIs {
  grandTotalOutlay: number;
  s1TotalSalary: number;
  s2TotalPurchaseAmount: number;
  s3TotalJobWorkAmount: number;

  s1SalaryPercent: number;
  s2PurchasePercent: number;
  s3JobWorkPercent: number;

  s1TotalLatexKg: number;
  s1TotalScrapKg: number;
  s2TotalDryWeightKg: number;
  s2TotalWetWeightKg: number;
  grandTotalRubberKg: number;

  totalSitesCount: number;
  s1ActiveSitesCount: number;
  s2ActiveSitesCount: number;
  s3ActiveSitesCount: number;

  s1RecordsCount: number;
  s2BarrelsCount: number;
  s3JobsCount: number;

  overallEffectiveCostPerKg: number;
}

export interface AdvanceRecord {
  id: string;
  date: string;
  isoDate: string;
  workerName: string;
  site: string;
  type: 'advance' | 'repayment';
  amount: number;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Salary Deduction';
  note: string;
  createdAt: string;
  updatedAt?: string;
  source?: 'sheet4' | 'attendance' | 'local';
}

export interface DataEntryAuditItem {
  id: string;
  sheetType: 'sheet1' | 'sheet2' | 'sheet3';
  action: 'create' | 'edit' | 'delete';
  recordId: string;
  summary: string;
  amount: number;
  isoDate: string;
  timestamp: string;
}

export type MasterEntityType =
  | 'scheme'
  | 'state'
  | 'district'
  | 'sector'
  | 'area'
  | 'site'
  | 'tapper'
  | 'supervisor'
  | 'tapping'
  | 'typeOfTapping';

export interface MasterEntityRecord {
  id: string;
  category: MasterEntityType;
  name: string;
  address?: string;
  scheme?: string;
  tapping?: string;
  typeOfTapping?: string;
  tapper?: string;
  firstDayOfTapping?: string;
  trees?: number;
  tappingChargePerTree?: number;
  supervisor?: string;
  stateName?: string;
  districtName?: string;
  sectorName?: string;
  parentName?: string;
  codeOrPhone?: string;
  extraInfo?: string;
  createdAt: string;
}

export interface MasterDirectory {
  scheme: MasterEntityRecord[];
  state: MasterEntityRecord[];
  district: MasterEntityRecord[];
  sector: MasterEntityRecord[];
  area: MasterEntityRecord[];
  site: MasterEntityRecord[];
  tapper: MasterEntityRecord[];
  supervisor: MasterEntityRecord[];
  tapping: MasterEntityRecord[];
  typeOfTapping: MasterEntityRecord[];
}

export interface DailyTappingEntryRecord {
  id: string;
  date: string;
  isoDate: string;
  siteBlock: string;
  tapper: string;
  noOfTrees: number;
  latex: number;
  scrap: number;
  salary: number;
  incentive: number;
  productionIncentive?: number;
  excludeProductionIncentive?: boolean;
  bata?: number;
  groupTappingIncentive?: number;
  standByTappingIncentive?: number;
  totalPayout: number;
  tapping: string;
  typeOfTapping: string;
  scheme: string;
  supervisor: string;
  stateName: string;
  district: string;
  sectorName: string;
  area: string;
  address: string;
  phoneNumber: string;
  firstDayOfTapping: string;
  tappingChargePerTree?: number;
  remark: string;
  createdAt: string;
}

export type TaskStatus = 'Pending' | 'In Progress' | 'Completed';
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface TaskItem {
  id: string;
  title: string;
  site?: string;
  assignee: string;
  category?: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  materialId?: string;
  materialName?: string;
  materialQty?: number;
  estimatedCost?: number;
  salary?: number;
  expenses?: number;
  notes: string;
  replyNote?: string;
  linkedJobWorkId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MaterialItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  unitCost: number;
  supplier: string;
  notes: string;
  createdAt: string;
  updatedAt?: string;
}

export type MaterialPurchaseStatus = 'Received' | 'Ordered';

export interface MaterialPurchaseRecord {
  id: string;
  date: string;
  isoDate: string;
  materialId?: string;
  materialName: string;
  category: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  supplier: string;
  invoiceNo: string;
  site: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  status: MaterialPurchaseStatus;
  notes: string;
  stockSynced?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface LatexPurchaseRecord {
  id: string;
  date: string;
  isoDate: string;
  site: string;
  noOfBarrels: number;
  wetWeight: number;
  drc: number;
  dryWeight: number;
  rate: number;
  amount: number;
  addedBalanceStock: number;
  siteBalanceStock: number;
  remarks: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ScrapPurchaseRecord {
  id: string;
  date: string;
  isoDate: string;
  site: string;
  noOfBags: number;
  scrapWeight: number;
  rate: number;
  amount: number;
  addedBalanceStock: number;
  siteBalanceStock: number;
  remarks: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SiteBalanceStockRecord {
  site: string;
  latexBalanceKg: number;
  scrapBalanceKg: number;
  updatedAt: string;
  note?: string;
}

export interface StaffMemberRecord {
  id: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  email: string;
  address: string;
  joiningDate: string;
  salary: number;
  allowedOffDays?: number;
  status: 'Active' | 'Inactive';
  remarks: string;
  createdAt: string;
  updatedAt?: string;
  source?: 'office' | 'local';
}

export type AttendanceStatus = 'Present' | 'Half Day' | 'Off' | 'Absent';

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  inTime: string; // HH:MM
  outTime: string; // HH:MM
  workedMinutes?: number;
  remarks?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface AttendanceIncentiveRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  amount: number;
  reason: string;
  createdAt: string;
  createdBy?: string;
}

export interface AttendanceEmployeeProfile {
  employeeId: string;
  employeeName: string;
  monthlySalary?: number;
  allowedOffDays?: number;
  role?: string;
  department?: string;
  status?: 'Active' | 'Inactive';
  updatedAt: string;
}

export interface DataEntryStore {
  createdSheet1: TappingRecord[];
  editedSheet1: Record<string, TappingRecord>;
  deletedSheet1Ids: string[];
  createdSheet2: PurchaseRecord[];
  editedSheet2: Record<string, PurchaseRecord>;
  deletedSheet2Ids: string[];
  createdSheet3: JobWorkRecord[];
  editedSheet3: Record<string, JobWorkRecord>;
  deletedSheet3Ids: string[];
  advances: AdvanceRecord[];
  auditLog: DataEntryAuditItem[];
  masters?: MasterDirectory;
  dailyTappingEntries?: DailyTappingEntryRecord[];
  tasks?: TaskItem[];
  materials?: MaterialItem[];
  materialPurchases?: MaterialPurchaseRecord[];
  latexPurchases?: LatexPurchaseRecord[];
  scrapPurchases?: ScrapPurchaseRecord[];
  siteBalanceStocks?: Record<string, SiteBalanceStockRecord>;
  staffDetails?: StaffMemberRecord[];
  customJobTypes?: string[];
  customTaskTitles?: string[];
  attendanceRecords?: AttendanceRecord[];
  attendanceAdvances?: AdvanceRecord[];
  attendanceIncentives?: AttendanceIncentiveRecord[];
  attendanceProfiles?: Record<string, AttendanceEmployeeProfile>;
}

export type BuiltInUserCategory =
  | 'Super Admin'
  | 'Admin'
  | 'Manager'
  | 'Supervisor'
  | 'Accounts'
  | 'Operations'
  | 'Data Entry';

export type UserCategory = BuiltInUserCategory | (string & {});

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  category: UserCategory;
  allowedTabs: ActiveTab[];
  active: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ManagedUserRecord extends AuthUser {
  canEdit?: boolean;
  canDelete?: boolean;
}






