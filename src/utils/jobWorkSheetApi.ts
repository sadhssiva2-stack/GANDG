import { JobWorkRecord } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';
import { formatIsoToDisplayDashDate } from './dataEntryStore';

export const JOB_WORK_SHEET_TITLE = 'job work';
export const JOB_WORK_SHEET_GID = '795050134';
export const JOB_WORK_SHEET_HEADERS = [
  'ID',
  'Date',
  'Site // Block',
  'Job Type',
  'Worker / Contractor',
  'Monitoring Staff',
  'Accounting Staff',
  'Material Name',
  'Material Qty',
  'Material Cost (INR)',
  'Units Done',
  'Unit',
  'Rate / Unit',
  'Labour (INR)',
  'Other (INR)',
  'Total Expense (INR)',
  'Status',
  'Remarks'
];

interface SheetMetaResponse {
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
    };
  }>;
}

function escapeSheetTitle(title: string): string {
  if (/^[A-Za-z0-9_]+$/.test(title)) return title;
  return `'${title.replace(/'/g, "''")}'`;
}

function isJobWorkHeaderRow(cols: string[]): boolean {
  const lower = cols.map(c => String(c || '').trim().toLowerCase());
  return (
    lower.some(h => h === 'id' || h === 'date' || h === 'sl no' || h === 'job id') &&
    (lower.some(h => h.includes('job type') || h === 'job' || h.includes('work type')) ||
      lower.some(h => h.includes('site') || h.includes('block')) ||
      lower.some(h => h.includes('worker') || h.includes('contractor') || h.includes('employe')))
  );
}

export function jobWorkToSheetRow(
  rec: JobWorkRecord,
  headerRow?: string[]
): (string | number)[] {
  const dateVal = rec.isoDate || parseDateToIso(rec.date) || rec.date || '';
  const fallback: (string | number)[] = [
    rec.id,
    dateVal,
    rec.site || '',
    rec.jobType || '',
    rec.worker || '',
    rec.monitoringStaff || '',
    rec.accountingStaff || '',
    rec.materialUsed || '',
    Number(rec.materialQty) || 0,
    Number(rec.materialCost) || 0,
    Number(rec.unitsDone) || 0,
    rec.unitType || 'Trees',
    Number(rec.ratePerUnit) || 0,
    Number(rec.laborCost) || 0,
    Number(rec.otherExp) || 0,
    Number(rec.totalAmount) || 0,
    rec.status || 'Completed',
    rec.remarks || ''
  ];

  if (!headerRow || headerRow.length === 0 || !isJobWorkHeaderRow(headerRow)) {
    return fallback;
  }

  const valByHeader: Record<string, string | number> = {
    id: rec.id,
    date: dateVal,
    'site // block': rec.site || '',
    'site / block': rec.site || '',
    'site/block': rec.site || '',
    site: rec.site || '',
    'job type': rec.jobType || '',
    job: rec.jobType || '',
    'work type': rec.jobType || '',
    'worker / contractor': rec.worker || '',
    worker: rec.worker || '',
    contractor: rec.worker || '',
    'employe name': rec.worker || '',
    'employee name': rec.worker || '',
    'monitoring staff': rec.monitoringStaff || '',
    'accounting staff': rec.accountingStaff || '',
    'material name': rec.materialUsed || '',
    'material used': rec.materialUsed || '',
    material: rec.materialUsed || '',
    'material qty': Number(rec.materialQty) || 0,
    quantity: Number(rec.materialQty) || 0,
    qty: Number(rec.materialQty) || 0,
    'material cost (inr)': Number(rec.materialCost) || 0,
    'material cost': Number(rec.materialCost) || 0,
    'units done': Number(rec.unitsDone) || 0,
    unit: rec.unitType || 'Trees',
    'rate / unit': Number(rec.ratePerUnit) || 0,
    'rate/unit': Number(rec.ratePerUnit) || 0,
    'labour (inr)': Number(rec.laborCost) || 0,
    'labor (inr)': Number(rec.laborCost) || 0,
    'labor cost': Number(rec.laborCost) || 0,
    salary: Number(rec.laborCost) || 0,
    'other (inr)': Number(rec.otherExp) || 0,
    'other exp': Number(rec.otherExp) || 0,
    'total expense (inr)': Number(rec.totalAmount) || 0,
    'total amount': Number(rec.totalAmount) || 0,
    total: Number(rec.totalAmount) || 0,
    status: rec.status || 'Completed',
    remarks: rec.remarks || '',
    remark: rec.remarks || ''
  };

  const len = Math.max(headerRow.length, fallback.length);
  const out: (string | number)[] = [];
  for (let i = 0; i < len; i++) {
    const norm = String(headerRow[i] || '').trim().toLowerCase();
    if (norm && Object.prototype.hasOwnProperty.call(valByHeader, norm)) {
      out.push(valByHeader[norm]);
    } else {
      out.push(i < fallback.length ? fallback[i] : '');
    }
  }
  return out;
}

export async function resolveJobWorkSheetInfo(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID,
  createIfMissing: boolean = true
): Promise<{ sheetId: number; title: string }> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets(properties(sheetId,title))`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Google Sheets metadata failed (${res.status}): ${errBody}`);
  }
  const data = (await res.json()) as SheetMetaResponse;
  const sheets = data.sheets || [];

  const exact = sheets.find(s => {
    const t = (s.properties?.title || '').trim().toLowerCase();
    return t === 'job work' || t === 'job works' || t === 'jobwork';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const byGid = sheets.find(s => String(s.properties?.sheetId ?? '') === JOB_WORK_SHEET_GID);
  if (byGid?.properties?.title && byGid.properties.sheetId !== undefined) {
    return { sheetId: byGid.properties.sheetId, title: byGid.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('job work page not found in Google Sheet.');
  }

  const createUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`;
  const createRes = await fetch(createUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: JOB_WORK_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create job work page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || JOB_WORK_SHEET_TITLE
  };
}

async function fetchJobWorkValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:R`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read job work page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureJobWorkHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchJobWorkValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:R1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [JOB_WORK_SHEET_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize job work headers (${res.status}): ${errBody}`);
    }
    return [JOB_WORK_SHEET_HEADERS];
  }
  return rows;
}

function normalizeStatus(raw: string): 'Completed' | 'In Progress' | 'Verified' {
  const s = raw.trim().toLowerCase();
  if (s === 'verified') return 'Verified';
  if (s === 'in progress' || s === 'progress') return 'In Progress';
  return 'Completed';
}

export function parseJobWorkPageMatrix(rows: string[][]): JobWorkRecord[] {
  if (!rows || rows.length === 0) return [];

  const firstRow = rows[0] || [];
  const firstLower = firstRow.map(h => String(h || '').trim().toLowerCase());
  if (firstLower.some(h => h === 'name of tapper' || h === 'site//block' || h === 'latex' || h === 'scrap')) {
    return [];
  }

  const hasHeader = isJobWorkHeaderRow(firstRow);
  const startIdx = hasHeader ? 1 : 0;

  let colId = 0;
  let colDate = 1;
  let colSite = 2;
  let colJobType = 3;
  let colWorker = 4;
  let colMon = 5;
  let colAcc = 6;
  let colMatName = 7;
  let colMatQty = 8;
  let colMatCost = 9;
  let colUnitsDone = 10;
  let colUnitType = 11;
  let colRate = 12;
  let colLabor = 13;
  let colOther = 14;
  let colTotal = 15;
  let colStatus = 16;
  let colRemarks = 17;

  if (hasHeader) {
    const findCol = (candidates: string[]) => {
      const exact = firstLower.findIndex(h => candidates.some(c => h === c));
      if (exact >= 0) return exact;
      return firstLower.findIndex(h => candidates.some(c => h.includes(c)));
    };
    colId = findCol(['id', 'job id', 'sl no']);
    colDate = findCol(['date']);
    colSite = findCol(['site // block', 'site / block', 'site/block', 'site', 'block', 'location']);
    colJobType = findCol(['job type', 'job', 'work type']);
    colWorker = findCol(['worker / contractor', 'worker', 'contractor', 'employee name', 'employe name']);
    colMon = findCol(['monitoring staff', 'monitoring']);
    colAcc = findCol(['accounting staff', 'accounting', 'accountant']);
    colMatName = findCol(['material name', 'material used', 'material']);
    colMatQty = findCol(['material qty', 'quantity', 'qty']);
    colMatCost = findCol(['material cost (inr)', 'material cost', 'mat cost']);
    colUnitsDone = findCol(['units done', 'no of trees', 'trees done']);
    colUnitType = findCol(['unit']);
    colRate = findCol(['rate / unit', 'rate/unit', 'rate']);
    colLabor = findCol(['labour (inr)', 'labor (inr)', 'labor cost', 'labour', 'salary', 'salaries', 'wages']);
    colOther = findCol(['other (inr)', 'other exp', 'other']);
    colTotal = findCol(['total expense (inr)', 'total amount', 'total']);
    colStatus = findCol(['status']);
    colRemarks = findCol(['remarks', 'remark', 'notes']);
  }

  const cell = (cols: string[], idx: number) => (idx >= 0 ? String(cols[idx] ?? '').trim() : '');
  const toNum = (val: unknown) => {
    const clean = String(val ?? '').replace(/[^0-9.-]/g, '');
    const n = parseFloat(clean);
    return Number.isNaN(n) ? 0 : n;
  };

  const records: JobWorkRecord[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const cols = rows[i] || [];
    const site = cell(cols, colSite);
    const jobType = cell(cols, colJobType);
    const worker = cell(cols, colWorker);
    const rawDate = cell(cols, colDate);
    if (!site && !jobType && !worker) continue;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
      ? formatIsoToDisplayDashDate(isoDate)
      : rawDate || isoDate;

    const unitsDone = colUnitsDone >= 0 ? toNum(cols[colUnitsDone]) : 0;
    const laborCost = colLabor >= 0 ? toNum(cols[colLabor]) : 0;
    const materialCost = colMatCost >= 0 ? toNum(cols[colMatCost]) : 0;
    const otherExp = colOther >= 0 ? toNum(cols[colOther]) : 0;
    let totalAmount = colTotal >= 0 ? toNum(cols[colTotal]) : 0;
    if (totalAmount === 0) {
      totalAmount = Math.round((laborCost + materialCost + otherExp) * 100) / 100;
    }
    let ratePerUnit = colRate >= 0 ? toNum(cols[colRate]) : 0;
    if (ratePerUnit === 0 && unitsDone > 0) {
      ratePerUnit = Math.round((laborCost / unitsDone) * 100) / 100;
    }

    const id = cell(cols, colId) || `jobwork-sheet-row-${i + 1}`;
    records.push({
      id,
      rawId: id,
      date: displayDate,
      isoDate,
      site: site || 'Unspecified Site',
      jobType: jobType || 'Job Work',
      worker: worker || 'General Worker',
      monitoringStaff: cell(cols, colMon) || undefined,
      accountingStaff: cell(cols, colAcc) || undefined,
      materialUsed: cell(cols, colMatName),
      materialQty: colMatQty >= 0 ? toNum(cols[colMatQty]) : 0,
      unitsDone,
      unitType: cell(cols, colUnitType) || 'Trees',
      ratePerUnit,
      laborCost,
      materialCost,
      otherExp,
      totalAmount,
      status: normalizeStatus(cell(cols, colStatus)),
      remarks: cell(cols, colRemarks)
    });
  }

  return records.reverse();
}

export async function readJobWorksFromJobWorkSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<JobWorkRecord[]> {
  const { title } = await resolveJobWorkSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobWorkHeaders(accessToken, title, spreadsheetId);
  return parseJobWorkPageMatrix(rows);
}

export async function appendJobWorkToJobWorkSheet(
  accessToken: string,
  record: JobWorkRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveJobWorkSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobWorkHeaders(accessToken, title, spreadsheetId);
  const existing = parseJobWorkPageMatrix(rows);

  if (existing.some(r => r.id === record.id)) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:R`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [jobWorkToSheetRow(record, rows[0])]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to save job work to job work page (${res.status}): ${errBody}`);
  }
}

export async function updateJobWorkInJobWorkSheet(
  accessToken: string,
  record: JobWorkRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveJobWorkSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobWorkHeaders(accessToken, title, spreadsheetId);

  const rowIdx = rows.findIndex(
    (cols, idx) => idx > 0 && String(cols[0] || '').trim() === record.id
  );
  if (rowIdx === -1) {
    await appendJobWorkToJobWorkSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const rowValues = jobWorkToSheetRow(record, rows[0]);
  const endColChar = String.fromCharCode(64 + Math.min(26, Math.max(18, rowValues.length)));
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:${endColChar}${rowNum}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values: [rowValues] })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to update job work in job work page (${res.status}): ${errBody}`);
  }
}

export async function deleteJobWorkFromJobWorkSheet(
  accessToken: string,
  jobWorkId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveJobWorkSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchJobWorkValues(accessToken, title, spreadsheetId);

  const rowIdx = rows.findIndex(
    (cols, idx) => idx > 0 && String(cols[0] || '').trim() === jobWorkId
  );
  if (rowIdx === -1) return false;

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowIdx,
              endIndex: rowIdx + 1
            }
          }
        }
      ]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to delete job work from job work page (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncJobWorksToJobWorkSheet(
  accessToken: string,
  localJobWorks: JobWorkRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: JobWorkRecord[]; sheetTitle: string }> {
  const { title } = await resolveJobWorkSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobWorkHeaders(accessToken, title, spreadsheetId);
  const existing = parseJobWorkPageMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localJobWorks.filter(r => r.id && !existingIds.has(r.id));

  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:R`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: [...missing].reverse().map(r => jobWorkToSheetRow(r, rows[0]))
      })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync job works to job work page (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readJobWorksFromJobWorkSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
