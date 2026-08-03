import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

/**
 * Sanitizes cloned document to replace Tailwind v4 oklch(...) colors
 * with standard rgb(...)/rgba(...) strings so html2canvas doesn't crash.
 */
export function prepareClonedDocForPdf(clonedDoc: Document, targetId: string) {
  // 1. Make sure target element in clonedDoc is positioned cleanly at origin
  const targetEl = clonedDoc.getElementById(targetId);
  if (targetEl) {
    targetEl.style.position = 'static';
    targetEl.style.top = '0';
    targetEl.style.left = '0';
    targetEl.style.display = 'block';
    targetEl.style.visibility = 'visible';
    targetEl.style.margin = '0 auto';
    targetEl.style.transform = 'none';
  }

  // 2. Helper element to compute rgb from oklch via browser's native CSS engine
  const helper = clonedDoc.createElement('div');
  helper.style.display = 'none';
  clonedDoc.body.appendChild(helper);

  const convertOklchToRgb = (oklchStr: string): string => {
    try {
      helper.style.color = '';
      helper.style.color = oklchStr;
      const computed = window.getComputedStyle(helper).color;
      if (computed && !computed.includes('oklch')) {
        return computed;
      }
    } catch {
      // ignore
    }
    return 'rgb(100, 100, 100)';
  };

  // 3. Replace all oklch(...) occurrences in all <style> elements
  const styleElements = Array.from(clonedDoc.querySelectorAll('style'));
  styleElements.forEach((style) => {
    if (style.textContent && style.textContent.includes('oklch')) {
      style.textContent = style.textContent.replace(/oklch\([^)]+\)/gi, (match) => {
        return convertOklchToRgb(match);
      });
    }
  });

  // 4. Replace oklch in inline styles on all elements
  const allElements = Array.from(clonedDoc.querySelectorAll('*'));
  allElements.forEach((el) => {
    const htmlEl = el as HTMLElement;
    if (htmlEl.style && htmlEl.style.cssText && htmlEl.style.cssText.includes('oklch')) {
      htmlEl.style.cssText = htmlEl.style.cssText.replace(/oklch\([^)]+\)/gi, (match) => {
        return convertOklchToRgb(match);
      });
    }
  });

  try {
    clonedDoc.body.removeChild(helper);
  } catch {
    // ignore
  }
}

/**
 * Downloads a DOM element as a high-resolution A4 PDF document.
 */
export async function generateAndDownloadPdf(targetId: string, defaultFileName: string): Promise<string> {
  const element = document.getElementById(targetId);
  if (!element) {
    throw new Error(`Report element with ID "${targetId}" not found.`);
  }

  // Render element to canvas using html2canvas with oklch sanitizer
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    onclone: (clonedDoc) => {
      prepareClonedDocForPdf(clonedDoc, targetId);
    }
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
  const pdfHeight = pdf.internal.pageSize.getHeight(); // 297mm

  const imgWidth = pdfWidth;
  const imgHeight = (canvas.height * pdfWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = 0;

  pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
  heightLeft -= pdfHeight;

  while (heightLeft >= 0) {
    position = heightLeft - imgHeight;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
    heightLeft -= pdfHeight;
  }

  pdf.save(defaultFileName);
  return defaultFileName;
}

/**
 * Opens a clean print document in a popup window/tab and launches the native printer selection dialog box.
 */
export function printReportElement(targetId: string, title: string = 'Report Statement') {
  const element = document.getElementById(targetId);
  const contentHtml = element ? element.innerHTML : '<p>No content available for printing.</p>';

  const cleanTitle = title.replace(/[^a-zA-Z0-9 _-]/g, '');

  const printDocumentHtml = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${cleanTitle}</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <style>
          @page { size: A4 portrait; margin: 8mm; }
          body {
            background-color: #ffffff !important;
            color: #0f172a !important;
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            margin: 0;
            padding: 16px;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print, .no-print-floating {
            display: block;
          }
          @media print {
            .no-print, .no-print-floating {
              display: none !important;
            }
            body {
              padding: 0 !important;
              margin: 0 !important;
            }
          }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 8px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 11px; text-align: left; }
          th { background-color: #f1f5f9 !important; font-weight: 700; color: #0f172a; }
        </style>
      </head>
      <body>
        <div class="no-print-floating" style="position: fixed; top: 16px; right: 16px; z-index: 999999;">
          <button
            onclick="window.focus(); window.print();"
            style="background: #059669; color: #ffffff; font-weight: 800; padding: 12px 22px; border-radius: 12px; border: none; cursor: pointer; font-size: 14px; box-shadow: 0 10px 25px -5px rgba(5,150,105,0.4); font-family: sans-serif;"
          >
            🖨️ Select Printer &amp; Print Document Now
          </button>
        </div>

        <div id="print-content-wrapper">
          ${contentHtml}
        </div>

        <script>
          window.addEventListener('DOMContentLoaded', function() {
            setTimeout(function() {
              window.focus();
              try {
                window.print();
              } catch (e) {
                console.log('Auto print trigger notice:', e);
              }
            }, 300);
          });
        </script>
      </body>
    </html>
  `;

  // 1. Primary Method: Open in a clean popup window
  try {
    const printWin = window.open('', '_blank', 'width=1000,height=1200,scrollbars=yes,resizable=yes');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(printDocumentHtml);
      printWin.document.close();
      printWin.focus();
      return;
    }
  } catch (err) {
    console.warn('Popup print window blocked:', err);
  }

  // 2. Secondary Method: Open via Blob URL
  try {
    const blob = new Blob([printDocumentHtml], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const blobWin = window.open(blobUrl, '_blank');
    if (blobWin) {
      blobWin.focus();
      return;
    }
  } catch (blobErr) {
    console.warn('Blob URL window open failed:', blobErr);
  }

  // 3. Direct window.print fallback
  try {
    window.focus();
    window.print();
  } catch (directErr) {
    console.error('Direct window.print failed:', directErr);
  }
}
