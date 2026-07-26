import React from 'react';
import { KPIStats } from '../types';
import { formatCurrency, formatKg, formatNumber } from '../utils/dataProcessor';
import { 
  Droplets, 
  TreePine, 
  Coins, 
  Zap, 
  MapPin, 
  Users, 
  TrendingUp, 
  Layers,
  Percent
} from 'lucide-react';

interface KPICardsProps {
  stats: KPIStats;
}

export const KPICards: React.FC<KPICardsProps> = ({ stats }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Total Rubber Production */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-slate-300 transition-all">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Output (Kg)</span>
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <Droplets className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-baseline space-x-2">
          <span className="text-2xl font-bold text-slate-900">{formatKg(stats.totalProductionKg)}</span>
        </div>

        {/* Breakdown bar */}
        <div className="mt-3 space-y-1.5">
          <div className="flex justify-between text-[11px] text-slate-500 font-medium">
            <span>Latex: <strong className="text-emerald-700">{formatKg(stats.totalLatexKg)}</strong></span>
            <span>Scrap: <strong className="text-amber-700">{formatKg(stats.totalScrapKg)}</strong></span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden flex">
            <div
              className="bg-emerald-500 h-full transition-all duration-500"
              style={{ width: `${100 - stats.scrapPercentage}%` }}
              title={`Latex: ${(100 - stats.scrapPercentage).toFixed(1)}%`}
            />
            <div
              className="bg-amber-500 h-full transition-all duration-500"
              style={{ width: `${stats.scrapPercentage}%` }}
              title={`Scrap: ${stats.scrapPercentage.toFixed(1)}%`}
            />
          </div>
        </div>
      </div>

      {/* 2. Total Trees Tapped */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-slate-300 transition-all">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Trees Tapped</span>
          <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
            <TreePine className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-baseline space-x-2">
          <span className="text-2xl font-bold text-slate-900">{formatNumber(stats.totalTrees)}</span>
          <span className="text-xs text-slate-400 font-medium">trees</span>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <span>Avg per Tapper Shift:</span>
          <span className="font-bold text-teal-700">{formatNumber(stats.avgTreesPerTapperDay)} trees</span>
        </div>
      </div>

      {/* 3. Total Compensation / Salary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-slate-300 transition-all">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Salary & Incentives</span>
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <Coins className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-baseline space-x-2">
          <span className="text-2xl font-bold text-blue-600">{formatCurrency(stats.totalCost)}</span>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <span>Salary: <strong className="text-slate-700">{formatCurrency(stats.totalSalary)}</strong></span>
          {stats.totalIncentive > 0 && (
            <span>Incentive: <strong className="text-blue-700">{formatCurrency(stats.totalIncentive)}</strong></span>
          )}
        </div>
      </div>

      {/* 4. Yield Efficiency Rate */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-slate-300 transition-all">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Yield Rate / 100 Trees</span>
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <Zap className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-baseline space-x-2">
          <span className="text-2xl font-bold text-green-600">
            {stats.yieldEfficiency100Trees.toFixed(2)}
          </span>
          <span className="text-xs text-slate-400 font-medium">kg latex</span>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <span>Active Operations:</span>
          <span className="font-bold text-slate-700">
            {stats.activeSitesCount} Blocks • {stats.activeTappersCount} Tappers
          </span>
        </div>
      </div>
    </div>
  );
};
