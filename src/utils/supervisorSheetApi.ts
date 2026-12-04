import { MasterEntityRecord } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const SUPERVISOR_SHEET_TITLE = 'Supervisor';
export const SUPERVISOR_HEADERS = [
  'ID',
  'Supervisor Name',
  'Address',
  'Phone / Staff ID',
  'Remarks',
  'Created At'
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

function recordToRow(rec: MasterEntityRecord): string[] {
  return [
    rec.id,
    rec.name,
    rec.parentName || '',
    rec.codeOrPhone || '',
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveSupervisorSheetInfo(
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
    return t === 'supervisor' || t === 'supervisors';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => (s.properties?.title || '').toLowerCase().includes('supervisor'));
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Supervisor page not found in Google Sheet.');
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
              title: SUPERVISOR_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Supervisor page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || SUPERVISOR_SHEET_TITLE
  };
}

async function fetchSupervisorValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:F`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Supervisor page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureSupervisorHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchSupervisorValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:F1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [SUPERVISOR_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Supervisor headers (${res.status}): ${errBody}`);
    }
    return [SUPERVISOR_HEADERS];
  }
  return rows;
}

export function parseSupervisorMatrix(rows: string[][]): MasterEntityRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxName = findCol(['supervisor name', 'supervisor', 'name'], 1);
  const idxParent = findCol(['address', 'area', 'sector', 'parent'], 2);
  const idxCode = findCol(['phone', 'staff', 'code', 'mobile'], 3);
  const idxExtra = findCol(['remark', 'note', 'extra'], 4);
  const idxCreated = findCol(['created'], 5);

  const records: MasterEntityRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const name = String(cols[idxName] || '').trim();
    if (!name) continue;
    const id = String(cols[idxId] || `sup-sheet-row-${i + 1}`).trim();
    records.push({
      id,
      category: 'supervisor',
      name,
      parentName: String(cols[idxParent] || '').trim() || undefined,
      codeOrPhone: String(cols[idxCode] || '').trim() || undefined,
      extraInfo: String(cols[idxExtra] || '').trim() || undefined,
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readSupervisorsFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<MasterEntityRecord[]> {
  const { title } = await resolveSupervisorSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSupervisorHeaders(accessToken, title, spreadsheetId);
  return parseSupervisorMatrix(rows);
}

export async function appendSupervisorToGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveSupervisorSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSupervisorHeaders(accessToken, title, spreadsheetId);
  const existing = parseSupervisorMatrix(rows);

  const dup = existing.some(
    r => r.id === record.id || r.name.trim().toLowerCase() === record.name.trim().toLowerCase()
  );
  if (dup) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:F`);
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
    throw new Error(`Failed to append supervisor to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateSupervisorInGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  previousName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveSupervisorSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSupervisorHeaders(accessToken, title, spreadsheetId);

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
    await appendSupervisorToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:F${rowNum}`);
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
    throw new Error(`Failed to update supervisor in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteSupervisorFromGoogleSheet(
  accessToken: string,
  recordId: string,
  supervisorName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveSupervisorSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchSupervisorValues(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (rowIdx === -1 && supervisorName) {
    const targetLower = supervisorName.trim().toLowerCase();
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
    throw new Error(`Failed to delete supervisor from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncSupervisorsToGoogleSheet(
  accessToken: string,
  localSupervisors: MasterEntityRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: MasterEntityRecord[]; sheetTitle: string }> {
  const { title } = await resolveSupervisorSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSupervisorHeaders(accessToken, title, spreadsheetId);
  const existing = parseSupervisorMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));
  const existingNames = new Set(existing.map(r => r.name.trim().toLowerCase()));

  const missing = localSupervisors.filter(
    s => !existingIds.has(s.id) && !existingNames.has(s.name.trim().toLowerCase())
  );

  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:F`);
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
      throw new Error(`Failed to sync supervisors to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readSupervisorsFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
