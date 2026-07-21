// Generador de PDF sin dependencias (portado del reportExport.ts original).
// Produce un PDF de texto plano (Helvetica, multipágina) con los datos del reporte.

export interface PdfSection {
  heading: string;
  lines: string[];
}

export interface ReportPdfPayload {
  title: string;
  generatedAt: string;
  sections: PdfSection[];
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

// Helvetica/Latin-1: sin diacríticos para que /Length (bytes) coincida con la longitud en caracteres.
function toPdfSafe(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildPdf(lines: string[]): Blob {
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  const lineHeight = 16;
  const fontSize = 11;
  const maxCharsPerLine = 92;

  const wrappedLines = lines.flatMap((line) => {
    if (line.length <= maxCharsPerLine) {
      return [line];
    }

    const segments: string[] = [];
    let remaining = line;

    while (remaining.length > maxCharsPerLine) {
      let splitIndex = remaining.lastIndexOf(' ', maxCharsPerLine);
      if (splitIndex <= 0) {
        splitIndex = maxCharsPerLine;
      }
      segments.push(remaining.slice(0, splitIndex).trimEnd());
      remaining = remaining.slice(splitIndex).trimStart();
    }

    if (remaining.length > 0) {
      segments.push(remaining);
    }

    return segments;
  });

  const linesPerPage = Math.floor((pageHeight - margin * 2) / lineHeight);
  const pages: string[][] = [];

  for (let index = 0; index < wrappedLines.length; index += linesPerPage) {
    pages.push(wrappedLines.slice(index, index + linesPerPage));
  }

  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  let nextObjectId = 1;

  const catalogObjectId = nextObjectId++;
  const pagesObjectId = nextObjectId++;
  const fontObjectId = nextObjectId++;

  pages.forEach((pageLines) => {
    const content = [
      'BT',
      `/F1 ${fontSize} Tf`,
      `${lineHeight} TL`,
      `${margin} ${pageHeight - margin} Td`,
    ];

    pageLines.forEach((line, index) => {
      if (index > 0) {
        content.push('T*');
      }
      content.push(`(${escapePdfText(line)}) Tj`);
    });

    content.push('ET');

    const stream = content.join('\n');
    const contentObjectId = nextObjectId++;
    const pageObjectId = nextObjectId++;
    pageObjectIds.push(pageObjectId);

    objects[contentObjectId] = `${contentObjectId} 0 obj
<< /Length ${stream.length} >>
stream
${stream}
endstream
endobj`;

    objects[pageObjectId] = `${pageObjectId} 0 obj
<< /Type /Page /Parent ${pagesObjectId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>
endobj`;
  });

  objects[catalogObjectId] = `${catalogObjectId} 0 obj
<< /Type /Catalog /Pages ${pagesObjectId} 0 R >>
endobj`;

  objects[pagesObjectId] = `${pagesObjectId} 0 obj
<< /Type /Pages /Count ${pageObjectIds.length} /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] >>
endobj`;

  objects[fontObjectId] = `${fontObjectId} 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj`;

  const pdfParts: string[] = ['%PDF-1.4'];
  const offsets: number[] = [0];

  for (let index = 1; index < objects.length; index += 1) {
    if (!objects[index]) continue;
    offsets[index] = pdfParts.join('\n').length + 1;
    pdfParts.push(objects[index]);
  }

  const xrefOffset = pdfParts.join('\n').length + 1;
  const objectCount = objects.length;

  pdfParts.push(`xref
0 ${objectCount}
0000000000 65535 f `);

  for (let index = 1; index < objectCount; index += 1) {
    const offset = offsets[index] ?? 0;
    pdfParts.push(`${offset.toString().padStart(10, '0')} 00000 n `);
  }

  pdfParts.push(`trailer
<< /Size ${objectCount} /Root ${catalogObjectId} 0 R >>
startxref
${xrefOffset}
%%EOF`);

  return new Blob([pdfParts.join('\n')], { type: 'application/pdf' });
}

export function exportReportToPdf(payload: ReportPdfPayload, fileName: string): void {
  const lines: string[] = [payload.title, `Generado: ${payload.generatedAt}`];

  payload.sections.forEach((section) => {
    lines.push('', section.heading);
    section.lines.forEach((line) => lines.push(line));
  });

  const blob = buildPdf(lines.map(toPdfSafe));
  downloadBlob(blob, fileName);
}
