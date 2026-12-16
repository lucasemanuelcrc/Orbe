import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Loader2, Minimize2, ShieldCheck, X } from 'lucide-react';
import {
  auth,
  signInWithGoogleCredentials,
  signInWithGooglePopup,
  syncProfileAndPreferencesOnLogin,
} from '../lib/firebase';
import { AuthAccountState, IlhinhaAPI } from '../types/ilhinha';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="w-4 h-4 shrink-0">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.5-1.8.9-3.3.9-3.8 0-5.1-2.5-5.4-3.8l-3.2 2.4c1.5 3 4.6 5.2 8.6 5.2z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 2.9-3.9 2.9-7.8z"
      />
    </svg>
  );
}

function formatSignInError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user') {
    return 'A janela de login do Google foi fechada antes da conclusão.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou o pop-up de login. Permita pop-ups para continuar.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com a internet para autenticar sua conta Google.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Não foi possível concluir o login com o Google.';
}

export function LoginWindow({
  bridge,
  mode,
  onWebAuthenticated,
}: {
  bridge: IlhinhaAPI;
  mode: 'electron-window' | 'web-gate';
  onWebAuthenticated?: (user: User, account: AuthAccountState) => void;
}) {
  const [checkingSession, setCheckingSession] = useState(mode === 'electron-window');
  const [phase, setPhase] = useState<'idle' | 'awaiting-browser' | 'signing-in'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const interactiveLoginRef = useRef(false);

  useEffect(() => {
    if (mode !== 'electron-window') return;
    let active = true;

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (interactiveLoginRef.current) return;

      if (user) {
        await bridge.notifyAuthState(
          {
            authenticated: true,
            uid: user.uid,
            displayName: user.displayName ?? null,
            email: user.email ?? null,
            photoURL: user.photoURL ?? null,
            lastSyncedAtMs: null,
            syncStatus: 'syncing',
            syncError: null,
          },
          { interactiveLogin: false }
        );
      } else {
        setCheckingSession(false);
        await bridge.notifyAuthState({
          authenticated: false,
          uid: null,
          displayName: null,
          email: null,
          photoURL: null,
          lastSyncedAtMs: null,
          syncStatus: 'idle',
          syncError: null,
        });
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [bridge, mode]);

  const completeUserSignIn = async (user: User) => {
    setPhase('signing-in');
    const snapshot = await bridge.getState();
    let syncedAtMs: number | null = Date.now();
    let syncStatus: AuthAccountState['syncStatus'] = 'synced';
    let syncError: string | null = null;

    try {
      const result = await syncProfileAndPreferencesOnLogin(user, snapshot.settings);
      syncedAtMs = result.syncedAtMs;
      if (result.offline) {
        syncStatus = 'offline';
      } else if (result.appliedRemoteSettings) {
        await bridge.applyRemoteSettings(result.appliedRemoteSettings);
      }
    } catch (err) {
      syncStatus = 'error';
      syncError = err instanceof Error ? err.message : 'Erro ao sincronizar preferências.';
    }

    const account: AuthAccountState = {
      authenticated: true,
      uid: user.uid,
      displayName: user.displayName ?? null,
      email: user.email ?? null,
      photoURL: user.photoURL ?? null,
      lastSyncedAtMs: syncedAtMs,
      syncStatus,
      syncError,
    };

    await bridge.notifyAuthState(account, { interactiveLogin: true });
    onWebAuthenticated?.(user, account);
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    interactiveLoginRef.current = true;

    try {
      if (bridge.isElectron) {
        setPhase('awaiting-browser');
        const loopback = await bridge.startGoogleLoopbackSignIn();
        if (loopback.cancelled) {
          interactiveLoginRef.current = false;
          setPhase('idle');
          return;
        }
        if (!loopback.ok || (!loopback.idToken && !loopback.accessToken)) {
          interactiveLoginRef.current = false;
          setPhase('idle');
          setErrorMsg(loopback.error || 'Autenticação com o Google não concluída.');
          return;
        }
        setPhase('signing-in');
        const user = await signInWithGoogleCredentials(loopback.idToken, loopback.accessToken);
        await completeUserSignIn(user);
      } else {
        setPhase('signing-in');
        const user = await signInWithGooglePopup();
        await completeUserSignIn(user);
      }
    } catch (err) {
      interactiveLoginRef.current = false;
      setPhase('idle');
      setErrorMsg(formatSignInError(err));
    }
  };

  const handleCancelBrowser = async () => {
    interactiveLoginRef.current = false;
    setPhase('idle');
    await bridge.cancelGoogleLoopbackSignIn();
  };

  if (checkingSession) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#060A08] text-[#F2FAF6]">
        <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
      </div>
    );
  }

  return (
    <div
      className="w-full h-full min-h-screen flex flex-col bg-[#060A08] text-[#F2FAF6] select-none overflow-hidden"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at top center, rgba(16, 185, 129, 0.14), transparent 58%)',
      }}
    >
      {mode === 'electron-window' && (
        <header className="h-11 shrink-0 flex items-center justify-between px-4 border-b border-emerald-300/10 bg-[#080E0B]/90 orbe-drag-region">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="font-display text-xs font-semibold tracking-tight text-[#E8F6EE]">
              Orbe
            </span>
          </div>

          <div className="flex items-center gap-1 orbe-no-drag">
            <button
              type="button"
              onClick={() => bridge.loginWindowAction('minimize')}
              title="Minimizar"
              aria-label="Minimizar janela"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8FA69A] hover:text-[#F2FAF6] hover:bg-emerald-400/10 transition-colors cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => bridge.loginWindowAction('close')}
              title="Fechar Orbe"
              aria-label="Fechar Orbe"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8FA69A] hover:text-red-200 hover:bg-red-500/20 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-[384px] rounded-[26px] bg-gradient-to-b from-[#101C16]/96 to-[#080E0B]/98 border border-emerald-300/18 p-7 shadow-[inset_0_1px_0_rgba(167,243,208,0.14),0_24px_58px_rgba(0,0,0,0.78)] flex flex-col items-center text-center gap-6">
          {/* Emblema característico da Orbe */}
          <div className="relative flex items-center justify-center">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-emerald-400/25 blur-xl"
            />
            <div className="relative w-[78px] h-9 rounded-full bg-[#0B1410] border border-emerald-300/28 flex items-center justify-center gap-2.5 shadow-[inset_0_1px_0_rgba(167,243,208,0.16)]">
              <span className="orbe-eye block w-[6px] h-[14px] rounded-full" />
              <span
                className="orbe-eye block w-[6px] h-[14px] rounded-full"
                style={{ animationDelay: '0.04s' }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F4FBF7]">
              Entrar na Orbe
            </h1>
            <p className="text-[13px] text-[#96AEA2] leading-relaxed">
              Conecte sua conta Google para salvar seu perfil e suas preferências. Suas notas,
              lembretes e itens copiados permanecem apenas neste computador.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="w-full px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-400/28 text-left text-xs text-red-200 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          <div className="w-full flex flex-col gap-2.5">
            {phase === 'awaiting-browser' ? (
              <>
                <div className="w-full px-4 py-3 rounded-xl bg-[#102019] border border-emerald-400/30 flex items-center justify-center gap-2.5 text-xs font-medium text-emerald-100">
                  <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
                  <span>Conclua o login no navegador...</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCancelBrowser()}
                  className="w-full py-2 rounded-xl bg-[#0D1612] border border-emerald-300/12 hover:border-emerald-300/28 text-xs font-medium text-[#A4BCB0] hover:text-[#F2FAF6] transition-colors cursor-pointer"
                >
                  Cancelar tentativa
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={phase === 'signing-in'}
                onClick={() => void handleGoogleSignIn()}
                className="w-full py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-65 text-[#03170F] text-sm font-semibold flex items-center justify-center gap-2.5 shadow-[0_6px_20px_rgba(16,185,129,0.28)] transition-colors cursor-pointer disabled:cursor-default"
              >
                {phase === 'signing-in' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Conectando conta...</span>
                  </>
                ) : (
                  <>
                    <GoogleMark />
                    <span>Entrar com Google</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#7D9589]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
            <span>Sessão mantida automaticamente até você sair da conta.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
