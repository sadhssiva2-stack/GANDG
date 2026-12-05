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

// Optional remote backend URL when static SPA is configured to point at a separate Express host
const RAW_API_BASE =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) || '';
const ENV_API_BASE = String(RAW_API_BASE).trim().replace(/\/+$/, '');
const API_BASE_OVERRIDE_KEY = 'gandg_api_base_override';

export function validateBackendServerUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getCustomApiBaseUrl(): string {
  try {
    const stored = localStorage.getItem(API_BASE_OVERRIDE_KEY) || '';
    return validateBackendServerUrl(stored) || '';
  } catch {
    return '';
  }
}

export function getEffectiveApiBaseUrl(): string {
  return getCustomApiBaseUrl() || ENV_API_BASE;
}

export function setCustomApiBaseUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(API_BASE_OVERRIDE_KEY);
    } catch {
      // Ignore storage error
    }
    markBackendUnavailable(false);
    return '';
  }
  const valid = validateBackendServerUrl(trimmed);
  if (!valid) {
    throw new Error('Please enter a valid https:// server URL (e.g. https://your-app.run.app).');
  }
  try {
    localStorage.setItem(API_BASE_OVERRIDE_KEY, valid);
  } catch {
    // Ignore storage error
  }
  markBackendUnavailable(false);
  return valid;
}

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getEffectiveApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  isHtml: boolean;
  data: T | null;
  rawText: string;
}

export async function safeReadJson<T = any>(res: Response): Promise<SafeJsonResult<T>> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return { ok: false, status: res.status, isHtml: false, data: null, rawText: '' };
  }

  const trimmed = rawText.trim();
  const isHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<');

  if (!trimmed || isHtml) {
    return { ok: false, status: res.status, isHtml, data: null, rawText };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return { ok: res.ok, status: res.status, isHtml: false, data: parsed, rawText };
  } catch {
    return { ok: false, status: res.status, isHtml: false, data: null, rawText };
  }
}

let detectedBackendUnavailable = false;

export function isBackendUnavailable(): boolean {
  return detectedBackendUnavailable;
}

export function markBackendUnavailable(flag: boolean): void {
  detectedBackendUnavailable = flag;
}

function isStaticFallbackResponse(res: Response, parsed: SafeJsonResult<any>): boolean {
  return (
    parsed.isHtml ||
    res.status === 404 ||
    res.status === 405 ||
    (parsed.data === null && !res.ok && res.status >= 400 && res.status < 500)
  );
}

// Keep Bearer token strictly in JS memory (never in localStorage or sessionStorage)
let memoryAuthToken: string | null = null;
let memoryStaticUser: AuthUser | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function clearAuthToken(): void {
  memoryAuthToken = null;
  memoryStaticUser = null;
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
  const target = typeof input === 'string' && input.startsWith('/') ? buildApiUrl(input) : input;
  const headers = getAuthHeaders(init.headers);
  const res = await fetch(target, { ...init, headers });
  if (res.status === 401 && memoryAuthToken && !memoryStaticUser && unauthorizedHandler) {
    clearAuthToken();
    unauthorizedHandler();
  }
  return res;
}

// ==================== STATIC / GITHUB PAGES AUTH STORE ====================
const STATIC_USERS_STORAGE_KEY = 'gandg_static_users_v1';

interface StaticStoredUserRecord {
  id: string;
  username: string;
  fullName: string;
  category: string;
  passwordHash: string;
  allowedTabs: ActiveTab[];
  active: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

function normalizeCategoryLabel(raw: string): string {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ');
  const matched = BUILT_IN_CATEGORIES.find(c => c.toLowerCase() === clean.toLowerCase());
  return matched || clean;
}

function sanitizeAllowedTabs(category: string, rawTabs: unknown): ActiveTab[] {
  const normCat = normalizeCategoryLabel(category).toLowerCase();
  if (normCat === 'super admin') {
    return [...ALL_NON_ADMIN_TABS, 'user_management'];
  }
  const allowedSet = new Set<string>([
    ...ALL_NON_ADMIN_TABS,
    ...(normCat === 'admin' ? ['user_management'] : [])
  ]);
  if (!Array.isArray(rawTabs) || rawTabs.length === 0) {
    return getDefaultTabsForCategory(category);
  }
  const filtered = Array.from(
    new Set(
      rawTabs
        .map(t => String(t || '').trim())
        .filter((t): t is ActiveTab => allowedSet.has(t))
    )
  );
  if (normCat === 'admin' && !filtered.includes('user_management')) {
    filtered.push('user_management');
  }
  return filtered.length > 0 ? filtered : getDefaultTabsForCategory(category);
}

function toPublicStaticUser(user: StaticStoredUserRecord): AuthUser {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    category: user.category,
    allowedTabs: sanitizeAllowedTabs(user.category, user.allowedTabs),
    active: user.active !== false,
    createdBy: user.createdBy,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

function loadStaticUsers(): StaticStoredUserRecord[] {
  try {
    const raw = localStorage.getItem(STATIC_USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.users) ? parsed.users : [];
  } catch {
    return [];
  }
}

function saveStaticUsers(users: StaticStoredUserRecord[]): void {
  try {
    localStorage.setItem(STATIC_USERS_STORAGE_KEY, JSON.stringify({ users }));
  } catch (e) {
    console.warn('Could not persist static users store:', e);
  }
}

export function getStaticPublicUsers(): ManagedUserRecord[] {
  return loadStaticUsers().map(u => ({
    ...toPublicStaticUser(u),
    canEdit: true,
    canDelete: u.category.toLowerCase() !== 'super admin'
  }));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashPasswordClient(password: string): Promise<string> {
  if (!window.crypto?.subtle) {
    throw new Error('Secure Web Crypto API (HTTPS) is required to sign in.');
  }
  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPasswordClient(password: string, storedHash: string): Promise<boolean> {
  if (!window.crypto?.subtle || !password || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  try {
    const saltBytes = hexToBytes(saltHex);
    const saltBuffer = new Uint8Array(saltBytes).buffer;
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBuffer, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    const actualHex = bytesToHex(new Uint8Array(bits));
    return timingSafeHexEqual(actualHex, expectedHex);
  } catch {
    return false;
  }
}

function createStaticMemoryToken(userId: string): string {
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  }
  return `static.${userId}.${bytesToHex(bytes)}`;
}

function requireStaticAdminUser(): AuthUser {
  if (!memoryAuthToken || !memoryStaticUser) {
    throw new Error('Authentication required. Please sign in.');
  }
  const cat = memoryStaticUser.category.toLowerCase();
  if (cat !== 'super admin' && cat !== 'admin') {
    throw new Error('Only Super Admin or Admin can manage user accounts.');
  }
  return memoryStaticUser;
}

export function resetStaticAuthStore(): void {
  try {
    localStorage.removeItem(STATIC_USERS_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
  clearAuthToken();
}

// ==================== AUTH & USER API (SERVER + STATIC FALLBACK) ====================

export async function checkAuthServerStatus(): Promise<{
  backendAvailable: boolean;
  initialized: boolean;
}> {
  const readStaticStatus = () => {
    markBackendUnavailable(true);
    const users = loadStaticUsers();
    const hasSuperAdmin = users.some(u => u.category.toLowerCase() === 'super admin');
    return {
      backendAvailable: false,
      initialized: hasSuperAdmin
    };
  };

  try {
    const res = await fetch(buildApiUrl('/api/auth/status'), { cache: 'no-store' });
    const parsed = await safeReadJson<{ success?: boolean; initialized?: boolean }>(res);
    if (res.ok && !parsed.isHtml && parsed.data?.success === true && typeof parsed.data.initialized === 'boolean') {
      markBackendUnavailable(false);
      return {
        backendAvailable: true,
        initialized: parsed.data.initialized
      };
    }
    return readStaticStatus();
  } catch {
    return readStaticStatus();
  }
}

export async function bootstrapSuperAdminAccount(payload: {
  username: string;
  password: string;
  fullName?: string;
}): Promise<{ token: string; user: AuthUser; isStaticMode: boolean }> {
  const username = String(payload.username || '').trim();
  const password = String(payload.password || '');
  const fullName = String(payload.fullName || '').trim() || `${username} (Super Admin)`;

  if (!isBackendUnavailable()) {
    try {
      const res = await fetch(buildApiUrl('/api/auth/bootstrap'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, fullName })
      });
      const parsed = await safeReadJson<{
        success?: boolean;
        token?: string;
        user?: AuthUser;
        error?: string;
      }>(res);

      if (!isStaticFallbackResponse(res, parsed)) {
        if (!res.ok || !parsed.data?.success || !parsed.data?.token || !parsed.data?.user) {
          throw new Error(parsed.data?.error || 'Could not initialize Super Admin account.');
        }
        markBackendUnavailable(false);
        memoryStaticUser = null;
        setAuthToken(parsed.data.token);
        return { token: parsed.data.token, user: parsed.data.user, isStaticMode: false };
      }
      markBackendUnavailable(true);
    } catch (err: any) {
      if (err instanceof Error && err.message && !err.message.includes('fetch')) {
        throw err;
      }
      markBackendUnavailable(true);
    }
  }

  // Static / GitHub Pages bootstrap fallback
  if (!/^[a-zA-Z0-9._-]{2,40}$/.test(username)) {
    throw new Error('Username must be 2–40 characters (letters, numbers, ., _, -).');
  }
  if (password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  const existing = loadStaticUsers();
  if (existing.some(u => u.category.toLowerCase() === 'super admin')) {
    throw new Error('Super Admin account is already configured.');
  }
  const passwordHash = await hashPasswordClient(password);
  const newUser: StaticStoredUserRecord = {
    id: `usr-super-admin-${Date.now()}`,
    username,
    fullName,
    category: 'Super Admin',
    passwordHash,
    allowedTabs: getDefaultTabsForCategory('Super Admin'),
    active: true,
    createdBy: 'bootstrap',
    createdAt: new Date().toISOString()
  };
  saveStaticUsers([newUser, ...existing]);
  const pubUser = toPublicStaticUser(newUser);
  const token = createStaticMemoryToken(pubUser.id);
  memoryStaticUser = pubUser;
  setAuthToken(token);
  return { token, user: pubUser, isStaticMode: true };
}

export class StaticBootstrapRequiredError extends Error {
  code = 'STATIC_BOOTSTRAP_REQUIRED';
  constructor() {
    super('First-time setup on static hosting: please initialize your Super Admin account.');
  }
}

export async function loginWithCredentials(payload: {
  username: string;
  password: string;
  category?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const cleanUser = String(payload.username || '').trim();
  const password = String(payload.password || '');

  if (!isBackendUnavailable()) {
    try {
      const res = await fetch(buildApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password, category: payload.category })
      });
      const parsed = await safeReadJson<{
        success?: boolean;
        token?: string;
        user?: AuthUser;
        error?: string;
      }>(res);

      if (!isStaticFallbackResponse(res, parsed)) {
        if (!res.ok || !parsed.data?.success || !parsed.data?.token || !parsed.data?.user) {
          throw new Error(parsed.data?.error || 'Invalid username or password.');
        }
        markBackendUnavailable(false);
        memoryStaticUser = null;
        setAuthToken(parsed.data.token);
        return { token: parsed.data.token, user: parsed.data.user };
      }
      markBackendUnavailable(true);
    } catch (err: any) {
      if (
        err instanceof Error &&
        !(err instanceof TypeError) &&
        !err.message.toLowerCase().includes('failed to fetch')
      ) {
        throw err;
      }
      markBackendUnavailable(true);
    }
  }

  // Static / GitHub Pages sign-in fallback
  const users = loadStaticUsers();
  const hasSuperAdmin = users.some(u => u.category.toLowerCase() === 'super admin');
  if (!hasSuperAdmin) {
    throw new StaticBootstrapRequiredError();
  }

  const matched = users.find(u => u.username.trim().toLowerCase() === cleanUser.toLowerCase());
  if (!matched || !(await verifyPasswordClient(password, matched.passwordHash))) {
    throw new Error('Invalid username or password.');
  }
  if (matched.active === false) {
    throw new Error('This account is currently disabled. Contact an Admin.');
  }

  const pubUser = toPublicStaticUser(matched);
  const token = createStaticMemoryToken(pubUser.id);
  memoryStaticUser = pubUser;
  setAuthToken(token);
  return { token, user: pubUser };
}

export async function fetchAuthCategories(): Promise<string[]> {
  if (!isBackendUnavailable()) {
    try {
      const res = await authFetch('/api/auth/categories', { cache: 'no-store' });
      const parsed = await safeReadJson<{ success?: boolean; categories?: string[] }>(res);
      if (res.ok && !parsed.isHtml && parsed.data?.success && Array.isArray(parsed.data.categories)) {
        return parsed.data.categories;
      }
      if (isStaticFallbackResponse(res, parsed)) {
        markBackendUnavailable(true);
      }
    } catch {
      // Fallback below
    }
  }

  const users = loadStaticUsers();
  const seen = new Set(BUILT_IN_CATEGORIES.map(c => c.toLowerCase()));
  const custom: string[] = [];
  users.forEach(u => {
    const clean = normalizeCategoryLabel(u.category);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      custom.push(clean);
    }
  });
  return [...BUILT_IN_CATEGORIES, ...custom.sort()];
}

export async function logoutCurrentSession(): Promise<void> {
  try {
    if (memoryAuthToken && !memoryStaticUser && !isBackendUnavailable()) {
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
  if (!isBackendUnavailable() && !memoryStaticUser) {
    const res = await authFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const parsed = await safeReadJson<{ success?: boolean; error?: string }>(res);
    if (!isStaticFallbackResponse(res, parsed)) {
      if (!res.ok || !parsed.data?.success) {
        throw new Error(parsed.data?.error || 'Failed to update password.');
      }
      return;
    }
    markBackendUnavailable(true);
  }

  if (!memoryStaticUser) {
    throw new Error('Authentication required. Please sign in.');
  }
  if (!currentPassword || newPassword.length < 4) {
    throw new Error('Current password and a new password (min 4 characters) are required.');
  }
  const users = loadStaticUsers();
  const idx = users.findIndex(u => u.id === memoryStaticUser!.id);
  if (idx === -1) {
    throw new Error('User account not found.');
  }
  if (!(await verifyPasswordClient(currentPassword, users[idx].passwordHash))) {
    throw new Error('Current password is incorrect.');
  }
  users[idx] = {
    ...users[idx],
    passwordHash: await hashPasswordClient(newPassword),
    updatedAt: new Date().toISOString()
  };
  saveStaticUsers(users);
}

export async function fetchManagedUsers(): Promise<ManagedUserRecord[]> {
  if (!isBackendUnavailable() && !memoryStaticUser) {
    const res = await authFetch('/api/users', { cache: 'no-store' });
    const parsed = await safeReadJson<{
      success?: boolean;
      users?: ManagedUserRecord[];
      error?: string;
    }>(res);
    if (!isStaticFallbackResponse(res, parsed)) {
      if (!res.ok || !parsed.data?.success || !Array.isArray(parsed.data.users)) {
        throw new Error(parsed.data?.error || 'Failed to load user accounts.');
      }
      return parsed.data.users;
    }
    markBackendUnavailable(true);
  }

  const caller = requireStaticAdminUser();
  const callerCat = caller.category.toLowerCase();
  return loadStaticUsers().map(u => {
    const targetCat = u.category.toLowerCase();
    const isSuperTarget = targetCat === 'super admin';
    const canEdit = callerCat === 'super admin' ? true : !isSuperTarget;
    const canDelete =
      !isSuperTarget && u.id !== caller.id && (callerCat === 'super admin' || callerCat === 'admin');
    return {
      ...toPublicStaticUser(u),
      canEdit,
      canDelete
    };
  });
}

export async function createManagedUser(payload: {
  username: string;
  fullName: string;
  password: string;
  category: string;
  allowedTabs: ActiveTab[];
  active: boolean;
  skipAutoSync?: boolean;
}): Promise<ManagedUserRecord> {
  if (!isBackendUnavailable() && !memoryStaticUser) {
    const res = await authFetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const parsed = await safeReadJson<{
      success?: boolean;
      user?: ManagedUserRecord;
      error?: string;
    }>(res);
    if (!isStaticFallbackResponse(res, parsed)) {
      if (!res.ok || !parsed.data?.success || !parsed.data?.user) {
        throw new Error(parsed.data?.error || 'Failed to create user.');
      }
      return parsed.data.user;
    }
    markBackendUnavailable(true);
  }

  const caller = requireStaticAdminUser();
  const username = String(payload.username || '').trim();
  const fullName = String(payload.fullName || '').trim() || username;
  const password = String(payload.password || '');
  const category = normalizeCategoryLabel(String(payload.category || ''));
  const active = payload.active !== false;

  if (!/^[a-zA-Z0-9._-]{2,40}$/.test(username)) {
    throw new Error(
      'Username must be 2–40 characters using letters, numbers, dots, underscores, or hyphens.'
    );
  }
  if (password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  if (!category || category.length > 40) {
    throw new Error('Please select or enter a valid category.');
  }
  if (category.toLowerCase() === 'super admin') {
    throw new Error('Additional Super Admin accounts cannot be created.');
  }

  const users = loadStaticUsers();
  if (users.some(u => u.username.trim().toLowerCase() === username.toLowerCase())) {
    throw new Error(`Username "${username}" already exists.`);
  }

  const newUser: StaticStoredUserRecord = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    username,
    fullName,
    category,
    passwordHash: await hashPasswordClient(password),
    allowedTabs: sanitizeAllowedTabs(category, payload.allowedTabs),
    active,
    createdBy: caller.username,
    createdAt: new Date().toISOString()
  };

  saveStaticUsers([newUser, ...users]);
  return {
    ...toPublicStaticUser(newUser),
    canEdit: true,
    canDelete: true
  };
}

export async function updateManagedUser(
  userId: string,
  payload: {
    fullName?: string;
    password?: string;
    category?: string;
    allowedTabs?: ActiveTab[];
    active?: boolean;
    skipAutoSync?: boolean;
  }
): Promise<ManagedUserRecord> {
  if (!isBackendUnavailable() && !memoryStaticUser) {
    const res = await authFetch(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const parsed = await safeReadJson<{
      success?: boolean;
      user?: ManagedUserRecord;
      error?: string;
    }>(res);
    if (!isStaticFallbackResponse(res, parsed)) {
      if (!res.ok || !parsed.data?.success || !parsed.data?.user) {
        throw new Error(parsed.data?.error || 'Failed to update user.');
      }
      return parsed.data.user;
    }
    markBackendUnavailable(true);
  }

  const caller = requireStaticAdminUser();
  const callerCat = caller.category.toLowerCase();
  const users = loadStaticUsers();
  const idx = users.findIndex(u => u.id === userId);
  if (idx === -1) {
    throw new Error('User account not found.');
  }

  const target = users[idx];
  const targetCat = target.category.toLowerCase();
  if (targetCat === 'super admin' && callerCat !== 'super admin') {
    throw new Error('Only Super Admin can update the Super Admin account.');
  }

  const nextCategory =
    payload.category !== undefined ? normalizeCategoryLabel(payload.category) : target.category;
  if (!nextCategory || nextCategory.length > 40) {
    throw new Error('Invalid category.');
  }
  if (targetCat === 'super admin' && nextCategory.toLowerCase() !== 'super admin') {
    throw new Error('Super Admin category cannot be changed.');
  }
  if (target.id === caller.id && nextCategory.toLowerCase() !== callerCat) {
    throw new Error('You cannot change your own role category.');
  }
  if (targetCat !== 'super admin' && nextCategory.toLowerCase() === 'super admin') {
    throw new Error('Cannot promote a user to Super Admin.');
  }

  let nextActive = payload.active !== undefined ? Boolean(payload.active) : target.active;
  if (targetCat === 'super admin') nextActive = true;
  if (target.id === caller.id && nextActive === false) {
    throw new Error('You cannot disable your own active account.');
  }

  let nextPasswordHash = target.passwordHash;
  if (typeof payload.password === 'string' && payload.password.length > 0) {
    if (payload.password.length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }
    nextPasswordHash = await hashPasswordClient(payload.password);
  }

  const updated: StaticStoredUserRecord = {
    ...target,
    fullName:
      payload.fullName !== undefined ? payload.fullName.trim() || target.username : target.fullName,
    category: nextCategory,
    passwordHash: nextPasswordHash,
    allowedTabs:
      payload.allowedTabs !== undefined
        ? sanitizeAllowedTabs(nextCategory, payload.allowedTabs)
        : sanitizeAllowedTabs(nextCategory, target.allowedTabs),
    active: nextActive,
    updatedAt: new Date().toISOString()
  };

  users[idx] = updated;
  saveStaticUsers(users);
  if (updated.id === caller.id) {
    memoryStaticUser = toPublicStaticUser(updated);
  }

  return {
    ...toPublicStaticUser(updated),
    canEdit: callerCat === 'super admin' || updated.category.toLowerCase() !== 'super admin',
    canDelete: updated.category.toLowerCase() !== 'super admin' && updated.id !== caller.id
  };
}

export async function deleteManagedUser(
  userId: string,
  options?: { skipAutoSync?: boolean }
): Promise<void> {
  if (!isBackendUnavailable() && !memoryStaticUser) {
    const suffix = options?.skipAutoSync ? '?skipAutoSync=1' : '';
    const res = await authFetch(`/api/users/${encodeURIComponent(userId)}${suffix}`, {
      method: 'DELETE'
    });
    const parsed = await safeReadJson<{ success?: boolean; error?: string }>(res);
    if (!isStaticFallbackResponse(res, parsed)) {
      if (!res.ok || !parsed.data?.success) {
        throw new Error(parsed.data?.error || 'Failed to delete user.');
      }
      return;
    }
    markBackendUnavailable(true);
  }

  const caller = requireStaticAdminUser();
  if (userId === caller.id) {
    throw new Error('You cannot delete your own active account.');
  }
  const users = loadStaticUsers();
  const target = users.find(u => u.id === userId);
  if (!target) {
    throw new Error('User account not found.');
  }
  if (target.category.toLowerCase() === 'super admin') {
    throw new Error('Super Admin account cannot be deleted.');
  }
  saveStaticUsers(users.filter(u => u.id !== userId));
}
