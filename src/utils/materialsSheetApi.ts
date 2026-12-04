import { MaterialItem } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const MATERIALS_SHEET_TITLE = 'MATERIALS';
export const MATERIALS_SHEET_GID = '1627574466';
export const MATERIALS_SHEET_HEADERS = [
  'ID',
  'Material Name',
  'Unit',
  'Current Stock',
  'Reorder Level',
  'Rate / Unit',
  'Supplier',
  'Notes',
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

export function materialToSheetRow(mat: MaterialItem): (string | number)[] {
  return [
    mat.id,
    mat.name.trim(),
    mat.unit || 'Kg',
    Number(mat.stockQty) || 0,
    Number(mat.reorderLevel) || 0,
    Number(mat.unitCost) || 0,
    mat.supplier || '',
    mat.notes || '',
    mat.createdAt || new Date().toISOString(),
    mat.updatedAt || ''
  ];
}

export async function resolveMaterialsSheetInfo(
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
    return t === 'materials' || t === 'material' || t === 'material list';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const byGid = sheets.find(s => String(s.properties?.sheetId ?? '') === MATERIALS_SHEET_GID);
  if (byGid?.properties?.title && byGid.properties.sheetId !== undefined) {
    return { sheetId: byGid.properties.sheetId, title: byGid.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('MATERIALS page not found in Google Sheet.');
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
              title: MATERIALS_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create MATERIALS page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || MATERIALS_SHEET_TITLE
  };
}

async function fetchMaterialsSheetValues(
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
    throw new Error(`Failed to read MATERIALS page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureMaterialsHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchMaterialsSheetValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:J1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [MATERIALS_SHEET_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize MATERIALS headers (${res.status}): ${errBody}`);
    }
    return [MATERIALS_SHEET_HEADERS];
  }
  return rows;
}

export function parseMaterialsMatrix(rows: string[][]): MaterialItem[] {
  if (!rows || rows.length === 0) return [];

  const firstRow = rows[0] || [];
  const firstLower = firstRow.map(h => String(h || '').trim().toLowerCase());
  const hasHeader = firstLower.some(
    h =>
      h === 'id' ||
      h === 'material name' ||
      h === 'material' ||
      h === 'name' ||
      h === 'unit' ||
      h.includes('rate') ||
      h.includes('stock')
  );

  const startIdx = hasHeader ? 1 : 0;
  let colId = 0;
  let colName = 1;
  let colUnit = 2;
  let colStock = 3;
  let colReorder = 4;
  let colRate = 5;
  let colSupplier = 6;
  let colNotes = 7;
  let colCreated = 8;
  let colUpdated = 9;

  if (hasHeader) {
    const findCol = (candidates: string[], fallbackIdx: number) => {
      const idx = firstLower.findIndex(h => candidates.some(c => h === c || h.includes(c)));
      return idx >= 0 ? idx : fallbackIdx;
    };
    colId = findCol(['id'], 0);
    colName = findCol(['material name', 'material', 'name'], 1);
    colUnit = findCol(['unit'], 2);
    colStock = findCol(['current stock', 'stock qty', 'stock'], 3);
    colReorder = findCol(['reorder level', 'reorder'], 4);
    colRate = findCol(['rate / unit', 'unit cost', 'rate', 'cost'], 5);
    colSupplier = findCol(['supplier', 'vendor'], 6);
    colNotes = findCol(['notes', 'remark'], 7);
    colCreated = findCol(['created at', 'created'], 8);
    colUpdated = findCol(['updated at', 'updated'], 9);
  }

  const toNum = (val: unknown) => {
    const clean = String(val ?? '').replace(/[^0-9.-]/g, '');
    const n = parseFloat(clean);
    return Number.isNaN(n) ? 0 : n;
  };

  const materialMap = new Map<string, MaterialItem>();
  for (let i = startIdx; i < rows.length; i++) {
    const cols = rows[i] || [];
    let name = String(cols[colName] ?? '').trim();
    if (!name && !hasHeader && cols.length === 1) {
      name = String(cols[0] ?? '').trim();
    }
    if (!name || name.toLowerCase() === 'material name') continue;

    const key = name.toLowerCase();
    if (materialMap.has(key)) continue;

    materialMap.set(key, {
      id: String(cols[colId] ?? '').trim() || `mat-sheet-row-${i + 1}`,
      name,
      category: '',
      unit: String(cols[colUnit] ?? '').trim() || 'Kg',
      stockQty: toNum(cols[colStock]),
      reorderLevel: cols[colReorder] !== undefined && String(cols[colReorder]).trim() !== '' ? toNum(cols[colReorder]) : 5,
      unitCost: toNum(cols[colRate]),
      supplier: String(cols[colSupplier] ?? '').trim(),
      notes: String(cols[colNotes] ?? '').trim() || 'Loaded from MATERIALS sheet',
      createdAt: String(cols[colCreated] ?? '').trim() || new Date().toISOString(),
      updatedAt: String(cols[colUpdated] ?? '').trim() || undefined
    });
  }

  return Array.from(materialMap.values()).reverse();
}

export async function readMaterialsFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<MaterialItem[]> {
  const { title } = await resolveMaterialsSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureMaterialsHeaders(accessToken, title, spreadsheetId);
  return parseMaterialsMatrix(rows);
}

export async function appendMaterialToMaterialsSheet(
  accessToken: string,
  material: MaterialItem,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const cleaned = material.name.trim();
  if (!cleaned) return;
  const { title } = await resolveMaterialsSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureMaterialsHeaders(accessToken, title, spreadsheetId);
  const existing = parseMaterialsMatrix(rows);

  if (existing.some(m => m.name.trim().toLowerCase() === cleaned.toLowerCase() || m.id === material.id)) {
    return;
  }

  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:J`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [materialToSheetRow(material)]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to save material to MATERIALS sheet (${res.status}): ${errBody}`);
  }
}

export async function syncMaterialsToGoogleSheet(
  accessToken: string,
  localMaterials: MaterialItem[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: MaterialItem[]; sheetTitle: string }> {
  const { title } = await resolveMaterialsSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureMaterialsHeaders(accessToken, title, spreadsheetId);
  const existing = parseMaterialsMatrix(rows);

  const existingIds = new Set(existing.map(m => m.id));
  const existingNames = new Set(existing.map(m => m.name.trim().toLowerCase()));

  const missing = localMaterials.filter(
    m => m.name?.trim() && !existingIds.has(m.id) && !existingNames.has(m.name.trim().toLowerCase())
  );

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
        values: [...missing].reverse().map(materialToSheetRow)
      })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync materials to MATERIALS sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readMaterialsFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
