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

export function trackChildProcess(child: ChildProcess): void {
  activeChildren.add(child);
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
    try {
      if (child.stdin && !child.stdin.destroyed) {
        child.stdin.write('{"action":"quit"}\n');
        child.stdin.end();
      }
    } catch {
      // ignora erro ao escrever no stdin encerrado
    }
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
