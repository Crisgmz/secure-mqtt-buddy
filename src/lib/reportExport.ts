export interface ReportSummaryItem {
  label: string;
  value: string;
  detail: string;
}

export interface ReportRow {
  vehicleId: string;
  fleet: string;
  driverName: string;
  drivingTime: string;
  fatigueScore: string;
  status: string;
  alerts: string;
  lastUpdate: string;
}

export interface ReportExportPayload {
  title: string;
  generatedAt: string;
  summaryItems: ReportSummaryItem[];
  highlights: string[];
  rows: ReportRow[];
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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapePdfText(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
}

function buildPdf(lines: string[]): Blob {
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  const lineHeight = 16;
  const fontSize = 11;
  const usableWidth = pageWidth - margin * 2;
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

  const pageContentPairs = pages.map((pageLines) => {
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

    return { pageObjectId, contentObjectId };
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

export function exportReportToExcel(payload: ReportExportPayload): void {
  const summaryRows = payload.summaryItems
    .map(
      (item) => `<tr>
  <td>${escapeHtml(item.label)}</td>
  <td>${escapeHtml(item.value)}</td>
  <td>${escapeHtml(item.detail)}</td>
</tr>`,
    )
    .join('\n');

  const highlightRows = payload.highlights
    .map((highlight) => `<tr><td>${escapeHtml(highlight)}</td></tr>`)
    .join('\n');

  const driverRows = payload.rows
    .map(
      (row) => `<tr>
  <td>${escapeHtml(row.vehicleId)}</td>
  <td>${escapeHtml(row.fleet)}</td>
  <td>${escapeHtml(row.driverName)}</td>
  <td>${escapeHtml(row.drivingTime)}</td>
  <td>${escapeHtml(row.fatigueScore)}</td>
  <td>${escapeHtml(row.status)}</td>
  <td>${escapeHtml(row.alerts)}</td>
  <td>${escapeHtml(row.lastUpdate)}</td>
</tr>`,
    )
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(payload.title)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #1f2937; }
    h1, h2 { margin-bottom: 8px; }
    p { margin-top: 0; color: #4b5563; }
    table { border-collapse: collapse; width: 100%; margin-top: 12px; margin-bottom: 24px; }
    th, td { border: 1px solid #d1d5db; padding: 10px; text-align: left; font-size: 12px; }
    th { background: #f3f4f6; }
    .meta { margin-bottom: 18px; font-size: 12px; color: #6b7280; }
  </style>
</head>
<body>
  <h1>${escapeHtml(payload.title)}</h1>
  <p class="meta">Generado: ${escapeHtml(payload.generatedAt)}</p>

  <h2>Resumen ejecutivo</h2>
  <table>
    <thead>
      <tr>
        <th>Indicador</th>
        <th>Valor</th>
        <th>Detalle</th>
      </tr>
    </thead>
    <tbody>
      ${summaryRows}
    </tbody>
  </table>

  <h2>Hallazgos clave</h2>
  <table>
    <tbody>
      ${highlightRows}
    </tbody>
  </table>

  <h2>Reporte por conductor</h2>
  <table>
    <thead>
      <tr>
        <th>ID Vehiculo</th>
        <th>Flota</th>
        <th>Conductor</th>
        <th>Tiempo de conduccion</th>
        <th>Fatiga</th>
        <th>Estado</th>
        <th>Alertas</th>
        <th>Ultima actualizacion</th>
      </tr>
    </thead>
    <tbody>
      ${driverRows}
    </tbody>
  </table>
</body>
</html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' });
  downloadBlob(blob, 'reporte-fatiga.xls');
}

export function exportReportToPdf(payload: ReportExportPayload): void {
  const lines: string[] = [
    payload.title,
    `Generado: ${payload.generatedAt}`,
    '',
    'Resumen ejecutivo',
  ];

  payload.summaryItems.forEach((item) => {
    lines.push(`- ${item.label}: ${item.value}. ${item.detail}`);
  });

  lines.push('', 'Hallazgos clave');
  payload.highlights.forEach((highlight) => {
    lines.push(`- ${highlight}`);
  });

  lines.push('', 'Reporte por conductor');
  payload.rows.forEach((row) => {
    lines.push(
      `${row.vehicleId} | ${row.fleet} | ${row.driverName} | ${row.drivingTime} | ${row.fatigueScore} | ${row.status} | ${row.alerts} alertas | ${row.lastUpdate}`,
    );
  });

  const blob = buildPdf(lines);
  downloadBlob(blob, 'reporte-fatiga.pdf');
}
