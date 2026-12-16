import { spawn, execFile, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';

const activeChildren = new Set<ChildProcess>();

export function isWindows(): boolean {
  return process.platform === 'win32';
}

export function resolvePowershellScript(scriptName: string): string {
  const basePath = app.isPackaged
    ? path.join(process.resourcesPath, 'powershell')
    : path.join(app.getAppPath(), 'resources', 'powershell');
  return path.join(basePath, scriptName);
}

export function resolveResourceAsset(fileName: string): string {
  if (app.isPackaged) {
    const inResources = path.join(process.resourcesPath, fileName);
    if (fs.existsSync(inResources)) return inResources;
    return path.join(app.getAppPath(), 'resources', fileName);
  }
  return path.join(app.getAppPath(), 'resources', fileName);
}

export function canWriteStdin(child: ChildProcess | null | undefined): boolean {
  if (!child || child.killed || child.exitCode !== null) return false;
  const stdin = child.stdin;
  return Boolean(stdin && stdin.writable && !stdin.writableEnded && !stdin.destroyed);
}

export function safeWriteStdin(
  child: ChildProcess | null | undefined,
  data: string
): boolean {
  if (!canWriteStdin(child)) return false;
  try {
    child!.stdin!.write(data, () => {
      // ignora erro assíncrono em pipe já encerrado
    });
    return true;
  } catch {
    return false;
  }
}

export function safeEndStdin(
  child: ChildProcess | null | undefined,
  quitPayload?: string
): void {
  const stdin = child?.stdin;
  if (!stdin || stdin.destroyed || stdin.writableEnded) return;
  try {
    if (quitPayload && canWriteStdin(child)) {
      stdin.write(quitPayload, () => {
        // ignora erro assíncrono em pipe já encerrado
      });
    }
    if (!stdin.writableEnded && !stdin.destroyed) {
      stdin.end();
    }
  } catch {
    // ignora erro ao fechar stdin
  }
}

export function trackChildProcess(child: ChildProcess): void {
  activeChildren.add(child);
  if (child.stdin) {
    child.stdin.on('error', () => {
      // evita erro não capturado (EPIPE / ERR_STREAM_WRITE_AFTER_END) no encerramento
    });
  }
  const cleanup = () => {
    activeChildren.delete(child);
  };
  child.once('exit', cleanup);
  child.once('error', cleanup);
}

export function runPowershellOnce(
  scriptName: string,
  args: string[] = [],
  timeoutMs = 5000
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    if (!isWindows()) {
      resolve({ ok: false, stdout: '', stderr: 'Recurso disponível apenas no Windows.' });
      return;
    }

    const scriptPath = resolvePowershellScript(scriptName);
    if (!fs.existsSync(scriptPath)) {
      resolve({ ok: false, stdout: '', stderr: `Script não encontrado: ${scriptName}` });
      return;
    }

    const psArgs = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
      ...args,
    ];

    const child = execFile(
      'powershell.exe',
      psArgs,
      {
        encoding: 'utf8',
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            ok: false,
            stdout: (stdout || '').trim(),
            stderr: (stderr || error.message || '').trim(),
          });
          return;
        }
        resolve({
          ok: true,
          stdout: (stdout || '').trim(),
          stderr: (stderr || '').trim(),
        });
      }
    );

    trackChildProcess(child);
  });
}

export function spawnPowershellLongRunning(
  scriptName: string,
  args: string[] = [],
  extraFlags: string[] = []
): ChildProcess | null {
  if (!isWindows()) {
    return null;
  }

  const scriptPath = resolvePowershellScript(scriptName);
  if (!fs.existsSync(scriptPath)) {
    return null;
  }

  const psArgs = [
    ...extraFlags,
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    scriptPath,
    ...args,
  ];

  const child = spawn('powershell.exe', psArgs, {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  trackChildProcess(child);
  return child;
}

export function terminateAllChildProcesses(): void {
  for (const child of Array.from(activeChildren)) {
    safeEndStdin(child, '{"action":"quit"}\n');
    try {
      if (child.pid && !child.killed) {
        child.kill('SIGTERM');
      }
    } catch {
      // ignora erro ao matar processo
    }
    if (isWindows() && child.pid) {
      try {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
          detached: false,
        });
      } catch {
        // fallback silencioso
      }
    }
  }
  activeChildren.clear();
}
