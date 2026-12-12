import {
  AdvanceRecord,
  AttendanceEmployeeProfile,
  AttendanceIncentiveRecord,
  AttendanceRecord,
  AttendanceStatus
} from '../types';
import {
  calculateWorkedMinutes,
  EmployeeMonthlyPayrollSummary,
  formatDurationMinutes
} from './attendancePayroll';
import { MASTER_SPREADSHEET_ID, parseDateToIso } from './csvParser';

export const ATTENDANCE_SHEET_TITLE = 'Attendance';
export const ATTENDANCE_HEADERS = [
  'ID',
  'Entry Type',
  'Date',
  'Month',
  'Employee ID',
  'Employee Name',
  'Status',
  'In Time',
  'Out Time',
  'Worked Minutes',
  'Worked Hours',
  'Amount',
  'Payment Mode / Role',
  'Allowed Off Days',
  'Remarks / Reason',
  'Updated By',
  'Created At',
  'Updated At'
];

export type AttendanceSheetEntryType =
  | 'Daily Attendance'
  | 'Advance'
  | 'Advance Repayment'
  | 'Incentive'
  | 'Payroll Profile'
  | 'Monthly Payroll';

export interface AttendanceSheetRowPayload {
  id: string;
  entryType: AttendanceSheetEntryType;
  date: string;
  month: string;
  employeeId: string;
  employeeName: string;
  status: string;
  inTime: string;
  outTime: string;
  workedMinutes: number | '';
  workedHours: string;
  amount: number | '';
  modeOrRole: string;
  allowedOffDays: number | '';
  remarks: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedAttendanceSheetData {
  attendanceRecords: AttendanceRecord[];
  attendanceAdvances: AdvanceRecord[];
  attendanceIncentives: AttendanceIncentiveRecord[];
  attendanceProfiles: Record<string, AttendanceEmployeeProfile>;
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

function formatDisplayDateFromIso(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function normalizeAttendanceStatus(raw: string): AttendanceStatus {
  const s = raw.trim().toLowerCase();
  if (s === 'half day' || s === 'half-day' || s === 'half') return 'Half Day';
  if (s === 'off' || s === 'leave' || s === 'week off') return 'Off';
  if (s === 'absent' || s === 'ab') return 'Absent';
  return 'Present';
}

function normalizePaymentMode(raw: string): AdvanceRecord['paymentMode'] {
  const s = raw.trim().toLowerCase();
  if (s === 'upi') return 'UPI';
  if (s.includes('bank')) return 'Bank Transfer';
  if (s.includes('deduct') || s.includes('salary')) return 'Salary Deduction';
  return 'Cash';
}

export function attendanceRecordToSheetPayload(
  rec: AttendanceRecord,
  monthlySalary?: number
): AttendanceSheetRowPayload {
  const needsTime = rec.status === 'Present' || rec.status === 'Half Day';
  const workedMins = needsTime
    ? rec.workedMinutes ?? calculateWorkedMinutes(rec.inTime || '', rec.outTime || '')
    : 0;
  return {
    id: rec.id,
    entryType: 'Daily Attendance',
    date: rec.date,
    month: rec.date ? rec.date.slice(0, 7) : '',
    employeeId: rec.employeeId,
    employeeName: rec.employeeName,
    status: rec.status,
    inTime: needsTime ? rec.inTime || '' : '',
    outTime: needsTime ? rec.outTime || '' : '',
    workedMinutes: needsTime ? workedMins : 0,
    workedHours: needsTime ? formatDurationMinutes(workedMins) : '—',
    amount: monthlySalary !== undefined && monthlySalary > 0 ? monthlySalary : '',
    modeOrRole: '',
    allowedOffDays: '',
    remarks: rec.remarks || '',
    updatedBy: rec.updatedBy || '',
    createdAt: rec.updatedAt || new Date().toISOString(),
    updatedAt: rec.updatedAt || new Date().toISOString()
  };
}

export function attendanceAdvanceToSheetPayload(
  adv: AdvanceRecord,
  employeeId?: string,
  updatedBy?: string
): AttendanceSheetRowPayload {
  const isoDate = adv.isoDate || parseDateToIso(adv.date) || '';
  return {
    id: adv.id,
    entryType: adv.type === 'repayment' ? 'Advance Repayment' : 'Advance',
    date: isoDate,
    month: isoDate ? isoDate.slice(0, 7) : '',
    employeeId: employeeId || '',
    employeeName: adv.workerName,
    status: adv.type === 'repayment' ? 'Repayment' : 'Advance',
    inTime: '',
    outTime: '',
    workedMinutes: '',
    workedHours: '',
    amount: Number(adv.amount) || 0,
    modeOrRole: adv.paymentMode || 'Cash',
    allowedOffDays: '',
    remarks: adv.note || '',
    updatedBy: updatedBy || '',
    createdAt: adv.createdAt || new Date().toISOString(),
    updatedAt: adv.updatedAt || adv.createdAt || new Date().toISOString()
  };
}

export function attendanceIncentiveToSheetPayload(
  inc: AttendanceIncentiveRecord
): AttendanceSheetRowPayload {
  const month = inc.month || (inc.date ? inc.date.slice(0, 7) : '');
  return {
    id: inc.id,
    entryType: 'Incentive',
    date: inc.date || '',
    month,
    employeeId: inc.employeeId,
    employeeName: inc.employeeName,
    status: 'Incentive',
    inTime: '',
    outTime: '',
    workedMinutes: '',
    workedHours: '',
    amount: Number(inc.amount) || 0,
    modeOrRole: 'Monthly Incentive',
    allowedOffDays: '',
    remarks: inc.reason || '',
    updatedBy: inc.createdBy || '',
    createdAt: inc.createdAt || new Date().toISOString(),
    updatedAt: inc.createdAt || new Date().toISOString()
  };
}

export function attendanceProfileToSheetPayload(
  profile: AttendanceEmployeeProfile,
  updatedBy?: string
): AttendanceSheetRowPayload {
  const roleDept = [profile.role || '', profile.department || ''].filter(Boolean).join(' | ');
  return {
    id: `prof-${profile.employeeId}`,
    entryType: 'Payroll Profile',
    date: (profile.updatedAt || new Date().toISOString()).slice(0, 10),
    month: '',
    employeeId: profile.employeeId,
    employeeName: profile.employeeName,
    status: profile.status || 'Active',
    inTime: '',
    outTime: '',
    workedMinutes: '',
    workedHours: '',
    amount: profile.monthlySalary !== undefined ? Number(profile.monthlySalary) || 0 : '',
    modeOrRole: roleDept,
    allowedOffDays: profile.allowedOffDays !== undefined ? Number(profile.allowedOffDays) : 2,
    remarks: 'Attendance & Payroll Profile',
    updatedBy: updatedBy || '',
    createdAt: profile.updatedAt || new Date().toISOString(),
    updatedAt: profile.updatedAt || new Date().toISOString()
  };
}

export function monthlyPayrollSummaryToSheetPayload(
  summary: EmployeeMonthlyPayrollSummary,
  updatedBy?: string
): AttendanceSheetRowPayload {
  const nowIso = new Date().toISOString();
  const roleDept = [summary.employee.role || '', summary.employee.department || '']
    .filter(Boolean)
    .join(' | ');
  const breakdown = `Base: ${summary.baseSalary} | Present: ${summary.presentDays} | Off: ${summary.offDays}/${summary.allowedOffDays} (Extra: ${summary.extraOffDays}) | Absent: ${summary.absentDays} | Deduct: ${summary.deductSalary} | Incentive: ${summary.incentiveAmount} | Advance: ${summary.lessAdvanceSalary} | Net: ${summary.netSalary}`;
  return {
    id: `pay-${summary.month}-${summary.employee.id}`,
    entryType: 'Monthly Payroll',
    date: `${summary.month}-01`,
    month: summary.month,
    employeeId: summary.employee.id,
    employeeName: summary.employee.name,
    status: 'Net Salary',
    inTime: '',
    outTime: '',
    workedMinutes: summary.totalWorkedMinutes,
    workedHours: formatDurationMinutes(summary.totalWorkedMinutes),
    amount: summary.netSalary,
    modeOrRole: roleDept,
    allowedOffDays: summary.allowedOffDays,
    remarks: breakdown,
    updatedBy: updatedBy || '',
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

function payloadToRow(p: AttendanceSheetRowPayload): (string | number)[] {
  return [
    p.id,
    p.entryType,
    p.date || '',
    p.month || '',
    p.employeeId || '',
    p.employeeName || '',
    p.status || '',
    p.inTime || '',
    p.outTime || '',
    p.workedMinutes === '' ? '' : Number(p.workedMinutes) || 0,
    p.workedHours || '',
    p.amount === '' ? '' : Number(p.amount) || 0,
    p.modeOrRole || '',
    p.allowedOffDays === '' ? '' : Number(p.allowedOffDays) || 0,
    p.remarks || '',
    p.updatedBy || '',
    p.createdAt || new Date().toISOString(),
    p.updatedAt || ''
  ];
}

export function parseAttendanceSheetMatrix(rows: string[][]): ParsedAttendanceSheetData {
  const attendanceRecords: AttendanceRecord[] = [];
  const attendanceAdvances: AdvanceRecord[] = [];
  const attendanceIncentives: AttendanceIncentiveRecord[] = [];
  const attendanceProfiles: Record<string, AttendanceEmployeeProfile> = {};

  if (!rows || rows.length < 2) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }

  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(['id'], 0);
  const idxEntryType = findCol(['entry type', 'record type', 'type'], 1);
  const idxDate = findCol(['date'], 2);
  const idxMonth = findCol(['month'], 3);
  const idxEmpId = findCol(['employee id', 'emp id'], 4);
  const idxEmpName = findCol(['employee name', 'staff name', 'name'], 5);
  const idxStatus = findCol(['status'], 6);
  const idxInTime = findCol(['in time', 'in'], 7);
  const idxOutTime = findCol(['out time', 'out'], 8);
  const idxWorkedMins = findCol(['worked minutes', 'minutes'], 9);
  const idxAmount = findCol(['amount', 'salary'], 11);
  const idxModeOrRole = findCol(['payment mode / role', 'payment mode', 'mode', 'role'], 12);
  const idxAllowedOff = findCol(['allowed off days', 'allowed off', 'paid off'], 13);
  const idxRemarks = findCol(['remarks / reason', 'remarks', 'reason', 'note'], 14);
  const idxUpdatedBy = findCol(['updated by', 'created by'], 15);
  const idxCreated = findCol(['created at', 'created'], 16);
  const idxUpdated = findCol(['updated at', 'updated'], 17);

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const id = String(cols[idxId] || '').trim();
    const entryTypeRaw = String(cols[idxEntryType] || '').trim().toLowerCase();
    const empName = String(cols[idxEmpName] || '').trim();
    if (!empName && !id) continue;

    const rawDate = String(cols[idxDate] || '').trim();
    const isoDate = rawDate ? parseDateToIso(rawDate) || rawDate : '';
    const rawMonth = String(cols[idxMonth] || '').trim() || (isoDate ? isoDate.slice(0, 7) : '');
    const empId = String(cols[idxEmpId] || '').trim() || `staff-sheet-${empName.toLowerCase().replace(/\s+/g, '-')}`;
    const statusRaw = String(cols[idxStatus] || '').trim();
    const amountNum = parseFloat(String(cols[idxAmount] || '').replace(/[^0-9.-]/g, '')) || 0;
    const modeOrRole = String(cols[idxModeOrRole] || '').trim();
    const remarks = String(cols[idxRemarks] || '').trim();
    const updatedBy = String(cols[idxUpdatedBy] || '').trim();
    const createdAt = String(cols[idxCreated] || '').trim() || new Date().toISOString();
    const updatedAt = String(cols[idxUpdated] || '').trim() || createdAt;

    if (entryTypeRaw.includes('monthly payroll') || id.startsWith('pay-')) {
      continue;
    }

    if (entryTypeRaw.includes('advance') || id.startsWith('adv-')) {
      const isRepayment =
        entryTypeRaw.includes('repayment') || statusRaw.toLowerCase().includes('repayment');
      attendanceAdvances.push({
        id: id || `adv-att-row-${i + 1}`,
        date: formatDisplayDateFromIso(isoDate) || rawDate,
        isoDate,
        workerName: empName,
        site: 'Office / Payroll',
        type: isRepayment ? 'repayment' : 'advance',
        amount: amountNum,
        paymentMode: normalizePaymentMode(modeOrRole),
        note: remarks,
        createdAt,
        updatedAt,
        source: 'attendance'
      });
      continue;
    }

    if (entryTypeRaw.includes('incentive') || id.startsWith('inc-')) {
      attendanceIncentives.push({
        id: id || `inc-row-${i + 1}`,
        employeeId: empId,
        employeeName: empName,
        month: rawMonth || (isoDate ? isoDate.slice(0, 7) : ''),
        date: isoDate,
        amount: amountNum,
        reason: remarks || 'Monthly Performance Incentive',
        createdAt,
        createdBy: updatedBy || undefined
      });
      continue;
    }

    if (entryTypeRaw.includes('profile') || id.startsWith('prof-')) {
      const [rolePart, deptPart] = modeOrRole.split('|').map(s => s.trim());
      const rawAllowed = String(cols[idxAllowedOff] || '').trim();
      const parsedAllowed = parseFloat(rawAllowed.replace(/[^0-9.-]/g, ''));
      const allowedOff = rawAllowed !== '' && Number.isFinite(parsedAllowed) ? Math.max(0, parsedAllowed) : 2;
      const rawAmount = String(cols[idxAmount] || '').trim();
      attendanceProfiles[empId] = {
        employeeId: empId,
        employeeName: empName,
        ...(rawAmount !== '' ? { monthlySalary: amountNum } : {}),
        allowedOffDays: allowedOff,
        role: rolePart || '',
        department: deptPart || '',
        status: statusRaw.toLowerCase().includes('inactive') ? 'Inactive' : 'Active',
        updatedAt
      };
      continue;
    }

    // Default: Daily Attendance row
    if (isoDate && empName) {
      const status = normalizeAttendanceStatus(statusRaw);
      const inTime = String(cols[idxInTime] || '').trim();
      const outTime = String(cols[idxOutTime] || '').trim();
      const rawWorked = parseFloat(String(cols[idxWorkedMins] || '').replace(/[^0-9.-]/g, ''));
      const workedMinutes = Number.isFinite(rawWorked)
        ? rawWorked
        : status === 'Present' || status === 'Half Day'
        ? calculateWorkedMinutes(inTime, outTime)
        : 0;
      attendanceRecords.push({
        id: id || `att-${isoDate}-${empId}`,
        employeeId: empId,
        employeeName: empName,
        date: isoDate,
        status,
        inTime,
        outTime,
        workedMinutes,
        remarks,
        updatedAt,
        updatedBy: updatedBy || undefined
      });
    }
  }

  return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
}

interface AttendanceSheetCacheEntry {
  sheetId: number;
  title: string;
  sheetMetaAt: number;
  headersReady: boolean;
  rowIndexById: Map<string, number>;
  rowsFetchedAt: number;
}

const ATTENDANCE_META_TTL_MS = 5 * 60 * 1000;
const ATTENDANCE_ROWS_TTL_MS = 60 * 1000;
const attendanceSheetCache = new Map<string, AttendanceSheetCacheEntry>();

export function invalidateAttendanceSheetCache(spreadsheetId: string = MASTER_SPREADSHEET_ID): void {
  attendanceSheetCache.delete(spreadsheetId);
}

function getOrCreateCacheEntry(spreadsheetId: string): AttendanceSheetCacheEntry {
  let entry = attendanceSheetCache.get(spreadsheetId);
  if (!entry) {
    entry = {
      sheetId: 0,
      title: ATTENDANCE_SHEET_TITLE,
      sheetMetaAt: 0,
      headersReady: false,
      rowIndexById: new Map<string, number>(),
      rowsFetchedAt: 0
    };
    attendanceSheetCache.set(spreadsheetId, entry);
  }
  return entry;
}

function populateRowIndexCache(spreadsheetId: string, rows: string[][]): void {
  const entry = getOrCreateCacheEntry(spreadsheetId);
  const map = new Map<string, number>();
  for (let i = 1; i < rows.length; i++) {
    const rowId = String(rows[i]?.[0] || '').trim();
    if (rowId) map.set(rowId, i + 1);
  }
  entry.rowIndexById = map;
  entry.rowsFetchedAt = Date.now();
}

export async function resolveAttendanceSheetInfo(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID,
  createIfMissing: boolean = true
): Promise<{ sheetId: number; title: string }> {
  const cached = attendanceSheetCache.get(spreadsheetId);
  if (cached && cached.sheetMetaAt > 0 && Date.now() - cached.sheetMetaAt < ATTENDANCE_META_TTL_MS) {
    return { sheetId: cached.sheetId, title: cached.title };
  }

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
    return t === 'attendance' || t === 'attendance & payroll' || t === 'attendance payroll';
  });
  if (exact?.properties?.title && exact.properties.sheetId !== undefined) {
    const entry = getOrCreateCacheEntry(spreadsheetId);
    entry.sheetId = exact.properties.sheetId;
    entry.title = exact.properties.title;
    entry.sheetMetaAt = Date.now();
    return { sheetId: entry.sheetId, title: entry.title };
  }

  const partial = sheets.find(s => (s.properties?.title || '').toLowerCase().includes('attendance'));
  if (partial?.properties?.title && partial.properties.sheetId !== undefined) {
    const entry = getOrCreateCacheEntry(spreadsheetId);
    entry.sheetId = partial.properties.sheetId;
    entry.title = partial.properties.title;
    entry.sheetMetaAt = Date.now();
    return { sheetId: entry.sheetId, title: entry.title };
  }

  if (!createIfMissing) {
    throw new Error('Attendance page not found in Google Sheet.');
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
              title: ATTENDANCE_SHEET_TITLE
            }
          }
        }
      ]
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Failed to create Attendance page in Google Sheet (${createRes.status}): ${errBody}`);
  }
  const createJson = await createRes.json();
  const added = createJson?.replies?.[0]?.addSheet?.properties;
  const entry = getOrCreateCacheEntry(spreadsheetId);
  entry.sheetId = typeof added?.sheetId === 'number' ? added.sheetId : 0;
  entry.title = added?.title || ATTENDANCE_SHEET_TITLE;
  entry.sheetMetaAt = Date.now();
  return {
    sheetId: entry.sheetId,
    title: entry.title
  };
}

async function fetchAttendanceValues(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A:R`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Failed to read Attendance page (${res.status}): ${errBody}`);
  }
  const json = await res.json();
  return Array.isArray(json.values) ? json.values : [];
}

async function ensureAttendanceHeaders(
  accessToken: string,
  sheetTitle: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<string[][]> {
  const rows = await fetchAttendanceValues(accessToken, sheetTitle, spreadsheetId);
  const entry = getOrCreateCacheEntry(spreadsheetId);
  if (rows.length === 0 || rows[0].every(c => !String(c || '').trim())) {
    const range = encodeURIComponent(`${escapeSheetTitle(sheetTitle)}!A1:R1`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: [ATTENDANCE_HEADERS] })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to initialize Attendance headers (${res.status}): ${errBody}`);
    }
    entry.headersReady = true;
    populateRowIndexCache(spreadsheetId, [ATTENDANCE_HEADERS]);
    return [ATTENDANCE_HEADERS];
  }
  entry.headersReady = true;
  populateRowIndexCache(spreadsheetId, rows);
  return rows;
}

export async function readAttendanceFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<ParsedAttendanceSheetData> {
  const { title } = await resolveAttendanceSheetInfo(accessToken, spreadsheetId, true);
  const rows = await ensureAttendanceHeaders(accessToken, title, spreadsheetId);
  return parseAttendanceSheetMatrix(rows);
}

export async function upsertAttendanceRowsToGoogleSheet(
  accessToken: string,
  payloads: AttendanceSheetRowPayload[],
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<void> {
  if (!payloads || payloads.length === 0) return;

  const { title } = await resolveAttendanceSheetInfo(accessToken, spreadsheetId, true);
  const entry = getOrCreateCacheEntry(spreadsheetId);
  const hasFreshRowCache =
    entry.headersReady &&
    entry.rowsFetchedAt > 0 &&
    Date.now() - entry.rowsFetchedAt < ATTENDANCE_ROWS_TTL_MS;

  if (!hasFreshRowCache) {
    await ensureAttendanceHeaders(accessToken, title, spreadsheetId);
  }

  const rowIndexById = entry.rowIndexById;
  const updates: Array<{ range: string; values: (string | number)[][] }> = [];
  const appends: (string | number)[][] = [];
  const appendedIds: string[] = [];

  for (const payload of payloads) {
    const rowArr = payloadToRow(payload);
    const idKey = payload.id.trim();
    const existingRowNum = rowIndexById.get(idKey);
    if (existingRowNum) {
      updates.push({
        range: `${escapeSheetTitle(title)}!A${existingRowNum}:R${existingRowNum}`,
        values: [rowArr]
      });
    } else {
      appends.push(rowArr);
      appendedIds.push(idKey);
    }
  }

  if (updates.length > 0) {
    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`;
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
      invalidateAttendanceSheetCache(spreadsheetId);
      const errBody = await batchRes.text();
      throw new Error(`Failed to update Attendance rows (${batchRes.status}): ${errBody}`);
    }
  }

  if (appends.length > 0) {
    const appendRange = encodeURIComponent(`${escapeSheetTitle(title)}!A:R`);
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${appendRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const appendRes = await fetch(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: appends })
    });
    if (!appendRes.ok) {
      invalidateAttendanceSheetCache(spreadsheetId);
      const errBody = await appendRes.text();
      throw new Error(`Failed to append Attendance rows (${appendRes.status}): ${errBody}`);
    }
    try {
      const appendJson = await appendRes.json();
      const updatedRange = String(appendJson?.updates?.updatedRange || '');
      const rangeMatch = updatedRange.match(/![A-Z]+(\d+):/i);
      if (rangeMatch) {
        const startRow = Number(rangeMatch[1]);
        if (Number.isFinite(startRow) && startRow >= 2) {
          appendedIds.forEach((idKey, idx) => {
            if (idKey) rowIndexById.set(idKey, startRow + idx);
          });
          entry.rowsFetchedAt = Date.now();
        }
      } else {
        entry.rowsFetchedAt = 0;
      }
    } catch {
      entry.rowsFetchedAt = 0;
    }
  }
}

export async function deleteAttendanceRowFromGoogleSheet(
  accessToken: string,
  recordId: string,
  spreadsheetId: string = MASTER_SPREADSHEET_ID
): Promise<boolean> {
  const { sheetId, title } = await resolveAttendanceSheetInfo(accessToken, spreadsheetId, false);
  const rows = await fetchAttendanceValues(accessToken, title, spreadsheetId);
  populateRowIndexCache(spreadsheetId, rows);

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
    invalidateAttendanceSheetCache(spreadsheetId);
    const errBody = await res.text();
    throw new Error(`Failed to delete row from Attendance page (${res.status}): ${errBody}`);
  }
  const entry = getOrCreateCacheEntry(spreadsheetId);
  entry.rowsFetchedAt = 0; // Row indices below deleted row shift
  return true;
}
