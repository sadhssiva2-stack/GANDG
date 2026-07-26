import React from 'react';
import { ActiveTab } from '../types';
import { 
  TreePine, 
  BarChart3, 
  MapPin, 
  UserCheck, 
  CalendarDays, 
  Table, 
  Sparkles, 
  RefreshCw, 
  Link2, 
  Download, 
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  FileText,
  Printer
} from 'lucide-react';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onRefresh: () => void;
  onOpenSheetModal: () => void;
  onExport: () => void;
  onOpenAiInsights: () => void;
  isSyncing: boolean;
  dataSource: string;
  totalRecords: number;
  lastSyncedAt: string | null;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onRefresh,
  onOpenSheetModal,
  onExport,
  onOpenAiInsights,
  isSyncing,
  dataSource,
  totalRecords,
  lastSyncedAt
}) => {
  return (
    <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30 shadow-sm">
      {/* Top Banner Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Logo & Title */}
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shadow-md">
            <TreePine className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base font-bold tracking-tight text-white uppercase">G AND G RUBBERS</h1>
              <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-bold bg-green-500/20 text-green-400 border border-green-500/30 rounded uppercase tracking-wider">
                LIVE
              </span>
            </div>
            <p className="text-xs text-slate-400 flex items-center space-x-2">
              <span>Google Sheet Connected</span>
              <span>•</span>
              <span className="text-blue-400 font-medium">{totalRecords} Records Logged</span>
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-2 sm:space-x-3 w-full md:w-auto justify-end">
          {/* Sync status pill */}
          <button
            onClick={onOpenSheetModal}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition-colors"
            title="Google Sheet Link Configuration"
          >
            {dataSource === 'live_google_sheet' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span className="max-w-[120px] sm:max-w-[180px] truncate font-medium">
              {dataSource === 'live_google_sheet' ? 'Live Google Sheet' : 'Cached Sheet Data'}
            </span>
            <Link2 className="w-3 h-3 text-slate-400" />
          </button>

          {/* Refresh Button */}
          <button
            onClick={onRefresh}
            disabled={isSyncing}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition-colors disabled:opacity-50"
            title="Re-sync from Google Sheet"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-blue-400' : 'text-slate-400'}`} />
            <span className="hidden sm:inline font-medium">Sync</span>
          </button>

          {/* AI Insights Button */}
          <button
            onClick={onOpenAiInsights}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-200" />
            <span>AI Insights</span>
          </button>

          {/* Export CSV Button */}
          <button
            onClick={onExport}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors"
            title="Export CSV Report"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-slate-900 border-t border-slate-800 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center space-x-1 sm:space-x-2 overflow-x-auto no-scrollbar py-2">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'overview'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Executive Overview</span>
          </button>

          <button
            onClick={() => setActiveTab('site_block')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'site_block'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Site // Block Wise</span>
          </button>

          <button
            onClick={() => setActiveTab('report')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'report'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4 text-emerald-400" />
            <span>A4 Sheet Report</span>
          </button>

          <button
            onClick={() => setActiveTab('tapper')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'tapper'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Tapper Wise Report</span>
          </button>

          <button
            onClick={() => setActiveTab('date')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'date'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>Date Wise Trends</span>
          </button>

          <button
            onClick={() => setActiveTab('ledger')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'ledger'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Table className="w-4 h-4" />
            <span>Full Data Ledger</span>
          </button>
        </div>
      </div>
    </header>
  );
};
