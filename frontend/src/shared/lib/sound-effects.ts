export type SoundEffect = 'card-reveal' | 'turn-start' | 'game-finished' | 'chat-message';

type AudioContextConstructor = typeof AudioContext;

const effectSettings: Record<SoundEffect, { frequency: number; durationMs: number; type: OscillatorType; gain: number }> = {
  'card-reveal': { frequency: 520, durationMs: 120, type: 'triangle', gain: 0.045 },
  'turn-start': { frequency: 660, durationMs: 150, type: 'sine', gain: 0.035 },
  'game-finished': { frequency: 784, durationMs: 260, type: 'sine', gain: 0.04 },
  'chat-message': { frequency: 440, durationMs: 90, type: 'sine', gain: 0.025 }
};

let audioContext: AudioContext | null = null;

export function unlockSoundEffects(): void {
  void getAudioContext()?.resume().catch(() => undefined);
}

export function playSoundEffect(effect: SoundEffect): void {
  const context = getAudioContext();

  if (!context) {
    return;
  }

  void context
    .resume()
    .then(() => playTone(context, effect))
    .catch(() => undefined);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }

  if (audioContext) {
    return audioContext;
  }

  const AudioContextClass = (window.AudioContext ??
    (window as Window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext) as
    | AudioContextConstructor
    | undefined;

  if (!AudioContextClass) {
    return null;
  }

  try {
    audioContext = new AudioContextClass();
    return audioContext;
  } catch {
    return null;
  }
}

function playTone(context: AudioContext, effect: SoundEffect): void {
  const settings = effectSettings[effect];
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;
  const durationSeconds = settings.durationMs / 1000;

  oscillator.type = settings.type;
  oscillator.frequency.setValueAtTime(settings.frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(settings.gain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + durationSeconds);
}
