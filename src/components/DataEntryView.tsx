import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  TappingRecord,
  PurchaseRecord,
  JobWorkRecord,
  DataEntryStore,
  AdvanceRecord,
  DataEntryAuditItem,
  MasterEntityType,
  MasterEntityRecord,
  StaffMemberRecord
} from '../types';
import {
  formatCurrency,
  formatNumber,
  formatKg,
  formatDDMMYY
} from '../utils/dataProcessor';
import {
  formatIsoToSheet1Date,
  formatIsoToDisplayDashDate,
  normalizeMasterDirectory
} from '../utils/dataEntryStore';
import {
  initGoogleAuth,
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleSignIn
} from '../utils/googleAuth';
import {
  readAdvancesFromSheet4,
  appendAdvanceToSheet4,
  updateAdvanceInSheet4,
  deleteAdvanceFromSheet4,
  syncLocalAdvancesToSheet4
} from '../utils/sheet4Api';
import {
  readSupervisorsFromGoogleSheet,
  appendSupervisorToGoogleSheet,
  updateSupervisorInGoogleSheet,
  deleteSupervisorFromGoogleSheet,
  syncSupervisorsToGoogleSheet
} from '../utils/supervisorSheetApi';
import {
  readTappersFromGoogleSheet,
  appendTapperToGoogleSheet,
  updateTapperInGoogleSheet,
  deleteTapperFromGoogleSheet,
  syncTappersToGoogleSheet
} from '../utils/tapperSheetApi';
import {
  appendStateToGoogleSheet,
  updateStateInGoogleSheet,
  deleteStateFromGoogleSheet,
  syncStatesToGoogleSheet
} from '../utils/stateSheetApi';
import {
  readSchemesFromGoogleSheet,
  appendSchemeToGoogleSheet,
  updateSchemeInGoogleSheet,
  deleteSchemeFromGoogleSheet,
  syncSchemesToGoogleSheet
} from '../utils/schemeSheetApi';
import {
  readDistrictsFromGoogleSheet,
  appendDistrictToGoogleSheet,
  updateDistrictInGoogleSheet,
  deleteDistrictFromGoogleSheet,
  syncDistrictsToGoogleSheet
} from '../utils/districtSheetApi';
import {
  fetchLiveDistrictRecords,
  fetchLiveSchemeRecords,
  fetchLiveSiteRecords,
  fetchLiveTappingRecords,
  fetchLiveTapperRecords,
  fetchLiveAreaRecords,
  fetchLiveSupervisorRecords,
  fetchLiveTypeOfTappingRecords,
  fetchLiveOfficeStaffRecords,
  fetchLiveAttendanceData
} from '../utils/csvParser';
import {
  appendSectorToGoogleSheet,
  updateSectorInGoogleSheet,
  deleteSectorFromGoogleSheet,
  syncSectorsToGoogleSheet
} from '../utils/sectorSheetApi';
import {
  readAreasFromGoogleSheet,
  appendAreaToGoogleSheet,
  updateAreaInGoogleSheet,
  deleteAreaFromGoogleSheet,
  syncAreasToGoogleSheet
} from '../utils/areaSheetApi';
import {
  readSitesFromGoogleSheet,
  appendSiteToGoogleSheet,
  updateSiteInGoogleSheet,
  deleteSiteFromGoogleSheet,
  syncSitesToGoogleSheet
} from '../utils/siteSheetApi';
import {
  readTappingsFromGoogleSheet,
  appendTappingToGoogleSheet,
  updateTappingInGoogleSheet,
  deleteTappingFromGoogleSheet,
  syncTappingsToGoogleSheet
} from '../utils/tappingSheetApi';
import {
  readTypeOfTappingsFromGoogleSheet,
  appendTypeOfTappingToGoogleSheet,
  updateTypeOfTappingInGoogleSheet,
  deleteTypeOfTappingFromGoogleSheet,
  syncTypeOfTappingsToGoogleSheet
} from '../utils/typeOfTappingSheetApi';
import {
  readOfficeStaffFromGoogleSheet,
  appendOfficeStaffToGoogleSheet,
  updateOfficeStaffInGoogleSheet,
  deleteOfficeStaffFromGoogleSheet,
  syncOfficeStaffToGoogleSheet
} from '../utils/officeSheetApi';
import {
  attendanceProfileToSheetPayload,
  deleteAttendanceRowFromGoogleSheet,
  readAttendanceFromGoogleSheet,
  upsertAttendanceRowsToGoogleSheet
} from '../utils/attendanceSheetApi';
import { normalizeEmployeeName } from '../utils/attendancePayroll';
import { printReportElement } from '../utils/pdfGenerator';
import {
  syncWithAppsScript,
  markAppsScriptSyncedIds,
  RECOMMENDED_APPS_SCRIPT_CODE
} from '../utils/appsScriptSync';
import {
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Wallet,
  FileText,
  Printer,
  Download,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  RefreshCw,
  Users
} from 'lucide-react';

interface DataEntryViewProps {
  sheet1Records: TappingRecord[];
  sheet2Records: PurchaseRecord[];
  sheet3Records: JobWorkRecord[];
  sheet4Advances: AdvanceRecord[];
  spreadsheetId: string;
  onUpdateSheet4Advances: (next: AdvanceRecord[]) => void;
  store: DataEntryStore;
  onUpdateStore: (nextStore: DataEntryStore, options?: { skipAutoSync?: boolean }) => Promise<void> | void;
}

type SubTab = 'create' | 'edit' | 'advance' | 'report' | 'staff';
type TargetSheet = 'sheet1' | 'sheet2' | 'sheet3';
type CreateTarget = TargetSheet | MasterEntityType;

interface MasterCreateConfigItem {
  key: MasterEntityType;
  num: number;
  label: string;
  singular: string;
  namePlaceholder: string;
  parentLabel: string;
  parentListId?: string;
  parentPlaceholder: string;
  codeLabel: string;
  codePlaceholder: string;
  extraLabel: string;
  extraPlaceholder: string;
  nameOnly?: boolean;
  nameAndRemarksOnly?: boolean;
  hideCode?: boolean;
  includeStateSelect?: boolean;
  includeDistrictSelect?: boolean;
  parentAsSelect?: boolean;
  parentNumericOnly?: boolean;
  isSiteDetailedForm?: boolean;
}

const MASTER_CREATE_CONFIG: MasterCreateConfigItem[] = [
  {
    key: 'scheme',
    num: 1,
    label: 'Scheme',
    singular: 'Scheme',
    namePlaceholder: 'e.g. ADOPTION, SUPERVISION, CROPSHARE',
    parentLabel: 'State (Optional)',
    parentListId: 'de-states-list',
    parentPlaceholder: 'e.g. KERALA',
    codeLabel: 'Scheme Code',
    codePlaceholder: 'e.g. SCH-01',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional remarks',
    nameAndRemarksOnly: true
  },
  {
    key: 'state',
    num: 2,
    label: 'State',
    singular: 'State',
    namePlaceholder: 'e.g. KERALA, TAMIL NADU',
    parentLabel: 'Region / Zone (Optional)',
    parentPlaceholder: 'e.g. SOUTH',
    codeLabel: 'State Code',
    codePlaceholder: 'e.g. KL',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional notes',
    nameOnly: true
  },
  {
    key: 'district',
    num: 3,
    label: 'District',
    singular: 'District',
    namePlaceholder: 'e.g. KOLLAM, KOTTAYAM',
    parentLabel: 'State',
    parentListId: 'de-states-list',
    parentPlaceholder: 'Select or type State',
    codeLabel: 'District Code',
    codePlaceholder: 'e.g. KLM',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional notes',
    hideCode: true
  },
  {
    key: 'sector',
    num: 4,
    label: 'Sector',
    singular: 'Sector',
    namePlaceholder: 'e.g. EAST SECTOR, PUNALUR SECTOR',
    parentLabel: 'District',
    parentListId: 'de-districts-list',
    parentPlaceholder: 'Select or type District',
    codeLabel: 'Sector Code',
    codePlaceholder: 'e.g. SEC-01',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional notes',
    hideCode: true,
    includeStateSelect: true
  },
  {
    key: 'area',
    num: 5,
    label: 'Area',
    singular: 'Area',
    namePlaceholder: 'e.g. ANCHAL, PATHANAPURAM',
    parentLabel: 'Sector',
    parentListId: 'de-sectors-list',
    parentPlaceholder: 'Select Sector',
    codeLabel: 'Area Code',
    codePlaceholder: 'e.g. AR-01',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional notes',
    hideCode: true,
    includeStateSelect: true,
    includeDistrictSelect: true,
    parentAsSelect: true
  },
  {
    key: 'site',
    num: 6,
    label: 'Site',
    singular: 'Site / Block',
    namePlaceholder: 'e.g. PUNALUR // BLOCK A',
    parentLabel: 'Area',
    parentListId: 'de-areas-list',
    parentPlaceholder: 'Select Area',
    codeLabel: 'Phone Number',
    codePlaceholder: 'e.g. 9876543210',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional notes',
    isSiteDetailedForm: true
  },
  {
    key: 'tapper',
    num: 7,
    label: 'Tapper',
    singular: 'Tapper',
    namePlaceholder: 'Enter Tapper Full Name',
    parentLabel: 'Address',
    parentPlaceholder: 'Enter full address',
    codeLabel: 'Phone',
    codePlaceholder: 'e.g. 9876543210',
    extraLabel: 'Remark',
    extraPlaceholder: 'Optional remark'
  },
  {
    key: 'supervisor',
    num: 8,
    label: 'Supervisor',
    singular: 'Supervisor',
    namePlaceholder: 'Enter Supervisor Full Name',
    parentLabel: 'Address',
    parentPlaceholder: 'Enter full address',
    codeLabel: 'Phone / Staff ID',
    codePlaceholder: 'e.g. 9876543210 or SUP-01',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional notes'
  },
  {
    key: 'tapping',
    num: 9,
    label: 'Tapping',
    singular: 'Tapping',
    namePlaceholder: 'e.g. D2, D3, D4, DAILY',
    parentLabel: 'Next Tapping Day',
    parentPlaceholder: 'e.g. 1, 2, 3',
    codeLabel: 'Tapping Code',
    codePlaceholder: 'e.g. D3',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional remarks',
    hideCode: true,
    parentNumericOnly: true
  },
  {
    key: 'typeOfTapping',
    num: 10,
    label: 'Type of Tapping',
    singular: 'Type of Tapping',
    namePlaceholder: 'e.g. NORMAL, RAINGUARD, SLAUGHTER, S/2 d/2',
    parentLabel: 'Category (Optional)',
    parentPlaceholder: 'Optional category',
    codeLabel: 'Type Code',
    codePlaceholder: 'e.g. TOT-01',
    extraLabel: 'Remarks',
    extraPlaceholder: 'Optional remarks',
    nameAndRemarksOnly: true
  }
];

interface Sheet4ConfirmDialogState {
  action: 'update' | 'delete' | 'sync' | 'update_master' | 'delete_supervisor' | 'sync_supervisors' | 'delete_tapper' | 'sync_tappers' | 'delete_state' | 'sync_states' | 'delete_scheme' | 'sync_schemes' | 'delete_district' | 'sync_districts' | 'delete_sector' | 'sync_sectors' | 'delete_area' | 'sync_areas' | 'delete_site' | 'sync_sites' | 'delete_tapping' | 'sync_tappings' | 'delete_type_of_tapping' | 'sync_type_of_tappings' | 'update_office_staff' | 'delete_office_staff' | 'sync_office_staff';
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  record?: AdvanceRecord;
  masterUpdatePayload?: {
    category: MasterEntityType;
    record: MasterEntityRecord;
    previousName?: string;
  };
  supervisorRecord?: MasterEntityRecord;
  tapperRecord?: MasterEntityRecord;
  stateRecord?: MasterEntityRecord;
  schemeRecord?: MasterEntityRecord;
  districtRecord?: MasterEntityRecord;
  sectorRecord?: MasterEntityRecord;
  areaRecord?: MasterEntityRecord;
  siteRecord?: MasterEntityRecord;
  tappingRecord?: MasterEntityRecord;
  typeOfTappingRecord?: MasterEntityRecord;
  officeStaffRecord?: StaffMemberRecord;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DataEntryView: React.FC<DataEntryViewProps> = ({
  sheet1Records,
  sheet2Records,
  sheet3Records,
  sheet4Advances,
  spreadsheetId,
  onUpdateSheet4Advances,
  store,
  onUpdateStore
}) => {
  const [subTab, setSubTab] = useState<SubTab>('create');

  // Sheet 4, Scheme, State, District, Sector, Area, Tapper, Supervisor & Tapping Google Sheet sync state
  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [isSheet4Busy, setIsSheet4Busy] = useState<boolean>(false);
  const [isSupervisorBusy, setIsSupervisorBusy] = useState<boolean>(false);
  const [isTapperBusy, setIsTapperBusy] = useState<boolean>(false);
  const [isStateBusy, setIsStateBusy] = useState<boolean>(false);
  const [isSchemeBusy, setIsSchemeBusy] = useState<boolean>(false);
  const [isDistrictBusy, setIsDistrictBusy] = useState<boolean>(false);
  const [isSectorBusy, setIsSectorBusy] = useState<boolean>(false);
  const [isAreaBusy, setIsAreaBusy] = useState<boolean>(false);
  const [isSiteBusy, setIsSiteBusy] = useState<boolean>(false);
  const [isTappingBusy, setIsTappingBusy] = useState<boolean>(false);
  const [isTypeOfTappingBusy, setIsTypeOfTappingBusy] = useState<boolean>(false);
  const [googleSheetDistricts, setGoogleSheetDistricts] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetDistricts, setHasLoadedSheetDistricts] = useState<boolean>(false);
  const [isLoadingSheetDistricts, setIsLoadingSheetDistricts] = useState<boolean>(false);
  const [googleSheetSchemes, setGoogleSheetSchemes] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetSchemes, setHasLoadedSheetSchemes] = useState<boolean>(false);
  const [isLoadingSheetSchemes, setIsLoadingSheetSchemes] = useState<boolean>(false);
  const [googleSheetTappings, setGoogleSheetTappings] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetTappings, setHasLoadedSheetTappings] = useState<boolean>(false);
  const [isLoadingSheetTappings, setIsLoadingSheetTappings] = useState<boolean>(false);
  const [googleSheetTappers, setGoogleSheetTappers] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetTappers, setHasLoadedSheetTappers] = useState<boolean>(false);
  const [isLoadingSheetTappers, setIsLoadingSheetTappers] = useState<boolean>(false);
  const [tapperSheetError, setTapperSheetError] = useState<string | null>(null);
  const [googleSheetSites, setGoogleSheetSites] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetSites, setHasLoadedSheetSites] = useState<boolean>(false);
  const [isLoadingSheetSites, setIsLoadingSheetSites] = useState<boolean>(false);
  const [siteSheetError, setSiteSheetError] = useState<string | null>(null);
  const [googleSheetAreas, setGoogleSheetAreas] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetAreas, setHasLoadedSheetAreas] = useState<boolean>(false);
  const [isLoadingSheetAreas, setIsLoadingSheetAreas] = useState<boolean>(false);
  const [googleSheetSupervisors, setGoogleSheetSupervisors] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetSupervisors, setHasLoadedSheetSupervisors] = useState<boolean>(false);
  const [isLoadingSheetSupervisors, setIsLoadingSheetSupervisors] = useState<boolean>(false);
  const [googleSheetTypeOfTappings, setGoogleSheetTypeOfTappings] = useState<MasterEntityRecord[]>([]);
  const [hasLoadedSheetTypeOfTappings, setHasLoadedSheetTypeOfTappings] = useState<boolean>(false);
  const [googleSheetOfficeStaff, setGoogleSheetOfficeStaff] = useState<StaffMemberRecord[]>([]);
  const [hasLoadedOfficeStaff, setHasLoadedOfficeStaff] = useState<boolean>(false);
  const [isLoadingOfficeStaff, setIsLoadingOfficeStaff] = useState<boolean>(false);
  const [isOfficeStaffBusy, setIsOfficeStaffBusy] = useState<boolean>(false);
  const [officeStatusMsg, setOfficeStatusMsg] = useState<string | null>(null);
  const [officeErrorMsg, setOfficeErrorMsg] = useState<string | null>(null);
  const [officeNeedsScriptUpdate, setOfficeNeedsScriptUpdate] = useState<boolean>(false);
  const [copiedOfficeCode, setCopiedOfficeCode] = useState<boolean>(false);
  const [sheet4StatusMsg, setSheet4StatusMsg] = useState<string | null>(null);
  const [sheet4ErrorMsg, setSheet4ErrorMsg] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<Sheet4ConfirmDialogState | null>(null);

  const targetSheetUrl = useMemo(
    () => (spreadsheetId ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit` : undefined),
    [spreadsheetId]
  );

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (_user, token) => {
        setAccessToken(token);
      },
      () => {
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const refreshDistrictsFromGoogleSheet = async () => {
    setIsLoadingSheetDistricts(true);
    try {
      let rows: MasterEntityRecord[] = [];
      if (accessToken) {
        rows = await readDistrictsFromGoogleSheet(accessToken, spreadsheetId);
      } else {
        const res = await fetchLiveDistrictRecords(targetSheetUrl);
        rows = res.data || [];
      }
      setGoogleSheetDistricts(rows);
      setHasLoadedSheetDistricts(true);
    } catch (err) {
      console.warn('Could not load District sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveDistrictRecords(targetSheetUrl);
        if (Array.isArray(res.data)) {
          setGoogleSheetDistricts(res.data);
          setHasLoadedSheetDistricts(true);
        }
      } catch {
        // Keep existing state on error
      }
    } finally {
      setIsLoadingSheetDistricts(false);
    }
  };

  const refreshSchemesFromGoogleSheet = async () => {
    setIsLoadingSheetSchemes(true);
    try {
      let rows: MasterEntityRecord[] = [];
      if (accessToken) {
        rows = await readSchemesFromGoogleSheet(accessToken, spreadsheetId);
      } else {
        const res = await fetchLiveSchemeRecords(targetSheetUrl);
        rows = res.data || [];
      }
      setGoogleSheetSchemes(rows);
      setHasLoadedSheetSchemes(true);
    } catch (err) {
      console.warn('Could not load Scheme sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveSchemeRecords(targetSheetUrl);
        if (Array.isArray(res.data)) {
          setGoogleSheetSchemes(res.data);
          setHasLoadedSheetSchemes(true);
        }
      } catch {
        // Keep existing state on error
      }
    } finally {
      setIsLoadingSheetSchemes(false);
    }
  };

  const refreshTappingsFromGoogleSheet = async () => {
    setIsLoadingSheetTappings(true);
    try {
      let rows: MasterEntityRecord[] = [];
      if (accessToken) {
        rows = await readTappingsFromGoogleSheet(accessToken, spreadsheetId);
      } else {
        const res = await fetchLiveTappingRecords(targetSheetUrl);
        rows = res.data || [];
      }
      setGoogleSheetTappings(rows);
      setHasLoadedSheetTappings(true);
    } catch (err) {
      console.warn('Could not load Tapping sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveTappingRecords(targetSheetUrl);
        if (Array.isArray(res.data)) {
          setGoogleSheetTappings(res.data);
          setHasLoadedSheetTappings(true);
        }
      } catch {
        // Keep existing state on error
      }
    } finally {
      setIsLoadingSheetTappings(false);
    }
  };

  const refreshTappersFromGoogleSheet = async () => {
    setIsLoadingSheetTappers(true);
    setTapperSheetError(null);
    try {
      if (accessToken) {
        const rows = await readTappersFromGoogleSheet(accessToken, spreadsheetId);
        if (rows.length > 0) {
          setGoogleSheetTappers(rows);
          setHasLoadedSheetTappers(true);
          return;
        }
      }
      const res = await fetchLiveTapperRecords(targetSheetUrl);
      if (res.source !== 'empty_tapper') {
        setGoogleSheetTappers(res.data || []);
        setHasLoadedSheetTappers(true);
      } else {
        setTapperSheetError('Unable to reach Tapper sheet right now.');
      }
    } catch (err) {
      console.warn('Could not load Tapper sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveTapperRecords(targetSheetUrl);
        if (res.source !== 'empty_tapper') {
          setGoogleSheetTappers(res.data || []);
          setHasLoadedSheetTappers(true);
          return;
        }
      } catch {
        // Fall through to error notice
      }
      setTapperSheetError('Unable to load Tapper sheet from Google Sheet.');
    } finally {
      setIsLoadingSheetTappers(false);
    }
  };

  const refreshSitesFromGoogleSheet = async () => {
    setIsLoadingSheetSites(true);
    setSiteSheetError(null);
    try {
      if (accessToken) {
        const rows = await readSitesFromGoogleSheet(accessToken, spreadsheetId);
        if (rows.length > 0) {
          setGoogleSheetSites(rows);
          setHasLoadedSheetSites(true);
          return;
        }
      }
      const res = await fetchLiveSiteRecords(targetSheetUrl);
      if (res.source !== 'empty_site') {
        setGoogleSheetSites(res.data || []);
        setHasLoadedSheetSites(true);
      } else {
        setSiteSheetError('Unable to reach Site sheet right now.');
      }
    } catch (err) {
      console.warn('Could not load Site sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveSiteRecords(targetSheetUrl);
        if (res.source !== 'empty_site') {
          setGoogleSheetSites(res.data || []);
          setHasLoadedSheetSites(true);
          return;
        }
      } catch {
        // Fall through to error notice
      }
      setSiteSheetError('Unable to load Site sheet from Google Sheet.');
    } finally {
      setIsLoadingSheetSites(false);
    }
  };

  const refreshAreasFromGoogleSheet = async () => {
    setIsLoadingSheetAreas(true);
    try {
      let rows: MasterEntityRecord[] = [];
      if (accessToken) {
        rows = await readAreasFromGoogleSheet(accessToken, spreadsheetId);
      } else {
        const res = await fetchLiveAreaRecords(targetSheetUrl);
        rows = res.data || [];
      }
      setGoogleSheetAreas(rows);
      setHasLoadedSheetAreas(true);
    } catch (err) {
      console.warn('Could not load Area sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveAreaRecords(targetSheetUrl);
        if (Array.isArray(res.data)) {
          setGoogleSheetAreas(res.data);
          setHasLoadedSheetAreas(true);
        }
      } catch {
        // Keep existing state on error
      }
    } finally {
      setIsLoadingSheetAreas(false);
    }
  };

  const refreshSupervisorsFromGoogleSheet = async () => {
    setIsLoadingSheetSupervisors(true);
    try {
      let rows: MasterEntityRecord[] = [];
      if (accessToken) {
        rows = await readSupervisorsFromGoogleSheet(accessToken, spreadsheetId);
      } else {
        const res = await fetchLiveSupervisorRecords(targetSheetUrl);
        rows = res.data || [];
      }
      setGoogleSheetSupervisors(rows);
      setHasLoadedSheetSupervisors(true);
    } catch (err) {
      console.warn('Could not load Supervisor sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveSupervisorRecords(targetSheetUrl);
        if (Array.isArray(res.data)) {
          setGoogleSheetSupervisors(res.data);
          setHasLoadedSheetSupervisors(true);
        }
      } catch {
        // Keep existing state on error
      }
    } finally {
      setIsLoadingSheetSupervisors(false);
    }
  };

  const refreshTypeOfTappingsFromGoogleSheet = async () => {
    try {
      let rows: MasterEntityRecord[] = [];
      if (accessToken) {
        rows = await readTypeOfTappingsFromGoogleSheet(accessToken, spreadsheetId);
      } else {
        const res = await fetchLiveTypeOfTappingRecords(targetSheetUrl);
        rows = res.data || [];
      }
      setGoogleSheetTypeOfTappings(rows);
      setHasLoadedSheetTypeOfTappings(true);
    } catch (err) {
      console.warn('Could not load Type of Tapping sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveTypeOfTappingRecords(targetSheetUrl);
        if (Array.isArray(res.data)) {
          setGoogleSheetTypeOfTappings(res.data);
          setHasLoadedSheetTypeOfTappings(true);
        }
      } catch {
        // Keep existing state on error
      }
    }
  };

  const refreshOfficeStaffFromGoogleSheet = async () => {
    setIsLoadingOfficeStaff(true);
    setOfficeErrorMsg(null);
    const hydrateProfilesIfOfficeMissingColumn = async (loadedRows: StaffMemberRecord[]) => {
      if (loadedRows.length === 0 || loadedRows.some(r => r.allowedOffDays !== undefined)) {
        return;
      }
      try {
        const remoteAtt = accessToken
          ? await readAttendanceFromGoogleSheet(accessToken, spreadsheetId)
          : await fetchLiveAttendanceData(targetSheetUrl);
        const remoteProfiles = remoteAtt?.attendanceProfiles || {};
        const entries = Object.entries(remoteProfiles);
        if (entries.length === 0) return;

        const activeIds = new Set<string>(loadedRows.map(r => r.id));
        const activeNames = new Set<string>(
          loadedRows.map(r => normalizeEmployeeName(r.name)).filter(Boolean)
        );
        (store.staffDetails || []).forEach(s => {
          if (s.id) activeIds.add(s.id);
          const n = normalizeEmployeeName(s.name);
          if (n) activeNames.add(n);
        });
        const isKnown = (empId: string, empName?: string) =>
          activeIds.has(empId) || activeNames.has(normalizeEmployeeName(empName || ''));

        const nextProfiles = { ...(store.attendanceProfiles || {}) };
        let mutated = false;
        Object.keys(nextProfiles).forEach(empId => {
          if (!isKnown(empId, nextProfiles[empId]?.employeeName)) {
            delete nextProfiles[empId];
            mutated = true;
          }
        });
        entries.forEach(([empId, prof]) => {
          if (!isKnown(empId, prof?.employeeName)) return;
          const prev = nextProfiles[empId];
          if (!prev || (prof.updatedAt || '') > (prev.updatedAt || '')) {
            nextProfiles[empId] = prof;
            mutated = true;
          }
        });
        if (mutated) {
          onUpdateStore(
            {
              ...store,
              attendanceProfiles: nextProfiles
            },
            { skipAutoSync: true }
          );
        }
      } catch {
        // Non-blocking fallback
      }
    };

    try {
      if (accessToken) {
        const rows = await readOfficeStaffFromGoogleSheet(accessToken, spreadsheetId);
        setGoogleSheetOfficeStaff(rows);
        setHasLoadedOfficeStaff(true);
        setOfficeNeedsScriptUpdate(false);
        void hydrateProfilesIfOfficeMissingColumn(rows);
        return;
      }
      const res = await fetchLiveOfficeStaffRecords(targetSheetUrl);
      const loaded = res.data || [];
      setGoogleSheetOfficeStaff(loaded);
      setHasLoadedOfficeStaff(true);
      if (loaded.length > 0 && loaded.every(r => r.allowedOffDays === undefined)) {
        setOfficeNeedsScriptUpdate(true);
        void hydrateProfilesIfOfficeMissingColumn(loaded);
      } else if (loaded.some(r => r.allowedOffDays !== undefined)) {
        setOfficeNeedsScriptUpdate(false);
      }
    } catch (err) {
      console.warn('Could not load Office sheet from Google Sheet:', err);
      try {
        const res = await fetchLiveOfficeStaffRecords(targetSheetUrl);
        const loaded = res.data || [];
        setGoogleSheetOfficeStaff(loaded);
        setHasLoadedOfficeStaff(true);
        if (!accessToken && loaded.length > 0 && loaded.every(r => r.allowedOffDays === undefined)) {
          setOfficeNeedsScriptUpdate(true);
          void hydrateProfilesIfOfficeMissingColumn(loaded);
        }
      } catch {
        setOfficeErrorMsg('Unable to load Office page from Google Sheet right now.');
      }
    } finally {
      setIsLoadingOfficeStaff(false);
    }
  };

  // Merge authoritative Sheet4 records with any unsynced local-only advance entries
  const { allAdvances, localPendingAdvances } = useMemo(() => {
    const sheet4Ids = new Set(sheet4Advances.map(a => a.id));
    const remote = sheet4Advances.map(a => ({ ...a, source: 'sheet4' as const }));
    const localOnly = store.advances
      .filter(a => !sheet4Ids.has(a.id))
      .map(a => ({ ...a, source: 'local' as const }));
    return {
      allAdvances: [...localOnly, ...remote],
      localPendingAdvances: localOnly
    };
  }, [sheet4Advances, store.advances]);

  const normalizedMasters = useMemo(
    () => normalizeMasterDirectory(store.masters),
    [store.masters]
  );

  // Dynamic autocomplete options from all 4 sheets + Master Directory
  const {
    schemeOptions,
    stateOptions,
    districtOptions,
    sectorOptions,
    siteOptions,
    workerOptions,
    supervisorOptions,
    areaOptions,
    tappingOptions,
    typeOfTappingOptions,
    jobTypeOptions,
    materialOptions
  } = useMemo(() => {
    const schemes = new Set<string>(['ADOPTION', 'SUPERVISION', 'CROPSHARE']);
    const states = new Set<string>(['KERALA']);
    const districts = new Set<string>(['KOLLAM', 'THIRUVANANTHAPURAM', 'PATHANAMTHITA', 'KOTTAYAM']);
    const sectors = new Set<string>();
    const sites = new Set<string>();
    const workers = new Set<string>();
    const supervisors = new Set<string>();
    const areas = new Set<string>();
    const tappings = new Set<string>(['D2', 'D3', 'D4', 'DAILY']);
    const typeOfTappings = new Set<string>();
    const jobTypes = new Set<string>();
    const materials = new Set<string>();

    sheet1Records.forEach(r => {
      if (r.scheme) schemes.add(r.scheme.trim().toUpperCase());
      if (r.district) districts.add(r.district.trim().toUpperCase());
      if (r.tapping) tappings.add(r.tapping.trim().toUpperCase());
      if (r.siteBlock) sites.add(r.siteBlock.trim());
      if (r.tapper) workers.add(r.tapper.trim());
      if (r.supervisor) supervisors.add(r.supervisor.trim());
      if (r.area) areas.add(r.area.trim());
    });
    sheet2Records.forEach(p => {
      if (p.site) sites.add(p.site.trim());
    });
    sheet3Records.forEach(j => {
      if (j.site) sites.add(j.site.trim());
      if (j.worker) workers.add(j.worker.trim());
      if (j.jobType) jobTypes.add(j.jobType.trim());
      if (j.materialUsed) materials.add(j.materialUsed.trim());
    });
    allAdvances.forEach(a => {
      if (a.workerName) workers.add(a.workerName.trim());
      if (a.site) sites.add(a.site.trim());
    });

    normalizedMasters.scheme.forEach(m => m.name && schemes.add(m.name.trim()));
    normalizedMasters.state.forEach(m => m.name && states.add(m.name.trim()));
    normalizedMasters.district.forEach(m => m.name && districts.add(m.name.trim()));
    normalizedMasters.sector.forEach(m => m.name && sectors.add(m.name.trim()));
    normalizedMasters.area.forEach(m => m.name && areas.add(m.name.trim()));
    normalizedMasters.site.forEach(m => m.name && sites.add(m.name.trim()));
    normalizedMasters.tapper.forEach(m => m.name && workers.add(m.name.trim()));
    normalizedMasters.supervisor.forEach(m => m.name && supervisors.add(m.name.trim()));
    normalizedMasters.tapping.forEach(m => m.name && tappings.add(m.name.trim()));
    normalizedMasters.typeOfTapping.forEach(m => m.name && typeOfTappings.add(m.name.trim()));

    const sortAlpha = (s: Set<string>) => Array.from(s).filter(Boolean).sort((a, b) => a.localeCompare(b));
    return {
      schemeOptions: sortAlpha(schemes),
      stateOptions: sortAlpha(states),
      districtOptions: sortAlpha(districts),
      sectorOptions: sortAlpha(sectors),
      siteOptions: sortAlpha(sites),
      workerOptions: sortAlpha(workers),
      supervisorOptions: sortAlpha(supervisors),
      areaOptions: sortAlpha(areas),
      tappingOptions: sortAlpha(tappings),
      typeOfTappingOptions: sortAlpha(typeOfTappings),
      jobTypeOptions: sortAlpha(jobTypes),
      materialOptions: sortAlpha(materials)
    };
  }, [sheet1Records, sheet2Records, sheet3Records, allAdvances, normalizedMasters]);

  const areaDistrictOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords =
      hasLoadedSheetDistricts && googleSheetDistricts.length > 0
        ? googleSheetDistricts
        : normalizedMasters.district;
    sourceRecords.forEach(d => {
      if (d.name && d.name.trim()) set.add(d.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetDistricts, googleSheetDistricts, normalizedMasters.district]);

  const siteSchemeOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords =
      hasLoadedSheetSchemes && googleSheetSchemes.length > 0
        ? googleSheetSchemes
        : normalizedMasters.scheme;
    sourceRecords.forEach(s => {
      if (s.name && s.name.trim()) set.add(s.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetSchemes, googleSheetSchemes, normalizedMasters.scheme]);

  const siteTappingOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords =
      hasLoadedSheetTappings && googleSheetTappings.length > 0
        ? googleSheetTappings
        : normalizedMasters.tapping;
    sourceRecords.forEach(t => {
      if (t.name && t.name.trim()) set.add(t.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetTappings, googleSheetTappings, normalizedMasters.tapping]);

  const siteTapperOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords = hasLoadedSheetTappers
      ? googleSheetTappers
      : normalizedMasters.tapper;
    sourceRecords.forEach(t => {
      if (t.name && t.name.trim()) set.add(t.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetTappers, googleSheetTappers, normalizedMasters.tapper]);

  const advanceTapperOptions = siteTapperOptions;

  const advanceSiteOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords = hasLoadedSheetSites
      ? googleSheetSites
      : normalizedMasters.site;
    sourceRecords.forEach(s => {
      if (s.name && s.name.trim()) set.add(s.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetSites, googleSheetSites, normalizedMasters.site]);

  const reportWorkerOptions = useMemo(() => {
    const set = new Set<string>(advanceTapperOptions);
    workerOptions.forEach(w => set.add(w));
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [advanceTapperOptions, workerOptions]);

  const reportSiteOptions = useMemo(() => {
    const set = new Set<string>(advanceSiteOptions);
    siteOptions.forEach(s => set.add(s));
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [advanceSiteOptions, siteOptions]);

  const siteAreaOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords =
      hasLoadedSheetAreas && googleSheetAreas.length > 0
        ? googleSheetAreas
        : normalizedMasters.area;
    sourceRecords.forEach(a => {
      if (a.name && a.name.trim()) set.add(a.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetAreas, googleSheetAreas, normalizedMasters.area]);

  const siteSupervisorOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords =
      hasLoadedSheetSupervisors && googleSheetSupervisors.length > 0
        ? googleSheetSupervisors
        : normalizedMasters.supervisor;
    sourceRecords.forEach(s => {
      if (s.name && s.name.trim()) set.add(s.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetSupervisors, googleSheetSupervisors, normalizedMasters.supervisor]);

  const siteTypeOfTappingOptions = useMemo(() => {
    const set = new Set<string>();
    const sourceRecords =
      hasLoadedSheetTypeOfTappings && googleSheetTypeOfTappings.length > 0
        ? googleSheetTypeOfTappings
        : normalizedMasters.typeOfTapping;
    sourceRecords.forEach(t => {
      if (t.name && t.name.trim()) set.add(t.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hasLoadedSheetTypeOfTappings, googleSheetTypeOfTappings, normalizedMasters.typeOfTapping]);

  // =========================================================
  // 1. CREATE SUB-TAB STATE & HANDLERS
  // =========================================================
  const [createSheet, setCreateSheet] = useState<CreateTarget>('sheet1');

  useEffect(() => {
    if (createSheet === 'area' || createSheet === 'district' || createSheet === 'sector') {
      void refreshDistrictsFromGoogleSheet();
    }
    if (createSheet === 'site') {
      void refreshDistrictsFromGoogleSheet();
      void refreshSchemesFromGoogleSheet();
      void refreshTappingsFromGoogleSheet();
      void refreshTypeOfTappingsFromGoogleSheet();
      void refreshTappersFromGoogleSheet();
      void refreshAreasFromGoogleSheet();
      void refreshSupervisorsFromGoogleSheet();
      void (async () => {
        try {
          const remoteSites = accessToken
            ? await readSitesFromGoogleSheet(accessToken, spreadsheetId)
            : (await fetchLiveSiteRecords(targetSheetUrl)).data || [];
          setGoogleSheetSites(remoteSites);
          setHasLoadedSheetSites(true);
          const localSitesWithType = normalizedMasters.site.filter(s => Boolean(s.typeOfTapping?.trim()));
          if (localSitesWithType.length > 0 && remoteSites.length > 0) {
            const remoteById = new Map(remoteSites.map(r => [r.id, r]));
            const remoteByName = new Map(remoteSites.map(r => [r.name.trim().toLowerCase(), r]));
            const needsTypeBackfill = localSitesWithType.some(s => {
              const match = remoteById.get(s.id) || remoteByName.get(s.name.trim().toLowerCase());
              return match && !match.typeOfTapping?.trim();
            });
            if (needsTypeBackfill) {
              setCreateBannerTone('warn');
              setCreateBanner(
                'Some sites have "Type of Tapping" saved locally, but the "Site" page in Google Sheet is missing that column/value. Click "Sign in with Google & Save to Site Sheet" (or "Sync Site Page Now") to update the Google Sheet directly, or redeploy Updated Code.gs and click Re-Sync All.'
              );
            }
          }
        } catch {
          // ignore silent check errors
        }
      })();
    }
  }, [createSheet, accessToken, spreadsheetId]);

  useEffect(() => {
    void refreshTappersFromGoogleSheet();
    void refreshSitesFromGoogleSheet();
    void refreshOfficeStaffFromGoogleSheet();
  }, [accessToken, spreadsheetId]);

  useEffect(() => {
    if (subTab === 'advance' || subTab === 'report') {
      void refreshTappersFromGoogleSheet();
      void refreshSitesFromGoogleSheet();
    }
    if (subTab === 'staff') {
      void refreshOfficeStaffFromGoogleSheet();
    }
  }, [subTab]);
  const [createBanner, setCreateBanner] = useState<string | null>(null);
  const [createBannerTone, setCreateBannerTone] = useState<'success' | 'warn'>('success');
  const masterFormRef = useRef<HTMLFormElement | null>(null);
  const [editingMasterRecord, setEditingMasterRecord] = useState<MasterEntityRecord | null>(null);
  const [masterName, setMasterName] = useState<string>('');
  const [masterState, setMasterState] = useState<string>('');
  const [masterDistrict, setMasterDistrict] = useState<string>('');
  const [masterParent, setMasterParent] = useState<string>('');
  const [masterCodeOrPhone, setMasterCodeOrPhone] = useState<string>('');
  const [masterExtra, setMasterExtra] = useState<string>('');
  const [siteAddress, setSiteAddress] = useState<string>('');
  const [siteScheme, setSiteScheme] = useState<string>('');
  const [siteTapping, setSiteTapping] = useState<string>('');
  const [siteTypeOfTapping, setSiteTypeOfTapping] = useState<string>('');
  const [siteTapper, setSiteTapper] = useState<string>('');
  const [siteFirstDay, setSiteFirstDay] = useState<string>('');
  const [siteTrees, setSiteTrees] = useState<string>('');
  const [siteChargePerTree, setSiteChargePerTree] = useState<string>('');
  const [siteSupervisor, setSiteSupervisor] = useState<string>('');
  const [siteSector, setSiteSector] = useState<string>('');

  // Sheet 1 form state
  const [s1Date, setS1Date] = useState<string>(getTodayIso);
  const [s1Tapper, setS1Tapper] = useState<string>('');
  const [s1Site, setS1Site] = useState<string>('');
  const [s1Trees, setS1Trees] = useState<string>('300');
  const [s1Latex, setS1Latex] = useState<string>('15');
  const [s1Scrap, setS1Scrap] = useState<string>('0');
  const [s1Salary, setS1Salary] = useState<string>('600');
  const [s1Incentive, setS1Incentive] = useState<string>('0');
  const [s1Supervisor, setS1Supervisor] = useState<string>('SUBASH');
  const [s1Area, setS1Area] = useState<string>('');
  const [s1Tapping, setS1Tapping] = useState<string>('D3');
  const [s1Scheme, setS1Scheme] = useState<string>('ADOPTION');
  const [s1District, setS1District] = useState<string>('KOLLAM');
  const [s1Remark, setS1Remark] = useState<string>('');

  // Sheet 2 form state
  const [s2Date, setS2Date] = useState<string>(getTodayIso);
  const [s2Site, setS2Site] = useState<string>('');
  const [s2Barrels, setS2Barrels] = useState<string>('1');
  const [s2WetWeight, setS2WetWeight] = useState<string>('200');
  const [s2Drc, setS2Drc] = useState<string>('35');
  const [s2DryWeight, setS2DryWeight] = useState<string>('70');
  const [s2Rate, setS2Rate] = useState<string>('250');
  const [s2Amount, setS2Amount] = useState<string>('17500');
  const [s2AutoCalc, setS2AutoCalc] = useState<boolean>(true);

  // Sheet 3 form state
  const [s3Date, setS3Date] = useState<string>(getTodayIso);
  const [s3Site, setS3Site] = useState<string>('');
  const [s3Worker, setS3Worker] = useState<string>('');
  const [s3JobType, setS3JobType] = useState<string>('STIMULATION');
  const [s3UnitsDone, setS3UnitsDone] = useState<string>('250');
  const [s3LaborCost, setS3LaborCost] = useState<string>('350');
  const [s3MaterialUsed, setS3MaterialUsed] = useState<string>('');
  const [s3MaterialQty, setS3MaterialQty] = useState<string>('0');
  const [s3MaterialCost, setS3MaterialCost] = useState<string>('0');
  const [s3OtherExp, setS3OtherExp] = useState<string>('0');
  const [s3Status, setS3Status] = useState<'Completed' | 'In Progress' | 'Verified'>('Completed');
  const [s3Remarks, setS3Remarks] = useState<string>('');

  const recalcS2 = (wetStr: string, drcStr: string, rateStr: string, auto: boolean) => {
    if (!auto) return;
    const wet = parseFloat(wetStr) || 0;
    const drc = parseFloat(drcStr) || 0;
    const rate = parseFloat(rateStr) || 0;
    const dry = Math.round((wet * drc) / 100 * 100) / 100;
    const amt = Math.round(dry * rate * 100) / 100;
    setS2DryWeight(String(dry));
    setS2Amount(String(amt));
  };

  const appendAudit = (
    auditLog: DataEntryAuditItem[],
    item: Omit<DataEntryAuditItem, 'id' | 'timestamp'>
  ): DataEntryAuditItem[] => {
    const nextItem: DataEntryAuditItem = {
      ...item,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString()
    };
    return [nextItem, ...auditLog];
  };

  const handleCreateSheet1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!s1Tapper.trim() || !s1Site.trim() || !s1Date) return;
    const salary = parseFloat(s1Salary) || 0;
    const incentive = parseFloat(s1Incentive) || 0;
    const newRec: TappingRecord = {
      id: `custom-s1-${Date.now()}`,
      date: formatIsoToSheet1Date(s1Date),
      isoDate: s1Date,
      tapper: s1Tapper.trim(),
      siteBlock: s1Site.trim(),
      noOfTrees: parseInt(s1Trees, 10) || 0,
      latex: parseFloat(s1Latex) || 0,
      scrap: parseFloat(s1Scrap) || 0,
      salary,
      incentive,
      remark: s1Remark.trim(),
      supervisor: s1Supervisor.trim() || 'SUBASH',
      area: s1Area.trim(),
      tapping: s1Tapping.trim() || 'D3',
      scheme: s1Scheme.trim() || 'ADOPTION',
      district: s1District.trim() || 'KOLLAM'
    };

    const nextStore: DataEntryStore = {
      ...store,
      createdSheet1: [newRec, ...store.createdSheet1],
      auditLog: appendAudit(store.auditLog, {
        sheetType: 'sheet1',
        action: 'create',
        recordId: newRec.id,
        summary: `${newRec.tapper} · ${newRec.siteBlock} (${newRec.latex} Kg)`,
        amount: salary + incentive,
        isoDate: newRec.isoDate
      })
    };
    onUpdateStore(nextStore);
    setCreateBannerTone('success');
    setCreateBanner('DATA SAVED');
    setS1Tapper('');
    setS1Remark('');
  };

  const handleCreateSheet2 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!s2Site.trim() || !s2Date) return;
    const amount = parseFloat(s2Amount) || 0;
    const id = `custom-s2-${Date.now()}`;
    const newRec: PurchaseRecord = {
      id,
      rawId: `C-${store.createdSheet2.length + 1}`,
      date: formatIsoToDisplayDashDate(s2Date),
      isoDate: s2Date,
      site: s2Site.trim(),
      noOfBarrels: parseFloat(s2Barrels) || 0,
      wetWeight: parseFloat(s2WetWeight) || 0,
      drc: parseFloat(s2Drc) || 0,
      dryWeight: parseFloat(s2DryWeight) || 0,
      rate: parseFloat(s2Rate) || 0,
      amount
    };

    const nextStore: DataEntryStore = {
      ...store,
      createdSheet2: [newRec, ...store.createdSheet2],
      auditLog: appendAudit(store.auditLog, {
        sheetType: 'sheet2',
        action: 'create',
        recordId: newRec.id,
        summary: `${newRec.site} · ${newRec.noOfBarrels} Bbls (${newRec.dryWeight} Kg dry)`,
        amount,
        isoDate: newRec.isoDate
      })
    };
    onUpdateStore(nextStore);
    setCreateBannerTone('success');
    setCreateBanner('DATA SAVED');
    setS2Site('');
  };

  const handleCreateSheet3 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!s3Site.trim() || !s3Worker.trim() || !s3Date) return;
    const units = parseFloat(s3UnitsDone) || 0;
    const labor = parseFloat(s3LaborCost) || 0;
    const matCost = parseFloat(s3MaterialCost) || 0;
    const other = parseFloat(s3OtherExp) || 0;
    const total = Math.round((labor + matCost + other) * 100) / 100;
    const ratePerUnit = units > 0 ? Math.round((labor / units) * 100) / 100 : 0;
    const matQty = parseFloat(s3MaterialQty) || 0;
    const id = `custom-s3-${Date.now()}`;

    const newRec: JobWorkRecord = {
      id,
      rawId: `JW-${store.createdSheet3.length + 1}`,
      date: formatIsoToDisplayDashDate(s3Date),
      isoDate: s3Date,
      site: s3Site.trim(),
      jobType: s3JobType.trim() || 'Job Work',
      worker: s3Worker.trim(),
      materialUsed: s3MaterialUsed.trim(),
      materialQty: matQty,
      unitsDone: units,
      unitType: 'Trees',
      ratePerUnit,
      laborCost: labor,
      materialCost: matCost,
      otherExp: other,
      totalAmount: total,
      status: s3Status,
      remarks: s3Remarks.trim() || (s3MaterialUsed.trim() ? `Material: ${s3MaterialUsed.trim()}${matQty > 0 ? ` (${matQty})` : ''}` : '')
    };

    const nextStore: DataEntryStore = {
      ...store,
      createdSheet3: [newRec, ...store.createdSheet3],
      auditLog: appendAudit(store.auditLog, {
        sheetType: 'sheet3',
        action: 'create',
        recordId: newRec.id,
        summary: `${newRec.worker} · ${newRec.site} (${newRec.jobType})`,
        amount: total,
        isoDate: newRec.isoDate
      })
    };
    onUpdateStore(nextStore);
    setCreateBannerTone('success');
    setCreateBanner('DATA SAVED');
    setS3Worker('');
    setS3Remarks('');
  };

  const activeMasterConfig = useMemo(
    () => MASTER_CREATE_CONFIG.find(c => c.key === createSheet) || null,
    [createSheet]
  );

  const resetMasterFormFields = () => {
    setEditingMasterRecord(null);
    setMasterName('');
    setMasterState('');
    setMasterDistrict('');
    setMasterParent('');
    setMasterCodeOrPhone('');
    setMasterExtra('');
    setSiteAddress('');
    setSiteScheme('');
    setSiteTapping('');
    setSiteTypeOfTapping('');
    setSiteTapper('');
    setSiteFirstDay('');
    setSiteTrees('');
    setSiteChargePerTree('');
    setSiteSupervisor('');
    setSiteSector('');
  };

  const selectCreateTarget = (target: CreateTarget) => {
    setCreateSheet(target);
    setCreateBanner(null);
    setCreateBannerTone('success');
    resetMasterFormFields();
  };

  const handleEditMasterClick = (item: MasterEntityRecord) => {
    setEditingMasterRecord(item);
    setCreateBanner(null);
    setMasterName(item.name || '');

    if (item.category === 'site') {
      setSiteAddress(item.address || '');
      setMasterCodeOrPhone(item.codeOrPhone || '');
      setSiteScheme(item.scheme || '');
      setSiteTapping(item.tapping || '');
      setSiteTypeOfTapping(item.typeOfTapping || '');
      setSiteTapper(item.tapper || '');
      setSiteFirstDay(item.firstDayOfTapping || '');
      setSiteTrees(typeof item.trees === 'number' ? String(item.trees) : '');
      setSiteChargePerTree(
        typeof item.tappingChargePerTree === 'number' ? String(item.tappingChargePerTree) : ''
      );
      setSiteSupervisor(item.supervisor || '');
      setMasterState(item.stateName || '');
      setMasterDistrict(item.districtName || '');
      setSiteSector(item.sectorName || '');
      setMasterParent(item.parentName || '');
    } else {
      setMasterState(item.stateName || '');
      setMasterDistrict(item.districtName || '');
      setMasterParent(item.parentName || '');
      setMasterCodeOrPhone(item.codeOrPhone || '');
      setMasterExtra(item.extraInfo || '');
    }

    masterFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const executeUpdateMaster = async (
    category: MasterEntityType,
    updatedRecord: MasterEntityRecord,
    previousName?: string
  ) => {
    const existingList = normalizedMasters[category];
    const nextMasters = {
      ...normalizedMasters,
      [category]: existingList.map(item => (item.id === updatedRecord.id ? updatedRecord : item))
    };

    const storePromise = Promise.resolve(
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      )
    );

    if (category === 'district' && hasLoadedSheetDistricts) {
      setGoogleSheetDistricts(prev => prev.map(d => (d.id === updatedRecord.id ? updatedRecord : d)));
    } else if (category === 'scheme' && hasLoadedSheetSchemes) {
      setGoogleSheetSchemes(prev => prev.map(s => (s.id === updatedRecord.id ? updatedRecord : s)));
    } else if (category === 'tapping' && hasLoadedSheetTappings) {
      setGoogleSheetTappings(prev => prev.map(t => (t.id === updatedRecord.id ? updatedRecord : t)));
    } else if (category === 'tapper' && hasLoadedSheetTappers) {
      setGoogleSheetTappers(prev => prev.map(t => (t.id === updatedRecord.id ? updatedRecord : t)));
    } else if (category === 'area' && hasLoadedSheetAreas) {
      setGoogleSheetAreas(prev => prev.map(a => (a.id === updatedRecord.id ? updatedRecord : a)));
    } else if (category === 'supervisor' && hasLoadedSheetSupervisors) {
      setGoogleSheetSupervisors(prev => prev.map(s => (s.id === updatedRecord.id ? updatedRecord : s)));
    } else if (category === 'typeOfTapping' && hasLoadedSheetTypeOfTappings) {
      setGoogleSheetTypeOfTappings(prev => prev.map(t => (t.id === updatedRecord.id ? updatedRecord : t)));
    }

    resetMasterFormFields();

    const setBusy = (busy: boolean) => {
      if (category === 'supervisor') setIsSupervisorBusy(busy);
      else if (category === 'tapper') setIsTapperBusy(busy);
      else if (category === 'state') setIsStateBusy(busy);
      else if (category === 'scheme') setIsSchemeBusy(busy);
      else if (category === 'district') setIsDistrictBusy(busy);
      else if (category === 'sector') setIsSectorBusy(busy);
      else if (category === 'area') setIsAreaBusy(busy);
      else if (category === 'site') setIsSiteBusy(busy);
      else if (category === 'tapping') setIsTappingBusy(busy);
      else if (category === 'typeOfTapping') setIsTypeOfTappingBusy(busy);
    };

    const label = MASTER_CREATE_CONFIG.find(c => c.key === category)?.label || category;
    setBusy(true);
    try {
      if (accessToken) {
        const sheetPromise =
          category === 'supervisor' ? updateSupervisorInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'tapper' ? updateTapperInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'state' ? updateStateInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'scheme' ? updateSchemeInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'district' ? updateDistrictInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'sector' ? updateSectorInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'area' ? updateAreaInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'site' ? updateSiteInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'tapping' ? updateTappingInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : category === 'typeOfTapping' ? updateTypeOfTappingInGoogleSheet(accessToken, updatedRecord, previousName, spreadsheetId)
          : Promise.resolve();
        await Promise.all([storePromise, sheetPromise]);
        void markAppsScriptSyncedIds([updatedRecord.id]);

        setCreateBannerTone('success');
        setCreateBanner('DATA SAVED');
      } else {
        const [, scriptRes] = await Promise.all([
          storePromise,
          syncWithAppsScript({
            action: 'update',
            sheet: category,
            record: previousName && previousName !== updatedRecord.name
              ? { ...updatedRecord, previousName }
              : updatedRecord
          })
        ]);
        if (scriptRes.success) {
          if (
            category === 'site' &&
            updatedRecord.typeOfTapping &&
            scriptRes.data?.hasTypeOfTapping !== true
          ) {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Updated "${updatedRecord.name}" locally, but your deployed Apps Script does not include the "Type of Tapping" column for the Site sheet yet. Click "Sign in with Google & Save to Site Sheet" to write it directly, or copy Updated Code.gs in Live Google Sheet Sync and redeploy.`
            );
          } else {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          }
        } else {
          setCreateBannerTone('warn');
          setCreateBanner(
            `Updated "${updatedRecord.name}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save changes to the ${label} tab.`
          );
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Updated "${updatedRecord.name}" locally. Google Sheet error: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMasterConfig) return;
    const cleanName = masterName.trim();
    if (!cleanName) return;

    const category = activeMasterConfig.key;
    const isEditingCurrent = Boolean(editingMasterRecord && editingMasterRecord.category === category);
    const existingList = normalizedMasters[category];
    const duplicate = existingList.some(
      item =>
        (!isEditingCurrent || item.id !== editingMasterRecord?.id) &&
        item.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setCreateBannerTone('warn');
      setCreateBanner(`${activeMasterConfig.singular} "${cleanName}" already exists in master list.`);
      return;
    }

    const newRecord: MasterEntityRecord = activeMasterConfig.isSiteDetailedForm
      ? {
          id: isEditingCurrent && editingMasterRecord ? editingMasterRecord.id : `mst-${category}-${Date.now()}`,
          category,
          name: cleanName,
          address: siteAddress.trim() || undefined,
          codeOrPhone: masterCodeOrPhone.trim() || undefined,
          scheme: siteScheme.trim() || undefined,
          tapping: siteTapping.trim() || undefined,
          typeOfTapping: siteTypeOfTapping.trim() || undefined,
          tapper: siteTapper.trim() || undefined,
          firstDayOfTapping: siteFirstDay.trim() || undefined,
          trees: siteTrees.trim() !== '' && !Number.isNaN(Number(siteTrees)) ? Number(siteTrees) : undefined,
          tappingChargePerTree:
            siteChargePerTree.trim() !== '' && !Number.isNaN(Number(siteChargePerTree))
              ? Number(siteChargePerTree)
              : undefined,
          supervisor: siteSupervisor.trim() || undefined,
          stateName: masterState.trim() || undefined,
          districtName: masterDistrict.trim() || undefined,
          sectorName: siteSector.trim() || undefined,
          parentName: masterParent.trim() || undefined,
          createdAt:
            isEditingCurrent && editingMasterRecord?.createdAt
              ? editingMasterRecord.createdAt
              : new Date().toISOString()
        }
      : {
          id: isEditingCurrent && editingMasterRecord ? editingMasterRecord.id : `mst-${category}-${Date.now()}`,
          category,
          name: cleanName,
          stateName:
            activeMasterConfig.includeStateSelect
              ? masterState.trim() || undefined
              : undefined,
          districtName:
            activeMasterConfig.includeDistrictSelect
              ? masterDistrict.trim() || undefined
              : undefined,
          parentName:
            activeMasterConfig.nameOnly || activeMasterConfig.nameAndRemarksOnly
              ? undefined
              : (activeMasterConfig.parentNumericOnly
                  ? masterParent.replace(/\D/g, '')
                  : masterParent.trim()) || undefined,
          codeOrPhone:
            activeMasterConfig.nameOnly || activeMasterConfig.nameAndRemarksOnly || activeMasterConfig.hideCode
              ? undefined
              : masterCodeOrPhone.trim() || undefined,
          extraInfo: activeMasterConfig.nameOnly ? undefined : masterExtra.trim() || undefined,
          createdAt:
            isEditingCurrent && editingMasterRecord?.createdAt
              ? editingMasterRecord.createdAt
              : new Date().toISOString()
        };

    if (isEditingCurrent && editingMasterRecord) {
      setConfirmDialog({
        action: 'update_master',
        title: `Update ${activeMasterConfig.singular}`,
        description: `Save changes to "${newRecord.name}" in your local database and the "${activeMasterConfig.label}" page in Google Sheet?`,
        confirmLabel: 'Save Changes',
        tone: 'primary',
        masterUpdatePayload: {
          category,
          record: newRecord,
          previousName: editingMasterRecord.name
        }
      });
      return;
    }

    const nextMasters = {
      ...normalizedMasters,
      [category]: [newRecord, ...existingList]
    };

    const storePromise = Promise.resolve(
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      )
    );

    resetMasterFormFields();

    if (category === 'supervisor') {
      setIsSupervisorBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendSupervisorToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'supervisor',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Supervisor tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsSupervisorBusy(false);
      }
      return;
    }

    if (category === 'tapper') {
      setIsTapperBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendTapperToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'tapper',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Tapper tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsTapperBusy(false);
      }
      return;
    }

    if (category === 'state') {
      setIsStateBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendStateToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'state',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the State tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsStateBusy(false);
      }
      return;
    }

    if (category === 'scheme') {
      setIsSchemeBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendSchemeToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'scheme',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Scheme tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsSchemeBusy(false);
      }
      return;
    }

    if (category === 'district') {
      setIsDistrictBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendDistrictToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'district',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the District tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsDistrictBusy(false);
      }
      return;
    }

    if (category === 'sector') {
      setIsSectorBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendSectorToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'sector',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Sector tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsSectorBusy(false);
      }
      return;
    }

    if (category === 'area') {
      setIsAreaBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendAreaToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'area',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Area tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsAreaBusy(false);
      }
      return;
    }

    if (category === 'site') {
      setIsSiteBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendSiteToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'site',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            if (newRecord.typeOfTapping && scriptRes.data?.hasTypeOfTapping !== true) {
              setCreateBannerTone('warn');
              setCreateBanner(
                `Saved "${cleanName}" locally, but your deployed Apps Script does not include the "Type of Tapping" column for the Site sheet yet. Click "Sign in with Google & Save to Site Sheet" to write it directly, or copy Updated Code.gs in Live Google Sheet Sync and redeploy.`
              );
            } else {
              setCreateBannerTone('success');
              setCreateBanner('DATA SAVED');
            }
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Site tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsSiteBusy(false);
      }
      return;
    }

    if (category === 'tapping') {
      setIsTappingBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendTappingToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'tapping',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Tapping tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsTappingBusy(false);
      }
      return;
    }

    if (category === 'typeOfTapping') {
      setIsTypeOfTappingBusy(true);
      try {
        if (accessToken) {
          await Promise.all([storePromise, appendTypeOfTappingToGoogleSheet(accessToken, newRecord, spreadsheetId)]);
          void markAppsScriptSyncedIds([newRecord.id]);
          setCreateBannerTone('success');
          setCreateBanner('DATA SAVED');
        } else {
          const [, scriptRes] = await Promise.all([
            storePromise,
            syncWithAppsScript({
              action: 'append',
              sheet: 'typeOfTapping',
              record: newRecord
            })
          ]);
          if (scriptRes.success) {
            setCreateBannerTone('success');
            setCreateBanner('DATA SAVED');
          } else {
            setCreateBannerTone('warn');
            setCreateBanner(
              `Saved "${cleanName}" locally. Update Code.gs in Live Google Sheet Sync or sign in with Google to save to the Type of Tapping tab.`
            );
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        setCreateBannerTone('warn');
        setCreateBanner(`Saved "${cleanName}" locally. Google Sheet error: ${msg}`);
      } finally {
        setIsTypeOfTappingBusy(false);
      }
      return;
    }

    setCreateBannerTone('success');
    setCreateBanner('DATA SAVED');
  };

  const executeDeleteSupervisor = async (item: MasterEntityRecord) => {
    setIsSupervisorBusy(true);
    try {
      if (accessToken) {
        await deleteSupervisorFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'supervisor',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        supervisor: normalizedMasters.supervisor.filter(s => s.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBanner(`Deleted Supervisor "${item.name}".`);
    } finally {
      setIsSupervisorBusy(false);
    }
  };

  const executeSyncSupervisorsToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsSupervisorBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncSupervisorsToGoogleSheet(
        token,
        normalizedMasters.supervisor,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.supervisor.filter(
        s => !localIds.has(s.id) && !localNames.has(s.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            supervisor: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Supervisor page: ${msg}`);
    } finally {
      setIsSupervisorBusy(false);
    }
  };

  const handleSupervisorPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.supervisor.length > 0) {
      setConfirmDialog({
        action: 'sync_supervisors',
        title: 'Sync Supervisors to Google Sheet',
        description: `Create/open the "Supervisor" page in your Google Sheet and sync ${normalizedMasters.supervisor.length} local supervisor record(s)?`,
        confirmLabel: 'Sync to Supervisor Page',
        tone: 'primary'
      });
    } else {
      await executeSyncSupervisorsToGoogleSheet(token);
    }
  };

  const executeDeleteTapper = async (item: MasterEntityRecord) => {
    setIsTapperBusy(true);
    try {
      if (accessToken) {
        await deleteTapperFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'tapper',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        tapper: normalizedMasters.tapper.filter(t => t.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Tapper "${item.name}".`);
    } finally {
      setIsTapperBusy(false);
    }
  };

  const executeSyncTappersToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsTapperBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncTappersToGoogleSheet(
        token,
        normalizedMasters.tapper,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.tapper.filter(
        t => !localIds.has(t.id) && !localNames.has(t.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            tapper: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Tapper page: ${msg}`);
    } finally {
      setIsTapperBusy(false);
    }
  };

  const handleTapperPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.tapper.length > 0) {
      setConfirmDialog({
        action: 'sync_tappers',
        title: 'Sync Tappers to Google Sheet',
        description: `Create/open the "Tapper" page in your Google Sheet and sync ${normalizedMasters.tapper.length} local tapper record(s)?`,
        confirmLabel: 'Sync to Tapper Page',
        tone: 'primary'
      });
    } else {
      await executeSyncTappersToGoogleSheet(token);
    }
  };

  const executeDeleteState = async (item: MasterEntityRecord) => {
    setIsStateBusy(true);
    try {
      if (accessToken) {
        await deleteStateFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'state',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        state: normalizedMasters.state.filter(s => s.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted State "${item.name}".`);
    } finally {
      setIsStateBusy(false);
    }
  };

  const executeSyncStatesToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsStateBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncStatesToGoogleSheet(
        token,
        normalizedMasters.state,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.state.filter(
        s => !localIds.has(s.id) && !localNames.has(s.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            state: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync State page: ${msg}`);
    } finally {
      setIsStateBusy(false);
    }
  };

  const handleStatePageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.state.length > 0) {
      setConfirmDialog({
        action: 'sync_states',
        title: 'Sync States to Google Sheet',
        description: `Create/open the "State" page in your Google Sheet and sync ${normalizedMasters.state.length} local state record(s)?`,
        confirmLabel: 'Sync to State Page',
        tone: 'primary'
      });
    } else {
      await executeSyncStatesToGoogleSheet(token);
    }
  };

  const executeDeleteScheme = async (item: MasterEntityRecord) => {
    setIsSchemeBusy(true);
    try {
      if (accessToken) {
        await deleteSchemeFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'scheme',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        scheme: normalizedMasters.scheme.filter(s => s.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Scheme "${item.name}".`);
    } finally {
      setIsSchemeBusy(false);
    }
  };

  const executeSyncSchemesToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsSchemeBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncSchemesToGoogleSheet(
        token,
        normalizedMasters.scheme,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.scheme.filter(
        s => !localIds.has(s.id) && !localNames.has(s.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            scheme: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Scheme page: ${msg}`);
    } finally {
      setIsSchemeBusy(false);
    }
  };

  const handleSchemePageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.scheme.length > 0) {
      setConfirmDialog({
        action: 'sync_schemes',
        title: 'Sync Schemes to Google Sheet',
        description: `Create/open the "Scheme" page in your Google Sheet and sync ${normalizedMasters.scheme.length} local scheme record(s)?`,
        confirmLabel: 'Sync to Scheme Page',
        tone: 'primary'
      });
    } else {
      await executeSyncSchemesToGoogleSheet(token);
    }
  };

  const executeDeleteDistrict = async (item: MasterEntityRecord) => {
    setIsDistrictBusy(true);
    try {
      if (accessToken) {
        await deleteDistrictFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'district',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        district: normalizedMasters.district.filter(d => d.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted District "${item.name}".`);
    } finally {
      setIsDistrictBusy(false);
    }
  };

  const executeSyncDistrictsToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsDistrictBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncDistrictsToGoogleSheet(
        token,
        normalizedMasters.district,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.district.filter(
        d => !localIds.has(d.id) && !localNames.has(d.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            district: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync District page: ${msg}`);
    } finally {
      setIsDistrictBusy(false);
    }
  };

  const handleDistrictPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.district.length > 0) {
      setConfirmDialog({
        action: 'sync_districts',
        title: 'Sync Districts to Google Sheet',
        description: `Create/open the "District" page in your Google Sheet and sync ${normalizedMasters.district.length} local district record(s)?`,
        confirmLabel: 'Sync to District Page',
        tone: 'primary'
      });
    } else {
      await executeSyncDistrictsToGoogleSheet(token);
    }
  };

  const executeDeleteSector = async (item: MasterEntityRecord) => {
    setIsSectorBusy(true);
    try {
      if (accessToken) {
        await deleteSectorFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'sector',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        sector: normalizedMasters.sector.filter(s => s.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Sector "${item.name}".`);
    } finally {
      setIsSectorBusy(false);
    }
  };

  const executeSyncSectorsToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsSectorBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncSectorsToGoogleSheet(
        token,
        normalizedMasters.sector,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.sector.filter(
        s => !localIds.has(s.id) && !localNames.has(s.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            sector: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Sector page: ${msg}`);
    } finally {
      setIsSectorBusy(false);
    }
  };

  const handleSectorPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.sector.length > 0) {
      setConfirmDialog({
        action: 'sync_sectors',
        title: 'Sync Sectors to Google Sheet',
        description: `Create/open the "Sector" page in your Google Sheet and sync ${normalizedMasters.sector.length} local sector record(s)?`,
        confirmLabel: 'Sync to Sector Page',
        tone: 'primary'
      });
    } else {
      await executeSyncSectorsToGoogleSheet(token);
    }
  };

  const executeDeleteArea = async (item: MasterEntityRecord) => {
    setIsAreaBusy(true);
    try {
      if (accessToken) {
        await deleteAreaFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'area',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        area: normalizedMasters.area.filter(a => a.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Area "${item.name}".`);
    } finally {
      setIsAreaBusy(false);
    }
  };

  const executeSyncAreasToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsAreaBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncAreasToGoogleSheet(
        token,
        normalizedMasters.area,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.area.filter(
        a => !localIds.has(a.id) && !localNames.has(a.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            area: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Area page: ${msg}`);
    } finally {
      setIsAreaBusy(false);
    }
  };

  const handleAreaPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.area.length > 0) {
      setConfirmDialog({
        action: 'sync_areas',
        title: 'Sync Areas to Google Sheet',
        description: `Create/open the "Area" page in your Google Sheet and sync ${normalizedMasters.area.length} local area record(s)?`,
        confirmLabel: 'Sync to Area Page',
        tone: 'primary'
      });
    } else {
      await executeSyncAreasToGoogleSheet(token);
    }
  };

  const executeDeleteTapping = async (item: MasterEntityRecord) => {
    setIsTappingBusy(true);
    try {
      if (accessToken) {
        await deleteTappingFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'tapping',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        tapping: normalizedMasters.tapping.filter(t => t.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Tapping "${item.name}".`);
    } finally {
      setIsTappingBusy(false);
    }
  };

  const executeSyncTappingsToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsTappingBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncTappingsToGoogleSheet(
        token,
        normalizedMasters.tapping,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.tapping.filter(
        t => !localIds.has(t.id) && !localNames.has(t.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            tapping: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Tapping page: ${msg}`);
    } finally {
      setIsTappingBusy(false);
    }
  };

  const handleTappingPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.tapping.length > 0) {
      setConfirmDialog({
        action: 'sync_tappings',
        title: 'Sync Tappings to Google Sheet',
        description: `Create/open the "Tapping" page in your Google Sheet and sync ${normalizedMasters.tapping.length} local tapping record(s)?`,
        confirmLabel: 'Sync to Tapping Page',
        tone: 'primary'
      });
    } else {
      await executeSyncTappingsToGoogleSheet(token);
    }
  };

  const executeDeleteTypeOfTapping = async (item: MasterEntityRecord) => {
    setIsTypeOfTappingBusy(true);
    try {
      if (accessToken) {
        await deleteTypeOfTappingFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'typeOfTapping',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        typeOfTapping: normalizedMasters.typeOfTapping.filter(t => t.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Type of Tapping "${item.name}".`);
    } finally {
      setIsTypeOfTappingBusy(false);
    }
  };

  const executeSyncTypeOfTappingsToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsTypeOfTappingBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncTypeOfTappingsToGoogleSheet(
        token,
        normalizedMasters.typeOfTapping,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localIds = new Set(allRecords.map(r => r.id));
      const localNames = new Set(allRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.typeOfTapping.filter(
        t => !localIds.has(t.id) && !localNames.has(t.name.trim().toLowerCase())
      );
      const merged = [...allRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            typeOfTapping: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Type of Tapping page: ${msg}`);
    } finally {
      setIsTypeOfTappingBusy(false);
    }
  };

  const handleTypeOfTappingPageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.typeOfTapping.length > 0) {
      setConfirmDialog({
        action: 'sync_type_of_tappings',
        title: 'Sync Type of Tapping to Google Sheet',
        description: `Create/open the "Type of Tapping" page in your Google Sheet and sync ${normalizedMasters.typeOfTapping.length} local Type of Tapping record(s)?`,
        confirmLabel: 'Sync to Type of Tapping Page',
        tone: 'primary'
      });
    } else {
      await executeSyncTypeOfTappingsToGoogleSheet(token);
    }
  };

  const executeDeleteSite = async (item: MasterEntityRecord) => {
    setIsSiteBusy(true);
    try {
      if (accessToken) {
        await deleteSiteFromGoogleSheet(accessToken, item.id, item.name, spreadsheetId).catch(() => false);
      } else {
        await syncWithAppsScript({
          action: 'delete',
          sheet: 'site',
          id: item.id
        }).catch(() => {});
      }
      const nextMasters = {
        ...normalizedMasters,
        site: normalizedMasters.site.filter(s => s.id !== item.id)
      };
      onUpdateStore(
        {
          ...store,
          masters: nextMasters
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(`Deleted Site "${item.name}".`);
    } finally {
      setIsSiteBusy(false);
    }
  };

  const executeSyncSitesToGoogleSheet = async (tokenOverride?: string) => {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setIsSiteBusy(true);
    try {
      const { pushedCount, allRecords, sheetTitle } = await syncSitesToGoogleSheet(
        token,
        normalizedMasters.site,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      const localById = new Map(normalizedMasters.site.map(s => [s.id, s]));
      const localByName = new Map(normalizedMasters.site.map(s => [s.name.trim().toLowerCase(), s]));
      const enrichedRecords = allRecords.map(r => {
        const localRec = localById.get(r.id) || localByName.get(r.name.trim().toLowerCase());
        if (localRec && !r.typeOfTapping && localRec.typeOfTapping) {
          return { ...r, typeOfTapping: localRec.typeOfTapping };
        }
        return r;
      });
      const localIds = new Set(enrichedRecords.map(r => r.id));
      const localNames = new Set(enrichedRecords.map(r => r.name.trim().toLowerCase()));
      const remainingLocal = normalizedMasters.site.filter(
        s => !localIds.has(s.id) && !localNames.has(s.name.trim().toLowerCase())
      );
      const merged = [...enrichedRecords, ...remainingLocal];
      onUpdateStore(
        {
          ...store,
          masters: {
            ...normalizedMasters,
            site: merged
          }
        },
        { skipAutoSync: true }
      );
      setCreateBannerTone('success');
      setCreateBanner(
        `Synced with "${sheetTitle}" page in Google Sheet (${pushedCount} updated/added, ${allRecords.length} total rows in sheet).`
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearCachedAccessToken();
        setAccessToken(null);
      }
      setCreateBannerTone('warn');
      setCreateBanner(`Could not sync Site page: ${msg}`);
    } finally {
      setIsSiteBusy(false);
    }
  };

  const handleSitePageSyncClick = async () => {
    let token = accessToken;
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setAccessToken(token);
      } catch (err: any) {
        setCreateBanner(err?.message || 'Google sign-in was cancelled or blocked.');
        return;
      }
    }

    if (normalizedMasters.site.length > 0) {
      setConfirmDialog({
        action: 'sync_sites',
        title: 'Sync Sites to Google Sheet',
        description: `Create/open the "Site" page in your Google Sheet and sync ${normalizedMasters.site.length} local site record(s)?`,
        confirmLabel: 'Sync to Site Page',
        tone: 'primary'
      });
    } else {
      await executeSyncSitesToGoogleSheet(token);
    }
  };

  const handleDeleteMaster = (category: MasterEntityType, item: MasterEntityRecord) => {
    if (category === 'supervisor') {
      setConfirmDialog({
        action: 'delete_supervisor',
        title: 'Delete Supervisor',
        description: `Delete supervisor "${item.name}" from local records and the Supervisor page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        supervisorRecord: item
      });
      return;
    }

    if (category === 'tapper') {
      setConfirmDialog({
        action: 'delete_tapper',
        title: 'Delete Tapper',
        description: `Delete tapper "${item.name}" from local records and the Tapper page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        tapperRecord: item
      });
      return;
    }

    if (category === 'state') {
      setConfirmDialog({
        action: 'delete_state',
        title: 'Delete State',
        description: `Delete state "${item.name}" from local records and the State page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        stateRecord: item
      });
      return;
    }

    if (category === 'scheme') {
      setConfirmDialog({
        action: 'delete_scheme',
        title: 'Delete Scheme',
        description: `Delete scheme "${item.name}" from local records and the Scheme page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        schemeRecord: item
      });
      return;
    }

    if (category === 'district') {
      setConfirmDialog({
        action: 'delete_district',
        title: 'Delete District',
        description: `Delete district "${item.name}" from local records and the District page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        districtRecord: item
      });
      return;
    }

    if (category === 'sector') {
      setConfirmDialog({
        action: 'delete_sector',
        title: 'Delete Sector',
        description: `Delete sector "${item.name}" from local records and the Sector page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        sectorRecord: item
      });
      return;
    }

    if (category === 'area') {
      setConfirmDialog({
        action: 'delete_area',
        title: 'Delete Area',
        description: `Delete area "${item.name}" from local records and the Area page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        areaRecord: item
      });
      return;
    }

    if (category === 'site') {
      setConfirmDialog({
        action: 'delete_site',
        title: 'Delete Site',
        description: `Delete site "${item.name}" from local records and the Site page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        siteRecord: item
      });
      return;
    }

    if (category === 'tapping') {
      setConfirmDialog({
        action: 'delete_tapping',
        title: 'Delete Tapping',
        description: `Delete tapping "${item.name}" from local records and the Tapping page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        tappingRecord: item
      });
      return;
    }

    if (category === 'typeOfTapping') {
      setConfirmDialog({
        action: 'delete_type_of_tapping',
        title: 'Delete Type of Tapping',
        description: `Delete Type of Tapping "${item.name}" from local records and the Type of Tapping page in Google Sheet?`,
        confirmLabel: 'Confirm Delete',
        tone: 'danger',
        typeOfTappingRecord: item
      });
      return;
    }
  };

  // =========================================================
  // 2. EDIT SUB-TAB STATE & HANDLERS
  // =========================================================
  const [editSheet, setEditSheet] = useState<TargetSheet>('sheet1');
  const [editSearch, setEditSearch] = useState<string>('');
  const [editSiteFilter, setEditSiteFilter] = useState<string>('ALL');
  const [showModifiedOnly, setShowModifiedOnly] = useState<boolean>(false);
  const [editPage, setEditPage] = useState<number>(1);
  const editPageSize = 25;

  const [editingSheet1, setEditingSheet1] = useState<TappingRecord | null>(null);
  const [editingSheet2, setEditingSheet2] = useState<PurchaseRecord | null>(null);
  const [editingSheet3, setEditingSheet3] = useState<JobWorkRecord | null>(null);

  const createdS1Ids = useMemo(() => new Set(store.createdSheet1.map(r => r.id)), [store.createdSheet1]);
  const createdS2Ids = useMemo(() => new Set(store.createdSheet2.map(r => r.id)), [store.createdSheet2]);
  const createdS3Ids = useMemo(() => new Set(store.createdSheet3.map(r => r.id)), [store.createdSheet3]);

  const filteredEditRows = useMemo(() => {
    const q = editSearch.trim().toLowerCase();
    const byNewest = <T extends { id: string; isoDate?: string }>(createdIds: Set<string>, rows: T[]): T[] => {
      return [...rows].sort((a, b) => {
        const aCreated = createdIds.has(a.id) ? 1 : 0;
        const bCreated = createdIds.has(b.id) ? 1 : 0;
        if (aCreated !== bCreated) return bCreated - aCreated;
        return (b.isoDate || '').localeCompare(a.isoDate || '');
      });
    };

    if (editSheet === 'sheet1') {
      const matched = sheet1Records.filter(r => {
        if (editSiteFilter !== 'ALL' && r.siteBlock.trim().toUpperCase() !== editSiteFilter.toUpperCase()) return false;
        if (showModifiedOnly && !createdS1Ids.has(r.id) && !store.editedSheet1[r.id]) return false;
        if (q) {
          return (
            r.tapper.toLowerCase().includes(q) ||
            r.siteBlock.toLowerCase().includes(q) ||
            r.date.toLowerCase().includes(q) ||
            r.isoDate.includes(q) ||
            (r.remark || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
      return byNewest(createdS1Ids, matched);
    }
    if (editSheet === 'sheet2') {
      const matched = sheet2Records.filter(p => {
        if (editSiteFilter !== 'ALL' && p.site.trim().toUpperCase() !== editSiteFilter.toUpperCase()) return false;
        if (showModifiedOnly && !createdS2Ids.has(p.id) && !store.editedSheet2[p.id]) return false;
        if (q) {
          return (
            p.site.toLowerCase().includes(q) ||
            p.date.toLowerCase().includes(q) ||
            p.isoDate.includes(q)
          );
        }
        return true;
      });
      return byNewest(createdS2Ids, matched);
    }
    const matched = sheet3Records.filter(j => {
      if (editSiteFilter !== 'ALL' && j.site.trim().toUpperCase() !== editSiteFilter.toUpperCase()) return false;
      if (showModifiedOnly && !createdS3Ids.has(j.id) && !store.editedSheet3[j.id]) return false;
      if (q) {
        return (
          j.site.toLowerCase().includes(q) ||
          j.worker.toLowerCase().includes(q) ||
          j.jobType.toLowerCase().includes(q) ||
          j.date.toLowerCase().includes(q) ||
          j.isoDate.includes(q)
        );
      }
      return true;
    });
    return byNewest(createdS3Ids, matched);
  }, [
    editSheet,
    editSearch,
    editSiteFilter,
    showModifiedOnly,
    sheet1Records,
    sheet2Records,
    sheet3Records,
    createdS1Ids,
    createdS2Ids,
    createdS3Ids,
    store.editedSheet1,
    store.editedSheet2,
    store.editedSheet3
  ]);

  const totalEditPages = Math.max(1, Math.ceil(filteredEditRows.length / editPageSize));
  const safeEditPage = Math.min(editPage, totalEditPages);
  const paginatedEditRows = filteredEditRows.slice((safeEditPage - 1) * editPageSize, safeEditPage * editPageSize);

  const handleSaveEditSheet1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSheet1) return;
    const updated: TappingRecord = {
      ...editingSheet1,
      date: formatIsoToSheet1Date(editingSheet1.isoDate)
    };
    const nextCreated = createdS1Ids.has(updated.id)
      ? store.createdSheet1.map(r => (r.id === updated.id ? updated : r))
      : store.createdSheet1;
    const nextEdited = createdS1Ids.has(updated.id)
      ? store.editedSheet1
      : { ...store.editedSheet1, [updated.id]: updated };

    onUpdateStore({
      ...store,
      createdSheet1: nextCreated,
      editedSheet1: nextEdited,
      auditLog: appendAudit(store.auditLog, {
        sheetType: 'sheet1',
        action: 'edit',
        recordId: updated.id,
        summary: `${updated.tapper} · ${updated.siteBlock} (${updated.latex} Kg)`,
        amount: (updated.salary || 0) + (updated.incentive || 0),
        isoDate: updated.isoDate
      })
    });
    setEditingSheet1(null);
  };

  const handleSaveEditSheet2 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSheet2) return;
    const updated: PurchaseRecord = {
      ...editingSheet2,
      date: formatIsoToDisplayDashDate(editingSheet2.isoDate)
    };
    const nextCreated = createdS2Ids.has(updated.id)
      ? store.createdSheet2.map(r => (r.id === updated.id ? updated : r))
      : store.createdSheet2;
    const nextEdited = createdS2Ids.has(updated.id)
      ? store.editedSheet2
      : { ...store.editedSheet2, [updated.id]: updated };

    onUpdateStore({
      ...store,
      createdSheet2: nextCreated,
      editedSheet2: nextEdited,
      auditLog: appendAudit(store.auditLog, {
        sheetType: 'sheet2',
        action: 'edit',
        recordId: updated.id,
        summary: `${updated.site} · ${updated.noOfBarrels} Bbls (${updated.dryWeight} Kg dry)`,
        amount: updated.amount || 0,
        isoDate: updated.isoDate
      })
    });
    setEditingSheet2(null);
  };

  const handleSaveEditSheet3 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSheet3) return;
    const total = Math.round(((editingSheet3.laborCost || 0) + (editingSheet3.materialCost || 0) + (editingSheet3.otherExp || 0)) * 100) / 100;
    const updated: JobWorkRecord = {
      ...editingSheet3,
      date: formatIsoToDisplayDashDate(editingSheet3.isoDate),
      totalAmount: editingSheet3.totalAmount || total,
      ratePerUnit: editingSheet3.unitsDone > 0 ? Math.round((editingSheet3.laborCost / editingSheet3.unitsDone) * 100) / 100 : 0
    };
    const nextCreated = createdS3Ids.has(updated.id)
      ? store.createdSheet3.map(r => (r.id === updated.id ? updated : r))
      : store.createdSheet3;
    const nextEdited = createdS3Ids.has(updated.id)
      ? store.editedSheet3
      : { ...store.editedSheet3, [updated.id]: updated };

    onUpdateStore({
      ...store,
      createdSheet3: nextCreated,
      editedSheet3: nextEdited,
      auditLog: appendAudit(store.auditLog, {
        sheetType: 'sheet3',
        action: 'edit',
        recordId: updated.id,
        summary: `${updated.worker} · ${updated.site} (${updated.jobType})`,
        amount: updated.totalAmount || 0,
        isoDate: updated.isoDate
      })
    });
    setEditingSheet3(null);
  };

  const handleDeleteOrRevert = (sheet: TargetSheet, id: string, label: string, isoDate: string, amount: number) => {
    if (sheet === 'sheet1') {
      if (createdS1Ids.has(id)) {
        onUpdateStore({
          ...store,
          createdSheet1: store.createdSheet1.filter(r => r.id !== id),
          auditLog: appendAudit(store.auditLog, { sheetType: 'sheet1', action: 'delete', recordId: id, summary: label, amount, isoDate })
        });
      } else if (store.editedSheet1[id]) {
        const nextEdited = { ...store.editedSheet1 };
        delete nextEdited[id];
        onUpdateStore({ ...store, editedSheet1: nextEdited });
      } else {
        onUpdateStore({
          ...store,
          deletedSheet1Ids: [...store.deletedSheet1Ids, id],
          auditLog: appendAudit(store.auditLog, { sheetType: 'sheet1', action: 'delete', recordId: id, summary: label, amount, isoDate })
        });
      }
      return;
    }

    if (sheet === 'sheet2') {
      if (createdS2Ids.has(id)) {
        onUpdateStore({
          ...store,
          createdSheet2: store.createdSheet2.filter(r => r.id !== id),
          auditLog: appendAudit(store.auditLog, { sheetType: 'sheet2', action: 'delete', recordId: id, summary: label, amount, isoDate })
        });
      } else if (store.editedSheet2[id]) {
        const nextEdited = { ...store.editedSheet2 };
        delete nextEdited[id];
        onUpdateStore({ ...store, editedSheet2: nextEdited });
      } else {
        onUpdateStore({
          ...store,
          deletedSheet2Ids: [...store.deletedSheet2Ids, id],
          auditLog: appendAudit(store.auditLog, { sheetType: 'sheet2', action: 'delete', recordId: id, summary: label, amount, isoDate })
        });
      }
      return;
    }

    if (createdS3Ids.has(id)) {
      onUpdateStore({
        ...store,
        createdSheet3: store.createdSheet3.filter(r => r.id !== id),
        auditLog: appendAudit(store.auditLog, { sheetType: 'sheet3', action: 'delete', recordId: id, summary: label, amount, isoDate })
      });
    } else if (store.editedSheet3[id]) {
      const nextEdited = { ...store.editedSheet3 };
      delete nextEdited[id];
      onUpdateStore({ ...store, editedSheet3: nextEdited });
    } else {
      onUpdateStore({
        ...store,
        deletedSheet3Ids: [...store.deletedSheet3Ids, id],
        auditLog: appendAudit(store.auditLog, { sheetType: 'sheet3', action: 'delete', recordId: id, summary: label, amount, isoDate })
      });
    }
  };

  // =========================================================
  // 3. ADVANCE SUB-TAB STATE & HANDLERS (SHEET 4 INTEGRATED)
  // =========================================================
  const [advDate, setAdvDate] = useState<string>(getTodayIso);
  const [advWorker, setAdvWorker] = useState<string>('');
  const [advSite, setAdvSite] = useState<string>('');
  const [advType, setAdvType] = useState<'advance' | 'repayment'>('advance');
  const [advAmount, setAdvAmount] = useState<string>('');
  const [advMode, setAdvMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Salary Deduction'>('Cash');
  const [advNote, setAdvNote] = useState<string>('');
  const [editingAdvanceId, setEditingAdvanceId] = useState<string | null>(null);
  const [editingAdvanceSource, setEditingAdvanceSource] = useState<'sheet4' | 'attendance' | 'local' | null>(null);
  const [advSearch, setAdvSearch] = useState<string>('');
  const [advTypeFilter, setAdvTypeFilter] = useState<'ALL' | 'advance' | 'repayment'>('ALL');

  const handleSheet4AuthError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (msg.includes('401') || lower.includes('unauthenticated') || lower.includes('invalid credentials')) {
      clearCachedAccessToken();
      setAccessToken(null);
      setSheet4ErrorMsg('Google session expired. Entry will sync automatically via Apps Script webhook.');
    } else if (msg.includes('403') || lower.includes('permission') || lower.includes('caller does not have permission')) {
      setSheet4ErrorMsg('Permission denied by Google Sheets (403). Verify spreadsheet sharing or Apps Script deployment access.');
    } else {
      setSheet4ErrorMsg(msg);
    }
  };

  const clearAdvanceForm = () => {
    setEditingAdvanceId(null);
    setEditingAdvanceSource(null);
    setAdvWorker('');
    setAdvSite('');
    setAdvAmount('');
    setAdvNote('');
    setAdvType('advance');
    setAdvMode('Cash');
  };

  const executeUpdateInSheet4 = async (updatedRecord: AdvanceRecord) => {
    setIsSheet4Busy(true);
    setSheet4ErrorMsg(null);
    setSheet4StatusMsg(null);
    try {
      if (accessToken) {
        await updateAdvanceInSheet4(accessToken, updatedRecord, spreadsheetId);
      } else {
        const scriptRes = await syncWithAppsScript({
          action: 'update',
          sheet: 'sheet4',
          record: updatedRecord
        });
        if (!scriptRes.success) {
          setSheet4ErrorMsg(
            scriptRes.accessDenied
              ? 'Apps Script returned 403 Access Denied. Set "Who has access" to "Anyone" in Google Apps Script to update Sheet4.'
              : scriptRes.message
          );
          return;
        }
      }

      const existsInRemote = sheet4Advances.some(a => a.id === updatedRecord.id);
      const nextRemote = existsInRemote
        ? sheet4Advances.map(a => (a.id === updatedRecord.id ? { ...updatedRecord, source: 'sheet4' as const } : a))
        : [{ ...updatedRecord, source: 'sheet4' as const }, ...sheet4Advances];
      onUpdateSheet4Advances(nextRemote);
      if (store.advances.some(a => a.id === updatedRecord.id)) {
        onUpdateStore(
          {
            ...store,
            advances: store.advances.filter(a => a.id !== updatedRecord.id)
          },
          { skipAutoSync: true }
        );
      }
      setSheet4StatusMsg(`Updated ${updatedRecord.workerName} entry in Sheet4.`);
      clearAdvanceForm();
    } catch (err) {
      handleSheet4AuthError(err);
    } finally {
      setIsSheet4Busy(false);
    }
  };

  const executeDeleteInSheet4 = async (target: AdvanceRecord) => {
    setIsSheet4Busy(true);
    setSheet4ErrorMsg(null);
    setSheet4StatusMsg(null);
    try {
      const isRemote = target.source === 'sheet4' || sheet4Advances.some(a => a.id === target.id);
      if (isRemote) {
        if (accessToken) {
          await deleteAdvanceFromSheet4(accessToken, target.id, spreadsheetId);
        } else {
          const scriptRes = await syncWithAppsScript({
            action: 'delete',
            sheet: 'sheet4',
            id: target.id
          });
          if (!scriptRes.success) {
            setSheet4ErrorMsg(
              scriptRes.accessDenied
                ? 'Apps Script returned 403 Access Denied. Set "Who has access" to "Anyone" in Google Apps Script to delete from Sheet4.'
                : scriptRes.message
            );
            return;
          }
        }
        onUpdateSheet4Advances(sheet4Advances.filter(a => a.id !== target.id));
        setSheet4StatusMsg(`Deleted ${target.workerName} entry from Sheet4.`);
      }
      if (store.advances.some(a => a.id === target.id)) {
        onUpdateStore(
          {
            ...store,
            advances: store.advances.filter(a => a.id !== target.id)
          },
          { skipAutoSync: true }
        );
      }
      if (editingAdvanceId === target.id) {
        clearAdvanceForm();
      }
    } catch (err) {
      handleSheet4AuthError(err);
    } finally {
      setIsSheet4Busy(false);
    }
  };

  const executeSyncLocalToSheet4 = async () => {
    if (!accessToken) return;
    setIsSheet4Busy(true);
    setSheet4ErrorMsg(null);
    setSheet4StatusMsg(null);
    try {
      const { pushedCount, allRecords } = await syncLocalAdvancesToSheet4(
        accessToken,
        localPendingAdvances,
        spreadsheetId
      );
      void markAppsScriptSyncedIds(allRecords.map(r => r.id));
      onUpdateSheet4Advances(allRecords);
      onUpdateStore(
        {
          ...store,
          advances: []
        },
        { skipAutoSync: true }
      );
      setSheet4StatusMsg(`Synced ${pushedCount} advance ${pushedCount === 1 ? 'entry' : 'entries'} to Sheet4.`);
    } catch (err) {
      handleSheet4AuthError(err);
    } finally {
      setIsSheet4Busy(false);
    }
  };

  const handleSaveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(advAmount);
    if (!advWorker.trim() || !advDate || isNaN(amt) || amt <= 0) return;

    setSheet4ErrorMsg(null);
    setSheet4StatusMsg(null);

    if (editingAdvanceId) {
      const existing = allAdvances.find(a => a.id === editingAdvanceId);
      const updatedRecord: AdvanceRecord = {
        id: editingAdvanceId,
        date: formatIsoToDisplayDashDate(advDate),
        isoDate: advDate,
        workerName: advWorker.trim(),
        site: advSite.trim(),
        type: advType,
        amount: amt,
        paymentMode: advMode,
        note: advNote.trim(),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        source: 'sheet4'
      };

      setConfirmDialog({
        action: 'update',
        title: 'Update Entry in Sheet4',
        description: `Overwrite the entry for ${updatedRecord.workerName} (${formatDDMMYY(updatedRecord.isoDate)} · ${formatCurrency(updatedRecord.amount)}) in Google Sheets Sheet4?`,
        confirmLabel: 'Confirm Update',
        tone: 'primary',
        record: updatedRecord
      });
      return;
    }

    const newItem: AdvanceRecord = {
      id: `adv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: formatIsoToDisplayDashDate(advDate),
      isoDate: advDate,
      workerName: advWorker.trim(),
      site: advSite.trim(),
      type: advType,
      amount: amt,
      paymentMode: advMode,
      note: advNote.trim(),
      createdAt: new Date().toISOString(),
      source: accessToken ? 'sheet4' : 'local'
    };

    if (accessToken) {
      setIsSheet4Busy(true);
      try {
        await appendAdvanceToSheet4(accessToken, newItem, spreadsheetId);
        const refreshed = await readAdvancesFromSheet4(accessToken, spreadsheetId);
        onUpdateSheet4Advances(refreshed.length > 0 ? refreshed : [newItem, ...sheet4Advances]);
        setSheet4StatusMsg('DATA SAVED');
        clearAdvanceForm();
      } catch (err) {
        handleSheet4AuthError(err);
      } finally {
        setIsSheet4Busy(false);
      }
      return;
    }

    setIsSheet4Busy(true);
    try {
      const scriptRes = await syncWithAppsScript({
        action: 'append',
        sheet: 'sheet4',
        record: { ...newItem, source: 'sheet4' }
      });

      if (scriptRes.success) {
        onUpdateSheet4Advances([{ ...newItem, source: 'sheet4' }, ...sheet4Advances]);
        setSheet4StatusMsg('DATA SAVED');
        clearAdvanceForm();
      } else {
        onUpdateStore({ ...store, advances: [newItem, ...store.advances] }, { skipAutoSync: true });
        clearAdvanceForm();
        setSheet4StatusMsg(
          scriptRes.accessDenied
            ? 'DATA SAVED (Sheet4 sync will complete automatically once Apps Script access is set to "Anyone".)'
            : 'DATA SAVED'
        );
      }
    } finally {
      setIsSheet4Busy(false);
    }
  };

  const resolveCanonicalOption = (value: string, options: string[]) => {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const match = options.find(opt => opt.trim().toLowerCase() === trimmed.toLowerCase());
    return match || trimmed;
  };

  const handleEditAdvanceClick = (item: AdvanceRecord) => {
    setEditingAdvanceId(item.id);
    setEditingAdvanceSource(item.source || (sheet4Advances.some(a => a.id === item.id) ? 'sheet4' : 'local'));
    setAdvDate(item.isoDate);
    setAdvWorker(resolveCanonicalOption(item.workerName, advanceTapperOptions));
    setAdvSite(resolveCanonicalOption(item.site || '', advanceSiteOptions));
    setAdvType(item.type);
    setAdvAmount(String(item.amount));
    setAdvMode(item.paymentMode);
    setAdvNote(item.note || '');
  };

  const handleDeleteAdvanceClick = (item: AdvanceRecord) => {
    const isRemote = item.source === 'sheet4' || sheet4Advances.some(a => a.id === item.id);
    setConfirmDialog({
      action: 'delete',
      title: isRemote ? 'Delete Entry from Sheet4' : 'Delete Local Entry',
      description: `Permanently delete ${item.workerName}'s ${item.type === 'repayment' ? 'repayment' : 'advance'} of ${formatCurrency(item.amount)} (${formatDDMMYY(item.isoDate)})${isRemote ? ' from Google Sheets Sheet4' : ''}? This action cannot be undone.`,
      confirmLabel: 'Confirm Delete',
      tone: 'danger',
      record: item
    });
  };

  const advanceSummary = useMemo(() => {
    const map = new Map<string, { workerName: string; given: number; repaid: number; balance: number; txCount: number; lastDate: string }>();
    let totalGiven = 0;
    let totalRepaid = 0;

    allAdvances.forEach(a => {
      const key = a.workerName.trim().toUpperCase();
      if (!map.has(key)) {
        map.set(key, {
          workerName: a.workerName.trim(),
          given: 0,
          repaid: 0,
          balance: 0,
          txCount: 0,
          lastDate: a.isoDate
        });
      }
      const row = map.get(key)!;
      row.txCount += 1;
      if (a.isoDate > row.lastDate) row.lastDate = a.isoDate;
      if (a.type === 'advance') {
        row.given += a.amount;
        totalGiven += a.amount;
      } else {
        row.repaid += a.amount;
        totalRepaid += a.amount;
      }
      row.balance = row.given - row.repaid;
    });

    const workers = Array.from(map.values()).sort((a, b) => b.balance - a.balance);
    return {
      workers,
      totalGiven,
      totalRepaid,
      netOutstanding: totalGiven - totalRepaid,
      activeWorkersCount: workers.filter(w => w.balance > 0).length
    };
  }, [allAdvances]);

  const filteredAdvances = useMemo(() => {
    const q = advSearch.trim().toLowerCase();
    return allAdvances.filter(a => {
      if (advTypeFilter !== 'ALL' && a.type !== advTypeFilter) return false;
      if (q) {
        return (
          a.workerName.toLowerCase().includes(q) ||
          (a.site || '').toLowerCase().includes(q) ||
          (a.note || '').toLowerCase().includes(q) ||
          a.date.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allAdvances, advSearch, advTypeFilter]);

  // =========================================================
  // 5. STAFF DETAILS SUB-TAB STATE & HANDLERS (OFFICE SHEET)
  // =========================================================
  const [staffName, setStaffName] = useState<string>('');
  const [staffRole, setStaffRole] = useState<string>('');
  const [staffDepartment, setStaffDepartment] = useState<string>('');
  const [staffPhone, setStaffPhone] = useState<string>('');
  const [staffEmail, setStaffEmail] = useState<string>('');
  const [staffAddress, setStaffAddress] = useState<string>('');
  const [staffJoiningDate, setStaffJoiningDate] = useState<string>(getTodayIso);
  const [staffSalary, setStaffSalary] = useState<string>('');
  const [staffAllowedOffDays, setStaffAllowedOffDays] = useState<string>('2');
  const [staffStatus, setStaffStatus] = useState<'Active' | 'Inactive'>('Active');
  const [staffRemarks, setStaffRemarks] = useState<string>('');
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');

  const { allOfficeStaff, localPendingOfficeStaff, officeMissingAllowedOffCount } = useMemo(() => {
    const profiles =
      store.attendanceProfiles && typeof store.attendanceProfiles === 'object'
        ? store.attendanceProfiles
        : {};
    const profileByNormName = new Map<string, number>();
    Object.values(profiles).forEach(p => {
      if (p?.employeeName && p.allowedOffDays !== undefined && Number.isFinite(Number(p.allowedOffDays))) {
        profileByNormName.set(p.employeeName.trim().toLowerCase(), Math.max(0, Number(p.allowedOffDays)));
      }
    });

    const remoteIds = new Set(googleSheetOfficeStaff.map(s => s.id));
    let missingOffOnSheet = 0;
    const remote = googleSheetOfficeStaff.map(s => {
      const hasSheetOff = s.allowedOffDays !== undefined && Number.isFinite(Number(s.allowedOffDays));
      if (!hasSheetOff) missingOffOnSheet += 1;
      const profMatch =
        profiles[s.id]?.allowedOffDays !== undefined && Number.isFinite(Number(profiles[s.id].allowedOffDays))
          ? Math.max(0, Number(profiles[s.id].allowedOffDays))
          : profileByNormName.get(s.name.trim().toLowerCase());
      return {
        ...s,
        allowedOffDays: hasSheetOff ? Math.max(0, Number(s.allowedOffDays)) : (profMatch ?? 2),
        source: 'office' as const
      };
    });
    const localStored = Array.isArray(store.staffDetails) ? store.staffDetails : [];
    const localOnly = localStored
      .filter(s => !remoteIds.has(s.id))
      .map(s => ({ ...s, source: s.source || ('local' as const) }));
    return {
      allOfficeStaff: [...localOnly, ...remote],
      localPendingOfficeStaff: localOnly,
      officeMissingAllowedOffCount: missingOffOnSheet
    };
  }, [googleSheetOfficeStaff, store.staffDetails, store.attendanceProfiles]);

  const filteredOfficeStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return allOfficeStaff.filter(emp => {
      if (staffStatusFilter !== 'ALL' && emp.status !== staffStatusFilter) return false;
      if (q) {
        return (
          emp.name.toLowerCase().includes(q) ||
          (emp.role || '').toLowerCase().includes(q) ||
          (emp.department || '').toLowerCase().includes(q) ||
          (emp.phone || '').toLowerCase().includes(q) ||
          (emp.email || '').toLowerCase().includes(q) ||
          (emp.address || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allOfficeStaff, staffSearch, staffStatusFilter]);

  const staffSummary = useMemo(() => {
    const total = allOfficeStaff.length;
    const active = allOfficeStaff.filter(s => s.status === 'Active').length;
    const inactive = total - active;
    const totalMonthlySalary = allOfficeStaff
      .filter(s => s.status === 'Active')
      .reduce((acc, s) => acc + (Number(s.salary) || 0), 0);
    const deptSet = new Set(allOfficeStaff.map(s => s.department.trim()).filter(Boolean));
    return { total, active, inactive, totalMonthlySalary, departmentsCount: deptSet.size };
  }, [allOfficeStaff]);

  const handleOfficeAuthError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (msg.includes('401') || lower.includes('unauthenticated') || lower.includes('invalid credentials')) {
      clearCachedAccessToken();
      setAccessToken(null);
      setOfficeErrorMsg('Google session expired. Please sign in again or sync via Apps Script webhook.');
    } else if (msg.includes('403') || lower.includes('permission') || lower.includes('caller does not have permission')) {
      setOfficeErrorMsg('Permission denied by Google Sheets (403). Verify spreadsheet sharing or Apps Script deployment access.');
    } else {
      setOfficeErrorMsg(msg);
    }
  };

  const clearStaffForm = () => {
    setEditingStaffId(null);
    setStaffName('');
    setStaffRole('');
    setStaffDepartment('');
    setStaffPhone('');
    setStaffEmail('');
    setStaffAddress('');
    setStaffJoiningDate(getTodayIso());
    setStaffSalary('');
    setStaffAllowedOffDays('2');
    setStaffStatus('Active');
    setStaffRemarks('');
  };

  const syncStaffAllowedOffToAttendanceSheet = async (rec: StaffMemberRecord) => {
    const profile = {
      employeeId: rec.id,
      employeeName: rec.name,
      monthlySalary: Number(rec.salary) || 0,
      allowedOffDays: rec.allowedOffDays !== undefined ? Math.max(0, Number(rec.allowedOffDays)) : 2,
      role: rec.role || '',
      department: rec.department || '',
      status: rec.status || 'Active',
      updatedAt: rec.updatedAt || rec.createdAt || new Date().toISOString()
    };
    const payload = attendanceProfileToSheetPayload(profile, 'Staff Details');
    try {
      if (accessToken) {
        await upsertAttendanceRowsToGoogleSheet(accessToken, [payload], spreadsheetId);
      } else {
        await syncWithAppsScript({
          action: 'update',
          sheet: 'attendance',
          record: payload
        });
      }
    } catch {
      // Best-effort secondary sync to Attendance profile row
    }
    return profile;
  };

  const buildStoreWithStaffProfile = (
    baseStore: DataEntryStore,
    rec: StaffMemberRecord,
    nextStaffDetails?: StaffMemberRecord[]
  ): DataEntryStore => {
    const currentProfiles =
      baseStore.attendanceProfiles && typeof baseStore.attendanceProfiles === 'object'
        ? baseStore.attendanceProfiles
        : {};
    const existingProf = currentProfiles[rec.id];
    const allowedOff =
      rec.allowedOffDays !== undefined && Number.isFinite(Number(rec.allowedOffDays))
        ? Math.max(0, Number(rec.allowedOffDays))
        : 2;

    return {
      ...baseStore,
      ...(nextStaffDetails !== undefined ? { staffDetails: nextStaffDetails } : {}),
      attendanceProfiles: {
        ...currentProfiles,
        [rec.id]: {
          ...existingProf,
          employeeId: rec.id,
          employeeName: rec.name,
          monthlySalary: rec.source === 'office' ? existingProf?.monthlySalary : rec.salary,
          allowedOffDays: allowedOff,
          role: rec.role || existingProf?.role || '',
          department: rec.department || existingProf?.department || '',
          status: rec.status || existingProf?.status || 'Active',
          updatedAt: rec.updatedAt || rec.createdAt || new Date().toISOString()
        }
      }
    };
  };

  const executeUpdateOfficeStaff = async (updatedRecord: StaffMemberRecord) => {
    setIsOfficeStaffBusy(true);
    setOfficeErrorMsg(null);
    setOfficeStatusMsg(null);
    try {
      let hasOfficeAllowedOff = Boolean(accessToken);
      if (accessToken) {
        await updateOfficeStaffInGoogleSheet(accessToken, updatedRecord, spreadsheetId);
        setOfficeNeedsScriptUpdate(false);
      } else {
        const scriptRes = await syncWithAppsScript({
          action: 'update',
          sheet: 'office',
          record: updatedRecord
        });
        if (!scriptRes.success) {
          setOfficeErrorMsg(
            scriptRes.accessDenied
              ? 'Apps Script returned 403 Access Denied. Set "Who has access" to "Anyone" in Google Apps Script to update the Office page.'
              : scriptRes.message
          );
          return;
        }
        hasOfficeAllowedOff = Boolean(scriptRes.data?.hasOfficeAllowedOff);
        setOfficeNeedsScriptUpdate(!hasOfficeAllowedOff);
      }

      const existsRemote = googleSheetOfficeStaff.some(s => s.id === updatedRecord.id);
      const nextRemote = existsRemote
        ? googleSheetOfficeStaff.map(s => (s.id === updatedRecord.id ? { ...updatedRecord, source: 'office' as const } : s))
        : [{ ...updatedRecord, source: 'office' as const }, ...googleSheetOfficeStaff];
      setGoogleSheetOfficeStaff(nextRemote);

      const currentLocal = Array.isArray(store.staffDetails) ? store.staffDetails : [];
      const nextLocal = currentLocal.some(s => s.id === updatedRecord.id)
        ? currentLocal.filter(s => s.id !== updatedRecord.id)
        : undefined;
      onUpdateStore(buildStoreWithStaffProfile(store, updatedRecord, nextLocal), { skipAutoSync: true });
      await syncStaffAllowedOffToAttendanceSheet(updatedRecord);

      setOfficeStatusMsg(
        hasOfficeAllowedOff
          ? `Updated ${updatedRecord.name} (${updatedRecord.allowedOffDays ?? 2} allowed off/month) in the Office page.`
          : `Updated ${updatedRecord.name} (${updatedRecord.allowedOffDays ?? 2} allowed off/month). Update Code.gs or Sign in with Google to add the Allowed Off Days column to the Office page.`
      );
      clearStaffForm();
    } catch (err) {
      handleOfficeAuthError(err);
    } finally {
      setIsOfficeStaffBusy(false);
    }
  };

  const executeDeleteOfficeStaff = async (target: StaffMemberRecord) => {
    setIsOfficeStaffBusy(true);
    setOfficeErrorMsg(null);
    setOfficeStatusMsg(null);
    try {
      const isRemote = target.source === 'office' || googleSheetOfficeStaff.some(s => s.id === target.id);
      if (isRemote) {
        if (accessToken) {
          await deleteOfficeStaffFromGoogleSheet(accessToken, target.id, target.name, spreadsheetId);
        } else {
          const scriptRes = await syncWithAppsScript({
            action: 'delete',
            sheet: 'office',
            id: target.id
          });
          if (!scriptRes.success) {
            setOfficeErrorMsg(
              scriptRes.accessDenied
                ? 'Apps Script returned 403 Access Denied. Set "Who has access" to "Anyone" in Google Apps Script to delete from Office page.'
                : scriptRes.message
            );
            return;
          }
        }
        setGoogleSheetOfficeStaff(prev => prev.filter(s => s.id !== target.id));
        setOfficeStatusMsg(`Deleted ${target.name} from the Office page.`);
      }

      const currentLocal = Array.isArray(store.staffDetails) ? store.staffDetails : [];
      const currentProfiles =
        store.attendanceProfiles && typeof store.attendanceProfiles === 'object'
          ? store.attendanceProfiles
          : {};
      const targetNorm = normalizeEmployeeName(target.name);
      const removedProfileIds: string[] = [];
      const nextProfiles = { ...currentProfiles };
      Object.entries(nextProfiles).forEach(([profEmpId, prof]) => {
        if (
          profEmpId === target.id ||
          (targetNorm && normalizeEmployeeName(prof?.employeeName || '') === targetNorm)
        ) {
          removedProfileIds.push(profEmpId);
          delete nextProfiles[profEmpId];
        }
      });

      const hasLocalMatch = currentLocal.some(s => s.id === target.id);
      if (hasLocalMatch || removedProfileIds.length > 0) {
        onUpdateStore(
          {
            ...store,
            ...(hasLocalMatch ? { staffDetails: currentLocal.filter(s => s.id !== target.id) } : {}),
            ...(removedProfileIds.length > 0 ? { attendanceProfiles: nextProfiles } : {})
          },
          { skipAutoSync: true }
        );
      }

      const profileRowIdsToDelete = Array.from(
        new Set([`prof-${target.id}`, ...removedProfileIds.map(id => `prof-${id}`)])
      );
      for (const profRowId of profileRowIdsToDelete) {
        try {
          if (accessToken) {
            await deleteAttendanceRowFromGoogleSheet(accessToken, profRowId, spreadsheetId);
          } else {
            await syncWithAppsScript({
              action: 'delete',
              sheet: 'attendance',
              id: profRowId
            });
          }
        } catch {
          // Best-effort cleanup of deleted employee's Payroll Profile row
        }
      }

      if (editingStaffId === target.id) {
        clearStaffForm();
      }
    } catch (err) {
      handleOfficeAuthError(err);
    } finally {
      setIsOfficeStaffBusy(false);
    }
  };

  const executeSyncOfficeStaffToGoogleSheet = async () => {
    setIsOfficeStaffBusy(true);
    setOfficeErrorMsg(null);
    setOfficeStatusMsg(null);
    try {
      if (accessToken) {
        const { pushedCount, allRecords } = await syncOfficeStaffToGoogleSheet(
          accessToken,
          localPendingOfficeStaff,
          spreadsheetId
        );
        // Also populate Allowed Off Days on any existing Office rows that don't have column N filled yet
        let updatedExistingCount = 0;
        const resolvedById = new Map(allOfficeStaff.map(e => [e.id, e]));
        for (const row of allRecords) {
          if (row.allowedOffDays === undefined) {
            const resolved = resolvedById.get(row.id);
            const targetAllowedOff = resolved?.allowedOffDays !== undefined ? resolved.allowedOffDays : 2;
            await updateOfficeStaffInGoogleSheet(
              accessToken,
              { ...row, allowedOffDays: targetAllowedOff, updatedAt: row.updatedAt || new Date().toISOString() },
              spreadsheetId
            );
            updatedExistingCount += 1;
          }
        }
        const finalRecords =
          updatedExistingCount > 0
            ? await readOfficeStaffFromGoogleSheet(accessToken, spreadsheetId)
            : allRecords;
        void markAppsScriptSyncedIds(finalRecords.map(r => r.id));
        setGoogleSheetOfficeStaff(finalRecords);
        setHasLoadedOfficeStaff(true);
        setOfficeNeedsScriptUpdate(false);
        onUpdateStore(
          {
            ...store,
            staffDetails: []
          },
          { skipAutoSync: true }
        );
        const totalMsgParts = [];
        if (pushedCount > 0) totalMsgParts.push(`pushed ${pushedCount} new`);
        if (updatedExistingCount > 0) totalMsgParts.push(`updated Allowed Off Days for ${updatedExistingCount} existing`);
        setOfficeStatusMsg(
          totalMsgParts.length > 0
            ? `Synced Office page (${totalMsgParts.join(' & ')} employee record(s)).`
            : 'All staff records and Allowed Off Days are synced with the Office page.'
        );
      } else {
        const scriptRes = await syncWithAppsScript({ action: 'syncStore' });
        if (scriptRes.success) {
          await refreshOfficeStaffFromGoogleSheet();
          setOfficeStatusMsg(scriptRes.message || 'Synced staff records to the Office page.');
        } else {
          setOfficeErrorMsg(scriptRes.message || 'Could not sync staff records to Google Sheet.');
        }
      }
    } catch (err) {
      handleOfficeAuthError(err);
    } finally {
      setIsOfficeStaffBusy(false);
    }
  };

  const handleSaveStaffMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = staffName.trim();
    if (!trimmedName) {
      setOfficeErrorMsg('Employee Name is required.');
      return;
    }

    setOfficeErrorMsg(null);
    setOfficeStatusMsg(null);
    const parsedSalary = parseFloat(staffSalary) || 0;
    const rawOffNum = parseFloat(staffAllowedOffDays);
    const parsedAllowedOff =
      staffAllowedOffDays.trim() === '' || !Number.isFinite(rawOffNum)
        ? 2
        : Math.max(0, Math.min(31, rawOffNum));

    if (editingStaffId) {
      const existing = allOfficeStaff.find(s => s.id === editingStaffId);
      const updatedRecord: StaffMemberRecord = {
        id: editingStaffId,
        name: trimmedName,
        role: staffRole.trim(),
        department: staffDepartment.trim(),
        phone: staffPhone.trim(),
        email: staffEmail.trim(),
        address: staffAddress.trim(),
        joiningDate: staffJoiningDate,
        salary: parsedSalary,
        allowedOffDays: parsedAllowedOff,
        status: staffStatus,
        remarks: staffRemarks.trim(),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        source: 'office'
      };

      setConfirmDialog({
        action: 'update_office_staff',
        title: 'Update Employee in Office Sheet',
        description: `Save updates for ${updatedRecord.name}${updatedRecord.role ? ` (${updatedRecord.role})` : ''} to the Office page in Google Sheets?`,
        confirmLabel: 'Confirm Update',
        tone: 'primary',
        officeStaffRecord: updatedRecord
      });
      return;
    }

    const newEmployee: StaffMemberRecord = {
      id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      role: staffRole.trim(),
      department: staffDepartment.trim(),
      phone: staffPhone.trim(),
      email: staffEmail.trim(),
      address: staffAddress.trim(),
      joiningDate: staffJoiningDate,
      salary: parsedSalary,
      allowedOffDays: parsedAllowedOff,
      status: staffStatus,
      remarks: staffRemarks.trim(),
      createdAt: new Date().toISOString(),
      source: accessToken ? 'office' : 'local'
    };

    if (accessToken) {
      setIsOfficeStaffBusy(true);
      try {
        await appendOfficeStaffToGoogleSheet(accessToken, newEmployee, spreadsheetId);
        void markAppsScriptSyncedIds([newEmployee.id]);
        const refreshed = await readOfficeStaffFromGoogleSheet(accessToken, spreadsheetId);
        setGoogleSheetOfficeStaff(refreshed.length > 0 ? refreshed : [newEmployee, ...googleSheetOfficeStaff]);
        setHasLoadedOfficeStaff(true);
        setOfficeNeedsScriptUpdate(false);
        onUpdateStore(buildStoreWithStaffProfile(store, newEmployee), { skipAutoSync: true });
        await syncStaffAllowedOffToAttendanceSheet(newEmployee);
        setOfficeStatusMsg(
          `Employee ${newEmployee.name} (${newEmployee.allowedOffDays ?? 2} allowed off/month) saved to Office page in Google Sheet.`
        );
        clearStaffForm();
      } catch (err) {
        handleOfficeAuthError(err);
      } finally {
        setIsOfficeStaffBusy(false);
      }
      return;
    }

    setIsOfficeStaffBusy(true);
    try {
      const scriptRes = await syncWithAppsScript({
        action: 'append',
        sheet: 'office',
        record: { ...newEmployee, source: 'office' }
      });

      if (scriptRes.success) {
        const hasOfficeAllowedOff = Boolean(scriptRes.data?.hasOfficeAllowedOff);
        setOfficeNeedsScriptUpdate(!hasOfficeAllowedOff);
        setGoogleSheetOfficeStaff(prev => [{ ...newEmployee, source: 'office' }, ...prev]);
        setHasLoadedOfficeStaff(true);
        onUpdateStore(buildStoreWithStaffProfile(store, { ...newEmployee, source: 'office' }), {
          skipAutoSync: true
        });
        await syncStaffAllowedOffToAttendanceSheet({ ...newEmployee, source: 'office' });
        setOfficeStatusMsg(
          hasOfficeAllowedOff
            ? `Employee ${newEmployee.name} (${newEmployee.allowedOffDays ?? 2} allowed off/month) saved to Office page in Google Sheet.`
            : `Employee ${newEmployee.name} (${newEmployee.allowedOffDays ?? 2} allowed off/month) saved. Sign in with Google or update Code.gs to add the Allowed Off Days column to the Office sheet.`
        );
        clearStaffForm();
      } else {
        const currentLocal = Array.isArray(store.staffDetails) ? store.staffDetails : [];
        onUpdateStore(
          buildStoreWithStaffProfile(store, newEmployee, [newEmployee, ...currentLocal]),
          { skipAutoSync: true }
        );
        await syncStaffAllowedOffToAttendanceSheet(newEmployee);
        clearStaffForm();
        setOfficeStatusMsg(
          scriptRes.accessDenied
            ? `Saved ${newEmployee.name} locally (Office sheet sync will complete once Apps Script access is set to "Anyone", or sign in with Google).`
            : `Saved ${newEmployee.name} locally. Click "Sync to Office Sheet" or Sign in with Google to push to the Office page.`
        );
      }
    } finally {
      setIsOfficeStaffBusy(false);
    }
  };

  const handleEditOfficeStaffClick = (emp: StaffMemberRecord) => {
    setEditingStaffId(emp.id);
    setStaffName(emp.name);
    setStaffRole(emp.role || '');
    setStaffDepartment(emp.department || '');
    setStaffPhone(emp.phone || '');
    setStaffEmail(emp.email || '');
    setStaffAddress(emp.address || '');
    setStaffJoiningDate(emp.joiningDate || getTodayIso());
    setStaffSalary(emp.salary ? String(emp.salary) : '');
    setStaffAllowedOffDays(
      emp.allowedOffDays !== undefined && Number.isFinite(Number(emp.allowedOffDays))
        ? String(Math.max(0, Number(emp.allowedOffDays)))
        : '2'
    );
    setStaffStatus(emp.status === 'Inactive' ? 'Inactive' : 'Active');
    setStaffRemarks(emp.remarks || '');
  };

  const handleDeleteOfficeStaffClick = (emp: StaffMemberRecord) => {
    const isRemote = emp.source === 'office' || googleSheetOfficeStaff.some(s => s.id === emp.id);
    setConfirmDialog({
      action: 'delete_office_staff',
      title: isRemote ? 'Delete Employee from Office Sheet' : 'Delete Local Employee Entry',
      description: `Permanently delete ${emp.name}${emp.role ? ` (${emp.role})` : ''}${isRemote ? ' from the Office page in Google Sheets' : ''}? This action cannot be undone.`,
      confirmLabel: 'Confirm Delete',
      tone: 'danger',
      officeStaffRecord: emp
    });
  };

  const handleExportOfficeStaffCsv = () => {
    const headers = [
      'ID', 'Employee Name', 'Role / Designation', 'Department', 'Phone Number',
      'Email', 'Address', 'Joining Date', 'Salary', 'Allowed Off Days', 'Status', 'Remarks'
    ];
    const escapeCell = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = filteredOfficeStaff.map(emp => [
      emp.id,
      emp.name,
      emp.role,
      emp.department,
      emp.phone,
      emp.email,
      emp.address,
      emp.joiningDate,
      emp.salary,
      emp.allowedOffDays ?? 2,
      emp.status,
      emp.remarks
    ]);
    const csv = [headers, ...rows].map(r => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Office_Staff_Details_${getTodayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // =========================================================
  // 4. REPORT SUB-TAB STATE & COMPUTATIONS
  // =========================================================
  const [repStartDate, setRepStartDate] = useState<string>('');
  const [repEndDate, setRepEndDate] = useState<string>('');
  const [repPreset, setRepPreset] = useState<string>('ALL');
  const [repWorker, setRepWorker] = useState<string>('ALL');
  const [repSite, setRepSite] = useState<string>('ALL');

  const latestReportDate = useMemo(() => {
    let maxIso = '';
    const check = (iso?: string) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const m = Number(iso.slice(5, 7));
      const d = Number(iso.slice(8, 10));
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && iso > maxIso) maxIso = iso;
    };
    sheet1Records.forEach(r => check(r.isoDate));
    sheet3Records.forEach(j => check(j.isoDate));
    allAdvances.forEach(a => check(a.isoDate));
    if (maxIso) {
      const [y, m, d] = maxIso.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [sheet1Records, sheet3Records, allAdvances]);

  const toIso = (dt: Date) => {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };

  const applyReportPreset = (preset: 'THIS_MONTH' | 'LAST_30' | 'LAST_90' | 'ALL') => {
    setRepPreset(preset);
    if (preset === 'ALL') {
      setRepStartDate('');
      setRepEndDate('');
      return;
    }
    const anchor = new Date(latestReportDate);
    let start = new Date(anchor);
    if (preset === 'THIS_MONTH') {
      start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    } else if (preset === 'LAST_30') {
      start.setDate(anchor.getDate() - 30);
    } else if (preset === 'LAST_90') {
      start.setDate(anchor.getDate() - 90);
    }
    setRepStartDate(toIso(start));
    setRepEndDate(toIso(anchor));
  };

  const reportData = useMemo(() => {
    const inDateRange = (iso?: string) => {
      if (!repStartDate && !repEndDate) return true;
      if (!iso) return true;
      if (repStartDate && iso < repStartDate) return false;
      if (repEndDate && iso > repEndDate) return false;
      return true;
    };

    const workerMap = new Map<string, {
      workerName: string;
      tappingWages: number;
      jobWorkWages: number;
      grossEarned: number;
      advanceGiven: number;
      advanceRepaid: number;
      outstandingAdvance: number;
      netPayable: number;
    }>();

    const getOrCreate = (name: string) => {
      const clean = name.trim();
      const key = clean.toUpperCase();
      if (!workerMap.has(key)) {
        workerMap.set(key, {
          workerName: clean,
          tappingWages: 0,
          jobWorkWages: 0,
          grossEarned: 0,
          advanceGiven: 0,
          advanceRepaid: 0,
          outstandingAdvance: 0,
          netPayable: 0
        });
      }
      return workerMap.get(key)!;
    };

    sheet1Records.forEach(r => {
      if (!inDateRange(r.isoDate)) return;
      if (repSite !== 'ALL' && r.siteBlock.trim().toUpperCase() !== repSite.toUpperCase()) return;
      if (!r.tapper) return;
      const w = getOrCreate(r.tapper);
      w.tappingWages += (r.salary || 0) + (r.incentive || 0);
    });

    sheet3Records.forEach(j => {
      if (!inDateRange(j.isoDate)) return;
      if (repSite !== 'ALL' && j.site.trim().toUpperCase() !== repSite.toUpperCase()) return;
      if (!j.worker) return;
      const w = getOrCreate(j.worker);
      w.jobWorkWages += (j.laborCost || 0);
    });

    const filteredAdv = allAdvances.filter(a => {
      if (!inDateRange(a.isoDate)) return false;
      if (repSite !== 'ALL' && (a.site || '').trim().toUpperCase() !== repSite.toUpperCase()) return false;
      if (repWorker !== 'ALL' && a.workerName.trim().toUpperCase() !== repWorker.toUpperCase()) return false;
      return true;
    });

    filteredAdv.forEach(a => {
      const w = getOrCreate(a.workerName);
      if (a.type === 'advance') w.advanceGiven += a.amount;
      else w.advanceRepaid += a.amount;
    });

    const rows = Array.from(workerMap.values())
      .filter(w => repWorker === 'ALL' || w.workerName.toUpperCase() === repWorker.toUpperCase())
      .map(w => {
        const grossEarned = w.tappingWages + w.jobWorkWages;
        const outstandingAdvance = w.advanceGiven - w.advanceRepaid;
        const netPayable = grossEarned - outstandingAdvance;
        return { ...w, grossEarned, outstandingAdvance, netPayable };
      })
      .filter(w => w.grossEarned > 0 || w.advanceGiven > 0 || w.advanceRepaid > 0)
      .sort((a, b) => (b.advanceGiven + b.grossEarned) - (a.advanceGiven + a.grossEarned));

    const totals = rows.reduce((acc, r) => {
      acc.grossEarned += r.grossEarned;
      acc.advanceGiven += r.advanceGiven;
      acc.advanceRepaid += r.advanceRepaid;
      acc.outstandingAdvance += r.outstandingAdvance;
      acc.netPayable += r.netPayable;
      return acc;
    }, { grossEarned: 0, advanceGiven: 0, advanceRepaid: 0, outstandingAdvance: 0, netPayable: 0 });

    const filteredAudit = store.auditLog.filter(item => inDateRange(item.isoDate));

    return { rows, totals, filteredAdv, filteredAudit };
  }, [sheet1Records, sheet3Records, allAdvances, store.auditLog, repStartDate, repEndDate, repWorker, repSite]);

  const handleExportAdvanceReportCsv = () => {
    const headers = ['Worker Name', 'Tapping Wages', 'Job Work Wages', 'Gross Earned', 'Advances Given', 'Advances Repaid', 'Outstanding Advance', 'Net Payable'];
    const lines = [
      headers.join(','),
      ...reportData.rows.map(r => [
        `"${r.workerName.replace(/"/g, '""')}"`,
        r.tappingWages,
        r.jobWorkWages,
        r.grossEarned,
        r.advanceGiven,
        r.advanceRepaid,
        r.outstandingAdvance,
        r.netPayable
      ].join(','))
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `data_entry_advance_report_${getTodayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Recently created entries for Create tab table
  const recentCreatedList = useMemo(() => {
    if (createSheet === 'sheet1') return store.createdSheet1;
    if (createSheet === 'sheet2') return store.createdSheet2;
    return store.createdSheet3;
  }, [createSheet, store.createdSheet1, store.createdSheet2, store.createdSheet3]);

  return (
    <div className="space-y-6">
      {/* Shared Datalists for fast autocomplete */}
      <datalist id="de-schemes-list">
        {schemeOptions.map(s => <option key={s} value={s} />)}
      </datalist>
      <datalist id="de-states-list">
        {stateOptions.map(s => <option key={s} value={s} />)}
      </datalist>
      <datalist id="de-districts-list">
        {districtOptions.map(d => <option key={d} value={d} />)}
      </datalist>
      <datalist id="de-sectors-list">
        {sectorOptions.map(s => <option key={s} value={s} />)}
      </datalist>
      <datalist id="de-sites-list">
        {siteOptions.map(s => <option key={s} value={s} />)}
      </datalist>
      <datalist id="de-workers-list">
        {workerOptions.map(w => <option key={w} value={w} />)}
      </datalist>
      <datalist id="de-supervisors-list">
        {supervisorOptions.map(s => <option key={s} value={s} />)}
      </datalist>
      <datalist id="de-areas-list">
        {areaOptions.map(a => <option key={a} value={a} />)}
      </datalist>
      <datalist id="de-jobtypes-list">
        {jobTypeOptions.map(j => <option key={j} value={j} />)}
      </datalist>
      <datalist id="de-materials-list">
        {materialOptions.map(m => <option key={m} value={m} />)}
      </datalist>

      {/* Workspace Header & 4-Step Sub-Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Data Entry &amp; Advance Desk
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Sheet 1, Sheet 2, Sheet 3, Sheet 4 &amp; Office</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{store.createdSheet1.length + store.createdSheet2.length + store.createdSheet3.length} created</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{Object.keys(store.editedSheet1).length + Object.keys(store.editedSheet2).length + Object.keys(store.editedSheet3).length} edited</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{allAdvances.length} Sheet 4 advance entries</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{allOfficeStaff.length} Office staff</span>
          </div>
        </div>

        {/* 5 Segmented Sub-Tabs: 1. Create, 2. Edit, 3. Advance, 4. Report, 5. Staff Details */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            onClick={() => setSubTab('create')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'create'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>01. Create</span>
          </button>

          <button
            onClick={() => setSubTab('edit')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'edit'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>02. Edit</span>
          </button>

          <button
            onClick={() => setSubTab('advance')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'advance'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>03. Advance</span>
          </button>

          <button
            onClick={() => setSubTab('report')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'report'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>04. Report</span>
          </button>

          <button
            onClick={() => setSubTab('staff')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'staff'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>05. Staff Details</span>
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SUB-TAB 1: CREATE                                         */}
      {/* ========================================================= */}
      {subTab === 'create' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-3 pb-4 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Create New Record</h3>
                  <p className="text-xs text-slate-500">Choose an operational sheet or a master sub-button below</p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => selectCreateTarget('sheet1')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      createSheet === 'sheet1' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sheet 1 · Tapping
                  </button>
                  <button
                    type="button"
                    onClick={() => selectCreateTarget('sheet2')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      createSheet === 'sheet2' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sheet 2 · Purchase
                  </button>
                  <button
                    type="button"
                    onClick={() => selectCreateTarget('sheet3')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      createSheet === 'sheet3' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sheet 3 · Job Work
                  </button>
                </div>
              </div>

              {/* 9 Master Sub-Buttons under Create */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {MASTER_CREATE_CONFIG.map(item => {
                  const isActive = createSheet === item.key;
                  const count = normalizedMasters[item.key].length;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => selectCreateTarget(item.key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                        isActive
                          ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="tabular-nums">{item.num}. {item.label}</span>
                      {count > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                            isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {createBanner && (
              <div
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-lg border text-xs ${
                  createBannerTone === 'warn'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {createBannerTone === 'warn' ? (
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>{createBanner}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {createBannerTone === 'warn' && createSheet === 'scheme' && (
                    <button
                      type="button"
                      disabled={isSchemeBusy}
                      onClick={handleSchemePageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Scheme Page Now' : 'Sign in with Google & Save to Scheme Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'district' && (
                    <button
                      type="button"
                      disabled={isDistrictBusy}
                      onClick={handleDistrictPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync District Page Now' : 'Sign in with Google & Save to District Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'sector' && (
                    <button
                      type="button"
                      disabled={isSectorBusy}
                      onClick={handleSectorPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Sector Page Now' : 'Sign in with Google & Save to Sector Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'area' && (
                    <button
                      type="button"
                      disabled={isAreaBusy}
                      onClick={handleAreaPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Area Page Now' : 'Sign in with Google & Save to Area Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'state' && (
                    <button
                      type="button"
                      disabled={isStateBusy}
                      onClick={handleStatePageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync State Page Now' : 'Sign in with Google & Save to State Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'tapper' && (
                    <button
                      type="button"
                      disabled={isTapperBusy}
                      onClick={handleTapperPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Tapper Page Now' : 'Sign in with Google & Save to Tapper Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'supervisor' && (
                    <button
                      type="button"
                      disabled={isSupervisorBusy}
                      onClick={handleSupervisorPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Supervisor Page Now' : 'Sign in with Google & Save to Supervisor Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'site' && (
                    <button
                      type="button"
                      disabled={isSiteBusy}
                      onClick={handleSitePageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Site Page Now' : 'Sign in with Google & Save to Site Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'tapping' && (
                    <button
                      type="button"
                      disabled={isTappingBusy}
                      onClick={handleTappingPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Tapping Page Now' : 'Sign in with Google & Save to Tapping Sheet'}
                    </button>
                  )}
                  {createBannerTone === 'warn' && createSheet === 'typeOfTapping' && (
                    <button
                      type="button"
                      disabled={isTypeOfTappingBusy}
                      onClick={handleTypeOfTappingPageSyncClick}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {accessToken ? 'Sync Type of Tapping Page Now' : 'Sign in with Google & Save to Type of Tapping Sheet'}
                    </button>
                  )}
                  {createBanner !== 'DATA SAVED' && (createSheet === 'sheet1' || createSheet === 'sheet2' || createSheet === 'sheet3') && (
                    <button
                      type="button"
                      onClick={() => { setEditSheet(createSheet); setSubTab('edit'); }}
                      className="font-semibold hover:underline whitespace-nowrap"
                    >
                      Open in Edit
                    </button>
                  )}
                  {createBanner !== 'DATA SAVED' && (
                    <button
                      type="button"
                      onClick={() => setSubTab('report')}
                      className="font-semibold hover:underline whitespace-nowrap"
                    >
                      View Report
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCreateBanner(null)}
                    aria-label="Dismiss notification"
                    className="opacity-75 hover:opacity-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* SHEET 1 CREATE FORM */}
            {createSheet === 'sheet1' && (
              <form onSubmit={handleCreateSheet1} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Date</label>
                    <input
                      type="date"
                      value={s1Date}
                      onChange={e => setS1Date(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Tapper Name</label>
                    <input
                      type="text"
                      list="de-workers-list"
                      placeholder="Select or type tapper name"
                      value={s1Tapper}
                      onChange={e => setS1Tapper(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Site // Block</label>
                    <input
                      type="text"
                      list="de-sites-list"
                      placeholder="e.g. RAJASEKHARAN NAIR"
                      value={s1Site}
                      onChange={e => setS1Site(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Area</label>
                    <input
                      type="text"
                      list="de-areas-list"
                      placeholder="e.g. NILAMEL ALAYIL"
                      value={s1Area}
                      onChange={e => setS1Area(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">No. of Trees</label>
                    <input
                      type="number"
                      min="0"
                      value={s1Trees}
                      onChange={e => setS1Trees(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Latex (Kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={s1Latex}
                      onChange={e => setS1Latex(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Scrap (Kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={s1Scrap}
                      onChange={e => setS1Scrap(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Base Salary (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s1Salary}
                      onChange={e => setS1Salary(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Incentive (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s1Incentive}
                      onChange={e => setS1Incentive(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Supervisor</label>
                    <input
                      type="text"
                      list="de-supervisors-list"
                      value={s1Supervisor}
                      onChange={e => setS1Supervisor(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Tapping System</label>
                    <select
                      value={s1Tapping}
                      onChange={e => setS1Tapping(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      {tappingOptions.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Scheme</label>
                    <select
                      value={s1Scheme}
                      onChange={e => setS1Scheme(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      {schemeOptions.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">District</label>
                    <select
                      value={s1District}
                      onChange={e => setS1District(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      {districtOptions.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Remark</label>
                    <input
                      type="text"
                      placeholder="Optional note"
                      value={s1Remark}
                      onChange={e => setS1Remark(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3 tabular-nums">
                    <span>
                      Total Payout: <strong className="text-slate-900">{formatCurrency((parseFloat(s1Salary) || 0) + (parseFloat(s1Incentive) || 0))}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Yield / 100 Trees: <strong className="text-slate-900">{(parseInt(s1Trees, 10) || 0) > 0 ? (((parseFloat(s1Latex) || 0) / (parseInt(s1Trees, 10) || 1)) * 100).toFixed(2) : '0.00'} Kg</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setS1Tapper('');
                        setS1Site('');
                        setS1Remark('');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Clear
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Create Tapping Entry
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* SHEET 2 CREATE FORM */}
            {createSheet === 'sheet2' && (
              <form onSubmit={handleCreateSheet2} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Date</label>
                    <input
                      type="date"
                      value={s2Date}
                      onChange={e => setS2Date(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block font-semibold text-slate-700">Site / Supplier</label>
                    <input
                      type="text"
                      list="de-sites-list"
                      placeholder="Select or type site / supplier"
                      value={s2Site}
                      onChange={e => setS2Site(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">No. of Barrels</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={s2Barrels}
                      onChange={e => setS2Barrels(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Wet Weight (Kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={s2WetWeight}
                      onChange={e => {
                        setS2WetWeight(e.target.value);
                        recalcS2(e.target.value, s2Drc, s2Rate, s2AutoCalc);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">DRC (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={s2Drc}
                      onChange={e => {
                        setS2Drc(e.target.value);
                        recalcS2(s2WetWeight, e.target.value, s2Rate, s2AutoCalc);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Dry Weight (Kg)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s2DryWeight}
                      onChange={e => {
                        setS2AutoCalc(false);
                        setS2DryWeight(e.target.value);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Rate (₹/Kg)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s2Rate}
                      onChange={e => {
                        setS2Rate(e.target.value);
                        recalcS2(s2WetWeight, s2Drc, e.target.value, s2AutoCalc);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Total Amount (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s2Amount}
                      onChange={e => {
                        setS2AutoCalc(false);
                        setS2Amount(e.target.value);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s2AutoCalc}
                      onChange={e => {
                        const checked = e.target.checked;
                        setS2AutoCalc(checked);
                        recalcS2(s2WetWeight, s2Drc, s2Rate, checked);
                      }}
                      className="rounded border-slate-300"
                    />
                    <span>Auto-calculate Dry Weight &amp; Amount from Wet Weight, DRC, and Rate</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setS2Site('');
                        setS2AutoCalc(true);
                        recalcS2('200', '35', '250', true);
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Clear
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Create Purchase Entry
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* SHEET 3 CREATE FORM */}
            {createSheet === 'sheet3' && (
              <form onSubmit={handleCreateSheet3} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Date</label>
                    <input
                      type="date"
                      value={s3Date}
                      onChange={e => setS3Date(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Site</label>
                    <input
                      type="text"
                      list="de-sites-list"
                      placeholder="Select or type site"
                      value={s3Site}
                      onChange={e => setS3Site(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Worker / Employee Name</label>
                    <input
                      type="text"
                      list="de-workers-list"
                      placeholder="Select or type worker name"
                      value={s3Worker}
                      onChange={e => setS3Worker(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Job Type</label>
                    <input
                      type="text"
                      list="de-jobtypes-list"
                      placeholder="e.g. STIMULATION"
                      value={s3JobType}
                      onChange={e => setS3JobType(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Units Done (Trees)</label>
                    <input
                      type="number"
                      min="0"
                      value={s3UnitsDone}
                      onChange={e => setS3UnitsDone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Labor Salary (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s3LaborCost}
                      onChange={e => setS3LaborCost(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Material Used</label>
                    <input
                      type="text"
                      list="de-materials-list"
                      placeholder="e.g. ethipone"
                      value={s3MaterialUsed}
                      onChange={e => setS3MaterialUsed(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Material Qty</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s3MaterialQty}
                      onChange={e => setS3MaterialQty(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Material Cost (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s3MaterialCost}
                      onChange={e => setS3MaterialCost(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Other Exp (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={s3OtherExp}
                      onChange={e => setS3OtherExp(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Status</label>
                    <select
                      value={s3Status}
                      onChange={e => setS3Status(e.target.value as 'Completed' | 'In Progress' | 'Verified')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      <option value="Completed">Completed</option>
                      <option value="Verified">Verified</option>
                      <option value="In Progress">In Progress</option>
                    </select>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block font-semibold text-slate-700">Remarks</label>
                    <input
                      type="text"
                      placeholder="Optional work notes"
                      value={s3Remarks}
                      onChange={e => setS3Remarks(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3 tabular-nums">
                    <span>
                      Total Expense: <strong className="text-slate-900">
                        {formatCurrency((parseFloat(s3LaborCost) || 0) + (parseFloat(s3MaterialCost) || 0) + (parseFloat(s3OtherExp) || 0))}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Rate / Unit: <strong className="text-slate-900">
                        {(parseFloat(s3UnitsDone) || 0) > 0 ? `₹${((parseFloat(s3LaborCost) || 0) / (parseFloat(s3UnitsDone) || 1)).toFixed(2)}` : '₹0.00'}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setS3Site(''); setS3Worker(''); setS3Remarks(''); }}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Clear
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Create Job Work Entry
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* MASTER CREATE FORM (1. Scheme - 10. Type of Tapping) */}
            {activeMasterConfig && (
              <form ref={masterFormRef} onSubmit={handleCreateMaster} className="space-y-4">
                {editingMasterRecord && editingMasterRecord.category === activeMasterConfig.key && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                    <span className="font-semibold">
                      Editing {activeMasterConfig.singular}:{' '}
                      <span className="font-bold">{editingMasterRecord.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={resetMasterFormFields}
                      className="px-2.5 py-1 rounded border border-blue-300 bg-white hover:bg-blue-100 text-blue-800 font-semibold whitespace-nowrap"
                    >
                      Cancel Edit
                    </button>
                  </div>
                )}
                {activeMasterConfig.isSiteDetailedForm ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Site / Block Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. PUNALUR // BLOCK A"
                        value={masterName}
                        onChange={e => setMasterName(e.target.value)}
                        required
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="block font-semibold text-slate-700">
                        Address
                      </label>
                      <input
                        type="text"
                        placeholder="Enter site / block address"
                        value={siteAddress}
                        onChange={e => setSiteAddress(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        placeholder="e.g. 9876543210"
                        value={masterCodeOrPhone}
                        onChange={e => setMasterCodeOrPhone(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Scheme
                      </label>
                      <select
                        value={siteScheme}
                        onChange={e => setSiteScheme(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Scheme</option>
                        {siteSchemeOptions.map(sc => (
                          <option key={sc} value={sc}>{sc}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Tapping
                      </label>
                      <select
                        value={siteTapping}
                        onChange={e => setSiteTapping(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Tapping</option>
                        {siteTappingOptions.map(tp => (
                          <option key={tp} value={tp}>{tp}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Type of Tapping
                      </label>
                      <select
                        value={siteTypeOfTapping}
                        onChange={e => setSiteTypeOfTapping(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Type of Tapping</option>
                        {siteTypeOfTappingOptions.map(tot => (
                          <option key={tot} value={tot}>{tot}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Tapper
                      </label>
                      <select
                        value={siteTapper}
                        onChange={e => setSiteTapper(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Tapper</option>
                        {siteTapperOptions.map(w => (
                          <option key={w} value={w}>{w}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        First Day of Tapping
                      </label>
                      <input
                        type="date"
                        value={siteFirstDay}
                        onChange={e => setSiteFirstDay(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Trees
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        placeholder="e.g. 300"
                        value={siteTrees}
                        onKeyDown={e => {
                          if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault();
                        }}
                        onChange={e => setSiteTrees(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Tapping Charges Per Tree
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="e.g. 2.50"
                        value={siteChargePerTree}
                        onChange={e => setSiteChargePerTree(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Supervisor
                      </label>
                      <select
                        value={siteSupervisor}
                        onChange={e => setSiteSupervisor(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Supervisor</option>
                        {siteSupervisorOptions.map(sup => (
                          <option key={sup} value={sup}>{sup}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        State
                      </label>
                      <select
                        value={masterState}
                        onChange={e => setMasterState(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select State</option>
                        {stateOptions.map(st => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        District
                      </label>
                      <select
                        value={masterDistrict}
                        onChange={e => setMasterDistrict(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select District</option>
                        {areaDistrictOptions.map(dist => (
                          <option key={dist} value={dist}>{dist}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Sector
                      </label>
                      <select
                        value={siteSector}
                        onChange={e => setSiteSector(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Sector</option>
                        {sectorOptions.map(sec => (
                          <option key={sec} value={sec}>{sec}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        Area
                      </label>
                      <select
                        value={masterParent}
                        onChange={e => setMasterParent(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Area</option>
                        {siteAreaOptions.map(ar => (
                          <option key={ar} value={ar}>{ar}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                <div
                  className={
                    activeMasterConfig.nameOnly
                      ? 'grid grid-cols-1 max-w-md gap-4 text-xs'
                      : activeMasterConfig.nameAndRemarksOnly
                      ? 'grid grid-cols-1 sm:grid-cols-2 max-w-2xl gap-4 text-xs'
                      : activeMasterConfig.hideCode && !activeMasterConfig.includeStateSelect
                      ? 'grid grid-cols-1 sm:grid-cols-3 max-w-4xl gap-4 text-xs'
                      : activeMasterConfig.includeDistrictSelect
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs'
                      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs'
                  }
                >
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">
                      {activeMasterConfig.num}. {activeMasterConfig.singular} Name
                    </label>
                    <input
                      type="text"
                      placeholder={activeMasterConfig.namePlaceholder}
                      value={masterName}
                      onChange={e => setMasterName(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  {activeMasterConfig.includeStateSelect && (
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        State
                      </label>
                      <select
                        value={masterState}
                        onChange={e => setMasterState(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select State</option>
                        {stateOptions.map(st => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {activeMasterConfig.includeDistrictSelect && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block font-semibold text-slate-700">
                          District
                        </label>
                        <button
                          type="button"
                          onClick={() => void refreshDistrictsFromGoogleSheet()}
                          disabled={isLoadingSheetDistricts}
                          title="Reload Districts from Google Sheet District tab"
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:text-blue-800 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${isLoadingSheetDistricts ? 'animate-spin' : ''}`} />
                          <span>{isLoadingSheetDistricts ? 'Loading...' : 'From Sheet'}</span>
                        </button>
                      </div>
                      <select
                        value={masterDistrict}
                        onChange={e => setMasterDistrict(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">
                          {isLoadingSheetDistricts
                            ? 'Loading Districts from Google Sheet...'
                            : areaDistrictOptions.length === 0
                            ? 'No districts in District sheet'
                            : 'Select District'}
                        </option>
                        {areaDistrictOptions.map(dist => (
                          <option key={dist} value={dist}>{dist}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {!activeMasterConfig.nameOnly && !activeMasterConfig.nameAndRemarksOnly && (
                    <>
                      <div className="space-y-1">
                        <label className="block font-semibold text-slate-700">
                          {activeMasterConfig.parentLabel}
                        </label>
                        {activeMasterConfig.parentAsSelect ? (
                          <select
                            value={masterParent}
                            onChange={e => setMasterParent(e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="">{activeMasterConfig.parentPlaceholder}</option>
                            {(activeMasterConfig.key === 'area' ? sectorOptions : []).map(opt => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : activeMasterConfig.parentNumericOnly ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            placeholder={activeMasterConfig.parentPlaceholder}
                            value={masterParent}
                            onKeyDown={e => {
                              if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                                e.preventDefault();
                              }
                            }}
                            onChange={e => setMasterParent(e.target.value.replace(/\D/g, ''))}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 tabular-nums"
                          />
                        ) : (
                          <input
                            type="text"
                            list={activeMasterConfig.parentListId}
                            placeholder={activeMasterConfig.parentPlaceholder}
                            value={masterParent}
                            onChange={e => setMasterParent(e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        )}
                      </div>
                      {!activeMasterConfig.hideCode && (
                        <div className="space-y-1">
                          <label className="block font-semibold text-slate-700">
                            {activeMasterConfig.codeLabel}
                          </label>
                          <input
                            type="text"
                            placeholder={activeMasterConfig.codePlaceholder}
                            value={masterCodeOrPhone}
                            onChange={e => setMasterCodeOrPhone(e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        </div>
                      )}
                    </>
                  )}
                  {!activeMasterConfig.nameOnly && (
                    <div className="space-y-1">
                      <label className="block font-semibold text-slate-700">
                        {activeMasterConfig.extraLabel}
                      </label>
                      <input
                        type="text"
                        placeholder={activeMasterConfig.extraPlaceholder}
                        value={masterExtra}
                        onChange={e => setMasterExtra(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  )}
                </div>
                )}

                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-500">
                    {activeMasterConfig.key === 'supervisor'
                      ? 'Supervisors save to your local database and the "Supervisor" page in Google Sheets.'
                      : activeMasterConfig.key === 'tapper'
                      ? 'Tappers save to your local database and the "Tapper" page in Google Sheets.'
                      : activeMasterConfig.key === 'state'
                      ? 'States save to your local database and the "State" page in Google Sheets.'
                      : activeMasterConfig.key === 'scheme'
                      ? 'Schemes save to your local database and the "Scheme" page in Google Sheets.'
                      : activeMasterConfig.key === 'district'
                      ? 'Districts save to your local database and the "District" page in Google Sheets.'
                      : activeMasterConfig.key === 'sector'
                      ? 'Sectors save to your local database and the "Sector" page in Google Sheets.'
                      : activeMasterConfig.key === 'area'
                      ? 'Areas save to your local database and the "Area" page in Google Sheets.'
                      : activeMasterConfig.key === 'site'
                      ? 'Sites save to your local database and the "Site" page in Google Sheets.'
                      : activeMasterConfig.key === 'tapping'
                      ? 'Tappings save to your local database and the "Tapping" page in Google Sheets.'
                      : activeMasterConfig.key === 'typeOfTapping'
                      ? 'Types of Tapping save to your local database and the "Type of Tapping" page in Google Sheets.'
                      : `New ${activeMasterConfig.label} entries immediately appear in Sheet 1–4 dropdowns and selectors.`}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={resetMasterFormFields}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {editingMasterRecord && editingMasterRecord.category === activeMasterConfig.key ? 'Cancel Edit' : 'Clear'}
                    </button>
                    <button
                      type="submit"
                      disabled={
                        (activeMasterConfig.key === 'supervisor' && isSupervisorBusy) ||
                        (activeMasterConfig.key === 'tapper' && isTapperBusy) ||
                        (activeMasterConfig.key === 'state' && isStateBusy) ||
                        (activeMasterConfig.key === 'scheme' && isSchemeBusy) ||
                        (activeMasterConfig.key === 'district' && isDistrictBusy) ||
                        (activeMasterConfig.key === 'sector' && isSectorBusy) ||
                        (activeMasterConfig.key === 'area' && isAreaBusy) ||
                        (activeMasterConfig.key === 'site' && isSiteBusy) ||
                        (activeMasterConfig.key === 'tapping' && isTappingBusy) ||
                        (activeMasterConfig.key === 'typeOfTapping' && isTypeOfTappingBusy)
                      }
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      {activeMasterConfig.key === 'supervisor' && isSupervisorBusy
                        ? 'Saving to Supervisor Sheet...'
                        : activeMasterConfig.key === 'tapper' && isTapperBusy
                        ? 'Saving to Tapper Sheet...'
                        : activeMasterConfig.key === 'state' && isStateBusy
                        ? 'Saving to State Sheet...'
                        : activeMasterConfig.key === 'scheme' && isSchemeBusy
                        ? 'Saving to Scheme Sheet...'
                        : activeMasterConfig.key === 'district' && isDistrictBusy
                        ? 'Saving to District Sheet...'
                        : activeMasterConfig.key === 'sector' && isSectorBusy
                        ? 'Saving to Sector Sheet...'
                        : activeMasterConfig.key === 'area' && isAreaBusy
                        ? 'Saving to Area Sheet...'
                        : activeMasterConfig.key === 'site' && isSiteBusy
                        ? 'Saving to Site Sheet...'
                        : activeMasterConfig.key === 'tapping' && isTappingBusy
                        ? 'Saving to Tapping Sheet...'
                        : activeMasterConfig.key === 'typeOfTapping' && isTypeOfTappingBusy
                        ? 'Saving to Type of Tapping Sheet...'
                        : editingMasterRecord && editingMasterRecord.category === activeMasterConfig.key
                        ? `Update ${activeMasterConfig.singular}`
                        : `Save ${activeMasterConfig.singular}`}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Master Directory List when a Master sub-button is selected */}
          {activeMasterConfig ? (() => {
            const masterRows = normalizedMasters[activeMasterConfig.key];
            const existingValues =
              activeMasterConfig.key === 'scheme'
                ? schemeOptions
                : activeMasterConfig.key === 'state'
                ? stateOptions
                : activeMasterConfig.key === 'district'
                ? districtOptions
                : activeMasterConfig.key === 'sector'
                ? sectorOptions
                : activeMasterConfig.key === 'area'
                ? areaOptions
                : activeMasterConfig.key === 'site'
                ? siteOptions
                : activeMasterConfig.key === 'tapper'
                ? workerOptions
                : activeMasterConfig.key === 'tapping'
                ? tappingOptions
                : activeMasterConfig.key === 'typeOfTapping'
                ? typeOfTappingOptions
                : supervisorOptions;

            return (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Created {activeMasterConfig.label} Entries
                      </h4>
                      <p className="text-xs text-slate-500">
                        {activeMasterConfig.key === 'supervisor'
                          ? 'Saved to your Data Entry database & synced with the "Supervisor" page in Google Sheet'
                          : activeMasterConfig.key === 'tapper'
                          ? 'Saved to your Data Entry database & synced with the "Tapper" page in Google Sheet'
                          : activeMasterConfig.key === 'state'
                          ? 'Saved to your Data Entry database & synced with the "State" page in Google Sheet'
                          : activeMasterConfig.key === 'scheme'
                          ? 'Saved to your Data Entry database & synced with the "Scheme" page in Google Sheet'
                          : activeMasterConfig.key === 'district'
                          ? 'Saved to your Data Entry database & synced with the "District" page in Google Sheet'
                          : activeMasterConfig.key === 'sector'
                          ? 'Saved to your Data Entry database & synced with the "Sector" page in Google Sheet'
                          : activeMasterConfig.key === 'area'
                          ? 'Saved to your Data Entry database & synced with the "Area" page in Google Sheet'
                          : activeMasterConfig.key === 'site'
                          ? 'Saved to your Data Entry database & synced with the "Site" page in Google Sheet'
                          : activeMasterConfig.key === 'tapping'
                          ? 'Saved to your Data Entry database & synced with the "Tapping" page in Google Sheet'
                          : activeMasterConfig.key === 'typeOfTapping'
                          ? 'Saved to your Data Entry database & synced with the "Type of Tapping" page in Google Sheet'
                          : `Custom ${activeMasterConfig.label.toLowerCase()} records saved to your Data Entry database`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeMasterConfig.key === 'supervisor' && (
                        <button
                          type="button"
                          disabled={isSupervisorBusy}
                          onClick={handleSupervisorPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isSupervisorBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Supervisor Page'
                            : 'Sign in with Google & Sync Supervisor Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'tapper' && (
                        <button
                          type="button"
                          disabled={isTapperBusy}
                          onClick={handleTapperPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isTapperBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Tapper Page'
                            : 'Sign in with Google & Sync Tapper Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'state' && (
                        <button
                          type="button"
                          disabled={isStateBusy}
                          onClick={handleStatePageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isStateBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync State Page'
                            : 'Sign in with Google & Sync State Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'scheme' && (
                        <button
                          type="button"
                          disabled={isSchemeBusy}
                          onClick={handleSchemePageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isSchemeBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Scheme Page'
                            : 'Sign in with Google & Sync Scheme Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'district' && (
                        <button
                          type="button"
                          disabled={isDistrictBusy}
                          onClick={handleDistrictPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isDistrictBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync District Page'
                            : 'Sign in with Google & Sync District Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'sector' && (
                        <button
                          type="button"
                          disabled={isSectorBusy}
                          onClick={handleSectorPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isSectorBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Sector Page'
                            : 'Sign in with Google & Sync Sector Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'area' && (
                        <button
                          type="button"
                          disabled={isAreaBusy}
                          onClick={handleAreaPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isAreaBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Area Page'
                            : 'Sign in with Google & Sync Area Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'site' && (
                        <button
                          type="button"
                          disabled={isSiteBusy}
                          onClick={handleSitePageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isSiteBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Site Page'
                            : 'Sign in with Google & Sync Site Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'tapping' && (
                        <button
                          type="button"
                          disabled={isTappingBusy}
                          onClick={handleTappingPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isTappingBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Tapping Page'
                            : 'Sign in with Google & Sync Tapping Page'}
                        </button>
                      )}
                      {activeMasterConfig.key === 'typeOfTapping' && (
                        <button
                          type="button"
                          disabled={isTypeOfTappingBusy}
                          onClick={handleTypeOfTappingPageSyncClick}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60"
                        >
                          {isTypeOfTappingBusy
                            ? 'Syncing...'
                            : accessToken
                            ? 'Sync Type of Tapping Page'
                            : 'Sign in with Google & Sync Type of Tapping Page'}
                        </button>
                      )}
                      <span className="text-xs text-slate-500 tabular-nums">{masterRows.length} entries</span>
                    </div>
                  </div>

                  {masterRows.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No custom {activeMasterConfig.label.toLowerCase()} entries created yet. Use the form above to add one.
                    </div>
                  ) : activeMasterConfig.isSiteDetailedForm ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-700">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold whitespace-nowrap">
                          <tr>
                            <th className="py-2.5 px-3">Site / Block Name</th>
                            <th className="py-2.5 px-3">Address</th>
                            <th className="py-2.5 px-3">Phone</th>
                            <th className="py-2.5 px-3">Scheme</th>
                            <th className="py-2.5 px-3">Tapping</th>
                            <th className="py-2.5 px-3">Type of Tapping</th>
                            <th className="py-2.5 px-3">Tapper</th>
                            <th className="py-2.5 px-3">First Day</th>
                            <th className="py-2.5 px-3 text-right">Trees</th>
                            <th className="py-2.5 px-3 text-right">Charge/Tree</th>
                            <th className="py-2.5 px-3">Supervisor</th>
                            <th className="py-2.5 px-3">State</th>
                            <th className="py-2.5 px-3">District</th>
                            <th className="py-2.5 px-3">Sector</th>
                            <th className="py-2.5 px-3">Area</th>
                            <th className="py-2.5 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {masterRows.map(m => (
                            <tr key={m.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">{m.name}</td>
                              <td className="py-2.5 px-3 text-slate-600">{m.address || '—'}</td>
                              <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">{m.codeOrPhone || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.scheme || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.tapping || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.typeOfTapping || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.tapper || '—'}</td>
                              <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                                {m.firstDayOfTapping ? formatDDMMYY(m.firstDayOfTapping) : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                                {typeof m.trees === 'number' ? formatNumber(m.trees) : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                                {typeof m.tappingChargePerTree === 'number' ? formatCurrency(m.tappingChargePerTree) : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.supervisor || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.stateName || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.districtName || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.sectorName || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.parentName || '—'}</td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleEditMasterClick(m)}
                                  className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMaster(activeMasterConfig.key, m)}
                                  className="text-rose-600 hover:text-rose-800 font-semibold"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-700">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                          <tr>
                            <th className="py-2.5 px-4">{activeMasterConfig.singular} Name</th>
                            {activeMasterConfig.includeStateSelect && (
                              <th className="py-2.5 px-4">State</th>
                            )}
                            {activeMasterConfig.includeDistrictSelect && (
                              <th className="py-2.5 px-4">District</th>
                            )}
                            {!activeMasterConfig.nameOnly && !activeMasterConfig.nameAndRemarksOnly && (
                              <>
                                <th className="py-2.5 px-4">{activeMasterConfig.parentLabel}</th>
                                {!activeMasterConfig.hideCode && (
                                  <th className="py-2.5 px-4">{activeMasterConfig.codeLabel}</th>
                                )}
                              </>
                            )}
                            {!activeMasterConfig.nameOnly && (
                              <th className="py-2.5 px-4">{activeMasterConfig.extraLabel}</th>
                            )}
                            <th className="py-2.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {masterRows.map(m => (
                            <tr key={m.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-4 font-semibold text-slate-900">{m.name}</td>
                              {activeMasterConfig.includeStateSelect && (
                                <td className="py-2.5 px-4 text-slate-600">{m.stateName || '—'}</td>
                              )}
                              {activeMasterConfig.includeDistrictSelect && (
                                <td className="py-2.5 px-4 text-slate-600">{m.districtName || '—'}</td>
                              )}
                              {!activeMasterConfig.nameOnly && !activeMasterConfig.nameAndRemarksOnly && (
                                <>
                                  <td className="py-2.5 px-4 text-slate-600">{m.parentName || '—'}</td>
                                  {!activeMasterConfig.hideCode && (
                                    <td className="py-2.5 px-4 tabular-nums text-slate-600">{m.codeOrPhone || '—'}</td>
                                  )}
                                </>
                              )}
                              {!activeMasterConfig.nameOnly && (
                                <td className="py-2.5 px-4 text-slate-600">{m.extraInfo || '—'}</td>
                              )}
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleEditMasterClick(m)}
                                  className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMaster(activeMasterConfig.key, m)}
                                  className="text-rose-600 hover:text-rose-800 font-semibold"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {existingValues.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h5 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        All Available {activeMasterConfig.label} Values ({existingValues.length})
                      </h5>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {existingValues.map(val => (
                        <span
                          key={val}
                          className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700"
                        >
                          {val}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })() : (
          /* Recently Created Entries Table for Sheet 1 / 2 / 3 */
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Recently Created ({createSheet === 'sheet1' ? 'Sheet 1 Tapping' : createSheet === 'sheet2' ? 'Sheet 2 Purchases' : 'Sheet 3 Job Works'})
                </h4>
                <p className="text-xs text-slate-500">Entries added here immediately update Overview, Reports, and Ledgers</p>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">{recentCreatedList.length} entries</span>
            </div>

            {recentCreatedList.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No custom entries created yet for this sheet. Use the form above to add one.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Site</th>
                      <th className="py-2.5 px-4">{createSheet === 'sheet2' ? 'Barrels / Dry Wt' : 'Worker / Tapper'}</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {createSheet === 'sheet1' && store.createdSheet1.map(r => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(r.isoDate)}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.siteBlock}</td>
                        <td className="py-2.5 px-4">{r.tapper} · {formatKg(r.latex)}</td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency(r.salary + r.incentive)}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => setEditingSheet1({ ...r })}
                            className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteOrRevert('sheet1', r.id, `${r.tapper} · ${r.siteBlock}`, r.isoDate, r.salary + r.incentive)}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                    {createSheet === 'sheet2' && store.createdSheet2.map(p => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(p.isoDate)}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{p.site}</td>
                        <td className="py-2.5 px-4 tabular-nums">{p.noOfBarrels} Bbls · {formatKg(p.dryWeight)}</td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency(p.amount)}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => setEditingSheet2({ ...p })}
                            className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteOrRevert('sheet2', p.id, p.site, p.isoDate, p.amount)}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                    {createSheet === 'sheet3' && store.createdSheet3.map(j => (
                      <tr key={j.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(j.isoDate)}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{j.site}</td>
                        <td className="py-2.5 px-4">{j.worker} · {j.jobType}</td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency(j.totalAmount)}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => setEditingSheet3({ ...j })}
                            className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteOrRevert('sheet3', j.id, `${j.worker} · ${j.site}`, j.isoDate, j.totalAmount)}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 2: EDIT                                           */}
      {/* ========================================================= */}
      {subTab === 'edit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit &amp; Manage Records</h3>
                <p className="text-xs text-slate-500">Search any record across Sheets 1, 2, or 3 to update values, revert edits, or delete entries</p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                <button
                  onClick={() => { setEditSheet('sheet1'); setEditPage(1); }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    editSheet === 'sheet1' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sheet 1 · Tapping
                </button>
                <button
                  onClick={() => { setEditSheet('sheet2'); setEditPage(1); }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    editSheet === 'sheet2' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sheet 2 · Purchase
                </button>
                <button
                  onClick={() => { setEditSheet('sheet3'); setEditPage(1); }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    editSheet === 'sheet3' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sheet 3 · Job Work
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search tapper, worker, site, or date..."
                  value={editSearch}
                  onChange={e => { setEditSearch(e.target.value); setEditPage(1); }}
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <select
                value={editSiteFilter}
                onChange={e => { setEditSiteFilter(e.target.value); setEditPage(1); }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:border-blue-600"
              >
                <option value="ALL">All Sites</option>
                {siteOptions.map(s => <option key={s} value={s}>{s}</option>)}
              </select>

              <label className="inline-flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-700 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={showModifiedOnly}
                  onChange={e => { setShowModifiedOnly(e.target.checked); setEditPage(1); }}
                  className="rounded border-slate-300"
                />
                <span>Show created &amp; edited entries only</span>
              </label>
            </div>
          </div>

          <div className="overflow-x-auto">
            {editSheet === 'sheet1' && (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Tapper</th>
                    <th className="py-3 px-4">Site // Block</th>
                    <th className="py-3 px-4 text-right">Trees</th>
                    <th className="py-3 px-4 text-right">Latex</th>
                    <th className="py-3 px-4 text-right">Salary</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedEditRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No matching Sheet 1 records found.
                      </td>
                    </tr>
                  ) : (
                    (paginatedEditRows as TappingRecord[]).map(r => {
                      const isCreated = createdS1Ids.has(r.id);
                      const isEdited = Boolean(store.editedSheet1[r.id]);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(r.isoDate || r.date)}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">{r.tapper}</td>
                          <td className="py-2.5 px-4 max-w-[220px] truncate">{r.siteBlock}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{r.noOfTrees}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{formatKg(r.latex)}</td>
                          <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency((r.salary || 0) + (r.incentive || 0))}</td>
                          <td className="py-2.5 px-4 text-slate-500">
                            {isCreated ? 'Created' : isEdited ? 'Edited' : 'Sheet'}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              onClick={() => setEditingSheet1({ ...r })}
                              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold mr-3"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleDeleteOrRevert('sheet1', r.id, `${r.tapper} · ${r.siteBlock}`, r.isoDate, r.salary + r.incentive)}
                              className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold"
                            >
                              {isEdited && !isCreated ? <RotateCcw className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                              <span>{isEdited && !isCreated ? 'Revert' : 'Delete'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {editSheet === 'sheet2' && (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Site</th>
                    <th className="py-3 px-4 text-right">Barrels</th>
                    <th className="py-3 px-4 text-right">Wet Wt</th>
                    <th className="py-3 px-4 text-right">DRC</th>
                    <th className="py-3 px-4 text-right">Dry Wt</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedEditRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500">
                        No matching Sheet 2 purchase records found.
                      </td>
                    </tr>
                  ) : (
                    (paginatedEditRows as PurchaseRecord[]).map(p => {
                      const isCreated = createdS2Ids.has(p.id);
                      const isEdited = Boolean(store.editedSheet2[p.id]);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(p.isoDate || p.date)}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{p.site}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{p.noOfBarrels}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{formatKg(p.wetWeight)}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{p.drc.toFixed(1)}%</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{formatKg(p.dryWeight)}</td>
                          <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency(p.amount)}</td>
                          <td className="py-2.5 px-4 text-slate-500">
                            {isCreated ? 'Created' : isEdited ? 'Edited' : 'Sheet'}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              onClick={() => setEditingSheet2({ ...p })}
                              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold mr-3"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleDeleteOrRevert('sheet2', p.id, p.site, p.isoDate, p.amount)}
                              className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold"
                            >
                              {isEdited && !isCreated ? <RotateCcw className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                              <span>{isEdited && !isCreated ? 'Revert' : 'Delete'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {editSheet === 'sheet3' && (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Site</th>
                    <th className="py-3 px-4">Worker</th>
                    <th className="py-3 px-4">Job Type</th>
                    <th className="py-3 px-4 text-right">Units</th>
                    <th className="py-3 px-4 text-right">Labor</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedEditRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500">
                        No matching Sheet 3 job work records found.
                      </td>
                    </tr>
                  ) : (
                    (paginatedEditRows as JobWorkRecord[]).map(j => {
                      const isCreated = createdS3Ids.has(j.id);
                      const isEdited = Boolean(store.editedSheet3[j.id]);
                      return (
                        <tr key={j.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(j.isoDate || j.date)}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{j.site}</td>
                          <td className="py-2.5 px-4">{j.worker}</td>
                          <td className="py-2.5 px-4">{j.jobType}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{j.unitsDone}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{formatCurrency(j.laborCost)}</td>
                          <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency(j.totalAmount)}</td>
                          <td className="py-2.5 px-4 text-slate-500">
                            {isCreated ? 'Created' : isEdited ? 'Edited' : 'Sheet'}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              onClick={() => setEditingSheet3({ ...j })}
                              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold mr-3"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleDeleteOrRevert('sheet3', j.id, `${j.worker} · ${j.site}`, j.isoDate, j.totalAmount)}
                              className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold"
                            >
                              {isEdited && !isCreated ? <RotateCcw className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                              <span>{isEdited && !isCreated ? 'Revert' : 'Delete'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              Page <strong className="text-slate-900">{safeEditPage}</strong> of <strong className="text-slate-900">{totalEditPages}</strong> ({formatNumber(filteredEditRows.length)} records)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setEditPage(Math.max(1, safeEditPage - 1))}
                disabled={safeEditPage === 1}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 disabled:opacity-40 hover:bg-slate-100"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setEditPage(Math.min(totalEditPages, safeEditPage + 1))}
                disabled={safeEditPage === totalEditPages}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 disabled:opacity-40 hover:bg-slate-100"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 3: ADVANCE (SYNCED WITH SHEET 4)                  */}
      {/* ========================================================= */}
      {subTab === 'advance' && (
        <div className="space-y-6">
          {sheet4StatusMsg && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{sheet4StatusMsg}</span>
              </div>
              <button type="button" onClick={() => setSheet4StatusMsg(null)} className="text-emerald-700 hover:text-emerald-900">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {sheet4ErrorMsg && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{sheet4ErrorMsg}</span>
              </div>
              <button type="button" onClick={() => setSheet4ErrorMsg(null)} className="text-rose-700 hover:text-rose-900">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Total Advances Given</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{formatCurrency(advanceSummary.totalGiven)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Repaid / Deducted</p>
              <p className="text-2xl font-bold text-emerald-700 tabular-nums">{formatCurrency(advanceSummary.totalRepaid)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Outstanding Advance Balance</p>
              <p className="text-2xl font-bold text-amber-700 tabular-nums">{formatCurrency(advanceSummary.netOutstanding)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Workers with Active Balance</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{advanceSummary.activeWorkersCount}</p>
            </div>
          </div>

          {/* Log Advance / Repayment Form */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingAdvanceId ? 'Edit Advance Entry' : 'Record Worker Advance / Repayment'}
                </h3>
                <p className="text-xs text-slate-500">
                  Entries are saved to Sheet4 of the database spreadsheet
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setAdvType('advance')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    advType === 'advance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Advance Given
                </button>
                <button
                  type="button"
                  onClick={() => setAdvType('repayment')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    advType === 'repayment' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Repayment / Deduction
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveAdvance} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Date</label>
                  <input
                    type="date"
                    value={advDate}
                    onChange={e => setAdvDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-semibold text-slate-700">Worker / Tapper Name</label>
                    <button
                      type="button"
                      onClick={() => void refreshTappersFromGoogleSheet()}
                      disabled={isLoadingSheetTappers}
                      title="Reload Tappers from Google Sheet Tapper page"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3 h-3 ${isLoadingSheetTappers ? 'animate-spin' : ''}`} />
                      <span>{isLoadingSheetTappers ? 'Loading...' : 'From Sheet'}</span>
                    </button>
                  </div>
                  <select
                    value={advWorker}
                    onChange={e => setAdvWorker(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="">
                      {isLoadingSheetTappers && advanceTapperOptions.length === 0
                        ? 'Loading Tappers from Tapper sheet...'
                        : advanceTapperOptions.length === 0
                        ? 'No tappers in Tapper sheet'
                        : 'Select Tapper'}
                    </option>
                    {advWorker && !advanceTapperOptions.includes(advWorker) && (
                      <option value={advWorker}>{advWorker}</option>
                    )}
                    {advanceTapperOptions.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  {tapperSheetError ? (
                    <p className="text-[11px] text-rose-600">{tapperSheetError}</p>
                  ) : hasLoadedSheetTappers ? (
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {advanceTapperOptions.length} tappers loaded from Google Sheet (Tapper)
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-semibold text-slate-700">Site (Optional)</label>
                    <button
                      type="button"
                      onClick={() => void refreshSitesFromGoogleSheet()}
                      disabled={isLoadingSheetSites}
                      title="Reload Sites from Google Sheet Site page"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3 h-3 ${isLoadingSheetSites ? 'animate-spin' : ''}`} />
                      <span>{isLoadingSheetSites ? 'Loading...' : 'From Sheet'}</span>
                    </button>
                  </div>
                  <select
                    value={advSite}
                    onChange={e => setAdvSite(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="">
                      {isLoadingSheetSites && advanceSiteOptions.length === 0
                        ? 'Loading Sites from Site sheet...'
                        : 'None / Optional'}
                    </option>
                    {advSite && !advanceSiteOptions.includes(advSite) && (
                      <option value={advSite}>{advSite}</option>
                    )}
                    {advanceSiteOptions.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  {siteSheetError ? (
                    <p className="text-[11px] text-rose-600">{siteSheetError}</p>
                  ) : hasLoadedSheetSites ? (
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {advanceSiteOptions.length} sites loaded from Google Sheet (Site)
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    placeholder="e.g. 1500"
                    value={advAmount}
                    onChange={e => setAdvAmount(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Payment Mode</label>
                  <select
                    value={advMode}
                    onChange={e => setAdvMode(e.target.value as AdvanceRecord['paymentMode'])}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Salary Deduction">Salary Deduction</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
                <div className="flex-1 space-y-1">
                  <label className="block font-semibold text-slate-700">Note / Reason</label>
                  <input
                    type="text"
                    placeholder="e.g. Weekly cash advance or salary settlement deduction"
                    value={advNote}
                    onChange={e => setAdvNote(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {editingAdvanceId && (
                    <button
                      type="button"
                      onClick={clearAdvanceForm}
                      className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel Edit
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSheet4Busy}
                    className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold whitespace-nowrap transition-colors"
                  >
                    {isSheet4Busy ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Worker Advance Balance Summary */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Worker Advance Balances</h4>
                <p className="text-xs text-slate-500">Net outstanding advance per worker across Sheet4 transactions</p>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">{advanceSummary.workers.length} workers</span>
            </div>

            {advanceSummary.workers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No advance records logged in Sheet4 yet. Record an advance above to track worker balances.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">Worker Name</th>
                      <th className="py-2.5 px-4 text-right">Entries</th>
                      <th className="py-2.5 px-4 text-right">Total Given</th>
                      <th className="py-2.5 px-4 text-right">Repaid / Deducted</th>
                      <th className="py-2.5 px-4 text-right">Outstanding Balance</th>
                      <th className="py-2.5 px-4 text-right">Quick Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {advanceSummary.workers.map(w => (
                      <tr key={w.workerName} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{w.workerName}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">{w.txCount}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">{formatCurrency(w.given)}</td>
                        <td className="py-2.5 px-4 text-right text-emerald-700 tabular-nums">{formatCurrency(w.repaid)}</td>
                        <td className={`py-2.5 px-4 text-right font-bold tabular-nums ${w.balance > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
                          {formatCurrency(w.balance)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {w.balance > 0 && (
                            <button
                              onClick={() => {
                                setEditingAdvanceId(null);
                                setEditingAdvanceSource(null);
                                setAdvWorker(resolveCanonicalOption(w.workerName, advanceTapperOptions));
                                setAdvSite('');
                                setAdvType('repayment');
                                setAdvAmount(String(w.balance));
                                setAdvMode('Salary Deduction');
                              }}
                              className="text-blue-600 hover:text-blue-800 font-semibold"
                            >
                              Settle Balance
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Advance Transaction Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Sheet4 Advance Transaction History</h4>
                <p className="text-xs text-slate-500">All advance issuances and repayments from Sheet4</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search worker or note..."
                    value={advSearch}
                    onChange={e => setAdvSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <select
                  value={advTypeFilter}
                  onChange={e => setAdvTypeFilter(e.target.value as 'ALL' | 'advance' | 'repayment')}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Types</option>
                  <option value="advance">Advance Given</option>
                  <option value="repayment">Repayment / Deduction</option>
                </select>
              </div>
            </div>

            {filteredAdvances.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No matching advance transactions found in Sheet4.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Worker</th>
                      <th className="py-2.5 px-4">Site</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Mode</th>
                      <th className="py-2.5 px-4">Note</th>
                      <th className="py-2.5 px-4">Source</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAdvances.map(a => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{formatDDMMYY(a.isoDate)}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{a.workerName}</td>
                        <td className="py-2.5 px-4 text-slate-600">{a.site || '-'}</td>
                        <td className={`py-2.5 px-4 font-medium ${a.type === 'advance' ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {a.type === 'advance' ? 'Advance Given' : 'Repayment'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{a.paymentMode}</td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-[200px] truncate">{a.note || '-'}</td>
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                          {a.source === 'sheet4' ? 'Sheet4' : 'Local'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatCurrency(a.amount)}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleEditAdvanceClick(a)}
                            className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteAdvanceClick(a)}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 4: REPORT                                         */}
      {/* ========================================================= */}
      {subTab === 'report' && (
        <div className="space-y-6">
          {/* Controls & Presets Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Data Entry &amp; Advance Settlement Report</h3>
                <p className="text-xs text-slate-500">Reconcile gross earned wages against advances and review all logged data entry changes</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(['THIS_MONTH', 'LAST_30', 'LAST_90', 'ALL'] as const).map(preset => (
                  <button
                    key={preset}
                    onClick={() => applyReportPreset(preset)}
                    className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors ${
                      repPreset === preset ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {preset === 'THIS_MONTH' ? 'This Month' : preset === 'LAST_30' ? 'Last 30 Days' : preset === 'LAST_90' ? 'Last 90 Days' : 'All Time'}
                  </button>
                ))}
                <button
                  onClick={handleExportAdvanceReportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  onClick={() => printReportElement('data-entry-report-container', `Data_Entry_Advance_Report_${getTodayIso()}`, 'landscape')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Report</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>From Date</span>
                </label>
                <input
                  type="date"
                  value={repStartDate}
                  onChange={e => { setRepStartDate(e.target.value); setRepPreset('CUSTOM'); }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>To Date</span>
                </label>
                <input
                  type="date"
                  value={repEndDate}
                  onChange={e => { setRepEndDate(e.target.value); setRepPreset('CUSTOM'); }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Worker / Tapper</label>
                <select
                  value={repWorker}
                  onChange={e => setRepWorker(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium"
                >
                  <option value="ALL">All Workers</option>
                  {reportWorkerOptions.map(w => <option key={w} value={w}>{w}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Site // Block</label>
                <select
                  value={repSite}
                  onChange={e => setRepSite(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium"
                >
                  <option value="ALL">All Sites</option>
                  {reportSiteOptions.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* 4-Column Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Gross Earned Wages</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{formatCurrency(reportData.totals.grossEarned)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Advances Given</p>
              <p className="text-2xl font-bold text-amber-700 tabular-nums">{formatCurrency(reportData.totals.advanceGiven)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Advances Repaid</p>
              <p className="text-2xl font-bold text-emerald-700 tabular-nums">{formatCurrency(reportData.totals.advanceRepaid)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Net Payable After Advance</p>
              <p className="text-2xl font-bold text-blue-700 tabular-nums">{formatCurrency(reportData.totals.netPayable)}</p>
            </div>
          </div>

          {/* Printable Consolidated Report Container */}
          <div id="data-entry-report-container" className="bg-white border border-slate-200 rounded-xl p-6 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">G &amp; G Rubbers Estate</p>
                <h3 className="text-lg font-bold text-slate-900">Worker Advance &amp; Data Entry Statement</h3>
              </div>
              <div className="text-xs text-slate-600 sm:text-right">
                <p>Period: {repStartDate || 'Start'} to {repEndDate || 'End'}</p>
                <p>Worker: {repWorker === 'ALL' ? 'All Workers' : repWorker} · Site: {repSite === 'ALL' ? 'All Sites' : repSite}</p>
              </div>
            </div>

            {/* Table 1: Worker Net Salary & Advance Reconciliation */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900">1. Worker Salary &amp; Advance Reconciliation</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-800 text-white font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Worker Name</th>
                      <th className="py-2.5 px-3 text-right">Tapping Wages</th>
                      <th className="py-2.5 px-3 text-right">Job Work Wages</th>
                      <th className="py-2.5 px-3 text-right">Gross Earned</th>
                      <th className="py-2.5 px-3 text-right">Advances Given</th>
                      <th className="py-2.5 px-3 text-right">Repaid</th>
                      <th className="py-2.5 px-3 text-right">Outstanding Adv.</th>
                      <th className="py-2.5 px-3 text-right">Net Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-slate-500">No worker earnings or advances match the selected filters.</td>
                      </tr>
                    ) : (
                      reportData.rows.map(r => (
                        <tr key={r.workerName} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-semibold text-slate-900">{r.workerName}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{formatCurrency(r.tappingWages)}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{formatCurrency(r.jobWorkWages)}</td>
                          <td className="py-2 px-3 text-right font-semibold tabular-nums">{formatCurrency(r.grossEarned)}</td>
                          <td className="py-2 px-3 text-right text-amber-700 tabular-nums">{formatCurrency(r.advanceGiven)}</td>
                          <td className="py-2 px-3 text-right text-emerald-700 tabular-nums">{formatCurrency(r.advanceRepaid)}</td>
                          <td className="py-2 px-3 text-right font-semibold tabular-nums">{formatCurrency(r.outstandingAdvance)}</td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums">{formatCurrency(r.netPayable)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-900 text-white font-bold">
                    <tr>
                      <td className="py-2.5 px-3" colSpan={3}>Total ({reportData.rows.length} workers)</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(reportData.totals.grossEarned)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(reportData.totals.advanceGiven)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(reportData.totals.advanceRepaid)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(reportData.totals.outstandingAdvance)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatCurrency(reportData.totals.netPayable)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Table 2: Advance Ledger */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900">2. Advance &amp; Repayment Transactions ({reportData.filteredAdv.length})</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Worker</th>
                      <th className="py-2.5 px-3">Site</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Mode</th>
                      <th className="py-2.5 px-3">Note</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.filteredAdv.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-500">No advance transactions in the selected period.</td>
                      </tr>
                    ) : (
                      reportData.filteredAdv.map(a => (
                        <tr key={a.id}>
                          <td className="py-2 px-3 whitespace-nowrap tabular-nums">{formatDDMMYY(a.isoDate)}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{a.workerName}</td>
                          <td className="py-2 px-3">{a.site || '-'}</td>
                          <td className={`py-2 px-3 font-medium ${a.type === 'advance' ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {a.type === 'advance' ? 'Advance Given' : 'Repayment'}
                          </td>
                          <td className="py-2 px-3">{a.paymentMode}</td>
                          <td className="py-2 px-3">{a.note || '-'}</td>
                          <td className="py-2 px-3 text-right font-semibold tabular-nums">{formatCurrency(a.amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Table 3: Data Entry Create & Edit Audit Trail */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900">3. Data Entry Create &amp; Edit Activity Log ({reportData.filteredAudit.length})</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Record Date</th>
                      <th className="py-2.5 px-3">Sheet</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Summary</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.filteredAudit.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">No created or edited entries recorded in the selected period.</td>
                      </tr>
                    ) : (
                      reportData.filteredAudit.map(item => (
                        <tr key={item.id}>
                          <td className="py-2 px-3 whitespace-nowrap tabular-nums">{formatDDMMYY(item.isoDate)}</td>
                          <td className="py-2 px-3 font-medium">
                            {item.sheetType === 'sheet1' ? 'Sheet 1 · Tapping' : item.sheetType === 'sheet2' ? 'Sheet 2 · Purchase' : 'Sheet 3 · Job Work'}
                          </td>
                          <td className="py-2 px-3 capitalize font-medium">{item.action}</td>
                          <td className="py-2 px-3">{item.summary}</td>
                          <td className="py-2 px-3 text-right font-semibold tabular-nums">{formatCurrency(item.amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 5: STAFF DETAILS (SYNCED WITH OFFICE PAGE)        */}
      {/* ========================================================= */}
      {subTab === 'staff' && (
        <div className="space-y-6">
          {officeStatusMsg && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{officeStatusMsg}</span>
              </div>
              <button type="button" onClick={() => setOfficeStatusMsg(null)} className="text-emerald-700 hover:text-emerald-900">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {officeErrorMsg && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{officeErrorMsg}</span>
              </div>
              <button type="button" onClick={() => setOfficeErrorMsg(null)} className="text-rose-700 hover:text-rose-900">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Google Sheet Office Connection & Sync Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900">Office Staff Directory (Google Sheet: Office)</p>
              <p className="text-xs text-slate-500">
                {accessToken
                  ? 'Connected via Google Sign-In · Employee details save directly to the "Office" page.'
                  : 'Syncing via Apps Script webhook · Sign in with Google for direct Office sheet access.'}
                {localPendingOfficeStaff.length > 0 && ` · ${localPendingOfficeStaff.length} pending local entry(s)`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void refreshOfficeStaffFromGoogleSheet()}
                disabled={isLoadingOfficeStaff}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOfficeStaff ? 'animate-spin' : ''}`} />
                <span>{isLoadingOfficeStaff ? 'Loading...' : 'Refresh Office Sheet'}</span>
              </button>
              {(localPendingOfficeStaff.length > 0 || (Boolean(accessToken) && officeMissingAllowedOffCount > 0)) && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDialog({
                      action: 'sync_office_staff',
                      title: 'Sync Staff & Allowed Off Days to Office Sheet',
                      description:
                        localPendingOfficeStaff.length > 0
                          ? `Push ${localPendingOfficeStaff.length} locally saved employee record(s) and Allowed Off Days to the "Office" page in Google Sheets?`
                          : `Add and fill the "Allowed Off Days" column for ${officeMissingAllowedOffCount} existing employee(s) on the "Office" page in Google Sheets?`,
                      confirmLabel: 'Sync to Office Sheet',
                      tone: 'primary'
                    })
                  }
                  disabled={isOfficeStaffBusy}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {localPendingOfficeStaff.length > 0
                    ? `Sync to Office Sheet (${localPendingOfficeStaff.length})`
                    : `Sync Allowed Off (${officeMissingAllowedOffCount})`}
                </button>
              )}
              {!accessToken && (
                <button
                  type="button"
                  onClick={() => void googleSignIn().catch(err => handleOfficeAuthError(err))}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>

          {!accessToken && officeNeedsScriptUpdate && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Update required to save &quot;Allowed Off Days&quot; column into the Office tab
                </p>
                <p className="text-amber-800">
                  Your deployed Apps Script webhook does not yet write the &quot;Allowed Off Days&quot; column to the Office page (values are still saved to Attendance &amp; Payroll). Sign in with Google or copy &amp; redeploy the updated Code.gs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(RECOMMENDED_APPS_SCRIPT_CODE)
                      .then(() => {
                        setCopiedOfficeCode(true);
                        window.setTimeout(() => setCopiedOfficeCode(false), 2500);
                      })
                      .catch(() => {});
                  }}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-950 font-semibold whitespace-nowrap"
                >
                  {copiedOfficeCode ? 'Copied Code.gs!' : 'Copy Updated Code.gs'}
                </button>
                <button
                  type="button"
                  onClick={() => void googleSignIn().catch(err => handleOfficeAuthError(err))}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap"
                >
                  Sign in with Google
                </button>
              </div>
            </div>
          )}

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Total Staff</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{staffSummary.total}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Active Employees</p>
              <p className="text-2xl font-bold text-emerald-700 tabular-nums">{staffSummary.active}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Departments</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{staffSummary.departmentsCount}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Active Monthly Payroll</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{formatCurrency(staffSummary.totalMonthlySalary)}</p>
            </div>
          </div>

          {/* Add / Edit Employee Details Form */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingStaffId ? 'Edit Employee Details' : 'Add Employee Details'}
                </h3>
                <p className="text-xs text-slate-500">
                  Employee records are saved directly to the Office page of the Google Sheet
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setStaffStatus('Active')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    staffStatus === 'Active' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setStaffStatus('Inactive')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    staffStatus === 'Inactive' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Inactive
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveStaffMember} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Employee Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rajesh Kumar"
                    value={staffName}
                    onChange={e => setStaffName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Role / Designation</label>
                  <input
                    type="text"
                    placeholder="e.g. Office Manager, Accountant, Field Officer"
                    value={staffRole}
                    onChange={e => setStaffRole(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Department</label>
                  <input
                    type="text"
                    placeholder="e.g. Administration, Accounts, Operations"
                    value={staffDepartment}
                    onChange={e => setStaffDepartment(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Phone Number</label>
                  <input
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={staffPhone}
                    onChange={e => setStaffPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    placeholder="e.g. rajesh@example.com"
                    value={staffEmail}
                    onChange={e => setStaffEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Joining Date</label>
                  <input
                    type="date"
                    value={staffJoiningDate}
                    onChange={e => setStaffJoiningDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Salary (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 18000"
                    value={staffSalary}
                    onChange={e => setStaffSalary(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Allowed Off Days / Month</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="31"
                    placeholder="e.g. 2"
                    value={staffAllowedOffDays}
                    onChange={e => setStaffAllowedOffDays(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-4 space-y-1">
                  <label className="block font-semibold text-slate-700">Address</label>
                  <input
                    type="text"
                    placeholder="Residential address"
                    value={staffAddress}
                    onChange={e => setStaffAddress(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="lg:col-span-5 space-y-1">
                  <label className="block font-semibold text-slate-700">Remarks / Notes</label>
                  <input
                    type="text"
                    placeholder="Optional notes (ID proof ref, emergency contact, bank ref, etc.)"
                    value={staffRemarks}
                    onChange={e => setStaffRemarks(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="lg:col-span-3 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={clearStaffForm}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{editingStaffId ? 'Cancel Edit' : 'Reset'}</span>
                  </button>
                  <button
                    type="submit"
                    disabled={isOfficeStaffBusy}
                    className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold whitespace-nowrap transition-colors"
                  >
                    {isOfficeStaffBusy
                      ? 'Saving...'
                      : editingStaffId
                      ? 'Update Employee'
                      : 'Save Employee'}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Office Staff Directory Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Employee Roster</h4>
                <p className="text-xs text-slate-500 tabular-nums">
                  {filteredOfficeStaff.length} of {allOfficeStaff.length} employee record(s) from Office page
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search name, role, phone..."
                    value={staffSearch}
                    onChange={e => setStaffSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <select
                  value={staffStatusFilter}
                  onChange={e => setStaffStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
                <button
                  type="button"
                  onClick={handleExportOfficeStaffCsv}
                  disabled={filteredOfficeStaff.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 font-semibold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {isLoadingOfficeStaff && !hasLoadedOfficeStaff ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredOfficeStaff.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No employee details saved in the Office page yet. Add your first employee above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">Employee Name</th>
                      <th className="py-2.5 px-4">Role / Designation</th>
                      <th className="py-2.5 px-4">Department</th>
                      <th className="py-2.5 px-4">Phone</th>
                      <th className="py-2.5 px-4">Email</th>
                      <th className="py-2.5 px-4">Joining Date</th>
                      <th className="py-2.5 px-4 text-right">Salary</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Allowed Off</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Source</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOfficeStaff.map(emp => (
                      <tr key={emp.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">
                          <div>{emp.name}</div>
                          {emp.address && (
                            <div className="text-[11px] font-normal text-slate-500 truncate max-w-[180px]">
                              {emp.address}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{emp.role || '-'}</td>
                        <td className="py-2.5 px-4 text-slate-600">{emp.department || '-'}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">{emp.phone || '-'}</td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-[160px] truncate">{emp.email || '-'}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums">
                          {emp.joiningDate ? formatDDMMYY(emp.joiningDate) : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                          {emp.salary > 0 ? formatCurrency(emp.salary) : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          {emp.allowedOffDays !== undefined ? emp.allowedOffDays : 2} days/mo
                        </td>
                        <td className={`py-2.5 px-4 font-semibold whitespace-nowrap ${emp.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {emp.status}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                          {emp.source === 'office' ? 'Office Sheet' : 'Local'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEditOfficeStaffClick(emp)}
                            className="text-blue-600 hover:text-blue-800 font-semibold mr-3"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteOfficeStaffClick(emp)}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* EDIT RECORD MODALS (SHEET 1, 2, 3)                        */}
      {/* ========================================================= */}
      {editingSheet1 && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setEditingSheet1(null); }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Sheet 1 Tapping Entry</h3>
              <button onClick={() => setEditingSheet1(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditSheet1} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={editingSheet1.isoDate}
                    onChange={e => setEditingSheet1({ ...editingSheet1, isoDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tapper</label>
                  <input
                    type="text"
                    list="de-workers-list"
                    value={editingSheet1.tapper}
                    onChange={e => setEditingSheet1({ ...editingSheet1, tapper: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site // Block</label>
                  <input
                    type="text"
                    list="de-sites-list"
                    value={editingSheet1.siteBlock}
                    onChange={e => setEditingSheet1({ ...editingSheet1, siteBlock: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Trees</label>
                  <input
                    type="number"
                    value={editingSheet1.noOfTrees}
                    onChange={e => setEditingSheet1({ ...editingSheet1, noOfTrees: parseInt(e.target.value, 10) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Latex (Kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingSheet1.latex}
                    onChange={e => setEditingSheet1({ ...editingSheet1, latex: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Scrap (Kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingSheet1.scrap}
                    onChange={e => setEditingSheet1({ ...editingSheet1, scrap: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Salary (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet1.salary}
                    onChange={e => setEditingSheet1({ ...editingSheet1, salary: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Incentive (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet1.incentive}
                    onChange={e => setEditingSheet1({ ...editingSheet1, incentive: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Supervisor</label>
                  <input
                    type="text"
                    value={editingSheet1.supervisor}
                    onChange={e => setEditingSheet1({ ...editingSheet1, supervisor: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Scheme</label>
                  <input
                    type="text"
                    value={editingSheet1.scheme}
                    onChange={e => setEditingSheet1({ ...editingSheet1, scheme: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Remark</label>
                  <input
                    type="text"
                    value={editingSheet1.remark}
                    onChange={e => setEditingSheet1({ ...editingSheet1, remark: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSheet1(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingSheet2 && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setEditingSheet2(null); }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Sheet 2 Purchase Entry</h3>
              <button onClick={() => setEditingSheet2(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditSheet2} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={editingSheet2.isoDate}
                    onChange={e => setEditingSheet2({ ...editingSheet2, isoDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Site</label>
                  <input
                    type="text"
                    list="de-sites-list"
                    value={editingSheet2.site}
                    onChange={e => setEditingSheet2({ ...editingSheet2, site: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Barrels</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingSheet2.noOfBarrels}
                    onChange={e => setEditingSheet2({ ...editingSheet2, noOfBarrels: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Wet Weight (Kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingSheet2.wetWeight}
                    onChange={e => setEditingSheet2({ ...editingSheet2, wetWeight: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">DRC (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet2.drc}
                    onChange={e => setEditingSheet2({ ...editingSheet2, drc: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dry Weight (Kg)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet2.dryWeight}
                    onChange={e => setEditingSheet2({ ...editingSheet2, dryWeight: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Rate (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet2.rate}
                    onChange={e => setEditingSheet2({ ...editingSheet2, rate: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet2.amount}
                    onChange={e => setEditingSheet2({ ...editingSheet2, amount: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums font-semibold"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSheet2(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingSheet3 && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setEditingSheet3(null); }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Sheet 3 Job Work Entry</h3>
              <button onClick={() => setEditingSheet3(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditSheet3} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={editingSheet3.isoDate}
                    onChange={e => setEditingSheet3({ ...editingSheet3, isoDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site</label>
                  <input
                    type="text"
                    list="de-sites-list"
                    value={editingSheet3.site}
                    onChange={e => setEditingSheet3({ ...editingSheet3, site: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Worker Name</label>
                  <input
                    type="text"
                    list="de-workers-list"
                    value={editingSheet3.worker}
                    onChange={e => setEditingSheet3({ ...editingSheet3, worker: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Job Type</label>
                  <input
                    type="text"
                    list="de-jobtypes-list"
                    value={editingSheet3.jobType}
                    onChange={e => setEditingSheet3({ ...editingSheet3, jobType: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Units Done</label>
                  <input
                    type="number"
                    value={editingSheet3.unitsDone}
                    onChange={e => setEditingSheet3({ ...editingSheet3, unitsDone: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Labor Cost (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet3.laborCost}
                    onChange={e => {
                      const labor = parseFloat(e.target.value) || 0;
                      setEditingSheet3({
                        ...editingSheet3,
                        laborCost: labor,
                        totalAmount: Math.round((labor + (editingSheet3.materialCost || 0) + (editingSheet3.otherExp || 0)) * 100) / 100
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Material Cost (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet3.materialCost}
                    onChange={e => {
                      const mat = parseFloat(e.target.value) || 0;
                      setEditingSheet3({
                        ...editingSheet3,
                        materialCost: mat,
                        totalAmount: Math.round(((editingSheet3.laborCost || 0) + mat + (editingSheet3.otherExp || 0)) * 100) / 100
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingSheet3.totalAmount}
                    onChange={e => setEditingSheet3({ ...editingSheet3, totalAmount: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg tabular-nums font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={editingSheet3.remarks}
                  onChange={e => setEditingSheet3({ ...editingSheet3, remarks: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSheet3(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Google Sheets Sheet4 Update / Delete / Sync */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget && !isSheet4Busy) setConfirmDialog(null); }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{confirmDialog.title}</h3>
              <button
                type="button"
                disabled={isSheet4Busy}
                onClick={() => setConfirmDialog(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-5 text-xs text-slate-700">
              <p className="leading-relaxed text-sm text-slate-700">{confirmDialog.description}</p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSheet4Busy}
                  onClick={() => setConfirmDialog(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSheet4Busy}
                  onClick={async () => {
                    const current = confirmDialog;
                    setConfirmDialog(null);
                    if (current.action === 'update' && current.record) {
                      await executeUpdateInSheet4(current.record);
                    } else if (current.action === 'update_master' && current.masterUpdatePayload) {
                      await executeUpdateMaster(
                        current.masterUpdatePayload.category,
                        current.masterUpdatePayload.record,
                        current.masterUpdatePayload.previousName
                      );
                    } else if (current.action === 'delete' && current.record) {
                      await executeDeleteInSheet4(current.record);
                    } else if (current.action === 'sync') {
                      await executeSyncLocalToSheet4();
                    } else if (current.action === 'delete_supervisor' && current.supervisorRecord) {
                      await executeDeleteSupervisor(current.supervisorRecord);
                    } else if (current.action === 'sync_supervisors') {
                      await executeSyncSupervisorsToGoogleSheet();
                    } else if (current.action === 'delete_tapper' && current.tapperRecord) {
                      await executeDeleteTapper(current.tapperRecord);
                    } else if (current.action === 'sync_tappers') {
                      await executeSyncTappersToGoogleSheet();
                    } else if (current.action === 'delete_state' && current.stateRecord) {
                      await executeDeleteState(current.stateRecord);
                    } else if (current.action === 'sync_states') {
                      await executeSyncStatesToGoogleSheet();
                    } else if (current.action === 'delete_scheme' && current.schemeRecord) {
                      await executeDeleteScheme(current.schemeRecord);
                    } else if (current.action === 'sync_schemes') {
                      await executeSyncSchemesToGoogleSheet();
                    } else if (current.action === 'delete_district' && current.districtRecord) {
                      await executeDeleteDistrict(current.districtRecord);
                    } else if (current.action === 'sync_districts') {
                      await executeSyncDistrictsToGoogleSheet();
                    } else if (current.action === 'delete_sector' && current.sectorRecord) {
                      await executeDeleteSector(current.sectorRecord);
                    } else if (current.action === 'sync_sectors') {
                      await executeSyncSectorsToGoogleSheet();
                    } else if (current.action === 'delete_area' && current.areaRecord) {
                      await executeDeleteArea(current.areaRecord);
                    } else if (current.action === 'sync_areas') {
                      await executeSyncAreasToGoogleSheet();
                    } else if (current.action === 'delete_site' && current.siteRecord) {
                      await executeDeleteSite(current.siteRecord);
                    } else if (current.action === 'sync_sites') {
                      await executeSyncSitesToGoogleSheet();
                    } else if (current.action === 'delete_tapping' && current.tappingRecord) {
                      await executeDeleteTapping(current.tappingRecord);
                    } else if (current.action === 'sync_tappings') {
                      await executeSyncTappingsToGoogleSheet();
                    } else if (current.action === 'delete_type_of_tapping' && current.typeOfTappingRecord) {
                      await executeDeleteTypeOfTapping(current.typeOfTappingRecord);
                    } else if (current.action === 'sync_type_of_tappings') {
                      await executeSyncTypeOfTappingsToGoogleSheet();
                    } else if (current.action === 'update_office_staff' && current.officeStaffRecord) {
                      await executeUpdateOfficeStaff(current.officeStaffRecord);
                    } else if (current.action === 'delete_office_staff' && current.officeStaffRecord) {
                      await executeDeleteOfficeStaff(current.officeStaffRecord);
                    } else if (current.action === 'sync_office_staff') {
                      await executeSyncOfficeStaffToGoogleSheet();
                    }
                  }}
                  className={`px-5 py-2 rounded-lg text-white font-semibold ${
                    confirmDialog.tone === 'danger'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {confirmDialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
