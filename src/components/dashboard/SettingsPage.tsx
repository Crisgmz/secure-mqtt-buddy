import { useState } from 'react';
import { Settings, Save, RotateCcw, Wifi, Palette, Database, Bell, UserCircle, ShieldCheck, Building2, Users } from 'lucide-react';
import UserManagement from './UserManagement';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MQTTConfigPanel, MQTTConfig } from './MQTTConfigPanel';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { useMqttConnection } from '@/contexts/MqttContext';

interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  notifications: boolean;
  autoRefresh: boolean;
  refreshInterval: number;
  language: 'es' | 'en';
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  notifications: true,
  autoRefresh: true,
  refreshInterval: 30,
  language: 'es',
};

export const SettingsPage = () => {
  const { user, profile, isAdmin } = useAuth();
  // Conexión MQTT GLOBAL (la misma que usa el Dashboard). Guardar aquí la reconecta.
  const { connected: mqttConnected, setConfig: setMqttConfig } = useMqttConnection();
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('app_settings');
    return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
  });
  const [hasChanges, setHasChanges] = useState(false);

  const handleSettingChange = <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSaveSettings = () => {
    localStorage.setItem('app_settings', JSON.stringify(settings));
    setHasChanges(false);
  };

  const handleResetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
    localStorage.removeItem('app_settings');
    setHasChanges(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3 mb-2">
            <Settings className="h-8 w-8 text-primary" />
            Configuración del Sistema
          </h1>
          <p className="text-muted-foreground">
            {isAdmin
              ? 'Configuración técnica del sistema (usuario administrativo)'
              : 'Preferencias de la cuenta de empresa'}
          </p>
        </div>

        {/* Tabs — el usuario administrativo ve la configuración técnica (MQTT);
            la cuenta de empresa solo sus preferencias de operación. */}
        <Tabs defaultValue="account" className="w-full">
          <TabsList className={`grid w-full ${isAdmin ? 'grid-cols-6' : 'grid-cols-4'}`}>
            <TabsTrigger value="account" className="gap-2">
              <UserCircle className="h-4 w-4" />
              <span className="hidden sm:inline">Cuenta</span>
            </TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="users" className="gap-2">
                <Users className="h-4 w-4" />
                <span className="hidden sm:inline">Usuarios</span>
              </TabsTrigger>
            )}
            {isAdmin && (
              <TabsTrigger value="mqtt" className="gap-2">
                <Wifi className="h-4 w-4" />
                <span className="hidden sm:inline">MQTT</span>
              </TabsTrigger>
            )}
            <TabsTrigger value="general" className="gap-2">
              <Palette className="h-4 w-4" />
              <span className="hidden sm:inline">General</span>
            </TabsTrigger>
            <TabsTrigger value="notifications" className="gap-2">
              <Bell className="h-4 w-4" />
              <span className="hidden sm:inline">Alertas</span>
            </TabsTrigger>
            <TabsTrigger value="about" className="gap-2">
              <Database className="h-4 w-4" />
              <span className="hidden sm:inline">Acerca de</span>
            </TabsTrigger>
          </TabsList>

          {/* Account Tab */}
          <TabsContent value="account" className="mt-6 space-y-6">
            <Card className="p-6 border-border space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">Cuenta</h2>
                <p className="text-sm text-muted-foreground">
                  Tipo de usuario y datos de la cuenta
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className={`flex items-center justify-center w-12 h-12 rounded-lg ${isAdmin ? 'bg-primary/15' : 'bg-blue-500/15'}`}>
                  {isAdmin
                    ? <ShieldCheck className="h-6 w-6 text-primary" />
                    : <Building2 className="h-6 w-6 text-blue-500" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-foreground">
                      {profile?.full_name || user?.email || '—'}
                    </p>
                    <Badge variant={isAdmin ? 'default' : 'secondary'}>
                      {isAdmin ? 'Usuario Administrativo' : 'Empresa'}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{user?.email}</p>
                  {profile?.company_name && (
                    <p className="text-sm text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Building2 className="h-3.5 w-3.5" /> {profile.company_name}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card className={`p-4 ${isAdmin ? 'border-primary/40 bg-primary/5' : 'border-border'}`}>
                  <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Usuario Administrativo
                  </h3>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    <li>• Configuración técnica del sistema (broker MQTT)</li>
                    <li>• Gestión completa de dispositivos de la flota</li>
                    <li>• Acceso a todas las métricas y reportes</li>
                  </ul>
                </Card>
                <Card className={`p-4 ${!isAdmin ? 'border-blue-500/40 bg-blue-500/5' : 'border-border'}`}>
                  <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-blue-500" /> Empresa
                  </h3>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    <li>• Operación diaria: sesiones, alertas y métricas de su flota</li>
                    <li>• Vinculación de dispositivos por código</li>
                    <li>• Sin acceso a la configuración técnica (MQTT)</li>
                  </ul>
                </Card>
              </div>

              <p className="text-xs text-muted-foreground">
                El rol se asigna en la base de datos (tabla <code>profiles</code>, columna{' '}
                <code>role</code>: <code>admin</code> o <code>empresa</code>). Las cuentas
                nuevas se registran como empresa.
              </p>
            </Card>
          </TabsContent>

          {/* Users Tab (solo usuario administrativo) */}
          {isAdmin && (
            <TabsContent value="users" className="mt-6 space-y-6">
              <UserManagement />
            </TabsContent>
          )}

          {/* MQTT Tab (solo usuario administrativo) */}
          {isAdmin && (
          <TabsContent value="mqtt" className="mt-6 space-y-6">
            <Card className="p-6 border-border">
              <div className="space-y-4">
                <div>
                  <h2 className="text-2xl font-bold text-foreground mb-2">
                    Configuración MQTT
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Configura los parámetros de conexión al broker MQTT para recibir datos
                    en tiempo real de los sensores de fatiga.
                  </p>
                </div>

                <div className="mt-6">
                  <MQTTConfigPanel
                    isConnected={mqttConnected}
                    onConnect={(config) => setMqttConfig(config)}
                  />
                </div>

                {/* Información útil */}
                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card className="p-4 bg-blue-500/10 border-blue-200/50">
                    <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                      📚 Protocolos Soportados
                    </h3>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      <li>• MQTT over TLS/SSL (puertos 8883, 8884)</li>
                      <li>• MQTT over WebSocket (puertos 8083, 8084)</li>
                      <li>• MQTT Standard (puerto 1883)</li>
                    </ul>
                  </Card>

                  <Card className="p-4 bg-green-500/10 border-green-200/50">
                    <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                      ✅ Brokers Recomendados
                    </h3>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      <li>• EMQX Cloud (Profesional)</li>
                      <li>• Mosquitto (Local/Open Source)</li>
                      <li>• HiveMQ (Gratuito)</li>
                    </ul>
                  </Card>
                </div>
              </div>
            </Card>
          </TabsContent>
          )}

          {/* General Tab */}
          <TabsContent value="general" className="mt-6 space-y-6">
            <Card className="p-6 border-border space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">
                  Configuración General
                </h2>
                <p className="text-sm text-muted-foreground">
                  Personaliza la apariencia y comportamiento de la aplicación
                </p>
              </div>

              <div className="space-y-4">
                {/* Tema */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Tema</label>
                  <select
                    value={settings.theme}
                    onChange={(e) =>
                      handleSettingChange('theme', e.target.value as AppSettings['theme'])
                    }
                    className="w-full px-3 py-2 rounded-md border border-border bg-card text-foreground"
                  >
                    <option value="light">Claro</option>
                    <option value="dark">Oscuro</option>
                    <option value="system">Sistema</option>
                  </select>
                </div>

                {/* Idioma */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">
                    Idioma
                  </label>
                  <select
                    value={settings.language}
                    onChange={(e) =>
                      handleSettingChange('language', e.target.value as AppSettings['language'])
                    }
                    className="w-full px-3 py-2 rounded-md border border-border bg-card text-foreground"
                  >
                    <option value="es">Español</option>
                    <option value="en">English</option>
                  </select>
                </div>

                {/* Auto-refresh */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-foreground">
                      Actualización Automática
                    </label>
                    <input
                      type="checkbox"
                      checked={settings.autoRefresh}
                      onChange={(e) =>
                        handleSettingChange('autoRefresh', e.target.checked)
                      }
                      className="rounded border-border"
                    />
                  </div>
                  {settings.autoRefresh && (
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">
                        Intervalo (segundos): {settings.refreshInterval}s
                      </label>
                      <input
                        type="range"
                        min="5"
                        max="300"
                        step="5"
                        value={settings.refreshInterval}
                        onChange={(e) =>
                          handleSettingChange('refreshInterval', parseInt(e.target.value))
                        }
                        className="w-full"
                      />
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </TabsContent>

          {/* Notifications Tab */}
          <TabsContent value="notifications" className="mt-6 space-y-6">
            <Card className="p-6 border-border space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">
                  Configuración de Alertas
                </h2>
                <p className="text-sm text-muted-foreground">
                  Configura cómo y cuándo recibir notificaciones
                </p>
              </div>

              <div className="space-y-4">
                {/* Notifications toggle */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-sm font-medium text-foreground">
                        Notificaciones del Sistema
                      </label>
                      <p className="text-xs text-muted-foreground mt-1">
                        Recibe alertas urgentes del sistema
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.notifications}
                      onChange={(e) =>
                        handleSettingChange('notifications', e.target.checked)
                      }
                      className="rounded border-border"
                    />
                  </div>
                </div>

                {/* Alert types */}
                <div className="bg-muted/50 rounded-lg p-4 space-y-3 mt-4">
                  <p className="text-sm font-medium text-foreground">
                    Tipos de Alertas:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { id: 'critical', label: 'Alertas Críticas', color: 'red' },
                      { id: 'high', label: 'Alertas Altas', color: 'orange' },
                      { id: 'medium', label: 'Alertas Medias', color: 'yellow' },
                      { id: 'connection', label: 'Conexión', color: 'blue' },
                    ].map((alertType) => (
                      <div
                        key={alertType.id}
                        className={`flex items-center gap-2 p-2 rounded border border-border`}
                      >
                        <div
                          className={`w-3 h-3 rounded-full bg-${alertType.color}-500`}
                        />
                        <label className="text-sm text-foreground cursor-pointer">
                          {alertType.label}
                        </label>
                        <input
                          type="checkbox"
                          defaultChecked
                          className="ml-auto"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </TabsContent>

          {/* About Tab */}
          <TabsContent value="about" className="mt-6 space-y-6">
            <Card className="p-6 border-border space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">
                  Acerca de SomnoAlert
                </h2>
                <p className="text-sm text-muted-foreground">
                  Sistema de Monitoreo de Fatiga en Conductores
                </p>
              </div>

              <div className="space-y-4">
                <div className="bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20 rounded-lg p-6">
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Versión</p>
                      <p className="text-lg font-semibold text-foreground">1.0.0</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Estado de Compilación</p>
                      <Badge className="bg-metric-success text-white border-0">
                        Producción
                      </Badge>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-2">
                        Tecnologías
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {[
                          'React 18',
                          'TypeScript',
                          'Vite',
                          'Tailwind CSS',
                          'MQTT.js',
                          'Supabase',
                        ].map((tech) => (
                          <Badge key={tech} variant="outline">
                            {tech}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-card border border-border rounded-lg p-4">
                  <h3 className="font-semibold text-foreground mb-3">
                    Características Principales
                  </h3>
                  <ul className="space-y-2 text-sm text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <span className="text-primary">✓</span>
                      <span>Monitoreo en tiempo real de somnolencia</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-primary">✓</span>
                      <span>Análisis de métricas biométricas (EAR, MAR, PERCLOS)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-primary">✓</span>
                      <span>Alertas inteligentes y reportes detallados</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-primary">✓</span>
                      <span>Conexión MQTT configurable</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-primary">✓</span>
                      <span>Dashboard interactivo con gráficos</span>
                    </li>
                  </ul>
                </div>

                <div className="text-center text-xs text-muted-foreground">
                  <p>© 2026 SomnoAlert - Todos los derechos reservados</p>
                </div>
              </div>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Save/Reset buttons */}
        {hasChanges && (
          <div className="fixed bottom-6 right-6 flex gap-2">
            <Button
              variant="outline"
              onClick={handleResetSettings}
              className="gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Resetear
            </Button>
            <Button onClick={handleSaveSettings} className="gap-2">
              <Save className="h-4 w-4" />
              Guardar Cambios
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SettingsPage;
