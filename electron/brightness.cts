import { isWindows, runPowershellOnce } from './powershell.cjs';
import { BrightnessState } from './types.cjs';

let lastKnownState: BrightnessState = {
  supported: false,
  loading: false,
  method: 'none',
  value: 50,
  reason: 'Controle de brilho disponível apenas no Windows.',
};

function parseBrightnessOutput(stdout: string, fallbackValue = 50): BrightnessState {
  try {
    const parsed = JSON.parse(stdout) as Partial<BrightnessState>;
    const val =
      typeof parsed.value === 'number' && Number.isFinite(parsed.value)
        ? Math.max(0, Math.min(100, Math.round(parsed.value)))
        : fallbackValue;
    const method =
      parsed.method === 'wmi' || parsed.method === 'ddcci' ? parsed.method : 'none';
    return {
      supported: Boolean(parsed.supported),
      loading: false,
      method,
      value: val,
      reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
    };
  } catch {
    return {
      supported: false,
      loading: false,
      method: 'none',
      value: fallbackValue,
      reason: 'Não foi possível ler o brilho do monitor atual.',
    };
  }
}

export async function getBrightness(): Promise<BrightnessState> {
  if (!isWindows()) {
    return lastKnownState;
  }

  const res = await runPowershellOnce('brightness.ps1', ['-Mode', 'get'], 6000);
  if (!res.ok || !res.stdout) {
    lastKnownState = {
      supported: false,
      loading: false,
      method: 'none',
      value: lastKnownState.value,
      reason: 'Seu monitor não aceita controle de brilho por software.',
    };
    return lastKnownState;
  }

  lastKnownState = parseBrightnessOutput(res.stdout, lastKnownState.value);
  return lastKnownState;
}

export async function setBrightness(value: number): Promise<BrightnessState> {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  if (!isWindows()) {
    return lastKnownState;
  }

  const res = await runPowershellOnce(
    'brightness.ps1',
    ['-Mode', 'set', '-Value', String(clamped)],
    6000
  );
  if (!res.ok || !res.stdout) {
    return {
      supported: false,
      loading: false,
      method: 'none',
      value: clamped,
      reason: 'Não foi possível aplicar o brilho neste monitor.',
    };
  }

  lastKnownState = parseBrightnessOutput(res.stdout, clamped);
  return lastKnownState;
}
