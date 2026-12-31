import { DataEntryStore, TappingRecord, PurchaseRecord, JobWorkRecord, MasterDirectory } from '../types';
import { authFetch, isBackendUnavailable, markBackendUnavailable, safeReadJson } from './authSession';

const LOCAL_STORAGE_KEY = 'gg_data_entry_store_v1';

export function createEmptyMasterDirectory(): MasterDirectory {
  return {
    scheme: [],
    state: [],
    district: [],
    sector: [],
    area: [],
    site: [],
    tapper: [],
    supervisor: [],
    tapping: [],
    typeOfTapping: []
  };
}

export function normalizeMasterDirectory(raw?: Partial<MasterDirectory>): MasterDirectory {
  const empty = createEmptyMasterDirectory();
  if (!raw || typeof raw !== 'object') return empty;
  return {
    scheme: Array.isArray(raw.scheme) ? raw.scheme : [],
    state: Array.isArray(raw.state) ? raw.state : [],
    district: Array.isArray(raw.district) ? raw.district : [],
    sector: Array.isArray(raw.sector) ? raw.sector : [],
    area: Array.isArray(raw.area) ? raw.area : [],
    site: Array.isArray(raw.site) ? raw.site : [],
    tapper: Array.isArray(raw.tapper) ? raw.tapper : [],
    supervisor: Array.isArray(raw.supervisor) ? raw.supervisor : [],
    tapping: Array.isArray(raw.tapping) ? raw.tapping : [],
    typeOfTapping: Array.isArray(raw.typeOfTapping) ? raw.typeOfTapping : []
  };
}

export function createEmptyDataEntryStore(): DataEntryStore {
  return {
    createdSheet1: [],
    editedSheet1: {},
    deletedSheet1Ids: [],
    createdSheet2: [],
    editedSheet2: {},
    deletedSheet2Ids: [],
    createdSheet3: [],
    editedSheet3: {},
    deletedSheet3Ids: [],
    advances: [],
    auditLog: [],
    masters: createEmptyMasterDirectory(),
    dailyTappingEntries: [],
    tasks: [],
    materials: [],
    materialPurchases: [],
    latexPurchases: [],
    scrapPurchases: [],
    siteBalanceStocks: {},
    staffDetails: [],
    customJobTypes: [],
    customTaskTitles: [],
    attendanceRecords: [],
    attendanceAdvances: [],
    attendanceIncentives: [],
    attendanceProfiles: {}
  };
}

export function loadLocalDataEntryStore(): DataEntryStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...createEmptyDataEntryStore(),
        ...parsed,
        masters: normalizeMasterDirectory(parsed?.masters),
        dailyTappingEntries: Array.isArray(parsed?.dailyTappingEntries) ? parsed.dailyTappingEntries : [],
        tasks: Array.isArray(parsed?.tasks) ? parsed.tasks : [],
        materials: Array.isArray(parsed?.materials) ? parsed.materials : [],
        materialPurchases: Array.isArray(parsed?.materialPurchases) ? parsed.materialPurchases : [],
        latexPurchases: Array.isArray(parsed?.latexPurchases) ? parsed.latexPurchases : [],
        scrapPurchases: Array.isArray(parsed?.scrapPurchases) ? parsed.scrapPurchases : [],
        siteBalanceStocks:
          parsed?.siteBalanceStocks && typeof parsed.siteBalanceStocks === 'object'
            ? parsed.siteBalanceStocks
            : {},
        staffDetails: Array.isArray(parsed?.staffDetails) ? parsed.staffDetails : [],
        customJobTypes: Array.isArray(parsed?.customJobTypes) ? parsed.customJobTypes : [],
        customTaskTitles: Array.isArray(parsed?.customTaskTitles) ? parsed.customTaskTitles : [],
        attendanceRecords: Array.isArray(parsed?.attendanceRecords) ? parsed.attendanceRecords : [],
        attendanceAdvances: Array.isArray(parsed?.attendanceAdvances) ? parsed.attendanceAdvances : [],
        attendanceIncentives: Array.isArray(parsed?.attendanceIncentives) ? parsed.attendanceIncentives : [],
        attendanceProfiles:
          parsed?.attendanceProfiles && typeof parsed.attendanceProfiles === 'object'
            ? parsed.attendanceProfiles
            : {}
      };
    }
  } catch (e) {
    console.warn('Failed to parse local data entry store:', e);
  }
  return createEmptyDataEntryStore();
}

export function saveLocalDataEntryStore(store: DataEntryStore): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn('Failed to persist local data entry store:', e);
  }
}

export async function fetchServerDataEntryStore(): Promise<DataEntryStore | null> {
  if (isBackendUnavailable()) {
    return null;
  }
  try {
    const res = await authFetch('/api/data-entry');
    const parsed = await safeReadJson<{ success?: boolean; data?: any }>(res);
    if (parsed.isHtml || res.status === 404 || res.status === 405) {
      markBackendUnavailable(true);
      return null;
    }
    if (res.ok && parsed.data?.success && parsed.data?.data) {
      const jsonData = parsed.data.data;
      const merged: DataEntryStore = {
        ...createEmptyDataEntryStore(),
        ...jsonData,
        masters: normalizeMasterDirectory(jsonData?.masters),
        dailyTappingEntries: Array.isArray(jsonData?.dailyTappingEntries) ? jsonData.dailyTappingEntries : [],
        tasks: Array.isArray(jsonData?.tasks) ? jsonData.tasks : [],
        materials: Array.isArray(jsonData?.materials) ? jsonData.materials : [],
        materialPurchases: Array.isArray(jsonData?.materialPurchases) ? jsonData.materialPurchases : [],
        latexPurchases: Array.isArray(jsonData?.latexPurchases) ? jsonData.latexPurchases : [],
        scrapPurchases: Array.isArray(jsonData?.scrapPurchases) ? jsonData.scrapPurchases : [],
        siteBalanceStocks:
          jsonData?.siteBalanceStocks && typeof jsonData.siteBalanceStocks === 'object'
            ? jsonData.siteBalanceStocks
            : {},
        staffDetails: Array.isArray(jsonData?.staffDetails) ? jsonData.staffDetails : [],
        customJobTypes: Array.isArray(jsonData?.customJobTypes) ? jsonData.customJobTypes : [],
        customTaskTitles: Array.isArray(jsonData?.customTaskTitles) ? jsonData.customTaskTitles : [],
        attendanceRecords: Array.isArray(jsonData?.attendanceRecords) ? jsonData.attendanceRecords : [],
        attendanceAdvances: Array.isArray(jsonData?.attendanceAdvances) ? jsonData.attendanceAdvances : [],
        attendanceIncentives: Array.isArray(jsonData?.attendanceIncentives) ? jsonData.attendanceIncentives : [],
        attendanceProfiles:
          jsonData?.attendanceProfiles && typeof jsonData.attendanceProfiles === 'object'
            ? jsonData.attendanceProfiles
            : {}
      };
      saveLocalDataEntryStore(merged);
      return merged;
    }
  } catch (e) {
    console.warn('Could not load server data entry store:', e);
  }
  return null;
}

export async function persistDataEntryStore(
  store: DataEntryStore,
  options?: { skipAutoSync?: boolean }
): Promise<void> {
  saveLocalDataEntryStore(store);
  if (isBackendUnavailable()) {
    return;
  }
  try {
    const endpoint = options?.skipAutoSync ? '/api/data-entry?skipAutoSync=1' : '/api/data-entry';
    const res = await authFetch(endpoint, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(options?.skipAutoSync ? { 'X-Skip-AutoSync': '1' } : {})
      },
      body: JSON.stringify(store)
    });
    if (res.status === 404 || res.status === 405 || (res.headers.get('content-type') || '').includes('text/html')) {
      markBackendUnavailable(true);
    }
  } catch (e) {
    console.warn('Could not sync data entry store to server:', e);
  }
}

export function applySheet1Overlay(
  baseRecords: TappingRecord[],
  store: DataEntryStore
): TappingRecord[] {
  const deletedSet = new Set(store.deletedSheet1Ids);
  const createdIds = new Set(store.createdSheet1.map(r => r.id));
  const created = store.createdSheet1
    .filter(r => !deletedSet.has(r.id))
    .map(r => store.editedSheet1[r.id] || r);

  const base = baseRecords
    .filter(r => !deletedSet.has(r.id) && !createdIds.has(r.id))
    .map(r => store.editedSheet1[r.id] || r);

  return [...created, ...base];
}

export function applySheet2Overlay(
  baseRecords: PurchaseRecord[],
  store: DataEntryStore
): PurchaseRecord[] {
  const deletedSet = new Set(store.deletedSheet2Ids);
  const createdIds = new Set(store.createdSheet2.map(r => r.id));
  const created = store.createdSheet2
    .filter(r => !deletedSet.has(r.id))
    .map(r => store.editedSheet2[r.id] || r);

  const base = baseRecords
    .filter(r => !deletedSet.has(r.id) && !createdIds.has(r.id))
    .map(r => store.editedSheet2[r.id] || r);

  return [...created, ...base];
}

export function applySheet3Overlay(
  baseRecords: JobWorkRecord[],
  store: DataEntryStore
): JobWorkRecord[] {
  const deletedSet = new Set(store.deletedSheet3Ids);
  const createdIds = new Set(store.createdSheet3.map(r => r.id));
  const created = store.createdSheet3
    .filter(r => !deletedSet.has(r.id))
    .map(r => store.editedSheet3[r.id] || r);

  const base = baseRecords
    .filter(r => !deletedSet.has(r.id) && !createdIds.has(r.id))
    .map(r => store.editedSheet3[r.id] || r);

  return [...created, ...base];
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatIsoToSheet1Date(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${m}/${d}/${y}`;
}

export function formatIsoToDisplayDashDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const mon = SHORT_MONTHS[m - 1] || String(m).padStart(2, '0');
  return `${String(d).padStart(2, '0')}-${mon}-${String(y).slice(-2)}`;
}
