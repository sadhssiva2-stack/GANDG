import React, { useState, useEffect, useMemo } from 'react';
import { TappingRecord, FilterState, ActiveTab } from './types';
import defaultSheetData from './data/defaultSheetData.json';
import {
  filterRecords,
  calculateKPIs,
  calculateSiteBlockSummaries,
  calculateTapperSummaries,
  calculateDateSummaries,
  exportToCSV
} from './utils/dataProcessor';
import {
  DEFAULT_SHEET_URL,
  fetchLiveSheetRecords
} from './utils/csvParser';

import { Navbar } from './components/Navbar';
import { FilterBar } from './components/FilterBar';
import { KPICards } from './components/KPICards';
import { OverviewView } from './components/OverviewView';
import { SiteBlockView } from './components/SiteBlockView';
import { TapperView } from './components/TapperView';
import { DateView } from './components/DateView';
import { RawDataView } from './components/RawDataView';
import { SiteBlockA4ReportView } from './components/SiteBlockA4ReportView';
import { Sheet2AnalysisView } from './components/Sheet2AnalysisView';
import { PurchaseAnalysisView } from './components/PurchaseAnalysisView';
import { SiteWiseWorksView } from './components/SiteWiseWorksView';
import { ReportsView } from './components/ReportsView';
import { AIInsightsModal } from './components/AIInsightsModal';

import { SheetLinkModal } from './components/SheetLinkModal';

export default function App() {
  const [records, setRecords] = useState<TappingRecord[]>(defaultSheetData as TappingRecord[]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sheetUrl, setSheetUrl] = useState<string>(DEFAULT_SHEET_URL);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [dataSource, setDataSource] = useState<string>('cached_fallback');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Modals
  const [showSheetModal, setShowSheetModal] = useState<boolean>(false);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);

  // Filters State
  const [filters, setFilters] = useState<FilterState>({
    searchQuery: '',
    startDate: '',
    endDate: '',
    district: 'ALL',
    scheme: 'ALL',
    tapping: 'ALL',
    tapper: 'ALL',
    siteBlock: 'ALL',
    area: 'ALL'
  });

  // Fetch live Google Sheet data (server or client-side direct fallback)
  const syncLiveData = async (targetUrl: string = sheetUrl) => {
    setIsSyncing(true);
    try {
      const result = await fetchLiveSheetRecords(targetUrl);
      if (result.data && result.data.length > 0) {
        setRecords(result.data);
        setDataSource(result.source || 'live_google_sheet');
        const now = new Date().toLocaleTimeString();
        setLastSyncedAt(now);

        try {
          localStorage.setItem('cached_sheet_data', JSON.stringify(result.data));
          localStorage.setItem('cached_sheet_url', targetUrl);
          localStorage.setItem('cached_sheet_time', now);
        } catch (e) {
          console.warn('Storage quota exceeded:', e);
        }
      }
    } catch (err) {
      console.warn('Live sync notice, keeping current dataset:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    let initialUrl = DEFAULT_SHEET_URL;
    try {
      const savedUrl = localStorage.getItem('cached_sheet_url');
      if (savedUrl) {
        setSheetUrl(savedUrl);
        initialUrl = savedUrl;
      }

      const savedData = localStorage.getItem('cached_sheet_data');
      if (savedData) {
        const parsed = JSON.parse(savedData);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecords(parsed);
          setDataSource('local_cache');
        }
      }
      const savedTime = localStorage.getItem('cached_sheet_time');
      if (savedTime) setLastSyncedAt(savedTime);
    } catch (e) {
      console.warn('Could not restore from localStorage:', e);
    }

    syncLiveData(initialUrl);
  }, []);

  // Compute unique lists for filter dropdowns from all records
  const districtsList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => r.district && set.add(r.district.trim()));
    return Array.from(set).sort();
  }, [records]);

  const schemesList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => r.scheme && set.add(r.scheme.trim()));
    return Array.from(set).sort();
  }, [records]);

  const tappingsList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => r.tapping && set.add(r.tapping.trim()));
    return Array.from(set).sort();
  }, [records]);

  const tappersList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => r.tapper && set.add(r.tapper.trim()));
    return Array.from(set).sort();
  }, [records]);

  const sitesList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => r.siteBlock && set.add(r.siteBlock.trim()));
    return Array.from(set).sort();
  }, [records]);

  const areasList = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => r.area && set.add(r.area.trim()));
    return Array.from(set).sort();
  }, [records]);

  // Derived filtered data
  const filteredRecords = useMemo(() => {
    return filterRecords(records, filters);
  }, [records, filters]);

  // Metrics & Summaries
  const stats = useMemo(() => calculateKPIs(filteredRecords), [filteredRecords]);
  const siteSummaries = useMemo(() => calculateSiteBlockSummaries(filteredRecords), [filteredRecords]);
  const tapperSummaries = useMemo(() => calculateTapperSummaries(filteredRecords), [filteredRecords]);
  const dateSummaries = useMemo(() => calculateDateSummaries(filteredRecords), [filteredRecords]);

  // Highlights for AI insights
  const topSite = siteSummaries[0]?.siteBlock || 'N/A';
  const topSiteYield = siteSummaries[0]?.totalLatexKg || 0;
  const topTapper = tapperSummaries[0]?.tapper || 'N/A';
  const topTapperYield = tapperSummaries[0]?.totalLatexKg || 0;

  const handleResetFilters = () => {
    setFilters({
      searchQuery: '',
      startDate: '',
      endDate: '',
      district: 'ALL',
      scheme: 'ALL',
      tapping: 'ALL',
      tapper: 'ALL',
      siteBlock: 'ALL',
      area: 'ALL'
    });
  };

  const handleExportCSV = () => {
    exportToCSV(filteredRecords, `rubber_tapping_report_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const handleAddRecord = (newRec: Omit<TappingRecord, 'id'>) => {
    const created: TappingRecord = {
      ...newRec,
      id: `custom-${Date.now()}`
    };
    setRecords(prev => [created, ...prev]);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Navigation Header */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onRefresh={() => syncLiveData(sheetUrl)}
        onOpenSheetModal={() => setShowSheetModal(true)}
        onExport={handleExportCSV}
        onOpenAiInsights={() => setShowAiModal(true)}
        isSyncing={isSyncing}
        dataSource={dataSource}
        totalRecords={records.length}
        lastSyncedAt={lastSyncedAt}
      />

      {/* Filter Control Bar */}
      <FilterBar
        filters={filters}
        setFilters={setFilters}
        districtsList={districtsList}
        schemesList={schemesList}
        tappingsList={tappingsList}
        tappersList={tappersList}
        sitesList={sitesList}
        areasList={areasList}
        totalFilteredCount={filteredRecords.length}
        totalRecordsCount={records.length}
        onReset={handleResetFilters}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Executive KPI Summary Row */}
        <KPICards stats={stats} />

        {/* Tab Content Views */}
        {activeTab === 'reports' && (
          <ReportsView mainSheetRecords={filteredRecords} />
        )}

        {activeTab === 'site_wise_works' && (
          <SiteWiseWorksView />
        )}

        {activeTab === 'purchase_analysis' && (
          <PurchaseAnalysisView />
        )}

        {activeTab === 'overview' && (

          <OverviewView
            stats={stats}
            siteSummaries={siteSummaries}
            tapperSummaries={tapperSummaries}
            dateSummaries={dateSummaries}
            records={filteredRecords}
            onSelectSite={siteName => {
              setFilters(prev => ({ ...prev, siteBlock: siteName }));
              setActiveTab('site_block');
            }}
            onSelectTapper={tapperName => {
              setFilters(prev => ({ ...prev, tapper: tapperName }));
              setActiveTab('tapper');
            }}
            onOpenAiInsights={() => setShowAiModal(true)}
          />
        )}

        {activeTab === 'sheet2' && (
          <Sheet2AnalysisView mainSheetRecords={filteredRecords} />
        )}

        {activeTab === 'site_block' && (
          <SiteBlockView siteSummaries={siteSummaries} allRecords={filteredRecords} onOpenA4Report={(siteName) => {
            if (siteName) {
              setFilters(prev => ({ ...prev, siteBlock: siteName }));
            }
            setActiveTab('report');
          }} />
        )}

        {activeTab === 'report' && (
          <SiteBlockA4ReportView
            siteSummaries={siteSummaries}
            allRecords={filteredRecords}
            initialSite={filters.siteBlock}
          />
        )}

        {activeTab === 'tapper' && (
          <TapperView tapperSummaries={tapperSummaries} allRecords={filteredRecords} />
        )}

        {activeTab === 'date' && (
          <DateView dateSummaries={dateSummaries} allRecords={filteredRecords} />
        )}

        {activeTab === 'ledger' && (
          <RawDataView
            records={filteredRecords}
            onAddRecord={handleAddRecord}
            onExport={handleExportCSV}
          />
        )}
      </main>

      {/* Modals */}
      <AIInsightsModal
        isOpen={showAiModal}
        onClose={() => setShowAiModal(false)}
        stats={stats}
        topSite={topSite}
        topSiteYield={topSiteYield}
        topTapper={topTapper}
        topTapperYield={topTapperYield}
      />

      <SheetLinkModal
        isOpen={showSheetModal}
        onClose={() => setShowSheetModal(false)}
        currentSheetUrl={sheetUrl}
        onSyncWithUrl={async newUrl => {
          setSheetUrl(newUrl);
          await syncLiveData(newUrl);
        }}
        onFileUpload={uploadedRecords => {
          setRecords(uploadedRecords);
          setDataSource('custom_csv_upload');
        }}
        isSyncing={isSyncing}
        dataSource={dataSource}
      />
    </div>
  );
}
