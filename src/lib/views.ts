// Registro central de vistas del dashboard. Las claves se guardan en
// profiles.allowed_views; el sidebar y el guard de rutas se derivan de aqui.
import {
  Activity, FileText, Users, LayoutDashboard, BarChart3,
  Database, AlertTriangle, BarChart2, Cpu, Settings,
  type LucideIcon,
} from 'lucide-react';

export interface AppView {
  key: string;
  path: string;
  label: string;
  icon: LucideIcon;
  /** Solo visible/asignable a cuentas admin */
  adminOnly?: boolean;
}

export const APP_VIEWS: AppView[] = [
  { key: 'monitor', path: '/', label: 'Monitor en Vivo', icon: Activity },
  { key: 'sessions', path: '/sessions', label: 'Sesiones', icon: FileText },
  { key: 'conductores', path: '/conductores', label: 'Conductores', icon: Users },
  { key: 'metrics', path: '/metrics', label: 'Métricas', icon: LayoutDashboard },
  { key: 'analitica', path: '/analitica', label: 'Analítica', icon: BarChart3 },
  { key: 'events', path: '/events', label: 'Eventos', icon: Database },
  { key: 'alerts', path: '/alerts', label: 'Alertas de Emergencia', icon: AlertTriangle },
  { key: 'reports', path: '/reports', label: 'Histórico y Reportes', icon: BarChart2 },
  { key: 'devices', path: '/devices', label: 'Dispositivos', icon: Cpu },
  { key: 'settings', path: '/settings', label: 'Configuración', icon: Settings },
];

export const ALL_VIEW_KEYS = APP_VIEWS.map((v) => v.key);

/** Vistas marcadas por defecto al crear un usuario nuevo restringido. */
export const DEFAULT_NEW_USER_VIEWS = ['monitor', 'sessions', 'alerts'];

export const viewByKey = (key: string) => APP_VIEWS.find((v) => v.key === key);

/** Clave de vista que corresponde a una ruta (p. ej. /sessions/abc -> sessions). */
export const viewKeyForPath = (pathname: string): string => {
  if (pathname === '/') return 'monitor';
  const first = '/' + pathname.split('/')[1];
  return APP_VIEWS.find((v) => v.path === first)?.key ?? 'monitor';
};
