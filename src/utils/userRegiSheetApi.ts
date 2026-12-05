import { ManagedUserRecord } from '../types';
import { MASTER_SPREADSHEET_ID } from './csvParser';

export const USER_REGI_SHEET_TITLE = 'user regi';
export const USER_REGI_HEADERS = [
  'ID',
  'Username',
  'Full Name',
  'Category',
  'Status',
  'Allowed Tabs',
  'Modules Count',
  'Created By',
  'Created At',
  'Updated At'
];

export interface UserRegiSheetPayload {
  id: string;
  username: string;
  fullName: string;
  category: string;
  status: 'Active' | 'Disabled';
  allowedTabs: string[];
  allowedTabsText: string;
  modulesCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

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

export function userRecordToSheetPayload(user: ManagedUserRecord): UserRegiSheetPayload {
  const tabs = Array.isArray(user.allowedTabs) ? user.allowedTabs : [];
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName || user.username,
    category: user.category,
    status: user.active === false ? 'Disabled' : 'Active',
    allowedTabs: tabs,
    allowedTabsText: tabs.join(', '),
    modulesCount: tabs.length,
    createdBy: user.createdBy || '',
    createdAt: user.createdAt || new Date().toISOString(),
    updatedAt: user.updatedAt || ''
  };
}

function payloadToRow(p: UserRegiSheetPayload): (string | number)[] {
  return [
    p.id,
    p.username,
    p.fullName,
    p.category,
    p.status,
    p.allowedTabsText,
    p.modulesCount,
    p.createdBy,
    p.createdAt,
    p.updatedAt
  ];
}

export async function resolveUserRegiSheetInfo(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID,
  createIfMissing: boolean = true
): Promise<{ sheetId: number; title: string }> {
  const safeSpreadsheetId = String(spreadsheetId || MASTER_SPREADSHEET_ID).trim();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}?fields=sheets(properties(sheetId,title))`;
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
    return t === 'user regi' || t === 'user registration' || t === 'user_regi' || t === 'users';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => (s.properties?.title || '').toLowerCase().includes('user regi'));
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('user regi page not found in Google Sheet.');
  }

  const createUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}:batchUpdate`;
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
              title: USER_REGI_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create "user regi" page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || USER_REGI_SHEET_TITLE
  };
}

async function fetchUserRegiValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const safeSpreadsheetId = String(spreadsheetId || MASTER_SPREADSHEET_ID).trim();
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:J`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read "user regi" page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureUserRegiHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchUserRegiValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const safeSpreadsheetId = String(spreadsheetId || MASTER_SPREADSHEET_ID).trim();
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:J1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [USER_REGI_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize "user regi" headers (${res.status}): ${errBody}`);
    }
    return [USER_REGI_HEADERS];
  }
  return rows;
}

export async function upsertUserRegiRowsToGoogleSheet(
  accessToken: string,
  users: ManagedUserRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  if (!users || users.length === 0) return;
  const safeSpreadsheetId = String(spreadsheetId || MASTER_SPREADSHEET_ID).trim();
  const { title } = await resolveUserRegiSheetInfo(accessToken, safeSpreadsheetId, true);
  const rows = await ensureUserRegiHeaders(accessToken, title, safeSpreadsheetId);

  const rowIndexById = new Map<string, number>();
  const rowIndexByUsername = new Map<string, number>();
  for (let i = 1; i < rows.length; i++) {
    const rowId = String(rows[i]?.[0] || '').trim();
    const rowUser = String(rows[i]?.[1] || '').trim().toLowerCase();
    if (rowId) rowIndexById.set(rowId, i + 1);
    if (rowUser) rowIndexByUsername.set(rowUser, i + 1);
  }

  const updates: Array<{ range: string; values: (string | number)[][] }> = [];
  const appends: (string | number)[][] = [];

  for (const user of users) {
    const payload = userRecordToSheetPayload(user);
    const rowArr = payloadToRow(payload);
    const existingRowNum =
      rowIndexById.get(payload.id.trim()) ??
      rowIndexByUsername.get(payload.username.trim().toLowerCase());
    if (existingRowNum) {
      updates.push({
        range: `${escapeSheetTitle(title)}!A${existingRowNum}:J${existingRowNum}`,
        values: [rowArr]
      });
    } else {
      appends.push(rowArr);
    }
  }

  if (updates.length > 0) {
    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}/values:batchUpdate`;
    const batchRes = await fetch(batchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates
      })
    });
    if (!batchRes.ok) {
      const errBody = await batchRes.text();
      throw new Error(`Failed to update "user regi" rows (${batchRes.status}): ${errBody}`);
    }
  }

  if (appends.length > 0) {
    const appendRange = encodeURIComponent(`${escapeSheetTitle(title)}!A:J`);
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}/values/${appendRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const appendRes = await fetch(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: appends })
    });
    if (!appendRes.ok) {
      const errBody = await appendRes.text();
      throw new Error(`Failed to append "user regi" rows (${appendRes.status}): ${errBody}`);
    }
  }
}

export async function deleteUserRegiRowFromGoogleSheet(
  accessToken: string,
  userId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const safeSpreadsheetId = String(spreadsheetId || MASTER_SPREADSHEET_ID).trim();
  const { sheetId, title } = await resolveUserRegiSheetInfo(accessToken, safeSpreadsheetId, false);
  const rows = await fetchUserRegiValues(accessToken, title, safeSpreadsheetId);

  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === userId);
  if (rowIdx === -1) return false;

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeSpreadsheetId)}:batchUpdate`;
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
    throw new Error(`Failed to delete row from "user regi" page (${res.status}): ${errBody}`);
  }
  return true;
}
