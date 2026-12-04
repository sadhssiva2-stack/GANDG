import { AdvanceRecord } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';
import { formatIsoToDisplayDashDate } from './dataEntryStore';

export const SHEET4_GID = 288897007;
export const SHEET4_HEADERS = [
  'ID',
  'Date',
  'Worker Name',
  'Site',
  'Type',
  'Amount',
  'Payment Mode',
  'Note',
  'Created At',
  'Updated At'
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

function normalizePaymentMode(raw: string): AdvanceRecord['paymentMode'] {
  const lower = (raw || '').trim().toLowerCase();
  if (lower.includes('upi')) return 'UPI';
  if (lower.includes('bank')) return 'Bank Transfer';
  if (lower.includes('salary') || lower.includes('deduct')) return 'Salary Deduction';
  return 'Cash';
}

function normalizeType(raw: string): AdvanceRecord['type'] {
  const lower = (raw || '').trim().toLowerCase();
  if (lower.includes('repay') || lower.includes('deduct') || lower.includes('settle') || lower.includes('return')) {
    return 'repayment';
  }
  return 'advance';
}

function recordToRow(rec: AdvanceRecord): (string | number)[] {
  const displayDate = rec.date || formatIsoToDisplayDashDate(rec.isoDate);
  return [
    rec.id,
    rec.isoDate || displayDate,
    rec.workerName,
    rec.site || '',
    rec.type === 'repayment' ? 'Repayment' : 'Advance',
    rec.amount,
    rec.paymentMode,
    rec.note || '',
    rec.createdAt || new Date().toISOString(),
    rec.updatedAt || ''
  ];
}

export async function resolveSheet4Info(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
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
  const byGid = sheets.find(s => s.properties?.sheetId === SHEET4_GID);
  if (byGid?.properties?.title) {
    return { sheetId: byGid.properties.sheetId!, title: byGid.properties.title };
  }
  const byName = sheets.find(s => (s.properties?.title || '').toLowerCase() === 'sheet4');
  if (byName?.properties?.title) {
    return { sheetId: byName.properties.sheetId ?? SHEET4_GID, title: byName.properties.title };
  }
  if (sheets[3]?.properties?.title) {
    return { sheetId: sheets[3].properties.sheetId ?? SHEET4_GID, title: sheets[3].properties.title! };
  }
  throw new Error('Sheet4 tab not found in spreadsheet.');
}

async function fetchSheet4Values(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:J`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Sheet4 values (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureSheet4Headers(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchSheet4Values(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:J1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [SHEET4_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Sheet4 headers (${res.status}): ${errBody}`);
    }
    return [SHEET4_HEADERS];
  }
  return rows;
}

export function parseSheet4MatrixToAdvances(rows: string[][]): AdvanceRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxDate = findCol(['date'], 1);
  const idxWorker = findCol(['worker', 'tapper', 'employee', 'name'], 2);
  const idxSite = findCol(['site', 'block'], 3);
  const idxType = findCol(['type'], 4);
  const idxAmount = findCol(['amount', 'amt'], 5);
  const idxMode = findCol(['mode', 'payment'], 6);
  const idxNote = findCol(['note', 'remark', 'reason'], 7);
  const idxCreated = findCol(['created'], 8);
  const idxUpdated = findCol(['updated'], 9);

  const records: AdvanceRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const workerName = String(cols[idxWorker] || '').trim();
    const rawAmount = String(cols[idxAmount] || '').replace(/[^0-9.-]/g, '');
    const amount = parseFloat(rawAmount) || 0;
    const rawDate = String(cols[idxDate] || '').trim();
    if (!workerName && amount === 0 && !rawDate) continue;

    const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : parseDateToIso(rawDate) || new Date().toISOString().slice(0, 10);

    records.push({
      id: String(cols[idxId] || `sheet4-row-${i + 1}`).trim(),
      date: formatIsoToDisplayDashDate(isoDate) || rawDate,
      isoDate,
      workerName: workerName || 'Unknown Worker',
      site: String(cols[idxSite] || '').trim(),
      type: normalizeType(String(cols[idxType] || 'advance')),
      amount,
      paymentMode: normalizePaymentMode(String(cols[idxMode] || 'Cash')),
      note: String(cols[idxNote] || '').trim(),
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString(),
      updatedAt: String(cols[idxUpdated] || '').trim() || undefined,
      source: 'sheet4'
    });
  }

  return records.reverse();
}

export async function readAdvancesFromSheet4(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<AdvanceRecord[]> {
  const { title } = await resolveSheet4Info(accessToken, spreadsheetId);
  const rows = await fetchSheet4Values(accessToken, title, spreadsheetId);
  return parseSheet4MatrixToAdvances(rows);
}

export async function appendAdvanceToSheet4(
  accessToken: string,
  record: AdvanceRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveSheet4Info(accessToken, spreadsheetId);
  await ensureSheet4Headers(accessToken, title, spreadsheetId);

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:J`);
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
    throw new Error(`Failed to append advance to Sheet4 (${res.status}): ${errBody}`);
  }
}

function findSheet4RowIndex(rows: string[][], recordId: string): number {
  const byId = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (byId !== -1) return byId;
  if (recordId.startsWith('sheet4-row-')) {
    const rowNum = parseInt(recordId.replace('sheet4-row-', ''), 10);
    if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= rows.length) {
      return rowNum - 1;
    }
  }
  return -1;
}

export async function updateAdvanceInSheet4(
  accessToken: string,
  record: AdvanceRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveSheet4Info(accessToken, spreadsheetId);
  const rows = await ensureSheet4Headers(accessToken, title, spreadsheetId);

  const rowIdx = findSheet4RowIndex(rows, record.id);
  if (rowIdx === -1) {
    // Fallback to appending if record didn't exist yet in Sheet4
    await appendAdvanceToSheet4(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:J${rowNum}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'PUT',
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
    throw new Error(`Failed to update advance in Sheet4 (${res.status}): ${errBody}`);
  }
}

export async function deleteAdvanceFromSheet4(
  accessToken: string,
  recordId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveSheet4Info(accessToken, spreadsheetId);
  const rows = await fetchSheet4Values(accessToken, title, spreadsheetId);

  const rowIdx = findSheet4RowIndex(rows, recordId);
  if (rowIdx === -1) {
    return false;
  }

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
    throw new Error(`Failed to delete advance from Sheet4 (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncLocalAdvancesToSheet4(
  accessToken: string,
  localAdvances: AdvanceRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: AdvanceRecord[] }> {
  const { title } = await resolveSheet4Info(accessToken, spreadsheetId);
  const rows = await ensureSheet4Headers(accessToken, title, spreadsheetId);
  const existing = parseSheet4MatrixToAdvances(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localAdvances.filter(a => !existingIds.has(a.id));
  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:J`);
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
      throw new Error(`Failed to sync advances to Sheet4 (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readAdvancesFromSheet4(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed };
}
