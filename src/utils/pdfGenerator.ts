import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

/**
 * Sanitizes cloned document to replace Tailwind v4 oklch(...) colors
 * with standard rgb(...)/rgba(...) strings so html2canvas doesn't crash.
 */
export function prepareClonedDocForPdf(clonedDoc: Document, targetId: string) {
  // 1. Reset document & ancestor containers so tall reports are never clipped
  clonedDoc.documentElement.style.overflow = 'visible';
  clonedDoc.documentElement.style.height = 'auto';
  clonedDoc.body.style.overflow = 'visible';
  clonedDoc.body.style.height = 'auto';

  const targetEl = clonedDoc.getElementById(targetId);
  if (targetEl) {
    let parent = targetEl.parentElement;
    while (parent && parent !== clonedDoc.body) {
      const style = parent.style;
      style.overflow = 'visible';
      style.overflowY = 'visible';
      style.overflowX = 'visible';
      style.maxHeight = 'none';
      style.height = 'auto';
      style.transform = 'none';
      if (clonedDoc.defaultView?.getComputedStyle(parent).position === 'fixed') {
        style.position = 'static';
        style.inset = 'auto';
      }
      parent = parent.parentElement;
    }

    targetEl.style.position = 'static';
    targetEl.style.top = '0';
    targetEl.style.left = '0';
    targetEl.style.zIndex = '1';
    targetEl.style.display = 'block';
    targetEl.style.visibility = 'visible';
    targetEl.style.opacity = '1';
    targetEl.style.margin = '0';
    targetEl.style.transform = 'none';
    targetEl.style.boxShadow = 'none';
  }

  // 2. Canvas pixel sampler converts any CSS Color Level 4 expression (oklch, oklab, color-mix, color()) to rgba(...)
  const canvas = clonedDoc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const convertCssColorToRgba = (colorExpr: string): string => {
    try {
      if (ctx) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0,0,0,0)';
        ctx.fillStyle = colorExpr;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        const alpha = Number((a / 255).toFixed(3));
        return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    } catch {
      // ignore
    }
    return 'rgb(100, 116, 139)';
  };

  const replaceUnsupportedCssColors = (cssText: string): string => {
    if (!/(oklch|oklab|color-mix|\bcolor\()\s*\(/i.test(cssText) && !/color\(/i.test(cssText)) {
      return cssText;
    }
    // Replace function calls from innermost-safe balanced scan
    let result = '';
    let i = 0;
    const fnRegex = /(color-mix|oklch|oklab|color)\(/gi;
    while (i < cssText.length) {
      fnRegex.lastIndex = i;
      const match = fnRegex.exec(cssText);
      if (!match) {
        result += cssText.slice(i);
        break;
      }
      result += cssText.slice(i, match.index);
      let depth = 1;
      let j = match.index + match[0].length;
      while (j < cssText.length && depth > 0) {
        if (cssText[j] === '(') depth++;
        else if (cssText[j] === ')') depth--;
        j++;
      }
      const expr = cssText.slice(match.index, j);
      result += convertCssColorToRgba(expr);
      i = j;
    }
    return result;
  };

  // 3. Replace unsupported CSS color functions in all <style> elements
  const styleElements = Array.from(clonedDoc.querySelectorAll('style'));
  styleElements.forEach((style) => {
    if (style.textContent) {
      style.textContent = replaceUnsupportedCssColors(style.textContent);
    }
  });

  // 4. Replace unsupported CSS color functions in inline styles on all elements
  const allElements = Array.from(clonedDoc.querySelectorAll('*'));
  allElements.forEach((el) => {
    const htmlEl = el as HTMLElement;
    if (htmlEl.style && htmlEl.style.cssText) {
      const updated = replaceUnsupportedCssColors(htmlEl.style.cssText);
      if (updated !== htmlEl.style.cssText) {
        htmlEl.style.cssText = updated;
      }
    }
  });
}

function encodeCanvasForPdf(canvas: HTMLCanvasElement): { dataUrl: string; format: 'PNG' | 'JPEG' } {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    throw new Error('Rendered report canvas is empty.');
  }

  const pngDataUrl = canvas.toDataURL('image/png');
  if (pngDataUrl.startsWith('data:image/png;base64,') && pngDataUrl.length > 64) {
    return { dataUrl: pngDataUrl, format: 'PNG' };
  }

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
  if (jpegDataUrl.startsWith('data:image/jpeg;base64,') && jpegDataUrl.length > 64) {
    return { dataUrl: jpegDataUrl, format: 'JPEG' };
  }

  throw new Error('Browser could not encode the report image for PDF export.');
}

/**
 * Downloads a DOM element as a high-resolution A4 PDF document.
 * Captures in safe vertical chunks so long tables never exceed browser canvas limits.
 */
export async function generateAndDownloadPdf(targetId: string, defaultFileName: string): Promise<string> {
  const element = document.getElementById(targetId);
  if (!element) {
    throw new Error(`Report element with ID "${targetId}" not found.`);
  }

  const rect = element.getBoundingClientRect();
  const elWidth = Math.max(element.scrollWidth, element.offsetWidth, Math.ceil(rect.width));
  const elHeight = Math.max(element.scrollHeight, element.offsetHeight, Math.ceil(rect.height));

  if (elWidth <= 0 || elHeight <= 0) {
    throw new Error('Report sheet has zero size and cannot be exported while hidden.');
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
  const pdfHeight = pdf.internal.pageSize.getHeight(); // 297mm

  // Keep canvas width <= 4096px and each chunk canvas height <= 6000px
  // so no browser rejects canvas allocation or returns "data:," (wrong PNG signature).
  const targetScale = Math.min(2, Math.max(1, Math.floor((4096 / elWidth) * 100) / 100));
  const pageHeightCssPx = elWidth * (pdfHeight / pdfWidth);
  const maxChunkCssPx = Math.max(pageHeightCssPx, Math.floor(6000 / targetScale));
  const pagesPerChunk = Math.max(1, Math.floor(maxChunkCssPx / pageHeightCssPx));
  const chunkCssHeight = pagesPerChunk * pageHeightCssPx;

  let pageIndex = 0;

  for (let chunkY = 0; chunkY < elHeight; chunkY += chunkCssHeight) {
    const remainingCssHeight = elHeight - chunkY;
    const captureCssHeight = Math.min(chunkCssHeight, remainingCssHeight);

    const renderChunk = async (renderScale: number) =>
      html2canvas(element, {
        scale: renderScale,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        x: 0,
        y: chunkY,
        width: elWidth,
        height: captureCssHeight,
        windowWidth: Math.max(document.documentElement.clientWidth, elWidth),
        windowHeight: Math.max(document.documentElement.clientHeight, elHeight),
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          prepareClonedDocForPdf(clonedDoc, targetId);
        }
      });

    let chunkCanvas = await renderChunk(targetScale);
    if (
      (chunkCanvas.width <= 0 ||
        chunkCanvas.height <= 0 ||
        chunkCanvas.toDataURL('image/png') === 'data:,') &&
      targetScale > 1
    ) {
      chunkCanvas = await renderChunk(1);
    }

    if (chunkCanvas.width <= 0 || chunkCanvas.height <= 0) {
      throw new Error('Failed to capture report canvas chunk.');
    }

    const pxPerCssY = chunkCanvas.height / captureCssHeight;
    const pageSliceCanvasHeight = pageHeightCssPx * pxPerCssY;

    for (let sliceOffsetPx = 0; sliceOffsetPx < chunkCanvas.height - 1; sliceOffsetPx += pageSliceCanvasHeight) {
      const sliceHeightPx = Math.min(
        Math.ceil(pageSliceCanvasHeight),
        chunkCanvas.height - Math.floor(sliceOffsetPx)
      );
      if (sliceHeightPx <= 0) break;

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = chunkCanvas.width;
      pageCanvas.height = sliceHeightPx;

      const pageCtx = pageCanvas.getContext('2d');
      if (!pageCtx) {
        throw new Error('Unable to initialize page canvas context for PDF generation.');
      }

      pageCtx.fillStyle = '#ffffff';
      pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      pageCtx.drawImage(
        chunkCanvas,
        0,
        Math.floor(sliceOffsetPx),
        chunkCanvas.width,
        sliceHeightPx,
        0,
        0,
        pageCanvas.width,
        sliceHeightPx
      );

      const { dataUrl, format } = encodeCanvasForPdf(pageCanvas);
      const renderedPdfHeight = (sliceHeightPx * pdfWidth) / pageCanvas.width;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      pdf.addImage(dataUrl, format, 0, 0, pdfWidth, Math.min(pdfHeight, renderedPdfHeight));
      pageIndex++;
    }
  }

  pdf.save(defaultFileName);
  return defaultFileName;
}

/**
 * Opens a clean print document in a popup window/tab and launches the native printer selection dialog box.
 */
export function printReportElement(targetId: string, title: string = 'Report Statement', orientation: 'portrait' | 'landscape' = 'portrait') {
  const element = document.getElementById(targetId);
  const contentHtml = element ? element.innerHTML : '<p>No content available for printing.</p>';

  const cleanTitle = title.replace(/[^a-zA-Z0-9 _-]/g, '');
  const pageMargin = orientation === 'landscape' ? '6mm' : '8mm';

  const printDocumentHtml = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${cleanTitle}</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <style>
          @page { size: A4 ${orientation}; margin: ${pageMargin}; }
          body {
            background-color: #ffffff !important;
            color: #0f172a !important;
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            margin: 0;
            padding: 12px;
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
          table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 8px; table-layout: auto; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 6px; font-size: 10px; text-align: left; }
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
