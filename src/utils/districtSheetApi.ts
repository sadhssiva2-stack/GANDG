import { MasterEntityRecord } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const DISTRICT_SHEET_TITLE = 'District';
export const DISTRICT_HEADERS = ['ID', 'District Name', 'State', 'Remarks', 'Created At'];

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

function recordToRow(rec: MasterEntityRecord): string[] {
  return [
    rec.id,
    rec.name,
    rec.parentName || '',
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveDistrictSheetInfo(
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
    return t === 'district' || t === 'districts';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => (s.properties?.title || '').toLowerCase().includes('district'));
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('District page not found in Google Sheet.');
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
              title: DISTRICT_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create District page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || DISTRICT_SHEET_TITLE
  };
}

async function fetchDistrictValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:E`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read District page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureDistrictHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchDistrictValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:E1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [DISTRICT_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize District headers (${res.status}): ${errBody}`);
    }
    return [DISTRICT_HEADERS];
  }
  return rows;
}

export function parseDistrictMatrix(rows: string[][]): MasterEntityRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxName = findCol(['district name', 'district', 'name'], 1);
  const idxState = findCol(['state', 'parent'], 2);
  const idxRemarks = findCol(['remarks', 'remark', 'description', 'note'], 3);
  const idxCreated = findCol(['created'], 4);

  const records: MasterEntityRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const name = String(cols[idxName] || '').trim();
    if (!name) continue;
    const id = String(cols[idxId] || `district-sheet-row-${i + 1}`).trim();
    records.push({
      id,
      category: 'district',
      name,
      parentName: String(cols[idxState] || '').trim() || undefined,
      extraInfo: String(cols[idxRemarks] || '').trim() || undefined,
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readDistrictsFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<MasterEntityRecord[]> {
  const { title } = await resolveDistrictSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDistrictHeaders(accessToken, title, spreadsheetId);
  return parseDistrictMatrix(rows);
}

export async function appendDistrictToGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveDistrictSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDistrictHeaders(accessToken, title, spreadsheetId);
  const existing = parseDistrictMatrix(rows);

  const dup = existing.some(
    r => r.id === record.id || r.name.trim().toLowerCase() === record.name.trim().toLowerCase()
  );
  if (dup) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:E`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [recordToRow(record)]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to append district to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateDistrictInGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  previousName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveDistrictSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDistrictHeaders(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === record.id);
  if (rowIdx === -1 && previousName) {
    const prevLower = previousName.trim().toLowerCase();
    rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[1] || '').trim().toLowerCase() === prevLower);
  }
  if (rowIdx === -1) {
    const nameLower = record.name.trim().toLowerCase();
    rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[1] || '').trim().toLowerCase() === nameLower);
  }

  if (rowIdx === -1) {
    await appendDistrictToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:E${rowNum}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values: [recordToRow(record)] })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to update district in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteDistrictFromGoogleSheet(
  accessToken: string,
  recordId: string,
  districtName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveDistrictSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchDistrictValues(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (rowIdx === -1 && districtName) {
    const targetLower = districtName.trim().toLowerCase();
    rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[1] || '').trim().toLowerCase() === targetLower);
  }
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
    throw new Error(`Failed to delete district from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncDistrictsToGoogleSheet(
  accessToken: string,
  localDistricts: MasterEntityRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: MasterEntityRecord[]; sheetTitle: string }> {
  const { title } = await resolveDistrictSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDistrictHeaders(accessToken, title, spreadsheetId);
  const existing = parseDistrictMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));
  const existingNames = new Set(existing.map(r => r.name.trim().toLowerCase()));

  const missing = localDistricts.filter(
    d => !existingIds.has(d.id) && !existingNames.has(d.name.trim().toLowerCase())
  );

  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:E`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: [...missing].reverse().map(recordToRow)
      })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync districts to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readDistrictsFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
