// Modo administrador protegido por contraseña.
//
// Es un candado del lado del cliente para ocultar la Configuracion y habilitar
// las acciones de escritura (crear flotas, registrar dispositivos). No sustituye
// la seguridad real de datos, que en el futuro se hara con Supabase Auth + RLS.

const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD?.trim() || 'somnoalert2024';
const SESSION_KEY = 'somnoalert-admin-unlocked-v1';

export function verifyAdminPassword(password: string): boolean {
  return password === ADMIN_PASSWORD;
}

export function isAdminUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  return window.sessionStorage.getItem(SESSION_KEY) === '1';
}

export function setAdminUnlocked(unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  if (unlocked) {
    window.sessionStorage.setItem(SESSION_KEY, '1');
  } else {
    window.sessionStorage.removeItem(SESSION_KEY);
  }
}
