import { DailyTappingEntryRecord } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';

export const DAILY_TAPPING_ENTRY_SHEET_TITLE = 'Daily Tapping Entry';
export const DAILY_TAPPING_ENTRY_HEADERS = [
  'ID',
  'Date',
  'Site / Block Name',
  'Tapper Name',
  'No. of Trees',
  'Latex (Kg)',
  'Scrap (Kg)',
  'Base Salary',
  'Incentive',
  'Production Incentive',
  'Bata',
  'Group Tapping Incentive',
  'Stand By Tapping Incentive',
  'Total Payout',
  'Tapping',
  'Type of Tapping',
  'Scheme',
  'Supervisor',
  'State',
  'District',
  'Sector',
  'Area',
  'Address',
  'Phone Number',
  'First Day of Tapping',
  'Tapping Charges Per Tree',
  'Remark',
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

function colIndexToLetter(colIndex: number): string {
  let num = colIndex + 1;
  let letters = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

function recordToRow(rec: DailyTappingEntryRecord): (string | number)[] {
  const salary = Number(rec.salary) || 0;
  const incentive = Number(rec.incentive) || 0;
  const productionIncentive = Number(rec.productionIncentive) || 0;
  const bata = Number(rec.bata) || 0;
  const groupTappingIncentive = Number(rec.groupTappingIncentive) || 0;
  const standByTappingIncentive = Number(rec.standByTappingIncentive) || 0;
  const totalPayout =
    rec.totalPayout !== undefined && !Number.isNaN(Number(rec.totalPayout))
      ? Number(rec.totalPayout)
      : salary + incentive + productionIncentive + bata + groupTappingIncentive + standByTappingIncentive;

  return [
    rec.id,
    rec.isoDate || rec.date || '',
    rec.siteBlock || '',
    rec.tapper || '',
    Number(rec.noOfTrees) || 0,
    Number(rec.latex) || 0,
    Number(rec.scrap) || 0,
    salary,
    incentive,
    productionIncentive,
    bata,
    groupTappingIncentive,
    standByTappingIncentive,
    totalPayout,
    rec.tapping || '',
    rec.typeOfTapping || '',
    rec.scheme || '',
    rec.supervisor || '',
    rec.stateName || '',
    rec.district || '',
    rec.sectorName || '',
    rec.area || '',
    rec.address || '',
    rec.phoneNumber || '',
    rec.firstDayOfTapping || '',
    typeof rec.tappingChargePerTree === 'number' && !Number.isNaN(rec.tappingChargePerTree)
      ? rec.tappingChargePerTree
      : '',
    rec.remark || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveDailyTappingEntrySheetInfo(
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
    return t === 'daily tapping entry' || t === 'daily tapping entries' || t === 'daily tapping';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('daily tapping');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Daily Tapping Entry page not found in Google Sheet.');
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
              title: DAILY_TAPPING_ENTRY_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Daily Tapping Entry page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || DAILY_TAPPING_ENTRY_SHEET_TITLE
  };
}

async function fetchDailyTappingEntryValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:AB`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Daily Tapping Entry page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureDailyTappingEntryHeaders(
  accessToken: string,
  sheetTitle: string,
  sheetId: number,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchDailyTappingEntryValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:AB1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [DAILY_TAPPING_ENTRY_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Daily Tapping Entry headers (${res.status}): ${errBody}`);
    }
    return [DAILY_TAPPING_ENTRY_HEADERS];
  }

  const normalizedHeaders = rows[0].map(c => String(c || '').trim().toLowerCase());
  const missingFields = [
    'Production Incentive',
    'Bata',
    'Group Tapping Incentive',
    'Stand By Tapping Incentive'
  ].filter(h => !normalizedHeaders.includes(h.toLowerCase()));

  if (missingFields.length > 0) {
    const totalPayoutIdx = normalizedHeaders.findIndex(h => h === 'total payout' || h === 'total');
    const insertIdx = totalPayoutIdx >= 0 ? totalPayoutIdx : 9;
    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`;
    const insertRes = await fetch(batchUrl, {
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
                startIndex: insertIdx,
                endIndex: insertIdx + missingFields.length
              },
              inheritFromBefore: true
            }
          }
        ]
      })
    });
    if (insertRes.ok) {
      const startCol = colIndexToLetter(insertIdx);
      const endCol = colIndexToLetter(insertIdx + missingFields.length - 1);
      const headerRange = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!${startCol}1:${endCol}1`);
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${headerRange}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ values: [missingFields] })
        }
      );
      return await fetchDailyTappingEntryValues(accessToken, sheetTitle, spreadsheetId);
    }
  }

  return rows;
}

export function parseDailyTappingEntryMatrix(rows: string[][]): DailyTappingEntryRecord[] {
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
  const idxSite = findCol(['site / block name', 'site/block name', 'site//block', 'site'], 2);
  const idxTapper = findCol(['tapper name', 'tapper'], 3);
  const idxTrees = findCol(['no. of trees', 'no of trees', 'trees'], 4);
  const idxLatex = findCol(['latex (kg)', 'latex'], 5);
  const idxScrap = findCol(['scrap (kg)', 'scrap'], 6);
  const idxSalary = findCol(['base salary', 'salary'], 7);
  const idxIncentive = findCol(['incentive'], 8);
  const idxProdInc = findCol(['production incentive'], -1);
  const idxBata = findCol(['bata'], -1);
  const idxGroupInc = findCol(['group tapping incentive'], -1);
  const idxStandByInc = findCol(['stand by tapping incentive', 'standby tapping incentive'], -1);
  const idxTotalPayout = findCol(['total payout', 'total'], 9);
  const idxTapping = findCol(['tapping'], 10);
  const idxTypeOfTapping = findCol(['type of tapping', 'tapping type'], 11);
  const idxScheme = findCol(['scheme'], 12);
  const idxSupervisor = findCol(['supervisor'], 13);
  const idxState = findCol(['state'], 14);
  const idxDistrict = findCol(['district'], 15);
  const idxSector = findCol(['sector'], 16);
  const idxArea = findCol(['area'], 17);
  const idxAddress = findCol(['address'], 18);
  const idxPhone = findCol(['phone number', 'phone', 'mobile'], 19);
  const idxFirstDay = findCol(['first day of tapping', 'first day'], 20);
  const idxCharge = findCol(['tapping charges per tree', 'charges per tree'], 21);
  const idxRemark = findCol(['remark', 'remarks'], 22);
  const idxCreated = findCol(['created at', 'created'], 23);

  const records: DailyTappingEntryRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const siteBlock = String(cols[idxSite] || '').trim();
    const tapper = String(cols[idxTapper] || '').trim();
    if (!siteBlock && !tapper) continue;

    const rawDate = String(cols[idxDate] || '').trim();
    const isoDate = parseDateToIso(rawDate) || rawDate;
    const salary = Number(cols[idxSalary]) || 0;
    const incentive = Number(cols[idxIncentive]) || 0;
    const productionIncentive = idxProdInc >= 0 ? Number(cols[idxProdInc]) || 0 : 0;
    const bata = idxBata >= 0 ? Number(cols[idxBata]) || 0 : 0;
    const groupTappingIncentive = idxGroupInc >= 0 ? Number(cols[idxGroupInc]) || 0 : 0;
    const standByTappingIncentive = idxStandByInc >= 0 ? Number(cols[idxStandByInc]) || 0 : 0;
    const computedTotal =
      salary + incentive + productionIncentive + bata + groupTappingIncentive + standByTappingIncentive;
    const rawCharge = String(cols[idxCharge] || '').trim();
    const parsedCharge = rawCharge ? Number(rawCharge) : NaN;

    records.push({
      id: String(cols[idxId] || `dte-sheet-row-${i + 1}`).trim(),
      date: rawDate,
      isoDate,
      siteBlock,
      tapper,
      noOfTrees: Math.round(Number(cols[idxTrees]) || 0),
      latex: Number(cols[idxLatex]) || 0,
      scrap: Number(cols[idxScrap]) || 0,
      salary,
      incentive,
      productionIncentive,
      bata,
      groupTappingIncentive,
      standByTappingIncentive,
      totalPayout: Number(cols[idxTotalPayout]) || computedTotal,
      tapping: String(cols[idxTapping] || '').trim(),
      typeOfTapping: String(cols[idxTypeOfTapping] || '').trim(),
      scheme: String(cols[idxScheme] || '').trim(),
      supervisor: String(cols[idxSupervisor] || '').trim(),
      stateName: String(cols[idxState] || '').trim(),
      district: String(cols[idxDistrict] || '').trim(),
      sectorName: String(cols[idxSector] || '').trim(),
      area: String(cols[idxArea] || '').trim(),
      address: String(cols[idxAddress] || '').trim(),
      phoneNumber: String(cols[idxPhone] || '').trim(),
      firstDayOfTapping: String(cols[idxFirstDay] || '').trim(),
      tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
      remark: String(cols[idxRemark] || '').trim(),
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readDailyTappingEntriesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<DailyTappingEntryRecord[]> {
  const { sheetId, title } = await resolveDailyTappingEntrySheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDailyTappingEntryHeaders(accessToken, title, sheetId, spreadsheetId);
  return parseDailyTappingEntryMatrix(rows);
}

export async function appendDailyTappingEntryToGoogleSheet(
  accessToken: string,
  record: DailyTappingEntryRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { sheetId, title } = await resolveDailyTappingEntrySheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDailyTappingEntryHeaders(accessToken, title, sheetId, spreadsheetId);
  const existing = parseDailyTappingEntryMatrix(rows);

  if (existing.some(r => r.id === record.id)) return;

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:AB`);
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
    throw new Error(`Failed to append Daily Tapping Entry to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateDailyTappingEntryInGoogleSheet(
  accessToken: string,
  record: DailyTappingEntryRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { sheetId, title } = await resolveDailyTappingEntrySheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDailyTappingEntryHeaders(accessToken, title, sheetId, spreadsheetId);

  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === record.id);
  if (rowIdx === -1) {
    await appendDailyTappingEntryToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:AB${rowNum}`);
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
    throw new Error(`Failed to update Daily Tapping Entry in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function batchUpdateDailyTappingEntriesInGoogleSheet(
  accessToken: string,
  records: DailyTappingEntryRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ updatedCount: number; appendedCount: number }> {
  if (!records || records.length === 0) {
    return { updatedCount: 0, appendedCount: 0 };
  }

  const { sheetId, title } = await resolveDailyTappingEntrySheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDailyTappingEntryHeaders(accessToken, title, sheetId, spreadsheetId);

  const rowIndexById = new Map<string, number>();
  for (let i = 1; i < rows.length; i++) {
    const idVal = String(rows[i]?.[0] || '').trim();
    if (idVal) {
      rowIndexById.set(idVal, i);
    }
  }

  const escapedTitle = escapeSheetTitle(title);
  const batchData: Array<{ range: string; values: (string | number)[][] }> = [];
  const toAppend: DailyTappingEntryRecord[] = [];

  for (const record of records) {
    const rowIdx = rowIndexById.get(record.id);
    if (rowIdx !== undefined) {
      const rowNum = rowIdx + 1;
      batchData.push({
        range: `${escapedTitle}!A${rowNum}:AB${rowNum}`,
        values: [recordToRow(record)]
      });
    } else {
      toAppend.push(record);
    }
  }

  if (batchData.length > 0) {
    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`;
    const batchRes = await fetch(batchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: batchData
      })
    });
    if (!batchRes.ok) {
      const errBody = await batchRes.text();
      throw new Error(`Failed to bulk update Daily Tapping Entries in Google Sheet (${batchRes.status}): ${errBody}`);
    }
  }

  if (toAppend.length > 0) {
    const range = encodeURIComponent(`${escapedTitle}!A:AB`);
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const appendRes = await fetch(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: [...toAppend].reverse().map(recordToRow)
      })
    });
    if (!appendRes.ok) {
      const errBody = await appendRes.text();
      throw new Error(`Failed to append missing Daily Tapping Entries in Google Sheet (${appendRes.status}): ${errBody}`);
    }
  }

  return { updatedCount: batchData.length, appendedCount: toAppend.length };
}

export async function deleteDailyTappingEntryFromGoogleSheet(
  accessToken: string,
  recordId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveDailyTappingEntrySheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchDailyTappingEntryValues(accessToken, title, spreadsheetId);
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
    throw new Error(`Failed to delete Daily Tapping Entry from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncDailyTappingEntriesToGoogleSheet(
  accessToken: string,
  localRecords: DailyTappingEntryRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: DailyTappingEntryRecord[]; sheetTitle: string }> {
  const { sheetId, title } = await resolveDailyTappingEntrySheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureDailyTappingEntryHeaders(accessToken, title, sheetId, spreadsheetId);
  const existing = parseDailyTappingEntryMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localRecords.filter(r => !existingIds.has(r.id));
  if (missing.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:AB`);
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
      throw new Error(`Failed to sync Daily Tapping Entry to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readDailyTappingEntriesFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
