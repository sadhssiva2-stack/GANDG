import React, { useState } from 'react';
import { SiteBlockSummary, TappingRecord } from '../types';
import { formatCurrency, formatKg, formatNumber } from '../utils/dataProcessor';
import { 
  MapPin, 
  Search, 
  TreePine, 
  Droplets, 
  Coins, 
  Users, 
  ChevronRight, 
  X, 
  Calendar,
  Layers,
  ArrowUpDown,
  Zap,
  LayoutGrid,
  Table as TableIcon,
  FileText,
  Printer
} from 'lucide-react';

interface SiteBlockViewProps {
  siteSummaries: SiteBlockSummary[];
  allRecords: TappingRecord[];
  onOpenA4Report?: (siteName?: string) => void;
}

export const SiteBlockView: React.FC<SiteBlockViewProps> = ({ siteSummaries, allRecords, onOpenA4Report }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSite, setSelectedSite] = useState<SiteBlockSummary | null>(null);
  const [sortBy, setSortBy] = useState<'latex' | 'trees' | 'salary' | 'yieldRate'>('latex');
  const [recordViewMode, setRecordViewMode] = useState<'grid' | 'table'>('grid');

  const filteredSites = siteSummaries.filter(s =>
    s.siteBlock.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.district.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.area.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.scheme.toLowerCase().includes(searchTerm.toLowerCase())
  ).sort((a, b) => {
    if (sortBy === 'latex') return b.totalLatexKg - a.totalLatexKg;
    if (sortBy === 'trees') return b.totalTrees - a.totalTrees;
    if (sortBy === 'salary') return b.totalSalary - a.totalSalary;
    if (sortBy === 'yieldRate') return b.yieldRate - a.yieldRate;
    return 0;
  });

  // Get records for selected site (newest first)
  const siteRecords = selectedSite
    ? allRecords
        .filter(r => r.siteBlock.trim().toLowerCase() === selectedSite.siteBlock.trim().toLowerCase())
        .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''))
    : [];

  return (
    <div className="space-y-6">
      {/* Top Header & Search / Select Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row items-center justify-between gap-4 text-white shadow-sm">
        <div>
          <h2 className="text-base font-bold text-white flex items-center space-x-2 uppercase tracking-wide">
            <MapPin className="w-5 h-5 text-blue-400" />
            <span>Site // Block Performance Report</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Detailed performance breakdown for {siteSummaries.length} plantation blocks and sites
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
          {onOpenA4Report && (
            <button
              onClick={() => onOpenA4Report(selectedSite?.siteBlock)}
              className="w-full sm:w-auto flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs shadow-sm transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>A4 Report View</span>
            </button>
          )}

          {/* Quick Site Dropdown Selector */}
          <div className="w-full sm:w-56">
            <select
              value={selectedSite?.siteBlock || ''}
              onChange={e => {
                const found = siteSummaries.find(s => s.siteBlock === e.target.value);
                setSelectedSite(found || null);
              }}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
            >
              <option value="">-- Select Site / Block from List --</option>
              {siteSummaries.map(s => (
                <option key={s.siteBlock} value={s.siteBlock}>
                  {s.siteBlock} ({s.district})
                </option>
              ))}
            </select>
          </div>

          {/* Search */}
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search site name..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          {/* Sort By */}
          <div className="flex items-center space-x-1 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="bg-transparent text-xs text-slate-200 focus:outline-none pr-2 cursor-pointer font-medium"
            >
              <option value="latex">Sort: Latex Yield</option>
              <option value="trees">Sort: Trees Count</option>
              <option value="yieldRate">Sort: Yield Rate</option>
              <option value="salary">Sort: Total Salary</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sites Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredSites.map(site => (
          <div
            key={site.siteBlock}
            onClick={() => setSelectedSite(site)}
            className="bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-4 shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between text-slate-800"
          >
            <div>
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                    {site.siteBlock}
                  </h3>
                  <div className="flex items-center space-x-2 text-[11px] text-slate-500 mt-0.5">
                    <span>{site.area || 'Area N/A'}</span>
                    <span>•</span>
                    <span className="text-slate-700 font-semibold">{site.district}</span>
                  </div>
                </div>

                <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded-md whitespace-nowrap uppercase">
                  {site.scheme || 'ADOPTION'}
                </span>
              </div>

              {/* Key Metrics */}
              <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 mb-3 text-center">
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Trees</span>
                  <span className="text-xs font-bold text-slate-800">{formatNumber(site.totalTrees)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Latex</span>
                  <span className="text-xs font-bold text-emerald-700">{formatKg(site.totalLatexKg)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Yield Rate</span>
                  <span className="text-xs font-bold text-blue-600">{site.yieldRate.toFixed(1)} kg/100</span>
                </div>
              </div>

              {/* Additional Meta */}
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span className="flex items-center space-x-1">
                  <Users className="w-3.5 h-3.5 text-teal-600" />
                  <span>{site.tapperCount} Tappers</span>
                </span>
                <span className="flex items-center space-x-1">
                  <Coins className="w-3.5 h-3.5 text-blue-600" />
                  <span>{formatCurrency(site.totalSalary)}</span>
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-blue-600 font-bold group-hover:translate-x-1 transition-transform">
              <span>View Block Logs ({site.activeDays} days)</span>
              <ChevronRight className="w-4 h-4" />
            </div>
          </div>
        ))}
      </div>

      {/* Selected Site Detail Drawer */}
      {selectedSite && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex justify-end">
          <div className="bg-white border-l border-slate-200 w-full max-w-3xl h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-300 text-slate-900">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-800 flex items-start justify-between bg-slate-900 text-white">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white uppercase">
                    SITE // BLOCK REPORT
                  </span>
                  <span className="text-xs text-slate-300 font-medium">{selectedSite.district}</span>
                </div>
                <h2 className="text-lg font-bold text-white mt-1">{selectedSite.siteBlock}</h2>
                <p className="text-xs text-slate-400">Area: {selectedSite.area} • Scheme: {selectedSite.scheme} • System: {selectedSite.tapping}</p>
              </div>

              <div className="flex items-center space-x-2">
                {onOpenA4Report && (
                  <button
                    onClick={() => {
                      const siteName = selectedSite.siteBlock;
                      setSelectedSite(null);
                      onOpenA4Report(siteName);
                    }}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Generate A4 Report</span>
                  </button>
                )}

                <button
                  onClick={() => setSelectedSite(null)}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-slate-50">
              {/* Key Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase">Total Trees</span>
                  <span className="text-sm font-bold text-slate-900">{formatNumber(selectedSite.totalTrees)}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase">Latex Yield</span>
                  <span className="text-sm font-bold text-emerald-700">{formatKg(selectedSite.totalLatexKg)}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase">Scrap Rubber</span>
                  <span className="text-sm font-bold text-amber-700">{formatKg(selectedSite.totalScrapKg)}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase">Total Pay</span>
                  <span className="text-sm font-bold text-blue-600">{formatCurrency(selectedSite.totalSalary)}</span>
                </div>
              </div>

              {/* Tappers Assigned to this site */}
              <div>
                <h4 className="text-xs font-bold uppercase text-slate-700 tracking-wider mb-2 flex items-center space-x-1.5">
                  <Users className="w-4 h-4 text-blue-600" />
                  <span>Assigned Tappers ({selectedSite.tappersList.length})</span>
                </h4>
                <div className="flex flex-wrap gap-2">
                  {selectedSite.tappersList.map(tapperName => (
                    <span
                      key={tapperName}
                      className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 shadow-sm"
                    >
                      {tapperName}
                    </span>
                  ))}
                </div>
              </div>

              {/* Daily Harvest Log Header with Grid/Table Toggle */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold uppercase text-slate-700 tracking-wider flex items-center space-x-1.5">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <span>Daily Harvest Data Log ({siteRecords.length} entries)</span>
                  </h4>

                  {/* View Switcher Toggle */}
                  <div className="flex items-center space-x-1 bg-white border border-slate-200 rounded-lg p-1 shadow-sm">
                    <button
                      onClick={() => setRecordViewMode('grid')}
                      className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-bold transition-all ${
                        recordViewMode === 'grid'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Grid View</span>
                    </button>
                    <button
                      onClick={() => setRecordViewMode('table')}
                      className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-bold transition-all ${
                        recordViewMode === 'table'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <TableIcon className="w-3.5 h-3.5" />
                      <span>Table View</span>
                    </button>
                  </div>
                </div>

                {/* Display Grid View or Table View */}
                {recordViewMode === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {siteRecords.map(r => (
                      <div
                        key={r.id}
                        className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm hover:border-blue-400 transition-all space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                            {r.date}
                          </span>
                          <span className="font-bold text-blue-600 text-[11px]">
                            {r.tapper}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-100 text-center">
                          <div>
                            <span className="text-[10px] text-slate-500 font-bold block uppercase">Trees</span>
                            <span className="text-xs font-bold text-slate-800">{r.noOfTrees}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 font-bold block uppercase">Latex</span>
                            <span className="text-xs font-bold text-emerald-700">{r.latex} kg</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 font-bold block uppercase">Scrap</span>
                            <span className="text-xs font-bold text-amber-700">{r.scrap || 0} kg</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-slate-500 font-medium text-[11px]">Daily Earnings:</span>
                          <span className="font-bold text-blue-600">{formatCurrency(r.salary)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="p-3">Date</th>
                          <th className="p-3">Tapper</th>
                          <th className="p-3 text-right">Trees</th>
                          <th className="p-3 text-right">Latex</th>
                          <th className="p-3 text-right">Scrap</th>
                          <th className="p-3 text-right">Salary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {siteRecords.map(r => (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="p-3 font-medium text-slate-900">{r.date}</td>
                            <td className="p-3 text-blue-600 font-bold">{r.tapper}</td>
                            <td className="p-3 text-right">{r.noOfTrees}</td>
                            <td className="p-3 text-right text-emerald-700 font-bold">{r.latex} kg</td>
                            <td className="p-3 text-right text-amber-700 font-semibold">{r.scrap || 0} kg</td>
                            <td className="p-3 text-right font-bold text-slate-900">{formatCurrency(r.salary)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

