import { StaffMemberRecord } from '../types';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';

export const OFFICE_SHEET_TITLE = 'Office';
export const OFFICE_HEADERS = [
  'ID',
  'Employee Name',
  'Role / Designation',
  'Department',
  'Phone Number',
  'Email',
  'Address',
  'Joining Date',
  'Salary',
  'Status',
  'Remarks',
  'Created At',
  'Updated At',
  'Allowed Off Days'
];

export const OFFICE_ALLOWED_OFF_EXACT_HEADERS = [
  'allowed off days',
  'allowed off',
  'allowed off days / month',
  'allowed off / month',
  'paid off days',
  'paid off',
  'off days / month',
  'off days/month',
  'off / month',
  'off/month',
  'off days',
  'off day',
  'monthly off',
  'no. of off',
  'no of off',
  'no. of off days',
  'no of off days',
  'off limit',
  'allowed leave',
  'allowed leaves',
  'paid leave',
  'paid leaves',
  'leave allowed',
  'off'
];

export const OFFICE_ALLOWED_OFF_CONTAINS_HEADERS = [
  'allowed off',
  'paid off',
  'off days',
  'off day',
  'off / month',
  'off/month',
  'monthly off',
  'no. of off',
  'no of off',
  'off limit',
  'allowed leave',
  'paid leave',
  'leave allowed'
];

export function isOfficeAllowedOffHeader(header: string): boolean {
  const k = String(header || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!k) return false;
  if (OFFICE_ALLOWED_OFF_EXACT_HEADERS.includes(k)) return true;
  return OFFICE_ALLOWED_OFF_CONTAINS_HEADERS.some(c => k.includes(c));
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

function colIndexToLetter(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function normalizeAllowedOffValue(val: unknown): number | undefined {
  if (val === undefined || val === null) return undefined;
  const cleaned = String(val).trim();
  if (!cleaned) return undefined;
  const parsed = parseFloat(cleaned.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : undefined;
}

function recordToRow(rec: StaffMemberRecord, headers?: string[]): (string | number)[] {
  const allowedOffVal =
    rec.allowedOffDays !== undefined && Number.isFinite(Number(rec.allowedOffDays))
      ? Math.max(0, Number(rec.allowedOffDays))
      : 2;

  if (!headers || headers.length === 0) {
    return [
      rec.id,
      rec.name,
      rec.role || '',
      rec.department || '',
      rec.phone || '',
      rec.email || '',
      rec.address || '',
      rec.joiningDate || '',
      Number(rec.salary) || 0,
      rec.status === 'Inactive' ? 'Inactive' : 'Active',
      rec.remarks || '',
      rec.createdAt || new Date().toISOString(),
      rec.updatedAt || '',
      allowedOffVal
    ];
  }

  return headers.map(h => {
    const k = String(h || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (k === 'id') return rec.id;
    if (k === 'employee name' || k === 'staff name' || k === 'name') return rec.name;
    if (k.includes('role') || k.includes('designation') || k === 'position') return rec.role || '';
    if (k.includes('department') || k === 'dept') return rec.department || '';
    if (k.includes('phone') || k.includes('mobile') || k.includes('contact')) return rec.phone || '';
    if (k.includes('email') || k.includes('e-mail')) return rec.email || '';
    if (k === 'address') return rec.address || '';
    if (k.includes('joining') || k.includes('join date') || k === 'doj') return rec.joiningDate || '';
    if (k.includes('salary') || k.includes('wage') || k === 'pay') return Number(rec.salary) || 0;
    if (isOfficeAllowedOffHeader(k)) return allowedOffVal;
    if (k === 'status') return rec.status === 'Inactive' ? 'Inactive' : 'Active';
    if (k.includes('remark') || k.includes('note')) return rec.remarks || '';
    if (k.includes('created')) return rec.createdAt || new Date().toISOString();
    if (k.includes('updated')) return rec.updatedAt || '';
    return '';
  });
}

export async function resolveOfficeSheetInfo(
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
    return t === 'office' || t === 'office staff' || t === 'staff details' || t === 'staff';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    return { sheetId: exact.properties.sheetId, title: exact.properties.title };
  }

  const partial = sheets.find(s => {
    const t = (s.properties?.title || '').toLowerCase();
    return t.includes('office') || t.includes('staff');
  });
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    return { sheetId: partial.properties.sheetId, title: partial.properties.title };
  }

  if (!createIfMissing) {
    throw new Error('Office page not found in Google Sheet.');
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
              title: OFFICE_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Office page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: typeof added?.sheetId === 'number' ? added.sheetId : 0,
    title: added?.title || OFFICE_SHEET_TITLE
  };
}

async function fetchOfficeValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:Z`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Office page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureOfficeHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchOfficeValues(accessToken, sheetTitle, spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const endCol = colIndexToLetter(OFFICE_HEADERS.length - 1);
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:${endCol}1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [OFFICE_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Office headers (${res.status}): ${errBody}`);
    }
    return [OFFICE_HEADERS];
  }

  const rawHeaderRow = rows[0].map(c => String(c || '').trim());
  let lastNonEmptyIdx = rawHeaderRow.length - 1;
  while (lastNonEmptyIdx >= 0 && !rawHeaderRow[lastNonEmptyIdx]) {
    lastNonEmptyIdx--;
  }
  const headerRow = rawHeaderRow.slice(0, lastNonEmptyIdx + 1);
  const hasAllowedOffCol = headerRow.some(h => isOfficeAllowedOffHeader(h));

  if (!hasAllowedOffCol) {
    const targetColIdx = headerRow.length;
    const colLetter = colIndexToLetter(targetColIdx);
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!${colLetter}1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [['Allowed Off Days']] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to add Allowed Off Days column to Office sheet (${res.status}): ${errBody}`);
    }
    rows[0] = [...headerRow, 'Allowed Off Days'];
  }

  return rows;
}

export function parseOfficeStaffMatrix(rows: string[][]): StaffMemberRecord[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase().replace(/\s+/g, ' '));

  const findCol = (candidates: string[], fallbackIdx: number, exactOnly: string[] = []) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c) || exactOnly.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxName = findCol(['employee name', 'staff name', 'name'], 1);
  const idxRole = findCol(['role / designation', 'designation', 'role', 'position'], 2);
  const idxDept = findCol(['department', 'dept'], 3);
  const idxPhone = findCol(['phone number', 'phone', 'mobile', 'contact'], 4);
  const idxEmail = findCol(['email', 'e-mail'], 5);
  const idxAddress = findCol(['address'], 6);
  const idxJoiningDate = findCol(['joining date', 'join date', 'doj'], 7);
  const idxSalary = findCol(['salary', 'total salary', 'monthly salary', 'basic salary', 'gross salary', 'wage', 'pay'], 8);
  const idxStatus = findCol(['status'], 9);
  const idxRemarks = findCol(['remarks', 'remark', 'note', 'notes'], 10);
  const idxCreated = findCol(['created at', 'created'], 11);
  const idxUpdated = findCol(['updated at', 'updated'], 12);
  const idxAllowedOff = findCol(
    OFFICE_ALLOWED_OFF_CONTAINS_HEADERS,
    -1,
    OFFICE_ALLOWED_OFF_EXACT_HEADERS
  );

  const records: StaffMemberRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const name = String(cols[idxName] || '').trim();
    if (!name) continue;
    const id = String(cols[idxId] || `office-row-${i + 1}`).trim();
    const rawSalary = String(cols[idxSalary] || '').replace(/[^0-9.-]/g, '');
    const salary = parseFloat(rawSalary) || 0;
    const rawJoining = String(cols[idxJoiningDate] || '').trim();
    const joiningDate = rawJoining ? (parseDateToIso(rawJoining) || rawJoining) : '';
    const allowedOffDays = idxAllowedOff >= 0 ? normalizeAllowedOffValue(cols[idxAllowedOff]) : undefined;
    const rawStatus = String(cols[idxStatus] || '').trim().toLowerCase();
    const status: 'Active' | 'Inactive' = rawStatus.includes('inactive') ? 'Inactive' : 'Active';

    records.push({
      id,
      name,
      role: String(cols[idxRole] || '').trim(),
      department: String(cols[idxDept] || '').trim(),
      phone: String(cols[idxPhone] || '').trim(),
      email: String(cols[idxEmail] || '').trim(),
      address: String(cols[idxAddress] || '').trim(),
      joiningDate,
      salary,
      ...(allowedOffDays !== undefined ? { allowedOffDays } : {}),
      status,
      remarks: String(cols[idxRemarks] || '').trim(),
      createdAt: String(cols[idxCreated] || '').trim() || new Date().toISOString(),
      updatedAt: String(cols[idxUpdated] || '').trim() || undefined,
      source: 'office'
    });
  }
  return records.reverse();
}

export async function readOfficeStaffFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<StaffMemberRecord[]> {
  const { title } = await resolveOfficeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureOfficeHeaders(accessToken, title, spreadsheetId);
  return parseOfficeStaffMatrix(rows);
}

export async function appendOfficeStaffToGoogleSheet(
  accessToken: string,
  record: StaffMemberRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveOfficeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureOfficeHeaders(accessToken, title, spreadsheetId);
  const existing = parseOfficeStaffMatrix(rows);

  const dup = existing.some(r => r.id === record.id);
  if (dup) return;

  const headers = rows[0] || OFFICE_HEADERS;
  const endCol = colIndexToLetter(Math.max(headers.length, OFFICE_HEADERS.length) - 1);
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:${endCol}`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      values: [recordToRow(record, headers)]
    })
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to append staff record to Office page (${res.status}): ${errBody}`);
  }
}

export async function updateOfficeStaffInGoogleSheet(
  accessToken: string,
  record: StaffMemberRecord,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  const { title } = await resolveOfficeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureOfficeHeaders(accessToken, title, spreadsheetId);
  const headers = rows[0] || OFFICE_HEADERS;
  const normHeaders = headers.map(h => String(h || '').trim().toLowerCase());
  const idIdx = Math.max(0, normHeaders.findIndex(h => h === 'id'));
  const nameIdx = Math.max(1, normHeaders.findIndex(h => h === 'employee name' || h === 'staff name' || h === 'name'));

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[idIdx] || '').trim() === record.id);
  if (rowIdx === -1) {
    const nameLower = record.name.trim().toLowerCase();
    rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[nameIdx] || '').trim().toLowerCase() === nameLower);
  }

  if (rowIdx === -1) {
    await appendOfficeStaffToGoogleSheet(accessToken, record, spreadsheetId);
    return;
  }

  const rowNum = rowIdx + 1;
  const rowValues = recordToRow(record, headers);
  const endCol = colIndexToLetter(Math.max(rowValues.length, headers.length) - 1);
  const range = encodeURIComponent(`${escapeSheetTitle(title)}!A${rowNum}:${endCol}${rowNum}`);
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
    throw new Error(`Failed to update staff record in Office page (${res.status}): ${errBody}`);
  }
}

export async function deleteOfficeStaffFromGoogleSheet(
  accessToken: string,
  recordId: string,
  employeeName?: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveOfficeSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchOfficeValues(accessToken, title, spreadsheetId);

  let rowIdx = rows.findIndex((cols, idx) => idx > 0 && String(cols[0] || '').trim() === recordId);
  if (rowIdx === -1 && employeeName) {
    const targetLower = employeeName.trim().toLowerCase();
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
    throw new Error(`Failed to delete staff record from Office page (${res.status}): ${errBody}`);
  }
  return true;
}

export async function syncOfficeStaffToGoogleSheet(
  accessToken: string,
  localStaff: StaffMemberRecord[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<{ pushedCount: number; allRecords: StaffMemberRecord[]; sheetTitle: string }> {
  const { title } = await resolveOfficeSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureOfficeHeaders(accessToken, title, spreadsheetId);
  const existing = parseOfficeStaffMatrix(rows);
  const existingIds = new Set(existing.map(r => r.id));

  const missing = localStaff.filter(s => !existingIds.has(s.id));

  if (missing.length > 0) {
    const headers = rows[0] || OFFICE_HEADERS;
    const endCol = colIndexToLetter(Math.max(headers.length, OFFICE_HEADERS.length) - 1);
    const range = encodeURIComponent(`${escapeSheetTitle(title)}!A:${endCol}`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: [...missing].reverse().map(rec => recordToRow(rec, headers))
      })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to sync staff records to Office page (${res.status}): ${errBody}`);
    }
  }

  const refreshed = await readOfficeStaffFromGoogleSheet(accessToken, spreadsheetId);
  return { pushedCount: missing.length, allRecords: refreshed, sheetTitle: title };
}
