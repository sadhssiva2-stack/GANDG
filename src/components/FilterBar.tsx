import React from 'react';
import { FilterState } from '../types';
import { Search, Calendar, Filter, RotateCcw, MapPin, Layers, Users, X } from 'lucide-react';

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
  onReset: () => void;
}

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
            <button
              onClick={() => setFilters(prev => ({ ...prev, startDate: '2026-04-01', endDate: '2026-04-10' }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filters.startDate === '2026-04-01' && filters.endDate === '2026-04-10'
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              Apr 01 - 10
            </button>
            <button
              onClick={() => setFilters(prev => ({ ...prev, startDate: '2026-04-11', endDate: '2026-04-20' }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filters.startDate === '2026-04-11' && filters.endDate === '2026-04-20'
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              Apr 11 - 20
            </button>
            <button
              onClick={() => setFilters(prev => ({ ...prev, startDate: '2026-04-21', endDate: '2026-04-30' }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filters.startDate === '2026-04-21' && filters.endDate === '2026-04-30'
                  ? 'bg-blue-600 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              Apr 21 - 30
            </button>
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
