import Papa from 'papaparse';
import { TappingRecord, PurchaseRecord, JobWorkRecord, AdvanceRecord, MasterEntityRecord, DailyTappingEntryRecord, LatexPurchaseRecord, ScrapPurchaseRecord, StaffMemberRecord, TaskItem, TaskPriority, TaskStatus, MaterialItem, AttendanceRecord, AttendanceIncentiveRecord, AttendanceEmployeeProfile, AttendanceStatus } from '../types';
import {
  authFetch as rawAuthFetch,
  isBackendUnavailable,
  markBackendUnavailable,
  safeReadJson
} from './authSession';
import defaultPurchaseData from '../data/defaultPurchaseData.json';
import defaultJobWorkData from '../data/defaultJobWorkData.json';
import { getEffectiveAppsScriptUrl } from './appsScriptSync';

async function authFetch(input: string, init?: RequestInit): Promise<Response> {
  if (isBackendUnavailable()) {
    return new Response(JSON.stringify({ success: false }), {
      status: 404,
      headers: { 'content-type': 'application/json' }
    });
  }
  const res = await rawAuthFetch(input, init);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.status === 404 || res.status === 405 || contentType.includes('text/html')) {
    markBackendUnavailable(true);
    return new Response(JSON.stringify({ success: false }), {
      status: 404,
      headers: { 'content-type': 'application/json' }
    });
  }
  if (res.ok) {
    const parsed = await safeReadJson(res.clone());
    if (parsed.isHtml || parsed.data === null) {
      markBackendUnavailable(true);
      return new Response(JSON.stringify({ success: false }), {
        status: 404,
        headers: { 'content-type': 'application/json' }
      });
    }
  }
  return res;
}

export const MASTER_SPREADSHEET_ID = '1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE';
export const DEFAULT_SHEET_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SPREADSHEET_ID}/edit?gid=0#gid=0`;
export const DEFAULT_SHEET2_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SPREADSHEET_ID}/edit?gid=1010856880#gid=1010856880`;
export const DEFAULT_PURCHASE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SPREADSHEET_ID}/edit?gid=1010856880#gid=1010856880`;
export const DEFAULT_SHEET3_JOBWORK_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SPREADSHEET_ID}/edit?gid=2089918536#gid=2089918536`;
export const DEFAULT_SHEET4_ADVANCE_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SPREADSHEET_ID}/edit?gid=288897007#gid=288897007`;

const MONTH_MAP: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
};

export function parseDateToIso(rawDate: string): string {
  if (!rawDate) return '';
  const clean = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(clean)) {
    if (/(Z|[+-]\d{2}:?\d{2})$/i.test(clean)) {
      const dt = new Date(clean);
      if (!Number.isNaN(dt.getTime())) {
        const ist = new Date(dt.getTime() + 330 * 60 * 1000);
        const y = ist.getUTCFullYear();
        const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
        const d = String(ist.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
    return clean.slice(0, 10);
  }
  if (clean.includes('-')) {
    const parts = clean.split('-');
    if (parts.length === 3) {
      const p0 = parts[0];
      const p1 = parts[1];
      const p2 = parts[2];
      const monthLower = p1.toLowerCase().substring(0, 3);
      if (MONTH_MAP[monthLower]) {
        let year = p2;
        if (year.length === 2) year = '20' + year;
        return `${year}-${MONTH_MAP[monthLower]}-${p0.padStart(2, '0')}`;
      } else if (p2.length === 4) {
        const n0 = parseInt(p0, 10);
        const n1 = parseInt(p1, 10);
        if (n0 > 12) {
          return `${p2}-${p1.padStart(2, '0')}-${p0.padStart(2, '0')}`;
        }
        return `${p2}-${p0.padStart(2, '0')}-${p1.padStart(2, '0')}`;
      } else if (p0.length === 4) {
        return `${p0}-${p1.padStart(2, '0')}-${p2.padStart(2, '0')}`;
      }
    }
  } else if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 3) {
      const n0 = parseInt(parts[0], 10);
      const n1 = parseInt(parts[1], 10);
      let y = parts[2];
      if (y.length === 2) y = '20' + y;
      if (n0 > 12 && n1 <= 12) {
        return `${y}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
      return `${y}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
    }
  }
  return clean;
}

export function cleanCsvText(csvText: string): string {
  if (!csvText) return '';
  const withoutBom = csvText.replace(/^\uFEFF/, '');
  const lines = withoutBom.split(/\r?\n/);
  while (lines.length > 0) {
    const line = lines[0].trim();
    if (!line) {
      lines.shift();
      continue;
    }
    const nonComma = line.replace(/,/g, '').trim();
    if (!nonComma) {
      lines.shift();
      continue;
    }
    break;
  }
  return lines.join('\n');
}

export function getCsvExportUrl(url: string, targetSheetType: 'sheet1' | 'sheet2' | 'sheet3' | 'sheet4' = 'sheet1'): string {
  const defaultGid = targetSheetType === 'sheet2' ? '1010856880' : targetSheetType === 'sheet3' ? '2089918536' : targetSheetType === 'sheet4' ? '288897007' : '0';
  
  if (!url) return `https://docs.google.com/spreadsheets/d/${MASTER_SPREADSHEET_ID}/export?format=csv&gid=${defaultGid}`;
  
  if (url.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      if (sheetId === MASTER_SPREADSHEET_ID) {
        return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${defaultGid}`;
      }
      const gidMatch = url.match(/[?&#]gid=([0-9]+)/);
      const gidParam = gidMatch ? gidMatch[1] : defaultGid;
      return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gidParam}`;
    }
  }
  return url;
}

export function parseCsvToRecords(csvText: string): TappingRecord[] {
  const cleanedText = cleanCsvText(csvText);
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getValue = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toUpperCase() === pKey.toUpperCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) {
        return row[exactKey];
      }
    }
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toUpperCase().includes(pKey.toUpperCase()));
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (!val) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: TappingRecord[] = [];

  rawRows.forEach((row, idx) => {
    const rawDate = String(getValue(row, ['DATE']) || '').trim();
    if (!rawDate && Object.values(row).every(v => !v || String(v).trim() === '')) {
      return;
    }

    const isoDate = parseDateToIso(rawDate);

    const tapper = String(getValue(row, ['NAME OF TAPPER', 'TAPPER']) || '').trim() || 'Unknown';
    const siteBlock = String(getValue(row, ['SITE//BLOCK', 'SITE', 'BLOCK', 'LOCATION']) || '').trim() || 'Unspecified';
    const noOfTrees = Math.round(cleanNum(getValue(row, ['NO OF TREES', 'TREES', 'NO. BRLS', 'BRLS'])));
    const latex = cleanNum(getValue(row, ['LATEX', 'DRY WT', 'DRY.WT', 'WET.WT', 'WET WT']));
    const scrap = cleanNum(getValue(row, ['SCRAP']));
    const salary = cleanNum(getValue(row, ['SALARY', 'PAY', 'AMOUNT', 'TOTAL']));
    const incentive = cleanNum(getValue(row, ['INCENTIVE']));
    const remark = String(getValue(row, ['REMARK', 'REMARKS', 'CROPE', 'DESCRIPTION']) || '').trim();
    const supervisor = String(getValue(row, ['SUPERVISOR']) || '').trim() || 'SUBASH';
    const area = String(getValue(row, ['AREA']) || '').trim();
    const tapping = String(getValue(row, ['TAPPING']) || '').trim() || 'D3';
    const scheme = String(getValue(row, ['SCHEME']) || '').trim() || 'ADOPTION';
    const district = String(getValue(row, ['DISTRICT']) || '').trim() || 'KOLLAM';

    records.push({
      id: `row-${idx + 1}`,
      date: rawDate,
      isoDate,
      tapper,
      siteBlock,
      noOfTrees,
      latex,
      scrap,
      salary,
      incentive,
      remark,
      supervisor,
      area,
      tapping,
      scheme,
      district
    });
  });

  return records;
}

export async function fetchLiveSheetRecords(targetUrl: string): Promise<{ data: TappingRecord[]; source: string }> {
  // 1. First try backend server route /api/sheet-data if server is running
  try {
    const res = await authFetch(`/api/sheet-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data) && result.data.length > 0) {
        return { data: result.data, source: result.source || 'live_google_sheet' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/sheet-data not available or failed, trying client-side direct fetch:', err);
  }

  // 2. Direct client-side fetch from Google Sheet CSV export endpoint
  const csvExportUrl = getCsvExportUrl(targetUrl);
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors', cache: 'no-store' });
    if (response.ok) {
      const csvText = await response.text();
      const parsed = parseCsvToRecords(csvText);
      if (parsed.length > 0) {
        return { data: parsed, source: 'live_google_sheet_direct' };
      }
    }
  } catch (err) {
    console.warn('Direct CSV export fetch failed, trying GViz export endpoint:', err);
  }

  // 3. Fallback direct client-side fetch from GViz endpoint if export?format=csv hit CORS or issue
  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = targetUrl.match(/[?&#]gid=([0-9]+)/);
      const gidParam = sheetId === MASTER_SPREADSHEET_ID ? '&gid=0' : (gidMatch ? `&gid=${gidMatch[1]}` : '');
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToRecords(csvText);
          if (parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet_gviz' };
          }
        }
      } catch (err) {
        console.warn('GViz fetch failed:', err);
      }
    }
  }

  throw new Error('Unable to fetch live Google Sheet data directly or via server');
}

export function parseCsvToPurchaseRecords(csvText: string): PurchaseRecord[] {
  const cleanedText = cleanCsvText(csvText);
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return defaultPurchaseData as PurchaseRecord[];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getValue = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toUpperCase().includes(pKey.toUpperCase()));
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (!val) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: PurchaseRecord[] = [];

  rawRows.forEach((row, idx) => {
    const rawDate = String(getValue(row, ['DATE']) || '').trim();
    const site = String(getValue(row, ['SITE', 'SUPPLIER', 'LOCATION', 'BLOCK']) || '').trim();
    if (!rawDate && !site && Object.values(row).every(v => !v || String(v).trim() === '')) {
      return;
    }

    const isoDate = parseDateToIso(rawDate);

    const rawId = getValue(row, ['ID']) || (idx + 1);
    const noOfBarrels = cleanNum(getValue(row, ['NO. BRLS', 'BRLS', 'BARRELS', 'NO OF BRLS']));
    const wetWeight = cleanNum(getValue(row, ['WET.WT', 'WET WT', 'WET WEIGHT', 'WET']));
    const drc = cleanNum(getValue(row, ['DRC', 'DRC %']));
    const dryWeight = cleanNum(getValue(row, ['DRY WT', 'DRY.WT', 'DRY WEIGHT', 'DRY']));
    const rate = cleanNum(getValue(row, ['RATE', 'PRICE']));
    const amount = cleanNum(getValue(row, ['AMOUNT', 'TOTAL AMOUNT', 'TOTAL']));

    records.push({
      id: `pur-${rawId}-${idx + 1}`,
      rawId,
      date: rawDate || '05-05-2026',
      isoDate: isoDate || '2026-05-05',
      site: site || 'Unspecified Site',
      noOfBarrels,
      wetWeight,
      drc,
      dryWeight,
      rate,
      amount
    });
  });

  return records.length > 0 ? records : (defaultPurchaseData as PurchaseRecord[]);
}

export async function fetchLivePurchaseRecords(targetUrl: string): Promise<{ data: PurchaseRecord[]; source: string }> {
  // 1. First try server endpoint
  try {
    const res = await authFetch(`/api/purchase-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data) && result.data.length > 0) {
        return { data: result.data, source: result.source || 'live_google_sheet2' };
      }
    }
  } catch (e) {
    console.warn('Backend /api/purchase-data failed:', e);
  }

  // 2. Direct client-side fetch from Google Sheet CSV export
  const csvExportUrl = getCsvExportUrl(targetUrl, 'sheet2');
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors' });
    if (response.ok) {
      const csvText = await response.text();
      const parsed = parseCsvToPurchaseRecords(csvText);
      if (parsed && parsed.length > 0) {
        return { data: parsed, source: 'live_google_sheet2' };
      }
    }
  } catch (err) {
    console.warn('Direct purchase CSV fetch failed, trying GViz endpoint:', err);
  }

  // 3. GViz fallback endpoint
  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidParam = sheetId === MASTER_SPREADSHEET_ID ? '&gid=1010856880' : '&gid=0';
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToPurchaseRecords(csvText);
          if (parsed && parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet2_gviz' };
          }
        }
      } catch (err) {
        console.warn('GViz purchase fetch failed:', err);
      }
    }
  }

  // Fallback to default purchase data
  return { data: defaultPurchaseData as PurchaseRecord[], source: 'default_local_data' };
}

export function parseCsvToJobWorkRecords(csvText: string): JobWorkRecord[] {
  const cleanedText = cleanCsvText(csvText);
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return defaultJobWorkData as JobWorkRecord[];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getExactOrIncludes = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    // Try exact matches first
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    // Try substring matches
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (!val) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: JobWorkRecord[] = [];

  rawRows.forEach((row, idx) => {
    const rawDate = String(getExactOrIncludes(row, ['Date', 'DATE']) || '').trim();
    const site = String(getExactOrIncludes(row, ['Site', 'SITE', 'Location', 'Block']) || '').trim();
    if (!rawDate && !site && Object.values(row).every(v => !v || String(v).trim() === '')) {
      return;
    }

    const isoDate = parseDateToIso(rawDate);

    const rawId = getExactOrIncludes(row, ['id', 'ID', 'JOB ID', 'SL NO']) || (idx + 1);
    const jobType = String(getExactOrIncludes(row, ['JOB', 'job', 'Job Type', 'WORK TYPE', 'TASK']) || 'Job Work').trim();
    const worker = String(getExactOrIncludes(row, ['Employe Name', 'EMPLOYE NAME', 'Employee', 'Worker', 'Name']) || 'General Worker').trim();
    const matUsed = String(getExactOrIncludes(row, ['Material Used', 'MATERIAL USED', 'Material']) || '').trim();
    const matQty = cleanNum(getExactOrIncludes(row, ['QUANTITY', 'Quantity', 'QTY', 'Mat Qty']));
    const materialCost = cleanNum(getExactOrIncludes(row, ['material cost', 'MATERIAL COST', 'Mat Cost', 'Material Expense'])); // Col H
    const laborCost = cleanNum(getExactOrIncludes(row, ['SALARY', 'Salary', 'Salaries', 'Labor Cost', 'Labour', 'Wages'])); // Col I
    const otherExp = cleanNum(getExactOrIncludes(row, ['OTHER EXP', 'Other Exp', 'Other', 'Expense'])); // Col J
    const unitsDone = cleanNum(getExactOrIncludes(row, ['UNITS DONE', 'Units Done', 'Trees Done', 'No of Trees', 'Units'])); // Col K
    
    let totalAmount = cleanNum(getExactOrIncludes(row, ['Total', 'TOTAL', 'TOTAL AMOUNT', 'Cost']));
    if (totalAmount === 0) {
      totalAmount = materialCost + laborCost + otherExp;
    }

    const calculatedRate = unitsDone > 0 ? Math.round((laborCost / unitsDone) * 100) / 100 : 0;

    const statusRaw = String(getExactOrIncludes(row, ['STATUS', 'Status']) || '').trim().toLowerCase();
    let status: 'Completed' | 'In Progress' | 'Verified' = 'Completed';
    if (statusRaw.includes('progress')) status = 'In Progress';
    else if (statusRaw.includes('verif')) status = 'Verified';

    const monitoringStaff = String(
      getExactOrIncludes(row, ['Monitoring Staff', 'MONITORING STAFF', 'Monitoring']) || ''
    ).trim();
    const accountingStaff = String(
      getExactOrIncludes(row, ['Accounting Staff', 'ACCOUNTING STAFF', 'Accountant']) || ''
    ).trim();

    const remarks = matUsed 
      ? `Material: ${matUsed}${matQty > 0 ? ` (${matQty})` : ''}` 
      : String(getExactOrIncludes(row, ['REMARKS', 'Remarks', 'Note']) || '').trim();

    records.push({
      id: `job-${rawId}-${idx + 1}`,
      rawId,
      date: rawDate || '05-05-2026',
      isoDate: isoDate || '2026-05-05',
      site: site || 'Unspecified Site',
      jobType,
      worker,
      materialUsed: matUsed,
      materialQty: matQty,
      unitsDone,
      unitType: 'Trees',
      ratePerUnit: calculatedRate,
      laborCost,
      materialCost,
      otherExp,
      totalAmount,
      status,
      monitoringStaff: monitoringStaff || undefined,
      accountingStaff: accountingStaff || undefined,
      remarks
    });
  });

  return records.length > 0 ? records : (defaultJobWorkData as JobWorkRecord[]);
}

export async function fetchLiveJobWorkRecords(targetUrl: string): Promise<{ data: JobWorkRecord[]; source: string }> {
  // 1. First try backend server route
  try {
    const res = await authFetch(`/api/jobwork-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data) && result.data.length > 0) {
        return { data: result.data, source: result.source || 'live_google_sheet3' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/jobwork-data failed:', err);
  }

  // 2. Direct client-side fetch from Google Sheet CSV export
  const csvExportUrl = getCsvExportUrl(targetUrl, 'sheet3');
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors' });
    if (response.ok) {
      const csvText = await response.text();
      const parsed = parseCsvToJobWorkRecords(csvText);
      if (parsed && parsed.length > 0) {
        return { data: parsed, source: 'live_google_sheet3' };
      }
    }
  } catch (err) {
    console.warn('Direct job work CSV fetch failed:', err);
  }

  // 3. GViz fallback
  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidParam = sheetId === MASTER_SPREADSHEET_ID ? '&gid=2089918536' : '&gid=2';
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToJobWorkRecords(csvText);
          if (parsed && parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet3_gviz' };
          }
        }
      } catch (err) {
        console.warn('GViz job work fetch failed:', err);
      }
    }
  }

  return { data: defaultJobWorkData as JobWorkRecord[], source: 'default_local_data' };
}

const SHORT_MONTHS_ADV = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatIsoDashAdv(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const mon = SHORT_MONTHS_ADV[m - 1] || String(m).padStart(2, '0');
  return `${String(d).padStart(2, '0')}-${mon}-${String(y).slice(-2)}`;
}

export function parseCsvToAdvanceRecords(csvText: string): AdvanceRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exact = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exact && row[exact] !== undefined && row[exact] !== null) return row[exact];
    }
    for (const pKey of possibleKeys) {
      const partial = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (partial && row[partial] !== undefined && row[partial] !== null) return row[partial];
    }
    return '';
  };

  const records: AdvanceRecord[] = [];
  rawRows.forEach((row, idx) => {
    const rawDate = String(getVal(row, ['Date', 'DATE']) || '').trim();
    const workerName = String(getVal(row, ['Worker Name', 'Worker', 'Tapper', 'Employee', 'Name']) || '').trim();
    const rawAmount = String(getVal(row, ['Amount', 'AMOUNT', 'Amt']) || '').replace(/[^0-9.-]/g, '');
    const amount = parseFloat(rawAmount) || 0;

    if (!rawDate && !workerName && amount === 0) return;

    const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : parseDateToIso(rawDate) || new Date().toISOString().slice(0, 10);

    const rawType = String(getVal(row, ['Type', 'TYPE']) || '').toLowerCase();
    const type: AdvanceRecord['type'] =
      rawType.includes('repay') || rawType.includes('deduct') || rawType.includes('settle') || rawType.includes('return')
        ? 'repayment'
        : 'advance';

    const rawMode = String(getVal(row, ['Payment Mode', 'Mode', 'Payment']) || '').toLowerCase();
    let paymentMode: AdvanceRecord['paymentMode'] = 'Cash';
    if (rawMode.includes('upi')) paymentMode = 'UPI';
    else if (rawMode.includes('bank')) paymentMode = 'Bank Transfer';
    else if (rawMode.includes('salary') || rawMode.includes('deduct')) paymentMode = 'Salary Deduction';

    records.push({
      id: String(getVal(row, ['ID', 'id']) || `sheet4-row-${idx + 2}`).trim(),
      date: formatIsoDashAdv(isoDate) || rawDate,
      isoDate,
      workerName: workerName || 'Unknown Worker',
      site: String(getVal(row, ['Site', 'SITE', 'Block']) || '').trim(),
      type,
      amount,
      paymentMode,
      note: String(getVal(row, ['Note', 'Remark', 'Reason']) || '').trim(),
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString(),
      updatedAt: String(getVal(row, ['Updated At', 'Updated']) || '').trim() || undefined,
      source: 'sheet4'
    });
  });

  return records.reverse();
}

export async function fetchLiveAdvanceRecords(targetUrl: string = DEFAULT_SHEET4_ADVANCE_URL): Promise<{ data: AdvanceRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/advance-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet4' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/advance-data failed:', err);
  }

  const csvExportUrl = getCsvExportUrl(targetUrl, 'sheet4');
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors' });
    if (response.ok) {
      const csvText = await response.text();
      return { data: parseCsvToAdvanceRecords(csvText), source: 'live_google_sheet4_direct' };
    }
  } catch (err) {
    console.warn('Direct Sheet4 CSV fetch failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidParam = sheetId === MASTER_SPREADSHEET_ID ? '&gid=288897007' : '&gid=3';
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors' });
        if (response.ok) {
          const csvText = await response.text();
          return { data: parseCsvToAdvanceRecords(csvText), source: 'live_google_sheet4_gviz' };
        }
      } catch (err) {
        console.warn('GViz Sheet4 fetch failed:', err);
      }
    }
  }

  return { data: [], source: 'empty_sheet4' };
}

export function parseCsvToSupervisorRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const supHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  if (supHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges')) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Supervisor Name', 'Supervisor', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `sup-sheet-row-${idx + 2}`).trim(),
      category: 'supervisor',
      name,
      parentName: String(getVal(row, ['Address', 'Assigned Area / Sector', 'Area', 'Sector', 'Parent']) || '').trim() || undefined,
      codeOrPhone: String(getVal(row, ['Phone / Staff ID', 'Phone', 'Staff ID', 'Code', 'Mobile']) || '').trim() || undefined,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Note', 'Extra']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveSupervisorRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/supervisor-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_supervisor' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/supervisor-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Supervisor`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToSupervisorRecords(csvText), source: 'live_google_sheet_supervisor_gviz' };
      }
    } catch (err) {
      console.warn('GViz Supervisor fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_supervisor' };
}

export function parseCsvToTapperRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const tapHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  if (tapHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges')) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Tapper Name', 'Tapper', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `tap-sheet-row-${idx + 2}`).trim(),
      category: 'tapper',
      name,
      parentName: String(getVal(row, ['Address', 'Site', 'Area', 'Parent']) || '').trim() || undefined,
      codeOrPhone: String(getVal(row, ['Phone', 'Mobile', 'Staff ID', 'Code']) || '').trim() || undefined,
      extraInfo: String(getVal(row, ['Remark', 'Remarks', 'Note', 'Extra']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveTapperRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/tapper-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_tapper' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/tapper-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Tapper`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToTapperRecords(csvText), source: 'live_google_sheet_tapper_gviz' };
      }
    } catch (err) {
      console.warn('GViz Tapper fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_tapper' };
}

export function parseCsvToStateRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['State Name', 'State', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `state-sheet-row-${idx + 2}`).trim(),
      category: 'state',
      name,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveStateRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/state-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_state' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/state-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=State`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToStateRecords(csvText), source: 'live_google_sheet_state_gviz' };
      }
    } catch (err) {
      console.warn('GViz State fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_state' };
}

export function parseCsvToSchemeRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const schemeHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  if (schemeHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges')) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Scheme Name', 'Scheme', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `scheme-sheet-row-${idx + 2}`).trim(),
      category: 'scheme',
      name,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Description', 'Note']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveSchemeRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/scheme-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_scheme' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/scheme-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Scheme`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToSchemeRecords(csvText), source: 'live_google_sheet_scheme_gviz' };
      }
    } catch (err) {
      console.warn('GViz Scheme fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_scheme' };
}

export function parseCsvToDistrictRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['District Name', 'District', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `district-sheet-row-${idx + 2}`).trim(),
      category: 'district',
      name,
      parentName: String(getVal(row, ['State', 'Parent']) || '').trim() || undefined,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Description', 'Note']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveDistrictRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/district-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_district' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/district-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=District`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToDistrictRecords(csvText), source: 'live_google_sheet_district_gviz' };
      }
    } catch (err) {
      console.warn('GViz District fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_district' };
}

export function parseCsvToSectorRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Sector Name', 'Sector', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `sector-sheet-row-${idx + 2}`).trim(),
      category: 'sector',
      name,
      stateName: String(getVal(row, ['State']) || '').trim() || undefined,
      parentName: String(getVal(row, ['District', 'Parent']) || '').trim() || undefined,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Description', 'Note']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveSectorRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/sector-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_sector' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/sector-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Sector`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToSectorRecords(csvText), source: 'live_google_sheet_sector_gviz' };
      }
    } catch (err) {
      console.warn('GViz Sector fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_sector' };
}

export function parseCsvToAreaRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const areaHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  if (areaHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges')) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Area Name', 'Area', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `area-sheet-row-${idx + 2}`).trim(),
      category: 'area',
      name,
      stateName: String(getVal(row, ['State']) || '').trim() || undefined,
      districtName: String(getVal(row, ['District']) || '').trim() || undefined,
      parentName: String(getVal(row, ['Sector', 'Parent']) || '').trim() || undefined,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Description', 'Note']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveAreaRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/area-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_area' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/area-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Area`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToAreaRecords(csvText), source: 'live_google_sheet_area_gviz' };
      }
    } catch (err) {
      console.warn('GViz Area fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_area' };
}

export function parseCsvToTappingRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const tappingHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  if (tappingHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges')) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Tapping Name', 'Tapping', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `tapping-sheet-row-${idx + 2}`).trim(),
      category: 'tapping',
      name,
      parentName: String(getVal(row, ['Next Tapping Day', 'Next Tapping', 'Next', 'Parent']) || '').trim() || undefined,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Description', 'Note']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveTappingRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/tapping-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_tapping' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/tapping-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Tapping`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToTappingRecords(csvText), source: 'live_google_sheet_tapping_gviz' };
      }
    } catch (err) {
      console.warn('GViz Tapping fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_tapping' };
}

export function parseCsvToSiteRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const hasSiteMasterHeader =
    rawHeaders.some(h => h === 'site / block name' || h === 'site/block name' || h === 'first day of tapping' || h === 'tapping charges per tree') ||
    (rawHeaders.includes('address') && rawHeaders.some(h => h.includes('site') || h.includes('phone')));
  const looksLikeDailySheet1 =
    rawHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges');
  if (!hasSiteMasterHeader || looksLikeDailySheet1) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Site / Block Name', 'Site/Block Name', 'Site Name', 'Site', 'Name']) || '').trim();
    if (!name) return;
    const rawTrees = String(getVal(row, ['Trees', 'No of Trees']) || '').trim();
    const parsedTrees = rawTrees ? Number(rawTrees) : NaN;
    const rawCharge = String(getVal(row, ['Tapping Charges Per Tree', 'Charges Per Tree', 'Charge']) || '').trim();
    const parsedCharge = rawCharge ? Number(rawCharge) : NaN;

    records.push({
      id: String(getVal(row, ['ID']) || `site-sheet-row-${idx + 2}`).trim(),
      category: 'site',
      name,
      address: String(getVal(row, ['Address']) || '').trim() || undefined,
      codeOrPhone: String(getVal(row, ['Phone Number', 'Phone', 'Mobile']) || '').trim() || undefined,
      scheme: String(getVal(row, ['Scheme']) || '').trim() || undefined,
      tapping: String(getVal(row, ['Tapping']) || '').trim() || undefined,
      typeOfTapping: String(getVal(row, ['Type of Tapping', 'Tapping Type']) || '').trim() || undefined,
      tapper: String(getVal(row, ['Tapper']) || '').trim() || undefined,
      firstDayOfTapping: String(getVal(row, ['First Day of Tapping', 'First Day']) || '').trim() || undefined,
      trees: !Number.isNaN(parsedTrees) ? parsedTrees : undefined,
      tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
      supervisor: String(getVal(row, ['Supervisor']) || '').trim() || undefined,
      stateName: String(getVal(row, ['State']) || '').trim() || undefined,
      districtName: String(getVal(row, ['District']) || '').trim() || undefined,
      sectorName: String(getVal(row, ['Sector']) || '').trim() || undefined,
      parentName: String(getVal(row, ['Area']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveSiteRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/site-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_site' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/site-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Site`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToSiteRecords(csvText), source: 'live_google_sheet_site_gviz' };
      }
    } catch (err) {
      console.warn('GViz Site fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_site' };
}

export function parseCsvToTypeOfTappingRecords(csvText: string): MasterEntityRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  if (rawHeaders.some(h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'no of trees' || h === 'incentive' || h === 'liters' || h === 'drc%' || h === 'drc' || h === 'kg' || h === 'dry rubber' || h === 'tapping charges')) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const records: MasterEntityRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Type of Tapping Name', 'Type of Tapping', 'Tapping Type', 'Name']) || '').trim();
    if (!name) return;
    records.push({
      id: String(getVal(row, ['ID']) || `type-of-tapping-sheet-row-${idx + 2}`).trim(),
      category: 'typeOfTapping',
      name,
      extraInfo: String(getVal(row, ['Remarks', 'Remark', 'Description', 'Note']) || '').trim() || undefined,
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });
  return records.reverse();
}

export async function fetchLiveTypeOfTappingRecords(targetUrl: string = DEFAULT_SHEET_URL): Promise<{ data: MasterEntityRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/type-of-tapping-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_type_of_tapping' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/type-of-tapping-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Type of Tapping')}`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return { data: parseCsvToTypeOfTappingRecords(csvText), source: 'live_google_sheet_type_of_tapping_gviz' };
      }
    } catch (err) {
      console.warn('GViz Type of Tapping fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_type_of_tapping' };
}

export function parseCsvToDailyTappingEntryRecords(csvText: string): DailyTappingEntryRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const looksLikeDailyTappingEntry =
    rawHeaders.some(h => h === 'site / block name' || h === 'site/block name' || h === 'site//block' || h === 'tapper name') &&
    rawHeaders.some(h => h.includes('latex') || h.includes('scrap') || h.includes('payout'));
  if (!looksLikeDailyTappingEntry) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (val === undefined || val === null || val === '') return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: DailyTappingEntryRecord[] = [];
  rawRows.forEach((row, idx) => {
    const siteBlock = String(getVal(row, ['Site / Block Name', 'Site/Block Name', 'Site//Block', 'Site']) || '').trim();
    const tapper = String(getVal(row, ['Tapper Name', 'Tapper']) || '').trim();
    if (!siteBlock && !tapper) return;

    const rawDate = String(getVal(row, ['Date']) || '').trim();
    const isoDate = parseDateToIso(rawDate) || rawDate;
    const salary = cleanNum(getVal(row, ['Base Salary', 'Salary']));
    const incentive = cleanNum(getVal(row, ['Incentive']));
    const productionIncentive = cleanNum(getVal(row, ['Production Incentive']));
    const bata = cleanNum(getVal(row, ['Bata']));
    const groupTappingIncentive = cleanNum(getVal(row, ['Group Tapping Incentive']));
    const standByTappingIncentive = cleanNum(getVal(row, ['Stand By Tapping Incentive', 'Standby Tapping Incentive']));
    const computedTotal =
      salary + incentive + productionIncentive + bata + groupTappingIncentive + standByTappingIncentive;
    const rawCharge = String(getVal(row, ['Tapping Charges Per Tree', 'Charges Per Tree']) || '').trim();
    const parsedCharge = rawCharge ? Number(rawCharge) : NaN;

    records.push({
      id: String(getVal(row, ['ID']) || `dte-sheet-row-${idx + 2}`).trim(),
      date: rawDate,
      isoDate,
      siteBlock,
      tapper,
      noOfTrees: Math.round(cleanNum(getVal(row, ['No. of Trees', 'No of Trees', 'Trees']))),
      latex: cleanNum(getVal(row, ['Latex (Kg)', 'Latex'])),
      scrap: cleanNum(getVal(row, ['Scrap (Kg)', 'Scrap'])),
      salary,
      incentive,
      productionIncentive,
      bata,
      groupTappingIncentive,
      standByTappingIncentive,
      totalPayout: cleanNum(getVal(row, ['Total Payout', 'Total'])) || computedTotal,
      tapping: String(getVal(row, ['Tapping']) || '').trim(),
      typeOfTapping: String(getVal(row, ['Type of Tapping', 'Tapping Type']) || '').trim(),
      scheme: String(getVal(row, ['Scheme']) || '').trim(),
      supervisor: String(getVal(row, ['Supervisor']) || '').trim(),
      stateName: String(getVal(row, ['State']) || '').trim(),
      district: String(getVal(row, ['District']) || '').trim(),
      sectorName: String(getVal(row, ['Sector']) || '').trim(),
      area: String(getVal(row, ['Area']) || '').trim(),
      address: String(getVal(row, ['Address']) || '').trim(),
      phoneNumber: String(getVal(row, ['Phone Number', 'Phone', 'Mobile']) || '').trim(),
      firstDayOfTapping: String(getVal(row, ['First Day of Tapping', 'First Day']) || '').trim(),
      tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
      remark: String(getVal(row, ['Remark', 'Remarks']) || '').trim(),
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });

  return records.reverse();
}

export async function fetchLiveDailyTappingEntryRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: DailyTappingEntryRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/daily-tapping-entry-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_daily_tapping_entry' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/daily-tapping-entry-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Daily Tapping Entry')}`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return {
          data: parseCsvToDailyTappingEntryRecords(csvText),
          source: 'live_google_sheet_daily_tapping_entry_gviz'
        };
      }
    } catch (err) {
      console.warn('GViz Daily Tapping Entry fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_daily_tapping_entry' };
}

export function parseCsvToLatexPurchaseRecords(csvText: string): LatexPurchaseRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const looksLikeLatexPurchase =
    rawHeaders.some(h => h.includes('site')) &&
    rawHeaders.some(h => h.includes('wet') || h.includes('drc') || h.includes('dry'));
  if (!looksLikeLatexPurchase) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (val === undefined || val === null || val === '') return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: LatexPurchaseRecord[] = [];
  rawRows.forEach((row, idx) => {
    const site = String(getVal(row, ['Site / Supplier', 'Site/Supplier', 'Site']) || '').trim();
    const rawDate = String(getVal(row, ['Date']) || '').trim();
    if (!site && !rawDate) return;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    records.push({
      id: String(getVal(row, ['ID']) || `lp-sheet-row-${idx + 2}`).trim(),
      date: rawDate,
      isoDate,
      site,
      noOfBarrels: cleanNum(getVal(row, ['No. of Barrels', 'Barrels', 'No of Barrels'])),
      wetWeight: cleanNum(getVal(row, ['Wet Weight (Kg)', 'Wet Weight', 'Wet'])),
      drc: cleanNum(getVal(row, ['DRC (%)', 'DRC'])),
      dryWeight: cleanNum(getVal(row, ['Dry Weight (Kg)', 'Dry Weight', 'Dry'])),
      rate: cleanNum(getVal(row, ['Rate (INR/Kg)', 'Rate'])),
      amount: cleanNum(getVal(row, ['Total Amount (INR)', 'Total Amount', 'Amount'])),
      addedBalanceStock: cleanNum(getVal(row, ['Add Balance Stock (Kg)', 'Add Balance Stock', 'Added Balance'])),
      siteBalanceStock: cleanNum(getVal(row, ['Site Balance Stock (Kg)', 'Site Balance Stock', 'Balance Stock'])),
      remarks: String(getVal(row, ['Remarks', 'Remark', 'Note']) || '').trim(),
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });

  return records.reverse();
}

export async function fetchLiveLatexPurchaseRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: LatexPurchaseRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/latex-purchase-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_latex_purchase' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/latex-purchase-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Latex Purchase')}`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return {
          data: parseCsvToLatexPurchaseRecords(csvText),
          source: 'live_google_sheet_latex_purchase_gviz'
        };
      }
    } catch (err) {
      console.warn('GViz Latex Purchase fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_latex_purchase' };
}

export function parseCsvToScrapPurchaseRecords(csvText: string): ScrapPurchaseRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const looksLikeScrapPurchase =
    rawHeaders.some(h => h.includes('site')) &&
    rawHeaders.some(h => h.includes('scrap'));
  if (!looksLikeScrapPurchase) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (val === undefined || val === null || val === '') return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: ScrapPurchaseRecord[] = [];
  rawRows.forEach((row, idx) => {
    const site = String(getVal(row, ['Site / Supplier', 'Site/Supplier', 'Site']) || '').trim();
    const rawDate = String(getVal(row, ['Date']) || '').trim();
    if (!site && !rawDate) return;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    records.push({
      id: String(getVal(row, ['ID']) || `sp-sheet-row-${idx + 2}`).trim(),
      date: rawDate,
      isoDate,
      site,
      noOfBags: cleanNum(getVal(row, ['No. of Bags', 'Bags', 'Lots'])),
      scrapWeight: cleanNum(getVal(row, ['Scrap Weight (Kg)', 'Scrap Weight', 'Weight'])),
      rate: cleanNum(getVal(row, ['Rate (INR/Kg)', 'Rate'])),
      amount: cleanNum(getVal(row, ['Total Amount (INR)', 'Total Amount', 'Amount'])),
      addedBalanceStock: cleanNum(getVal(row, ['Add Balance Stock (Kg)', 'Add Balance Stock', 'Added Balance'])),
      siteBalanceStock: cleanNum(getVal(row, ['Site Balance Stock (Kg)', 'Site Balance Stock', 'Balance Stock'])),
      remarks: String(getVal(row, ['Remarks', 'Remark', 'Note']) || '').trim(),
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString()
    });
  });

  return records.reverse();
}

export async function fetchLiveScrapPurchaseRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: ScrapPurchaseRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/scrap-purchase-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_scrap_purchase' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/scrap-purchase-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Scrap Purchase')}`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return {
          data: parseCsvToScrapPurchaseRecords(csvText),
          source: 'live_google_sheet_scrap_purchase_gviz'
        };
      }
    } catch (err) {
      console.warn('GViz Scrap Purchase fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_scrap_purchase' };
}

const OFFICE_ALLOWED_OFF_EXACT = [
  'allowed off days', 'allowed off', 'allowed off days / month', 'allowed off / month',
  'paid off days', 'paid off', 'off days / month', 'off days/month',
  'off / month', 'off/month', 'off days', 'off day', 'monthly off',
  'no. of off', 'no of off', 'no. of off days', 'no of off days',
  'off limit', 'allowed leave', 'allowed leaves', 'paid leave', 'paid leaves',
  'leave allowed', 'off'
];

const OFFICE_ALLOWED_OFF_CONTAINS = [
  'allowed off', 'paid off', 'off days', 'off day', 'off / month', 'off/month',
  'monthly off', 'no. of off', 'no of off', 'off limit', 'allowed leave', 'paid leave', 'leave allowed'
];

function parseAllowedOffNumeric(rawVal: unknown): number | undefined {
  if (rawVal === undefined || rawVal === null) return undefined;
  const cleaned = String(rawVal).trim().replace(/[^0-9.-]/g, '');
  if (!cleaned) return undefined;
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : undefined;
}

function pickOfficeJsonField(
  row: Record<string, any>,
  possibleKeys: string[],
  exactOnlyKeys: string[] = []
): any {
  const keys = Object.keys(row || {});
  const normalizeKey = (k: string) => k.trim().toLowerCase().replace(/\s+/g, ' ');
  for (const pKey of [...possibleKeys, ...exactOnlyKeys]) {
    const pLower = pKey.toLowerCase();
    const exactKey = keys.find(k => normalizeKey(k) === pLower);
    if (exactKey !== undefined && row[exactKey] !== undefined && row[exactKey] !== null && String(row[exactKey]).trim() !== '') {
      return row[exactKey];
    }
  }
  for (const pKey of possibleKeys) {
    const pLower = pKey.toLowerCase();
    const incKey = keys.find(k => normalizeKey(k).includes(pLower));
    if (incKey !== undefined && row[incKey] !== undefined && row[incKey] !== null && String(row[incKey]).trim() !== '') {
      return row[incKey];
    }
  }
  return '';
}

export function parseCsvToOfficeStaffRecords(csvText: string): StaffMemberRecord[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const looksLikeOtherSheet = rawHeaders.some(
    h => h === 'latex' || h === 'scrap' || h === 'name of tapper' || h === 'site//block' || h === 'wet weight (kg)' || h === 'scrap weight (kg)'
  );
  if (looksLikeOtherSheet) {
    return [];
  }
  const looksLikeOffice =
    rawHeaders.some(
      h => h.includes('employee name') || h.includes('staff name') || h.includes('designation') || h.includes('department') || h.includes('joining date')
    ) ||
    (rawHeaders.some(h => h === 'name' || h.includes('employee')) &&
      rawHeaders.some(h => h.includes('salary') || h.includes('wage')));
  if (!looksLikeOffice) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[], exactOnlyKeys: string[] = []) =>
    pickOfficeJsonField(row, possibleKeys, exactOnlyKeys);

  const cleanNum = (val: any) => {
    if (val === undefined || val === null || val === '') return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: StaffMemberRecord[] = [];
  rawRows.forEach((row, idx) => {
    const name = String(getVal(row, ['Employee Name', 'Staff Name', 'Name']) || '').trim();
    if (!name) return;

    const rawJoining = String(getVal(row, ['Joining Date', 'Join Date', 'DOJ']) || '').trim();
    const joiningDate = rawJoining ? (parseDateToIso(rawJoining) || rawJoining) : '';
    const rawStatus = String(getVal(row, ['Status']) || '').trim().toLowerCase();
    const status: 'Active' | 'Inactive' = rawStatus.includes('inactive') ? 'Inactive' : 'Active';

    const allowedOffDays = parseAllowedOffNumeric(
      getVal(row, OFFICE_ALLOWED_OFF_CONTAINS, OFFICE_ALLOWED_OFF_EXACT)
    );

    records.push({
      id: String(getVal(row, ['ID']) || `office-row-${idx + 2}`).trim(),
      name,
      role: String(getVal(row, ['Role / Designation', 'Designation', 'Role', 'Position']) || '').trim(),
      department: String(getVal(row, ['Department', 'Dept']) || '').trim(),
      phone: String(getVal(row, ['Phone Number', 'Phone', 'Mobile', 'Contact']) || '').trim(),
      email: String(getVal(row, ['Email', 'E-mail']) || '').trim(),
      address: String(getVal(row, ['Address']) || '').trim(),
      joiningDate,
      salary: cleanNum(getVal(row, ['Salary', 'Total Salary', 'Monthly Salary', 'Basic Salary', 'Gross Salary', 'Wage', 'Pay'])),
      ...(allowedOffDays !== undefined ? { allowedOffDays } : {}),
      status,
      remarks: String(getVal(row, ['Remarks', 'Remark', 'Note', 'Notes']) || '').trim(),
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString(),
      updatedAt: String(getVal(row, ['Updated At', 'Updated']) || '').trim() || undefined,
      source: 'office'
    });
  });

  return records.reverse();
}

export function parseAppsScriptOfficeStaffRows(rows: Array<Record<string, any>>): StaffMemberRecord[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const isSheet4Fallback =
    Object.prototype.hasOwnProperty.call(rows[0], 'Worker Name') &&
    !Object.prototype.hasOwnProperty.call(rows[0], 'Employee Name');
  if (isSheet4Fallback) return [];

  const records: StaffMemberRecord[] = [];
  rows.forEach((row, idx) => {
    const name = String(pickOfficeJsonField(row, ['Employee Name', 'Staff Name', 'Name']) || '').trim();
    if (!name) return;
    const rawJoining = String(pickOfficeJsonField(row, ['Joining Date', 'Join Date', 'DOJ']) || '').trim();
    const rawStatus = String(pickOfficeJsonField(row, ['Status']) || '').trim().toLowerCase();
    const rawSalary = pickOfficeJsonField(row, ['Salary', 'Total Salary', 'Monthly Salary', 'Basic Salary', 'Gross Salary', 'Wage', 'Pay']);
    const parsedSalary =
      typeof rawSalary === 'number'
        ? (Number.isFinite(rawSalary) ? rawSalary : 0)
        : (parseFloat(String(rawSalary ?? '').replace(/[^0-9.-]/g, '')) || 0);
    const allowedOffDays = parseAllowedOffNumeric(
      pickOfficeJsonField(row, OFFICE_ALLOWED_OFF_CONTAINS, OFFICE_ALLOWED_OFF_EXACT)
    );
    const rawId = String(pickOfficeJsonField(row, ['ID']) || `office-row-${idx + 2}`).trim();

    records.push({
      id: rawId,
      name,
      role: String(pickOfficeJsonField(row, ['Role / Designation', 'Designation', 'Role', 'Position']) || '').trim(),
      department: String(pickOfficeJsonField(row, ['Department', 'Dept']) || '').trim(),
      phone: String(pickOfficeJsonField(row, ['Phone Number', 'Phone', 'Mobile', 'Contact']) || '').trim(),
      email: String(pickOfficeJsonField(row, ['Email', 'E-mail']) || '').trim(),
      address: String(pickOfficeJsonField(row, ['Address']) || '').trim(),
      joiningDate: rawJoining ? (parseDateToIso(rawJoining) || rawJoining) : '',
      salary: parsedSalary,
      ...(allowedOffDays !== undefined ? { allowedOffDays } : {}),
      status: rawStatus.includes('inactive') ? 'Inactive' : 'Active',
      remarks: String(pickOfficeJsonField(row, ['Remarks', 'Remark', 'Note', 'Notes']) || '').trim(),
      createdAt: String(pickOfficeJsonField(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString(),
      updatedAt: String(pickOfficeJsonField(row, ['Updated At', 'Updated']) || '').trim() || undefined,
      source: 'office'
    });
  });

  return records.reverse();
}

export async function fetchLiveOfficeStaffRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: StaffMemberRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/office-staff-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_office' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/office-staff-data failed:', err);
  }

  const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;

  if (!sheetIdMatch || sheetId === MASTER_SPREADSHEET_ID) {
    try {
      const scriptUrl = getEffectiveAppsScriptUrl();
      if (scriptUrl) {
        const sep = scriptUrl.includes('?') ? '&' : '?';
        const scriptRes = await fetch(`${scriptUrl}${sep}sheet=office`, {
          redirect: 'follow',
          cache: 'no-store'
        });
        if (scriptRes.ok) {
          const text = await scriptRes.text();
          const json = JSON.parse(text);
          if (json?.success !== false && Array.isArray(json?.rows) && json.rows.length > 0) {
            const parsed = parseAppsScriptOfficeStaffRows(json.rows);
            if (parsed.length > 0) {
              return { data: parsed, source: 'live_apps_script_office_direct' };
            }
          }
        }
      }
    } catch (err) {
      console.warn('Direct Apps Script Office fetch failed:', err);
    }
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    for (const tabTitle of ['Office', 'Office Staff']) {
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabTitle)}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToOfficeStaffRecords(csvText);
          if (parsed.length > 0) {
            return {
              data: parsed,
              source: 'live_google_sheet_office_gviz'
            };
          }
        }
      } catch (err) {
        console.warn('GViz Office fetch failed:', err);
      }
    }
  }

  return { data: [], source: 'empty_office' };
}

export function parseCsvToTaskManagementRecords(csvText: string): TaskItem[] {
  const cleanedText = cleanCsvText(csvText);
  if (!cleanedText) return [];
  const parseResult = Papa.parse(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawHeaders = (parseResult.meta?.fields || Object.keys(parseResult.data[0] as Record<string, any>))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const looksLikeTaskManagement =
    rawHeaders.some(h => h === 'task title' || h === 'title') &&
    rawHeaders.some(h => h === 'assigned to' || h === 'priority' || h === 'status');
  if (!looksLikeTaskManagement) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];
  const getVal = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const exactKey = keys.find(k => k.trim().toLowerCase() === pKey.toLowerCase());
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) return row[exactKey];
    }
    for (const pKey of possibleKeys) {
      const incKey = keys.find(k => k.trim().toLowerCase().includes(pKey.toLowerCase()));
      if (incKey && row[incKey] !== undefined && row[incKey] !== null) return row[incKey];
    }
    return '';
  };

  const normPriority = (val: string): TaskPriority => {
    const s = val.trim().toLowerCase();
    if (s === 'urgent') return 'Urgent';
    if (s === 'high') return 'High';
    if (s === 'low') return 'Low';
    return 'Medium';
  };

  const normStatus = (val: string): TaskStatus => {
    const s = val.trim().toLowerCase();
    if (s === 'completed' || s === 'done') return 'Completed';
    if (s === 'in progress' || s === 'progress') return 'In Progress';
    return 'Pending';
  };

  const records: TaskItem[] = [];
  rawRows.forEach((row, idx) => {
    const title = String(getVal(row, ['Task Title', 'Title', 'Task']) || '').trim();
    if (!title) return;
    const rawDue = String(getVal(row, ['Due Date', 'Date']) || '').trim();
    const dueDate = rawDue ? (parseDateToIso(rawDue) || rawDue) : '';

    const parseOptNum = (v: unknown): number | undefined => {
      const cleaned = String(v ?? '').replace(/[₹,\s]/g, '').trim();
      if (!cleaned) return undefined;
      const num = Number(cleaned);
      return Number.isFinite(num) && num >= 0 ? num : undefined;
    };
    const site = String(getVal(row, ['Place of Work', 'Site // Block', 'Site', 'Work Place', 'Location']) || '').trim();
    const salary = parseOptNum(getVal(row, ['Salary', 'Labour Cost', 'Labor Cost', 'Wages']));
    const expenses = parseOptNum(getVal(row, ['Expenses', 'Expense', 'Other Exp', 'Other Expenses']));

    records.push({
      id: String(getVal(row, ['ID']) || `task-sheet-row-${idx + 2}`).trim(),
      title,
      ...(site ? { site } : {}),
      assignee: String(getVal(row, ['Assigned To', 'Assignee', 'Employee Name']) || '').trim() || 'Unassigned',
      dueDate,
      priority: normPriority(String(getVal(row, ['Priority']) || '')),
      status: normStatus(String(getVal(row, ['Status']) || '')),
      ...(salary !== undefined ? { salary } : {}),
      ...(expenses !== undefined ? { expenses } : {}),
      notes: String(getVal(row, ['Instructions / Notes', 'Instructions', 'Notes', 'Note']) || '').trim(),
      replyNote: String(getVal(row, ['Reply Note', 'Reply', 'Replay Note']) || '').trim(),
      createdAt: String(getVal(row, ['Created At', 'Created']) || '').trim() || new Date().toISOString(),
      updatedAt: String(getVal(row, ['Updated At', 'Updated']) || '').trim() || undefined
    });
  });

  return records.reverse();
}

export async function fetchLiveTaskManagementRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: TaskItem[]; source: string }> {
  try {
    const res = await authFetch(`/api/task-management-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_task_management' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/task-management-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Task Management')}`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        return {
          data: parseCsvToTaskManagementRecords(csvText),
          source: 'live_google_sheet_task_management_gviz'
        };
      }
    } catch (err) {
      console.warn('GViz Task Management fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_task_management' };
}

export function parseCsvToJobSheetCatalog(csvText: string): { jobTypes: string[]; materials: MaterialItem[] } {
  const withoutBom = (csvText || '').replace(/^\uFEFF/, '');
  if (!withoutBom.trim()) return { jobTypes: [], materials: [] };

  const parseResult = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: false
  });

  const rows = (parseResult.data || []).filter(r => Array.isArray(r) && r.some(c => String(c || '').trim() !== ''));
  if (rows.length === 0) return { jobTypes: [], materials: [] };

  const firstLower = rows[0].map(c => String(c || '').trim().toLowerCase());
  // Guard against GViz falling back to Sheet1 if the job sheet doesn't exist yet
  if (firstLower.some(h => h === 'name of tapper' || h === 'site//block' || h === 'latex' || h === 'scrap')) {
    return { jobTypes: [], materials: [] };
  }

  const c0 = firstLower[0] || '';
  const c1 = firstLower[1] || '';
  const c2 = firstLower[2] || '';
  const c3 = firstLower[3] || '';
  const hasHeader =
    c0 === 'id' ||
    c1 === 'job type' ||
    c1 === 'job' ||
    c2 === 'entry type' ||
    c3 === 'material name' ||
    c3 === 'material';

  const startIdx = hasHeader ? 1 : 0;
  let colId = 0;
  let colJobType = 1; // Column B
  let colMaterialName = 3; // Column D
  let colUnit = 4;
  let colRate = 5;
  let colCreatedAt = 6;

  if (hasHeader) {
    const foundId = firstLower.findIndex(h => h === 'id');
    const foundJob = firstLower.findIndex(h => h === 'job type' || h === 'job' || h.includes('job type'));
    const foundMat = firstLower.findIndex(h => h === 'material name' || h === 'material' || h.includes('material'));
    const foundUnit = firstLower.findIndex(h => h === 'unit');
    const foundRate = firstLower.findIndex(h => h.includes('rate') || h.includes('cost'));
    const foundCreated = firstLower.findIndex(h => h.includes('created'));
    if (foundId >= 0) colId = foundId;
    if (foundJob >= 0) colJobType = foundJob;
    if (foundMat >= 0) colMaterialName = foundMat;
    if (foundUnit >= 0) colUnit = foundUnit;
    if (foundRate >= 0) colRate = foundRate;
    if (foundCreated >= 0) colCreatedAt = foundCreated;
  }

  const jobTypeMap = new Map<string, string>();
  const materialMap = new Map<string, MaterialItem>();

  for (let i = startIdx; i < rows.length; i++) {
    const cols = rows[i] || [];
    const jobVal = String(cols[colJobType] ?? '').trim();
    if (jobVal && jobVal.toLowerCase() !== 'job type') {
      if (!jobTypeMap.has(jobVal.toLowerCase())) {
        jobTypeMap.set(jobVal.toLowerCase(), jobVal);
      }
    }

    const matVal = String(cols[colMaterialName] ?? '').trim();
    if (matVal && matVal.toLowerCase() !== 'material name') {
      const key = matVal.toLowerCase();
      if (!materialMap.has(key)) {
        const rawRate = String(cols[colRate] ?? '').replace(/[^0-9.-]/g, '');
        const unitCost = parseFloat(rawRate) || 0;
        const idVal = String(cols[colId] ?? '').trim() || `job-mat-row-${i + 1}`;
        materialMap.set(key, {
          id: idVal,
          name: matVal,
          category: '',
          unit: String(cols[colUnit] ?? '').trim() || 'Kg',
          stockQty: 0,
          reorderLevel: 5,
          unitCost,
          supplier: '',
          notes: 'Loaded from job sheet',
          createdAt: String(cols[colCreatedAt] ?? '').trim() || new Date().toISOString()
        });
      }
    }
  }

  return {
    jobTypes: Array.from(jobTypeMap.values()),
    materials: Array.from(materialMap.values()).reverse()
  };
}

export async function fetchLiveJobSheetCatalog(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: { jobTypes: string[]; materials: MaterialItem[] }; source: string }> {
  try {
    const res = await authFetch(`/api/job-sheet-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && result.data) {
        return {
          data: {
            jobTypes: Array.isArray(result.data.jobTypes) ? result.data.jobTypes : [],
            materials: Array.isArray(result.data.materials) ? result.data.materials : []
          },
          source: result.source || 'live_google_sheet_job'
        };
      }
    }
  } catch (err) {
    console.warn('Backend /api/job-sheet-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const urls = [
      ...(sheetId === MASTER_SPREADSHEET_ID
        ? [`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=164186319`]
        : []),
      `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('job')}`
    ];

    for (const url of urls) {
      try {
        const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToJobSheetCatalog(csvText);
          if (parsed.jobTypes.length > 0 || parsed.materials.length > 0) {
            return { data: parsed, source: 'live_google_sheet_job_direct' };
          }
        }
      } catch (err) {
        console.warn('Direct job sheet fetch failed:', err);
      }
    }
  }

  return { data: { jobTypes: [], materials: [] }, source: 'empty_job_sheet' };
}

export function parseCsvToTaskTitles(csvText: string): string[] {
  const withoutBom = (csvText || '').replace(/^\uFEFF/, '');
  if (!withoutBom.trim()) return [];

  const parseResult = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: true
  });
  const rows = parseResult.data || [];
  if (rows.length === 0) return [];

  const firstLower = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
  // Guard against unrelated fallback tabs (Sheet1, Sheet4, Task Management)
  if (
    firstLower.some(
      h =>
        h === 'worker name' ||
        h === 'name of tapper' ||
        h === 'site//block' ||
        h === 'latex' ||
        h === 'scrap' ||
        h === 'assigned to' ||
        h === 'reply note'
    )
  ) {
    return [];
  }

  const hasHeader = firstLower.some(
    h => h === 'task title' || h === 'title' || h === 'task name' || h.includes('task title')
  );
  const startIdx = hasHeader ? 1 : 0;

  let colTitle = 1;
  if (hasHeader) {
    const found = firstLower.findIndex(
      h => h === 'task title' || h === 'title' || h === 'task name' || h.includes('task title')
    );
    if (found >= 0) colTitle = found;
  } else if ((rows[0] || []).length === 1) {
    colTitle = 0;
  }

  const map = new Map<string, string>();
  for (let i = startIdx; i < rows.length; i++) {
    const val = String(rows[i]?.[colTitle] ?? '').trim();
    if (!val) continue;
    const lower = val.toLowerCase();
    if (lower === 'task title' || lower === 'title' || lower === 'task name') continue;
    if (!map.has(lower)) {
      map.set(lower, val);
    }
  }
  return Array.from(map.values());
}

export async function fetchLiveTaskTitles(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: string[]; source: string }> {
  try {
    const res = await authFetch(`/api/task-titles-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_task_titles' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/task-titles-data failed:', err);
  }

  const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;

  if (!sheetIdMatch || sheetId === MASTER_SPREADSHEET_ID) {
    try {
      const scriptUrl = getEffectiveAppsScriptUrl();
      if (scriptUrl) {
        const sep = scriptUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${scriptUrl}${sep}sheet=taskTitle&t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json?.success && Array.isArray(json.rows)) {
            const rows = json.rows as Array<Record<string, any>>;
            const isFallback =
              rows.length > 0 &&
              Object.prototype.hasOwnProperty.call(rows[0], 'Worker Name') &&
              !Object.prototype.hasOwnProperty.call(rows[0], 'Task Title');
            if (!isFallback) {
              const map = new Map<string, string>();
              rows.forEach(row => {
                const title = String(row['Task Title'] ?? row['Title'] ?? row['Task Name'] ?? '').trim();
                if (title && !map.has(title.toLowerCase())) {
                  map.set(title.toLowerCase(), title);
                }
              });
              return { data: Array.from(map.values()), source: 'live_apps_script_task_titles' };
            }
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Task Titles')}`;
    try {
      const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const csvText = await response.text();
        const parsed = parseCsvToTaskTitles(csvText);
        if (parsed.length > 0) {
          return { data: parsed, source: 'live_google_sheet_task_titles_direct' };
        }
      }
    } catch (err) {
      console.warn('Direct Task Titles sheet fetch failed:', err);
    }
  }

  return { data: [], source: 'empty_task_titles_sheet' };
}

export function parseCsvToMaterialRecords(csvText: string): MaterialItem[] {
  const withoutBom = (csvText || '').replace(/^\uFEFF/, '');
  if (!withoutBom.trim()) return [];

  const parseResult = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: false
  });

  const rows = (parseResult.data || []).filter(r => Array.isArray(r) && r.some(c => String(c || '').trim() !== ''));
  if (rows.length === 0) return [];

  const firstLower = rows[0].map(c => String(c || '').trim().toLowerCase());
  if (firstLower.some(h => h === 'name of tapper' || h === 'site//block' || h === 'latex' || h === 'scrap')) {
    return [];
  }

  const hasHeader = firstLower.some(
    h =>
      h === 'id' ||
      h === 'material name' ||
      h === 'material' ||
      h === 'name' ||
      h === 'unit' ||
      h.includes('rate') ||
      h.includes('stock')
  );

  const startIdx = hasHeader ? 1 : 0;
  let colId = 0;
  let colName = 1;
  let colUnit = 2;
  let colStock = 3;
  let colReorder = 4;
  let colRate = 5;
  let colSupplier = 6;
  let colNotes = 7;
  let colCreated = 8;
  let colUpdated = 9;

  if (hasHeader) {
    const findCol = (candidates: string[], fallbackIdx: number) => {
      const idx = firstLower.findIndex(h => candidates.some(c => h === c || h.includes(c)));
      return idx >= 0 ? idx : fallbackIdx;
    };
    colId = findCol(['id'], 0);
    colName = findCol(['material name', 'material', 'name'], 1);
    colUnit = findCol(['unit'], 2);
    colStock = findCol(['current stock', 'stock qty', 'stock'], 3);
    colReorder = findCol(['reorder level', 'reorder'], 4);
    colRate = findCol(['rate / unit', 'unit cost', 'rate', 'cost'], 5);
    colSupplier = findCol(['supplier', 'vendor'], 6);
    colNotes = findCol(['notes', 'remark'], 7);
    colCreated = findCol(['created at', 'created'], 8);
    colUpdated = findCol(['updated at', 'updated'], 9);
  }

  const toNum = (val: unknown) => {
    const clean = String(val ?? '').replace(/[^0-9.-]/g, '');
    const n = parseFloat(clean);
    return Number.isNaN(n) ? 0 : n;
  };

  const materialMap = new Map<string, MaterialItem>();
  for (let i = startIdx; i < rows.length; i++) {
    const cols = rows[i] || [];
    let name = String(cols[colName] ?? '').trim();
    if (!name && !hasHeader && cols.length === 1) {
      name = String(cols[0] ?? '').trim();
    }
    if (!name || name.toLowerCase() === 'material name') continue;

    const key = name.toLowerCase();
    if (materialMap.has(key)) continue;

    materialMap.set(key, {
      id: String(cols[colId] ?? '').trim() || `mat-sheet-row-${i + 1}`,
      name,
      category: '',
      unit: String(cols[colUnit] ?? '').trim() || 'Kg',
      stockQty: toNum(cols[colStock]),
      reorderLevel: cols[colReorder] !== undefined && String(cols[colReorder]).trim() !== '' ? toNum(cols[colReorder]) : 5,
      unitCost: toNum(cols[colRate]),
      supplier: String(cols[colSupplier] ?? '').trim(),
      notes: String(cols[colNotes] ?? '').trim() || 'Loaded from MATERIALS sheet',
      createdAt: String(cols[colCreated] ?? '').trim() || new Date().toISOString(),
      updatedAt: String(cols[colUpdated] ?? '').trim() || undefined
    });
  }

  return Array.from(materialMap.values()).reverse();
}

export async function fetchLiveMaterialRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: MaterialItem[]; source: string }> {
  try {
    const res = await authFetch(`/api/materials-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_materials' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/materials-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const urls = [
      ...(sheetId === MASTER_SPREADSHEET_ID
        ? [`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=1627574466`]
        : []),
      `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('MATERIALS')}`
    ];

    for (const url of urls) {
      try {
        const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToMaterialRecords(csvText);
          if (parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet_materials_direct' };
          }
        }
      } catch (err) {
        console.warn('Direct MATERIALS sheet fetch failed:', err);
      }
    }
  }

  return { data: [], source: 'empty_materials_sheet' };
}

export function parseCsvToJobWorkPageRecords(csvText: string): JobWorkRecord[] {
  const withoutBom = (csvText || '').replace(/^\uFEFF/, '');
  if (!withoutBom.trim()) return [];

  const parseResult = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: false
  });

  const rows = (parseResult.data || []).filter(r => Array.isArray(r) && r.some(c => String(c || '').trim() !== ''));
  if (rows.length < 2) return [];

  const firstLower = rows[0].map(c => String(c || '').trim().toLowerCase());
  if (firstLower.some(h => h === 'name of tapper' || h === 'site//block' || h === 'latex' || h === 'scrap')) {
    return [];
  }

  const hasHeader =
    firstLower.some(h => h === 'date' || h === 'id' || h === 'sl no' || h === 'job id') &&
    (firstLower.some(h => h.includes('job type') || h === 'job' || h.includes('work type')) ||
      firstLower.some(h => h.includes('site') || h.includes('block')) ||
      firstLower.some(h => h.includes('worker') || h.includes('contractor') || h.includes('employe')));
  if (!hasHeader) return [];

  const findCol = (candidates: string[]) => {
    const exact = firstLower.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    return firstLower.findIndex(h => candidates.some(c => h.includes(c)));
  };

  const colId = findCol(['id', 'job id', 'sl no']);
  const colDate = findCol(['date']);
  const colSite = findCol(['site // block', 'site / block', 'site/block', 'site', 'block', 'location']);
  const colJobType = findCol(['job type', 'job', 'work type']);
  const colWorker = findCol(['worker / contractor', 'worker', 'contractor', 'employee name', 'employe name']);
  const colMon = findCol(['monitoring staff', 'monitoring']);
  const colAcc = findCol(['accounting staff', 'accounting', 'accountant']);
  const colMatName = findCol(['material name', 'material used', 'material']);
  const colMatQty = findCol(['material qty', 'quantity', 'qty']);
  const colMatCost = findCol(['material cost (inr)', 'material cost', 'mat cost']);
  const colUnitsDone = findCol(['units done', 'no of trees', 'trees done']);
  const colUnitType = findCol(['unit']);
  const colRate = findCol(['rate / unit', 'rate/unit', 'rate']);
  const colLabor = findCol(['labour (inr)', 'labor (inr)', 'labor cost', 'labour', 'salary', 'salaries', 'wages']);
  const colOther = findCol(['other (inr)', 'other exp', 'other']);
  const colTotal = findCol(['total expense (inr)', 'total amount', 'total']);
  const colStatus = findCol(['status']);
  const colRemarks = findCol(['remarks', 'remark', 'notes']);

  const cell = (cols: string[], idx: number) => (idx >= 0 ? String(cols[idx] ?? '').trim() : '');
  const toNum = (val: unknown) => {
    const clean = String(val ?? '').replace(/[^0-9.-]/g, '');
    const n = parseFloat(clean);
    return Number.isNaN(n) ? 0 : n;
  };

  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const toDashDate = (iso: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const [y, m, d] = iso.split('-').map(Number);
    const mon = shortMonths[m - 1] || String(m).padStart(2, '0');
    return `${String(d).padStart(2, '0')}-${mon}-${String(y).slice(-2)}`;
  };

  const records: JobWorkRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const site = cell(cols, colSite);
    const jobType = cell(cols, colJobType);
    const worker = cell(cols, colWorker);
    const rawDate = cell(cols, colDate);
    if (!site && !jobType && !worker) continue;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? toDashDate(isoDate) : rawDate || isoDate;
    const unitsDone = colUnitsDone >= 0 ? toNum(cols[colUnitsDone]) : 0;
    const laborCost = colLabor >= 0 ? toNum(cols[colLabor]) : 0;
    const materialCost = colMatCost >= 0 ? toNum(cols[colMatCost]) : 0;
    const otherExp = colOther >= 0 ? toNum(cols[colOther]) : 0;
    let totalAmount = colTotal >= 0 ? toNum(cols[colTotal]) : 0;
    if (totalAmount === 0) totalAmount = Math.round((laborCost + materialCost + otherExp) * 100) / 100;
    let ratePerUnit = colRate >= 0 ? toNum(cols[colRate]) : 0;
    if (ratePerUnit === 0 && unitsDone > 0) ratePerUnit = Math.round((laborCost / unitsDone) * 100) / 100;
    const rawStatus = cell(cols, colStatus).toLowerCase();
    const status: 'Completed' | 'In Progress' | 'Verified' =
      rawStatus === 'verified' ? 'Verified' : rawStatus === 'in progress' ? 'In Progress' : 'Completed';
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
      status,
      remarks: cell(cols, colRemarks)
    });
  }

  return records.reverse();
}

export async function fetchLiveJobWorkPageRecords(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<{ data: JobWorkRecord[]; source: string }> {
  try {
    const res = await authFetch(`/api/job-work-page-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        return { data: result.data, source: result.source || 'live_google_sheet_job_work' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/job-work-page-data failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;
    const urls = [
      ...(sheetId === MASTER_SPREADSHEET_ID
        ? [`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=795050134`]
        : []),
      `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('job work')}`
    ];

    for (const url of urls) {
      try {
        const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToJobWorkPageRecords(csvText);
          if (parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet_job_work_direct' };
          }
        }
      } catch (err) {
        console.warn('Direct job work sheet fetch failed:', err);
      }
    }
  }

  return { data: [], source: 'empty_job_work_sheet' };
}

export interface LiveAttendanceDataResult {
  attendanceRecords: AttendanceRecord[];
  attendanceAdvances: AdvanceRecord[];
  attendanceIncentives: AttendanceIncentiveRecord[];
  attendanceProfiles: Record<string, AttendanceEmployeeProfile>;
  source: string;
}

function calcAttWorkedMinutes(inTime: string, outTime: string): number {
  const parseM = (hhmm: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const s = parseM(inTime);
  const e = parseM(outTime);
  if (s === null || e === null) return 0;
  return e >= s ? e - s : 24 * 60 - s + e;
}

export function parseCsvToAttendanceData(csvContent: string): Omit<LiveAttendanceDataResult, 'source'> {
  const withoutBom = (csvContent || '').replace(/^\uFEFF/, '');
  if (!withoutBom.trim()) {
    return { attendanceRecords: [], attendanceAdvances: [], attendanceIncentives: [], attendanceProfiles: {} };
  }

  const parsed = Papa.parse<string[]>(withoutBom, { skipEmptyLines: true });
  const rows = parsed.data || [];
  if (rows.length < 2) {
    return { attendanceRecords: [], attendanceAdvances: [], attendanceIncentives: [], attendanceProfiles: {} };
  }

  return parseAttendanceMatrixRows(rows);
}

function parseAttendanceMatrixRows(rows: string[][]): Omit<LiveAttendanceDataResult, 'source'> {
  const attendanceRecords: AttendanceRecord[] = [];
  const attendanceAdvances: AdvanceRecord[] = [];
  const attendanceIncentives: AttendanceIncentiveRecord[] = [];
  const attendanceProfiles: Record<string, AttendanceEmployeeProfile> = {};

  if (!rows || rows.length < 2) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }

  const headers = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
  // Guard against unrelated fallback tabs like Sheet1 / Sheet4
  if (headers.some(h => h === 'worker name' || h === 'name of tapper' || h === 'site//block')) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }
  const looksLikeAttendance =
    headers.some(h => h === 'entry type' || h === 'record type') &&
    headers.some(h => h === 'employee name' || h === 'staff name' || h === 'in time');
  if (!looksLikeAttendance) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxEntryType = findCol(['entry type', 'record type', 'type'], 1);
  const idxDate = findCol(['date'], 2);
  const idxMonth = findCol(['month'], 3);
  const idxEmpId = findCol(['employee id', 'emp id'], 4);
  const idxEmpName = findCol(['employee name', 'staff name', 'name'], 5);
  const idxStatus = findCol(['status'], 6);
  const idxInTime = findCol(['in time', 'in'], 7);
  const idxOutTime = findCol(['out time', 'out'], 8);
  const idxWorkedMins = findCol(['worked minutes', 'minutes'], 9);
  const idxAmount = findCol(['amount', 'salary'], 11);
  const idxModeOrRole = findCol(['payment mode / role', 'payment mode', 'mode', 'role'], 12);
  const idxAllowedOff = findCol(['allowed off days', 'allowed off', 'paid off'], 13);
  const idxRemarks = findCol(['remarks / reason', 'remarks', 'reason', 'note'], 14);
  const idxUpdatedBy = findCol(['updated by', 'created by'], 15);
  const idxCreated = findCol(['created at', 'created'], 16);
  const idxUpdated = findCol(['updated at', 'updated'], 17);

  const fmtDisp = (iso: string) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };
  const normStatus = (raw: string): AttendanceStatus => {
    const s = raw.trim().toLowerCase();
    if (s === 'half day' || s === 'half-day' || s === 'half') return 'Half Day';
    if (s === 'off' || s === 'leave' || s === 'week off') return 'Off';
    if (s === 'absent' || s === 'ab') return 'Absent';
    return 'Present';
  };
  const normPayMode = (raw: string): AdvanceRecord['paymentMode'] => {
    const s = raw.trim().toLowerCase();
    if (s === 'upi') return 'UPI';
    if (s.includes('bank')) return 'Bank Transfer';
    if (s.includes('deduct') || s.includes('salary')) return 'Salary Deduction';
    return 'Cash';
  };

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const id = String(cols[idxId] || '').trim();
    const entryTypeRaw = String(cols[idxEntryType] || '').trim().toLowerCase();
    const empName = String(cols[idxEmpName] || '').trim();
    if (!empName && !id) continue;

    const rawDate = String(cols[idxDate] || '').trim();
    const isoDate = rawDate ? parseDateToIso(rawDate) || rawDate : '';
    const rawMonth = String(cols[idxMonth] || '').trim() || (isoDate ? isoDate.slice(0, 7) : '');
    const empId = String(cols[idxEmpId] || '').trim() || `staff-sheet-${empName.toLowerCase().replace(/\s+/g, '-')}`;
    const statusRaw = String(cols[idxStatus] || '').trim();
    const amountNum = parseFloat(String(cols[idxAmount] || '').replace(/[^0-9.-]/g, '')) || 0;
    const modeOrRole = String(cols[idxModeOrRole] || '').trim();
    const remarks = String(cols[idxRemarks] || '').trim();
    const updatedBy = String(cols[idxUpdatedBy] || '').trim();
    const createdAt = String(cols[idxCreated] || '').trim() || new Date().toISOString();
    const updatedAt = String(cols[idxUpdated] || '').trim() || createdAt;

    if (entryTypeRaw.includes('monthly payroll') || id.startsWith('pay-')) {
      continue;
    }

    if (entryTypeRaw.includes('advance') || id.startsWith('adv-')) {
      const isRepayment =
        entryTypeRaw.includes('repayment') || statusRaw.toLowerCase().includes('repayment');
      attendanceAdvances.push({
        id: id || `adv-att-row-${i + 1}`,
        date: fmtDisp(isoDate) || rawDate,
        isoDate,
        workerName: empName,
        site: 'Office / Payroll',
        type: isRepayment ? 'repayment' : 'advance',
        amount: amountNum,
        paymentMode: normPayMode(modeOrRole),
        note: remarks,
        createdAt,
        updatedAt,
        source: 'attendance'
      });
      continue;
    }

    if (entryTypeRaw.includes('incentive') || id.startsWith('inc-')) {
      attendanceIncentives.push({
        id: id || `inc-row-${i + 1}`,
        employeeId: empId,
        employeeName: empName,
        month: rawMonth || (isoDate ? isoDate.slice(0, 7) : ''),
        date: isoDate,
        amount: amountNum,
        reason: remarks || 'Monthly Performance Incentive',
        createdAt,
        createdBy: updatedBy || undefined
      });
      continue;
    }

    if (entryTypeRaw.includes('profile') || id.startsWith('prof-')) {
      const [rolePart, deptPart] = modeOrRole.split('|').map(s => s.trim());
      const rawAllowed = String(cols[idxAllowedOff] || '').trim();
      const parsedAllowed = parseFloat(rawAllowed.replace(/[^0-9.-]/g, ''));
      const allowedOff = rawAllowed !== '' && Number.isFinite(parsedAllowed) ? Math.max(0, parsedAllowed) : 2;
      const rawAmount = String(cols[idxAmount] || '').trim();
      attendanceProfiles[empId] = {
        employeeId: empId,
        employeeName: empName,
        ...(rawAmount !== '' ? { monthlySalary: amountNum } : {}),
        allowedOffDays: allowedOff,
        role: rolePart || '',
        department: deptPart || '',
        status: statusRaw.toLowerCase().includes('inactive') ? 'Inactive' : 'Active',
        updatedAt
      };
      continue;
    }

    if (isoDate && empName) {
      const status = normStatus(statusRaw);
      const inTime = String(cols[idxInTime] || '').trim();
      const outTime = String(cols[idxOutTime] || '').trim();
      const rawWorked = parseFloat(String(cols[idxWorkedMins] || '').replace(/[^0-9.-]/g, ''));
      const workedMinutes = Number.isFinite(rawWorked)
        ? rawWorked
        : status === 'Present' || status === 'Half Day'
        ? calcAttWorkedMinutes(inTime, outTime)
        : 0;
      attendanceRecords.push({
        id: id || `att-${isoDate}-${empId}`,
        employeeId: empId,
        employeeName: empName,
        date: isoDate,
        status,
        inTime,
        outTime,
        workedMinutes,
        remarks,
        updatedAt,
        updatedBy: updatedBy || undefined
      });
    }
  }

  return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
}

export async function fetchLiveAttendanceData(
  targetUrl: string = DEFAULT_SHEET_URL
): Promise<LiveAttendanceDataResult> {
  try {
    const res = await authFetch(`/api/attendance-data?url=${encodeURIComponent(targetUrl)}`, { cache: 'no-store' });
    if (res.ok) {
      const result = await res.json();
      if (result.success) {
        return {
          attendanceRecords: Array.isArray(result.attendanceRecords) ? result.attendanceRecords : [],
          attendanceAdvances: Array.isArray(result.attendanceAdvances) ? result.attendanceAdvances : [],
          attendanceIncentives: Array.isArray(result.attendanceIncentives) ? result.attendanceIncentives : [],
          attendanceProfiles:
            result.attendanceProfiles && typeof result.attendanceProfiles === 'object'
              ? result.attendanceProfiles
              : {},
          source: result.source || 'live_google_sheet_attendance'
        };
      }
    }
  } catch (err) {
    console.warn('Backend /api/attendance-data failed:', err);
  }

  const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = sheetIdMatch?.[1] || MASTER_SPREADSHEET_ID;

  if (!sheetIdMatch || sheetId === MASTER_SPREADSHEET_ID) {
    try {
      const scriptUrl = getEffectiveAppsScriptUrl();
      if (scriptUrl) {
        const sep = scriptUrl.includes('?') ? '&' : '?';
        const scriptRes = await fetch(`${scriptUrl}${sep}sheet=attendance`, {
          redirect: 'follow',
          cache: 'no-store'
        });
        if (scriptRes.ok) {
          const text = await scriptRes.text();
          const json = JSON.parse(text);
          if (json?.success !== false && Array.isArray(json?.rows)) {
            const rows = json.rows as Array<Record<string, any>>;
            const isSheet4Fallback =
              rows.length > 0 &&
              Object.prototype.hasOwnProperty.call(rows[0], 'Worker Name') &&
              !Object.prototype.hasOwnProperty.call(rows[0], 'Entry Type') &&
              !Object.prototype.hasOwnProperty.call(rows[0], 'Employee Name');
            if (!isSheet4Fallback) {
              if (rows.length === 0) {
                return {
                  attendanceRecords: [],
                  attendanceAdvances: [],
                  attendanceIncentives: [],
                  attendanceProfiles: {},
                  source: 'live_apps_script_attendance_direct'
                };
              }
              const headers = Object.keys(rows[0]);
              const matrix: string[][] = [
                headers,
                ...rows.map(r => headers.map(h => String(r[h] ?? '')))
              ];
              return {
                ...parseAttendanceMatrixRows(matrix),
                source: 'live_apps_script_attendance_direct'
              };
            }
          }
        }
      }
    } catch (err) {
      console.warn('Direct Apps Script Attendance fetch failed:', err);
    }
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    for (const tabTitle of ['Attendance', 'Attendance & Payroll']) {
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabTitle)}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors', cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToAttendanceData(csvText);
          if (
            parsed.attendanceRecords.length > 0 ||
            parsed.attendanceAdvances.length > 0 ||
            parsed.attendanceIncentives.length > 0 ||
            Object.keys(parsed.attendanceProfiles).length > 0
          ) {
            return { ...parsed, source: 'live_google_sheet_attendance_direct' };
          }
        }
      } catch (err) {
        console.warn('Direct Attendance sheet fetch failed:', err);
      }
    }
  }

  return {
    attendanceRecords: [],
    attendanceAdvances: [],
    attendanceIncentives: [],
    attendanceProfiles: {},
    source: 'empty_attendance_sheet'
  };
}


