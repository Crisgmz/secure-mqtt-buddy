import { useState, useEffect } from 'react';
import { AlertCircle, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface AppLog {
  id: string;
  timestamp: string;
  level: 'error' | 'warning' | 'info' | 'debug';
  message: string;
  source?: string;
  stack?: string;
}

const getLevelColor = (level: string) => {
  switch (level) {
    case 'error':
      return 'bg-red-500/10 text-red-700 border-red-200';
    case 'warning':
      return 'bg-yellow-500/10 text-yellow-700 border-yellow-200';
    case 'info':
      return 'bg-blue-500/10 text-blue-700 border-blue-200';
    default:
      return 'bg-gray-500/10 text-gray-700 border-gray-200';
  }
};

const getLevelIcon = (level: string) => {
  switch (level) {
    case 'error':
      return '❌';
    case 'warning':
      return '⚠️';
    case 'info':
      return 'ℹ️';
    default:
      return '📝';
  }
};

export const AppLogs = () => {
  const [logs, setLogs] = useState<AppLog[]>([]);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);

  // Capturar errores globales y guardarlos en logs
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      const newLog: AppLog = {
        id: Math.random().toString(36).substr(2, 9),
        timestamp: new Date().toISOString(),
        level: 'error',
        message: event.message,
        source: event.filename,
        stack: event.error?.stack,
      };
      setLogs((prev) => [newLog, ...prev].slice(0, 50)); // Mantener últimos 50 logs
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const newLog: AppLog = {
        id: Math.random().toString(36).substr(2, 9),
        timestamp: new Date().toISOString(),
        level: 'error',
        message: `Unhandled Promise Rejection: ${event.reason}`,
        source: 'Promise',
      };
      setLogs((prev) => [newLog, ...prev].slice(0, 50));
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    // También capturar logs de consola
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;

    const createConsoleInterceptor = (level: AppLog['level']) => {
      return (...args: any[]) => {
        const message = args
          .map((arg) =>
            typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)
          )
          .join(' ');

        const newLog: AppLog = {
          id: Math.random().toString(36).substr(2, 9),
          timestamp: new Date().toISOString(),
          level,
          message,
          source: 'Console',
        };

        setLogs((prev) => [newLog, ...prev].slice(0, 50));
      };
    };

    console.log = createConsoleInterceptor('info');
    console.warn = createConsoleInterceptor('warning');
    console.error = createConsoleInterceptor('error');

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      console.log = originalLog;
      console.warn = originalWarn;
      console.error = originalError;
    };
  }, []);

  const clearLogs = () => {
    setLogs([]);
    setExpandedLog(null);
  };

  const formatTime = (timestamp: string) => {
    return new Date(timestamp).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const errorCount = logs.filter((log) => log.level === 'error').length;
  const warningCount = logs.filter((log) => log.level === 'warning').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-primary" />
          Logs de la Aplicación
          {(errorCount > 0 || warningCount > 0) && (
            <span className="ml-2 flex items-center gap-1">
              {errorCount > 0 && (
                <Badge variant="destructive" className="text-xs">
                  {errorCount} Errores
                </Badge>
              )}
              {warningCount > 0 && (
                <Badge variant="outline" className="text-xs bg-yellow-500/10 text-yellow-700 border-yellow-200">
                  {warningCount} Advertencias
                </Badge>
              )}
            </span>
          )}
        </h2>
        <Button
          onClick={clearLogs}
          variant="outline"
          size="sm"
          disabled={logs.length === 0}
          className="gap-2"
        >
          <Trash2 className="h-4 w-4" />
          Limpiar
        </Button>
      </div>

      <div className="space-y-2 max-h-96 overflow-y-auto font-mono text-xs">
        {logs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground bg-muted/50 rounded-lg">
            No hay logs registrados
          </div>
        ) : (
          logs.map((log) => (
            <div
              key={log.id}
              className="bg-card border border-border rounded-lg overflow-hidden"
            >
              <button
                onClick={() =>
                  setExpandedLog(expandedLog === log.id ? null : log.id)
                }
                className="w-full text-left p-3 hover:bg-muted/50 transition-colors cursor-pointer flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <span className="text-lg flex-shrink-0">
                    {getLevelIcon(log.level)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge
                        className={`${getLevelColor(log.level)} border`}
                        variant="outline"
                      >
                        {log.level.toUpperCase()}
                      </Badge>
                      {log.source && (
                        <span className="text-muted-foreground">{log.source}</span>
                      )}
                    </div>
                    <p className="text-foreground break-words line-clamp-2">
                      {log.message}
                    </p>
                  </div>
                </div>
                <div className="text-muted-foreground flex-shrink-0">
                  {formatTime(log.timestamp)}
                </div>
              </button>

              {expandedLog === log.id && log.stack && (
                <div className="bg-muted/50 border-t border-border p-3 max-h-48 overflow-y-auto">
                  <pre className="text-[10px] text-muted-foreground break-words whitespace-pre-wrap">
                    {log.stack}
                  </pre>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
