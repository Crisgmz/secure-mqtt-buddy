import { useState } from 'react';
import { Boxes, CheckCircle2, Plus, Radio, Trash2, Truck, Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/sonner';
import type { DeviceRow, FleetRow } from '@/lib/supabaseRest';

interface FleetManagerProps {
  fleets: FleetRow[];
  devices: DeviceRow[];
  onlineVehicleIds: Set<string>;
  detectedVehicleIds: Set<string>;
  loading?: boolean;
  error?: string | null;
  isAdmin: boolean;
  onValidateCode: (code: string) => Promise<DeviceRow | null>;
  onAssignDevice: (deviceId: string, fleetId: string) => Promise<void>;
  onCreateFleet: (input: { name: string; description: string }) => Promise<void>;
  onDeleteFleet: (fleetId: string) => Promise<void>;
}

function isDeviceOnline(device: DeviceRow, onlineVehicleIds: Set<string>): boolean {
  return (
    device.vehicle_id !== null &&
    device.vehicle_id !== undefined &&
    onlineVehicleIds.has(device.vehicle_id)
  );
}

function DeviceTable({
  devices,
  onlineVehicleIds,
}: {
  devices: DeviceRow[];
  onlineVehicleIds: Set<string>;
}) {
  if (devices.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border/70 px-3 py-6 text-center text-sm text-muted-foreground">
        Sin dispositivos registrados en esta flota.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Codigo</TableHead>
          <TableHead>Dispositivo</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead className="text-right">Conexion</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {devices.map((device) => {
          const online = isDeviceOnline(device, onlineVehicleIds);
          const active = (device.status ?? 'activo').toLowerCase() === 'activo';
          return (
            <TableRow key={device.id}>
              <TableCell className="font-mono text-sm">{device.code}</TableCell>
              <TableCell>
                <div className="flex flex-col">
                  <span className="font-medium">{device.alias ?? 'Sin alias'}</span>
                  <span className="text-xs text-muted-foreground">
                    {device.vehicle_id ? `Vehiculo ${device.vehicle_id}` : 'Sin vehiculo vinculado'}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant={active ? 'success' : 'secondary'}>
                  {active ? 'Activo' : 'Inactivo'}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <Badge variant={online ? 'success' : 'secondary'} className="gap-1">
                  {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {online ? 'En linea' : 'Sin senal'}
                </Badge>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function NewFleetDialog({
  onCreateFleet,
}: {
  onCreateFleet: (input: { name: string; description: string }) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reset = () => {
    setName('');
    setDescription('');
    setSubmitting(false);
    setErrorMsg(null);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (trimmed === '') {
      setErrorMsg('El nombre de la flota es obligatorio.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreateFleet({ name: trimmed, description: description.trim() });
      toast.success('Flota creada', { description: `Se creo la flota "${trimmed}".` });
      handleOpenChange(false);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'No se pudo crear la flota.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="secondary" className="gap-2">
          <Plus className="h-4 w-4" />
          Nueva flota
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crear flota</DialogTitle>
          <DialogDescription>Agrupa dispositivos bajo una nueva flota.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fleet-name">Nombre</Label>
            <Input
              id="fleet-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ej. Flota Oriente"
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fleet-description">Descripcion (opcional)</Label>
            <Input
              id="fleet-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ej. Rutas de reparto zona oriente"
            />
          </div>
          {errorMsg && <p className="text-sm text-destructive">{errorMsg}</p>}
        </div>

        <DialogFooter>
          <Button type="button" onClick={() => void handleCreate()} disabled={submitting}>
            {submitting ? 'Creando...' : 'Crear flota'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RegisterDeviceDialog({
  fleets,
  onValidateCode,
  onAssignDevice,
}: {
  fleets: FleetRow[];
  onValidateCode: (code: string) => Promise<DeviceRow | null>;
  onAssignDevice: (deviceId: string, fleetId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [validating, setValidating] = useState(false);
  const [device, setDevice] = useState<DeviceRow | null>(null);
  const [fleetId, setFleetId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reset = () => {
    setCode('');
    setValidating(false);
    setDevice(null);
    setFleetId('');
    setSubmitting(false);
    setErrorMsg(null);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const handleValidate = async () => {
    const trimmed = code.trim();
    if (trimmed === '') {
      setErrorMsg('Ingresa un codigo.');
      return;
    }

    setValidating(true);
    setErrorMsg(null);
    try {
      const found = await onValidateCode(trimmed);
      if (!found) {
        setDevice(null);
        setErrorMsg(`Codigo "${trimmed}" no reconocido en la base de datos.`);
        return;
      }
      setDevice(found);
      setFleetId(found.fleet_id ?? fleets[0]?.id ?? '');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'No se pudo validar el codigo.');
    } finally {
      setValidating(false);
    }
  };

  const handleAssign = async () => {
    if (!device || fleetId === '') return;
    setSubmitting(true);
    try {
      await onAssignDevice(device.id, fleetId);
      const fleetName = fleets.find((fleet) => fleet.id === fleetId)?.name ?? 'la flota';
      toast.success('Dispositivo registrado', {
        description: `${device.code} quedo activo en ${fleetName}.`,
      });
      handleOpenChange(false);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'No se pudo registrar el dispositivo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Plus className="h-4 w-4" />
          Agregar dispositivo
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar dispositivo por codigo</DialogTitle>
          <DialogDescription>
            Ingresa el codigo del dispositivo. Se valida contra la base de datos y, si existe,
            se activa en la flota que elijas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="device-code">Codigo del dispositivo</Label>
            <div className="flex gap-2">
              <Input
                id="device-code"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  setDevice(null);
                  setErrorMsg(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void handleValidate();
                  }
                }}
                placeholder="Ej. SA-4821"
                className="font-mono"
                autoFocus
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleValidate()}
                disabled={validating}
              >
                {validating ? 'Validando...' : 'Validar'}
              </Button>
            </div>
          </div>

          {errorMsg && <p className="text-sm text-destructive">{errorMsg}</p>}

          {device && (
            <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-success">
                <CheckCircle2 className="h-4 w-4" />
                Codigo valido
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <span className="text-muted-foreground">Codigo</span>
                <span className="font-mono">{device.code}</span>
                <span className="text-muted-foreground">Alias</span>
                <span>{device.alias ?? 'Sin alias'}</span>
                <span className="text-muted-foreground">Vehiculo</span>
                <span>{device.vehicle_id ?? 'Sin vehiculo'}</span>
              </div>
              <div className="space-y-2">
                <Label htmlFor="device-fleet">Asignar a flota</Label>
                <Select value={fleetId} onValueChange={setFleetId}>
                  <SelectTrigger id="device-fleet">
                    <SelectValue placeholder="Selecciona una flota" />
                  </SelectTrigger>
                  <SelectContent>
                    {fleets.map((fleet) => (
                      <SelectItem key={fleet.id} value={fleet.id}>
                        {fleet.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            onClick={() => void handleAssign()}
            disabled={!device || fleetId === '' || submitting}
          >
            {submitting ? 'Registrando...' : 'Registrar en flota'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FleetManager({
  fleets,
  devices,
  onlineVehicleIds,
  detectedVehicleIds,
  loading = false,
  error = null,
  isAdmin,
  onValidateCode,
  onAssignDevice,
  onCreateFleet,
  onDeleteFleet,
}: FleetManagerProps) {
  const devicesByFleet = new Map<string, DeviceRow[]>();
  const unassigned: DeviceRow[] = [];

  const registeredVehicleIds = new Set(
    devices
      .map((device) => device.vehicle_id)
      .filter((vehicleId): vehicleId is string => Boolean(vehicleId)),
  );
  const unregisteredVehicleIds = Array.from(detectedVehicleIds).filter(
    (vehicleId) => !registeredVehicleIds.has(vehicleId),
  );

  devices.forEach((device) => {
    if (device.fleet_id) {
      const bucket = devicesByFleet.get(device.fleet_id);
      if (bucket) {
        bucket.push(device);
      } else {
        devicesByFleet.set(device.fleet_id, [device]);
      }
    } else {
      unassigned.push(device);
    }
  });

  const totalOnline = devices.filter((device) => isDeviceOnline(device, onlineVehicleIds)).length;

  const handleDeleteFleet = async (fleet: FleetRow) => {
    if (typeof window !== 'undefined') {
      const confirmed = window.confirm(
        `Eliminar la flota "${fleet.name}"? Sus dispositivos quedaran sin flota asignada.`,
      );
      if (!confirmed) return;
    }
    try {
      await onDeleteFleet(fleet.id);
      toast.success('Flota eliminada', { description: `Se elimino "${fleet.name}".` });
    } catch (error) {
      toast.error('No se pudo eliminar la flota', {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryCard icon={Boxes} label="Flotas" value={String(fleets.length)} />
          <SummaryCard icon={Truck} label="Dispositivos" value={String(devices.length)} />
          <SummaryCard icon={Radio} label="En linea" value={`${totalOnline}/${devices.length}`} />
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <NewFleetDialog onCreateFleet={onCreateFleet} />
            <RegisterDeviceDialog
              fleets={fleets}
              onValidateCode={onValidateCode}
              onAssignDevice={onAssignDevice}
            />
          </div>
        )}
      </div>

      {!isAdmin && (
        <p className="text-sm text-muted-foreground">
          Vista de solo lectura. Desbloquea el modo administrador en Configuracion para crear flotas
          y registrar dispositivos.
        </p>
      )}

      {unregisteredVehicleIds.length > 0 && (
        <Card className="border-warning/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Radio className="h-5 w-5 text-warning" />
              Dispositivos detectados sin registrar
            </CardTitle>
            <CardDescription>
              Se detecto telemetria de estos vehiculos que aun no estan registrados.
              {isAdmin ? ' Usa "Agregar dispositivo" para asociarlos a una flota.' : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {unregisteredVehicleIds.map((vehicleId) => (
              <Badge key={vehicleId} variant="warning" className="font-mono">
                {vehicleId}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      {error && (
        <Card className="border-destructive/50">
          <CardContent className="py-4 text-sm text-destructive">
            No se pudieron cargar las flotas: {error}
          </CardContent>
        </Card>
      )}

      {loading && fleets.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Cargando flotas...
          </CardContent>
        </Card>
      )}

      {!loading && fleets.length === 0 && !error && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Aun no hay flotas. Ejecuta el script `supabase/fleets_devices.sql` para crearlas.
          </CardContent>
        </Card>
      )}

      {fleets.map((fleet) => {
        const fleetDevices = devicesByFleet.get(fleet.id) ?? [];
        return (
          <Card key={fleet.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Truck className="h-5 w-5 text-primary" />
                    {fleet.name}
                  </CardTitle>
                  {fleet.description && (
                    <CardDescription className="mt-1">{fleet.description}</CardDescription>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">
                    {fleetDevices.length} {fleetDevices.length === 1 ? 'dispositivo' : 'dispositivos'}
                  </Badge>
                  {isAdmin && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => void handleDeleteFleet(fleet)}
                      aria-label={`Eliminar flota ${fleet.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <DeviceTable devices={fleetDevices} onlineVehicleIds={onlineVehicleIds} />
            </CardContent>
          </Card>
        );
      })}

      {unassigned.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Boxes className="h-5 w-5 text-muted-foreground" />
              Sin asignar
            </CardTitle>
            <CardDescription>Dispositivos sin flota asignada.</CardDescription>
          </CardHeader>
          <CardContent>
            <DeviceTable devices={unassigned} onlineVehicleIds={onlineVehicleIds} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Truck;
  label: string;
  value: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-4">
        <div className="rounded-full bg-muted p-2">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-xl font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
