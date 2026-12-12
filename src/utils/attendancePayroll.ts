import {
  AdvanceRecord,
  AttendanceEmployeeProfile,
  AttendanceIncentiveRecord,
  AttendanceRecord,
  StaffMemberRecord
} from '../types';

export interface ResolvedAttendanceEmployee {
  id: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  email: string;
  joiningDate: string;
  monthlySalary: number;
  allowedOffDays: number;
  allowedOffSource?: 'office_sheet' | 'payroll_profile' | 'local_staff' | 'default';
  status: 'Active' | 'Inactive';
  source: 'office' | 'local';
}

export interface EmployeeDailyAttendanceSlot {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  weekdayShort: string;
  record: AttendanceRecord | null;
}

export interface EmployeeMonthlyPayrollSummary {
  employee: ResolvedAttendanceEmployee;
  month: string; // YYYY-MM
  daysInMonth: number;
  allowedOffDays: number;
  workingDaysBasis: number; // e.g., 30 - 2 = 28
  perDaySalary: number; // e.g., 15000 / 28
  fullPresentDays: number;
  halfDays: number;
  presentDays: number; // fullPresentDays + halfDays * 0.5
  offDays: number;
  extraOffDays: number; // max(0, offDays - allowedOffDays)
  absentDays: number;
  unmarkedDays: number;
  deductibleDays: number; // extraOffDays + absentDays + halfDays * 0.5
  totalWorkedMinutes: number;
  baseSalary: number;
  deductSalary: number;
  incentiveAmount: number;
  grossAdvanceGiven: number;
  advanceRepaid: number;
  lessAdvanceSalary: number;
  netSalary: number;
  dailySlots: EmployeeDailyAttendanceSlot[];
  monthAdvances: AdvanceRecord[];
  monthIncentives: AttendanceIncentiveRecord[];
}

export function normalizeEmployeeName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function getDaysInMonth(monthStr: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthStr || '').trim());
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!year || month < 1 || month > 12) return 30;
  return new Date(year, month, 0).getDate();
}

export function formatMonthLabel(monthStr: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthStr || '').trim());
  if (!match) return monthStr;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric'
  });
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function calculateWorkedMinutes(inTime: string, outTime: string): number {
  const start = parseTimeToMinutes(inTime);
  const end = parseTimeToMinutes(outTime);
  if (start === null || end === null) return 0;
  if (end >= start) return end - start;
  return 24 * 60 - start + end;
}

export function formatDurationMinutes(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '—';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export function formatTime12Hour(hhmm: string): string {
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return '—';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function resolveAttendanceEmployees(
  officeStaff: StaffMemberRecord[],
  localStaff: StaffMemberRecord[],
  profiles: Record<string, AttendanceEmployeeProfile> = {}
): ResolvedAttendanceEmployee[] {
  const mergedMap = new Map<string, ResolvedAttendanceEmployee>();
  const authoritativeOfficeOffKeys = new Set<string>();

  const findLatestProfile = (empId: string, normName: string): AttendanceEmployeeProfile | undefined => {
    const direct = profiles[empId];
    const matchesByName = Object.values(profiles || {}).filter(
      p => p && normalizeEmployeeName(p.employeeName) === normName
    );
    const candidates = direct ? [direct, ...matchesByName.filter(p => p !== direct)] : matchesByName;
    if (candidates.length === 0) return undefined;
    return candidates.reduce((best, cur) =>
      (cur.updatedAt || '') > (best.updatedAt || '') ? cur : best
    );
  };

  const upsert = (emp: StaffMemberRecord, source: 'office' | 'local') => {
    const key = normalizeEmployeeName(emp.name);
    if (!key) return;
    const profile = findLatestProfile(emp.id, key);

    const existing = mergedMap.get(key);
    const isOfficeSource = source === 'office';
    const existingIsOffice = existing?.source === 'office';
    const sheetSalary = Number(emp.salary) || 0;

    let resolvedSalary = 0;
    if (isOfficeSource) {
      // Load Total Salary directly from the Office page Salary column of Google Sheet
      resolvedSalary = sheetSalary;
    } else if (existingIsOffice) {
      // Keep the authoritative Office sheet Salary column even if a local record exists
      resolvedSalary = existing.monthlySalary;
    } else {
      resolvedSalary =
        profile?.monthlySalary !== undefined
          ? Number(profile.monthlySalary) || 0
          : sheetSalary || existing?.monthlySalary || 0;
    }

    const hasStaffAllowedOff =
      emp.allowedOffDays !== undefined &&
      emp.allowedOffDays !== null &&
      Number.isFinite(Number(emp.allowedOffDays));
    const staffAllowedOff = hasStaffAllowedOff
      ? Math.max(0, Number(emp.allowedOffDays))
      : undefined;
    const profileAllowedOff =
      profile?.allowedOffDays !== undefined && Number.isFinite(Number(profile.allowedOffDays))
        ? Math.max(0, Number(profile.allowedOffDays))
        : undefined;

    if (isOfficeSource && staffAllowedOff !== undefined) {
      authoritativeOfficeOffKeys.add(key);
    }

    let resolvedAllowedOff = 2;
    let resolvedAllowedOffSource: ResolvedAttendanceEmployee['allowedOffSource'] = 'default';

    if (isOfficeSource) {
      if (staffAllowedOff !== undefined) {
        resolvedAllowedOff = staffAllowedOff;
        resolvedAllowedOffSource = 'office_sheet';
      } else if (profileAllowedOff !== undefined) {
        resolvedAllowedOff = profileAllowedOff;
        resolvedAllowedOffSource = 'payroll_profile';
      } else if (existing?.allowedOffDays !== undefined) {
        resolvedAllowedOff = existing.allowedOffDays;
        resolvedAllowedOffSource = existing.allowedOffSource || 'default';
      }
    } else if (authoritativeOfficeOffKeys.has(key) && existing) {
      resolvedAllowedOff = existing.allowedOffDays;
      resolvedAllowedOffSource = existing.allowedOffSource || 'office_sheet';
    } else if (staffAllowedOff !== undefined) {
      resolvedAllowedOff = staffAllowedOff;
      resolvedAllowedOffSource = 'local_staff';
    } else if (profileAllowedOff !== undefined) {
      resolvedAllowedOff = profileAllowedOff;
      resolvedAllowedOffSource = 'payroll_profile';
    } else if (existing?.allowedOffDays !== undefined) {
      resolvedAllowedOff = existing.allowedOffDays;
      resolvedAllowedOffSource = existing.allowedOffSource || 'default';
    }

    const resolved: ResolvedAttendanceEmployee = {
      id: existing?.id || emp.id,
      name: (existingIsOffice ? existing.name : emp.name).trim(),
      role: isOfficeSource
        ? emp.role || profile?.role || existing?.role || ''
        : existingIsOffice
          ? existing.role || emp.role || ''
          : profile?.role ?? emp.role ?? existing?.role ?? '',
      department: isOfficeSource
        ? emp.department || profile?.department || existing?.department || ''
        : existingIsOffice
          ? existing.department || emp.department || ''
          : profile?.department ?? emp.department ?? existing?.department ?? '',
      phone: (existingIsOffice ? existing.phone : emp.phone) || emp.phone || existing?.phone || '',
      email: (existingIsOffice ? existing.email : emp.email) || emp.email || existing?.email || '',
      joiningDate: (existingIsOffice ? existing.joiningDate : emp.joiningDate) || emp.joiningDate || existing?.joiningDate || '',
      monthlySalary: resolvedSalary,
      allowedOffDays: resolvedAllowedOff,
      allowedOffSource: resolvedAllowedOffSource,
      status: isOfficeSource
        ? emp.status || existing?.status || 'Active'
        : existingIsOffice
          ? existing.status
          : profile?.status || emp.status || existing?.status || 'Active',
      source: existingIsOffice ? 'office' : source
    };
    mergedMap.set(key, resolved);
  };

  // Load remote office sheet staff first so Office Salary & Allowed Off columns are authoritative
  (officeStaff || []).forEach(emp => upsert(emp, 'office'));
  (localStaff || []).forEach(emp => upsert(emp, 'local'));

  // Ensure any profile-only employees also appear
  Object.values(profiles || {}).forEach(profile => {
    const key = normalizeEmployeeName(profile.employeeName);
    if (!key || mergedMap.has(key)) return;
    mergedMap.set(key, {
      id: profile.employeeId,
      name: profile.employeeName.trim(),
      role: profile.role || '',
      department: profile.department || '',
      phone: '',
      email: '',
      joiningDate: '',
      monthlySalary: Number(profile.monthlySalary) || 0,
      allowedOffDays:
        profile.allowedOffDays !== undefined ? Math.max(0, Number(profile.allowedOffDays) || 0) : 2,
      allowedOffSource: 'payroll_profile',
      status: profile.status || 'Active',
      source: 'local'
    });
  });

  return Array.from(mergedMap.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function calculateEmployeeMonthlyPayroll(params: {
  employee: ResolvedAttendanceEmployee;
  month: string; // YYYY-MM
  attendanceRecords: AttendanceRecord[];
  advances: AdvanceRecord[];
  incentives: AttendanceIncentiveRecord[];
}): EmployeeMonthlyPayrollSummary {
  const { employee, month, attendanceRecords, advances, incentives } = params;
  const daysInMonth = getDaysInMonth(month);
  const allowedOffDays = Math.max(0, Number(employee.allowedOffDays ?? 2));
  const workingDaysBasis = Math.max(1, daysInMonth - allowedOffDays);
  const baseSalary = Math.max(0, Number(employee.monthlySalary) || 0);
  const perDaySalary = baseSalary > 0 ? baseSalary / workingDaysBasis : 0;

  const empKey = normalizeEmployeeName(employee.name);

  // Latest record per date for this employee inside selected month
  const dayRecordMap = new Map<string, AttendanceRecord>();
  attendanceRecords.forEach(rec => {
    if (!rec.date || !rec.date.startsWith(month)) return;
    const matches =
      rec.employeeId === employee.id || normalizeEmployeeName(rec.employeeName) === empKey;
    if (!matches) return;
    const prev = dayRecordMap.get(rec.date);
    if (!prev || (rec.updatedAt || '') >= (prev.updatedAt || '')) {
      dayRecordMap.set(rec.date, rec);
    }
  });

  const [yearStr, monthNumStr] = month.split('-');
  const year = Number(yearStr) || new Date().getFullYear();
  const monthNum = Number(monthNumStr) || 1;

  const dailySlots: EmployeeDailyAttendanceSlot[] = [];
  let fullPresentDays = 0;
  let halfDays = 0;
  let offDays = 0;
  let absentDays = 0;
  let unmarkedDays = 0;
  let totalWorkedMinutes = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = `${year}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const weekdayShort = new Date(year, monthNum - 1, day).toLocaleDateString('en-US', {
      weekday: 'short'
    });
    const rec = dayRecordMap.get(dateIso) || null;
    if (!rec) {
      unmarkedDays += 1;
    } else if (rec.status === 'Present') {
      fullPresentDays += 1;
      totalWorkedMinutes += rec.workedMinutes ?? calculateWorkedMinutes(rec.inTime, rec.outTime);
    } else if (rec.status === 'Half Day') {
      halfDays += 1;
      totalWorkedMinutes += rec.workedMinutes ?? calculateWorkedMinutes(rec.inTime, rec.outTime);
    } else if (rec.status === 'Off') {
      offDays += 1;
    } else if (rec.status === 'Absent') {
      absentDays += 1;
    }

    dailySlots.push({
      date: dateIso,
      dayNumber: day,
      weekdayShort,
      record: rec
    });
  }

  const presentDays = fullPresentDays + halfDays * 0.5;
  const extraOffDays = Math.max(0, offDays - allowedOffDays);
  const deductibleDays = extraOffDays + absentDays + halfDays * 0.5;
  const rawDeductSalary = deductibleDays * perDaySalary;
  const deductSalary = Math.min(baseSalary, Math.round(rawDeductSalary * 100) / 100);

  const monthIncentives = incentives.filter(inc => {
    const matchesEmp =
      inc.employeeId === employee.id || normalizeEmployeeName(inc.employeeName) === empKey;
    const incMonth = inc.month || (inc.date ? inc.date.slice(0, 7) : '');
    return matchesEmp && incMonth === month;
  });
  const incentiveAmount =
    Math.round(monthIncentives.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100) /
    100;

  const monthAdvances = advances.filter(adv => {
    const matchesEmp = normalizeEmployeeName(adv.workerName) === empKey;
    const advMonth = adv.isoDate ? adv.isoDate.slice(0, 7) : '';
    return matchesEmp && advMonth === month;
  });

  const grossAdvanceGiven =
    Math.round(
      monthAdvances
        .filter(a => a.type !== 'repayment')
        .reduce((sum, a) => sum + (Number(a.amount) || 0), 0) * 100
    ) / 100;

  const advanceRepaid =
    Math.round(
      monthAdvances
        .filter(a => a.type === 'repayment')
        .reduce((sum, a) => sum + (Number(a.amount) || 0), 0) * 100
    ) / 100;

  const lessAdvanceSalary = Math.max(
    0,
    Math.round((grossAdvanceGiven - advanceRepaid) * 100) / 100
  );

  const netSalary =
    Math.round((baseSalary - deductSalary + incentiveAmount - lessAdvanceSalary) * 100) / 100;

  return {
    employee,
    month,
    daysInMonth,
    allowedOffDays,
    workingDaysBasis,
    perDaySalary,
    fullPresentDays,
    halfDays,
    presentDays,
    offDays,
    extraOffDays,
    absentDays,
    unmarkedDays,
    deductibleDays,
    totalWorkedMinutes,
    baseSalary,
    deductSalary,
    incentiveAmount,
    grossAdvanceGiven,
    advanceRepaid,
    lessAdvanceSalary,
    netSalary,
    dailySlots,
    monthAdvances,
    monthIncentives
  };
}

export function numberToInrWords(amount: number): string {
  const absVal = Math.abs(Math.round(amount));
  if (absVal === 0) return 'Zero Rupees Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen'
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety'
  ];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`.trim();
  };

  const threeDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 100) return twoDigits(n);
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' + twoDigits(n % 100) : ''}`.trim();
  };

  let n = absVal;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const rest = n;

  if (crore > 0) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigits(rest));

  const prefix = amount < 0 ? 'Minus ' : '';
  return `${prefix}Rupees ${parts.join(' ')} Only`;
}
