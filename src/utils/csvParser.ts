import Papa from 'papaparse';
import { TappingRecord } from '../types';

export const DEFAULT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit?usp=sharing';

export function getCsvExportUrl(url: string): string {
  if (!url) return 'https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/export?format=csv';
  
  if (url.includes('docs.google.com/spreadsheets')) {
    if (url.includes('/export?format=csv')) return url;
    
    const sheetIdMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      const gidMatch = url.match(/[?&]gid=([0-9]+)/);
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
