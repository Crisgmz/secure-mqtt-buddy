import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  UserPlus, Users, Pencil, Loader2, ShieldCheck, Building2, Eye,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { supabase, RESOLVED_SUPABASE_URL, RESOLVED_SUPABASE_KEY } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { APP_VIEWS, ALL_VIEW_KEYS, DEFAULT_NEW_USER_VIEWS } from '@/lib/views';

interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string;
  company_name: string | null;
  allowed_views: string[] | null;
  created_at?: string;
}

// Cliente SOLO para dar de alta usuarios: sin persistencia de sesión, para que
// el signUp del nuevo usuario no reemplace la sesión del admin en el navegador.
const signupClient = createClient(RESOLVED_SUPABASE_URL, RESOLVED_SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

interface ViewChecklistProps {
  selected: string[];
  onToggle: (key: string, checked: boolean) => void;
}

const ViewChecklist = ({ selected, onToggle }: ViewChecklistProps) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
    {APP_VIEWS.map((view) => (
      <label
        key={view.key}
        className="flex items-center gap-2 rounded-md border border-border p-2 cursor-pointer hover:bg-accent/50"
      >
        <Checkbox
          checked={selected.includes(view.key)}
          onCheckedChange={(checked) => onToggle(view.key, checked === true)}
        />
        <view.icon className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm text-foreground">{view.label}</span>
      </label>
    ))}
  </div>
);

export const UserManagement = () => {
  const { user: currentUser } = useAuth();
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Alta
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newViews, setNewViews] = useState<string[]>(DEFAULT_NEW_USER_VIEWS);

  // Edición
  const [editTarget, setEditTarget] = useState<ProfileRow | null>(null);
  const [editViews, setEditViews] = useState<string[]>([]);
  const [editAllViews, setEditAllViews] = useState(false);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, role, company_name, allowed_views, created_at')
      .order('created_at', { ascending: true });
    if (error) {
      toast.error('No se pudieron cargar los usuarios', { description: error.message });
    } else {
      setProfiles((data ?? []) as ProfileRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadProfiles(); }, [loadProfiles]);

  const resetCreateForm = () => {
    setNewEmail(''); setNewPassword(''); setNewName(''); setNewCompany('');
    setNewViews(DEFAULT_NEW_USER_VIEWS);
  };

  const handleCreate = async () => {
    if (!newEmail.trim() || newPassword.length < 6) {
      toast.error('Correo requerido y contraseña de al menos 6 caracteres');
      return;
    }
    if (newViews.length === 0) {
      toast.error('Selecciona al menos una vista');
      return;
    }
    setSaving(true);
    const { data, error } = await signupClient.auth.signUp({
      email: newEmail.trim(),
      password: newPassword,
      options: {
        data: {
          full_name: newName.trim() || null,
          company_name: newCompany.trim() || null,
          allowed_views: newViews,
        },
      },
    });
    setSaving(false);
    if (error) {
      toast.error('No se pudo crear el usuario', { description: error.message });
      return;
    }
    setCreateOpen(false);
    resetCreateForm();
    toast.success('Usuario creado', {
      description: data.user?.identities?.length === 0
        ? 'Ese correo ya estaba registrado.'
        : 'Si la confirmación por correo está activa en Supabase, deberá confirmar antes de entrar.',
    });
    // El trigger crea el perfil al instante; pequeño margen y recargar.
    setTimeout(loadProfiles, 800);
  };

  const openEdit = (p: ProfileRow) => {
    setEditTarget(p);
    setEditAllViews(p.allowed_views === null);
    setEditViews(p.allowed_views ?? [...ALL_VIEW_KEYS]);
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    if (!editAllViews && editViews.length === 0) {
      toast.error('Selecciona al menos una vista');
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ allowed_views: editAllViews ? null : editViews })
      .eq('id', editTarget.id);
    setSaving(false);
    if (error) {
      toast.error('No se pudo guardar', { description: error.message });
      return;
    }
    toast.success('Permisos actualizados');
    setEditTarget(null);
    loadProfiles();
  };

  const viewLabels = useMemo(() => {
    const map = new Map(APP_VIEWS.map((v) => [v.key, v.label]));
    return (keys: string[] | null) =>
      keys === null ? null : keys.map((k) => map.get(k) ?? k);
  }, []);

  return (
    <Card className="p-6 border-border space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground mb-2 flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" /> Usuarios
          </h2>
          <p className="text-sm text-muted-foreground">
            Crea cuentas de empresa con acceso solo a las vistas que selecciones.
            Los administradores siempre ven todas las vistas.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-2 shrink-0">
          <UserPlus className="h-4 w-4" /> Crear usuario
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : profiles.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          No hay usuarios registrados (o falta ejecutar la migración{' '}
          <code>20260728000000_user_view_permissions.sql</code> para que el admin pueda listarlos).
        </p>
      ) : (
        <div className="space-y-3">
          {profiles.map((p) => {
            const isAdminRow = p.role !== 'empresa';
            const labels = viewLabels(p.allowed_views);
            const isSelf = p.id === currentUser?.id;
            return (
              <div
                key={p.id}
                className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-border p-4"
              >
                <div className={`flex items-center justify-center w-10 h-10 rounded-lg shrink-0 ${isAdminRow ? 'bg-primary/15' : 'bg-blue-500/15'}`}>
                  {isAdminRow
                    ? <ShieldCheck className="h-5 w-5 text-primary" />
                    : <Building2 className="h-5 w-5 text-blue-500" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium text-foreground truncate">
                      {p.full_name || p.email || p.id}
                    </p>
                    <Badge variant={isAdminRow ? 'default' : 'secondary'}>
                      {isAdminRow ? 'Administrador' : 'Empresa'}
                    </Badge>
                    {isSelf && <Badge variant="outline">Tú</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{p.email}</p>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    <Eye className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    {isAdminRow || labels === null ? (
                      <span className="text-xs text-muted-foreground">Todas las vistas</span>
                    ) : (
                      labels.map((l) => (
                        <Badge key={l} variant="outline" className="text-[10px] px-1.5 py-0">
                          {l}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
                {!isAdminRow && (
                  <Button variant="outline" size="sm" className="gap-2 shrink-0" onClick={() => openEdit(p)}>
                    <Pencil className="h-3.5 w-3.5" /> Editar vistas
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Para promover una cuenta a administrador o eliminarla se usa el panel de Supabase
        (tabla <code>profiles</code> / Authentication); desde aquí solo se gestionan las vistas.
      </p>

      {/* Dialogo: crear usuario */}
      <Dialog open={createOpen} onOpenChange={(o) => { setCreateOpen(o); if (!o) resetCreateForm(); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Crear usuario</DialogTitle>
            <DialogDescription>
              La cuenta se crea con rol empresa y acceso solo a las vistas marcadas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-user-email">Correo</Label>
                <Input
                  id="new-user-email" type="email" placeholder="operador@empresa.com"
                  value={newEmail} onChange={(e) => setNewEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-password">Contraseña</Label>
                <Input
                  id="new-user-password" type="password" placeholder="Mínimo 6 caracteres"
                  value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-name">Nombre (opcional)</Label>
                <Input
                  id="new-user-name" placeholder="Juan Pérez"
                  value={newName} onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-company">Empresa (opcional)</Label>
                <Input
                  id="new-user-company" placeholder="Transporte del Cibao"
                  value={newCompany} onChange={(e) => setNewCompany(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Vistas permitidas</Label>
              <ViewChecklist
                selected={newViews}
                onToggle={(key, checked) =>
                  setNewViews((prev) => checked ? [...prev, key] : prev.filter((k) => k !== key))
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Crear usuario
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialogo: editar vistas */}
      <Dialog open={editTarget !== null} onOpenChange={(o) => { if (!o) setEditTarget(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar vistas</DialogTitle>
            <DialogDescription>{editTarget?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={editAllViews}
                onCheckedChange={(checked) => setEditAllViews(checked === true)}
              />
              <span className="text-sm text-foreground">Acceso a todas las vistas</span>
            </label>
            {!editAllViews && (
              <ViewChecklist
                selected={editViews}
                onToggle={(key, checked) =>
                  setEditViews((prev) => checked ? [...prev, key] : prev.filter((k) => k !== key))
                }
              />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancelar</Button>
            <Button onClick={handleSaveEdit} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default UserManagement;
