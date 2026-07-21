/**
 * Extrae el device_code de lo que venga en el QR. Acepta:
 *  - texto plano: "RASPI-01"
 *  - JSON: {"device_code":"RASPI-01"} (o campo "v" del payload MQTT)
 *  - URL: https://.../devices?claim=RASPI-01
 */
export const parseDeviceQr = (raw: string): string | null => {
  const text = raw.trim();
  if (!text) return null;

  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text);
      const code = obj.device_code ?? obj.deviceCode ?? obj.code ?? obj.v;
      return typeof code === 'string' && code.trim() ? code.trim().toUpperCase() : null;
    } catch {
      return null;
    }
  }

  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const code =
        url.searchParams.get('claim') ??
        url.searchParams.get('code') ??
        url.pathname.split('/').filter(Boolean).pop();
      return code ? code.toUpperCase() : null;
    } catch {
      return null;
    }
  }

  return text.toUpperCase();
};
