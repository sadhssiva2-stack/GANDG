import React from 'react';
import { KPIStats, SiteBlockSummary, TapperSummary, DateSummary, TappingRecord } from '../types';
import { formatCurrency, formatKg, formatNumber } from '../utils/dataProcessor';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { TrendingUp, Award, MapPin, Layers, Sparkles, ChevronRight } from 'lucide-react';

interface OverviewViewProps {
  stats: KPIStats;
  siteSummaries: SiteBlockSummary[];
  tapperSummaries: TapperSummary[];
  dateSummaries: DateSummary[];
  records: TappingRecord[];
  onSelectSite: (siteName: string) => void;
  onSelectTapper: (tapperName: string) => void;
  onOpenAiInsights: () => void;
}

const COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#0284c7'];

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  siteSummaries,
  tapperSummaries,
  dateSummaries,
  records,
  onSelectSite,
  onSelectTapper,
  onOpenAiInsights
}) => {
  // Top 10 sites for chart
  const top10Sites = siteSummaries.slice(0, 10).map(s => ({
    name: s.siteBlock.length > 18 ? s.siteBlock.substring(0, 18) + '...' : s.siteBlock,
    fullName: s.siteBlock,
    latex: s.totalLatexKg,
    scrap: s.totalScrapKg,
    trees: s.totalTrees
  }));

  // Top 10 tappers for chart
  const top10Tappers = tapperSummaries.slice(0, 10).map(t => ({
    name: t.tapper,
    latex: t.totalLatexKg,
    scrap: t.totalScrapKg,
    total: t.totalProductionKg,
    trees: t.totalTrees
  }));

  // Scheme distribution
  const schemeMap = new Map<string, number>();
  records.forEach(r => {
    const s = r.scheme || 'UNSPECIFIED';
    schemeMap.set(s, (schemeMap.get(s) || 0) + (r.latex || 0));
  });
  const schemeData = Array.from(schemeMap.entries()).map(([name, value]) => ({
    name,
    value: Math.round(value)
  }));

  // District distribution
  const districtMap = new Map<string, number>();
  records.forEach(r => {
    const d = r.district || 'UNSPECIFIED';
    districtMap.set(d, (districtMap.get(d) || 0) + (r.latex || 0));
  });
  const districtData = Array.from(districtMap.entries()).map(([name, value]) => ({
    name,
    value: Math.round(value)
  }));

  return (
    <div className="space-y-6">
      {/* AI Teaser Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm text-white">
        <div className="flex items-start space-x-3.5">
          <div className="p-2.5 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 flex-shrink-0">
            <Sparkles className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center space-x-2 uppercase tracking-wide">
              <span>Plantation Yield Intelligence Engine</span>
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Analyzed <strong className="text-green-400 font-bold">{records.length}</strong> daily tapping logs across{' '}
              <strong className="text-blue-400 font-bold">{siteSummaries.length}</strong> blocks and{' '}
              <strong className="text-amber-400 font-bold">{tapperSummaries.length}</strong> tappers.
            </p>
          </div>
        </div>

        <button
          onClick={onOpenAiInsights}
          className="flex items-center space-x-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-all shadow-sm whitespace-nowrap"
        >
          <span>Generate Executive AI Briefing</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Daily Production Trend Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <span>Daily Rubber Production Timeline (Date Wise)</span>
            </h3>
            <p className="text-xs text-slate-500">Latex vs Scrap yield per harvest day across all plantation sites</p>
          </div>
          <div className="flex items-center space-x-4 text-xs font-semibold">
            <span className="flex items-center space-x-1.5 text-emerald-700">
              <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
              <span>Latex (Kg)</span>
            </span>
            <span className="flex items-center space-x-1.5 text-amber-700">
              <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />
              <span>Scrap (Kg)</span>
            </span>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dateSummaries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorLatex" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#059669" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorScrap" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#d97706" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#d97706" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="displayDate" stroke="#64748b" fontSize={11} tickLine={false} />
              <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#cbd5e1',
                  borderRadius: '0.5rem',
                  color: '#0f172a',
                  fontSize: '12px',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                }}
                formatter={(value: any, name: any) => [
                  `${value} kg`,
                  name === 'totalLatexKg' ? 'Latex Yield' : 'Scrap Rubber'
                ]}
              />
              <Area
                type="monotone"
                dataKey="totalLatexKg"
                stroke="#059669"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorLatex)"
              />
              <Area
                type="monotone"
                dataKey="totalScrapKg"
                stroke="#d97706"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorScrap)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top Sites & Top Tappers Bar Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 10 Sites */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
                <MapPin className="w-4 h-4 text-blue-600" />
                <span>Top 10 Blocks / Sites by Latex Output</span>
              </h3>
              <p className="text-xs text-slate-500">Total latex yield in kilograms per block</p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={top10Sites} layout="vertical" margin={{ top: 5, right: 10, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" stroke="#64748b" fontSize={11} />
                <YAxis dataKey="name" type="category" stroke="#334155" fontSize={11} width={110} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '0.5rem',
                    color: '#0f172a',
                    fontSize: '12px'
                  }}
                  formatter={(val: any) => [`${val} kg`, 'Latex Yield']}
                />
                <Bar dataKey="latex" fill="#2563eb" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top 10 Tappers */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
                <Award className="w-4 h-4 text-amber-600" />
                <span>Top Tappers Productivity Leaderboard</span>
              </h3>
              <p className="text-xs text-slate-500">Highest latex collecting tappers</p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={top10Tappers} layout="vertical" margin={{ top: 5, right: 10, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" stroke="#64748b" fontSize={11} />
                <YAxis dataKey="name" type="category" stroke="#334155" fontSize={11} width={110} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '0.5rem',
                    color: '#0f172a',
                    fontSize: '12px'
                  }}
                  formatter={(val: any) => [`${val} kg`, 'Latex Output']}
                />
                <Bar dataKey="latex" fill="#059669" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Scheme & District Breakdown Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* District Distribution */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center space-x-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            <span>District Yield Share</span>
          </h3>
          <p className="text-xs text-slate-500 mb-4">Latex yield breakdown by district</p>

          <div className="h-56 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={districtData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={75}
                  innerRadius={45}
                  paddingAngle={3}
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                >
                  {districtData.map((_, index) => (
                    <Cell key={`cell-d-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '0.5rem',
                    fontSize: '12px'
                  }}
                  formatter={(val: any) => [`${val} kg`, 'Latex']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Scheme Distribution */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center space-x-2">
            <Layers className="w-4 h-4 text-teal-600" />
            <span>Scheme Yield Share</span>
          </h3>
          <p className="text-xs text-slate-500 mb-4">Adoption vs Supervision vs Cropshare</p>

          <div className="h-56 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={schemeData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={75}
                  innerRadius={45}
                  paddingAngle={3}
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                >
                  {schemeData.map((_, index) => (
                    <Cell key={`cell-s-${index}`} fill={COLORS[(index + 2) % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '0.5rem',
                    fontSize: '12px'
                  }}
                  formatter={(val: any) => [`${val} kg`, 'Latex']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
