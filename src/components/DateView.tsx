import React, { useState } from 'react';
import { DateSummary, TappingRecord } from '../types';
import { formatCurrency, formatKg, formatNumber, formatDDMMYY } from '../utils/dataProcessor';
import { 
  CalendarDays, 
  Search, 
  Users, 
  MapPin, 
  Droplets, 
  Coins, 
  ChevronRight, 
  X, 
  TreePine,
  ArrowUpDown
} from 'lucide-react';

interface DateViewProps {
  dateSummaries: DateSummary[];
  allRecords: TappingRecord[];
}

export const DateView: React.FC<DateViewProps> = ({ dateSummaries, allRecords }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDateSummary, setSelectedDateSummary] = useState<DateSummary | null>(null);
  const [sortAsc, setSortAsc] = useState(false);

  const filteredDates = dateSummaries.filter(d =>
    d.displayDate.toLowerCase().includes(searchTerm.toLowerCase()) ||
    d.date.includes(searchTerm)
  ).sort((a, b) => {
    return sortAsc ? a.isoDate.localeCompare(b.isoDate) : b.isoDate.localeCompare(a.isoDate);
  });

  // Get records for selected date
  const dayRecords = selectedDateSummary
    ? allRecords.filter(r => r.isoDate === selectedDateSummary.isoDate || r.date === selectedDateSummary.date)
    : [];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row items-center justify-between gap-4 text-white shadow-sm">
        <div>
          <h2 className="text-base font-bold text-white flex items-center space-x-2 uppercase tracking-wide">
            <CalendarDays className="w-5 h-5 text-blue-400" />
            <span>Date Wise Production & Harvest Log</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Daily timeline log across {dateSummaries.length} harvesting dates
          </p>
        </div>

        <div className="flex items-center space-x-3 w-full md:w-auto">
          {/* Search */}
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search date (e.g. 4/1/2026)..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <button
            onClick={() => setSortAsc(!sortAsc)}
            className="flex items-center space-x-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-300 hover:text-white whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortAsc ? 'Oldest First' : 'Newest First'}</span>
          </button>
        </div>
      </div>

      {/* Date Wise Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold text-[10px] tracking-wider">
              <tr>
                <th className="p-4">Harvest Date</th>
                <th className="p-4">Active Tappers</th>
                <th className="p-4">Active Sites</th>
                <th className="p-4 text-right">Trees Tapped</th>
                <th className="p-4 text-right">Latex Output</th>
                <th className="p-4 text-right">Scrap Output</th>
                <th className="p-4 text-right">Total Production</th>
                <th className="p-4 text-right">Daily Salary Payout</th>
                <th className="p-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredDates.map(d => (
                <tr
                  key={d.isoDate || d.date}
                  onClick={() => setSelectedDateSummary(d)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors group"
                >
                  <td className="p-4 font-bold text-slate-900 flex items-center space-x-2">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    <span>{d.displayDate}</span>
                    <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 font-mono">
                      {formatDDMMYY(d.isoDate || d.date)}
                    </span>
                  </td>
                  <td className="p-4">
                    <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-800 font-semibold">
                      {d.activeTappersCount} Tappers
                    </span>
                  </td>
                  <td className="p-4">
                    <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-800 font-semibold">
                      {d.activeSitesCount} Blocks
                    </span>
                  </td>
                  <td className="p-4 text-right font-medium text-slate-700">
                    {formatNumber(d.totalTrees)}
                  </td>
                  <td className="p-4 text-right font-bold text-emerald-700">
                    {formatKg(d.totalLatexKg)}
                  </td>
                  <td className="p-4 text-right font-semibold text-amber-700">
                    {formatKg(d.totalScrapKg)}
                  </td>
                  <td className="p-4 text-right font-bold text-slate-900">
                    {formatKg(d.totalProductionKg)}
                  </td>
                  <td className="p-4 text-right font-bold text-blue-600">
                    {formatCurrency(d.totalSalary)}
                  </td>
                  <td className="p-4 text-center">
                    <button className="text-blue-600 hover:text-blue-800 font-bold group-hover:translate-x-1 transition-transform inline-flex items-center space-x-1">
                      <span>View Day Log</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daily Drilldown Modal */}
      {selectedDateSummary && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase">
                  DAILY HARVEST DRILLDOWN
                </span>
                <h3 className="text-lg font-bold text-slate-100 mt-1">
                  Harvest Log for {selectedDateSummary.displayDate} ({selectedDateSummary.date})
                </h3>
              </div>
              <button
                onClick={() => setSelectedDateSummary(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Day Summary Cards */}
            <div className="p-5 bg-slate-950/40 border-b border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 block uppercase">Active Tappers</span>
                <span className="text-sm font-bold text-slate-200">{selectedDateSummary.activeTappersCount}</span>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 block uppercase">Latex Harvest</span>
                <span className="text-sm font-bold text-emerald-400">{formatKg(selectedDateSummary.totalLatexKg)}</span>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 block uppercase">Trees Tapped</span>
                <span className="text-sm font-bold text-slate-200">{formatNumber(selectedDateSummary.totalTrees)}</span>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 block uppercase">Total Salary Paid</span>
                <span className="text-sm font-bold text-sky-400">{formatCurrency(selectedDateSummary.totalSalary)}</span>
              </div>
            </div>

            {/* Entries Table */}
            <div className="p-5 overflow-y-auto flex-1">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Tapper</th>
                    <th className="p-3">Site // Block</th>
                    <th className="p-3 text-right">Trees</th>
                    <th className="p-3 text-right">Latex</th>
                    <th className="p-3 text-right">Scrap</th>
                    <th className="p-3 text-right">Salary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  {dayRecords.map(r => (
                    <tr key={r.id} className="hover:bg-slate-800/50">
                      <td className="p-3 font-semibold text-emerald-400">{r.tapper}</td>
                      <td className="p-3 text-slate-300">{r.siteBlock}</td>
                      <td className="p-3 text-right">{r.noOfTrees}</td>
                      <td className="p-3 text-right text-emerald-400 font-bold">{r.latex} kg</td>
                      <td className="p-3 text-right text-amber-400">{r.scrap || 0} kg</td>
                      <td className="p-3 text-right font-bold text-slate-200">{formatCurrency(r.salary)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
