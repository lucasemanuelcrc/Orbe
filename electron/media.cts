import { ChildProcess } from 'child_process';
import { isWindows, spawnPowershellLongRunning } from './powershell.cjs';
import { MediaState } from './types.cjs';

const DEFAULT_MEDIA: MediaState = {
  available: isWindows(),
  playing: false,
  status: 'None',
  title: '',
  artist: '',
  album: '',
  coverDataUrl: null,
  sourceApp: '',
};

let mediaProcess: ChildProcess | null = null;
let currentMedia: MediaState = { ...DEFAULT_MEDIA };
let stopped = false;
let restartTimer: NodeJS.Timeout | null = null;
let onUpdateCb: ((state: MediaState) => void) | null = null;

function notifyUpdate(): void {
  if (onUpdateCb) {
    onUpdateCb({ ...currentMedia });
  }
}

function launchListener(): void {
  if (stopped || !isWindows()) return;
  if (mediaProcess && !mediaProcess.killed) return;

  const child = spawnPowershellLongRunning('smtc-listener.ps1', [], ['-MTA']);
  if (!child) return;

  mediaProcess = child;
  let buffer = '';
  let stderrBuffer = '';

  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', (chunk: string) => {
    stderrBuffer = (stderrBuffer + chunk).slice(-500);
  });

  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const parsed = JSON.parse(line) as Partial<MediaState>;
        currentMedia = {
          available: parsed.available !== false,
          playing: Boolean(parsed.playing),
          status:
            parsed.status === 'Playing' ||
            parsed.status === 'Paused' ||
            parsed.status === 'Stopped'
              ? parsed.status
              : 'None',
          title: typeof parsed.title === 'string' ? parsed.title : '',
          artist: typeof parsed.artist === 'string' ? parsed.artist : '',
          album: typeof parsed.album === 'string' ? parsed.album : '',
          coverDataUrl:
            typeof parsed.coverDataUrl === 'string' && parsed.coverDataUrl.startsWith('data:image/')
              ? parsed.coverDataUrl
              : null,
          sourceApp: typeof parsed.sourceApp === 'string' ? parsed.sourceApp : '',
          error: typeof parsed.error === 'string' ? parsed.error : undefined,
        };
        notifyUpdate();
      } catch {
        // ignora linha inválida parcial
      }
    }
  });

  child.on('exit', (code) => {
    if (mediaProcess === child) {
      mediaProcess = null;
    }
    if (!stopped && code && code !== 0 && !currentMedia.error && stderrBuffer.trim()) {
      currentMedia = {
        ...currentMedia,
        available: false,
        error: `Falha no serviço de mídia: ${stderrBuffer.trim().split(/\r?\n/)[0]}`,
      };
      notifyUpdate();
    }
    if (!stopped && isWindows()) {
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        launchListener();
      }, 2500);
    }
  });

  child.on('error', () => {
    if (mediaProcess === child) {
      mediaProcess = null;
    }
  });
}

export function startMediaService(onUpdate: (state: MediaState) => void): void {
  onUpdateCb = onUpdate;
  stopped = false;
  if (isWindows()) {
    launchListener();
  }
}

export function getCurrentMediaState(): MediaState {
  return { ...currentMedia };
}

export function sendMediaAction(action: 'playpause' | 'next' | 'previous'): void {
  if (!mediaProcess || mediaProcess.killed || !mediaProcess.stdin || mediaProcess.stdin.destroyed) {
    return;
  }
  try {
    mediaProcess.stdin.write(`${JSON.stringify({ action })}\n`);
  } catch {
    // falha silenciosa se stdin já fechou
  }
}

export function stopMediaService(): void {
  stopped = true;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  if (mediaProcess) {
    try {
      if (mediaProcess.stdin && !mediaProcess.stdin.destroyed) {
        mediaProcess.stdin.write('{"action":"quit"}\n');
        mediaProcess.stdin.end();
      }
    } catch {
      // ignora
    }
    try {
      mediaProcess.kill();
    } catch {
      // ignora
    }
    mediaProcess = null;
  }
}
