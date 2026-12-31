import { TaskItem, TaskPriority, TaskStatus } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';

export const TASK_MANAGEMENT_SHEET_TITLE = 'Task Management';
export const TASK_MANAGEMENT_HEADERS = [
  'ID',
  'Task Title',
  'Assigned To',
  'Due Date',
  'Priority',
  'Status',
  'Instructions / Notes',
  'Reply Note',
  'Created At',
  'Updated At',
  'Place of Work',
  'Salary',
  'Expenses'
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

function normalizePriority(val: string): TaskPriority {
  const s = val.trim().toLowerCase();
  if (s === 'urgent') return 'Urgent';
  if (s === 'high') return 'High';
  if (s === 'low') return 'Low';
  return 'Medium';
}

function normalizeStatus(val: string): TaskStatus {
  const s = val.trim().toLowerCase();
  if (s === 'completed' || s === 'done') return 'Completed';
  if (s === 'in progress' || s === 'progress') return 'In Progress';
  return 'Pending';
}

function parseOptionalAmount(val: unknown): number | undefined {
  if (val === undefined || val === null) return undefined;
  const cleaned = String(val).replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

function recordToRow(rec: TaskItem): (string | number)[] {
  return [
    rec.id,
    rec.title || '',
    rec.assignee || 'Unassigned',
    rec.dueDate || '',
    rec.priority || 'Medium',
    rec.status || 'Pending',
    rec.notes || '',
    rec.replyNote || '',
    rec.createdAt || new Date().toISOString(),
    rec.updatedAt || '',
    rec.site || '',
    typeof rec.salary === 'number' && Number.isFinite(rec.salary) ? rec.salary : '',
    typeof rec.expenses === 'number' && Number.isFinite(rec.expenses) ? rec.expenses : ''
  ];
}

export async function resolveTaskManagementSheetInfo(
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
    return t === 'task management' || t === 'tasks' || t === 'task';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('task management');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Task Management page not found in Google Sheet.');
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
              title: TASK_MANAGEMENT_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Task Management page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || TASK_MANAGEMENT_SHEET_TITLE
  };
}

async function fetchTaskManagementValues(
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
    throw new Error(`Failed to read Task Management page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

async function ensureTaskManagementHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchTaskManagementValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const lastCol = colIndexToLetter(TASK_MANAGEMENT_HEADERS.length - 1);
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:${lastCol}1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [TASK_MANAGEMENT_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Task Management headers (${res.status}): ${errBody}`);
    }
    return [TASK_MANAGEMENT_HEADERS];
  }

  // Upgrade older sheets (e.g., A:J) by appending missing new headers without shifting existing columns
  const existingHeaders = [...rows[0]];
  const normExisting = existingHeaders.map(h => String(h || '').trim().toLowerCase());
  const requiredOptional: Array<{ label: string; aliases: string[] }> = [
    { label: 'Place of Work', aliases: ['place of work', 'site // block', 'site', 'work place', 'location'] },
    { label: 'Salary', aliases: ['salary', 'labour cost', 'labor cost', 'wages'] },
    { label: 'Expenses', aliases: ['expenses', 'expense', 'other exp', 'other expenses'] }
  ];
  let updated = false;
  for (const col of requiredOptional) {
    const hasCol = normExisting.some(h => col.aliases.some(a => h === a || h.includes(a)));
    if (!hasCol) {
      existingHeaders.push(col.label);
      normExisting.push(col.label.toLowerCase());
      updated = true;
    }
  }
  if (updated) {
    const lastCol = colIndexToLetter(existingHeaders.length - 1);
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:${lastCol}1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [existingHeaders] })
    });
    if (res.ok) {
      return [existingHeaders, ...rows.slice(1)];
    }
  }
  return rows;
}

export function parseTaskManagementMatrix(rows: string[][]): TaskItem[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxTitle = findCol(['task title', 'title', 'task'], 1);
  const idxAssignee = findCol(['assigned to', 'assignee', 'employee name', 'employee'], 2);
  const idxDueDate = findCol(['due date', 'date'], 3);
  const idxPriority = findCol(['priority'], 4);
  const idxStatus = findCol(['status'], 5);
  const idxNotes = findCol(['instructions / notes', 'instructions', 'notes', 'note'], 6);
  const idxReplyNote = findCol(['reply note', 'reply', 'replay note'], 7);
  const idxCreated = findCol(['created at', 'created'], 8);
  const idxUpdated = findCol(['updated at', 'updated'], 9);
  const idxSite = findCol(['place of work', 'site // block', 'site', 'work place', 'location'], -1);
  const idxSalary = findCol(['salary', 'labour cost', 'labor cost', 'wages'], -1);
  const idxExpenses = findCol(['expenses', 'expense', 'other exp', 'other expenses'], -1);

  const records: TaskItem[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const title = String(cols[idxTitle] || '').trim();
    if (!title) continue;
    const rawDue = String(cols[idxDueDate] || '').trim();
    const dueDate = rawDue ? (parseDateToIso(rawDue) || rawDue) : '';
    const site = idxSite >= 0 ? String(cols[idxSite] || '').trim() : '';
    const salary = idxSalary >= 0 ? parseOptionalAmount(cols[idxSalary]) : undefined;
    const expenses = idxExpenses >= 0 ? parseOptionalAmount(cols[idxExpenses]) : undefined;

    records.push({
      id: String(cols[idxId] || `task-sheet-row-${i + 1}`).trim(),
      title,
      ...(site ? { site } : {}),
      assignee: String(cols[idxAssignee] || '').trim() || 'Unassigned',
      dueDate,
      priority: normalizePriority(String(cols[idxPriority] || '')),
      status: normalizeStatus(String(cols[idxStatus] || '')),
      ...(salary !== undefined ? { salary } : {}),
      ...(expenses !== undefined ? { expenses } : {}),
      notes: String(cols[idxNotes] || '').trim(),
      replyNote: String(cols[idxReplyNote] || '').trim(),
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString(),
      updatedAt: String(cols[idxUpdated] || '').trim() || undefined
    });
  }
  return records.reverse();
}

export async function readTasksFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<TaskItem[]> {
  const { title } = await resolveTaskManagementSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskManagementHeaders(accessToken, title, spreadsheetId);
  return parseTaskManagementMatrix(rows);
}

export async function appendTaskToGoogleSheet(
  accessToken: string,
  record: TaskItem,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveTaskManagementSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskManagementHeaders(accessToken, title, spreadsheetId);
  const existing = parseTaskManagementMatrix(rows);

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
    throw new Error(`Failed to append task to Task Management page (${res.status}): ${errBody}`);
  }
}

export async function updateTaskInGoogleSheet(
  accessToken: string,
  record: TaskItem,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveTaskManagementSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskManagementHeaders(accessToken, title, spreadsheetId);

  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === record.id);
  if (rowIdx === -1) {
    await appendTaskToGoogleSheet(accessToken, record, spreadsheetId);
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
    throw new Error(`Failed to update task in Task Management page (${res.status}): ${errBody}`);
  }
}

export async function deleteTaskFromGoogleSheet(
  accessToken: string,
  taskId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveTaskManagementSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchTaskManagementValues(accessToken, title, spreadsheetId);

  const rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === taskId);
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
    throw new Error(`Failed to delete task from Task Management page (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncTasksToGoogleSheet(
  accessToken: string,
  localTasks: TaskItem[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: TaskItem[]; sheetTitle: string }> {
  const { title } = await resolveTaskManagementSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureTaskManagementHeaders(accessToken, title, spreadsheetId);
  const existing = parseTaskManagementMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localTasks.filter(t => !existingIds.has(t.id));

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
      throw new Error(`Failed to sync tasks to Task Management page (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readTasksFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
