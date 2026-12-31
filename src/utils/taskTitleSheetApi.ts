import { MASTER_SPREADSHEET_ID } from './csvParser';

export const TASK_TITLES_SHEET_TITLE = 'Task Titles';
export const TASK_TITLES_HEADERS = ['ID', 'Task Title', 'Created At'];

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

function isTaskTitlesHeaderRow(cols: string[]): boolean {
  const norm = cols.map(c => String(c || '').trim().toLowerCase());
  const hasTitle = norm.some(h => h === 'task title' || h === 'title' || h === 'task name');
  const looksLikeFullTasks = norm.some(h => h === 'assigned to' || h === 'priority' || h === 'reply note');
  return hasTitle && !looksLikeFullTasks;
}

function taskTitleToSheetRow(
  id: string,
  title: string,
  createdAt: string = new Date().toISOString(),
  headerRow?: string[]
): (string | number)[] {
  const cleanTitle = title.trim();
  const fallback: (string | number)[] = [id, cleanTitle, createdAt];
  if (!headerRow || headerRow.length === 0 || !isTaskTitlesHeaderRow(headerRow)) {
    return fallback;
  }
  const valByHeader: Record<string, string | number> = {
    id,
    'task title': cleanTitle,
    title: cleanTitle,
    'task name': cleanTitle,
    'created at': createdAt,
    created: createdAt
  };
  const len = Math.max(headerRow.length, fallback.length);
  const out: (string | number)[] = [];
  for (let i = 0; i < len; i++) {
    const norm = String(headerRow[i] || '').trim().toLowerCase();
    if (norm && Object.prototype.hasOwnProperty.call(valByHeader, norm)) {
      out.push(valByHeader[norm]);
    } else {
      out.push(i < fallback.length ? fallback[i] : '');
    }
  }
  return out;
}

export async function resolveTaskTitlesSheetInfo(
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
    return t === 'task titles' || t === 'task title' || t === 'task title list';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Task Titles page not found in Google Sheet.');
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
              title: TASK_TITLES_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Task Titles page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || TASK_TITLES_SHEET_TITLE
  };
}

async function fetchTaskTitlesSheetValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:C`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Task Titles page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureTaskTitlesHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchTaskTitlesSheetValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:C1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [TASK_TITLES_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Task Titles sheet headers (${res.status}): ${errBody}`);
    }
    return [TASK_TITLES_HEADERS];
  }
  return rows;
}

export function parseTaskTitlesMatrix(rows: string[][]): string[] {
  if (!rows || rows.length === 0) return [];

  const firstRow = rows[0] || [];
  const normFirst = firstRow.map(h => String(h || '').trim().toLowerCase());
  // Guard against unrelated fallback tabs (e.g. Sheet1 / Sheet4 / Task Management)
  if (
    normFirst.some(
      h =>
        h === 'worker name' ||
        h === 'name of tapper' ||
        h === 'site//block' ||
        h === 'latex' ||
        h === 'scrap' ||
        h === 'assigned to' ||
        h === 'reply note'
    )
  ) {
    return [];
  }

  const hasHeader = isTaskTitlesHeaderRow(firstRow);
  const startIdx = hasHeader ? 1 : 0;

  let colTitle = 1; // Column B default
  if (hasHeader) {
    const found = normFirst.findIndex(
      h => h === 'task title' || h === 'title' || h === 'task name' || h.includes('task title')
    );
    if (found >= 0) colTitle = found;
  } else if (firstRow.length === 1) {
    colTitle = 0;
  }

  const map = new Map<string, string>();
  for (let i = startIdx; i < rows.length; i++) {
    const val = String(rows[i]?.[colTitle] ?? '').trim();
    if (!val) continue;
    const lower = val.toLowerCase();
    if (lower === 'task title' || lower === 'title' || lower === 'task name') continue;
    if (!map.has(lower)) {
      map.set(lower, val);
    }
  }
  return Array.from(map.values());
}

export async function readTaskTitlesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[]> {
  const { title } = await resolveTaskTitlesSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskTitlesHeaders(accessToken, title, spreadsheetId);
  return parseTaskTitlesMatrix(rows);
}

export async function appendTaskTitleToGoogleSheet(
  accessToken: string,
  taskTitle: string,
  recordId?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID,
  createdAt?: string
): Promise<void> {
  const cleaned = taskTitle.trim();
  if (!cleaned) return;
  const { title } = await resolveTaskTitlesSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskTitlesHeaders(accessToken, title, spreadsheetId);
  const existing = parseTaskTitlesMatrix(rows);

  if (existing.some(t => t.toLowerCase() === cleaned.toLowerCase())) {
    return;
  }

  const id = recordId || `tt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:C`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [taskTitleToSheetRow(id, cleaned, createdAt || new Date().toISOString(), rows[0])]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to save task title to Task Titles sheet (${res.status}): ${errBody}`);
  }
}

export async function syncTaskTitlesToGoogleSheet(
  accessToken: string,
  customTaskTitles: string[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; taskTitles: string[]; sheetTitle: string }> {
  const { title } = await resolveTaskTitlesSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskTitlesHeaders(accessToken, title, spreadsheetId);
  const existing = parseTaskTitlesMatrix(rows);
  const existingSet = new Set(existing.map(t => t.trim().toLowerCase()));

  const newRows: (string | number)[][] = [];
  customTaskTitles.forEach((item, idx) => {
    const cleaned = (item || '').trim();
    if (!cleaned || existingSet.has(cleaned.toLowerCase())) return;
    existingSet.add(cleaned.toLowerCase());
    newRows.push(taskTitleToSheetRow(`tt-${Date.now()}-${idx}`, cleaned, new Date().toISOString(), rows[0]));
  });

  if (newRows.length > 0) {
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:C`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: newRows })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync Task Titles sheet (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readTaskTitlesFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: newRows.length, taskTitles: refreshed, sheetTitle: title };
}
