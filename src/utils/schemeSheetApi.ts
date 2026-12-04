import { MasterEntityRecord } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const SCHEME_SHEET_TITLE = 'Scheme';
export const SCHEME_HEADERS = ['ID', 'Scheme Name', 'Remarks', 'Created At'];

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
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveSchemeSheetInfo(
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
    return t === 'scheme' || t === 'schemes';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => (s.properties?.title || '').toLowerCase().includes('scheme'));
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Scheme page not found in Google Sheet.');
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
              title: SCHEME_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Scheme page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || SCHEME_SHEET_TITLE
  };
}

async function fetchSchemeValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:D`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Scheme page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureSchemeHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchSchemeValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:D1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [SCHEME_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Scheme headers (${res.status}): ${errBody}`);
    }
    return [SCHEME_HEADERS];
  }
  return rows;
}

export function parseSchemeMatrix(rows: string[][]): MasterEntityRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxName = findCol(['scheme name', 'scheme', 'name'], 1);
  const idxRemarks = findCol(['remarks', 'remark', 'description', 'note'], 2);
  const idxCreated = findCol(['created'], 3);

  const records: MasterEntityRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const name = String(cols[idxName] || '').trim();
    if (!name) continue;
    const id = String(cols[idxId] || `scheme-sheet-row-${i + 1}`).trim();
    records.push({
      id,
      category: 'scheme',
      name,
      extraInfo: String(cols[idxRemarks] || '').trim() || undefined,
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readSchemesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<MasterEntityRecord[]> {
  const { title } = await resolveSchemeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSchemeHeaders(accessToken, title, spreadsheetId);
  return parseSchemeMatrix(rows);
}

export async function appendSchemeToGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveSchemeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSchemeHeaders(accessToken, title, spreadsheetId);
  const existing = parseSchemeMatrix(rows);

  const dup = existing.some(
    r => r.id === record.id || r.name.trim().toLowerCase() === record.name.trim().toLowerCase()
  );
  if (dup) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:D`);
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
    throw new Error(`Failed to append scheme to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateSchemeInGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  previousName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveSchemeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSchemeHeaders(accessToken, title, spreadsheetId);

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
    await appendSchemeToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:D${rowNum}`);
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
    throw new Error(`Failed to update scheme in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteSchemeFromGoogleSheet(
  accessToken: string,
  recordId: string,
  schemeName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveSchemeSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchSchemeValues(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (rowIdx === -1 && schemeName) {
    const targetLower = schemeName.trim().toLowerCase();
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
    throw new Error(`Failed to delete scheme from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncSchemesToGoogleSheet(
  accessToken: string,
  localSchemes: MasterEntityRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: MasterEntityRecord[]; sheetTitle: string }> {
  const { title } = await resolveSchemeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSchemeHeaders(accessToken, title, spreadsheetId);
  const existing = parseSchemeMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));
  const existingNames = new Set(existing.map(r => r.name.trim().toLowerCase()));

  const missing = localSchemes.filter(
    s => !existingIds.has(s.id) && !existingNames.has(s.name.trim().toLowerCase())
  );

  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:D`);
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
      throw new Error(`Failed to sync schemes to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readSchemesFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
