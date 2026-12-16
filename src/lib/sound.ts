import { AlertTone, AmbientSoundKind } from '../types/ilhinha';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playShortSound(kind: 'focus' | 'reminder', tone?: AlertTone): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const resolvedTone: AlertTone = tone ?? (kind === 'focus' ? 'chime' : 'bell');
    const now = ctx.currentTime;

    const pattern: Array<{ freq: number; delay: number; dur: number; type: OscillatorType; peak: number }> =
      resolvedTone === 'bell'
        ? [
            { freq: 659.25, delay: 0, dur: 0.28, type: 'sine', peak: 0.12 },
            { freq: 783.99, delay: 0.11, dur: 0.28, type: 'sine', peak: 0.12 },
            { freq: 1046.5, delay: 0.22, dur: 0.34, type: 'sine', peak: 0.11 },
          ]
        : resolvedTone === 'soft'
        ? [
            { freq: 392.0, delay: 0, dur: 0.34, type: 'triangle', peak: 0.08 },
            { freq: 493.88, delay: 0.14, dur: 0.38, type: 'sine', peak: 0.09 },
          ]
        : [
            { freq: 587.33, delay: 0, dur: 0.24, type: 'sine', peak: 0.12 },
            { freq: 880.0, delay: 0.11, dur: 0.3, type: 'sine', peak: 0.12 },
          ];

    pattern.forEach(({ freq, delay, dur, type, peak }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);

      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(peak, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    });
  } catch {
    // falha silenciosa caso o dispositivo de áudio esteja indisponível
  }
}

interface AmbientSession {
  kind: AmbientSoundKind;
  masterGain: GainNode;
  stopNodes: () => void;
}

let activeAmbient: AmbientSession | null = null;

function createNoiseBuffer(ctx: AudioContext, type: 'rain' | 'brown'): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * 3;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
  } else {
    // Ruído rosa suave para textura de chuva contínua
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.09));
    }
  }

  return buffer;
}

function ambientTargetGain(kind: AmbientSoundKind, volumePercent: number): number {
  const norm = Math.max(0, Math.min(100, volumePercent)) / 100;
  if (kind === 'rain') return norm * 0.24;
  if (kind === 'brown') return norm * 0.28;
  if (kind === 'binaural') return norm * 0.085;
  return 0;
}

export function stopAmbientSound(): void {
  if (!activeAmbient) return;
  const session = activeAmbient;
  activeAmbient = null;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      const now = ctx.currentTime;
      session.masterGain.gain.cancelScheduledValues(now);
      session.masterGain.gain.setValueAtTime(Math.max(0.0001, session.masterGain.gain.value), now);
      session.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.18);
      window.setTimeout(() => {
        try {
          session.stopNodes();
          session.masterGain.disconnect();
        } catch {
          // ignora
        }
      }, 210);
      return;
    }
    session.stopNodes();
    session.masterGain.disconnect();
  } catch {
    // ignora
  }
}

export function setAmbientVolume(volumePercent: number): void {
  if (!activeAmbient) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const target = ambientTargetGain(activeAmbient.kind, volumePercent);
  const now = ctx.currentTime;
  activeAmbient.masterGain.gain.cancelScheduledValues(now);
  activeAmbient.masterGain.gain.setTargetAtTime(Math.max(0.0001, target), now, 0.06);
}

export function startAmbientSound(kind: AmbientSoundKind, volumePercent: number): void {
  if (kind === 'none') {
    stopAmbientSound();
    return;
  }

  if (activeAmbient?.kind === kind) {
    setAmbientVolume(volumePercent);
    return;
  }

  stopAmbientSound();

  const ctx = getAudioContext();
  if (!ctx) return;

  const masterGain = ctx.createGain();
  const target = ambientTargetGain(kind, volumePercent);
  const now = ctx.currentTime;
  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + 0.35);
  masterGain.connect(ctx.destination);

  if (kind === 'rain' || kind === 'brown') {
    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx, kind);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    if (kind === 'rain') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2100, now);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(260, now);
      source.connect(hp);
      hp.connect(filter);
    } else {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      source.connect(filter);
    }

    filter.connect(masterGain);
    source.start(now);

    activeAmbient = {
      kind,
      masterGain,
      stopNodes: () => {
        try {
          source.stop();
          source.disconnect();
        } catch {
          // ignora
        }
      },
    };
    return;
  }

  // Tom contínuo suave (174Hz + 184Hz para foco relaxado)
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sine';
  osc2.type = 'sine';
  osc1.frequency.setValueAtTime(174, now);
  osc2.frequency.setValueAtTime(184, now);
  osc1.connect(masterGain);
  osc2.connect(masterGain);
  osc1.start(now);
  osc2.start(now);

  activeAmbient = {
    kind,
    masterGain,
    stopNodes: () => {
      try {
        osc1.stop();
        osc2.stop();
        osc1.disconnect();
        osc2.disconnect();
      } catch {
        // ignora
      }
    },
  };
}
