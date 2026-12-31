import {
  authFetch,
  isBackendUnavailable,
  markBackendUnavailable,
  safeReadJson,
  SafeJsonResult
} from './authSession';
import { loadLocalDataEntryStore } from './dataEntryStore';

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwl6R_vQMATyZjNy_RFm7kCqP1cXQqZ62KSUF_GxRbis7v4EnmobxDGuNILKa8s7TWG/exec';

const STATIC_AS_CONFIG_KEY = 'gandg_apps_script_config_v1';
const STATIC_AS_SYNCED_KEY = 'gandg_apps_script_synced_ids_v1';

export type AppsScriptSheetKey =
  | 'sheet1'
  | 'sheet2'
  | 'sheet3'
  | 'sheet4'
  | 'supervisor'
  | 'tapper'
  | 'state'
  | 'scheme'
  | 'district'
  | 'sector'
  | 'area'
  | 'site'
  | 'tapping'
  | 'typeOfTapping'
  | 'dailyTappingEntry'
  | 'latexPurchase'
  | 'scrapPurchase'
  | 'office'
  | 'taskManagement'
  | 'taskTitle'
  | 'job'
  | 'materials'
  | 'jobWork'
  | 'attendance'
  | 'userRegi';

const APPS_SCRIPT_BATCH_KEY_BY_SHEET: Record<string, string> = {
  sheet1: 'createdSheet1',
  sheet2: 'createdSheet2',
  sheet3: 'createdSheet3',
  sheet4: 'advances',
  supervisor: 'supervisors',
  tapper: 'tappers',
  state: 'states',
  scheme: 'schemes',
  district: 'districts',
  sector: 'sectors',
  area: 'areas',
  site: 'sites',
  tapping: 'tappings',
  typeOfTapping: 'typeOfTappings',
  dailyTappingEntry: 'dailyTappingEntries',
  latexPurchase: 'latexPurchases',
  scrapPurchase: 'scrapPurchases',
  office: 'staffDetails',
  taskManagement: 'tasks',
  taskTitle: 'customTaskTitles',
  job: 'customJobTypes',
  materials: 'materials',
  jobWork: 'jobWorks',
  attendance: 'attendanceEntries',
  userRegi: 'userRegistrations'
};

export interface AppsScriptConfig {
  url: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: 'idle' | 'connected' | 'access_denied' | 'error';
  lastSyncMessage: string | null;
}

export interface AppsScriptTestResult {
  success: boolean;
  connected: boolean;
  accessDenied?: boolean;
  statusCode?: number;
  message: string;
  rowCount?: number;
}

export interface AppsScriptSyncResult {
  success: boolean;
  accessDenied?: boolean;
  pushedCount?: number;
  message: string;
  config?: AppsScriptConfig;
  data?: Record<string, any>;
}

function defaultAppsScriptConfig(): AppsScriptConfig {
  return {
    url: DEFAULT_APPS_SCRIPT_URL,
    autoSync: true,
    lastSyncedAt: null,
    lastSyncStatus: 'idle',
    lastSyncMessage: null
  };
}

function loadStaticAppsScriptConfig(): AppsScriptConfig {
  try {
    const raw = localStorage.getItem(STATIC_AS_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...defaultAppsScriptConfig(),
        ...parsed,
        url: typeof parsed?.url === 'string' && parsed.url.trim() ? parsed.url.trim() : DEFAULT_APPS_SCRIPT_URL
      };
    }
  } catch {
    // ignore storage errors
  }
  return defaultAppsScriptConfig();
}

function saveStaticAppsScriptConfig(cfg: AppsScriptConfig): AppsScriptConfig {
  try {
    localStorage.setItem(STATIC_AS_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
  return cfg;
}

function loadStaticSyncedIds(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STATIC_AS_SYNCED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function saveStaticSyncedIds(map: Record<string, string>): void {
  try {
    localStorage.setItem(STATIC_AS_SYNCED_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getEffectiveAppsScriptUrl(): string {
  return loadStaticAppsScriptConfig().url || DEFAULT_APPS_SCRIPT_URL;
}

function isApiFallbackResponse(res: Response, parsed: SafeJsonResult<any>): boolean {
  return parsed.isHtml || res.status === 404 || res.status === 405 || (parsed.data === null && !res.ok);
}

function isSafeScriptUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function callDirectAppsScript(
  targetUrl: string,
  method: 'GET' | 'POST',
  body?: unknown,
  timeoutMs: number = 20000
): Promise<{
  ok: boolean;
  statusCode: number;
  accessDenied: boolean;
  data?: any;
  error?: string;
}> {
  if (!isSafeScriptUrl(targetUrl)) {
    return {
      ok: false,
      statusCode: 0,
      accessDenied: false,
      error: 'Invalid Apps Script Web App URL.'
    };
  }
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    const res = await fetch(targetUrl, {
      method,
      redirect: 'follow',
      cache: 'no-store',
      ...(method === 'POST'
        ? {
            // Use text/plain to prevent CORS preflight OPTIONS failure on Google Apps Script
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body || {})
          }
        : {}),
      ...(controller ? { signal: controller.signal } : {})
    });
    if (timer) clearTimeout(timer);

    const parsed = await safeReadJson<any>(res);
    if (parsed.isHtml) {
      const lower = parsed.rawText.toLowerCase();
      const accessDenied =
        res.status === 401 ||
        res.status === 403 ||
        lower.includes('servicelogin') ||
        lower.includes('accounts.google.com') ||
        lower.includes('access denied');
      return {
        ok: false,
        statusCode: res.status,
        accessDenied,
        error: accessDenied
          ? 'Google Apps Script access denied. Ensure deployment executes as Me with access set to Anyone.'
          : 'Apps Script returned HTML instead of JSON. Check the Web App /exec URL.'
      };
    }

    if (!res.ok || !parsed.data) {
      return {
        ok: false,
        statusCode: res.status,
        accessDenied: res.status === 401 || res.status === 403,
        error: `Apps Script request failed (${res.status}).`
      };
    }

    if (parsed.data.success === false) {
      return {
        ok: false,
        statusCode: res.status,
        accessDenied: false,
        data: parsed.data,
        error: parsed.data.error || 'Apps Script returned an error.'
      };
    }

    return {
      ok: true,
      statusCode: res.status,
      accessDenied: false,
      data: parsed.data
    };
  } catch (err: any) {
    return {
      ok: false,
      statusCode: 0,
      accessDenied: false,
      error: err?.name === 'AbortError' ? 'Apps Script request timed out.' : err?.message || 'Apps Script network error.'
    };
  }
}

export async function fetchAppsScriptConfig(): Promise<AppsScriptConfig> {
  if (!isBackendUnavailable()) {
    try {
      const res = await authFetch('/api/apps-script/config', { cache: 'no-store' });
      const parsed = await safeReadJson<{ success?: boolean; config?: AppsScriptConfig }>(res);
      if (res.ok && !parsed.isHtml && parsed.data?.success && parsed.data.config) {
        return parsed.data.config;
      }
      if (isApiFallbackResponse(res, parsed)) {
        markBackendUnavailable(true);
      }
    } catch (err) {
      console.warn('Could not load Apps Script config:', err);
    }
  }
  return loadStaticAppsScriptConfig();
}

export async function saveAppsScriptConfig(url: string, autoSync: boolean): Promise<AppsScriptConfig> {
  if (!isBackendUnavailable()) {
    try {
      const res = await authFetch('/api/apps-script/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), autoSync })
      });
      const parsed = await safeReadJson<{ success?: boolean; config?: AppsScriptConfig; error?: string }>(res);
      if (!isApiFallbackResponse(res, parsed)) {
        if (!res.ok || !parsed.data?.success || !parsed.data.config) {
          throw new Error(parsed.data?.error || 'Failed to save Apps Script configuration');
        }
        return parsed.data.config;
      }
      markBackendUnavailable(true);
    } catch (err: any) {
      if (err instanceof Error && !(err instanceof TypeError) && !err.message.includes('fetch')) {
        throw err;
      }
      markBackendUnavailable(true);
    }
  }

  const current = loadStaticAppsScriptConfig();
  return saveStaticAppsScriptConfig({
    ...current,
    url: url.trim() || DEFAULT_APPS_SCRIPT_URL,
    autoSync
  });
}

export async function testAppsScriptConnection(url?: string): Promise<AppsScriptTestResult> {
  if (!isBackendUnavailable()) {
    try {
      const query = url ? `?url=${encodeURIComponent(url.trim())}` : '';
      const res = await authFetch(`/api/apps-script/test${query}`, { cache: 'no-store' });
      const parsed = await safeReadJson<AppsScriptTestResult>(res);
      if (!isApiFallbackResponse(res, parsed) && parsed.data) {
        return parsed.data;
      }
      markBackendUnavailable(true);
    } catch {
      markBackendUnavailable(true);
    }
  }

  const cfg = loadStaticAppsScriptConfig();
  const targetUrl = (url && url.trim()) || cfg.url;
  const separator = targetUrl.includes('?') ? '&' : '?';
  const result = await callDirectAppsScript(`${targetUrl}${separator}sheet=sheet4`, 'GET');
  const rowCount = result.data?.count ?? (Array.isArray(result.data?.rows) ? result.data.rows.length : undefined);

  if (targetUrl === cfg.url) {
    saveStaticAppsScriptConfig({
      ...cfg,
      lastSyncStatus: result.ok ? 'connected' : result.accessDenied ? 'access_denied' : 'error',
      lastSyncedAt: result.ok ? new Date().toISOString() : cfg.lastSyncedAt,
      lastSyncMessage: result.ok
        ? `Connected to Apps Script Web App (${rowCount ?? 0} Sheet4 rows).`
        : result.error || 'Connection failed'
    });
  }

  return {
    success: result.ok,
    connected: result.ok,
    accessDenied: result.accessDenied,
    statusCode: result.statusCode,
    rowCount,
    message: result.ok
      ? `Connected! Sheet4 returned ${rowCount ?? 0} row(s).`
      : result.error || 'Connection failed'
  };
}

export async function syncWithAppsScript(payload: {
  action: 'syncStore' | 'append' | 'update' | 'delete';
  sheet?: AppsScriptSheetKey;
  record?: unknown;
  id?: string;
  forceResync?: boolean;
}): Promise<AppsScriptSyncResult> {
  if (!isBackendUnavailable()) {
    try {
      const res = await authFetch('/api/apps-script/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const parsed = await safeReadJson<AppsScriptSyncResult>(res);
      if (!isApiFallbackResponse(res, parsed) && parsed.data) {
        return parsed.data;
      }
      markBackendUnavailable(true);
    } catch {
      markBackendUnavailable(true);
    }
  }

  // Static hosting direct Apps Script execution
  const cfg = loadStaticAppsScriptConfig();
  const syncedMap = loadStaticSyncedIds();

  if (payload.action === 'syncStore') {
    const store = loadLocalDataEntryStore();
    const force = Boolean(payload.forceResync);
    const notSynced = (id?: string) => !id || force || !syncedMap[id];

    const batchPayload: Record<string, any> = {
      action: 'syncBatch',
      createdSheet1: (store.createdSheet1 || []).filter(r => notSynced(r.id)),
      createdSheet2: (store.createdSheet2 || []).filter(r => notSynced(r.id)),
      createdSheet3: (store.createdSheet3 || []).filter(r => notSynced(r.id)),
      advances: (store.advances || []).filter(r => notSynced(r.id)),
      supervisors: (store.masters?.supervisor || []).filter(r => notSynced(r.id)),
      tappers: (store.masters?.tapper || []).filter(r => notSynced(r.id)),
      states: (store.masters?.state || []).filter(r => notSynced(r.id)),
      schemes: (store.masters?.scheme || []).filter(r => notSynced(r.id)),
      districts: (store.masters?.district || []).filter(r => notSynced(r.id)),
      sectors: (store.masters?.sector || []).filter(r => notSynced(r.id)),
      areas: (store.masters?.area || []).filter(r => notSynced(r.id)),
      sites: (store.masters?.site || []).filter(r => notSynced(r.id)),
      tappings: (store.masters?.tapping || []).filter(r => notSynced(r.id)),
      typeOfTappings: (store.masters?.typeOfTapping || []).filter(r => notSynced(r.id)),
      dailyTappingEntries: (store.dailyTappingEntries || []).filter(r => notSynced(r.id)),
      latexPurchases: (store.latexPurchases || []).filter(r => notSynced(r.id)),
      scrapPurchases: (store.scrapPurchases || []).filter(r => notSynced(r.id)),
      staffDetails: (store.staffDetails || []).filter(r => notSynced(r.id)),
      tasks: (store.tasks || []).filter(r => notSynced(r.id)),
      customTaskTitles: (store.customTaskTitles || []).filter((tt: any) =>
        typeof tt === 'string' ? true : notSynced(tt?.id)
      ),
      customJobTypes: (store.customJobTypes || []).filter((jt: any) =>
        typeof jt === 'string' ? true : notSynced(jt?.id)
      ),
      materials: (store.materials || []).filter(r => notSynced(r.id)),
      jobWorks: (store.createdSheet3 || []).filter(r => !syncedMap[`jobWork:${r.id}`] || force)
    };

    const totalItems = Object.entries(batchPayload)
      .filter(([k]) => k !== 'action')
      .reduce((sum, [, arr]) => sum + (Array.isArray(arr) ? arr.length : 0), 0);

    if (totalItems === 0) {
      const testRes = await testAppsScriptConnection(cfg.url);
      return {
        success: testRes.connected,
        accessDenied: testRes.accessDenied,
        pushedCount: 0,
        message: testRes.connected
          ? 'All local entries are already synced with Google Sheets.'
          : testRes.message,
        config: loadStaticAppsScriptConfig()
      };
    }

    const scriptRes = await callDirectAppsScript(cfg.url, 'POST', batchPayload, 30000);
    const nowIso = new Date().toISOString();
    if (scriptRes.ok) {
      const confirmed: string[] = Array.isArray(scriptRes.data?.syncedIds)
        ? scriptRes.data.syncedIds
        : [];
      confirmed.forEach(cid => {
        if (cid) syncedMap[cid] = nowIso;
      });
      saveStaticSyncedIds(syncedMap);
      const nextCfg = saveStaticAppsScriptConfig({
        ...cfg,
        lastSyncedAt: nowIso,
        lastSyncStatus: 'connected',
        lastSyncMessage: `Synced ${scriptRes.data?.pushedCount ?? totalItems} record(s) to Google Sheets.`
      });
      return {
        success: true,
        pushedCount: scriptRes.data?.pushedCount ?? totalItems,
        message: nextCfg.lastSyncMessage || 'Synced with Google Sheets.',
        config: nextCfg,
        data: scriptRes.data
      };
    }

    const errCfg = saveStaticAppsScriptConfig({
      ...cfg,
      lastSyncStatus: scriptRes.accessDenied ? 'access_denied' : 'error',
      lastSyncMessage: scriptRes.error || 'Apps Script sync failed.'
    });
    return {
      success: false,
      accessDenied: scriptRes.accessDenied,
      pushedCount: 0,
      message: errCfg.lastSyncMessage || 'Apps Script sync failed.',
      config: errCfg
    };
  }

  const singleRes = await callDirectAppsScript(cfg.url, 'POST', {
    action: payload.action,
    sheet: payload.sheet,
    record: payload.record,
    id: payload.id
  });
  const nowIso = new Date().toISOString();
  if (singleRes.ok) {
    const recId = (payload.record as any)?.id || payload.id;
    if (recId) {
      const key =
        payload.sheet === 'jobWork'
          ? `jobWork:${recId}`
          : payload.sheet === 'userRegi'
          ? `userRegi:${recId}`
          : String(recId);
      if (payload.action === 'delete') {
        delete syncedMap[key];
      } else {
        syncedMap[key] = nowIso;
      }
      saveStaticSyncedIds(syncedMap);
    }
    const nextCfg = saveStaticAppsScriptConfig({
      ...cfg,
      lastSyncedAt: nowIso,
      lastSyncStatus: 'connected',
      lastSyncMessage: `Synced ${payload.sheet || 'data'} (${payload.action}) via Apps Script.`
    });
    return {
      success: true,
      pushedCount: 1,
      message: nextCfg.lastSyncMessage || 'Synced via Apps Script.',
      config: nextCfg,
      data: singleRes.data
    };
  }

  const errCfg = saveStaticAppsScriptConfig({
    ...cfg,
    lastSyncStatus: singleRes.accessDenied ? 'access_denied' : 'error',
    lastSyncMessage: singleRes.error || 'Apps Script sync failed.'
  });
  return {
    success: false,
    accessDenied: singleRes.accessDenied,
    pushedCount: 0,
    message: errCfg.lastSyncMessage || 'Apps Script sync failed.',
    config: errCfg
  };
}

export async function syncBatchWithAppsScript(
  sheet: AppsScriptSheetKey,
  records: unknown[],
  mode: 'append' | 'update' = 'append'
): Promise<AppsScriptSyncResult> {
  if (!Array.isArray(records) || records.length === 0) {
    return { success: true, pushedCount: 0, message: 'No records to sync.' };
  }

  if (!isBackendUnavailable()) {
    try {
      const res = await authFetch('/api/apps-script/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batchRecords',
          sheet,
          records,
          mode
        })
      });
      const parsed = await safeReadJson<AppsScriptSyncResult>(res);
      if (!isApiFallbackResponse(res, parsed) && parsed.data) {
        return parsed.data;
      }
      markBackendUnavailable(true);
    } catch {
      markBackendUnavailable(true);
    }
  }

  const batchKey = APPS_SCRIPT_BATCH_KEY_BY_SHEET[sheet];
  if (!batchKey) {
    return { success: false, pushedCount: 0, message: `Unsupported sheet key: ${sheet}` };
  }

  const cfg = loadStaticAppsScriptConfig();
  const syncedMap = loadStaticSyncedIds();

  if (records.length === 1) {
    return syncWithAppsScript({
      action: mode === 'update' ? 'update' : 'append',
      sheet,
      record: records[0]
    });
  }

  let totalPushed = 0;
  const chunkSize = 20;
  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    const res = await callDirectAppsScript(
      cfg.url,
      'POST',
      { action: 'syncBatch', [batchKey]: chunk },
      30000
    );
    if (!res.ok) {
      const errCfg = saveStaticAppsScriptConfig({
        ...cfg,
        lastSyncStatus: res.accessDenied ? 'access_denied' : 'error',
        lastSyncMessage: res.error || 'Apps Script batch sync failed.'
      });
      return {
        success: false,
        accessDenied: res.accessDenied,
        pushedCount: totalPushed,
        message: errCfg.lastSyncMessage || 'Apps Script batch sync failed.',
        config: errCfg
      };
    }

    const nowIso = new Date().toISOString();
    const confirmed: string[] = Array.isArray(res.data?.syncedIds) ? res.data.syncedIds : [];
    if (confirmed.length > 0) {
      confirmed.forEach(cid => {
        if (cid) syncedMap[cid] = nowIso;
      });
    } else {
      chunk.forEach((rec: any) => {
        if (rec?.id) {
          const key =
            sheet === 'jobWork'
              ? `jobWork:${rec.id}`
              : sheet === 'userRegi'
              ? `userRegi:${rec.id}`
              : String(rec.id);
          syncedMap[key] = nowIso;
        }
      });
    }
    saveStaticSyncedIds(syncedMap);
    totalPushed += chunk.length;
  }

  const nextCfg = saveStaticAppsScriptConfig({
    ...cfg,
    lastSyncedAt: new Date().toISOString(),
    lastSyncStatus: 'connected',
    lastSyncMessage: `Synced ${totalPushed} ${sheet} record(s) to Google Sheets.`
  });
  return {
    success: true,
    pushedCount: totalPushed,
    message: nextCfg.lastSyncMessage || `Synced ${totalPushed} record(s).`,
    config: nextCfg
  };
}

export async function markAppsScriptSyncedIds(ids: string[]): Promise<void> {
  const clean = Array.from(
    new Set(ids.map(id => String(id || '').trim()).filter(Boolean))
  );
  if (clean.length === 0) return;

  if (!isBackendUnavailable()) {
    try {
      const res = await authFetch('/api/apps-script/mark-synced', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: clean })
      });
      if (res.status === 404 || res.status === 405 || (res.headers.get('content-type') || '').includes('text/html')) {
        markBackendUnavailable(true);
      } else {
        return;
      }
    } catch {
      markBackendUnavailable(true);
    }
  }

  const syncedMap = loadStaticSyncedIds();
  const nowIso = new Date().toISOString();
  clean.forEach(id => {
    syncedMap[id] = nowIso;
  });
  saveStaticSyncedIds(syncedMap);
}

export const RECOMMENDED_APPS_SCRIPT_CODE = `/**
 * G AND G RUBBERS — Google Sheets Auto-Sync Web App
 * Master Spreadsheet ID: 1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE
 * Deploy: Extensions -> Apps Script -> Deploy -> New deployment -> Web app
 * Execute as: Me | Who has access: Anyone
 */

const CONFIG = {
  SPREADSHEET_ID: '1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE',
  GIDS: {
    sheet1: 0,
    sheet2: 1010856880,
    sheet3: 2089918536,
    sheet4: 288897007
  }
};

const SHEET4_HEADERS = [
  'ID', 'Date', 'Worker Name', 'Site', 'Type',
  'Amount', 'Payment Mode', 'Note', 'Created At', 'Updated At'
];

const SUPERVISOR_SHEET_NAME = 'Supervisor';
const SUPERVISOR_HEADERS = [
  'ID', 'Supervisor Name', 'Address',
  'Phone / Staff ID', 'Remarks', 'Created At'
];

const TAPPER_SHEET_NAME = 'Tapper';
const TAPPER_HEADERS = [
  'ID', 'Tapper Name', 'Address',
  'Phone', 'Remark', 'Created At'
];

const STATE_SHEET_NAME = 'State';
const STATE_HEADERS = [
  'ID', 'State Name', 'Created At'
];

const SCHEME_SHEET_NAME = 'Scheme';
const SCHEME_HEADERS = [
  'ID', 'Scheme Name', 'Remarks', 'Created At'
];

const DISTRICT_SHEET_NAME = 'District';
const DISTRICT_HEADERS = [
  'ID', 'District Name', 'State', 'Remarks', 'Created At'
];

const SECTOR_SHEET_NAME = 'Sector';
const SECTOR_HEADERS = [
  'ID', 'Sector Name', 'State', 'District', 'Remarks', 'Created At'
];

const AREA_SHEET_NAME = 'Area';
const AREA_HEADERS = [
  'ID', 'Area Name', 'State', 'District', 'Sector', 'Remarks', 'Created At'
];

const SITE_SHEET_NAME = 'Site';
const SITE_HEADERS = [
  'ID', 'Site / Block Name', 'Address', 'Phone Number', 'Scheme',
  'Tapping', 'Type of Tapping', 'Tapper', 'First Day of Tapping', 'Trees',
  'Tapping Charges Per Tree', 'Supervisor', 'State', 'District',
  'Sector', 'Area', 'Created At'
];

const TAPPING_SHEET_NAME = 'Tapping';
const TAPPING_HEADERS = [
  'ID', 'Tapping Name', 'Next Tapping Day', 'Remarks', 'Created At'
];

const TYPE_OF_TAPPING_SHEET_NAME = 'Type of Tapping';
const TYPE_OF_TAPPING_HEADERS = [
  'ID', 'Type of Tapping Name', 'Remarks', 'Created At'
];

const DAILY_TAPPING_ENTRY_SHEET_NAME = 'Daily Tapping Entry';
const DAILY_TAPPING_ENTRY_HEADERS = [
  'ID', 'Date', 'Site / Block Name', 'Tapper Name', 'No. of Trees',
  'Latex (Kg)', 'Scrap (Kg)', 'Base Salary', 'Incentive',
  'Production Incentive', 'Bata', 'Group Tapping Incentive', 'Stand By Tapping Incentive',
  'Total Payout',
  'Tapping', 'Type of Tapping', 'Scheme', 'Supervisor', 'State',
  'District', 'Sector', 'Area', 'Address', 'Phone Number',
  'First Day of Tapping', 'Tapping Charges Per Tree', 'Remark', 'Created At'
];

const LATEX_PURCHASE_SHEET_NAME = 'Latex Purchase';
const LATEX_PURCHASE_HEADERS = [
  'ID', 'Date', 'Site / Supplier', 'No. of Barrels', 'Wet Weight (Kg)',
  'DRC (%)', 'Dry Weight (Kg)', 'Rate (INR/Kg)', 'Total Amount (INR)',
  'Add Balance Stock (Kg)', 'Site Balance Stock (Kg)', 'Remarks', 'Created At'
];

const SCRAP_PURCHASE_SHEET_NAME = 'Scrap Purchase';
const SCRAP_PURCHASE_HEADERS = [
  'ID', 'Date', 'Site / Supplier', 'No. of Bags', 'Scrap Weight (Kg)',
  'Rate (INR/Kg)', 'Total Amount (INR)', 'Add Balance Stock (Kg)',
  'Site Balance Stock (Kg)', 'Remarks', 'Created At'
];

const OFFICE_SHEET_NAME = 'Office';
const OFFICE_HEADERS = [
  'ID', 'Employee Name', 'Role / Designation', 'Department', 'Phone Number',
  'Email', 'Address', 'Joining Date', 'Salary', 'Status',
  'Remarks', 'Created At', 'Updated At', 'Allowed Off Days'
];

const TASK_MANAGEMENT_SHEET_NAME = 'Task Management';
const TASK_MANAGEMENT_HEADERS = [
  'ID', 'Task Title', 'Assigned To', 'Due Date', 'Priority',
  'Status', 'Instructions / Notes', 'Reply Note', 'Created At', 'Updated At',
  'Place of Work', 'Salary', 'Expenses'
];

const TASK_TITLES_SHEET_NAME = 'Task Titles';
const TASK_TITLES_HEADERS = [
  'ID', 'Task Title', 'Created At'
];

const JOB_SHEET_NAME = 'job';
const JOB_SHEET_GID = 164186319;
const JOB_SHEET_HEADERS = [
  'ID', 'Job Type', 'Entry Type', 'Material Name',
  'Category', 'Unit', 'Rate / Unit', 'Created At'
];

const MATERIALS_SHEET_NAME = 'MATERIALS';
const MATERIALS_SHEET_GID = 1627574466;
const MATERIALS_HEADERS = [
  'ID', 'Material Name', 'Unit', 'Current Stock',
  'Reorder Level', 'Rate / Unit', 'Supplier', 'Notes', 'Created At', 'Updated At'
];

const JOB_WORK_SHEET_NAME = 'job work';
const JOB_WORK_SHEET_GID = 795050134;
const JOB_WORK_HEADERS = [
  'ID', 'Date', 'Site // Block', 'Job Type', 'Worker / Contractor',
  'Monitoring Staff', 'Accounting Staff', 'Material Name', 'Material Qty',
  'Material Cost (INR)', 'Units Done', 'Unit', 'Rate / Unit',
  'Labour (INR)', 'Other (INR)', 'Total Expense (INR)', 'Status', 'Remarks'
];

const ATTENDANCE_SHEET_NAME = 'Attendance';
const ATTENDANCE_HEADERS = [
  'ID', 'Entry Type', 'Date', 'Month', 'Employee ID', 'Employee Name',
  'Status', 'In Time', 'Out Time', 'Worked Minutes', 'Worked Hours',
  'Amount', 'Payment Mode / Role', 'Allowed Off Days', 'Remarks / Reason',
  'Updated By', 'Created At', 'Updated At'
];

const USER_REGI_SHEET_NAME = 'user regi';
const USER_REGI_HEADERS = [
  'ID', 'Username', 'Full Name', 'Category', 'Status',
  'Allowed Tabs', 'Modules Count', 'Created By', 'Created At', 'Updated At'
];

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
}

function getSheetByGid_(ss, gid) {
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === gid) return sheets[i];
  }
  return null;
}

function getOrCreateMasterSheet_(ss, targetName, aliases, headers) {
  const sheets = ss.getSheets();
  let sheet = null;
  for (let i = 0; i < sheets.length; i++) {
    const nameLower = String(sheets[i].getName() || '').trim().toLowerCase();
    if (aliases.indexOf(nameLower) !== -1) {
      sheet = sheets[i];
      break;
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(targetName);
  }
  const lastRow = sheet.getLastRow();
  const firstRow = lastRow > 0 ? sheet.getRange(1, 1, 1, headers.length).getValues()[0] : [];
  const isEmpty = firstRow.every(function (v) { return String(v || '').trim() === ''; });
  if (lastRow === 0 || isEmpty) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateSupervisorSheet_(ss) {
  return getOrCreateMasterSheet_(ss, SUPERVISOR_SHEET_NAME, ['supervisor', 'supervisors'], SUPERVISOR_HEADERS);
}

function getOrCreateTapperSheet_(ss) {
  return getOrCreateMasterSheet_(ss, TAPPER_SHEET_NAME, ['tapper', 'tappers'], TAPPER_HEADERS);
}

function getOrCreateStateSheet_(ss) {
  return getOrCreateMasterSheet_(ss, STATE_SHEET_NAME, ['state', 'states'], STATE_HEADERS);
}

function getOrCreateSchemeSheet_(ss) {
  return getOrCreateMasterSheet_(ss, SCHEME_SHEET_NAME, ['scheme', 'schemes'], SCHEME_HEADERS);
}

function getOrCreateDistrictSheet_(ss) {
  return getOrCreateMasterSheet_(ss, DISTRICT_SHEET_NAME, ['district', 'districts'], DISTRICT_HEADERS);
}

function getOrCreateSectorSheet_(ss) {
  return getOrCreateMasterSheet_(ss, SECTOR_SHEET_NAME, ['sector', 'sectors'], SECTOR_HEADERS);
}

function getOrCreateAreaSheet_(ss) {
  return getOrCreateMasterSheet_(ss, AREA_SHEET_NAME, ['area', 'areas'], AREA_HEADERS);
}

function getOrCreateSiteSheet_(ss) {
  const sheet = getOrCreateMasterSheet_(ss, SITE_SHEET_NAME, ['site', 'sites', 'site / block', 'site/block'], SITE_HEADERS);
  const lastCol = Math.max(sheet.getLastColumn(), 16);
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) {
    return String(v || '').trim().toLowerCase();
  });
  const hasTypeOfTappingCol = headerRow.some(function (h) {
    return h === 'type of tapping' || h === 'tapping type';
  });
  if (!hasTypeOfTappingCol) {
    const tappingIdx = headerRow.indexOf('tapping');
    const insertCol = tappingIdx >= 0 ? tappingIdx + 2 : 7;
    sheet.insertColumnBefore(insertCol);
    sheet.getRange(1, insertCol).setValue('Type of Tapping').setFontWeight('bold');
  }
  return sheet;
}

function getOrCreateTappingSheet_(ss) {
  const sheet = getOrCreateMasterSheet_(ss, TAPPING_SHEET_NAME, ['tapping', 'tappings', 'tapping system'], TAPPING_HEADERS);
  const lastCol = Math.max(sheet.getLastColumn(), 4);
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) {
    return String(v || '').trim().toLowerCase();
  });
  const hasNextCol = headerRow.some(function (h) {
    return h.indexOf('next tapping') !== -1 || h === 'next' || h === 'parent';
  });
  if (!hasNextCol) {
    sheet.insertColumnBefore(3);
    sheet.getRange(1, 3).setValue('Next Tapping Day').setFontWeight('bold');
  }
  return sheet;
}

function getOrCreateTypeOfTappingSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    TYPE_OF_TAPPING_SHEET_NAME,
    ['type of tapping', 'types of tapping', 'tapping type'],
    TYPE_OF_TAPPING_HEADERS
  );
}

function getOrCreateDailyTappingEntrySheet_(ss) {
  const sheet = getOrCreateMasterSheet_(
    ss,
    DAILY_TAPPING_ENTRY_SHEET_NAME,
    ['daily tapping entry', 'daily tapping entries', 'daily tapping'],
    DAILY_TAPPING_ENTRY_HEADERS
  );
  const extraCols = [
    'Production Incentive',
    'Bata',
    'Group Tapping Incentive',
    'Stand By Tapping Incentive'
  ];
  const lastCol = Math.max(sheet.getLastColumn(), DAILY_TAPPING_ENTRY_HEADERS.length);
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) {
    return String(v || '').trim().toLowerCase();
  });
  const missingCols = extraCols.filter(function (label) {
    return headerRow.indexOf(label.toLowerCase()) === -1;
  });
  if (missingCols.length > 0) {
    const totalPayoutIdx = headerRow.indexOf('total payout');
    const insertBeforeCol = totalPayoutIdx >= 0 ? totalPayoutIdx + 1 : 10;
    sheet.insertColumnsBefore(insertBeforeCol, missingCols.length);
    sheet.getRange(1, insertBeforeCol, 1, missingCols.length).setValues([missingCols]).setFontWeight('bold');
  }
  return sheet;
}

function getOrCreateLatexPurchaseSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    LATEX_PURCHASE_SHEET_NAME,
    ['latex purchase', 'latex purchases'],
    LATEX_PURCHASE_HEADERS
  );
}

function getOrCreateScrapPurchaseSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    SCRAP_PURCHASE_SHEET_NAME,
    ['scrap purchase', 'scrap purchases'],
    SCRAP_PURCHASE_HEADERS
  );
}

function getOrCreateOfficeSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    OFFICE_SHEET_NAME,
    ['office', 'office staff', 'staff details', 'staff'],
    OFFICE_HEADERS
  );
}

function getOrCreateTaskManagementSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    TASK_MANAGEMENT_SHEET_NAME,
    ['task management', 'tasks', 'task'],
    TASK_MANAGEMENT_HEADERS
  );
}

function getOrCreateTaskTitlesSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    TASK_TITLES_SHEET_NAME,
    ['task titles', 'task title', 'task title list'],
    TASK_TITLES_HEADERS
  );
}

function getOrCreateJobSheet_(ss) {
  const byGid = getSheetByGid_(ss, JOB_SHEET_GID);
  if (byGid) {
    const lastRow = byGid.getLastRow();
    const firstVal = lastRow > 0 ? String(byGid.getRange(1, 1).getValue() || '').trim() : '';
    if (lastRow === 0 || !firstVal) {
      byGid.getRange(1, 1, 1, JOB_SHEET_HEADERS.length).setValues([JOB_SHEET_HEADERS]).setFontWeight('bold');
      byGid.setFrozenRows(1);
    }
    return byGid;
  }
  return getOrCreateMasterSheet_(
    ss,
    JOB_SHEET_NAME,
    ['job', 'jobs', 'job sheet', 'job types'],
    JOB_SHEET_HEADERS
  );
}

function getOrCreateMaterialsSheet_(ss) {
  const byGid = getSheetByGid_(ss, MATERIALS_SHEET_GID);
  if (byGid) {
    const lastRow = byGid.getLastRow();
    const firstVal = lastRow > 0 ? String(byGid.getRange(1, 1).getValue() || '').trim() : '';
    if (lastRow === 0 || !firstVal) {
      byGid.getRange(1, 1, 1, MATERIALS_HEADERS.length).setValues([MATERIALS_HEADERS]).setFontWeight('bold');
      byGid.setFrozenRows(1);
    }
    return byGid;
  }
  return getOrCreateMasterSheet_(
    ss,
    MATERIALS_SHEET_NAME,
    ['materials', 'material', 'material list'],
    MATERIALS_HEADERS
  );
}

function getOrCreateJobWorkSheet_(ss) {
  const byGid = getSheetByGid_(ss, JOB_WORK_SHEET_GID);
  if (byGid) {
    const lastRow = byGid.getLastRow();
    const firstVal = lastRow > 0 ? String(byGid.getRange(1, 1).getValue() || '').trim() : '';
    if (lastRow === 0 || !firstVal) {
      byGid.getRange(1, 1, 1, JOB_WORK_HEADERS.length).setValues([JOB_WORK_HEADERS]).setFontWeight('bold');
      byGid.setFrozenRows(1);
    }
    return byGid;
  }
  return getOrCreateMasterSheet_(
    ss,
    JOB_WORK_SHEET_NAME,
    ['job work', 'job works', 'jobwork'],
    JOB_WORK_HEADERS
  );
}

function getOrCreateAttendanceSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    ATTENDANCE_SHEET_NAME,
    ['attendance', 'attendance & payroll', 'attendance payroll'],
    ATTENDANCE_HEADERS
  );
}

function getOrCreateUserRegiSheet_(ss) {
  return getOrCreateMasterSheet_(
    ss,
    USER_REGI_SHEET_NAME,
    ['user regi', 'user registration', 'user_regi', 'users'],
    USER_REGI_HEADERS
  );
}

function setupSheet4Headers_() {
  const ss = getSpreadsheet_();
  const sheet4 = getSheetByGid_(ss, CONFIG.GIDS.sheet4) || ss.getSheetByName('Sheet4');
  if (!sheet4) throw new Error('Sheet4 (gid=288897007) not found.');
  const lastRow = sheet4.getLastRow();
  const firstRow = lastRow > 0 ? sheet4.getRange(1, 1, 1, 10).getValues()[0] : [];
  const isEmpty = firstRow.every(function (v) { return String(v || '').trim() === ''; });
  if (lastRow === 0 || isEmpty) {
    sheet4.getRange(1, 1, 1, 10).setValues([SHEET4_HEADERS]).setFontWeight('bold');
    sheet4.setFrozenRows(1);
  }
  return sheet4;
}

function appendUniqueSheet1_(sheet1, r, syncedIds) {
  if (!sheet1 || !r || syncedIds[r.id]) return 0;
  sheet1.appendRow([
    r.date || r.isoDate || '',
    r.tapper || '',
    r.siteBlock || '',
    Number(r.noOfTrees) || 0,
    Number(r.latex) || 0,
    Number(r.scrap) || 0,
    Number(r.salary) || 0,
    Number(r.incentive) || 0,
    r.remark || '',
    r.supervisor || 'SUBASH',
    r.area || '',
    r.tapping || 'D3',
    r.scheme || 'ADOPTION',
    r.district || 'KOLLAM'
  ]);
  syncedIds[r.id] = new Date().toISOString();
  return 1;
}

function appendUniqueSheet2_(sheet2, p, syncedIds) {
  if (!sheet2 || !p || syncedIds[p.id]) return 0;
  sheet2.appendRow([
    p.rawId || p.id,
    p.date || p.isoDate || '',
    p.site || '',
    Number(p.noOfBarrels) || 0,
    Number(p.wetWeight) || 0,
    Number(p.drc) || 0,
    Number(p.dryWeight) || 0,
    Number(p.rate) || 0,
    Number(p.amount) || 0
  ]);
  syncedIds[p.id] = new Date().toISOString();
  return 1;
}

function appendUniqueSheet3_(sheet3, j, syncedIds) {
  if (!sheet3 || !j || syncedIds[j.id]) return 0;
  sheet3.appendRow([
    j.rawId || j.id,
    j.date || j.isoDate || '',
    j.site || '',
    j.jobType || '',
    j.worker || '',
    j.materialUsed || '',
    Number(j.materialQty) || 0,
    Number(j.materialCost) || 0,
    Number(j.laborCost) || 0,
    Number(j.otherExp) || 0,
    Number(j.unitsDone) || 0,
    Number(j.totalAmount) || 0,
    j.monitoringStaff || '',
    j.accountingStaff || ''
  ]);
  syncedIds[j.id] = new Date().toISOString();
  return 1;
}

function upsertSheet4_(sheet4, rec) {
  const id = rec.id || ('adv-' + Date.now());
  const lastRow = sheet4.getLastRow();
  if (lastRow > 1) {
    const ids = sheet4.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet4.getRange(i + 2, 1, 1, 10).setValues([[
          id,
          rec.isoDate || rec.date || '',
          rec.workerName || '',
          rec.site || '',
          rec.type === 'repayment' ? 'Repayment' : 'Advance',
          Number(rec.amount) || 0,
          rec.paymentMode || 'Cash',
          rec.note || '',
          rec.createdAt || '',
          rec.updatedAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet4.appendRow([
    id,
    rec.isoDate || rec.date || '',
    rec.workerName || '',
    rec.site || '',
    rec.type === 'repayment' ? 'Repayment' : 'Advance',
    Number(rec.amount) || 0,
    rec.paymentMode || 'Cash',
    rec.note || '',
    rec.createdAt || new Date().toISOString(),
    rec.updatedAt || ''
  ]);
  return { action: 'appended', id: id };
}

function upsertMasterRecord_(sheet, rec, defaultIdPrefix) {
  const id = rec.id || (defaultIdPrefix + '-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        sheet.getRange(i + 2, 1, 1, 6).setValues([[
          id,
          name,
          rec.parentName || '',
          rec.codeOrPhone || '',
          rec.extraInfo || '',
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  sheet.appendRow([
    id,
    name,
    rec.parentName || '',
    rec.codeOrPhone || '',
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertSupervisor_(supSheet, rec) {
  return upsertMasterRecord_(supSheet, rec, 'mst-supervisor');
}

function upsertTapper_(tapSheet, rec) {
  return upsertMasterRecord_(tapSheet, rec, 'mst-tapper');
}

function upsertState_(stateSheet, rec) {
  const id = rec.id || ('mst-state-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = stateSheet.getLastRow();
  if (lastRow > 1) {
    const rows = stateSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        stateSheet.getRange(i + 2, 1, 1, 3).setValues([[
          id,
          name,
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  stateSheet.appendRow([
    id,
    name,
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertScheme_(schemeSheet, rec) {
  const id = rec.id || ('mst-scheme-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = schemeSheet.getLastRow();
  if (lastRow > 1) {
    const rows = schemeSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        schemeSheet.getRange(i + 2, 1, 1, 4).setValues([[
          id,
          name,
          rec.extraInfo || '',
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  schemeSheet.appendRow([
    id,
    name,
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertDistrict_(districtSheet, rec) {
  const id = rec.id || ('mst-district-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = districtSheet.getLastRow();
  if (lastRow > 1) {
    const rows = districtSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        districtSheet.getRange(i + 2, 1, 1, 5).setValues([[
          id,
          name,
          rec.parentName || '',
          rec.extraInfo || '',
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  districtSheet.appendRow([
    id,
    name,
    rec.parentName || '',
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertSector_(sectorSheet, rec) {
  const id = rec.id || ('mst-sector-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = sectorSheet.getLastRow();
  if (lastRow > 1) {
    const rows = sectorSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        sectorSheet.getRange(i + 2, 1, 1, 6).setValues([[
          id,
          name,
          rec.stateName || '',
          rec.parentName || '',
          rec.extraInfo || '',
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  sectorSheet.appendRow([
    id,
    name,
    rec.stateName || '',
    rec.parentName || '',
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertArea_(areaSheet, rec) {
  const id = rec.id || ('mst-area-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = areaSheet.getLastRow();
  if (lastRow > 1) {
    const rows = areaSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        areaSheet.getRange(i + 2, 1, 1, 7).setValues([[
          id,
          name,
          rec.stateName || '',
          rec.districtName || '',
          rec.parentName || '',
          rec.extraInfo || '',
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  areaSheet.appendRow([
    id,
    name,
    rec.stateName || '',
    rec.districtName || '',
    rec.parentName || '',
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertSite_(siteSheet, rec) {
  const id = rec.id || ('mst-site-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastCol = Math.max(siteSheet.getLastColumn(), SITE_HEADERS.length);
  const rawHeaders = siteSheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });

  const valByHeader = {
    'id': id,
    'site / block name': name,
    'site/block name': name,
    'site name': name,
    'site': name,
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
    'trees': (rec.trees !== undefined && rec.trees !== null && rec.trees !== '') ? Number(rec.trees) : '',
    'no of trees': (rec.trees !== undefined && rec.trees !== null && rec.trees !== '') ? Number(rec.trees) : '',
    'tapping charges per tree': (rec.tappingChargePerTree !== undefined && rec.tappingChargePerTree !== null && rec.tappingChargePerTree !== '') ? Number(rec.tappingChargePerTree) : '',
    'charges per tree': (rec.tappingChargePerTree !== undefined && rec.tappingChargePerTree !== null && rec.tappingChargePerTree !== '') ? Number(rec.tappingChargePerTree) : '',
    'supervisor': rec.supervisor || '',
    'state': rec.stateName || '',
    'district': rec.districtName || '',
    'sector': rec.sectorName || '',
    'area': rec.parentName || '',
    'created at': rec.createdAt || new Date().toISOString(),
    'created': rec.createdAt || new Date().toISOString()
  };

  const fallbackRow = [
    id,
    name,
    rec.address || '',
    rec.codeOrPhone || '',
    rec.scheme || '',
    rec.tapping || '',
    rec.typeOfTapping || '',
    rec.tapper || '',
    rec.firstDayOfTapping || '',
    (rec.trees !== undefined && rec.trees !== null && rec.trees !== '') ? Number(rec.trees) : '',
    (rec.tappingChargePerTree !== undefined && rec.tappingChargePerTree !== null && rec.tappingChargePerTree !== '') ? Number(rec.tappingChargePerTree) : '',
    rec.supervisor || '',
    rec.stateName || '',
    rec.districtName || '',
    rec.sectorName || '',
    rec.parentName || '',
    rec.createdAt || new Date().toISOString()
  ];

  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });

  const lastRow = siteSheet.getLastRow();
  if (lastRow > 1) {
    const rows = siteSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        siteSheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }

  siteSheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertTapping_(tappingSheet, rec) {
  const id = rec.id || ('mst-tapping-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  const rawNext = String(rec.parentName !== undefined ? rec.parentName : (rec.nextTappingDay !== undefined ? rec.nextTappingDay : (rec.nextTapping || ''))).replace(/\D+/g, '');
  const nextTappingDay = rawNext ? Number(rawNext) : '';
  const remarks = rec.extraInfo || rec.remarks || '';
  if (!name) return { action: 'skipped', id: id };

  const lastRow = tappingSheet.getLastRow();
  if (lastRow > 1) {
    const rows = tappingSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        tappingSheet.getRange(i + 2, 1, 1, 5).setValues([[
          id,
          name,
          nextTappingDay,
          remarks,
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  tappingSheet.appendRow([
    id,
    name,
    nextTappingDay,
    remarks,
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertTypeOfTapping_(sheet, rec) {
  const id = rec.id || ('mst-tot-' + Date.now());
  const name = String(rec.name || '').trim();
  const prevName = String(rec.previousName || '').trim().toLowerCase();
  if (!name) return { action: 'skipped', id: id };

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rowNameLower = String(rows[i][1]).trim().toLowerCase();
      if (
        String(rows[i][0]).trim() === String(id).trim() ||
        rowNameLower === name.toLowerCase() ||
        (prevName && rowNameLower === prevName)
      ) {
        sheet.getRange(i + 2, 1, 1, 4).setValues([[
          id,
          name,
          rec.extraInfo || '',
          rec.createdAt || new Date().toISOString()
        ]]);
        return { action: 'updated', id: id };
      }
    }
  }

  sheet.appendRow([
    id,
    name,
    rec.extraInfo || '',
    rec.createdAt || new Date().toISOString()
  ]);
  return { action: 'appended', id: id };
}

function upsertDailyTappingEntry_(sheet, rec) {
  const id = rec.id || ('dte-' + Date.now());
  const salary = Number(rec.salary) || 0;
  const incentive = Number(rec.incentive) || 0;
  const productionIncentive = rec.excludeProductionIncentive ? 0 : (Number(rec.productionIncentive) || 0);
  const bata = Number(rec.bata) || 0;
  const groupTappingIncentive = Number(rec.groupTappingIncentive) || 0;
  const standByTappingIncentive = Number(rec.standByTappingIncentive) || 0;
  const computedTotal = salary + incentive + productionIncentive + bata + groupTappingIncentive + standByTappingIncentive;
  const totalPayout = rec.totalPayout !== undefined && rec.totalPayout !== '' ? Number(rec.totalPayout) || 0 : computedTotal;

  const fallbackRow = [
    id,
    rec.isoDate || rec.date || '',
    rec.siteBlock || '',
    rec.tapper || '',
    Number(rec.noOfTrees) || 0,
    Number(rec.latex) || 0,
    Number(rec.scrap) || 0,
    salary,
    incentive,
    productionIncentive,
    bata,
    groupTappingIncentive,
    standByTappingIncentive,
    totalPayout,
    rec.tapping || '',
    rec.typeOfTapping || '',
    rec.scheme || '',
    rec.supervisor || '',
    rec.stateName || '',
    rec.district || '',
    rec.sectorName || '',
    rec.area || '',
    rec.address || '',
    rec.phoneNumber || '',
    rec.firstDayOfTapping || '',
    rec.tappingChargePerTree !== undefined && rec.tappingChargePerTree !== '' ? Number(rec.tappingChargePerTree) : '',
    rec.remark || '',
    rec.createdAt || new Date().toISOString()
  ];

  const lastCol = Math.max(sheet.getLastColumn(), DAILY_TAPPING_ENTRY_HEADERS.length);
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });

  const valByHeader = {
    'id': id,
    'date': rec.isoDate || rec.date || '',
    'site / block': rec.siteBlock || '',
    'site // block': rec.siteBlock || '',
    'site': rec.siteBlock || '',
    'tapper': rec.tapper || '',
    'tapper name': rec.tapper || '',
    'no of trees': Number(rec.noOfTrees) || 0,
    'no. of trees': Number(rec.noOfTrees) || 0,
    'trees': Number(rec.noOfTrees) || 0,
    'latex (kg)': Number(rec.latex) || 0,
    'latex': Number(rec.latex) || 0,
    'scrap (kg)': Number(rec.scrap) || 0,
    'scrap': Number(rec.scrap) || 0,
    'salary': salary,
    'base salary': salary,
    'incentive': incentive,
    'production incentive': productionIncentive,
    'bata': bata,
    'group tapping incentive': groupTappingIncentive,
    'stand by tapping incentive': standByTappingIncentive,
    'total payout': totalPayout,
    'tapping': rec.tapping || '',
    'type of tapping': rec.typeOfTapping || '',
    'scheme': rec.scheme || '',
    'supervisor': rec.supervisor || '',
    'state': rec.stateName || '',
    'district': rec.district || '',
    'sector': rec.sectorName || '',
    'area': rec.area || '',
    'address': rec.address || '',
    'phone number': rec.phoneNumber || '',
    'first day of tapping': rec.firstDayOfTapping || '',
    'tapping charges per tree': rec.tappingChargePerTree !== undefined && rec.tappingChargePerTree !== '' ? Number(rec.tappingChargePerTree) : '',
    'remark': rec.remark || '',
    'created at': rec.createdAt || new Date().toISOString()
  };

  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }

  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertLatexPurchase_(sheet, rec) {
  const id = rec.id || ('lp-' + Date.now());
  const rowValues = [
    id,
    rec.isoDate || rec.date || '',
    rec.site || '',
    Number(rec.noOfBarrels) || 0,
    Number(rec.wetWeight) || 0,
    Number(rec.drc) || 0,
    Number(rec.dryWeight) || 0,
    Number(rec.rate) || 0,
    Number(rec.amount) || 0,
    Number(rec.addedBalanceStock) || 0,
    Number(rec.siteBalanceStock) || 0,
    rec.remarks || '',
    rec.createdAt || new Date().toISOString()
  ];
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertScrapPurchase_(sheet, rec) {
  const id = rec.id || ('sp-' + Date.now());
  const rowValues = [
    id,
    rec.isoDate || rec.date || '',
    rec.site || '',
    Number(rec.noOfBags) || 0,
    Number(rec.scrapWeight) || 0,
    Number(rec.rate) || 0,
    Number(rec.amount) || 0,
    Number(rec.addedBalanceStock) || 0,
    Number(rec.siteBalanceStock) || 0,
    rec.remarks || '',
    rec.createdAt || new Date().toISOString()
  ];
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function isOfficeAllowedOffHeader_(header) {
  const k = String(header || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!k) return false;
  const exactList = [
    'allowed off days', 'allowed off', 'allowed off days / month', 'allowed off / month',
    'paid off days', 'paid off', 'off days / month', 'off days/month',
    'off / month', 'off/month', 'off days', 'off day', 'monthly off',
    'no. of off', 'no of off', 'no. of off days', 'no of off days',
    'off limit', 'allowed leave', 'allowed leaves', 'paid leave', 'paid leaves',
    'leave allowed', 'off'
  ];
  if (exactList.indexOf(k) >= 0) return true;
  const containsList = [
    'allowed off', 'paid off', 'off days', 'off day', 'off / month', 'off/month',
    'monthly off', 'no. of off', 'no of off', 'off limit', 'allowed leave', 'paid leave', 'leave allowed'
  ];
  return containsList.some(function (c) { return k.indexOf(c) >= 0; });
}

function upsertOfficeStaff_(sheet, rec) {
  const id = rec.id || ('staff-' + Date.now());
  const name = String(rec.name || '').trim();
  if (!name) return { action: 'skipped', id: id };

  const rawColsCount = sheet.getLastColumn() || OFFICE_HEADERS.length;
  let headerRow = sheet.getLastRow() > 0
    ? sheet.getRange(1, 1, 1, rawColsCount).getValues()[0].map(function (h) { return String(h || '').trim(); })
    : OFFICE_HEADERS.slice();
  while (headerRow.length > 0 && !headerRow[headerRow.length - 1]) {
    headerRow.pop();
  }
  if (headerRow.length === 0) headerRow = OFFICE_HEADERS.slice();

  const hasAllowedOff = headerRow.some(function (h) {
    return isOfficeAllowedOffHeader_(h);
  });
  if (!hasAllowedOff) {
    const nextColIdx = headerRow.length + 1;
    sheet.getRange(1, nextColIdx).setValue('Allowed Off Days').setFontWeight('bold');
    headerRow.push('Allowed Off Days');
  }

  const allowedOffVal =
    rec.allowedOffDays !== undefined && rec.allowedOffDays !== null && rec.allowedOffDays !== '' && !isNaN(Number(rec.allowedOffDays))
      ? Math.max(0, Number(rec.allowedOffDays))
      : 2;

  const rowValues = headerRow.map(function (h) {
    const k = String(h || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (k === 'id') return id;
    if (k === 'employee name' || k === 'staff name' || k === 'name') return name;
    if (k.indexOf('role') >= 0 || k.indexOf('designation') >= 0 || k === 'position') return rec.role || '';
    if (k.indexOf('department') >= 0 || k === 'dept') return rec.department || '';
    if (k.indexOf('phone') >= 0 || k.indexOf('mobile') >= 0 || k.indexOf('contact') >= 0) return rec.phone || '';
    if (k.indexOf('email') >= 0 || k.indexOf('e-mail') >= 0) return rec.email || '';
    if (k === 'address') return rec.address || '';
    if (k.indexOf('joining') >= 0 || k.indexOf('join date') >= 0 || k === 'doj') return rec.joiningDate || '';
    if (k.indexOf('salary') >= 0 || k.indexOf('wage') >= 0 || k === 'pay') return Number(rec.salary) || 0;
    if (isOfficeAllowedOffHeader_(k)) return allowedOffVal;
    if (k === 'status') return rec.status === 'Inactive' ? 'Inactive' : 'Active';
    if (k.indexOf('remark') >= 0 || k.indexOf('note') >= 0) return rec.remarks || '';
    if (k.indexOf('created') >= 0) return rec.createdAt || new Date().toISOString();
    if (k.indexOf('updated') >= 0) return rec.updatedAt || '';
    return '';
  });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const normHeaders = headerRow.map(function (h) { return h.toLowerCase(); });
    const idCol = Math.max(0, normHeaders.indexOf('id'));
    let nameCol = normHeaders.indexOf('employee name');
    if (nameCol < 0) nameCol = normHeaders.indexOf('staff name');
    if (nameCol < 0) nameCol = normHeaders.indexOf('name');
    if (nameCol < 0) nameCol = 1;

    const existingRows = sheet.getRange(2, 1, lastRow - 1, Math.max(idCol + 1, nameCol + 1)).getValues();
    for (let i = 0; i < existingRows.length; i++) {
      if (String(existingRows[i][idCol]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
    const nameLower = name.toLowerCase();
    for (let i = 0; i < existingRows.length; i++) {
      if (String(existingRows[i][nameCol]).trim().toLowerCase() === nameLower) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertTaskManagement_(sheet, rec) {
  const id = rec.id || ('task-' + Date.now());
  const title = String(rec.title || '').trim();
  if (!title) return { action: 'skipped', id: id };

  // Ensure newer optional columns exist on older sheets without shifting columns A-J
  let headerRow = sheet.getLastRow() > 0
    ? sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), TASK_MANAGEMENT_HEADERS.length)).getValues()[0]
    : TASK_MANAGEMENT_HEADERS.slice();
  const normHeaders = headerRow.map(function (h) { return String(h || '').trim().toLowerCase(); });
  const extraCols = ['Place of Work', 'Salary', 'Expenses'];
  extraCols.forEach(function (label) {
    if (normHeaders.indexOf(label.toLowerCase()) === -1) {
      let emptyIdx = -1;
      for (let c = 0; c < headerRow.length; c++) {
        if (!String(headerRow[c] || '').trim()) { emptyIdx = c; break; }
      }
      if (emptyIdx >= 0) {
        headerRow[emptyIdx] = label;
        normHeaders[emptyIdx] = label.toLowerCase();
      } else {
        headerRow.push(label);
        normHeaders.push(label.toLowerCase());
      }
      sheet.getRange(1, 1, 1, headerRow.length).setValues([headerRow]);
    }
  });

  const salaryVal = rec.salary !== undefined && rec.salary !== null && rec.salary !== '' && !isNaN(Number(rec.salary))
    ? Number(rec.salary)
    : '';
  const expensesVal = rec.expenses !== undefined && rec.expenses !== null && rec.expenses !== '' && !isNaN(Number(rec.expenses))
    ? Number(rec.expenses)
    : '';

  const rowValues = [
    id,
    title,
    rec.assignee || 'Unassigned',
    rec.dueDate || '',
    rec.priority || 'Medium',
    rec.status || 'Pending',
    rec.notes || '',
    rec.replyNote || '',
    rec.createdAt || new Date().toISOString(),
    rec.updatedAt || '',
    rec.site || '',
    salaryVal,
    expensesVal
  ];
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertTaskTitle_(sheet, rec) {
  const title = String(rec.taskTitle || rec.title || rec.name || '').trim();
  if (!title) return { action: 'skipped', id: '' };
  const id = rec.id || ('tt-' + Date.now());
  const lastCol = Math.max(sheet.getLastColumn(), TASK_TITLES_HEADERS.length);
  const rawHeaders = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : TASK_TITLES_HEADERS;
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });
  const titleColIdx = normHeaders.indexOf('task title') >= 0
    ? normHeaders.indexOf('task title')
    : (normHeaders.indexOf('title') >= 0 ? normHeaders.indexOf('title') : 1);

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][titleColIdx] || '').trim().toLowerCase() === title.toLowerCase()) {
        return { action: 'skipped', id: String(rows[i][0] || id) };
      }
    }
  }

  const createdAt = rec.createdAt || new Date().toISOString();
  const valByHeader = {
    'id': id,
    'task title': title,
    'title': title,
    'task name': title,
    'created at': createdAt,
    'created': createdAt
  };
  const fallbackRow = [id, title, createdAt];
  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertJobCatalogEntry_(sheet, rec) {
  const entryType = String(rec.entryType || (rec.jobType ? 'jobType' : 'material')).trim();
  const jobType = String(rec.jobType || '').trim();
  const materialName = String(rec.materialName || rec.name || '').trim();
  if (entryType === 'jobType' && !jobType) return { action: 'skipped', id: '' };
  if (entryType !== 'jobType' && !materialName) return { action: 'skipped', id: '' };

  const id = rec.id || ((entryType === 'jobType' ? 'jt-' : 'mat-') + Date.now());
  const lastCol = Math.max(sheet.getLastColumn(), JOB_SHEET_HEADERS.length);
  const rawHeaders = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : JOB_SHEET_HEADERS;
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });

  const jobColIdx = Math.max(1, normHeaders.indexOf('job type') >= 0 ? normHeaders.indexOf('job type') : (normHeaders.indexOf('job') >= 0 ? normHeaders.indexOf('job') : 1));
  const matColIdx = Math.max(3, normHeaders.indexOf('material name') >= 0 ? normHeaders.indexOf('material name') : (normHeaders.indexOf('material') >= 0 ? normHeaders.indexOf('material') : 3));

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (entryType === 'jobType') {
        if (String(rows[i][jobColIdx] || '').trim().toLowerCase() === jobType.toLowerCase()) {
          return { action: 'skipped', id: String(rows[i][0] || id) };
        }
      } else {
        if (String(rows[i][matColIdx] || '').trim().toLowerCase() === materialName.toLowerCase()) {
          return { action: 'skipped', id: String(rows[i][0] || id) };
        }
      }
    }
  }

  const createdAt = rec.createdAt || new Date().toISOString();
  const valByHeader = entryType === 'jobType'
    ? {
        'id': id,
        'job type': jobType,
        'job': jobType,
        'entry type': 'Job Type',
        'material name': '',
        'material': '',
        'category': '',
        'unit': '',
        'rate / unit': '',
        'unit cost': '',
        'created at': createdAt,
        'created': createdAt
      }
    : {
        'id': id,
        'job type': '',
        'job': '',
        'entry type': 'Material',
        'material name': materialName,
        'material': materialName,
        'category': rec.category || '',
        'unit': rec.unit || 'Kg',
        'rate / unit': Number(rec.unitCost) || 0,
        'unit cost': Number(rec.unitCost) || 0,
        'created at': createdAt,
        'created': createdAt
      };
  const fallbackRow = entryType === 'jobType'
    ? [id, jobType, 'Job Type', '', '', '', '', createdAt]
    : [id, '', 'Material', materialName, rec.category || '', rec.unit || 'Kg', Number(rec.unitCost) || 0, createdAt];

  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });

  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertMaterialEntry_(sheet, rec) {
  const materialName = String(rec.materialName || rec.name || '').trim();
  if (!materialName) return { action: 'skipped', id: '' };
  const id = rec.id || ('mat-' + Date.now());
  const nowIso = new Date().toISOString();
  const rowValues = [
    id,
    materialName,
    rec.unit || 'Kg',
    Number(rec.stockQty) || 0,
    Number(rec.reorderLevel) || 0,
    Number(rec.unitCost) || 0,
    rec.supplier || '',
    rec.notes || '',
    rec.createdAt || nowIso,
    rec.updatedAt || ''
  ];
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (
        String(rows[i][0] || '').trim() === String(id).trim() ||
        String(rows[i][1] || '').trim().toLowerCase() === materialName.toLowerCase()
      ) {
        sheet.getRange(i + 2, 1, 1, 10).setValues([rowValues]);
        return { action: 'updated', id: String(rows[i][0] || id) };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertJobWorkEntry_(sheet, rec) {
  const site = String(rec.site || '').trim();
  const jobType = String(rec.jobType || '').trim();
  const worker = String(rec.worker || '').trim();
  if (!site && !jobType && !worker) return { action: 'skipped', id: '' };

  const id = String(rec.id || ('jw-' + Date.now())).trim();
  const dateVal = rec.isoDate || rec.date || '';
  const fallbackRow = [
    id,
    dateVal,
    site,
    jobType,
    worker,
    rec.monitoringStaff || '',
    rec.accountingStaff || '',
    rec.materialUsed || '',
    Number(rec.materialQty) || 0,
    Number(rec.materialCost) || 0,
    Number(rec.unitsDone) || 0,
    rec.unitType || 'Trees',
    Number(rec.ratePerUnit) || 0,
    Number(rec.laborCost) || 0,
    Number(rec.otherExp) || 0,
    Number(rec.totalAmount) || 0,
    rec.status || 'Completed',
    rec.remarks || ''
  ];

  const lastCol = Math.max(sheet.getLastColumn(), JOB_WORK_HEADERS.length);
  const rawHeaders = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : JOB_WORK_HEADERS;
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });
  const valByHeader = {
    'id': id,
    'date': dateVal,
    'site // block': site,
    'site / block': site,
    'site/block': site,
    'site': site,
    'job type': jobType,
    'job': jobType,
    'work type': jobType,
    'worker / contractor': worker,
    'worker': worker,
    'contractor': worker,
    'employe name': worker,
    'employee name': worker,
    'monitoring staff': rec.monitoringStaff || '',
    'accounting staff': rec.accountingStaff || '',
    'material name': rec.materialUsed || '',
    'material used': rec.materialUsed || '',
    'material': rec.materialUsed || '',
    'material qty': Number(rec.materialQty) || 0,
    'quantity': Number(rec.materialQty) || 0,
    'qty': Number(rec.materialQty) || 0,
    'material cost (inr)': Number(rec.materialCost) || 0,
    'material cost': Number(rec.materialCost) || 0,
    'units done': Number(rec.unitsDone) || 0,
    'unit': rec.unitType || 'Trees',
    'rate / unit': Number(rec.ratePerUnit) || 0,
    'rate/unit': Number(rec.ratePerUnit) || 0,
    'labour (inr)': Number(rec.laborCost) || 0,
    'labor (inr)': Number(rec.laborCost) || 0,
    'labor cost': Number(rec.laborCost) || 0,
    'salary': Number(rec.laborCost) || 0,
    'other (inr)': Number(rec.otherExp) || 0,
    'other exp': Number(rec.otherExp) || 0,
    'total expense (inr)': Number(rec.totalAmount) || 0,
    'total amount': Number(rec.totalAmount) || 0,
    'total': Number(rec.totalAmount) || 0,
    'status': rec.status || 'Completed',
    'remarks': rec.remarks || '',
    'remark': rec.remarks || ''
  };
  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === id) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertAttendanceEntry_(sheet, rec) {
  const empName = String(rec.employeeName || rec.workerName || '').trim();
  const id = String(rec.id || ('att-' + Date.now())).trim();
  if (!id && !empName) return { action: 'skipped', id: '' };

  const nowIso = new Date().toISOString();
  const entryType = String(rec.entryType || 'Daily Attendance').trim();
  const dateVal = String(rec.date || rec.isoDate || '').trim();
  const monthVal = String(rec.month || (dateVal ? dateVal.slice(0, 7) : '')).trim();
  const workedMinsVal = rec.workedMinutes !== '' && rec.workedMinutes !== undefined ? Number(rec.workedMinutes) || 0 : '';
  const amountVal = rec.amount !== '' && rec.amount !== undefined ? Number(rec.amount) || 0 : '';
  const allowedOffVal = rec.allowedOffDays !== '' && rec.allowedOffDays !== undefined ? Number(rec.allowedOffDays) || 0 : '';
  const fallbackRow = [
    id,
    entryType,
    dateVal,
    monthVal,
    String(rec.employeeId || '').trim(),
    empName,
    String(rec.status || '').trim(),
    String(rec.inTime || '').trim(),
    String(rec.outTime || '').trim(),
    workedMinsVal,
    String(rec.workedHours || '').trim(),
    amountVal,
    String(rec.modeOrRole || rec.paymentMode || rec.role || '').trim(),
    allowedOffVal,
    String(rec.remarks || rec.reason || rec.note || '').trim(),
    String(rec.updatedBy || rec.createdBy || '').trim(),
    String(rec.createdAt || nowIso).trim(),
    String(rec.updatedAt || nowIso).trim()
  ];

  const lastCol = Math.max(sheet.getLastColumn(), ATTENDANCE_HEADERS.length);
  const rawHeaders = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : ATTENDANCE_HEADERS;
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });
  const valByHeader = {
    'id': id,
    'entry type': entryType,
    'record type': entryType,
    'date': dateVal,
    'month': monthVal,
    'employee id': String(rec.employeeId || '').trim(),
    'emp id': String(rec.employeeId || '').trim(),
    'employee name': empName,
    'staff name': empName,
    'status': String(rec.status || '').trim(),
    'in time': String(rec.inTime || '').trim(),
    'out time': String(rec.outTime || '').trim(),
    'worked minutes': workedMinsVal,
    'worked hours': String(rec.workedHours || '').trim(),
    'amount': amountVal,
    'payment mode / role': String(rec.modeOrRole || rec.paymentMode || rec.role || '').trim(),
    'allowed off days': allowedOffVal,
    'remarks / reason': String(rec.remarks || rec.reason || rec.note || '').trim(),
    'remarks': String(rec.remarks || rec.reason || rec.note || '').trim(),
    'updated by': String(rec.updatedBy || rec.createdBy || '').trim(),
    'created at': String(rec.createdAt || nowIso).trim(),
    'updated at': String(rec.updatedAt || nowIso).trim()
  };

  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === id) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function upsertUserRegi_(sheet, rec) {
  const id = String(rec.id || ('usr-' + Date.now())).trim();
  const username = String(rec.username || '').trim();
  if (!username) return { action: 'skipped', id: id };

  const nowIso = new Date().toISOString();
  const allowedTabsText = Array.isArray(rec.allowedTabs)
    ? rec.allowedTabs.join(', ')
    : String(rec.allowedTabsText || rec.allowedTabs || '').trim();
  const modulesCount = Array.isArray(rec.allowedTabs)
    ? rec.allowedTabs.length
    : (rec.modulesCount !== undefined ? Number(rec.modulesCount) || 0 : (allowedTabsText ? allowedTabsText.split(',').length : 0));
  const statusText = rec.status === 'Disabled' || rec.active === false ? 'Disabled' : 'Active';

  const fallbackRow = [
    id,
    username,
    String(rec.fullName || username).trim(),
    String(rec.category || '').trim(),
    statusText,
    allowedTabsText,
    modulesCount,
    String(rec.createdBy || '').trim(),
    String(rec.createdAt || nowIso).trim(),
    String(rec.updatedAt || '').trim()
  ];

  const lastCol = Math.max(sheet.getLastColumn(), USER_REGI_HEADERS.length);
  const rawHeaders = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : USER_REGI_HEADERS;
  const normHeaders = rawHeaders.map(function (h) { return String(h || '').trim().toLowerCase(); });
  const valByHeader = {
    'id': id,
    'username': username,
    'user name': username,
    'full name': String(rec.fullName || username).trim(),
    'name': String(rec.fullName || username).trim(),
    'category': String(rec.category || '').trim(),
    'role': String(rec.category || '').trim(),
    'status': statusText,
    'allowed tabs': allowedTabsText,
    'allowed modules': allowedTabsText,
    'modules count': modulesCount,
    'created by': String(rec.createdBy || '').trim(),
    'created at': String(rec.createdAt || nowIso).trim(),
    'updated at': String(rec.updatedAt || '').trim()
  };

  const rowValues = normHeaders.map(function (h, idx) {
    if (h && Object.prototype.hasOwnProperty.call(valByHeader, h)) {
      return valByHeader[h];
    }
    return idx < fallbackRow.length ? fallbackRow[idx] : '';
  });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (
        String(rows[i][0] || '').trim() === id ||
        String(rows[i][1] || '').trim().toLowerCase() === username.toLowerCase()
      ) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return { action: 'updated', id: id };
      }
    }
  }
  sheet.appendRow(rowValues);
  return { action: 'appended', id: id };
}

function doGet(e) {
  const sheetKey = (e && e.parameter && e.parameter.sheet) ? e.parameter.sheet : 'sheet4';
  const ss = getSpreadsheet_();
  let sheet = null;
  if (sheetKey === 'supervisor') {
    sheet = getOrCreateSupervisorSheet_(ss);
  } else if (sheetKey === 'tapper') {
    sheet = getOrCreateTapperSheet_(ss);
  } else if (sheetKey === 'state') {
    sheet = getOrCreateStateSheet_(ss);
  } else if (sheetKey === 'scheme') {
    sheet = getOrCreateSchemeSheet_(ss);
  } else if (sheetKey === 'district') {
    sheet = getOrCreateDistrictSheet_(ss);
  } else if (sheetKey === 'sector') {
    sheet = getOrCreateSectorSheet_(ss);
  } else if (sheetKey === 'area') {
    sheet = getOrCreateAreaSheet_(ss);
  } else if (sheetKey === 'site') {
    sheet = getOrCreateSiteSheet_(ss);
  } else if (sheetKey === 'tapping') {
    sheet = getOrCreateTappingSheet_(ss);
  } else if (sheetKey === 'typeOfTapping') {
    sheet = getOrCreateTypeOfTappingSheet_(ss);
  } else if (sheetKey === 'dailyTappingEntry') {
    sheet = getOrCreateDailyTappingEntrySheet_(ss);
  } else if (sheetKey === 'latexPurchase') {
    sheet = getOrCreateLatexPurchaseSheet_(ss);
  } else if (sheetKey === 'scrapPurchase') {
    sheet = getOrCreateScrapPurchaseSheet_(ss);
  } else if (sheetKey === 'office') {
    sheet = getOrCreateOfficeSheet_(ss);
  } else if (sheetKey === 'taskManagement') {
    sheet = getOrCreateTaskManagementSheet_(ss);
  } else if (sheetKey === 'taskTitle') {
    sheet = getOrCreateTaskTitlesSheet_(ss);
  } else if (sheetKey === 'job') {
    sheet = getOrCreateJobSheet_(ss);
  } else if (sheetKey === 'materials') {
    sheet = getOrCreateMaterialsSheet_(ss);
  } else if (sheetKey === 'jobWork') {
    sheet = getOrCreateJobWorkSheet_(ss);
  } else if (sheetKey === 'attendance') {
    sheet = getOrCreateAttendanceSheet_(ss);
  } else if (sheetKey === 'userRegi') {
    sheet = getOrCreateUserRegiSheet_(ss);
  } else {
    const gid = CONFIG.GIDS[sheetKey] !== undefined ? CONFIG.GIDS[sheetKey] : CONFIG.GIDS.sheet4;
    sheet = getSheetByGid_(ss, gid);
  }
  if (!sheet) return jsonResponse_({ success: false, error: 'Sheet not found: ' + sheetKey });

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return jsonResponse_({ success: true, sheet: sheetKey, count: 0, rows: [] });
  }
  const headers = values[0];
  const rows = values.slice(1).map(function (row) {
    const obj = {};
    headers.forEach(function (h, idx) { obj[String(h).trim()] = row[idx]; });
    return obj;
  });
  return jsonResponse_({ success: true, sheet: sheetKey, count: rows.length, rows: rows });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action || 'append';
    const sheetKey = body.sheet || 'sheet4';
    const ss = getSpreadsheet_();
    const props = PropertiesService.getDocumentProperties();
    const syncedIds = JSON.parse(props.getProperty('SYNCED_RECORD_IDS') || '{}');

    if (action === 'syncBatch') {
      let pushed = 0;
      const batchSyncedIds = [];
      const s1 = getSheetByGid_(ss, CONFIG.GIDS.sheet1);
      const s2 = getSheetByGid_(ss, CONFIG.GIDS.sheet2);
      const s3 = getSheetByGid_(ss, CONFIG.GIDS.sheet3);
      const s4 = setupSheet4Headers_();
      const supSheet = (body.supervisors && body.supervisors.length > 0) ? getOrCreateSupervisorSheet_(ss) : null;
      const tapSheet = (body.tappers && body.tappers.length > 0) ? getOrCreateTapperSheet_(ss) : null;
      const stateSheet = (body.states && body.states.length > 0) ? getOrCreateStateSheet_(ss) : null;
      const schemeSheet = (body.schemes && body.schemes.length > 0) ? getOrCreateSchemeSheet_(ss) : null;
      const districtSheet = (body.districts && body.districts.length > 0) ? getOrCreateDistrictSheet_(ss) : null;
      const sectorSheet = (body.sectors && body.sectors.length > 0) ? getOrCreateSectorSheet_(ss) : null;
      const areaSheet = (body.areas && body.areas.length > 0) ? getOrCreateAreaSheet_(ss) : null;
      const siteSheet = (body.sites && body.sites.length > 0) ? getOrCreateSiteSheet_(ss) : null;
      const tappingSheet = (body.tappings && body.tappings.length > 0) ? getOrCreateTappingSheet_(ss) : null;
      const typeOfTappingSheet = (body.typeOfTappings && body.typeOfTappings.length > 0) ? getOrCreateTypeOfTappingSheet_(ss) : null;
      const dailyTappingEntrySheet = (body.dailyTappingEntries && body.dailyTappingEntries.length > 0) ? getOrCreateDailyTappingEntrySheet_(ss) : null;
      const latexPurchaseSheet = (body.latexPurchases && body.latexPurchases.length > 0) ? getOrCreateLatexPurchaseSheet_(ss) : null;
      const scrapPurchaseSheet = (body.scrapPurchases && body.scrapPurchases.length > 0) ? getOrCreateScrapPurchaseSheet_(ss) : null;
      const officeSheet = (body.staffDetails && body.staffDetails.length > 0) ? getOrCreateOfficeSheet_(ss) : null;
      const taskManagementSheet = (body.tasks && body.tasks.length > 0) ? getOrCreateTaskManagementSheet_(ss) : null;
      const taskTitlesSheet = (body.customTaskTitles && body.customTaskTitles.length > 0) ? getOrCreateTaskTitlesSheet_(ss) : null;
      const jobSheet = (body.customJobTypes && body.customJobTypes.length > 0) ? getOrCreateJobSheet_(ss) : null;
      const materialsSheet = (body.materials && body.materials.length > 0) ? getOrCreateMaterialsSheet_(ss) : null;
      const jobWorkSheet = (body.jobWorks && body.jobWorks.length > 0) ? getOrCreateJobWorkSheet_(ss) : null;
      const attendanceSheet = (body.attendanceEntries && body.attendanceEntries.length > 0) ? getOrCreateAttendanceSheet_(ss) : null;
      const userRegiSheet = (body.userRegistrations && body.userRegistrations.length > 0) ? getOrCreateUserRegiSheet_(ss) : null;

      (body.createdSheet1 || []).forEach(function (r) {
        const c = appendUniqueSheet1_(s1, r, syncedIds);
        pushed += c;
        if (r && r.id) batchSyncedIds.push(r.id);
      });
      (body.createdSheet2 || []).forEach(function (p) {
        const c = appendUniqueSheet2_(s2, p, syncedIds);
        pushed += c;
        if (p && p.id) batchSyncedIds.push(p.id);
      });
      (body.createdSheet3 || []).forEach(function (j) {
        const c = appendUniqueSheet3_(s3, j, syncedIds);
        pushed += c;
        if (j && j.id) batchSyncedIds.push(j.id);
      });
      (body.advances || []).forEach(function (a) {
        const res = upsertSheet4_(s4, a);
        if (res.action === 'appended') pushed++;
        if (a && a.id) batchSyncedIds.push(a.id);
      });
      if (supSheet) {
        (body.supervisors || []).forEach(function (sup) {
          const res = upsertSupervisor_(supSheet, sup);
          if (res.action === 'appended') pushed++;
          if (sup && sup.id) {
            syncedIds[sup.id] = new Date().toISOString();
            batchSyncedIds.push(sup.id);
          }
        });
      }
      if (tapSheet) {
        (body.tappers || []).forEach(function (tap) {
          const res = upsertTapper_(tapSheet, tap);
          if (res.action === 'appended') pushed++;
          if (tap && tap.id) {
            syncedIds[tap.id] = new Date().toISOString();
            batchSyncedIds.push(tap.id);
          }
        });
      }
      if (stateSheet) {
        (body.states || []).forEach(function (st) {
          const res = upsertState_(stateSheet, st);
          if (res.action === 'appended') pushed++;
          if (st && st.id) {
            syncedIds[st.id] = new Date().toISOString();
            batchSyncedIds.push(st.id);
          }
        });
      }
      if (schemeSheet) {
        (body.schemes || []).forEach(function (sc) {
          const res = upsertScheme_(schemeSheet, sc);
          if (res.action === 'appended') pushed++;
          if (sc && sc.id) {
            syncedIds[sc.id] = new Date().toISOString();
            batchSyncedIds.push(sc.id);
          }
        });
      }
      if (districtSheet) {
        (body.districts || []).forEach(function (dist) {
          const res = upsertDistrict_(districtSheet, dist);
          if (res.action === 'appended') pushed++;
          if (dist && dist.id) {
            syncedIds[dist.id] = new Date().toISOString();
            batchSyncedIds.push(dist.id);
          }
        });
      }
      if (sectorSheet) {
        (body.sectors || []).forEach(function (sec) {
          const res = upsertSector_(sectorSheet, sec);
          if (res.action === 'appended') pushed++;
          if (sec && sec.id) {
            syncedIds[sec.id] = new Date().toISOString();
            batchSyncedIds.push(sec.id);
          }
        });
      }
      if (areaSheet) {
        (body.areas || []).forEach(function (ar) {
          const res = upsertArea_(areaSheet, ar);
          if (res.action === 'appended') pushed++;
          if (ar && ar.id) {
            syncedIds[ar.id] = new Date().toISOString();
            batchSyncedIds.push(ar.id);
          }
        });
      }
      if (siteSheet) {
        (body.sites || []).forEach(function (st) {
          const res = upsertSite_(siteSheet, st);
          if (res.action === 'appended') pushed++;
          if (st && st.id) {
            syncedIds[st.id] = new Date().toISOString();
            batchSyncedIds.push(st.id);
          }
        });
      }
      if (tappingSheet) {
        (body.tappings || []).forEach(function (tp) {
          const res = upsertTapping_(tappingSheet, tp);
          if (res.action === 'appended') pushed++;
          if (tp && tp.id) {
            syncedIds[tp.id] = new Date().toISOString();
            batchSyncedIds.push(tp.id);
          }
        });
      }
      if (typeOfTappingSheet) {
        (body.typeOfTappings || []).forEach(function (tot) {
          const res = upsertTypeOfTapping_(typeOfTappingSheet, tot);
          if (res.action === 'appended') pushed++;
          if (tot && tot.id) {
            syncedIds[tot.id] = new Date().toISOString();
            batchSyncedIds.push(tot.id);
          }
        });
      }
      if (dailyTappingEntrySheet) {
        (body.dailyTappingEntries || []).forEach(function (dte) {
          const res = upsertDailyTappingEntry_(dailyTappingEntrySheet, dte);
          if (res.action === 'appended') pushed++;
          if (dte && dte.id) {
            syncedIds[dte.id] = new Date().toISOString();
            batchSyncedIds.push(dte.id);
          }
        });
      }
      if (latexPurchaseSheet) {
        (body.latexPurchases || []).forEach(function (lp) {
          const res = upsertLatexPurchase_(latexPurchaseSheet, lp);
          if (res.action === 'appended') pushed++;
          if (lp && lp.id) {
            syncedIds[lp.id] = new Date().toISOString();
            batchSyncedIds.push(lp.id);
          }
        });
      }
      if (scrapPurchaseSheet) {
        (body.scrapPurchases || []).forEach(function (sp) {
          const res = upsertScrapPurchase_(scrapPurchaseSheet, sp);
          if (res.action === 'appended') pushed++;
          if (sp && sp.id) {
            syncedIds[sp.id] = new Date().toISOString();
            batchSyncedIds.push(sp.id);
          }
        });
      }
      if (officeSheet) {
        (body.staffDetails || []).forEach(function (emp) {
          const res = upsertOfficeStaff_(officeSheet, emp);
          if (res.action === 'appended') pushed++;
          if (emp && emp.id) {
            syncedIds[emp.id] = new Date().toISOString();
            batchSyncedIds.push(emp.id);
          }
        });
      }
      if (taskManagementSheet) {
        (body.tasks || []).forEach(function (t) {
          const res = upsertTaskManagement_(taskManagementSheet, t);
          if (res.action === 'appended') pushed++;
          if (t && t.id) {
            syncedIds[t.id] = new Date().toISOString();
            batchSyncedIds.push(t.id);
          }
        });
      }
      if (taskTitlesSheet) {
        (body.customTaskTitles || []).forEach(function (tt) {
          const titleText = typeof tt === 'string' ? tt : (tt && (tt.taskTitle || tt.title || tt.name)) || '';
          const rec = typeof tt === 'string'
            ? { taskTitle: titleText }
            : { id: tt.id, taskTitle: titleText, createdAt: tt.createdAt };
          const res = upsertTaskTitle_(taskTitlesSheet, rec);
          if (res.action === 'appended') pushed++;
          const trackId = (tt && tt.id) || res.id;
          if (trackId) {
            syncedIds[trackId] = new Date().toISOString();
            batchSyncedIds.push(trackId);
          }
        });
      }
      if (jobSheet) {
        (body.customJobTypes || []).forEach(function (jt) {
          const jobName = typeof jt === 'string' ? jt : (jt && jt.jobType) || '';
          const rec = typeof jt === 'string'
            ? { entryType: 'jobType', jobType: jobName }
            : { id: jt.id, entryType: 'jobType', jobType: jobName, createdAt: jt.createdAt };
          const res = upsertJobCatalogEntry_(jobSheet, rec);
          if (res.action === 'appended') pushed++;
          const trackId = (jt && jt.id) || res.id;
          if (trackId) {
            syncedIds[trackId] = new Date().toISOString();
            batchSyncedIds.push(trackId);
          }
        });
      }
      if (materialsSheet) {
        (body.materials || []).forEach(function (mat) {
          const res = upsertMaterialEntry_(materialsSheet, mat);
          if (res.action === 'appended') pushed++;
          if (mat && mat.id) {
            syncedIds[mat.id] = new Date().toISOString();
            batchSyncedIds.push(mat.id);
          }
        });
      }
      if (jobWorkSheet) {
        (body.jobWorks || []).forEach(function (jw) {
          const res = upsertJobWorkEntry_(jobWorkSheet, jw);
          if (res.action === 'appended') pushed++;
          if (jw && jw.id) {
            const jwKey = 'jobWork:' + jw.id;
            syncedIds[jwKey] = new Date().toISOString();
            batchSyncedIds.push(jwKey);
          }
        });
      }
      if (attendanceSheet) {
        (body.attendanceEntries || []).forEach(function (ae) {
          const res = upsertAttendanceEntry_(attendanceSheet, ae);
          if (res.action === 'appended' || res.action === 'updated') pushed++;
          if (res.id) {
            syncedIds[res.id] = new Date().toISOString();
            batchSyncedIds.push(res.id);
          }
        });
      }
      if (userRegiSheet) {
        (body.userRegistrations || []).forEach(function (ur) {
          const res = upsertUserRegi_(userRegiSheet, ur);
          if (res.action === 'appended' || res.action === 'updated') pushed++;
          if (res.id) {
            const urKey = 'userRegi:' + res.id;
            syncedIds[urKey] = new Date().toISOString();
            batchSyncedIds.push(urKey);
          }
        });
      }

      props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
      SpreadsheetApp.flush();
      return jsonResponse_({ success: true, pushedCount: pushed, syncedIds: batchSyncedIds, hasTypeOfTapping: true, hasOfficeAllowedOff: true });
    }

    if (sheetKey === 'supervisor') {
      const supSheet = getOrCreateSupervisorSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertSupervisor_(supSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = supSheet.getLastRow();
        if (lastRow > 1) {
          const ids = supSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              supSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Supervisor ID not found' });
      }
    }

    if (sheetKey === 'tapper') {
      const tapSheet = getOrCreateTapperSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertTapper_(tapSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = tapSheet.getLastRow();
        if (lastRow > 1) {
          const ids = tapSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              tapSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Tapper ID not found' });
      }
    }

    if (sheetKey === 'state') {
      const stateSheet = getOrCreateStateSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertState_(stateSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = stateSheet.getLastRow();
        if (lastRow > 1) {
          const ids = stateSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              stateSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'State ID not found' });
      }
    }

    if (sheetKey === 'scheme') {
      const schemeSheet = getOrCreateSchemeSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertScheme_(schemeSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = schemeSheet.getLastRow();
        if (lastRow > 1) {
          const ids = schemeSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              schemeSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Scheme ID not found' });
      }
    }

    if (sheetKey === 'district') {
      const districtSheet = getOrCreateDistrictSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertDistrict_(districtSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = districtSheet.getLastRow();
        if (lastRow > 1) {
          const ids = districtSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              districtSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'District ID not found' });
      }
    }

    if (sheetKey === 'sector') {
      const sectorSheet = getOrCreateSectorSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertSector_(sectorSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = sectorSheet.getLastRow();
        if (lastRow > 1) {
          const ids = sectorSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              sectorSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Sector ID not found' });
      }
    }

    if (sheetKey === 'area') {
      const areaSheet = getOrCreateAreaSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertArea_(areaSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = areaSheet.getLastRow();
        if (lastRow > 1) {
          const ids = areaSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              areaSheet.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Area ID not found' });
      }
    }

    if (sheetKey === 'site') {
      const siteSheet = getOrCreateSiteSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertSite_(siteSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id, hasTypeOfTapping: true });
      }
      if (action === 'delete' && body.id) {
        const lastRow = siteSheet.getLastRow();
        if (lastRow > 1) {
          const ids = siteSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              siteSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Site ID not found' });
      }
    }

    if (sheetKey === 'tapping') {
      const tappingSheet = getOrCreateTappingSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertTapping_(tappingSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = tappingSheet.getLastRow();
        if (lastRow > 1) {
          const ids = tappingSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              tappingSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Tapping ID not found' });
      }
    }

    if (sheetKey === 'typeOfTapping') {
      const totSheet = getOrCreateTypeOfTappingSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertTypeOfTapping_(totSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = totSheet.getLastRow();
        if (lastRow > 1) {
          const ids = totSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              totSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Type of Tapping ID not found' });
      }
    }

    if (sheetKey === 'dailyTappingEntry') {
      const dteSheet = getOrCreateDailyTappingEntrySheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertDailyTappingEntry_(dteSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = dteSheet.getLastRow();
        if (lastRow > 1) {
          const ids = dteSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              dteSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Daily Tapping Entry ID not found' });
      }
    }

    if (sheetKey === 'latexPurchase') {
      const lpSheet = getOrCreateLatexPurchaseSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertLatexPurchase_(lpSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = lpSheet.getLastRow();
        if (lastRow > 1) {
          const ids = lpSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              lpSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Latex Purchase ID not found' });
      }
    }

    if (sheetKey === 'scrapPurchase') {
      const spSheet = getOrCreateScrapPurchaseSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertScrapPurchase_(spSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = spSheet.getLastRow();
        if (lastRow > 1) {
          const ids = spSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              spSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Scrap Purchase ID not found' });
      }
    }

    if (sheetKey === 'office') {
      const officeSheet = getOrCreateOfficeSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertOfficeStaff_(officeSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id, hasOfficeAllowedOff: true });
      }
      if (action === 'delete' && body.id) {
        const lastRow = officeSheet.getLastRow();
        if (lastRow > 1) {
          const ids = officeSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              officeSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Staff ID not found in Office sheet' });
      }
    }

    if (sheetKey === 'taskManagement') {
      const taskSheet = getOrCreateTaskManagementSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertTaskManagement_(taskSheet, body.record || {});
        if (body.record && body.record.id) {
          syncedIds[body.record.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = taskSheet.getLastRow();
        if (lastRow > 1) {
          const ids = taskSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              taskSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Task ID not found in Task Management sheet' });
      }
    }

    if (sheetKey === 'taskTitle') {
      const taskTitlesSheet = getOrCreateTaskTitlesSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertTaskTitle_(taskTitlesSheet, body.record || {});
        if (res.id) {
          syncedIds[res.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = taskTitlesSheet.getLastRow();
        if (lastRow > 1) {
          const ids = taskTitlesSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              taskTitlesSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Task Title ID not found in Task Titles sheet' });
      }
    }

    if (sheetKey === 'job') {
      const jobSheet = getOrCreateJobSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertJobCatalogEntry_(jobSheet, body.record || {});
        if (res.id) {
          syncedIds[res.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
    }

    if (sheetKey === 'materials') {
      const materialsSheet = getOrCreateMaterialsSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertMaterialEntry_(materialsSheet, body.record || {});
        if (res.id) {
          syncedIds[res.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
    }

    if (sheetKey === 'jobWork') {
      const jobWorkSheet = getOrCreateJobWorkSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertJobWorkEntry_(jobWorkSheet, body.record || {});
        if (res.id) {
          syncedIds['jobWork:' + res.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = jobWorkSheet.getLastRow();
        if (lastRow > 1) {
          const ids = jobWorkSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              jobWorkSheet.deleteRow(i + 2);
              delete syncedIds['jobWork:' + body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Job Work ID not found in job work sheet' });
      }
    }

    if (sheetKey === 'attendance') {
      const attSheet = getOrCreateAttendanceSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertAttendanceEntry_(attSheet, body.record || {});
        if (res.id) {
          syncedIds[res.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = attSheet.getLastRow();
        if (lastRow > 1) {
          const ids = attSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              attSheet.deleteRow(i + 2);
              delete syncedIds[body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Attendance entry ID not found in Attendance sheet' });
      }
    }

    if (sheetKey === 'userRegi') {
      const userRegiSheet = getOrCreateUserRegiSheet_(ss);
      if (action === 'append' || action === 'update') {
        const res = upsertUserRegi_(userRegiSheet, body.record || {});
        if (res.id) {
          syncedIds['userRegi:' + res.id] = new Date().toISOString();
          props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
        }
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = userRegiSheet.getLastRow();
        if (lastRow > 1) {
          const ids = userRegiSheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0] || '').trim() === String(body.id).trim()) {
              userRegiSheet.deleteRow(i + 2);
              delete syncedIds['userRegi:' + body.id];
              props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'User ID not found in user regi sheet' });
      }
    }

    if (sheetKey === 'sheet1' && action === 'append') {
      const added = appendUniqueSheet1_(getSheetByGid_(ss, CONFIG.GIDS.sheet1), body.record, syncedIds);
      props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
      SpreadsheetApp.flush();
      return jsonResponse_({ success: true, pushedCount: added });
    }
    if (sheetKey === 'sheet2' && action === 'append') {
      const added = appendUniqueSheet2_(getSheetByGid_(ss, CONFIG.GIDS.sheet2), body.record, syncedIds);
      props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
      SpreadsheetApp.flush();
      return jsonResponse_({ success: true, pushedCount: added });
    }
    if (sheetKey === 'sheet3' && action === 'append') {
      const added = appendUniqueSheet3_(getSheetByGid_(ss, CONFIG.GIDS.sheet3), body.record, syncedIds);
      props.setProperty('SYNCED_RECORD_IDS', JSON.stringify(syncedIds));
      SpreadsheetApp.flush();
      return jsonResponse_({ success: true, pushedCount: added });
    }

    if (sheetKey === 'sheet4') {
      const sheet4 = setupSheet4Headers_();
      if (action === 'append' || action === 'update') {
        const res = upsertSheet4_(sheet4, body.record || {});
        SpreadsheetApp.flush();
        return jsonResponse_({ success: true, action: res.action, id: res.id });
      }
      if (action === 'delete' && body.id) {
        const lastRow = sheet4.getLastRow();
        if (lastRow > 1) {
          const ids = sheet4.getRange(2, 1, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]).trim() === String(body.id).trim()) {
              sheet4.deleteRow(i + 2);
              SpreadsheetApp.flush();
              return jsonResponse_({ success: true, deleted: body.id });
            }
          }
        }
        return jsonResponse_({ success: false, error: 'Record ID not found' });
      }
    }

    return jsonResponse_({ success: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    return jsonResponse_({ success: false, error: err.message });
  } finally {
    try {
      lock.releaseLock();
    } catch (_lockErr) {}
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
