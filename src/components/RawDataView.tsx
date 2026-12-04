import React, { useState } from 'react';
import { TappingRecord } from '../types';
import { formatCurrency, formatKg, formatNumber } from '../utils/dataProcessor';
import { 
  Table, 
  Search, 
  Plus, 
  Download, 
  ArrowUpDown, 
  X, 
  FileSpreadsheet,
  CheckCircle2,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface RawDataViewProps {
  records: TappingRecord[];
  onAddRecord: (record: Omit<TappingRecord, 'id'>) => void;
  onExport: () => void;
}

export const RawDataView: React.FC<RawDataViewProps> = ({ records, onAddRecord, onExport }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showAddModal, setShowAddModal] = useState(false);

  // Sorting
  const [sortField, setSortField] = useState<keyof TappingRecord>('isoDate');
  const [sortAsc, setSortAsc] = useState(false);

  // New Record Form State
  const [newDate, setNewDate] = useState('4/30/2026');
  const [newIsoDate, setNewIsoDate] = useState('2026-04-30');
  const [newTapper, setNewTapper] = useState('');
  const [newSiteBlock, setNewSiteBlock] = useState('');
  const [newNoOfTrees, setNewNoOfTrees] = useState('300');
  const [newLatex, setNewLatex] = useState('15');
  const [newScrap, setNewScrap] = useState('1');
  const [newSalary, setNewSalary] = useState('600');
  const [newSupervisor, setNewSupervisor] = useState('SUBASH');
  const [newArea, setNewArea] = useState('');
  const [newDistrict, setNewDistrict] = useState('KOLLAM');
  const [newScheme, setNewScheme] = useState('ADOPTION');

  const filtered = records.filter(r =>
    r.tapper.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.siteBlock.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.area.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.district.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.supervisor.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.date.includes(searchTerm)
  ).sort((a, b) => {
    let valA = a[sortField];
    let valB = b[sortField];

    if (typeof valA === 'number' && typeof valB === 'number') {
      return sortAsc ? valA - valB : valB - valA;
    }
    const strA = String(valA || '').toLowerCase();
    const strB = String(valB || '').toLowerCase();
    return sortAsc ? strA.localeCompare(strB) : strB.localeCompare(strA);
  });

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSort = (field: keyof TappingRecord) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTapper || !newSiteBlock) return;

    onAddRecord({
      date: newDate,
      isoDate: newIsoDate,
      tapper: newTapper,
      siteBlock: newSiteBlock,
      noOfTrees: parseInt(newNoOfTrees) || 0,
      latex: parseFloat(newLatex) || 0,
      scrap: parseFloat(newScrap) || 0,
      salary: parseFloat(newSalary) || 0,
      incentive: 0,
      remark: 'Manually Logged',
      supervisor: newSupervisor,
      area: newArea || 'General Area',
      tapping: 'D3',
      scheme: newScheme,
      district: newDistrict
    });

    setShowAddModal(false);
    // Reset inputs
    setNewTapper('');
    setNewSiteBlock('');
  };

  return (
    <div className="space-y-6">
      {/* Top Header Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row items-center justify-between gap-4 text-white shadow-sm">
        <div>
          <h2 className="text-base font-bold text-white flex items-center space-x-2 uppercase tracking-wide">
            <Table className="w-5 h-5 text-blue-400" />
            <span>Master Plantation Data Ledger ({records.length} total entries)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Full searchable transaction history with custom entry additions
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search anything in ledger..."
              value={searchTerm}
              onChange={e => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          {/* Add New Entry Button */}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-all shadow-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Log Tapping Entry</span>
          </button>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold text-[10px] tracking-wider">
              <tr>
                <th className="p-3.5 cursor-pointer hover:text-slate-800" onClick={() => handleSort('isoDate')}>
                  <div className="flex items-center space-x-1">
                    <span>Date</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5 cursor-pointer hover:text-slate-800" onClick={() => handleSort('tapper')}>
                  <div className="flex items-center space-x-1">
                    <span>Tapper Name</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5 cursor-pointer hover:text-slate-800" onClick={() => handleSort('siteBlock')}>
                  <div className="flex items-center space-x-1">
                    <span>Site // Block</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5 text-right cursor-pointer hover:text-slate-800" onClick={() => handleSort('noOfTrees')}>
                  <div className="flex items-center justify-end space-x-1">
                    <span>Trees</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5 text-right cursor-pointer hover:text-slate-800" onClick={() => handleSort('latex')}>
                  <div className="flex items-center justify-end space-x-1">
                    <span>Latex (Kg)</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5 text-right cursor-pointer hover:text-slate-800" onClick={() => handleSort('scrap')}>
                  <div className="flex items-center justify-end space-x-1">
                    <span>Scrap (Kg)</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5 text-right cursor-pointer hover:text-slate-800" onClick={() => handleSort('salary')}>
                  <div className="flex items-center justify-end space-x-1">
                    <span>Salary (₹)</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="p-3.5">Scheme</th>
                <th className="p-3.5">District</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {paginated.map(r => (
                <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3.5 font-medium text-slate-900 whitespace-nowrap">{r.date}</td>
                  <td className="p-3.5 font-bold text-blue-600 whitespace-nowrap">{r.tapper}</td>
                  <td className="p-3.5 text-slate-800 font-medium whitespace-nowrap max-w-[200px] truncate">{r.siteBlock}</td>
                  <td className="p-3.5 text-right font-medium">{r.noOfTrees}</td>
                  <td className="p-3.5 text-right font-bold text-emerald-700">{r.latex}</td>
                  <td className="p-3.5 text-right text-amber-700 font-semibold">{r.scrap || 0}</td>
                  <td className="p-3.5 text-right font-bold text-blue-600">{formatCurrency(r.salary)}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                      {r.scheme || 'ADOPTION'}
                    </span>
                  </td>
                  <td className="p-3.5 text-slate-500 font-medium">{r.district}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 font-medium">
          <div className="flex items-center space-x-3">
            <span>
              Page <strong className="text-slate-900 font-bold">{safePage}</strong> of{' '}
              <strong className="text-slate-900 font-bold">{totalPages}</strong> ({filtered.length} items)
            </span>
            <select
              value={pageSize}
              onChange={e => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-800 shadow-sm"
            >
              <option value={25}>25 per page</option>
              <option value={50}>50 per page</option>
              <option value={100}>100 per page</option>
              <option value={200}>200 per page</option>
            </select>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setCurrentPage(Math.max(safePage - 1, 1))}
              disabled={safePage === 1}
              className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 disabled:opacity-40 hover:bg-slate-100 shadow-sm"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setCurrentPage(Math.min(safePage + 1, totalPages))}
              disabled={safePage === totalPages}
              className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 disabled:opacity-40 hover:bg-slate-100 shadow-sm"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Add New Record Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <h3 className="text-base font-bold text-slate-100 flex items-center space-x-2">
                <Plus className="w-5 h-5 text-emerald-400" />
                <span>Log New Tapping Entry</span>
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Date (M/D/YYYY)</label>
                  <input
                    type="text"
                    value={newDate}
                    onChange={e => {
                      setNewDate(e.target.value);
                      const parts = e.target.value.split('/');
                      if (parts.length === 3) {
                        setNewIsoDate(`${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`);
                      }
                    }}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Tapper Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Balakrishnan"
                    value={newTapper}
                    onChange={e => setNewTapper(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Site // Block Name</label>
                <input
                  type="text"
                  placeholder="e.g. ERUMELY BLOCK 3"
                  value={newSiteBlock}
                  onChange={e => setNewSiteBlock(e.target.value)}
                  className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  required
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Trees</label>
                  <input
                    type="number"
                    value={newNoOfTrees}
                    onChange={e => setNewNoOfTrees(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Latex (Kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newLatex}
                    onChange={e => setNewLatex(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Scrap (Kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newScrap}
                    onChange={e => setNewScrap(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Salary (₹)</label>
                  <input
                    type="number"
                    value={newSalary}
                    onChange={e => setNewSalary(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">District</label>
                  <select
                    value={newDistrict}
                    onChange={e => setNewDistrict(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  >
                    <option value="KOLLAM">KOLLAM</option>
                    <option value="THIRUVANANTHAPURAM">THIRUVANANTHAPURAM</option>
                    <option value="PATHANAMTHITA">PATHANAMTHITA</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Scheme</label>
                  <select
                    value={newScheme}
                    onChange={e => setNewScheme(e.target.value)}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                  >
                    <option value="ADOPTION">ADOPTION</option>
                    <option value="SUPERVISION">SUPERVISION</option>
                    <option value="CROPSHARE">CROPSHARE</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
