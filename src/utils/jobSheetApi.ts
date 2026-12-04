import { MaterialItem } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const JOB_SHEET_TITLE = 'job';
export const JOB_SHEET_GID = '164186319';
export const JOB_SHEET_HEADERS = [
  'ID',
  'Job Type',
  'Entry Type',
  'Material Name',
  'Category',
  'Unit',
  'Rate / Unit',
  'Created At'
];

export interface JobSheetCatalog {
  jobTypes: string[];
  materials: MaterialItem[];
}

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

function isJobSheetHeaderRow(cols: string[]): boolean {
  const c0 = String(cols[0] || '').trim().toLowerCase();
  const c1 = String(cols[1] || '').trim().toLowerCase();
  const c2 = String(cols[2] || '').trim().toLowerCase();
  const c3 = String(cols[3] || '').trim().toLowerCase();
  return (
    c0 === 'id' ||
    c1 === 'job type' ||
    c1 === 'job' ||
    c2 === 'entry type' ||
    c3 === 'material name' ||
    c3 === 'material'
  );
}

function buildRowFromHeaders(
  headerRow: string[] | undefined,
  valByHeader: Record<string, string | number>,
  fallbackRow: (string | number)[]
): (string | number)[] {
  if (!headerRow || headerRow.length === 0 || !isJobSheetHeaderRow(headerRow)) {
    return fallbackRow;
  }
  const len = Math.max(headerRow.length, fallbackRow.length);
  const out: (string | number)[] = [];
  for (let i = 0; i < len; i++) {
    const norm = String(headerRow[i] || '').trim().toLowerCase();
    if (norm && Object.prototype.hasOwnProperty.call(valByHeader, norm)) {
      out.push(valByHeader[norm]);
    } else {
      out.push(i < fallbackRow.length ? fallbackRow[i] : '');
    }
  }
  return out;
}

export function jobTypeToSheetRow(
  id: string,
  jobType: string,
  createdAt: string = new Date().toISOString(),
  headerRow?: string[]
): (string | number)[] {
  // Column A: ID, Column B: Job Type, Column C: Entry Type, Column D..G: blank, Column H: Created At
  const fallback: (string | number)[] = [id, jobType.trim(), 'Job Type', '', '', '', '', createdAt];
  return buildRowFromHeaders(
    headerRow,
    {
      id,
      'job type': jobType.trim(),
      job: jobType.trim(),
      'entry type': 'Job Type',
      'material name': '',
      material: '',
      category: '',
      unit: '',
      'rate / unit': '',
      'unit cost': '',
      'created at': createdAt,
      created: createdAt
    },
    fallback
  );
}

export function materialToJobSheetRow(mat: MaterialItem, headerRow?: string[]): (string | number)[] {
  const createdAt = mat.createdAt || new Date().toISOString();
  const fallback: (string | number)[] = [
    mat.id,
    '',
    'Material',
    mat.name.trim(),
    mat.category || '',
    mat.unit || '',
    Number(mat.unitCost) || 0,
    createdAt
  ];
  return buildRowFromHeaders(
    headerRow,
    {
      id: mat.id,
      'job type': '',
      job: '',
      'entry type': 'Material',
      'material name': mat.name.trim(),
      material: mat.name.trim(),
      category: mat.category || '',
      unit: mat.unit || '',
      'rate / unit': Number(mat.unitCost) || 0,
      'unit cost': Number(mat.unitCost) || 0,
      'created at': createdAt,
      created: createdAt
    },
    fallback
  );
}

export async function resolveJobSheetInfo(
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
    return t === 'job' || t === 'jobs' || t === 'job sheet' || t === 'job types';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const byGid = sheets.find(s => String(s.properties?.sheetId ?? '') === JOB_SHEET_GID);
  if (byGid?.properties?.title && byGid.properties.sheetId !== undefined) {
    return { sheetId: byGid.properties.sheetId, title: byGid.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('job page not found in Google Sheet.');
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
              title: JOB_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create job page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || JOB_SHEET_TITLE
  };
}

async function fetchJobSheetValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:H`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read job page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureJobSheetHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchJobSheetValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:H1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [JOB_SHEET_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize job sheet headers (${res.status}): ${errBody}`);
    }
    return [JOB_SHEET_HEADERS];
  }
  return rows;
}

export function parseJobSheetMatrix(rows: string[][]): JobSheetCatalog {
  if (!rows || rows.length === 0) return { jobTypes: [], materials: [] };

  const firstRow = rows[0] || [];
  const hasHeader = isJobSheetHeaderRow(firstRow);
  const startIdx = hasHeader ? 1 : 0;

  let colId = 0;
  let colJobType = 1; // Column B
  let colMaterialName = 3; // Column D
  let colUnit = 5;
  let colRate = 6;
  let colCreatedAt = 7;

  if (hasHeader) {
    const headers = firstRow.map(h => String(h || '').trim().toLowerCase());
    const foundId = headers.findIndex(h => h === 'id');
    const foundJob = headers.findIndex(h => h === 'job type' || h === 'job' || h.includes('job type'));
    const foundMat = headers.findIndex(h => h === 'material name' || h === 'material' || h.includes('material'));
    const foundUnit = headers.findIndex(h => h === 'unit');
    const foundRate = headers.findIndex(h => h.includes('rate') || h.includes('cost'));
    const foundCreated = headers.findIndex(h => h.includes('created'));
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

export async function readJobSheetCatalog(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<JobSheetCatalog> {
  const { title } = await resolveJobSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobSheetHeaders(accessToken, title, spreadsheetId);
  return parseJobSheetMatrix(rows);
}

export async function appendJobTypeToJobSheet(
  accessToken: string,
  jobTypeName: string,
  recordId?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID,
  createdAt?: string
): Promise<void> {
  const cleaned = jobTypeName.trim();
  if (!cleaned) return;
  const { title } = await resolveJobSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobSheetHeaders(accessToken, title, spreadsheetId);
  const existing = parseJobSheetMatrix(rows);

  if (existing.jobTypes.some(j => j.toLowerCase() === cleaned.toLowerCase())) {
    return;
  }

  const id = recordId || `jt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:H`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [jobTypeToSheetRow(id, cleaned, createdAt || new Date().toISOString(), rows[0])]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to save job type to job sheet (${res.status}): ${errBody}`);
  }
}

export async function appendMaterialToJobSheet(
  accessToken: string,
  material: MaterialItem,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const cleaned = material.name.trim();
  if (!cleaned) return;
  const { title } = await resolveJobSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobSheetHeaders(accessToken, title, spreadsheetId);
  const existing = parseJobSheetMatrix(rows);

  if (existing.materials.some(m => m.name.trim().toLowerCase() === cleaned.toLowerCase() || m.id === material.id)) {
    return;
  }

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:H`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [materialToJobSheetRow(material, rows[0])]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to save material to job sheet (${res.status}): ${errBody}`);
  }
}

export async function syncJobCatalogToGoogleSheet(
  accessToken: string,
  customJobTypes: string[],
  materials: MaterialItem[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; catalog: JobSheetCatalog; sheetTitle: string }> {
  const { title } = await resolveJobSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureJobSheetHeaders(accessToken, title, spreadsheetId);
  const existing = parseJobSheetMatrix(rows);

  const existingJobSet = new Set(existing.jobTypes.map(j => j.trim().toLowerCase()));
  const existingMatSet = new Set(existing.materials.map(m => m.name.trim().toLowerCase()));

  const newRows: (string | number)[][] = [];
  customJobTypes.forEach((jt, idx) => {
    const cleaned = (jt || '').trim();
    if (!cleaned || existingJobSet.has(cleaned.toLowerCase())) return;
    existingJobSet.add(cleaned.toLowerCase());
    newRows.push(jobTypeToSheetRow(`jt-${Date.now()}-${idx}`, cleaned, new Date().toISOString(), rows[0]));
  });

  [...materials].reverse().forEach(mat => {
    const cleaned = (mat.name || '').trim();
    if (!cleaned || existingMatSet.has(cleaned.toLowerCase())) return;
    existingMatSet.add(cleaned.toLowerCase());
    newRows.push(materialToJobSheetRow(mat, rows[0]));
  });

  if (newRows.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:H`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: newRows })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync job sheet catalog (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readJobSheetCatalog(accessToken, spreadsheetId);
  return { pushedCount: newRows.length, catalog: refreshed, sheetTitle: title };
}
