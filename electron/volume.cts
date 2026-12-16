import { ChildProcess } from 'child_process';
import { isWindows, spawnPowershellLongRunning } from './powershell.cjs';
import { VolumeState } from './types.cjs';

interface WorkerResponse extends Partial<VolumeState> {
  id?: number;
}

let workerProcess: ChildProcess | null = null;
let stopped = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, (state: VolumeState) => void>();

let lastKnownState: VolumeState = {
  supported: false,
  loading: false,
  value: 50,
  muted: false,
  reason: 'Controle de volume disponível apenas no Windows.',
};

let activeSetPromise: Promise<VolumeState> | null = null;
let queuedSetValue: number | null = null;

function parseWorkerResponse(raw: WorkerResponse, fallback: VolumeState): VolumeState {
  const val =
    typeof raw.value === 'number' && Number.isFinite(raw.value)
      ? Math.max(0, Math.min(100, Math.round(raw.value)))
      : fallback.value;
  return {
    supported: Boolean(raw.supported),
    loading: false,
    value: val,
    muted: typeof raw.muted === 'boolean' ? raw.muted : fallback.muted,
    reason: typeof raw.reason === 'string' ? raw.reason : undefined,
  };
}

function ensureWorker(): ChildProcess | null {
  if (stopped || !isWindows()) return null;
  if (workerProcess && !workerProcess.killed) return workerProcess;

  const child = spawnPowershellLongRunning('volume.ps1', ['-Worker']);
  if (!child) return null;

  workerProcess = child;
  let buffer = '';

  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const parsed = JSON.parse(line) as WorkerResponse;
        const parsedState = parseWorkerResponse(parsed, lastKnownState);
        lastKnownState = parsedState;
        if (typeof parsed.id === 'number') {
          const resolver = pendingRequests.get(parsed.id);
          if (resolver) {
            pendingRequests.delete(parsed.id);
            resolver(parsedState);
          }
        }
      } catch {
        // ignora linha parcial
      }
    }
  });

  const rejectAllPending = () => {
    if (workerProcess === child) {
      workerProcess = null;
    }
    for (const [id, resolver] of pendingRequests.entries()) {
      pendingRequests.delete(id);
      resolver({
        ...lastKnownState,
        loading: false,
      });
    }
  };

  child.on('exit', rejectAllPending);
  child.on('error', rejectAllPending);
  return child;
}

function sendWorkerCommand(
  action: 'get' | 'set' | 'mute',
  opts?: { value?: number; muted?: boolean },
  timeoutMs = 5000
): Promise<VolumeState> {
  if (!isWindows()) {
    return Promise.resolve({ ...lastKnownState });
  }

  const child = ensureWorker();
  if (!child || !child.stdin || child.stdin.destroyed) {
    return Promise.resolve({
      supported: false,
      loading: false,
      value: opts?.value ?? lastKnownState.value,
      muted: opts?.muted ?? lastKnownState.muted,
      reason: 'Não foi possível iniciar o controle de volume.',
    });
  }

  const id = nextRequestId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        resolve({ ...lastKnownState, loading: false });
      }
    }, timeoutMs);

    pendingRequests.set(id, (state) => {
      clearTimeout(timer);
      resolve(state);
    });

    try {
      const payload = {
        id,
        action,
        ...(typeof opts?.value === 'number' ? { value: opts.value } : {}),
        ...(typeof opts?.muted === 'boolean' ? { muted: opts.muted } : {}),
      };
      child.stdin!.write(`${JSON.stringify(payload)}\n`);
    } catch {
      clearTimeout(timer);
      pendingRequests.delete(id);
      resolve({ ...lastKnownState, loading: false });
    }
  });
}

export function startVolumeService(): void {
  stopped = false;
  if (isWindows()) {
    ensureWorker();
  }
}

export async function getVolume(): Promise<VolumeState> {
  if (!isWindows()) {
    return { ...lastKnownState };
  }
  return sendWorkerCommand('get', undefined, 5000);
}

export async function setVolume(value: number): Promise<VolumeState> {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  if (!isWindows()) {
    return { ...lastKnownState, value: clamped };
  }

  queuedSetValue = clamped;

  if (activeSetPromise) {
    return activeSetPromise;
  }

  activeSetPromise = (async () => {
    let result = lastKnownState;
    try {
      while (queuedSetValue !== null && !stopped) {
        const nextVal = queuedSetValue;
        queuedSetValue = null;
        result = await sendWorkerCommand('set', { value: nextVal }, 4000);
      }
    } finally {
      activeSetPromise = null;
    }
    return result;
  })();

  return activeSetPromise;
}

export async function setVolumeMuted(muted: boolean): Promise<VolumeState> {
  if (!isWindows()) {
    return { ...lastKnownState, muted };
  }
  return sendWorkerCommand('mute', { muted }, 4000);
}

export function stopVolumeService(): void {
  stopped = true;
  queuedSetValue = null;
  if (workerProcess) {
    try {
      if (workerProcess.stdin && !workerProcess.stdin.destroyed) {
        workerProcess.stdin.write('{"action":"quit"}\n');
        workerProcess.stdin.end();
      }
    } catch {
      // ignora
    }
    try {
      workerProcess.kill();
    } catch {
      // ignora
    }
    workerProcess = null;
  }
}
