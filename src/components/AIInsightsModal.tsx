import React, { useState, useEffect } from 'react';
import { KPIStats } from '../types';
import { Sparkles, X, Loader2, Bot, CheckCircle, RefreshCw } from 'lucide-react';
import { authFetch, isBackendUnavailable, markBackendUnavailable, safeReadJson } from '../utils/authSession';

interface AIInsightsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: KPIStats;
  topSite: string;
  topSiteYield: number;
  topTapper: string;
  topTapperYield: number;
}

export const AIInsightsModal: React.FC<AIInsightsModalProps> = ({
  isOpen,
  onClose,
  stats,
  topSite,
  topSiteYield,
  topTapper,
  topTapperYield
}) => {
  const [loading, setLoading] = useState(false);
  const [insight, setInsight] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchInsights = async () => {
    setLoading(true);
    setError(null);

    try {
      if (isBackendUnavailable()) {
        throw new Error('AI Insights requires the backend server with GEMINI_API_KEY configured.');
      }

      const summaryPayload = {
        totalProductionKg: Math.round(stats.totalProductionKg),
        totalLatexKg: Math.round(stats.totalLatexKg),
        totalScrapKg: Math.round(stats.totalScrapKg),
        totalTrees: stats.totalTrees,
        totalSalary: Math.round(stats.totalSalary),
        yieldRate: stats.yieldEfficiency100Trees.toFixed(2),
        scrapRatio: stats.scrapPercentage.toFixed(1),
        topSite,
        topSiteYield: Math.round(topSiteYield),
        topTapper,
        topTapperYield: Math.round(topTapperYield),
        activeTappers: stats.activeTappersCount,
        activeSites: stats.activeSitesCount
      };

      const res = await authFetch('/api/ai-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: summaryPayload })
      });

      const parsed = await safeReadJson<{ insight?: string; error?: string }>(res);
      if (parsed.isHtml || res.status === 404 || res.status === 405) {
        markBackendUnavailable(true);
        throw new Error('AI Insights requires the backend server with GEMINI_API_KEY configured.');
      }
      const data = parsed.data;
      if (!res.ok || !data || data.error) {
        throw new Error(data?.error || 'Failed to generate AI insights');
      }

      setInsight(data.insight || '');
    } catch (err: any) {
      setError(err?.message || 'Error generating insights');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && !insight && !loading) {
      fetchInsights();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-slate-900">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-lg bg-blue-600 text-white">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wide">AI Plantation Yield Intelligence</h3>
              <p className="text-xs text-slate-400">Powered by Gemini for rubber estate yield optimization</p>
            </div>
          </div>

          <button onClick={onClose} className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 bg-white">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <p className="text-sm font-bold text-slate-800">Analyzing plantation metrics & yield efficiency...</p>
              <p className="text-xs text-slate-500">Evaluating tappers, block latex ratios, and compensation</p>
            </div>
          ) : error ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 space-y-2">
              <p className="font-bold">Unable to generate AI briefing:</p>
              <p>{error}</p>
              <button
                onClick={fetchInsights}
                className="mt-2 px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg"
              >
                Retry AI Analysis
              </button>
            </div>
          ) : insight ? (
            <div className="text-xs leading-relaxed space-y-3 text-slate-700 font-normal">
              {insight.split('\n').map((line, idx) => {
                if (line.startsWith('#')) {
                  return (
                    <h4 key={idx} className="text-sm font-bold text-slate-900 pt-3 border-b border-slate-200 pb-1 uppercase tracking-wide">
                      {line.replace(/^#+\s*/, '')}
                    </h4>
                  );
                }
                if (line.startsWith('- ') || line.startsWith('* ')) {
                  return (
                    <li key={idx} className="ml-4 list-disc text-slate-700 font-medium">
                      {line.substring(2)}
                    </li>
                  );
                }
                return <p key={idx}>{line}</p>;
              })}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 font-medium">
          <span>Estate Operations Briefing • AI Assistant</span>
          <button
            onClick={fetchInsights}
            disabled={loading}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 border border-slate-300 disabled:opacity-50 shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
            <span>Regenerate Briefing</span>
          </button>
        </div>
      </div>
    </div>
  );
};
