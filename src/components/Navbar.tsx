import React, { useState } from 'react';
import { ActiveTab, AuthUser } from '../types';
import {
  TreePine,
  BarChart3,
  MapPin,
  UserCheck,
  CalendarDays,
  CalendarCheck2,
  CalendarClock,
  Table,
  Sparkles,
  RefreshCw,
  Link2,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  FileText,
  ShoppingBag,
  Briefcase,
  ClipboardEdit,
  Droplets,
  FileBarChart2,
  ClipboardList,
  Scale,
  UserPlus,
  LogOut,
  KeyRound,
  Menu,
  X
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
  currentUser: AuthUser;
  onLogout: () => void;
  onOpenChangePassword: () => void;
}

interface NavItem {
  id: ActiveTab;
  label: string;
  meta?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'core' | 'sheets' | 'operations';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Executive Overview', icon: BarChart3, group: 'core' },
  { id: 'user_management', label: 'User Registration', icon: UserPlus, group: 'core' },
  { id: 'attendance', label: 'Attendance & Payroll', icon: CalendarClock, group: 'core' },
  { id: 'data_entry', label: 'Data Entry', icon: ClipboardEdit, group: 'core' },
  { id: 'daily_tapping_entry', label: 'Daily Tapping Entry', icon: Droplets, group: 'core' },
  { id: 'tapping_planner', label: 'Tapping Planner', icon: CalendarCheck2, group: 'core' },
  { id: 'latex_purchase', label: 'Latex and Scrap Purchase', icon: Scale, group: 'core' },
  { id: 'tapping_report', label: 'Tapping Report', icon: FileBarChart2, group: 'core' },
  { id: 'reports', label: 'Reports', meta: 'Summary', icon: FileText, group: 'core' },
  { id: 'task_management', label: 'Task Management', icon: ClipboardList, group: 'core' },
  { id: 'purchase_analysis', label: 'Purchase Analysis', meta: 'Sheet 2', icon: ShoppingBag, group: 'sheets' },
  { id: 'site_wise_works', label: 'Site Wise Works', meta: 'Sheet 3', icon: Briefcase, group: 'sheets' },
  { id: 'sheet2', label: 'Analysis Module', icon: FileSpreadsheet, group: 'sheets' },
  { id: 'site_block', label: 'Site // Block Wise', icon: MapPin, group: 'operations' },
  { id: 'report', label: 'A4 Sheet Report', icon: FileText, group: 'operations' },
  { id: 'tapper', label: 'Tapper Wise Report', icon: UserCheck, group: 'operations' },
  { id: 'date', label: 'Date Wise Trends', icon: CalendarDays, group: 'operations' },
  { id: 'ledger', label: 'Full Data Ledger', icon: Table, group: 'operations' }
];

export const TAB_LABELS: Record<ActiveTab, string> = {
  overview: 'Executive Overview',
  attendance: 'Attendance & Payroll',
  data_entry: 'Data Entry',
  daily_tapping_entry: 'Daily Tapping Entry',
  tapping_planner: 'Tapping Planner',
  latex_purchase: 'Latex and Scrap Purchase',
  tapping_report: 'Tapping Report',
  reports: 'Reports',
  task_management: 'Task Management',
  purchase_analysis: 'Purchase Analysis',
  site_wise_works: 'Site Wise Works',
  sheet2: 'Analysis Module',
  site_block: 'Site // Block Wise',
  report: 'A4 Sheet Report',
  tapper: 'Tapper Wise Report',
  date: 'Date Wise Trends',
  ledger: 'Full Data Ledger',
  insights: 'AI Insights',
  user_management: 'User Registration'
};

export const SidebarNav: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onRefresh,
  onOpenSheetModal,
  isSyncing,
  dataSource,
  totalRecords,
  lastSyncedAt,
  currentUser,
  onLogout,
  onOpenChangePassword
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdminRole =
    currentUser.category.toLowerCase() === 'super admin' ||
    currentUser.category.toLowerCase() === 'admin';
  const allowedSet = new Set<ActiveTab>(currentUser.allowedTabs || []);

  const visibleItems = NAV_ITEMS.filter(item => {
    if (item.id === 'user_management') return isAdminRole;
    return allowedSet.has(item.id);
  });

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileOpen(false);
  };

  const renderGroup = (title: string, group: NavItem['group'], withTopBorder = false) => {
    const items = visibleItems.filter(item => item.group === group);
    if (items.length === 0) return null;
    return (
      <div className={withTopBorder ? 'border-t border-slate-800 pt-4 space-y-1' : 'space-y-1'}>
        <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
          {title}
        </p>
        <div className="space-y-0.5">
          {items.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white font-semibold shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.meta && (
                  <span className={`text-[10px] shrink-0 ${isActive ? 'text-blue-100' : 'text-slate-500'}`}>
                    {item.meta}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-white border-r border-slate-800">
      {/* Brand Zone */}
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
            <TreePine className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-white whitespace-nowrap truncate">
              G AND G RUBBERS
            </h1>
            <p className="text-[11px] text-slate-400 truncate tabular-nums">
              {totalRecords.toLocaleString('en-IN')} records logged
            </p>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Vertical Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary Sidebar Navigation">
        {renderGroup('Core Workspace', 'core', false)}
        {renderGroup('Sheets & Analytics', 'sheets', true)}
        {renderGroup('Operations & Ledgers', 'operations', true)}
      </nav>

      {/* Bottom Sheet Status & Account */}
      <div className="p-3 border-t border-slate-800 space-y-2.5 bg-slate-950/40">
        <button
          onClick={onOpenSheetModal}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-xs text-slate-200 transition-colors"
          title="Google Sheet Link Configuration"
        >
          <span className="flex items-center gap-2 min-w-0">
            {dataSource.startsWith('live_') ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className="truncate font-medium">
              {dataSource.startsWith('live_')
                ? 'Live Google Sheet'
                : dataSource === 'custom_csv_upload'
                ? 'Custom CSV File'
                : 'Cached Sheet Data'}
            </span>
          </span>
          <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
          <span className="truncate">{lastSyncedAt ? `Synced ${lastSyncedAt}` : 'Local dataset ready'}</span>
          <button
            onClick={onRefresh}
            disabled={isSyncing}
            className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1 disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>

        <div className="border-t border-slate-800 pt-2.5 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{currentUser.fullName || currentUser.username}</p>
            <p className="text-[11px] text-slate-400 truncate">
              {currentUser.category} · @{currentUser.username}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              title="Change Password"
              aria-label="Change Password"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Trigger */}
      <button
        id="mobile-sidebar-trigger"
        type="button"
        onClick={() => setMobileOpen(true)}
        className="hidden"
        aria-hidden="true"
      />

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};

interface TopBarProps {
  activeTab: ActiveTab;
  onRefresh: () => void;
  onExport: () => void;
  onOpenAiInsights: () => void;
  isSyncing: boolean;
  currentUser: AuthUser;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onRefresh,
  onExport,
  onOpenAiInsights,
  isSyncing,
  currentUser,
  onLogout
}) => {
  const openMobileMenu = () => {
    const trigger = document.getElementById('mobile-sidebar-trigger');
    if (trigger) trigger.click();
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-20 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={openMobileMenu}
          className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
          <span className="text-slate-400 font-medium hidden sm:inline whitespace-nowrap">G &amp; G Rubbers</span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
          <span className="font-bold text-slate-900 truncate">{TAB_LABELS[activeTab]}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="hidden md:inline-block text-xs text-slate-500 mr-1 whitespace-nowrap">
          {currentUser.username} · {currentUser.category}
        </span>

        <button
          onClick={onRefresh}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs text-slate-700 font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          title="Re-sync from Google Sheet"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
          <span className="hidden sm:inline">Sync</span>
        </button>

        <button
          onClick={onExport}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs text-slate-700 font-medium transition-colors whitespace-nowrap shrink-0"
          title="Export CSV Report"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          <span className="hidden sm:inline">Export CSV</span>
        </button>

        <button
          onClick={onOpenAiInsights}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-blue-100" />
          <span>AI Insights</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-700 font-medium transition-colors whitespace-nowrap shrink-0"
          title="Sign out"
        >
          <LogOut className="w-3.5 h-3.5 text-slate-500" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
};

export const Navbar = SidebarNav;
