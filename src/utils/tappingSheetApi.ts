import { MasterEntityRecord } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const TAPPING_SHEET_TITLE = 'Tapping';
export const TAPPING_HEADERS = ['ID', 'Tapping Name', 'Next Tapping Day', 'Remarks', 'Created At'];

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

export async function resolveTappingSheetInfo(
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
    return t === 'tapping' || t === 'tappings' || t === 'tapping system';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('tapping') && !t.includes('sheet1');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Tapping page not found in Google Sheet.');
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
              title: TAPPING_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Tapping page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || TAPPING_SHEET_TITLE
  };
}

async function fetchTappingValues(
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
    throw new Error(`Failed to read Tapping page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureTappingHeaders(
  accessToken: string,
  sheetTitle: string,
  sheetId: number,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchTappingValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:E1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [TAPPING_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Tapping headers (${res.status}): ${errBody}`);
    }
    return [TAPPING_HEADERS];
  }

  const headerLower = rows[0].map(c => String(c || '').trim().toLowerCase());
  if (!headerLower.some(h => h.includes('next tapping') || h === 'next' || h === 'parent')) {
    const insertUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`;
    const insertRes = await fetch(insertUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        requests: [
          {
            insertDimension: {
              range: {
                sheetId,
                dimension: 'COLUMNS',
                startIndex: 2,
                endIndex: 3
              },
              inheritFromBefore: true
            }
          }
        ]
      })
    });
    if (insertRes.ok) {
      const c1Range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!C1`);
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${c1Range}?valueInputOption=USER_ENTERED`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ values: [['Next Tapping Day']] })
      });
      return await fetchTappingValues(accessToken, sheetTitle, spreadsheetId);
    }
  }
  return rows;
}

export function parseTappingMatrix(rows: string[][]): MasterEntityRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxName = findCol(['tapping name', 'tapping', 'name'], 1);
  const idxNext = headers.findIndex(h => h.includes('next tapping') || h === 'next' || h === 'parent');
  const idxRemarks = findCol(['remarks', 'remark', 'description', 'note'], idxNext >= 0 ? 3 : 2);
  const idxCreated = findCol(['created'], idxNext >= 0 ? 4 : 3);

  const records: MasterEntityRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const name = String(cols[idxName] || '').trim();
    if (!name) continue;
    const id = String(cols[idxId] || `tapping-sheet-row-${i + 1}`).trim();
    records.push({
      id,
      category: 'tapping',
      name,
      parentName: idxNext >= 0 ? String(cols[idxNext] || '').trim() || undefined : undefined,
      extraInfo: String(cols[idxRemarks] || '').trim() || undefined,
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readTappingsFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<MasterEntityRecord[]> {
  const { sheetId, title } = await resolveTappingSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTappingHeaders(accessToken, title, sheetId, spreadsheetId);
  return parseTappingMatrix(rows);
}

export async function appendTappingToGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { sheetId, title } = await resolveTappingSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTappingHeaders(accessToken, title, sheetId, spreadsheetId);
  const existing = parseTappingMatrix(rows);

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
    throw new Error(`Failed to append tapping to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateTappingInGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  previousName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { sheetId, title } = await resolveTappingSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTappingHeaders(accessToken, title, sheetId, spreadsheetId);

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
    await appendTappingToGoogleSheet(accessToken, record, spreadsheetId);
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
    throw new Error(`Failed to update tapping in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteTappingFromGoogleSheet(
  accessToken: string,
  recordId: string,
  tappingName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveTappingSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchTappingValues(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (rowIdx === -1 && tappingName) {
    const targetLower = tappingName.trim().toLowerCase();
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
    throw new Error(`Failed to delete tapping from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncTappingsToGoogleSheet(
  accessToken: string,
  localTappings: MasterEntityRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: MasterEntityRecord[]; sheetTitle: string }> {
  const { sheetId, title } = await resolveTappingSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTappingHeaders(accessToken, title, sheetId, spreadsheetId);
  const existing = parseTappingMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));
  const existingNames = new Set(existing.map(r => r.name.trim().toLowerCase()));

  const missing = localTappings.filter(
    t => !existingIds.has(t.id) && !existingNames.has(t.name.trim().toLowerCase())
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
      throw new Error(`Failed to sync tappings to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readTappingsFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
