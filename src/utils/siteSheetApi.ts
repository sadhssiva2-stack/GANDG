import { MasterEntityRecord } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const SITE_SHEET_TITLE = 'Site';
export const SITE_HEADERS = [
  'ID',
  'Site / Block Name',
  'Address',
  'Phone Number',
  'Scheme',
  'Tapping',
  'Type of Tapping',
  'Tapper',
  'First Day of Tapping',
  'Trees',
  'Tapping Charges Per Tree',
  'Supervisor',
  'State',
  'District',
  'Sector',
  'Area',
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

function recordToRow(rec: MasterEntityRecord): (string | number)[] {
  return [
    rec.id,
    rec.name,
    rec.address || '',
    rec.codeOrPhone || '',
    rec.scheme || '',
    rec.tapping || '',
    rec.typeOfTapping || '',
    rec.tapper || '',
    rec.firstDayOfTapping || '',
    typeof rec.trees === 'number' && !Number.isNaN(rec.trees) ? rec.trees : '',
    typeof rec.tappingChargePerTree === 'number' && !Number.isNaN(rec.tappingChargePerTree) ? rec.tappingChargePerTree : '',
    rec.supervisor || '',
    rec.stateName || '',
    rec.districtName || '',
    rec.sectorName || '',
    rec.parentName || '',
    rec.createdAt || new Date().toISOString()
  ];
}

export async function resolveSiteSheetInfo(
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
    return t === 'site' || t === 'sites' || t === 'site / block' || t === 'site/block';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('site') && !t.includes('sheet1') && !t.includes('sheet2') && !t.includes('sheet3');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Site page not found in Google Sheet.');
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
              title: SITE_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Site page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || SITE_SHEET_TITLE
  };
}

async function fetchSiteValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:Q`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Site page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureSiteHeaders(
  accessToken: string,
  sheetTitle: string,
  sheetId: number,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchSiteValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:Q1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [SITE_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Site headers (${res.status}): ${errBody}`);
    }
    return [SITE_HEADERS];
  }

  const normalizedHeaders = rows[0].map(c => String(c || '').trim().toLowerCase());
  const hasTypeOfTapping = normalizedHeaders.some(h => h === 'type of tapping' || h === 'tapping type');
  if (!hasTypeOfTapping) {
    const tappingColIdx = normalizedHeaders.findIndex(h => h === 'tapping');
    const insertIdx = tappingColIdx >= 0 ? tappingColIdx + 1 : 6;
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
                endIndex: insertIdx + 1
              },
              inheritFromBefore: true
            }
          }
        ]
      })
    });
    if (insertRes.ok) {
      const colLetter = String.fromCharCode(65 + insertIdx);
      const headerRange = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!${colLetter}1`);
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${headerRange}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ values: [['Type of Tapping']] })
        }
      );
      return await fetchSiteValues(accessToken, sheetTitle, spreadsheetId);
    }
  }

  return rows;
}

export function parseSiteMatrix(rows: string[][]): MasterEntityRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findExactOrInc = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findExactOrInc(['id'], 0);
  const idxName = findExactOrInc(['site / block name', 'site/block name', 'site name', 'site', 'name'], 1);
  const idxAddress = findExactOrInc(['address'], 2);
  const idxPhone = findExactOrInc(['phone number', 'phone', 'mobile'], 3);
  const idxScheme = findExactOrInc(['scheme'], 4);
  const idxTapping = findExactOrInc(['tapping'], 5);
  const idxTypeOfTapping = findExactOrInc(['type of tapping', 'tapping type'], -1);
  const idxTapper = findExactOrInc(['tapper'], 7);
  const idxFirstDay = findExactOrInc(['first day of tapping', 'first day'], 8);
  const idxTrees = findExactOrInc(['trees', 'no of trees'], 9);
  const idxCharge = findExactOrInc(['tapping charges per tree', 'charges per tree', 'charge'], 10);
  const idxSupervisor = findExactOrInc(['supervisor'], 11);
  const idxState = findExactOrInc(['state'], 12);
  const idxDistrict = findExactOrInc(['district'], 13);
  const idxSector = findExactOrInc(['sector'], 14);
  const idxArea = findExactOrInc(['area'], 15);
  const idxCreated = findExactOrInc(['created at', 'created'], 16);

  const records: MasterEntityRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const name = String(cols[idxName] || '').trim();
    if (!name) continue;
    const id = String(cols[idxId] || `site-sheet-row-${i + 1}`).trim();
    const rawTrees = idxTrees >= 0 ? String(cols[idxTrees] ?? '').trim() : '';
    const parsedTrees = rawTrees ? Number(rawTrees) : NaN;
    const rawCharge = idxCharge >= 0 ? String(cols[idxCharge] ?? '').trim() : '';
    const parsedCharge = rawCharge ? Number(rawCharge) : NaN;

    records.push({
      id,
      category: 'site',
      name,
      address: idxAddress >= 0 ? String(cols[idxAddress] || '').trim() || undefined : undefined,
      codeOrPhone: idxPhone >= 0 ? String(cols[idxPhone] || '').trim() || undefined : undefined,
      scheme: idxScheme >= 0 ? String(cols[idxScheme] || '').trim() || undefined : undefined,
      tapping: idxTapping >= 0 ? String(cols[idxTapping] || '').trim() || undefined : undefined,
      typeOfTapping: idxTypeOfTapping >= 0 ? String(cols[idxTypeOfTapping] || '').trim() || undefined : undefined,
      tapper: idxTapper >= 0 ? String(cols[idxTapper] || '').trim() || undefined : undefined,
      firstDayOfTapping: idxFirstDay >= 0 ? String(cols[idxFirstDay] || '').trim() || undefined : undefined,
      trees: !Number.isNaN(parsedTrees) ? parsedTrees : undefined,
      tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
      supervisor: idxSupervisor >= 0 ? String(cols[idxSupervisor] || '').trim() || undefined : undefined,
      stateName: idxState >= 0 ? String(cols[idxState] || '').trim() || undefined : undefined,
      districtName: idxDistrict >= 0 ? String(cols[idxDistrict] || '').trim() || undefined : undefined,
      sectorName: idxSector >= 0 ? String(cols[idxSector] || '').trim() || undefined : undefined,
      parentName: idxArea >= 0 ? String(cols[idxArea] || '').trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 ? String(cols[idxCreated] || '').trim() : '') || new Date().toISOString()
    });
  }
  return records.reverse();
}

export async function readSitesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<MasterEntityRecord[]> {
  const { sheetId, title } = await resolveSiteSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSiteHeaders(accessToken, title, sheetId, spreadsheetId);
  return parseSiteMatrix(rows);
}

function buildSiteRowForHeaders(rec: MasterEntityRecord, headers?: string[]): (string | number)[] {
  if (!headers || headers.length === 0) {
    return recordToRow(rec);
  }
  const normalized = headers.map(h => String(h || '').trim().toLowerCase());
  const byHeader: Record<string, string | number> = {
    'id': rec.id,
    'site / block name': rec.name,
    'site/block name': rec.name,
    'site name': rec.name,
    'site': rec.name,
    'address': rec.address || '',
    'phone number': rec.codeOrPhone || '',
    'phone': rec.codeOrPhone || '',
    'mobile': rec.codeOrPhone || '',
    'scheme': rec.scheme || '',
    'tapping': rec.tapping || '',
    'type of tapping': rec.typeOfTapping || '',
    'tapping type': rec.typeOfTapping || '',
    'tapper': rec.tapper || '',
    'first day of tapping': rec.firstDayOfTapping || '',
    'first day': rec.firstDayOfTapping || '',
    'trees': typeof rec.trees === 'number' && !Number.isNaN(rec.trees) ? rec.trees : '',
    'no of trees': typeof rec.trees === 'number' && !Number.isNaN(rec.trees) ? rec.trees : '',
    'tapping charges per tree':
      typeof rec.tappingChargePerTree === 'number' && !Number.isNaN(rec.tappingChargePerTree)
        ? rec.tappingChargePerTree
        : '',
    'charges per tree':
      typeof rec.tappingChargePerTree === 'number' && !Number.isNaN(rec.tappingChargePerTree)
        ? rec.tappingChargePerTree
        : '',
    'supervisor': rec.supervisor || '',
    'state': rec.stateName || '',
    'district': rec.districtName || '',
    'sector': rec.sectorName || '',
    'area': rec.parentName || '',
    'created at': rec.createdAt || new Date().toISOString(),
    'created': rec.createdAt || new Date().toISOString()
  };

  if (normalized.every(h => !h)) return recordToRow(rec);
  return normalized.map((h, idx) => {
    if (h && Object.prototype.hasOwnProperty.call(byHeader, h)) {
      return byHeader[h];
    }
    return recordToRow(rec)[idx] ?? '';
  });
}

export async function appendSiteToGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { sheetId, title } = await resolveSiteSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSiteHeaders(accessToken, title, sheetId, spreadsheetId);
  const existing = parseSiteMatrix(rows);

  const dup = existing.some(
    r => r.id === record.id || r.name.trim().toLowerCase() === record.name.trim().toLowerCase()
  );
  if (dup) return;

  const rowValues = buildSiteRowForHeaders(record, rows[0]);
  const endColLetter = String.fromCharCode(64 + Math.max(rowValues.length, SITE_HEADERS.length));
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:${endColLetter}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [rowValues]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to append site to Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function updateSiteInGoogleSheet(
  accessToken: string,
  record: MasterEntityRecord,
  previousName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { sheetId, title } = await resolveSiteSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSiteHeaders(accessToken, title, sheetId, spreadsheetId);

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
    await appendSiteToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const rowValues = buildSiteRowForHeaders(record, rows[0]);
  const endColLetter = String.fromCharCode(64 + Math.max(rowValues.length, SITE_HEADERS.length));
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:${endColLetter}${rowNum}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values: [rowValues] })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to update site in Google Sheet (${res.status}): ${errBody}`);
  }
}

export async function deleteSiteFromGoogleSheet(
  accessToken: string,
  recordId: string,
  siteName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveSiteSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchSiteValues(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (rowIdx === -1 && siteName) {
    const targetLower = siteName.trim().toLowerCase();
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
    throw new Error(`Failed to delete site from Google Sheet (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncSitesToGoogleSheet(
  accessToken: string,
  localSites: MasterEntityRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: MasterEntityRecord[]; sheetTitle: string }> {
  const { sheetId, title } = await resolveSiteSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureSiteHeaders(accessToken, title, sheetId, spreadsheetId);
  const existing = parseSiteMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));
  const existingNames = new Set(existing.map(r => r.name.trim().toLowerCase()));

  const missing = localSites.filter(
    s => !existingIds.has(s.id) && !existingNames.has(s.name.trim().toLowerCase())
  );

  // Backfill Type of Tapping (or missing fields) on existing Google Sheet Site rows
  let updatedCount = 0;
  const localById = new Map(localSites.map(s => [s.id, s]));
  const localByName = new Map(localSites.map(s => [s.name.trim().toLowerCase(), s]));
  const headers = rows[0] || SITE_HEADERS;

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const rowId = String(cols[0] || '').trim();
    const rowName = String(cols[1] || '').trim().toLowerCase();
    if (!rowName) continue;
    const localMatch = (rowId && localById.get(rowId)) || localByName.get(rowName);
    if (!localMatch) continue;

    const sheetMatch = existing.find(
      r => (rowId && r.id === rowId) || r.name.trim().toLowerCase() === rowName
    );
    const localType = (localMatch.typeOfTapping || '').trim();
    const sheetType = (sheetMatch?.typeOfTapping || '').trim();

    if (localType && sheetType !== localType) {
      const mergedRec: MasterEntityRecord = {
        ...(sheetMatch || localMatch),
        ...localMatch,
        id: rowId || localMatch.id
      };
      const rowNum = i + 1;
      const rowValues = buildSiteRowForHeaders(mergedRec, headers);
      const endColLetter = String.fromCharCode(64 + Math.max(rowValues.length, SITE_HEADERS.length));
      const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:${endColLetter}${rowNum}`);
      const putUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
      const putRes = await fetch(putUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ values: [rowValues] })
      });
      if (putRes.ok) {
        updatedCount++;
      }
    }
  }

  if (missing.length > 0) {
    const mappedMissing = [...missing].reverse().map(r => buildSiteRowForHeaders(r, headers));
    const endColLetter = String.fromCharCode(64 + Math.max(headers.length, SITE_HEADERS.length));
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:${endColLetter}`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: mappedMissing
      })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync sites to Google Sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readSitesFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length + updatedCount, allRecords: refreshed, sheetTitle: title };
}
