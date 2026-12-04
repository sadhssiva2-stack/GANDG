import jsPDF from 'jspdf';
import { formatDDMMYY, formatNumber } from './dataProcessor';

export interface TappingReportPdfSiteRow {
  siteBlock: string;
  tappersList: string[];
  tapperCount: number;
  isConsolidated: boolean;
  tapping: string;
  daysCount: number;
  entriesCount: number;
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  yieldPer100Trees?: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  totalPayout: number;
}

export interface TappingReportPdfTapperRow {
  tapper: string;
  sitesList: string[];
  sitesCount: number;
  daysCount: number;
  entriesCount: number;
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  yieldPer100Trees?: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  grossPayout?: number;
  totalAdvance?: number;
  totalPayout: number;
}

export interface TappingReportPdfTotals {
  sitesCount: number;
  consolidatedSitesCount: number;
  tappersCount: number;
  entriesCount: number;
  totalTrees: number;
  totalLatex: number;
  totalScrap: number;
  totalSalary: number;
  totalProductionIncentive: number;
  totalOtherIncentivesAndBata: number;
  totalIncentivesAndBata: number;
  totalGrossPayout?: number;
  totalAdvance?: number;
  totalPayout: number;
}

export interface TappingReportPdfDifferenceSiteRow {
  siteBlock: string;
  tappingDaysCount: number;
  purchaseDatesCount: number;
  totalTappedWetKg: number;
  totalPurchaseWetKg: number;
  totalBalanceStockKg: number;
  totalDifferenceKg: number;
  totalDryWeightKg: number;
  totalAmount: number;
}

export interface TappingReportPdfDifferenceDateRow {
  dateLabel: string;
  windowLabel: string;
  tappingEntriesCount: number;
  barrelsCount: number;
  tappedWetKg: number;
  purchaseWetKg: number;
  balanceStockKg: number;
  differenceKg: number;
  dryWeightKg: number;
  amount: number;
}

export interface TappingReportPdfDifferenceTotals {
  sitesCount: number;
  purchaseDatesCount: number;
  totalTappedWetKg: number;
  totalPurchaseWetKg: number;
  totalBalanceStockKg: number;
  totalDifferenceKg: number;
  totalDryWeightKg: number;
  totalAmount: number;
}

export interface TappingReportPdfParams {
  reportKind: 'site_wise' | 'tapper_wise' | 'site_difference';
  startDate: string;
  endDate: string;
  districtFilter: string;
  tappingFilter: string;
  searchQuery: string;
  onlyConsolidatedSites?: boolean;
  excludeProductionIncentive?: boolean;
  siteRows: TappingReportPdfSiteRow[];
  tapperRows: TappingReportPdfTapperRow[];
  totals: TappingReportPdfTotals;
  differenceSiteRows?: TappingReportPdfDifferenceSiteRow[];
  differenceSelectedSite?: string | null;
  differenceDateRows?: TappingReportPdfDifferenceDateRow[];
  differenceTotals?: TappingReportPdfDifferenceTotals;
  fileName: string;
}

interface PdfColumn {
  header: string;
  width: number;
  align: 'left' | 'right' | 'center';
}

function pdfSafeText(val: string | number | null | undefined): string {
  return String(val ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u20B9/g, 'Rs.')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmtNum(val: number, decimals = 0): string {
  return formatNumber(Number(val) || 0, decimals);
}

function fmtKgNum(val: number): string {
  const num = Number(val) || 0;
  return formatNumber(num, num % 1 === 0 ? 0 : 1);
}

function fmtRs(val: number): string {
  return `Rs. ${formatNumber(Math.round(Number(val) || 0), 0)}`;
}

export function downloadTappingReportA4Pdf(params: TappingReportPdfParams): string {
  const {
    reportKind,
    startDate,
    endDate,
    districtFilter,
    tappingFilter,
    searchQuery,
    onlyConsolidatedSites = false,
    excludeProductionIncentive = false,
    siteRows,
    tapperRows,
    totals,
    differenceSiteRows = [],
    differenceSelectedSite = null,
    differenceDateRows = [],
    differenceTotals,
    fileName
  } = params;

  const isDiffSiteDrilldown =
    reportKind === 'site_difference' && Boolean(differenceSelectedSite);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 186mm
  const bottomLimit = pageHeight - 16; // reserve space for footer

  const dateRangeText =
    startDate && endDate
      ? `${formatDDMMYY(startDate)} to ${formatDDMMYY(endDate)}`
      : startDate
      ? `From ${formatDDMMYY(startDate)}`
      : endDate
      ? `Up to ${formatDDMMYY(endDate)}`
      : 'All Dates';

  const generatedOn = formatDDMMYY(new Date());

  const filterParts: string[] = [];
  if (districtFilter && districtFilter !== 'ALL') filterParts.push(`District: ${districtFilter}`);
  if (tappingFilter && tappingFilter !== 'ALL') filterParts.push(`Tapping: ${tappingFilter}`);
  if (searchQuery.trim()) filterParts.push(`Search: "${searchQuery.trim()}"`);
  if (reportKind === 'site_wise' && onlyConsolidatedSites) {
    filterParts.push('Filter: Multi-Tapper Consolidated Sites Only');
  }
  if (reportKind !== 'site_difference' && excludeProductionIncentive) {
    filterParts.push('Production Incentive: Excluded');
  }
  if (isDiffSiteDrilldown && differenceSelectedSite) {
    filterParts.push(`Site: ${differenceSelectedSite}`);
  }

  const totalYieldPer100 =
    totals.totalTrees > 0 ? (totals.totalLatex / totals.totalTrees) * 100 : 0;

  const columns: PdfColumn[] =
    reportKind === 'site_difference'
      ? isDiffSiteDrilldown
        ? [
            { header: '#', width: 7, align: 'center' },
            { header: 'Purchase Date', width: 25, align: 'left' },
            { header: 'Tapping Window', width: 32, align: 'left' },
            { header: 'Barrels', width: 14, align: 'right' },
            { header: 'Tapped(Kg)', width: 21, align: 'right' },
            { header: 'Purchase(Kg)', width: 22, align: 'right' },
            { header: 'Bal Stock(Kg)', width: 22, align: 'right' },
            { header: 'Difference(Kg)', width: 23, align: 'right' },
            { header: 'Amount(Rs)', width: 20, align: 'right' }
          ]
        : [
            { header: '#', width: 7, align: 'center' },
            { header: 'Site // Block', width: 41, align: 'left' },
            { header: 'Tap Days', width: 15, align: 'right' },
            { header: 'Purch.', width: 14, align: 'right' },
            { header: 'Tapped(Kg)', width: 22, align: 'right' },
            { header: 'Purchase(Kg)', width: 22, align: 'right' },
            { header: 'Bal Stock(Kg)', width: 22, align: 'right' },
            { header: 'Difference(Kg)', width: 23, align: 'right' },
            { header: 'Amount(Rs)', width: 20, align: 'right' }
          ]
      : reportKind === 'site_wise'
      ? [
          { header: '#', width: 6, align: 'center' },
          { header: 'Site // Block', width: 26, align: 'left' },
          { header: 'Tapper(s)', width: 28, align: 'left' },
          { header: 'Tap', width: 9, align: 'left' },
          { header: 'Trees', width: 14, align: 'right' },
          { header: 'Latex(Kg)', width: 14, align: 'right' },
          { header: 'Scrap(Kg)', width: 12, align: 'right' },
          { header: 'Yield/100T', width: 15, align: 'right' },
          { header: 'Salary', width: 15, align: 'right' },
          { header: 'Prod.Inc', width: 15, align: 'right' },
          { header: 'Oth/Bata', width: 15, align: 'right' },
          { header: 'Total(Rs)', width: 17, align: 'right' }
        ]
      : [
          { header: '#', width: 6, align: 'center' },
          { header: 'Tapper Name', width: 25, align: 'left' },
          { header: 'Sites Worked', width: 29, align: 'left' },
          { header: 'Trees', width: 13, align: 'right' },
          { header: 'Latex(Kg)', width: 13, align: 'right' },
          { header: 'Scrap(Kg)', width: 11, align: 'right' },
          { header: 'Yield/100T', width: 13, align: 'right' },
          { header: 'Salary', width: 14, align: 'right' },
          { header: 'Prod.Inc', width: 14, align: 'right' },
          { header: 'Oth/Bata', width: 14, align: 'right' },
          { header: 'Advance', width: 15, align: 'right' },
          { header: 'Total(Rs)', width: 19, align: 'right' }
        ];

  const drawPageHeader = (isFirstPage: boolean): number => {
    let y = 13;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('G AND G RUBBERS', marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafeText(`Date Range: ${dateRangeText}`), pageWidth - marginX, y - 1, {
      align: 'right'
    });

    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    const titleLabel =
      reportKind === 'site_difference'
        ? isDiffSiteDrilldown
          ? `Site Wise Difference Report - ${differenceSelectedSite} (Purchase Date Wise)`
          : 'Site Wise Difference Report - Total Consolidation'
        : reportKind === 'site_wise'
        ? 'Tapping Report - Site Wise (Consolidated)'
        : 'Tapping Report - Tapper Wise';
    doc.text(pdfSafeText(titleLabel), marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(`Generated: ${generatedOn}`), pageWidth - marginX, y, {
      align: 'right'
    });

    if (filterParts.length > 0) {
      y += 4.2;
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(pdfSafeText(filterParts.join('  |  ')), marginX, y);
    }

    y += 2.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 4;

    if (isFirstPage) {
      // Simple 4-cell Summary Totals Box
      const boxHeight = 14;
      const cellW = contentWidth / 4;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(marginX, y, contentWidth, boxHeight, 'FD');

      for (let i = 1; i < 4; i++) {
        doc.line(marginX + cellW * i, y, marginX + cellW * i, y + boxHeight);
      }

      const diffSummary = differenceTotals || {
        sitesCount: differenceSiteRows.length,
        purchaseDatesCount: differenceDateRows.length,
        totalTappedWetKg: 0,
        totalPurchaseWetKg: 0,
        totalBalanceStockKg: 0,
        totalDifferenceKg: 0,
        totalDryWeightKg: 0,
        totalAmount: 0
      };

      const summaryCells =
        reportKind === 'site_difference'
          ? [
              {
                label: 'Tapped Wet Weight',
                value: `${fmtKgNum(diffSummary.totalTappedWetKg)} kg`,
                sub: isDiffSiteDrilldown
                  ? `${diffSummary.purchaseDatesCount} Purchase Dates`
                  : `${diffSummary.sitesCount} Sites Covered`
              },
              {
                label: 'Latex Purchase',
                value: `${fmtKgNum(diffSummary.totalPurchaseWetKg)} kg`,
                sub: `Dry ${fmtKgNum(diffSummary.totalDryWeightKg)} kg`
              },
              {
                label: 'Site Balance Stock',
                value: `${fmtKgNum(diffSummary.totalBalanceStockKg)} kg`,
                sub: `Spend ${fmtRs(diffSummary.totalAmount)}`
              },
              {
                label: 'Difference (Variance)',
                value: `${fmtKgNum(diffSummary.totalDifferenceKg)} kg`,
                sub: 'Tapped - Purchase - Bal Stock'
              }
            ]
          : [
              {
                label: reportKind === 'site_wise' ? 'Sites / Consolidated' : 'Tappers / Sites',
                value:
                  reportKind === 'site_wise'
                    ? `${totals.sitesCount} Sites (${totals.consolidatedSitesCount} Multi)`
                    : `${totals.tappersCount} Tappers (${totals.sitesCount} Sites)`,
                sub: `${totals.tappersCount} Tappers Covered`
              },
              {
                label: 'Total Trees',
                value: fmtNum(totals.totalTrees),
                sub: `Latex ${fmtKgNum(totals.totalLatex)} kg`
              },
              {
                label: 'Yield / 100T',
                value: `${totalYieldPer100.toFixed(1)} kg`,
                sub: `Scrap ${fmtKgNum(totals.totalScrap)} kg`
              },
              {
                label: 'Total Payout',
                value: fmtRs(totals.totalPayout),
                sub:
                  reportKind === 'tapper_wise'
                    ? `Sal ${fmtNum(totals.totalSalary)} + PI ${fmtNum(totals.totalProductionIncentive)} + Oth ${fmtNum(totals.totalOtherIncentivesAndBata)} - Adv ${fmtNum(totals.totalAdvance || 0)}`
                    : `Sal ${fmtNum(totals.totalSalary)} + PI ${fmtNum(totals.totalProductionIncentive)} + Oth ${fmtNum(totals.totalOtherIncentivesAndBata)}`
              }
            ];

      summaryCells.forEach((cell, idx) => {
        const cx = marginX + cellW * idx + 2.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(pdfSafeText(cell.label), cx, y + 4.2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text(pdfSafeText(cell.value), cx, y + 9.1);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text(pdfSafeText(cell.sub), cx, y + 12.6);
      });

      y += boxHeight + 4.5;
    }

    return y;
  };

  const drawTableHeader = (y: number): number => {
    const headerH = 7;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentWidth, headerH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);

    let x = marginX;
    columns.forEach(col => {
      if (x > marginX) {
        doc.setDrawColor(203, 213, 225);
        doc.line(x, y, x, y + headerH);
      }
      const textX =
        col.align === 'right'
          ? x + col.width - 1.5
          : col.align === 'center'
          ? x + col.width / 2
          : x + 1.5;
      doc.text(pdfSafeText(col.header), textX, y + 4.7, { align: col.align });
      x += col.width;
    });

    return y + headerH;
  };

  const drawRow = (
    y: number,
    cells: string[],
    options: { isAlt?: boolean; isTotals?: boolean } = {}
  ): number => {
    doc.setFont('helvetica', options.isTotals ? 'bold' : 'normal');
    doc.setFontSize(7.3);

    const wrappedCells = cells.map((text, idx) => {
      const col = columns[idx];
      const maxTextW = Math.max(4, col.width - 3);
      return doc.splitTextToSize(pdfSafeText(text), maxTextW) as string[];
    });

    const maxLines = Math.max(1, ...wrappedCells.map(lines => lines.length));
    const lineH = 3.5;
    const rowH = Math.max(6.2, maxLines * lineH + 2.6);

    if (y + rowH > bottomLimit) {
      return -1; // signal page break
    }

    if (options.isTotals) {
      doc.setFillColor(226, 232, 240);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.3);
      doc.rect(marginX, y, contentWidth, rowH, 'FD');
    } else if (options.isAlt) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentWidth, rowH, 'FD');
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentWidth, rowH, 'FD');
    }

    doc.setTextColor(15, 23, 42);

    let x = marginX;
    columns.forEach((col, idx) => {
      if (x > marginX) {
        doc.setDrawColor(options.isTotals ? 148 : 226, options.isTotals ? 163 : 232, options.isTotals ? 184 : 240);
        doc.line(x, y, x, y + rowH);
      }
      const lines = wrappedCells[idx];
      const textX =
        col.align === 'right'
          ? x + col.width - 1.5
          : col.align === 'center'
          ? x + col.width / 2
          : x + 1.5;

      const totalTextH = lines.length * lineH;
      const startTextY = y + (rowH - totalTextH) / 2 + 2.6;
      lines.forEach((line, lineIdx) => {
        doc.text(line, textX, startTextY + lineIdx * lineH, { align: col.align });
      });

      x += col.width;
    });

    return y + rowH;
  };

  let cursorY = drawPageHeader(true);
  cursorY = drawTableHeader(cursorY);

  const getYield100 = (row: { totalTrees: number; totalLatex: number; yieldPer100Trees?: number }): string => {
    const val =
      typeof row.yieldPer100Trees === 'number'
        ? row.yieldPer100Trees
        : row.totalTrees > 0
        ? (row.totalLatex / row.totalTrees) * 100
        : 0;
    return val.toFixed(1);
  };

  const diffTotals = differenceTotals || {
    sitesCount: differenceSiteRows.length,
    purchaseDatesCount: differenceDateRows.length,
    totalTappedWetKg: 0,
    totalPurchaseWetKg: 0,
    totalBalanceStockKg: 0,
    totalDifferenceKg: 0,
    totalDryWeightKg: 0,
    totalAmount: 0
  };

  const bodyRows: string[][] =
    reportKind === 'site_difference'
      ? isDiffSiteDrilldown
        ? differenceDateRows.map((r, idx) => [
            String(idx + 1),
            r.dateLabel,
            r.windowLabel,
            fmtNum(r.barrelsCount),
            fmtKgNum(r.tappedWetKg),
            fmtKgNum(r.purchaseWetKg),
            fmtKgNum(r.balanceStockKg),
            fmtKgNum(r.differenceKg),
            fmtNum(Math.round(r.amount))
          ])
        : differenceSiteRows.map((r, idx) => [
            String(idx + 1),
            r.siteBlock,
            fmtNum(r.tappingDaysCount),
            fmtNum(r.purchaseDatesCount),
            fmtKgNum(r.totalTappedWetKg),
            fmtKgNum(r.totalPurchaseWetKg),
            fmtKgNum(r.totalBalanceStockKg),
            fmtKgNum(r.totalDifferenceKg),
            fmtNum(Math.round(r.totalAmount))
          ])
      : reportKind === 'site_wise'
      ? siteRows.map((r, idx) => [
          String(idx + 1),
          r.siteBlock,
          r.tapperCount > 1
            ? `${r.tappersList.join(', ')} (${r.tapperCount})`
            : r.tappersList.join(', '),
          r.tapping || '-',
          fmtNum(r.totalTrees),
          fmtKgNum(r.totalLatex),
          fmtKgNum(r.totalScrap),
          getYield100(r),
          fmtNum(Math.round(r.totalSalary)),
          fmtNum(Math.round(r.totalProductionIncentive)),
          fmtNum(Math.round(r.totalOtherIncentivesAndBata)),
          fmtNum(Math.round(r.totalPayout))
        ])
      : tapperRows.map((r, idx) => [
          String(idx + 1),
          r.tapper,
          r.sitesList.join(', '),
          fmtNum(r.totalTrees),
          fmtKgNum(r.totalLatex),
          fmtKgNum(r.totalScrap),
          getYield100(r),
          fmtNum(Math.round(r.totalSalary)),
          fmtNum(Math.round(r.totalProductionIncentive)),
          fmtNum(Math.round(r.totalOtherIncentivesAndBata)),
          fmtNum(Math.round(r.totalAdvance || 0)),
          fmtNum(Math.round(r.totalPayout))
        ]);

  bodyRows.forEach((cells, idx) => {
    let nextY = drawRow(cursorY, cells, { isAlt: idx % 2 === 1 });
    if (nextY === -1) {
      doc.addPage();
      cursorY = drawPageHeader(false);
      cursorY = drawTableHeader(cursorY);
      nextY = drawRow(cursorY, cells, { isAlt: idx % 2 === 1 });
    }
    cursorY = nextY;
  });

  // Draw Totals Footer Row
  const totalsRowCells: string[] =
    reportKind === 'site_difference'
      ? isDiffSiteDrilldown
        ? [
            '',
            `TOTAL (${differenceDateRows.length} dates)`,
            differenceSelectedSite || '',
            fmtNum(differenceDateRows.reduce((s, r) => s + r.barrelsCount, 0)),
            fmtKgNum(diffTotals.totalTappedWetKg),
            fmtKgNum(diffTotals.totalPurchaseWetKg),
            fmtKgNum(diffTotals.totalBalanceStockKg),
            fmtKgNum(diffTotals.totalDifferenceKg),
            fmtNum(Math.round(diffTotals.totalAmount))
          ]
        : [
            '',
            `TOTALS (${differenceSiteRows.length} sites)`,
            '',
            fmtNum(diffTotals.purchaseDatesCount),
            fmtKgNum(diffTotals.totalTappedWetKg),
            fmtKgNum(diffTotals.totalPurchaseWetKg),
            fmtKgNum(diffTotals.totalBalanceStockKg),
            fmtKgNum(diffTotals.totalDifferenceKg),
            fmtNum(Math.round(diffTotals.totalAmount))
          ]
      : reportKind === 'site_wise'
      ? [
          '',
          `TOTALS (${siteRows.length} sites)`,
          `${totals.tappersCount} tappers`,
          '',
          fmtNum(totals.totalTrees),
          fmtKgNum(totals.totalLatex),
          fmtKgNum(totals.totalScrap),
          totalYieldPer100.toFixed(1),
          fmtNum(Math.round(totals.totalSalary)),
          fmtNum(Math.round(totals.totalProductionIncentive)),
          fmtNum(Math.round(totals.totalOtherIncentivesAndBata)),
          fmtNum(Math.round(totals.totalPayout))
        ]
      : [
          '',
          `TOTALS (${tapperRows.length} tappers)`,
          `${totals.sitesCount} sites`,
          fmtNum(totals.totalTrees),
          fmtKgNum(totals.totalLatex),
          fmtKgNum(totals.totalScrap),
          totalYieldPer100.toFixed(1),
          fmtNum(Math.round(totals.totalSalary)),
          fmtNum(Math.round(totals.totalProductionIncentive)),
          fmtNum(Math.round(totals.totalOtherIncentivesAndBata)),
          fmtNum(Math.round(totals.totalAdvance || 0)),
          fmtNum(Math.round(totals.totalPayout))
        ];

  let afterTotalsY = drawRow(cursorY, totalsRowCells, { isTotals: true });
  if (afterTotalsY === -1) {
    doc.addPage();
    cursorY = drawPageHeader(false);
    cursorY = drawTableHeader(cursorY);
    afterTotalsY = drawRow(cursorY, totalsRowCells, { isTotals: true });
  }
  cursorY = afterTotalsY;

  // Compact Grand Totals Verification Line below table
  if (cursorY + 10 <= bottomLimit) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const grandSummary =
      reportKind === 'site_difference'
        ? `Grand Total: Tapped ${fmtKgNum(diffTotals.totalTappedWetKg)} kg  |  Purchase ${fmtKgNum(diffTotals.totalPurchaseWetKg)} kg  |  Balance Stock ${fmtKgNum(diffTotals.totalBalanceStockKg)} kg  |  Difference ${fmtKgNum(diffTotals.totalDifferenceKg)} kg`
        : reportKind === 'tapper_wise'
        ? `Grand Total: Trees ${fmtNum(totals.totalTrees)}  |  Latex ${fmtKgNum(totals.totalLatex)} kg  |  Scrap ${fmtKgNum(totals.totalScrap)} kg  |  Yield/100T ${totalYieldPer100.toFixed(1)}  |  Advance ${fmtRs(totals.totalAdvance || 0)}  |  Net Payout ${fmtRs(totals.totalPayout)}`
        : `Grand Total: Trees ${fmtNum(totals.totalTrees)}  |  Latex ${fmtKgNum(totals.totalLatex)} kg  |  Scrap ${fmtKgNum(totals.totalScrap)} kg  |  Yield/100T ${totalYieldPer100.toFixed(1)}  |  Payout ${fmtRs(totals.totalPayout)}`;
    doc.text(pdfSafeText(grandSummary), marginX, cursorY + 6);
  }

  // Page numbers on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('G AND G RUBBERS - Tapping Report (A4)', marginX, pageHeight - 6.5);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, {
      align: 'right'
    });
  }

  const finalFileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  doc.save(finalFileName);
  return finalFileName;
}
