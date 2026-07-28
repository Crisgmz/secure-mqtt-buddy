// Reporte profesional imprimible (Guardar como PDF desde el diálogo de impresión).
// Construye un HTML con diseño corporativo y lo imprime desde un iframe oculto,
// sin dependencias externas. Reemplaza al volcado de texto plano anterior.

export interface ProReportKpi {
  label: string;
  value: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger';
}

export interface ProReportSessionRow {
  session: string;
  fleet: string;
  driver: string;
  start: string;
  end: string;
  duration: string;
  fatigue: number;
  alerts: number;
}

export interface ProReportAlertRow {
  date: string;
  type: string;
  session: string;
  duration: string;
  status: string;
  resolution: string;
}

export interface ProReportData {
  title: string;
  period: string;
  generatedAt: string;
  kpis: ProReportKpi[];
  sessions: ProReportSessionRow[];
  alerts: ProReportAlertRow[];
}

const esc = (v: string | number): string =>
  String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const toneColor = (tone: ProReportKpi['tone']): string => {
  switch (tone) {
    case 'ok': return '#15803d';
    case 'warn': return '#b45309';
    case 'danger': return '#b91c1c';
    default: return '#1d4ed8';
  }
};

const fatigueColor = (f: number): string => {
  if (f >= 60) return '#b91c1c';
  if (f >= 40) return '#b45309';
  if (f >= 20) return '#2563eb';
  return '#15803d';
};

export function printProReport(data: ProReportData): void {
  const kpiCards = data.kpis
    .map(
      (k) => `
        <div class="kpi">
          <div class="kpi-value" style="color:${toneColor(k.tone)}">${esc(k.value)}</div>
          <div class="kpi-label">${esc(k.label)}</div>
        </div>`,
    )
    .join('');

  const sessionRows = data.sessions
    .map(
      (s) => `
        <tr>
          <td class="mono">${esc(s.session)}</td>
          <td>${esc(s.fleet)}</td>
          <td>${esc(s.driver)}</td>
          <td>${esc(s.start)}</td>
          <td>${esc(s.end)}</td>
          <td>${esc(s.duration)}</td>
          <td class="num"><span class="pill" style="color:${fatigueColor(s.fatigue)};background:${fatigueColor(s.fatigue)}1a">${esc(s.fatigue)}%</span></td>
          <td class="num">${esc(s.alerts)}</td>
        </tr>`,
    )
    .join('');

  const alertsSection = data.alerts.length
    ? `
      <h2>Alertas de emergencia <span class="count">(${data.alerts.length})</span></h2>
      <table>
        <thead>
          <tr><th>Fecha</th><th>Tipo</th><th>Sesión</th><th>Duración</th><th>Estado</th><th>Resolución</th></tr>
        </thead>
        <tbody>
          ${data.alerts
            .map(
              (a) => `
            <tr>
              <td>${esc(a.date)}</td>
              <td>${esc(a.type)}</td>
              <td class="mono">${esc(a.session)}</td>
              <td>${esc(a.duration)}</td>
              <td>${esc(a.status)}</td>
              <td>${esc(a.resolution)}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
    : '';

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${esc(data.title)}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 12px; }
  .sheet { padding: 32px 36px; }
  .brandbar { display: flex; justify-content: space-between; align-items: center;
    background: #1d4ed8; color: #fff; padding: 18px 24px; border-radius: 10px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand .mark { width: 34px; height: 34px; border-radius: 8px; background: rgba(255,255,255,.18);
    display: flex; align-items: center; justify-content: center; font-weight: 700; }
  .brand h1 { font-size: 18px; margin: 0; letter-spacing: .3px; }
  .brand p { margin: 2px 0 0; font-size: 11px; opacity: .85; }
  .meta { text-align: right; font-size: 11px; line-height: 1.5; opacity: .95; }
  .title { margin: 22px 0 6px; font-size: 15px; font-weight: 700; }
  .subtitle { color: #64748b; font-size: 11px; margin: 0 0 18px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; }
  .kpi-value { font-size: 22px; font-weight: 700; }
  .kpi-label { color: #64748b; font-size: 10.5px; margin-top: 2px; text-transform: uppercase; letter-spacing: .4px; }
  h2 { font-size: 13px; margin: 22px 0 10px; padding-bottom: 6px; border-bottom: 2px solid #e2e8f0; }
  h2 .count { color: #94a3b8; font-weight: 500; }
  table { width: 100%; border-collapse: collapse; }
  thead th { background: #f1f5f9; color: #475569; text-align: left; font-weight: 600;
    font-size: 10.5px; text-transform: uppercase; letter-spacing: .3px; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
  tbody td { padding: 8px 10px; border-bottom: 1px solid #eef2f7; }
  tbody tr:nth-child(even) { background: #fafbfc; }
  .num { text-align: right; }
  .mono { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 10.5px; color: #475569; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-weight: 700; font-size: 10.5px; }
  .footer { margin-top: 26px; padding-top: 12px; border-top: 1px solid #e2e8f0;
    color: #94a3b8; font-size: 10px; display: flex; justify-content: space-between; }
  @page { size: A4; margin: 14mm; }
  @media print { .sheet { padding: 0; } tr { page-break-inside: avoid; } h2 { page-break-after: avoid; } }
</style></head>
<body>
  <div class="sheet">
    <div class="brandbar">
      <div class="brand">
        <div class="mark">SA</div>
        <div>
          <h1>SomnoAlert</h1>
          <p>Reporte de fatiga y somnolencia · Gestión de flotas</p>
        </div>
      </div>
      <div class="meta">
        <div><strong>Período:</strong> ${esc(data.period)}</div>
        <div><strong>Generado:</strong> ${esc(data.generatedAt)}</div>
      </div>
    </div>

    <div class="title">${esc(data.title)}</div>
    <p class="subtitle">Resumen ejecutivo del período seleccionado</p>

    <div class="kpis">${kpiCards}</div>

    <h2>Sesiones <span class="count">(${data.sessions.length})</span></h2>
    <table>
      <thead>
        <tr><th>Sesión</th><th>Unidad de flota</th><th>Conductor</th><th>Inicio</th><th>Fin</th><th>Duración</th><th class="num">Máx fatiga</th><th class="num">Alertas</th></tr>
      </thead>
      <tbody>${sessionRows || '<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:18px">Sin sesiones en el período.</td></tr>'}</tbody>
    </table>

    ${alertsSection}

    <div class="footer">
      <span>SomnoAlert — Sistema de monitoreo de somnolencia</span>
      <span>Documento generado automáticamente</span>
    </div>
  </div>
</body></html>`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const printAndCleanup = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  };

  // Dar un instante al layout antes de imprimir.
  window.setTimeout(printAndCleanup, 300);
}
