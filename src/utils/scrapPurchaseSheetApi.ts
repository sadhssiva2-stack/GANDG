import { ScrapPurchaseRecord } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';

export const SCRAP_PURCHASE_SHEET_TITLE = 'Scrap Purchase';
export const SCRAP_PURCHASE_HEADERS = [
  'ID',
  'Date',
  'Site / Supplier',
  'No. of Bags',
  'Scrap Weight (Kg)',
  'Rate (INR/Kg)',
  'Total Amount (INR)',
  'Add Balance Stock (Kg)',
  'Site Balance Stock (Kg)',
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

function recordToRow(rec: ScrapPurchaseRecord): (string | number)[] {
  return [
    rec.id,
    rec.isoDate || rec.date || '',
    rec.site || '',
    Number(rec.noOfBags) || 0,
    Number(rec.scrapWeight) || 0,
    Number(rec.rate) || 0,
    Number(rec.amount) || 0,
    Number(rec.addedBalanceStock) || 0,
    Number(rec.siteBalanceStock) || 0,
    rec.remarks || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveScrapPurchaseSheetInfo(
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
    return t === 'scrap purchase' || t === 'scrap purchases';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('scrap purchase');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Scrap Purchase page not found in Google Sheet.');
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
              title: SCRAP_PURCHASE_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Scrap Purchase page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || SCRAP_PURCHASE_SHEET_TITLE
  };
}

async function fetchScrapPurchaseValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:K`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Scrap Purchase page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureScrapPurchaseHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchScrapPurchaseValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:K1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [SCRAP_PURCHASE_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Scrap Purchase headers (${res.status}): ${errBody}`);
    }
    return [SCRAP_PURCHASE_HEADERS];
  }
  return rows;
}

export function parseScrapPurchaseMatrix(rows: string[][]): ScrapPurchaseRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxDate = findCol(['date'], 1);
  const idxSite = findCol(['site / supplier', 'site/supplier', 'site'], 2);
  const idxBags = findCol(['no. of bags', 'bags', 'lots'], 3);
  const idxWeight = findCol(['scrap weight (kg)', 'scrap weight', 'weight'], 4);
  const idxRate = findCol(['rate (inr/kg)', 'rate'], 5);
  const idxAmount = findCol(['total amount (inr)', 'total amount', 'amount'], 6);
  const idxAddBalance = findCol(['add balance stock (kg)', 'add balance stock', 'added balance'], 7);
  const idxSiteBalance = findCol(['site balance stock (kg)', 'site balance stock', 'balance stock'], 8);
  const idxRemarks = findCol(['remarks', 'remark', 'note'], 9);
  const idxCreated = findCol(['created at', 'created'], 10);

  const records: ScrapPurchaseRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const site = String(cols[idxSite] || '').trim();
    const rawDate = String(cols[idxDate] || '').trim();
    if (!site && !rawDate) continue;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    records.push({
      id: String(cols[idxId] || `sp-sheet-row-${i + 1}`).trim(),
      date: rawDate,
      isoDate,
      site,
      noOfBags: Number(cols[idxBags]) || 0,
      scrapWeight: Number(cols[idxWeight]) || 0,
      rate: Number(cols[idxRate]) || 0,
      amount: Number(cols[idxAmount]) || 0,
      addedBalanceStock: idxAddBalance >= 0 ? Number(cols[idxAddBalance]) || 0 : 0,
      siteBalanceStock: idxSiteBalance >= 0 ? Number(cols[idxSiteBalance]) || 0 : 0,
      remarks: idxRemarks >= 0 ? String(cols[idxRemarks] || '').trim() : '',
      createdAt: (idxCreated >= 0 ? String(cols[idxCreated] || '').trim() : '') || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readScrapPurchasesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<ScrapPurchaseRecord[]> {
  const { title } = await resolveScrapPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureScrapPurchaseHeaders(accessToken, title, spreadsheetId);
  return parseScrapPurchaseMatrix(rows);
}

export async function appendScrapPurchaseToGoogleSheet(
  accessToken: string,
  record: ScrapPurchaseRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveScrapPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureScrapPurchaseHeaders(accessToken, title, spreadsheetId);
  const existing = parseScrapPurchaseMatrix(rows);

  if (existing.some(r => r.id === record.id)) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:K`);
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
    throw new Error(`Failed to save Scrap Purchase to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateScrapPurchaseInGoogleSheet(
  accessToken: string,
  record: ScrapPurchaseRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveScrapPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureScrapPurchaseHeaders(accessToken, title, spreadsheetId);

  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === record.id);
  if (rowIdx === -1) {
    await appendScrapPurchaseToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:K${rowNum}`);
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
    throw new Error(`Failed to update Scrap Purchase in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteScrapPurchaseFromGoogleSheet(
  accessToken: string,
  recordId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveScrapPurchaseSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchScrapPurchaseValues(accessToken, title, spreadsheetId);
  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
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
    throw new Error(`Failed to delete Scrap Purchase from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncScrapPurchasesToGoogleSheet(
  accessToken: string,
  localRecords: ScrapPurchaseRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: ScrapPurchaseRecord[]; sheetTitle: string }> {
  const { title } = await resolveScrapPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureScrapPurchaseHeaders(accessToken, title, spreadsheetId);
  const existing = parseScrapPurchaseMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localRecords.filter(r => !existingIds.has(r.id));
  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:K`);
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
      throw new Error(`Failed to sync Scrap Purchase entries to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readScrapPurchasesFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
