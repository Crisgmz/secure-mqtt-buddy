import { useState, useEffect } from 'react';
import { Settings, Wifi, WifiOff, Save, RefreshCw, Eye, EyeOff, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import { Card } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { testMqttConnection, type MqttTestResult } from '@/lib/mqttTest';

export interface MQTTConfig {
  host: string;
  port: string;
  username: string;
  password: string;
  topic: string;
}

interface MQTTConfigPanelProps {
  isConnected?: boolean;
  onConnect?: (config: MQTTConfig) => void;
  onDisconnect?: () => void;
  defaultConfig?: MQTTConfig;
}

export const DEFAULT_CONFIG: MQTTConfig = {
  host: 'hbc0fc94.ala.us-east-1.emqxsl.com',
  port: '8883',
  username: 'Cristian',
  password: 'Noviembre0824@',
  topic: 'test/connection',
};

const TEST_CONFIGS = [
  {
    name: 'EMQX Cloud (US-EAST-1)',
    config: {
      host: 'hbc0fc94.ala.us-east-1.emqxsl.com',
      port: '8883',
      username: 'Cristian',
      password: 'Noviembre0824@',
      topic: 'test/connection',
    },
  },
  {
    name: 'Mosquitto Local',
    config: {
      host: 'localhost',
      port: '1883',
      username: '',
      password: '',
      topic: 'home/sensors',
    },
  },
  {
    name: 'HiveMQ Público',
    config: {
      host: 'broker.hivemq.com',
      port: '8883',
      username: '',
      password: '',
      topic: 'test/topic',
    },
  },
];

export const MQTTConfigPanel = ({
  isConnected = false,
  onConnect,
  onDisconnect,
  defaultConfig = DEFAULT_CONFIG,
}: MQTTConfigPanelProps) => {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<MQTTConfig>(defaultConfig);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [localConfig, setLocalConfig] = useState<MQTTConfig | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<MqttTestResult | null>(null);

  // Load saved config from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('mqtt_config');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setConfig(parsed);
        setLocalConfig(parsed);
      } catch (e) {
        console.error('Error loading saved config:', e);
      }
    }
  }, []);

  const handleConfigChange = (
    key: keyof MQTTConfig,
    value: string
  ) => {
    setConfig((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSave = () => {
    localStorage.setItem('mqtt_config', JSON.stringify(config));
    setLocalConfig(config);
    if (onConnect) {
      onConnect(config);
    }
    toast({
      title: 'Configuración MQTT guardada',
      description: `Topic activo: ${config.topic}`,
    });
    setOpen(false);
  };

  const handleLoadPreset = (preset: MQTTConfig) => {
    setConfig(preset);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testMqttConnection({
      host: config.host,
      port: config.port,
      username: config.username,
      password: config.password,
    });
    setTestResult(result);
    setTesting(false);
    if (result.ok) {
      toast({ title: '✅ Conexión exitosa', description: result.message });
    } else {
      toast({ title: 'No se pudo conectar', description: result.message, variant: 'destructive' });
    }
  };

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopied(field);
    setTimeout(() => setCopied(null), 2000);
  };

  const isConfigSaved = 
    localConfig &&
    JSON.stringify(localConfig) === JSON.stringify(config);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          title="Configuración MQTT"
        >
          <Settings className="h-4 w-4" />
          <span className="hidden sm:inline">Configuración</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Configuración de Conexión MQTT
          </DialogTitle>
          <DialogDescription>
            Configura y guarda los parámetros MQTT. El estado "Conectado" del dashboard depende de que entre telemetría real al sistema.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Estado de conexión */}
          <div className="bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {isConnected ? (
                  <>
                    <Wifi className="h-5 w-5 text-metric-success" />
                    <div>
                      <p className="font-semibold text-metric-success">Conectado</p>
                      <p className="text-xs text-muted-foreground">
                        {config.host}:{config.port}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-5 w-5 text-metric-danger" />
                    <div>
                      <p className="font-semibold text-metric-danger">Desconectado</p>
                      <p className="text-xs text-muted-foreground">
                        Configurar y conectar
                      </p>
                    </div>
                  </>
                )}
              </div>
              {isConnected && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={onDisconnect}
                  className="gap-2"
                >
                  <WifiOff className="h-4 w-4" />
                  Desconectar
                </Button>
              )}
            </div>
          </div>

          {/* Formulario de configuración */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              {/* Host */}
              <div className="col-span-2 sm:col-span-1 space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Host
                </label>
                <div className="relative">
                  <Input
                    placeholder="broker.example.com"
                    value={config.host}
                    onChange={(e) => handleConfigChange('host', e.target.value)}
                    className="pr-10"
                  />
                  <button
                    onClick={() => handleCopy(config.host, 'host')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {copied === 'host' ? (
                      <Check className="h-4 w-4 text-metric-success" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Puerto */}
              <div className="col-span-2 sm:col-span-1 space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Puerto
                </label>
                <Input
                  placeholder="8883"
                  value={config.port}
                  onChange={(e) => handleConfigChange('port', e.target.value)}
                  type="number"
                />
              </div>

              {/* Usuario */}
              <div className="col-span-2 sm:col-span-1 space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Usuario
                </label>
                <Input
                  placeholder="username"
                  value={config.username}
                  onChange={(e) => handleConfigChange('username', e.target.value)}
                />
              </div>

              {/* Contraseña */}
              <div className="col-span-2 sm:col-span-1 space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Contraseña
                </label>
                <div className="relative">
                  <Input
                    placeholder="password"
                    type={showPassword ? 'text' : 'password'}
                    value={config.password}
                    onChange={(e) => handleConfigChange('password', e.target.value)}
                    className="pr-10"
                  />
                  <button
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Topic */}
              <div className="col-span-2 space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Topic Principal
                </label>
                <Input
                  placeholder="sensors/fatigue"
                  value={config.topic}
                  onChange={(e) => handleConfigChange('topic', e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Presets rápidos */}
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">
              Configuraciones Predefinidas
            </p>
            <div className="grid grid-cols-1 gap-2">
              {TEST_CONFIGS.map((preset) => (
                <Button
                  key={preset.name}
                  variant="outline"
                  className="justify-start h-auto py-2 px-3 text-left"
                  onClick={() => handleLoadPreset(preset.config)}
                >
                  <div className="flex-1">
                    <p className="text-sm font-medium">{preset.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {preset.config.host}:{preset.config.port}
                    </p>
                  </div>
                </Button>
              ))}
            </div>
          </div>

          {/* Información de conexión actual */}
          {localConfig && (
            <Card className="p-4 bg-muted/50 border-border/50">
              <p className="text-xs font-semibold text-foreground mb-2">
                Última configuración guardada:
              </p>
              <div className="text-xs text-muted-foreground space-y-1 font-mono">
                <div>Host: {localConfig.host}</div>
                <div>Port: {localConfig.port}</div>
                <div>Username: {localConfig.username}</div>
                <div>Topic: {localConfig.topic}</div>
              </div>
            </Card>
          )}

          {/* Resultado de la prueba de conexión */}
          {testResult && (
            <div
              className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
                testResult.ok
                  ? 'border-green-200 bg-green-500/10 text-green-700'
                  : 'border-red-200 bg-red-500/10 text-red-700'
              }`}
            >
              {testResult.ok ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
              {testResult.message}
            </div>
          )}

          {/* Botones de acción */}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="outline"
              onClick={handleTest}
              className="gap-2"
              disabled={testing || !config.host}
            >
              <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Probando…' : 'Probar conexión'}
            </Button>
            <Button
              onClick={handleSave}
              className="gap-2"
              disabled={isConfigSaved && isConnected}
            >
              <Save className="h-4 w-4" />
              {isConnected ? 'Guardar cambios' : 'Guardar configuración'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
