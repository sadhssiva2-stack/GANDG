import { JobWorkRecord } from '../types';
import { formatDDMMYY } from './dataProcessor';

export interface WorkerLabourSplitRow {
  id: string;
  recordId: string;
  isoDate: string;
  displayDate: string;
  worker: string;
  site: string;
  jobType: string;
  totalWorkers: number;
  allWorkers: string[];
  totalUnitsDone: number;
  unitType: string;
  splitUnitsDone: number;
  totalLaborCost: number;
  allocatedLaborCost: number;
  totalMaterialCost: number;
  allocatedMaterialCost: number;
  totalOtherExp: number;
  allocatedOtherExp: number;
  totalExpense: number;
  allocatedTotalExpense: number;
  materialUsed: string;
  materialQty: number;
  splitMaterialQty: number;
  status: JobWorkRecord['status'];
}

export interface WorkerLabourSummary {
  worker: string;
  entriesCount: number;
  totalLaborShare: number;
  totalMaterialCostShare: number;
  totalOtherExpShare: number;
  totalExpenseShare: number;
  totalMaterialQtyShare: number;
  qtyByUnit: Array<{ unit: string; total: number }>;
  rows: WorkerLabourSplitRow[];
}

export interface DateWiseLabourGroup {
  isoDate: string;
  displayDate: string;
  totalLabor: number;
  totalMaterialCost: number;
  totalOtherExp: number;
  totalExpense: number;
  rows: WorkerLabourSplitRow[];
}

export function parseWorkerNames(raw?: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function formatWorkerNames(list: string[]): string {
  return parseWorkerNames(list.join(',')).join(', ');
}

export function splitAmountEqually(totalAmount: number, workerCount: number): number[] {
  const safeCount = Math.max(1, Math.floor(workerCount));
  const safeTotal = Number.isFinite(totalAmount) ? totalAmount : 0;
  const totalPaise = Math.round(safeTotal * 100);
  const sign = totalPaise < 0 ? -1 : 1;
  const absPaise = Math.abs(totalPaise);
  const base = Math.floor(absPaise / safeCount);
  const rem = absPaise - base * safeCount;
  const shares: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    shares.push((sign * (base + (i < rem ? 1 : 0))) / 100);
  }
  return shares;
}

export function buildWorkerLabourSplits(records: JobWorkRecord[]): WorkerLabourSplitRow[] {
  const rows: WorkerLabourSplitRow[] = [];
  for (const rec of records) {
    const parsedWorkers = parseWorkerNames(rec.worker);
    const workers = parsedWorkers.length > 0 ? parsedWorkers : ['Unassigned'];
    const totalWorkers = workers.length;

    const totalLaborCost = Number.isFinite(rec.laborCost) ? rec.laborCost : 0;
    const totalMaterialCost = Number.isFinite(rec.materialCost) ? rec.materialCost : 0;
    const totalOtherExp = Number.isFinite(rec.otherExp) ? rec.otherExp : 0;
    const totalExpense =
      Number.isFinite(rec.totalAmount) && rec.totalAmount > 0
        ? rec.totalAmount
        : Math.round((totalLaborCost + totalMaterialCost + totalOtherExp) * 100) / 100;

    const laborShares = splitAmountEqually(totalLaborCost, totalWorkers);
    const matShares = splitAmountEqually(totalMaterialCost, totalWorkers);
    const otherShares = splitAmountEqually(totalOtherExp, totalWorkers);
    const totalExpShares = splitAmountEqually(totalExpense, totalWorkers);

    const totalUnitsDone = Number.isFinite(rec.unitsDone) ? rec.unitsDone : 0;
    const splitUnitsDone = Math.round((totalUnitsDone / totalWorkers) * 100) / 100;
    const materialQty = Number.isFinite(rec.materialQty) ? rec.materialQty : 0;
    const splitMaterialQty = Math.round((materialQty / totalWorkers) * 100) / 100;
    const isoDate = rec.isoDate || '';
    const displayDate = rec.date || (isoDate ? formatDDMMYY(isoDate) : '-');
    const unitType = (rec.unitType || '').trim() || 'Units';

    workers.forEach((worker, idx) => {
      rows.push({
        id: `${rec.id}::${worker.toLowerCase()}::${idx}`,
        recordId: rec.id,
        isoDate,
        displayDate,
        worker,
        site: rec.site || '-',
        jobType: rec.jobType || 'Job Work',
        totalWorkers,
        allWorkers: workers,
        totalUnitsDone,
        unitType,
        splitUnitsDone,
        totalLaborCost,
        allocatedLaborCost: laborShares[idx],
        totalMaterialCost,
        allocatedMaterialCost: matShares[idx],
        totalOtherExp,
        allocatedOtherExp: otherShares[idx],
        totalExpense,
        allocatedTotalExpense: totalExpShares[idx],
        materialUsed: rec.materialUsed || '',
        materialQty,
        splitMaterialQty,
        status: rec.status
      });
    });
  }
  return rows;
}

export function summarizeByWorker(
  splitRows: WorkerLabourSplitRow[],
  workerFilter?: string
): WorkerLabourSummary[] {
  const normFilter = (workerFilter || '').trim().toLowerCase();
  const map = new Map<
    string,
    {
      worker: string;
      entriesCount: number;
      totalLaborPaise: number;
      totalMatCostPaise: number;
      totalOtherPaise: number;
      totalExpPaise: number;
      totalMatQtyHundredths: number;
      unitTotals: Map<string, { unit: string; total: number }>;
      rows: WorkerLabourSplitRow[];
    }
  >();

  for (const row of splitRows) {
    if (normFilter && normFilter !== 'all' && row.worker.toLowerCase() !== normFilter) {
      continue;
    }
    const key = row.worker.toLowerCase();
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        worker: row.worker,
        entriesCount: 0,
        totalLaborPaise: 0,
        totalMatCostPaise: 0,
        totalOtherPaise: 0,
        totalExpPaise: 0,
        totalMatQtyHundredths: 0,
        unitTotals: new Map(),
        rows: []
      };
      map.set(key, bucket);
    }
    bucket.entriesCount += 1;
    bucket.totalLaborPaise += Math.round(row.allocatedLaborCost * 100);
    bucket.totalMatCostPaise += Math.round(row.allocatedMaterialCost * 100);
    bucket.totalOtherPaise += Math.round(row.allocatedOtherExp * 100);
    bucket.totalExpPaise += Math.round(row.allocatedTotalExpense * 100);
    bucket.totalMatQtyHundredths += Math.round(row.splitMaterialQty * 100);
    if (row.splitUnitsDone > 0) {
      const unitKey = row.unitType.toLowerCase();
      const existingUnit = bucket.unitTotals.get(unitKey);
      if (existingUnit) {
        existingUnit.total = Math.round((existingUnit.total + row.splitUnitsDone) * 100) / 100;
      } else {
        bucket.unitTotals.set(unitKey, { unit: row.unitType, total: row.splitUnitsDone });
      }
    }
    bucket.rows.push(row);
  }

  return Array.from(map.values())
    .map(b => ({
      worker: b.worker,
      entriesCount: b.entriesCount,
      totalLaborShare: b.totalLaborPaise / 100,
      totalMaterialCostShare: b.totalMatCostPaise / 100,
      totalOtherExpShare: b.totalOtherPaise / 100,
      totalExpenseShare: b.totalExpPaise / 100,
      totalMaterialQtyShare: b.totalMatQtyHundredths / 100,
      qtyByUnit: Array.from(b.unitTotals.values()).sort((a, b2) => a.unit.localeCompare(b2.unit)),
      rows: [...b.rows].sort(
        (a, b2) =>
          (b2.isoDate || '').localeCompare(a.isoDate || '') ||
          a.site.localeCompare(b2.site)
      )
    }))
    .sort((a, b) => b.totalExpenseShare - a.totalExpenseShare || a.worker.localeCompare(b.worker));
}

export function groupSplitsByDate(
  splitRows: WorkerLabourSplitRow[],
  ascending: boolean = false
): DateWiseLabourGroup[] {
  const map = new Map<
    string,
    {
      isoDate: string;
      displayDate: string;
      totalLaborPaise: number;
      totalMatCostPaise: number;
      totalOtherPaise: number;
      totalExpPaise: number;
      rows: WorkerLabourSplitRow[];
    }
  >();

  for (const row of splitRows) {
    const key = row.isoDate || row.displayDate || 'undated';
    let grp = map.get(key);
    if (!grp) {
      grp = {
        isoDate: row.isoDate,
        displayDate: row.displayDate,
        totalLaborPaise: 0,
        totalMatCostPaise: 0,
        totalOtherPaise: 0,
        totalExpPaise: 0,
        rows: []
      };
      map.set(key, grp);
    }
    grp.totalLaborPaise += Math.round(row.allocatedLaborCost * 100);
    grp.totalMatCostPaise += Math.round(row.allocatedMaterialCost * 100);
    grp.totalOtherPaise += Math.round(row.allocatedOtherExp * 100);
    grp.totalExpPaise += Math.round(row.allocatedTotalExpense * 100);
    grp.rows.push(row);
  }

  return Array.from(map.values())
    .map(g => ({
      isoDate: g.isoDate,
      displayDate: g.displayDate,
      totalLabor: g.totalLaborPaise / 100,
      totalMaterialCost: g.totalMatCostPaise / 100,
      totalOtherExp: g.totalOtherPaise / 100,
      totalExpense: g.totalExpPaise / 100,
      rows: [...g.rows].sort(
        (a, b) => a.site.localeCompare(b.site) || a.worker.localeCompare(b.worker)
      )
    }))
    .sort((a, b) =>
      ascending
        ? (a.isoDate || '').localeCompare(b.isoDate || '')
        : (b.isoDate || '').localeCompare(a.isoDate || '')
    );
}

export function formatQtySummary(qtyByUnit: Array<{ unit: string; total: number }>): string {
  if (!qtyByUnit || qtyByUnit.length === 0) return '-';
  return qtyByUnit
    .map(item => `${item.total.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${item.unit}`)
    .join(', ');
}
