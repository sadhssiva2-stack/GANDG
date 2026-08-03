import Papa from 'papaparse';
import { TappingRecord, PurchaseRecord, JobWorkRecord } from '../types';
import defaultPurchaseData from '../data/defaultPurchaseData.json';
import defaultJobWorkData from '../data/defaultJobWorkData.json';

export const DEFAULT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit?usp=sharing';
export const DEFAULT_SHEET2_URL = 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit#gid=1';
export const DEFAULT_PURCHASE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit?gid=1010856880#gid=1010856880';
export const DEFAULT_SHEET3_JOBWORK_URL = 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit?gid=2089918536#gid=2089918536';

export function getCsvExportUrl(url: string): string {
  if (!url) return 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/export?format=csv';
  
  if (url.includes('docs.google.com/spreadsheets')) {
    if (url.includes('/export?format=csv')) return url;
    
    const sheetIdMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = url.match(/[?&#]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;
    }
  }
  return url;
}

export function parseCsvToRecords(csvText: string): TappingRecord[] {
  const parseResult = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return [];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getValue = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toUpperCase().includes(pKey.toUpperCase()));
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (!val) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: TappingRecord[] = [];

  rawRows.forEach((row, idx) => {
    const rawDate = String(getValue(row, ['DATE']) || '').trim();
    if (!rawDate && Object.values(row).every(v => !v || String(v).trim() === '')) {
      return;
    }

    let isoDate = rawDate;
    if (rawDate.includes('/')) {
      const parts = rawDate.split('/');
      if (parts.length === 3) {
        const m = parts[0].padStart(2, '0');
        const d = parts[1].padStart(2, '0');
        let y = parts[2];
        if (y.length === 2) y = '20' + y;
        isoDate = `${y}-${m}-${d}`;
      }
    }

    const tapper = String(getValue(row, ['NAME OF TAPPER', 'TAPPER']) || 'Unspecified').trim();
    const siteBlock = String(getValue(row, ['SITE//BLOCK', 'SITE', 'BLOCK']) || 'Unspecified').trim();
    const noOfTrees = cleanNum(getValue(row, ['NO OF TREES', 'TREES']));
    const latex = cleanNum(getValue(row, ['LATEX']));
    const scrap = cleanNum(getValue(row, ['SCRAP']));
    const salary = cleanNum(getValue(row, ['SALARY', 'PAY']));
    const incentive = cleanNum(getValue(row, ['INCENTIVE']));
    const remark = String(getValue(row, ['REMARK', 'REMARKS']) || '').trim();
    const supervisor = String(getValue(row, ['SUPERVISOR']) || 'SUBASH').trim();
    const area = String(getValue(row, ['AREA']) || '').trim();
    const tapping = String(getValue(row, ['TAPPING']) || 'D3').trim();
    const scheme = String(getValue(row, ['SCHEME']) || 'ADOPTION').trim();
    const district = String(getValue(row, ['DISTRICT']) || 'KOLLAM').trim();

    records.push({
      id: `rec-${idx + 1}-${Date.now()}`,
      date: rawDate,
      isoDate,
      tapper: tapper || 'Unspecified',
      siteBlock: siteBlock || 'Unspecified',
      noOfTrees,
      latex,
      scrap,
      salary,
      incentive,
      remark,
      supervisor: supervisor || 'SUBASH',
      area,
      tapping: tapping || 'D3',
      scheme: scheme || 'ADOPTION',
      district: district || 'KOLLAM'
    });
  });

  return records;
}

export async function fetchLiveSheetRecords(targetUrl: string): Promise<{ data: TappingRecord[]; source: string }> {
  // 1. First try backend server route /api/sheet-data if server is running
  try {
    const res = await fetch(`/api/sheet-data?url=${encodeURIComponent(targetUrl)}`);
    if (res.ok) {
      const result = await res.json();
      if (result.success && Array.isArray(result.data) && result.data.length > 0) {
        return { data: result.data, source: result.source || 'live_google_sheet' };
      }
    }
  } catch (err) {
    console.warn('Backend /api/sheet-data not available or failed, trying client-side direct fetch:', err);
  }

  // 2. Direct client-side fetch from Google Sheet CSV export endpoint
  const csvExportUrl = getCsvExportUrl(targetUrl);
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors' });
    if (response.ok) {
      const csvText = await response.text();
      const parsed = parseCsvToRecords(csvText);
      if (parsed.length > 0) {
        return { data: parsed, source: 'live_google_sheet_direct' };
      }
    }
  } catch (err) {
    console.warn('Direct CSV export fetch failed, trying GViz export endpoint:', err);
  }

  // 3. Fallback direct client-side fetch from GViz endpoint if export?format=csv hit CORS or issue
  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = targetUrl.match(/[?&]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToRecords(csvText);
          if (parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet_gviz' };
          }
        }
      } catch (err) {
        console.warn('GViz fetch failed:', err);
      }
    }
  }

  throw new Error('Unable to fetch live Google Sheet data directly or via server');
}

export function parseCsvToPurchaseRecords(csvText: string): PurchaseRecord[] {
  const parseResult = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return defaultPurchaseData as PurchaseRecord[];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getValue = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toUpperCase().includes(pKey.toUpperCase()));
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (!val) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: PurchaseRecord[] = [];

  rawRows.forEach((row, idx) => {
    const rawDate = String(getValue(row, ['DATE']) || '').trim();
    const site = String(getValue(row, ['SITE', 'SUPPLIER', 'LOCATION', 'BLOCK']) || '').trim();
    if (!rawDate && !site && Object.values(row).every(v => !v || String(v).trim() === '')) {
      return;
    }

    let isoDate = rawDate;
    if (rawDate.includes('-')) {
      const parts = rawDate.split('-');
      if (parts.length === 3) {
        // e.g. 05-05-2026 -> 2026-05-05
        if (parts[2].length === 4) {
          isoDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        }
      }
    } else if (rawDate.includes('/')) {
      const parts = rawDate.split('/');
      if (parts.length === 3) {
        const m = parts[0].padStart(2, '0');
        const d = parts[1].padStart(2, '0');
        let y = parts[2];
        if (y.length === 2) y = '20' + y;
        isoDate = `${y}-${m}-${d}`;
      }
    }

    const rawId = getValue(row, ['ID']) || (idx + 1);
    const noOfBarrels = cleanNum(getValue(row, ['NO. BRLS', 'BRLS', 'BARRELS', 'NO OF BRLS']));
    const wetWeight = cleanNum(getValue(row, ['WET.WT', 'WET WT', 'WET WEIGHT', 'WET']));
    const drc = cleanNum(getValue(row, ['DRC', 'DRC %']));
    const dryWeight = cleanNum(getValue(row, ['DRY WT', 'DRY.WT', 'DRY WEIGHT', 'DRY']));
    const rate = cleanNum(getValue(row, ['RATE', 'PRICE']));
    const amount = cleanNum(getValue(row, ['AMOUNT', 'TOTAL AMOUNT', 'TOTAL']));

    records.push({
      id: `pur-${rawId}-${idx + 1}`,
      rawId,
      date: rawDate || '05-05-2026',
      isoDate: isoDate || '2026-05-05',
      site: site || 'Unspecified Site',
      noOfBarrels,
      wetWeight,
      drc,
      dryWeight,
      rate,
      amount
    });
  });

  return records.length > 0 ? records : (defaultPurchaseData as PurchaseRecord[]);
}

export async function fetchLivePurchaseRecords(targetUrl: string): Promise<{ data: PurchaseRecord[]; source: string }> {
  // 1. Direct client-side fetch from Google Sheet CSV export
  const csvExportUrl = getCsvExportUrl(targetUrl);
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors' });
    if (response.ok) {
      const csvText = await response.text();
      const parsed = parseCsvToPurchaseRecords(csvText);
      if (parsed && parsed.length > 0) {
        return { data: parsed, source: 'live_google_sheet2' };
      }
    }
  } catch (err) {
    console.warn('Direct purchase CSV fetch failed, trying GViz endpoint:', err);
  }

  // 2. GViz fallback endpoint
  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = targetUrl.match(/[?&]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '&gid=1010856880';
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToPurchaseRecords(csvText);
          if (parsed && parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet2_gviz' };
          }
        }
      } catch (err) {
        console.warn('GViz purchase fetch failed:', err);
      }
    }
  }

  // Fallback to default purchase data
  return { data: defaultPurchaseData as PurchaseRecord[], source: 'default_local_data' };
}

export function parseCsvToJobWorkRecords(csvText: string): JobWorkRecord[] {
  const parseResult = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim()
  });

  if (!parseResult.data || !Array.isArray(parseResult.data) || parseResult.data.length === 0) {
    return defaultJobWorkData as JobWorkRecord[];
  }

  const rawRows = parseResult.data as Record<string, any>[];

  const getValue = (row: Record<string, any>, possibleKeys: string[]) => {
    const keys = Object.keys(row);
    for (const pKey of possibleKeys) {
      const foundKey = keys.find(k => k.trim().toUpperCase().includes(pKey.toUpperCase()));
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        return row[foundKey];
      }
    }
    return '';
  };

  const cleanNum = (val: any) => {
    if (!val) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const records: JobWorkRecord[] = [];

  rawRows.forEach((row, idx) => {
    const rawDate = String(getValue(row, ['DATE']) || '').trim();
    const site = String(getValue(row, ['SITE', 'LOCATION', 'BLOCK', 'ESTATE']) || '').trim();
    if (!rawDate && !site && Object.values(row).every(v => !v || String(v).trim() === '')) {
      return;
    }

    let isoDate = rawDate;
    if (rawDate.includes('-')) {
      const parts = rawDate.split('-');
      if (parts.length === 3 && parts[2].length === 4) {
        isoDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    } else if (rawDate.includes('/')) {
      const parts = rawDate.split('/');
      if (parts.length === 3) {
        const m = parts[0].padStart(2, '0');
        const d = parts[1].padStart(2, '0');
        let y = parts[2];
        if (y.length === 2) y = '20' + y;
        isoDate = `${y}-${m}-${d}`;
      }
    }

    const rawId = getValue(row, ['ID', 'JOB ID', 'SL NO']) || (idx + 101);
    const jobType = String(getValue(row, ['JOB TYPE', 'WORK TYPE', 'JOB', 'DESCRIPTION', 'TASK']) || 'Job Work').trim();
    const worker = String(getValue(row, ['WORKER', 'CONTRACTOR', 'TAPPER', 'NAME', 'PERSON']) || 'General Worker').trim();
    const unitsDone = cleanNum(getValue(row, ['UNITS', 'TREES', 'QUANTITY', 'QTY', 'NO OF TREES', 'ACRES']));
    const unitType = String(getValue(row, ['UNIT TYPE', 'UNIT', 'TYPE']) || 'Trees').trim();
    const ratePerUnit = cleanNum(getValue(row, ['RATE', 'RATE PER UNIT', 'PRICE']));
    const laborCost = cleanNum(getValue(row, ['LABOR COST', 'LABOUR', 'WAGES', 'SALARY']));
    const materialCost = cleanNum(getValue(row, ['MATERIAL COST', 'MATERIAL', 'SUPPLIES', 'EXPENSE']));
    let totalAmount = cleanNum(getValue(row, ['TOTAL', 'TOTAL AMOUNT', 'AMOUNT', 'COST']));

    if (totalAmount === 0 && (laborCost > 0 || materialCost > 0)) {
      totalAmount = laborCost + materialCost;
    } else if (totalAmount === 0 && unitsDone > 0 && ratePerUnit > 0) {
      totalAmount = unitsDone * ratePerUnit;
    }

    const statusRaw = String(getValue(row, ['STATUS']) || '').trim().toLowerCase();
    let status: 'Completed' | 'In Progress' | 'Verified' = 'Verified';
    if (statusRaw.includes('progress')) status = 'In Progress';
    else if (statusRaw.includes('comp')) status = 'Completed';

    const remarks = String(getValue(row, ['REMARKS', 'NOTE', 'REMARK']) || '').trim();

    records.push({
      id: `job-${rawId}-${idx + 1}`,
      rawId,
      date: rawDate || '05-05-2026',
      isoDate: isoDate || '2026-05-05',
      site: site || 'Unspecified Site',
      jobType,
      worker,
      unitsDone,
      unitType,
      ratePerUnit,
      laborCost: laborCost || Math.round(totalAmount * 0.7),
      materialCost: materialCost || Math.round(totalAmount * 0.3),
      totalAmount,
      status,
      remarks
    });
  });

  return records.length > 0 ? records : (defaultJobWorkData as JobWorkRecord[]);
}

export async function fetchLiveJobWorkRecords(targetUrl: string): Promise<{ data: JobWorkRecord[]; source: string }> {
  const csvExportUrl = getCsvExportUrl(targetUrl);
  try {
    const response = await fetch(csvExportUrl, { mode: 'cors' });
    if (response.ok) {
      const csvText = await response.text();
      const parsed = parseCsvToJobWorkRecords(csvText);
      if (parsed && parsed.length > 0) {
        return { data: parsed, source: 'live_google_sheet3' };
      }
    }
  } catch (err) {
    console.warn('Direct job work CSV fetch failed:', err);
  }

  if (targetUrl.includes('docs.google.com/spreadsheets')) {
    const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = targetUrl.match(/[?&]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '&gid=2';
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}`;
      try {
        const response = await fetch(gvizUrl, { mode: 'cors' });
        if (response.ok) {
          const csvText = await response.text();
          const parsed = parseCsvToJobWorkRecords(csvText);
          if (parsed && parsed.length > 0) {
            return { data: parsed, source: 'live_google_sheet3_gviz' };
          }
        }
      } catch (err) {
        console.warn('GViz job work fetch failed:', err);
      }
    }
  }

  return { data: defaultJobWorkData as JobWorkRecord[], source: 'default_local_data' };
}


