import { useEffect, useRef, useState } from 'react';
import QrScanner from 'qr-scanner';
import { CameraOff, Loader2 } from 'lucide-react';

interface QrCodeScannerProps {
  /** Se llama con el texto de cada QR detectado; devuelve true si fue
   *  aceptado (el escáner se detiene) o false para seguir escaneando. */
  onScan: (text: string) => boolean;
}

const QrCodeScanner = ({ onScan }: QrCodeScannerProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoRef.current) return;

    let done = false;
    let lastRejected = '';
    const scanner = new QrScanner(
      videoRef.current,
      (result) => {
        // El detector emite el mismo QR muchas veces por segundo; un QR ya
        // rechazado no se vuelve a reportar para no repetir el aviso.
        if (done || result.data === lastRejected) return;
        if (onScanRef.current(result.data)) {
          done = true;
          scanner.stop();
        } else {
          lastRejected = result.data;
        }
      },
      {
        preferredCamera: 'environment',
        highlightScanRegion: true,
        highlightCodeOutline: true,
        returnDetailedScanResult: true,
      }
    );

    scanner
      .start()
      .then(() => setStarting(false))
      .catch((err: unknown) => {
        setStarting(false);
        const message = err instanceof Error ? err.message : String(err);
        setError(
          /denied|permission/i.test(message)
            ? 'Permiso de cámara denegado. Habilítalo en el navegador o ingresa el código manualmente.'
            : 'No se pudo acceder a la cámara. Ingresa el código manualmente.'
        );
      });

    return () => {
      scanner.stop();
      scanner.destroy();
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-lg border border-border bg-black aspect-square">
      <video ref={videoRef} className="h-full w-full object-cover" />
      {starting && (
        <div className="absolute inset-0 flex items-center justify-center text-white">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          Iniciando cámara...
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background p-6 text-center">
          <CameraOff className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{error}</p>
        </div>
      )}
    </div>
  );
};

export default QrCodeScanner;
