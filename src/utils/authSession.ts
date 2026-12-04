import { ActiveTab, AuthUser, BuiltInUserCategory, ManagedUserRecord, UserCategory } from '../types';

export const BUILT_IN_CATEGORIES: BuiltInUserCategory[] = [
  'Super Admin',
  'Admin',
  'Manager',
  'Supervisor',
  'Accounts',
  'Operations',
  'Data Entry'
];

export const ALL_WORKSPACE_TABS: { id: ActiveTab; label: string; group: string }[] = [
  { id: 'overview', label: 'Executive Overview', group: 'Core Workspace' },
  { id: 'user_management', label: 'User Registration', group: 'Core Workspace' },
  { id: 'attendance', label: 'Attendance & Payroll', group: 'Core Workspace' },
  { id: 'data_entry', label: 'Data Entry', group: 'Core Workspace' },
  { id: 'daily_tapping_entry', label: 'Daily Tapping Entry', group: 'Core Workspace' },
  { id: 'tapping_planner', label: 'Tapping Planner', group: 'Core Workspace' },
  { id: 'latex_purchase', label: 'Latex & Scrap Purchase', group: 'Core Workspace' },
  { id: 'tapping_report', label: 'Tapping Report', group: 'Core Workspace' },
  { id: 'reports', label: 'Reports', group: 'Core Workspace' },
  { id: 'task_management', label: 'Task Management', group: 'Core Workspace' },
  { id: 'purchase_analysis', label: 'Purchase Analysis (Sheet 2)', group: 'Sheets & Analytics' },
  { id: 'site_wise_works', label: 'Site Wise Works (Sheet 3)', group: 'Sheets & Analytics' },
  { id: 'sheet2', label: 'Analysis Module', group: 'Sheets & Analytics' },
  { id: 'site_block', label: 'Site // Block Wise', group: 'Operations & Ledgers' },
  { id: 'report', label: 'A4 Sheet Report', group: 'Operations & Ledgers' },
  { id: 'tapper', label: 'Tapper Wise Report', group: 'Operations & Ledgers' },
  { id: 'date', label: 'Date Wise Trends', group: 'Operations & Ledgers' },
  { id: 'ledger', label: 'Full Data Ledger', group: 'Operations & Ledgers' }
];

const ALL_NON_ADMIN_TABS: ActiveTab[] = [
  'overview',
  'attendance',
  'data_entry',
  'daily_tapping_entry',
  'tapping_planner',
  'latex_purchase',
  'tapping_report',
  'reports',
  'task_management',
  'purchase_analysis',
  'site_wise_works',
  'sheet2',
  'site_block',
  'report',
  'tapper',
  'date',
  'ledger'
];

export function getDefaultTabsForCategory(category: UserCategory): ActiveTab[] {
  const norm = String(category || '').trim().toLowerCase();
  if (norm === 'super admin' || norm === 'admin') {
    return [...ALL_NON_ADMIN_TABS, 'user_management'];
  }
  if (norm === 'manager') {
    return [
      'overview',
      'attendance',
      'reports',
      'site_wise_works',
      'purchase_analysis',
      'task_management',
      'tapping_report',
      'site_block',
      'report',
      'tapper',
      'date',
      'ledger',
      'sheet2'
    ];
  }
  if (norm === 'supervisor') {
    return [
      'overview',
      'attendance',
      'daily_tapping_entry',
      'tapping_planner',
      'tapping_report',
      'task_management',
      'site_block',
      'tapper',
      'date',
      'site_wise_works'
    ];
  }
  if (norm === 'accounts') {
    return [
      'overview',
      'attendance',
      'latex_purchase',
      'purchase_analysis',
      'reports',
      'tapping_report',
      'task_management',
      'site_wise_works',
      'ledger',
      'report',
      'tapper',
      'date'
    ];
  }
  if (norm === 'operations') {
    return [
      'overview',
      'attendance',
      'daily_tapping_entry',
      'tapping_planner',
      'latex_purchase',
      'tapping_report',
      'task_management',
      'site_wise_works',
      'site_block',
      'tapper',
      'date'
    ];
  }
  if (norm === 'data entry') {
    return [
      'attendance',
      'data_entry',
      'daily_tapping_entry',
      'tapping_planner',
      'latex_purchase',
      'task_management',
      'ledger'
    ];
  }
  return ['overview', 'attendance', 'task_management', 'reports'];
}

// Keep Bearer token strictly in JS memory (never in localStorage or sessionStorage)
let memoryAuthToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function clearAuthToken(): void {
  memoryAuthToken = null;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra || {});
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  return headers;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = getAuthHeaders(init.headers);
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && memoryAuthToken && unauthorizedHandler) {
    clearAuthToken();
    unauthorizedHandler();
  }
  return res;
}

export async function fetchAuthCategories(): Promise<string[]> {
  try {
    const res = await authFetch('/api/auth/categories', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.categories)) {
        return json.categories;
      }
    }
  } catch {
    // Fallback to built-in categories
  }
  return [...BUILT_IN_CATEGORIES];
}

export async function loginWithCredentials(payload: {
  username: string;
  password: string;
  category?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.token || !json.user) {
    throw new Error(json.error || 'Invalid username, password, or category.');
  }
  setAuthToken(json.token);
  return { token: json.token as string, user: json.user as AuthUser };
}

export async function logoutCurrentSession(): Promise<void> {
  try {
    if (memoryAuthToken) {
      await authFetch('/api/auth/logout', { method: 'POST' });
    }
  } catch {
    // Ignore network error on logout
  } finally {
    clearAuthToken();
  }
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await authFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword })
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'Failed to update password.');
  }
}

export async function fetchManagedUsers(): Promise<ManagedUserRecord[]> {
  const res = await authFetch('/api/users', { cache: 'no-store' });
  const json = await res.json();
  if (!res.ok || !json.success || !Array.isArray(json.users)) {
    throw new Error(json.error || 'Failed to load user accounts.');
  }
  return json.users as ManagedUserRecord[];
}

export async function createManagedUser(payload: {
  username: string;
  fullName: string;
  password: string;
  category: string;
  allowedTabs: ActiveTab[];
  active: boolean;
}): Promise<ManagedUserRecord> {
  const res = await authFetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.user) {
    throw new Error(json.error || 'Failed to create user.');
  }
  return json.user as ManagedUserRecord;
}

export async function updateManagedUser(
  userId: string,
  payload: {
    fullName?: string;
    password?: string;
    category?: string;
    allowedTabs?: ActiveTab[];
    active?: boolean;
  }
): Promise<ManagedUserRecord> {
  const res = await authFetch(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.user) {
    throw new Error(json.error || 'Failed to update user.');
  }
  return json.user as ManagedUserRecord;
}

export async function deleteManagedUser(userId: string): Promise<void> {
  const res = await authFetch(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE'
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'Failed to delete user.');
  }
}
