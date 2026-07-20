type SoundLevel = 'aviso' | 'critico';

function playTone(
  context: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  gainValue: number,
): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.03);
}

export async function playSomnolenceAlert(level: SoundLevel): Promise<void> {
  if (typeof window === 'undefined') return;

  const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return;

  try {
    const context = new AudioContextCtor();
    if (context.state === 'suspended') {
      await context.resume();
    }

    const startAt = context.currentTime + 0.01;
    if (level === 'critico') {
      playTone(context, 880, startAt, 0.18, 0.12);
      playTone(context, 660, startAt + 0.2, 0.22, 0.12);
      playTone(context, 880, startAt + 0.46, 0.28, 0.14);
    } else {
      playTone(context, 740, startAt, 0.14, 0.08);
      playTone(context, 620, startAt + 0.18, 0.16, 0.08);
    }

    window.setTimeout(() => {
      void context.close().catch(() => undefined);
    }, 1200);
  } catch {
    // Algunos navegadores bloquean audio sin gesto del usuario.
  }
}
