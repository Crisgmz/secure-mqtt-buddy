import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Cpu, Plus, Loader2, Wifi, WifiOff, Clock, Truck, User, Pencil, Ban, Power, AlertTriangle, Hash,
  QrCode, Keyboard,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import QrCodeScanner from '@/components/QrCodeScanner';
import { parseDeviceQr } from '@/lib/deviceQr';
import { useToast } from '@/hooks/use-toast';

interface Device {
  id: string;
  device_code: string;
  name: string | null;
  vehicle_id: string | null;
  driver_id: string | null;
  fleet_number: string | null;
  disabled_at: string | null;
  last_seen_at: string | null;
  claimed_at: string | null;
  created_at: string;
}

interface ClaimResult {
  ok: boolean;
  error?: string;
  online?: boolean;
  pending?: boolean;
  device_code?: string;
}

const ONLINE_WINDOW_MS = 2 * 60 * 1000;

const isOnline = (device: Device) =>
  !!device.last_seen_at &&
  Date.now() - new Date(device.last_seen_at).getTime() < ONLINE_WINDOW_MS;

const isDisabled = (device: Device) => !!device.disabled_at;

const lastSeenText = (device: Device) => {
  if (!device.last_seen_at) return 'Nunca se ha conectado';
  const minutes = Math.floor((Date.now() - new Date(device.last_seen_at).getTime()) / 60000);
  if (minutes < 1) return 'Hace unos segundos';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return new Date(device.last_seen_at).toLocaleString('es');
};

const CLAIM_ERRORS: Record<string, string> = {
  invalid_code: 'El código no es válido. Debe tener al menos 4 caracteres.',
  already_claimed: 'Este dispositivo ya está vinculado a otra cuenta.',
  not_authenticated: 'Debes iniciar sesión para agregar dispositivos.',
};

const DevicesPage = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [addTab, setAddTab] = useState<'scan' | 'manual'>('scan');
  const [deviceCode, setDeviceCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [claiming, setClaiming] = useState(false);

  // Modificar (nombre y número de flota) — los dispositivos no se eliminan.
  const [editing, setEditing] = useState<Device | null>(null);
  const [editName, setEditName] = useState('');
  const [editFleet, setEditFleet] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: devices = [], isLoading } = useQuery({
    queryKey: ['devices', user?.id],
    enabled: !!user,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('devices')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Device[];
    },
  });

  // Realtime: cuando el dispositivo publica y el heartbeat actualiza la fila,
  // el estado "en línea" se refleja sin recargar.
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('devices-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'devices' },
        () => queryClient.invalidateQueries({ queryKey: ['devices'] })
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, queryClient]);

  const offlineDevices = devices.filter(
    (d) => !isDisabled(d) && !!d.last_seen_at && !isOnline(d)
  );

  const openAddDialog = (open: boolean) => {
    setDialogOpen(open);
    if (open) {
      setAddTab('scan');
      setDeviceCode('');
      setDeviceName('');
    }
  };

  const handleScan = (raw: string): boolean => {
    const code = parseDeviceQr(raw);
    if (!code) {
      toast({
        title: 'QR no reconocido',
        description: 'El código escaneado no contiene un código de dispositivo válido.',
        variant: 'destructive',
      });
      return false;
    }
    setDeviceCode(code);
    setAddTab('manual');
    toast({
      title: 'Código escaneado',
      description: `${code} — confirma para vincularlo a tu cuenta.`,
    });
    return true;
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaiming(true);
    const { data, error } = await supabase.rpc('claim_device', {
      p_device_code: deviceCode,
      p_name: deviceName.trim() || null,
    });
    setClaiming(false);

    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      return;
    }

    const result = data as unknown as ClaimResult;
    if (!result.ok) {
      toast({
        title: 'No se pudo vincular',
        description: CLAIM_ERRORS[result.error ?? ''] ?? 'Error desconocido',
        variant: 'destructive',
      });
      return;
    }

    if (result.online) {
      toast({
        title: '✅ Dispositivo en línea y vinculado',
        description: `El dispositivo ${result.device_code} está transmitiendo y quedó conectado a tu cuenta.`,
      });
    } else {
      toast({
        title: 'Dispositivo vinculado — esperando conexión',
        description: `Cuando ${result.device_code} esté en línea se conectará automáticamente a tu cuenta.`,
      });
    }

    setDeviceCode('');
    setDeviceName('');
    setDialogOpen(false);
    queryClient.invalidateQueries({ queryKey: ['devices'] });
  };

  const openEdit = (device: Device) => {
    setEditing(device);
    setEditName(device.name ?? '');
    setEditFleet(device.fleet_number ?? '');
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const { error } = await supabase
      .from('devices')
      .update({
        name: editName.trim() || null,
        fleet_number: editFleet.trim() || null,
      })
      .eq('id', editing.id);
    setSaving(false);

    if (error) {
      toast({ title: 'Error al modificar', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Dispositivo actualizado', description: editing.device_code });
    setEditing(null);
    queryClient.invalidateQueries({ queryKey: ['devices'] });
  };

  const handleToggleDisabled = async (device: Device) => {
    const disabling = !isDisabled(device);
    const { error } = await supabase
      .from('devices')
      .update({ disabled_at: disabling ? new Date().toISOString() : null })
      .eq('id', device.id);

    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      return;
    }
    toast({
      title: disabling ? 'Dispositivo inhabilitado' : 'Dispositivo habilitado',
      description: `${device.device_code} — el historial se conserva, no se elimina.`,
    });
    queryClient.invalidateQueries({ queryKey: ['devices'] });
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="p-6 space-y-6">
        <div className="flex items-start justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-3 mb-2">
              <Cpu className="h-8 w-8 text-primary" />
              Dispositivos
            </h1>
            <p className="text-muted-foreground">
              Vincula tus dispositivos SomnoAlert (Raspberry Pi) por código y asígnales su
              número de flota
            </p>
          </div>

          <Dialog open={dialogOpen} onOpenChange={openAddDialog}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                Agregar Dispositivo
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Agregar dispositivo</DialogTitle>
                <DialogDescription>
                  Escanea el código QR del equipo o ingresa su código manualmente.
                  Si está en línea se conectará de inmediato; si no, quedará
                  pendiente y se conectará automáticamente cuando encienda.
                </DialogDescription>
              </DialogHeader>
              <Tabs value={addTab} onValueChange={(v) => setAddTab(v as 'scan' | 'manual')}>
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="scan" className="gap-2">
                    <QrCode className="h-4 w-4" />
                    Escanear QR
                  </TabsTrigger>
                  <TabsTrigger value="manual" className="gap-2">
                    <Keyboard className="h-4 w-4" />
                    Código manual
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="scan" className="pt-4 space-y-3">
                  <QrCodeScanner onScan={handleScan} />
                  <p className="text-xs text-muted-foreground">
                    Apunta la cámara al código QR pegado en el equipo SomnoAlert.
                    Al detectarlo se completará el código automáticamente.
                  </p>
                </TabsContent>
                <TabsContent value="manual" className="pt-2">
                  <form onSubmit={handleClaim}>
                    <div className="space-y-4 py-2">
                      <div className="space-y-2">
                        <Label htmlFor="device-code">Código del dispositivo</Label>
                        <Input
                          id="device-code"
                          placeholder="Ej: RASPI-01"
                          value={deviceCode}
                          onChange={(e) => setDeviceCode(e.target.value.toUpperCase())}
                          required
                          autoFocus
                        />
                        <p className="text-xs text-muted-foreground">
                          Es el identificador del vehículo/equipo que publica por MQTT
                          (campo <code>v</code> del payload).
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="device-name">Nombre (opcional)</Label>
                        <Input
                          id="device-name"
                          placeholder="Ej: Camión ruta norte"
                          value={deviceName}
                          onChange={(e) => setDeviceName(e.target.value)}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={claiming || !deviceCode.trim()}>
                        {claiming && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        Vincular
                      </Button>
                    </DialogFooter>
                  </form>
                </TabsContent>
              </Tabs>
            </DialogContent>
          </Dialog>
        </div>

        {offlineDevices.length > 0 && (
          <Card className="p-4 border-metric-warning/40 bg-metric-warning/10 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-metric-warning mt-0.5 flex-shrink-0" />
            <div className="text-sm">
              <p className="font-semibold text-foreground">
                {offlineDevices.length === 1
                  ? '1 dispositivo fuera de línea'
                  : `${offlineDevices.length} dispositivos fuera de línea`}
              </p>
              <p className="text-muted-foreground">
                {offlineDevices
                  .map((d) => d.fleet_number || d.name || d.device_code)
                  .join(', ')}{' '}
                — última conexión hace más de 2 minutos.
              </p>
            </div>
          </Card>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            Cargando dispositivos...
          </div>
        ) : devices.length === 0 ? (
          <Card className="p-12 border-border border-dashed text-center">
            <Cpu className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-1">
              Sin dispositivos vinculados
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              Agrega tu primer dispositivo con el código que muestra el equipo.
            </p>
            <Button onClick={() => setDialogOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" />
              Agregar Dispositivo
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {devices.map((device) => {
              const online = isOnline(device);
              const disabled = isDisabled(device);
              return (
                <Card
                  key={device.id}
                  className={`p-5 border-border space-y-4 ${disabled ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`flex items-center justify-center w-10 h-10 rounded-lg ${online && !disabled ? 'bg-green-500/15' : 'bg-muted'}`}>
                        <Cpu className={`h-5 w-5 ${online && !disabled ? 'text-green-500' : 'text-muted-foreground'}`} />
                      </div>
                      <div>
                        <p className="font-semibold text-foreground">
                          {device.fleet_number || device.name || device.device_code}
                        </p>
                        <p className="text-xs text-muted-foreground font-mono">
                          {device.device_code}
                        </p>
                      </div>
                    </div>
                    {disabled ? (
                      <Badge variant="destructive" className="gap-1">
                        <Ban className="h-3 w-3" /> Inhabilitado
                      </Badge>
                    ) : online ? (
                      <Badge className="bg-green-500/15 text-green-500 border-0 gap-1">
                        <Wifi className="h-3 w-3" /> En línea
                      </Badge>
                    ) : device.last_seen_at ? (
                      <Badge variant="secondary" className="gap-1">
                        <WifiOff className="h-3 w-3" /> Fuera de línea
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="gap-1">
                        <Clock className="h-3 w-3" /> Pendiente
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1.5 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Hash className="h-3.5 w-3.5" />
                      <span>N° de flota: {device.fleet_number ?? 'sin asignar'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Truck className="h-3.5 w-3.5" />
                      <span>Vehículo (MQTT): {device.vehicle_id ?? '—'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <User className="h-3.5 w-3.5" />
                      <span>Último conductor: {device.driver_id ?? '—'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5" />
                      <span>{lastSeenText(device)}</span>
                    </div>
                  </div>

                  <div className="flex justify-end gap-1 pt-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1"
                      onClick={() => openEdit(device)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Modificar
                    </Button>
                    {disabled ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-green-600 hover:text-green-600 gap-1"
                        onClick={() => handleToggleDisabled(device)}
                      >
                        <Power className="h-3.5 w-3.5" />
                        Habilitar
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-metric-warning hover:text-metric-warning gap-1"
                        onClick={() => handleToggleDisabled(device)}
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Inhabilitar
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent>
            <form onSubmit={handleEdit}>
              <DialogHeader>
                <DialogTitle>Modificar dispositivo</DialogTitle>
                <DialogDescription>
                  {editing?.device_code} — asigna el número de flota con el que la empresa
                  identifica esta unidad. Los dispositivos no se eliminan; si dejas de
                  usarlo, inhabilítalo.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-fleet">Número de flota</Label>
                  <Input
                    id="edit-fleet"
                    placeholder="Ej: FL-023"
                    value={editFleet}
                    onChange={(e) => setEditFleet(e.target.value.toUpperCase())}
                    autoFocus
                  />
                  <p className="text-xs text-muted-foreground">
                    Código interno de la empresa para distinguir unidades del mismo modelo.
                    Se muestra en Sesiones y Dispositivos.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-name">Nombre</Label>
                  <Input
                    id="edit-name"
                    placeholder="Ej: Camión ruta norte"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Guardar
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default DevicesPage;
