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
 * Opens a print dialog for the specified DOM element.
 */
export function printReportElement(targetId: string, title: string = 'Report Statement') {
  const element = document.getElementById(targetId);
  if (!element) {
    window.print();
    return;
  }

  try {
    const printWin = window.open('', '_blank', 'width=950,height=1200');
    if (printWin) {
      printWin.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>${title}</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <style>
              @page { size: A4 portrait; margin: 10mm; }
              body { background: white !important; font-family: system-ui, -apple-system, sans-serif; color: black; padding: 20px; }
              .no-print { display: none !important; }
            </style>
          </head>
          <body class="bg-white flex justify-center">
            <div style="width: 100%; max-width: 820px;">
              ${element.innerHTML}
            </div>
            <script>
              window.onload = function() {
                setTimeout(function() {
                  window.print();
                }, 400);
              };
            </script>
          </body>
        </html>
      `);
      printWin.document.close();
      return;
    }
  } catch (err) {
    console.error('Popup print failed:', err);
  }

  // Fallback to direct print
  window.print();
}
