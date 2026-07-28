-- ============================================
-- SOMNOALERT — PERMITIR ELIMINAR DISPOSITIVOS
-- Reactiva el borrado de dispositivos (antes solo se inhabilitaban).
-- Un usuario puede eliminar únicamente los suyos.
-- Ejecutar en Supabase Dashboard > SQL Editor.
-- ============================================

grant delete on table public.devices to authenticated;

drop policy if exists "users can delete own devices" on public.devices;
create policy "users can delete own devices"
on public.devices
for delete
to authenticated
using (user_id = auth.uid());
