import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, Activity, AlertTriangle, FileText,
  Database, Settings, Menu, X, Shield, BarChart2, Cpu, LogOut, Users, BarChart3
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';

const navItems = [
  { to: '/', label: 'Monitor en Vivo', icon: Activity },
  { to: '/sessions', label: 'Sesiones', icon: FileText },
  { to: '/conductores', label: 'Conductores', icon: Users },
  { to: '/metrics', label: 'Métricas', icon: LayoutDashboard },
  { to: '/analitica', label: 'Analítica', icon: BarChart3 },
  { to: '/events', label: 'Eventos', icon: Database },
  { to: '/alerts', label: 'Alertas de Emergencia', icon: AlertTriangle },
  { to: '/reports', label: 'Histórico y Reportes', icon: BarChart2 },
  { to: '/devices', label: 'Dispositivos', icon: Cpu },
  { to: '/settings', label: 'Configuración', icon: Settings },
];

const AdminLayout = ({ children }: { children: React.ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user, isAdmin, signOut } = useAuth();

  return (
    <div className="min-h-screen flex bg-background">
      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-card transition-all duration-300",
        sidebarOpen ? "w-64" : "w-16"
      )}>
        {/* Logo */}
        <div className="flex items-center gap-3 p-4 border-b border-border">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary">
            <Shield className="h-5 w-5 text-primary-foreground" />
          </div>
          {sidebarOpen && (
            <div>
              <h1 className="font-bold text-foreground text-sm">SomnoAlert</h1>
              <p className="text-[10px] text-muted-foreground">
                {isAdmin ? 'Panel Administrativo' : 'Panel de Empresa'}
              </p>
            </div>
          )}
          <button 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="ml-auto p-1 rounded hover:bg-accent text-muted-foreground"
          >
            {sidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-2 space-y-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                isActive 
                  ? "bg-primary text-primary-foreground" 
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4 flex-shrink-0" />
              {sidebarOpen && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Footer */}
        <div className="p-3 border-t border-border space-y-2">
          {sidebarOpen && user && (
            <p className="text-xs text-muted-foreground truncate px-1" title={user.email ?? ''}>
              {user.email}
            </p>
          )}
          <button
            onClick={signOut}
            className={cn(
              "flex items-center gap-2 w-full px-1 py-1.5 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors",
              !sidebarOpen && "justify-center"
            )}
          >
            <LogOut className="h-3.5 w-3.5" />
            {sidebarOpen && <span>Cerrar sesión</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className={cn(
        "flex-1 transition-all duration-300",
        sidebarOpen ? "ml-64" : "ml-16"
      )}>
        {children}
      </main>
    </div>
  );
};

export default AdminLayout;
