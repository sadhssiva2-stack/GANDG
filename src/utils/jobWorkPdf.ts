import jsPDF from 'jspdf';
import { formatDDMMYY } from './dataProcessor';
import {
  DateWiseLabourGroup,
  WorkerLabourSummary,
  formatQtySummary
} from './jobWorkWorkers';

export interface JobWorkLabourPdfParams {
  workerSummaries: WorkerLabourSummary[];
  dateGroups: DateWiseLabourGroup[];
  startDate?: string;
  endDate?: string;
  workerFilter?: string;
  statusFilter?: string;
  searchQuery?: string;
  totalUniqueJobs: number;
  totalMaterialCost: number;
  totalOtherExp: number;
  totalLaborCharges: number;
  totalExpense: number;
  fileName?: string;
}

interface PdfCol {
  header: string;
  width: number;
  align: 'left' | 'right' | 'center';
}

function fmtRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function fmtQty(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '-';
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function truncateText(doc: jsPDF, text: string, maxWidth: number): string {
  if (!text) return '-';
  if (doc.getTextWidth(text) <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && doc.getTextWidth(cut + '...') > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return cut + '...';
}

export function exportJobWorkLabourPdf(params: JobWorkLabourPdfParams): void {
  const {
    workerSummaries,
    dateGroups,
    startDate,
    endDate,
    workerFilter,
    statusFilter,
    searchQuery,
    totalUniqueJobs,
    totalMaterialCost,
    totalOtherExp,
    totalLaborCharges,
    totalExpense,
    fileName
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273mm
  const bottomLimit = pageHeight - 14;

  const dateRangeLabel =
    startDate && endDate
      ? `${formatDDMMYY(startDate)} to ${formatDDMMYY(endDate)}`
      : startDate
      ? `From ${formatDDMMYY(startDate)}`
      : endDate
      ? `Up to ${formatDDMMYY(endDate)}`
      : 'All Dates';

  const filters: string[] = [];
  if (workerFilter && workerFilter !== 'ALL') filters.push(`Worker: ${workerFilter}`);
  if (statusFilter && statusFilter !== 'ALL') filters.push(`Status: ${statusFilter}`);
  if (searchQuery && searchQuery.trim()) filters.push(`Search: "${searchQuery.trim()}"`);

  const generatedOn = formatDDMMYY(new Date());

  const drawPageFooter = () => {
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `G AND G RUBBERS  |  Job Work Ledger & Worker-Wise Report (${dateRangeLabel})  |  Equal split applied for multi-worker jobs`,
        marginX,
        pageHeight - 5.5
      );
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 5.5, {
        align: 'right'
      });
    }
  };

  let y = 11;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, y, contentWidth, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('G AND G RUBBERS', marginX + 5, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Job Work — Worker-Wise & Date-Wise Expense Report (Material Qty, Mat. Cost, Labour, Other & Total)', marginX + 5, y + 12.8);
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Date Range: ${dateRangeLabel}`, pageWidth - marginX - 5, y + 7, { align: 'right' });
  doc.text(`Generated: ${generatedOn}`, pageWidth - marginX - 5, y + 12.8, { align: 'right' });
  y += 21.5;

  // Filter / Rule note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  const metaLine =
    filters.length > 0
      ? `Filters: ${filters.join('  |  ')}  |  Multi-worker jobs split quantities & expenses equally among assigned workers.`
      : 'Multi-worker jobs split quantities, material cost, labour, other expenses, and total expense equally among assigned workers.';
  doc.text(truncateText(doc, metaLine, contentWidth), marginX, y);
  y += 4.5;

  // KPI Strip (6 cards)
  const kpiGap = 3;
  const kpiCount = 6;
  const kpiWidth = (contentWidth - kpiGap * (kpiCount - 1)) / kpiCount;
  const kpis = [
    { label: 'TOTAL JOBS', value: String(totalUniqueJobs) },
    { label: 'ACTIVE WORKERS', value: String(workerSummaries.length) },
    { label: 'MATERIAL COST (Rs.)', value: fmtRs(totalMaterialCost) },
    { label: 'LABOUR (Rs.)', value: fmtRs(totalLaborCharges) },
    { label: 'OTHER EXP. (Rs.)', value: fmtRs(totalOtherExp) },
    { label: 'TOTAL EXPENSE (Rs.)', value: fmtRs(totalExpense) }
  ];
  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap);
    doc.setFillColor(idx === 5 ? 239 : 248, idx === 5 ? 246 : 250, idx === 5 ? 255 : 252);
    doc.setDrawColor(idx === 5 ? 191 : 226, idx === 5 ? 219 : 232, idx === 5 ? 254 : 240);
    doc.setLineWidth(0.3);
    doc.rect(x, y, kpiWidth, 12.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(idx === 5 ? 30 : 100, idx === 5 ? 64 : 116, idx === 5 ? 175 : 139);
    doc.text(kpi.label, x + 2.5, y + 4.3);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + 2.5, y + 9.6);
  });
  y += 17;

  const drawTableHeader = (cols: PdfCol[], startY: number): number => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(marginX, startY, contentWidth, 6.8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(30, 41, 59);
    let x = marginX;
    cols.forEach(c => {
      const tx =
        c.align === 'right' ? x + c.width - 2 : c.align === 'center' ? x + c.width / 2 : x + 2;
      doc.text(c.header, tx, startY + 4.5, { align: c.align });
      x += c.width;
    });
    return startY + 6.8;
  };

  // ==================== SECTION 1: WORKER-WISE SUMMARY ====================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Worker-Wise Expense & Labour Summary', marginX, y);
  y += 2.8;

  const summaryCols: PdfCol[] = [
    { header: '#', width: 10, align: 'center' },
    { header: 'Worker Name', width: 57, align: 'left' },
    { header: 'Jobs', width: 14, align: 'right' },
    { header: 'Split Qty', width: 48, align: 'left' },
    { header: 'Mat. Qty', width: 22, align: 'right' },
    { header: 'Mat. Cost (Rs)', width: 30, align: 'right' },
    { header: 'Labour (Rs)', width: 30, align: 'right' },
    { header: 'Other (Rs)', width: 28, align: 'right' },
    { header: 'Total Exp. (Rs)', width: 34, align: 'right' }
  ];
  y = drawTableHeader(summaryCols, y);

  if (workerSummaries.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No matching job work entries found.', marginX + 4, y + 6);
    y += 10;
  } else {
    workerSummaries.forEach((ws, idx) => {
      if (y + 6 > bottomLimit) {
        doc.addPage();
        y = 12;
        y = drawTableHeader(summaryCols, y);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, 5.9, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.15);
      doc.line(marginX, y + 5.9, marginX + contentWidth, y + 5.9);

      const cells = [
        String(idx + 1),
        truncateText(doc, ws.worker, summaryCols[1].width - 4),
        String(ws.entriesCount),
        truncateText(doc, formatQtySummary(ws.qtyByUnit), summaryCols[3].width - 4),
        fmtQty(ws.totalMaterialQtyShare),
        fmtRs(ws.totalMaterialCostShare),
        fmtRs(ws.totalLaborShare),
        fmtRs(ws.totalOtherExpShare),
        fmtRs(ws.totalExpenseShare)
      ];

      doc.setFontSize(7.4);
      doc.setTextColor(30, 41, 59);
      let x = marginX;
      summaryCols.forEach((col, ci) => {
        doc.setFont('helvetica', ci === 1 || ci === 8 ? 'bold' : 'normal');
        const tx =
          col.align === 'right'
            ? x + col.width - 2
            : col.align === 'center'
            ? x + col.width / 2
            : x + 2;
        doc.text(cells[ci], tx, y + 4.0, { align: col.align });
        x += col.width;
      });
      y += 5.9;
    });

    // Summary Grand Total Row
    if (y + 7 > bottomLimit) {
      doc.addPage();
      y = 12;
    }
    doc.setFillColor(226, 232, 240);
    doc.rect(marginX, y, contentWidth, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);
    const sumEntries = workerSummaries.reduce((s, w) => s + w.entriesCount, 0);
    const sumMatQty = workerSummaries.reduce((s, w) => s + w.totalMaterialQtyShare, 0);
    const totalCells = [
      '',
      'GRAND TOTAL',
      String(sumEntries),
      '',
      fmtQty(sumMatQty),
      fmtRs(totalMaterialCost),
      fmtRs(totalLaborCharges),
      fmtRs(totalOtherExp),
      fmtRs(totalExpense)
    ];
    let txCursor = marginX;
    summaryCols.forEach((col, ci) => {
      if (totalCells[ci]) {
        const tx =
          col.align === 'right'
            ? txCursor + col.width - 2
            : col.align === 'center'
            ? txCursor + col.width / 2
            : txCursor + 2;
        doc.text(totalCells[ci], tx, y + 4.6, { align: col.align });
      }
      txCursor += col.width;
    });
    y += 11;
  }

  // ==================== SECTION 2: DATE-WISE DETAIL ====================
  if (y + 18 > bottomLimit) {
    doc.addPage();
    y = 12;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Date-Wise Worker Job Work Details (Material Qty, Mat. Cost, Labour, Other & Total Expense)', marginX, y);
  y += 2.8;

  // Sums to 273mm
  const detailCols: PdfCol[] = [
    { header: 'Date', width: 19, align: 'left' },
    { header: 'Worker', width: 34, align: 'left' },
    { header: 'Site // Block', width: 32, align: 'left' },
    { header: 'Job Type', width: 28, align: 'left' },
    { header: 'Qty', width: 24, align: 'right' },
    { header: 'Mat. Qty', width: 24, align: 'right' },
    { header: 'Mat. Cost', width: 26, align: 'right' },
    { header: 'Split', width: 12, align: 'center' },
    { header: 'Labour', width: 25, align: 'right' },
    { header: 'Other', width: 23, align: 'right' },
    { header: 'Total Exp.', width: 26, align: 'right' }
  ];

  y = drawTableHeader(detailCols, y);

  if (dateGroups.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No date-wise entries found for the selected filters.', marginX + 4, y + 6);
  } else {
    dateGroups.forEach(group => {
      if (y + 12 > bottomLimit) {
        doc.addPage();
        y = 12;
        y = drawTableHeader(detailCols, y);
      }

      // Date Sub-header Banner
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(191, 219, 254);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentWidth, 5.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(30, 58, 138);
      doc.text(
        `Date: ${group.displayDate}  (${group.rows.length} worker entr${group.rows.length === 1 ? 'y' : 'ies'})`,
        marginX + 2,
        y + 3.9
      );
      doc.text(
        `Mat: Rs. ${fmtRs(group.totalMaterialCost)}   |   Lab: Rs. ${fmtRs(group.totalLabor)}   |   Other: Rs. ${fmtRs(group.totalOtherExp)}   |   Day Total: Rs. ${fmtRs(group.totalExpense)}`,
        marginX + contentWidth - 2,
        y + 3.9,
        { align: 'right' }
      );
      y += 5.8;

      group.rows.forEach((row, rIdx) => {
        if (y + 5.6 > bottomLimit) {
          doc.addPage();
          y = 12;
          y = drawTableHeader(detailCols, y);
        }
        if (rIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginX, y, contentWidth, 5.5, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.12);
        doc.line(marginX, y + 5.5, marginX + contentWidth, y + 5.5);

        const qtyStr =
          row.totalUnitsDone > 0
            ? `${fmtQty(row.splitUnitsDone)} ${row.unitType}`
            : '-';
        const matQtyStr =
          row.materialQty > 0
            ? row.materialUsed
              ? `${fmtQty(row.splitMaterialQty)} (${row.materialUsed})`
              : fmtQty(row.splitMaterialQty)
            : row.materialUsed || '-';

        const cells = [
          row.displayDate,
          truncateText(doc, row.worker, detailCols[1].width - 3),
          truncateText(doc, row.site, detailCols[2].width - 3),
          truncateText(doc, row.jobType, detailCols[3].width - 3),
          truncateText(doc, qtyStr, detailCols[4].width - 3),
          truncateText(doc, matQtyStr, detailCols[5].width - 3),
          fmtRs(row.allocatedMaterialCost),
          row.totalWorkers > 1 ? `1/${row.totalWorkers}` : '1/1',
          fmtRs(row.allocatedLaborCost),
          fmtRs(row.allocatedOtherExp),
          fmtRs(row.allocatedTotalExpense)
        ];

        doc.setFontSize(7.0);
        doc.setTextColor(30, 41, 59);
        let x = marginX;
        detailCols.forEach((col, ci) => {
          doc.setFont('helvetica', ci === 1 || ci === 10 ? 'bold' : 'normal');
          const tx =
            col.align === 'right'
              ? x + col.width - 1.8
              : col.align === 'center'
              ? x + col.width / 2
              : x + 1.8;
          doc.text(cells[ci], tx, y + 3.8, { align: col.align });
          x += col.width;
        });
        y += 5.5;
      });
    });

    // Final Total Row
    if (y + 7 > bottomLimit) {
      doc.addPage();
      y = 12;
    }
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('GRAND TOTAL', marginX + 2, y + 4.7);
    const grandCells: Array<{ ci: number; text: string }> = [
      { ci: 6, text: fmtRs(totalMaterialCost) },
      { ci: 8, text: fmtRs(totalLaborCharges) },
      { ci: 9, text: fmtRs(totalOtherExp) },
      { ci: 10, text: `Rs. ${fmtRs(totalExpense)}` }
    ];
    let gx = marginX;
    detailCols.forEach((col, ci) => {
      const match = grandCells.find(g => g.ci === ci);
      if (match) {
        doc.text(match.text, gx + col.width - 1.8, y + 4.7, { align: 'right' });
      }
      gx += col.width;
    });
  }

  drawPageFooter();

  const safeFileName =
    fileName ||
    `job_work_expense_report_${startDate || 'all'}_to_${endDate || 'all'}.pdf`;
  doc.save(safeFileName);
}
