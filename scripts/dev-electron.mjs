import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

function hasMissingLinuxGuiLibs(electronBin) {
  if (process.platform !== 'linux') return false;
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    return 'nenhuma sessão gráfica (DISPLAY/WAYLAND_DISPLAY) detectada neste ambiente Linux.';
  }
  try {
    const out = execFileSync('ldd', [electronBin], { encoding: 'utf8' });
    if (out.includes('not found')) {
      return 'bibliotecas gráficas do sistema (ex.: libgtk-3.so.0) ausentes neste container Linux.';
    }
  } catch {
    // ignora caso ldd não esteja disponível
  }
  return false;
}

const electronPath = require('electron');
const skipReason =
  typeof electronPath === 'string' && fs.existsSync(electronPath)
    ? hasMissingLinuxGuiLibs(electronPath)
    : false;

if (skipReason) {
  console.log(`[Ilhinha] Aviso: Electron desktop ignorado neste ambiente (${skipReason})`);
  console.log('[Ilhinha] Interface React disponível via Vite na porta 3000. Para testar o app desktop, execute no Windows 10/11.');
  const keepAlive = setInterval(() => {}, 60_000);
  const shutdown = () => {
    clearInterval(keepAlive);
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} else {
  const child = spawn(electronPath, ['.'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    stdio: 'inherit',
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });

  const forwardSignal = (sig) => {
    if (!child.killed) {
      child.kill(sig);
    }
  };
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));
  process.on('SIGINT', () => forwardSignal('SIGINT'));
}
