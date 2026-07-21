#!/usr/bin/env node
// Genera el código QR de un dispositivo SomnoAlert para imprimir y pegar
// en el equipo. El QR contiene el device_code en texto plano (el mismo
// identificador `v`/vehicle_id que el equipo publica por MQTT), que es lo
// que el dashboard espera al escanear en Dispositivos > Agregar.
//
// Uso:
//   node scripts/generate-device-qr.mjs RASPI-01 [RASPI-02 ...]
//
// Salida: qr-labels/<CODE>.png (QR) y qr-labels/<CODE>.html (etiqueta
// imprimible con el código legible debajo, por si la cámara falla).

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';

const codes = process.argv.slice(2).map((c) => c.trim().toUpperCase()).filter(Boolean);

if (codes.length === 0) {
  console.error('Uso: node scripts/generate-device-qr.mjs <DEVICE_CODE> [otro ...]');
  console.error('Ej:  node scripts/generate-device-qr.mjs RASPI-01');
  process.exit(1);
}

const outDir = path.resolve('qr-labels');
await mkdir(outDir, { recursive: true });

for (const code of codes) {
  if (code.length < 4) {
    console.error(`✗ ${code}: el código debe tener al menos 4 caracteres (lo exige claim_device)`);
    continue;
  }

  const pngPath = path.join(outDir, `${code}.png`);
  await QRCode.toFile(pngPath, code, {
    width: 512,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  const dataUrl = await QRCode.toDataURL(code, { width: 512, margin: 2 });
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>SomnoAlert — ${code}</title>
<style>
  body { font-family: system-ui, sans-serif; display: flex; justify-content: center; padding: 2rem; }
  .label { border: 2px solid #000; border-radius: 12px; padding: 1.5rem; text-align: center; width: 320px; }
  .label img { width: 100%; }
  .code { font-family: ui-monospace, monospace; font-size: 1.5rem; font-weight: 700; letter-spacing: 2px; }
  .hint { font-size: .8rem; color: #444; margin-top: .5rem; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="label">
    <strong>SomnoAlert</strong>
    <img src="${dataUrl}" alt="QR ${code}">
    <div class="code">${code}</div>
    <div class="hint">Escanea este QR en Dispositivos &gt; Agregar, o ingresa el código manualmente.</div>
  </div>
</body>
</html>
`;
  const htmlPath = path.join(outDir, `${code}.html`);
  await writeFile(htmlPath, html);

  console.log(`✓ ${code}: ${pngPath} y ${htmlPath}`);
}
