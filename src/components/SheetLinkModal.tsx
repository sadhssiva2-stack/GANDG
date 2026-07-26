import React, { useState } from 'react';
import { FileSpreadsheet, Link2, Upload, RefreshCw, X, CheckCircle2, AlertCircle } from 'lucide-react';
import Papa from 'papaparse';
import { TappingRecord } from '../types';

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

  if (!isOpen) return null;

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput) return;
    await onSyncWithUrl(urlInput);
    onClose();
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileError(null);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const rawRows = results.data as any[];
          if (!rawRows || rawRows.length === 0) {
            setFileError('CSV file appears empty or invalid.');
            return;
          }

          const records: TappingRecord[] = rawRows.map((r, idx) => {
            const rawDate = r['DATE'] || r['date'] || '';
            let isoDate = rawDate;
            if (rawDate.includes('/')) {
              const parts = rawDate.split('/');
              if (parts.length === 3) {
                const m = parts[0].padStart(2, '0');
                const d = parts[1].padStart(2, '0');
                let y = parts[2];
                if (y.length === 2) y = '20' + y;
                isoDate = `${y}-${m}-${d}`;
              }
            }

            const cleanNum = (val: any) => {
              if (!val) return 0;
              const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
              return isNaN(n) ? 0 : n;
            };

            return {
              id: `csv-${idx + 1}`,
              date: rawDate,
              isoDate,
              tapper: r['NAME OF TAPPER'] || r['tapper'] || 'Unknown',
              siteBlock: r['SITE//BLOCK'] || r['siteBlock'] || 'Unspecified',
              noOfTrees: cleanNum(r['NO OF TREES'] || r['noOfTrees']),
              latex: cleanNum(r['LATEX'] || r['latex']),
              scrap: cleanNum(r['SCRAP'] || r['scrap']),
              salary: cleanNum(r['SALARY'] || r['salary']),
              incentive: cleanNum(r['INCENTIVE'] || r['incentive']),
              remark: r['REMARK'] || '',
              supervisor: r['SUPERVISOR'] || 'SUBASH',
              area: r['AREA'] || '',
              tapping: r['TAPPING'] || 'D3',
              scheme: r['scheme'] || r['SCHEME'] || 'ADOPTION',
              district: r['DISTRICT'] || 'KOLLAM'
            };
          });

          onFileUpload(records);
          onClose();
        } catch (err: any) {
          setFileError(err?.message || 'Error parsing CSV file');
        }
      },
      error: (err) => {
        setFileError(err.message);
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden text-slate-900">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center space-x-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-400" />
            <h3 className="text-base font-bold uppercase tracking-wide">Google Sheet Sync & Import</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Status Banner */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <div className="flex-1">
              <span className="font-bold text-slate-900 block">Current Connection Source:</span>
              <span className="text-slate-600 text-[11px] font-medium">
                {dataSource === 'live_google_sheet'
                  ? 'Active Live Connection to Google Sheet'
                  : 'Cached Offline Sheet Data'}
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
              Must be set to "Anyone with the link can view" in Google Sheets.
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

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="flex-shrink mx-3 text-[10px] uppercase font-bold text-slate-400">OR</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          {/* Section 2: CSV File Upload */}
          <div className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
              2. Direct CSV File Import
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
