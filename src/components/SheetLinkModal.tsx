import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Link2,
  Upload,
  RefreshCw,
  X,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Code2,
  Send
} from 'lucide-react';
import { TappingRecord } from '../types';
import { parseCsvToRecords } from '../utils/csvParser';
import {
  DEFAULT_APPS_SCRIPT_URL,
  RECOMMENDED_APPS_SCRIPT_CODE,
  AppsScriptConfig,
  AppsScriptTestResult,
  fetchAppsScriptConfig,
  saveAppsScriptConfig,
  testAppsScriptConnection,
  syncWithAppsScript
} from '../utils/appsScriptSync';

interface SheetLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSheetUrl: string;
  onSyncWithUrl: (url: string) => Promise<void>;
  onFileUpload: (records: TappingRecord[]) => void;
  isSyncing: boolean;
  dataSource: string;
}

export const SheetLinkModal: React.FC<SheetLinkModalProps> = ({
  isOpen,
  onClose,
  currentSheetUrl,
  onSyncWithUrl,
  onFileUpload,
  isSyncing,
  dataSource
}) => {
  const [urlInput, setUrlInput] = useState(currentSheetUrl);
  const [fileError, setFileError] = useState<string | null>(null);

  // Apps Script Auto-Sync Webhook state
  const [scriptUrl, setScriptUrl] = useState<string>(DEFAULT_APPS_SCRIPT_URL);
  const [autoSync, setAutoSync] = useState<boolean>(true);
  const [scriptConfig, setScriptConfig] = useState<AppsScriptConfig | null>(null);
  const [testResult, setTestResult] = useState<AppsScriptTestResult | null>(null);
  const [isTestingScript, setIsTestingScript] = useState<boolean>(false);
  const [isPushingScript, setIsPushingScript] = useState<boolean>(false);
  const [scriptActionMsg, setScriptActionMsg] = useState<{ tone: 'success' | 'error' | 'warn'; text: string } | null>(null);
  const [showCodeSnippet, setShowCodeSnippet] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  useEffect(() => {
    setUrlInput(currentSheetUrl);
  }, [currentSheetUrl]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setScriptActionMsg(null);
    fetchAppsScriptConfig().then(cfg => {
      if (cancelled) return;
      setScriptConfig(cfg);
      setScriptUrl(cfg.url || DEFAULT_APPS_SCRIPT_URL);
      setAutoSync(cfg.autoSync);
    });
    setIsTestingScript(true);
    testAppsScriptConnection().then(res => {
      if (cancelled) return;
      setTestResult(res);
      setIsTestingScript(false);
    }).catch(() => {
      if (!cancelled) setIsTestingScript(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput) return;
    await onSyncWithUrl(urlInput);
    onClose();
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFileError(null);
    try {
      const csvText = await file.text();
      const records = parseCsvToRecords(csvText);
      if (!records || records.length === 0) {
        setFileError('CSV file appears empty or contains no valid tapping rows.');
        return;
      }

      onFileUpload(records);
      onClose();
    } catch (err: any) {
      setFileError(err?.message || 'Error parsing CSV file');
    }
  };

  const handleSaveAndTestScript = async () => {
    setIsTestingScript(true);
    setScriptActionMsg(null);
    try {
      const saved = await saveAppsScriptConfig(scriptUrl || DEFAULT_APPS_SCRIPT_URL, autoSync);
      setScriptConfig(saved);
      const res = await testAppsScriptConnection(saved.url);
      setTestResult(res);
      if (res.connected) {
        setScriptActionMsg({ tone: 'success', text: res.message });
      } else if (res.accessDenied) {
        setScriptActionMsg({ tone: 'warn', text: res.message });
      } else {
        setScriptActionMsg({ tone: 'error', text: res.message });
      }
    } catch (err: any) {
      setScriptActionMsg({ tone: 'error', text: err?.message || 'Failed to save Apps Script settings' });
    } finally {
      setIsTestingScript(false);
    }
  };

  const handlePushPendingNow = async (forceResync: boolean = false) => {
    setIsPushingScript(true);
    setScriptActionMsg(null);
    try {
      await saveAppsScriptConfig(scriptUrl || DEFAULT_APPS_SCRIPT_URL, autoSync);
      const res = await syncWithAppsScript({ action: 'syncStore', forceResync });
      if (res.config) setScriptConfig(res.config);
      if (res.success) {
        setScriptActionMsg({ tone: 'success', text: res.message });
        await onSyncWithUrl(urlInput || currentSheetUrl);
      } else if (res.accessDenied) {
        setScriptActionMsg({ tone: 'warn', text: res.message });
      } else {
        setScriptActionMsg({ tone: 'error', text: res.message });
      }
    } catch (err: any) {
      setScriptActionMsg({ tone: 'error', text: err?.message || 'Apps Script push failed' });
    } finally {
      setIsPushingScript(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(RECOMMENDED_APPS_SCRIPT_CODE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setShowCodeSnippet(true);
    }
  };

  const sourceLabel =
    dataSource.startsWith('live_')
      ? 'Active Live Connection to Google Sheet'
      : dataSource === 'custom_csv_upload'
      ? 'Custom CSV File Imported'
      : dataSource === 'idb_cache' || dataSource === 'local_cache'
      ? 'Cached Offline Sheet Data'
      : 'Bundled Estate Dataset';

  const isAccessDenied =
    testResult?.accessDenied ||
    scriptConfig?.lastSyncStatus === 'access_denied';

  const isConnected =
    testResult?.connected ||
    (scriptConfig?.lastSyncStatus === 'connected' && !isAccessDenied);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] shadow-2xl overflow-hidden text-slate-900 flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900 text-white shrink-0">
          <div className="flex items-center space-x-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-400" />
            <h3 className="text-base font-bold uppercase tracking-wide">Google Sheet Sync &amp; Apps Script</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Status Banner */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <div className="flex-1">
              <span className="font-bold text-slate-900 block">Current Connection Source:</span>
              <span className="text-slate-600 text-[11px] font-medium">
                {sourceLabel}
              </span>
            </div>
          </div>

          {/* Section 1: Live Google Sheet URL */}
          <form onSubmit={handleUrlSubmit} className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
              1. Connect via Google Sheet Share URL
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={urlInput}
                onChange={e => setUrlInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-medium"
              />
            </div>
            <p className="text-[11px] text-slate-500 font-medium">
              Must be set to &quot;Anyone with the link can view&quot; in Google Sheets.
            </p>

            <button
              type="submit"
              disabled={isSyncing}
              className="w-full flex items-center justify-center space-x-2 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-all disabled:opacity-50 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Fetching Live Google Sheet...' : 'Fetch & Sync Google Sheet'}</span>
            </button>
          </form>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                2. Apps Script Auto-Sync Webhook (/exec)
              </label>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  isTestingScript
                    ? 'bg-slate-100 text-slate-600 border-slate-200'
                    : isConnected
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : isAccessDenied
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {isTestingScript
                  ? 'Checking...'
                  : isConnected
                  ? 'Webhook Connected'
                  : isAccessDenied
                  ? '403 Access Denied'
                  : 'Configured'}
              </span>
            </div>

            <input
              type="text"
              value={scriptUrl}
              onChange={e => setScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />

            <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={e => setAutoSync(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Automatically sync new Data Entry records (Sheets 1–4, Scheme, State, District, Sector, Area, Site, Tapper, Supervisor, Tapping &amp; Type of Tapping) to Google Sheets</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleSaveAndTestScript}
                disabled={isTestingScript || isPushingScript}
                className="flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isTestingScript ? 'animate-spin' : ''}`} />
                <span>{isTestingScript ? 'Testing /exec...' : 'Save & Test Webhook'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePushPendingNow(false)}
                disabled={isTestingScript || isPushingScript}
                className="flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isPushingScript ? 'Pushing Data...' : 'Push Pending Data Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePushPendingNow(true)}
                disabled={isTestingScript || isPushingScript}
                className="flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                title="Re-push all local records (including existing Site rows) so updated columns sync to Google Sheet"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isPushingScript ? 'animate-spin' : ''}`} />
                <span>{isPushingScript ? 'Re-Syncing...' : 'Re-Sync All Records'}</span>
              </button>
            </div>

            {isAccessDenied && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Action Required in Google Apps Script (403 Access Denied)</span>
                </div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  Your Apps Script URL is connected to this app, but Google currently blocks requests with HTTP 403.
                  To enable automatic sync: open your Apps Script project &rarr; <strong>Deploy &rarr; Manage deployments</strong> &rarr;
                  click the <strong>Edit (pencil)</strong> icon &rarr; set <strong>Who has access</strong> to <strong>Anyone</strong> &rarr; click <strong>Deploy</strong>.
                </p>
              </div>
            )}

            {scriptActionMsg && !isAccessDenied && (
              <div
                className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                  scriptActionMsg.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : scriptActionMsg.tone === 'warn'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {scriptActionMsg.tone === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{scriptActionMsg.text}</span>
              </div>
            )}

            {testResult?.connected && !scriptActionMsg && (
              <div className="p-2.5 rounded-lg border bg-emerald-50 border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{testResult.message}</span>
              </div>
            )}

            {/* Recommended Code.gs drawer */}
            <div className="pt-1">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowCodeSnippet(v => !v)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 hover:text-blue-800"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{showCodeSnippet ? 'Hide Code.gs (All Sheets, Masters, Task Management, Job & Materials Auto-Sync)' : 'View Updated Code.gs (All Sheets, Masters, Task Management, Job & Materials Auto-Sync)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCode ? 'Copied Code.gs' : 'Copy Code.gs'}</span>
                </button>
              </div>
              {showCodeSnippet && (
                <pre className="mt-2 p-3 rounded-lg bg-slate-950 text-slate-100 text-[10px] leading-relaxed overflow-x-auto max-h-48 font-mono">
                  {RECOMMENDED_APPS_SCRIPT_CODE}
                </pre>
              )}
            </div>
          </div>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="flex-shrink mx-3 text-[10px] uppercase font-bold text-slate-400">OR</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          {/* Section 3: CSV File Upload */}
          <div className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
              3. Direct CSV File Import
            </label>
            <label className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors group bg-slate-50">
              <Upload className="w-6 h-6 text-slate-400 group-hover:text-blue-600 transition-colors mb-1" />
              <span className="text-xs font-bold text-slate-800">Click to upload .csv file</span>
              <span className="text-[10px] text-slate-500 mt-0.5">Accepts standard plantation harvest exports</span>
              <input type="file" accept=".csv" onChange={handleCsvFileChange} className="hidden" />
            </label>

            {fileError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>{fileError}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
