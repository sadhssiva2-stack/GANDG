import { LatexPurchaseRecord } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';

export const LATEX_PURCHASE_SHEET_TITLE = 'Latex Purchase';
export const LATEX_PURCHASE_HEADERS = [
  'ID',
  'Date',
  'Site / Supplier',
  'No. of Barrels',
  'Wet Weight (Kg)',
  'DRC (%)',
  'Dry Weight (Kg)',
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

function recordToRow(rec: LatexPurchaseRecord): (string | number)[] {
  return [
    rec.id,
    rec.isoDate || rec.date || '',
    rec.site || '',
    Number(rec.noOfBarrels) || 0,
    Number(rec.wetWeight) || 0,
    Number(rec.drc) || 0,
    Number(rec.dryWeight) || 0,
    Number(rec.rate) || 0,
    Number(rec.amount) || 0,
    Number(rec.addedBalanceStock) || 0,
    Number(rec.siteBalanceStock) || 0,
    rec.remarks || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveLatexPurchaseSheetInfo(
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
    return t === 'latex purchase' || t === 'latex purchases';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('latex purchase');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Latex Purchase page not found in Google Sheet.');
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
              title: LATEX_PURCHASE_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Latex Purchase page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || LATEX_PURCHASE_SHEET_TITLE
  };
}

async function fetchLatexPurchaseValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:M`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Latex Purchase page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureLatexPurchaseHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchLatexPurchaseValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:M1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [LATEX_PURCHASE_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Latex Purchase headers (${res.status}): ${errBody}`);
    }
    return [LATEX_PURCHASE_HEADERS];
  }
  return rows;
}

export function parseLatexPurchaseMatrix(rows: string[][]): LatexPurchaseRecord[] {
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
  const idxBarrels = findCol(['no. of barrels', 'barrels', 'no of barrels'], 3);
  const idxWet = findCol(['wet weight (kg)', 'wet weight', 'wet'], 4);
  const idxDrc = findCol(['drc (%)', 'drc'], 5);
  const idxDry = findCol(['dry weight (kg)', 'dry weight', 'dry'], 6);
  const idxRate = findCol(['rate (inr/kg)', 'rate'], 7);
  const idxAmount = findCol(['total amount (inr)', 'total amount', 'amount'], 8);
  const idxAddBalance = findCol(['add balance stock (kg)', 'add balance stock', 'added balance'], 9);
  const idxSiteBalance = findCol(['site balance stock (kg)', 'site balance stock', 'balance stock'], 10);
  const idxRemarks = findCol(['remarks', 'remark', 'note'], 11);
  const idxCreated = findCol(['created at', 'created'], 12);

  const records: LatexPurchaseRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const site = String(cols[idxSite] || '').trim();
    const rawDate = String(cols[idxDate] || '').trim();
    if (!site && !rawDate) continue;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    records.push({
      id: String(cols[idxId] || `lp-sheet-row-${i + 1}`).trim(),
      date: rawDate,
      isoDate,
      site,
      noOfBarrels: Number(cols[idxBarrels]) || 0,
      wetWeight: Number(cols[idxWet]) || 0,
      drc: Number(cols[idxDrc]) || 0,
      dryWeight: Number(cols[idxDry]) || 0,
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

export async function readLatexPurchasesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<LatexPurchaseRecord[]> {
  const { title } = await resolveLatexPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureLatexPurchaseHeaders(accessToken, title, spreadsheetId);
  return parseLatexPurchaseMatrix(rows);
}

export async function appendLatexPurchaseToGoogleSheet(
  accessToken: string,
  record: LatexPurchaseRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveLatexPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureLatexPurchaseHeaders(accessToken, title, spreadsheetId);
  const existing = parseLatexPurchaseMatrix(rows);

  if (existing.some(r => r.id === record.id)) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:M`);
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
    throw new Error(`Failed to save Latex Purchase to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateLatexPurchaseInGoogleSheet(
  accessToken: string,
  record: LatexPurchaseRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveLatexPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureLatexPurchaseHeaders(accessToken, title, spreadsheetId);

  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === record.id);
  if (rowIdx === -1) {
    await appendLatexPurchaseToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:M${rowNum}`);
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
    throw new Error(`Failed to update Latex Purchase in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteLatexPurchaseFromGoogleSheet(
  accessToken: string,
  recordId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveLatexPurchaseSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchLatexPurchaseValues(accessToken, title, spreadsheetId);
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
    throw new Error(`Failed to delete Latex Purchase from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncLatexPurchasesToGoogleSheet(
  accessToken: string,
  localRecords: LatexPurchaseRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: LatexPurchaseRecord[]; sheetTitle: string }> {
  const { title } = await resolveLatexPurchaseSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureLatexPurchaseHeaders(accessToken, title, spreadsheetId);
  const existing = parseLatexPurchaseMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localRecords.filter(r => !existingIds.has(r.id));
  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:M`);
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
      throw new Error(`Failed to sync Latex Purchase entries to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readLatexPurchasesFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
