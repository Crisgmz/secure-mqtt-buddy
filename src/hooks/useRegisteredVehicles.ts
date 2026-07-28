import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const normalize = (v: string) => v.trim().toLowerCase();
const EMPTY_SET: ReadonlySet<string> = new Set<string>();

/**
 * Devuelve el conjunto de vehículos REGISTRADOS (device_code y vehicle_id de la
 * tabla `devices` del usuario). Se usa para no mostrar datos de equipos que aún
 * no se han agregado — la data no se borra, solo se oculta hasta vincular.
 *
 * `registered` (Set vacío) mientras carga o si no hay dispositivos → oculta todo.
 */
export function useRegisteredVehicles() {
  const { data } = useQuery({
    queryKey: ['registered-vehicles'],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase.from('devices').select('device_code, vehicle_id');
      const set = new Set<string>();
      (data ?? []).forEach((row) => {
        const d = row as { device_code: string | null; vehicle_id: string | null };
        if (d.device_code) set.add(normalize(d.device_code));
        if (d.vehicle_id) set.add(normalize(d.vehicle_id));
      });
      return set;
    },
  });

  const registered = data ?? EMPTY_SET;
  const isRegistered = useCallback(
    (vehicleId: string | null | undefined): boolean => !!vehicleId && registered.has(normalize(vehicleId)),
    [registered],
  );

  return { registered, isRegistered };
}
