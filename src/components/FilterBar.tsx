import React from 'react';
import { FilterState } from '../types';
import { Search, Calendar, Filter, RotateCcw, MapPin, Layers, Users, X } from 'lucide-react';

interface MonthOption {
  key: string;
  label: string;
  start: string;
  end: string;
}

interface FilterBarProps {
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  districtsList: string[];
  schemesList: string[];
  tappingsList: string[];
  tappersList: string[];
  sitesList: string[];
  areasList: string[];
  totalFilteredCount: number;
  totalRecordsCount: number;
  minIsoDate?: string;
  maxIsoDate?: string;
  availableMonths?: MonthOption[];
  onReset: () => void;
}

const shiftIsoDays = (iso: string, deltaDays: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  setFilters,
  districtsList,
  schemesList,
  tappingsList,
  tappersList,
  sitesList,
  areasList,
  totalFilteredCount,
  totalRecordsCount,
  minIsoDate,
  maxIsoDate,
  availableMonths = [],
  onReset
}) => {
  const hasActiveFilters =
    Boolean(filters.searchQuery) ||
    Boolean(filters.startDate) ||
    Boolean(filters.endDate) ||
    filters.district !== 'ALL' ||
    filters.scheme !== 'ALL' ||
    filters.tapping !== 'ALL' ||
    filters.tapper !== 'ALL' ||
    filters.siteBlock !== 'ALL' ||
    filters.area !== 'ALL';

  const latestMonth = availableMonths[0];
  const anchorEnd = maxIsoDate || '2026-10-31';
  const last30Start = shiftIsoDays(anchorEnd, -29);
  const last90Start = shiftIsoDays(anchorEnd, -89);
  const selectedMonthKey =
    availableMonths.find(m => m.start === filters.startDate && m.end === filters.endDate)?.key || 'ALL';

  return (
    <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-4 shadow-sm">
      <div className="max-w-7xl mx-auto space-y-3">
        {/* Top Row: Search & Quick Presets */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[280px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search tapper, block, area, district, scheme..."
              value={filters.searchQuery}
              onChange={e => setFilters(prev => ({ ...prev, searchQuery: e.target.value }))}
              className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            {filters.searchQuery && (
              <button
                onClick={() => setFilters(prev => ({ ...prev, searchQuery: '' }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Date Presets */}
          <div className="flex items-center space-x-1.5 overflow-x-auto no-scrollbar py-0.5">
            <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider whitespace-nowrap mr-1">Quick Date:</span>
            <button
              onClick={() => setFilters(prev => ({ ...prev, startDate: '', endDate: '' }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                !filters.startDate && !filters.endDate
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              All Dates
            </button>
            {latestMonth && (
              <button
                onClick={() => setFilters(prev => ({ ...prev, startDate: latestMonth.start, endDate: latestMonth.end }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  filters.startDate === latestMonth.start && filters.endDate === latestMonth.end
                    ? 'bg-blue-600 text-white font-semibold shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                {latestMonth.label}
              </button>
            )}
            <button
              onClick={() => setFilters(prev => ({ ...prev, startDate: last30Start, endDate: anchorEnd }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filters.startDate === last30Start && filters.endDate === anchorEnd
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              Last 30 Days
            </button>
            <button
              onClick={() => setFilters(prev => ({ ...prev, startDate: last90Start, endDate: anchorEnd }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filters.startDate === last90Start && filters.endDate === anchorEnd
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              Last 90 Days
            </button>
            {availableMonths.length > 0 && (
              <select
                value={selectedMonthKey}
                onChange={e => {
                  const val = e.target.value;
                  if (val === 'ALL') {
                    setFilters(prev => ({ ...prev, startDate: '', endDate: '' }));
                  } else {
                    const found = availableMonths.find(m => m.key === val);
                    if (found) setFilters(prev => ({ ...prev, startDate: found.start, endDate: found.end }));
                  }
                }}
                aria-label="Filter by month"
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                <option value="ALL">All Months ({availableMonths.length})</option>
                {availableMonths.map(m => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Bottom Row: Detailed Dropdown Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1">
          {/* Start Date */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">From Date</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={e => setFilters(prev => ({ ...prev, startDate: e.target.value }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* End Date */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">To Date</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={e => setFilters(prev => ({ ...prev, endDate: e.target.value }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* District Filter */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">District</label>
            <select
              value={filters.district}
              onChange={e => setFilters(prev => ({ ...prev, district: e.target.value }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">All Districts</option>
              {districtsList.map(d => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Scheme Filter */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Scheme</label>
            <select
              value={filters.scheme}
              onChange={e => setFilters(prev => ({ ...prev, scheme: e.target.value }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">All Schemes</option>
              {schemesList.map(s => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Tapping System Filter */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Tapping System</label>
            <select
              value={filters.tapping}
              onChange={e => setFilters(prev => ({ ...prev, tapping: e.target.value }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">All Systems</option>
              {tappingsList.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Tapper Filter */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Specific Tapper</label>
            <select
              value={filters.tapper}
              onChange={e => setFilters(prev => ({ ...prev, tapper: e.target.value }))}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">All Tappers ({tappersList.length})</option>
              {tappersList.map(tap => (
                <option key={tap} value={tap}>
                  {tap}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filter Summary & Clear Bar */}
        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
          <div className="flex items-center space-x-2 text-slate-500">
            <span>
              Showing <strong className="text-blue-600 font-bold">{totalFilteredCount}</strong> of{' '}
              <span className="text-slate-700 font-medium">{totalRecordsCount}</span> records
            </span>
            {hasActiveFilters && (
              <span className="px-2 py-0.5 rounded text-[10px] bg-blue-50 text-blue-700 border border-blue-200 font-bold">
                Filtered View
              </span>
            )}
          </div>

          {hasActiveFilters && (
            <button
              onClick={onReset}
              className="flex items-center space-x-1 text-slate-500 hover:text-red-600 transition-colors font-semibold text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
