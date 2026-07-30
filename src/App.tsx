import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { APP_VIEWS } from "./lib/views";
import { MqttProvider } from "./contexts/MqttContext";
import AdminLayout from "./components/AdminLayout";
import Index from "./pages/Index";
import Sessions from "./pages/Sessions";
import SessionDetail from "./pages/SessionDetail";
import Conductores from "./pages/Conductores";
import Analitica from "./pages/Analitica";
import Metrics from "./pages/Metrics";
import Events from "./pages/Events";
import Alerts from "./pages/Alerts";
import Settings from "./pages/Settings";
import Reports from "./pages/Reports";
import Devices from "./pages/Devices";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

// Bloquea una vista si el usuario no la tiene en allowed_views y lo manda a
// su primera vista permitida.
const RequireView = ({ view, children }: { view: string; children: React.ReactNode }) => {
  const { canView } = useAuth();
  if (!canView(view)) {
    const fallback = APP_VIEWS.find((v) => canView(v.key));
    return <Navigate to={fallback ? fallback.path : '/auth'} replace />;
  }
  return <>{children}</>;
};

const ProtectedRoutes = () => {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/auth" replace />;
  }

  return (
    <MqttProvider>
      <AdminLayout>
        <Routes>
          <Route path="/" element={<RequireView view="monitor"><Index /></RequireView>} />
          <Route path="/sessions" element={<RequireView view="sessions"><Sessions /></RequireView>} />
          <Route path="/sessions/:sessionId" element={<RequireView view="sessions"><SessionDetail /></RequireView>} />
          <Route path="/conductores" element={<RequireView view="conductores"><Conductores /></RequireView>} />
          <Route path="/analitica" element={<RequireView view="analitica"><Analitica /></RequireView>} />
          <Route path="/metrics" element={<RequireView view="metrics"><Metrics /></RequireView>} />
          <Route path="/events" element={<RequireView view="events"><Events /></RequireView>} />
          <Route path="/alerts" element={<RequireView view="alerts"><Alerts /></RequireView>} />
          <Route path="/reports" element={<RequireView view="reports"><Reports /></RequireView>} />
          <Route path="/devices" element={<RequireView view="devices"><Devices /></RequireView>} />
          <Route path="/settings" element={<RequireView view="settings"><Settings /></RequireView>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AdminLayout>
    </MqttProvider>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="*" element={<ProtectedRoutes />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
