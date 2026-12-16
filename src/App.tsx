import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ClipboardCopy,
  Clock,
  Coffee,
  Cpu,
  Disc3,
  MemoryStick,
  Move,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Settings,
  SkipBack,
  SkipForward,
  StickyNote,
  Sun,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { getBridge } from './lib/bridge';
import {
  auth,
  pushPreferencesToCloud,
  serializeSettingsForSync,
  syncProfileAndPreferencesOnLogin,
} from './lib/firebase';
import { LoginWindow } from './components/LoginWindow';
import { SettingsCenter } from './components/SettingsCenter';
import {
  playShortSound,
  setAmbientVolume as setWebAmbientVolume,
  startAmbientSound,
  stopAmbientSound,
} from './lib/sound';
import {
  AlertTone,
  AmbientSoundKind,
  AppStateSnapshot,
  BrightnessState,
  MainPanelTab,
  MediaState,
  PositionAnchorX,
  ReminderItem,
  ReminderRepeat,
  SettingsCategory,
  SystemStats,
  VolumeState,
} from './types/ilhinha';

function formatMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatCurrentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getDefaultTimeHHMM(): string {
  const d = new Date(Date.now() + 15 * 60 * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatRepeatLabel(repeat: ReminderRepeat): string {
  if (repeat === 'daily') return 'Diário';
  if (repeat === 'weekdays') return 'Dias úteis';
  return 'Nunca';
}

function formatDateShort(dateISO: string): string {
  const today = getTodayISO();
  if (dateISO === today) return 'Hoje';
  const parts = dateISO.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return dateISO;
}

function matchesAccelerator(e: KeyboardEvent, accelerator: string): boolean {
  const parts = accelerator
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length < 2) return false;

  const needCtrl = parts.includes('ctrl') || parts.includes('commandorcontrol');
  const needAlt = parts.includes('alt');
  const needShift = parts.includes('shift');
  if (e.ctrlKey !== needCtrl || e.altKey !== needAlt || e.shiftKey !== needShift) {
    return false;
  }

  const targetKey = parts[parts.length - 1];
  const pressed = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return pressed === targetKey;
}

function MarqueeText({ text, className }: { text: string; className: string }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [overflow, setOverflow] = useState<{ active: boolean; duration: number }>({
    active: false,
    duration: 9,
  });

  useEffect(() => {
    const viewport = viewportRef.current;
    const measure = measureRef.current;
    if (!viewport || !measure) return;

    const check = () => {
      const boxW = viewport.clientWidth;
      const textW = Math.ceil(measure.getBoundingClientRect().width);
      const active = boxW > 30 && textW > boxW + 2;
      const duration = Math.max(7, Math.min(24, Number(((textW + 32) / 34).toFixed(1))));
      setOverflow((prev) =>
        prev.active === active && Math.abs(prev.duration - duration) < 0.2
          ? prev
          : { active, duration }
      );
    };

    check();
    const ro = new ResizeObserver(check);
    ro.observe(viewport);
    ro.observe(measure);
    return () => ro.disconnect();
  }, [text]);

  return (
    <div
      ref={viewportRef}
      className={`relative overflow-hidden whitespace-nowrap flex-1 min-w-0 ${
        overflow.active ? 'orbe-marquee-mask' : ''
      }`}
    >
      <span
        ref={measureRef}
        aria-hidden={overflow.active}
        className={`inline-block whitespace-nowrap ${className} ${
          overflow.active ? 'invisible pointer-events-none' : ''
        }`}
      >
        {text}
      </span>

      {overflow.active && (
        <div
          key={text}
          className="absolute inset-y-0 left-0 inline-flex items-center whitespace-nowrap animate-orbe-marquee"
          style={{ '--marquee-duration': `${overflow.duration}s` } as React.CSSProperties}
        >
          <span className={`inline-block whitespace-nowrap pr-8 ${className}`}>{text}</span>
          <span aria-hidden="true" className={`inline-block whitespace-nowrap pr-8 ${className}`}>
            {text}
          </span>
        </div>
      )}
    </div>
  );
}

function SettingsWindowRoot({ initialCategory }: { initialCategory?: SettingsCategory }) {
  const bridge = useMemo(() => getBridge(), []);
  const [appState, setAppState] = useState<AppStateSnapshot | null>(null);

  useEffect(() => {
    let mounted = true;
    bridge.getState().then((s) => {
      if (mounted) setAppState(s);
    });
    const unsub = bridge.onStateChange((next) => {
      setAppState(next);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [bridge]);

  if (!appState) {
    return <div className="w-full h-full bg-[#060A08]" />;
  }

  return (
    <SettingsCenter
      bridge={bridge}
      appState={appState}
      initialCategory={initialCategory}
      mode="window"
    />
  );
}

export default function App() {
  const bridge = useMemo(() => getBridge(), []);
  const windowParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return { windowMode: null as string | null, section: undefined as SettingsCategory | undefined };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      windowMode: params.get('window'),
      section: (params.get('section') as SettingsCategory | null) || undefined,
    };
  }, []);

  const [webAuthReady, setWebAuthReady] = useState(bridge.isElectron);
  const [webUser, setWebUser] = useState<User | null>(null);

  useEffect(() => {
    if (bridge.isElectron) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      setWebUser(user);
      setWebAuthReady(true);
    });
    return unsub;
  }, [bridge.isElectron]);

  if (windowParams.windowMode === 'login') {
    return <LoginWindow bridge={bridge} mode="electron-window" />;
  }

  if (windowParams.windowMode === 'settings') {
    return <SettingsWindowRoot initialCategory={windowParams.section} />;
  }

  if (!bridge.isElectron) {
    if (!webAuthReady) {
      return (
        <div className="w-full h-full min-h-screen flex items-center justify-center bg-neutral-950 text-[#F2FAF6]">
          <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
        </div>
      );
    }
    if (!webUser) {
      return (
        <LoginWindow
          bridge={bridge}
          mode="web-gate"
          onWebAuthenticated={(user) => {
            setWebUser(user);
            setWebAuthReady(true);
          }}
        />
      );
    }
  }

  return <OrbeIsland />;
}

function OrbeIsland() {
  const bridge = useMemo(() => getBridge(), []);
  const islandRef = useRef<HTMLDivElement | null>(null);
  const pillMeasureRef = useRef<HTMLDivElement | null>(null);
  const panelMeasureRef = useRef<HTMLDivElement | null>(null);
  const leaveTimeoutRef = useRef<number | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isPillHovered, setIsPillHovered] = useState(false);
  const [idleMinimizeReady, setIdleMinimizeReady] = useState(false);
  const isMinimizedRef = useRef(false);
  const [nowClockText, setNowClockText] = useState<string>(() => formatCurrentHHMM());
  const [isMoveMode, setIsMoveMode] = useState(false);
  const [isDraggingPos, setIsDraggingPos] = useState(false);
  const isDraggingPosRef = useRef(false);
  const [pillWidth, setPillWidth] = useState(80);
  const [panelHeight, setPanelHeight] = useState(210);
  const [activeTab, setActiveTab] = useState<MainPanelTab>('media');
  const [isEditingInput, setIsEditingInput] = useState(false);
  const [showPreviewSettings, setShowPreviewSettings] = useState(false);
  const [previewSettingsCategory, setPreviewSettingsCategory] =
    useState<SettingsCategory>('general');

  const [appState, setAppState] = useState<AppStateSnapshot | null>(null);
  const appStateRef = useRef<AppStateSnapshot | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const firebaseUserRef = useRef<User | null>(auth.currentUser);
  const initialCloudSyncUidRef = useRef<string | null>(null);
  const cloudSyncInFlightRef = useRef(false);
  const lastSyncedHashRef = useRef<string | null>(null);
  const cloudPushTimerRef = useRef<number | null>(null);
  const [media, setMedia] = useState<MediaState>({
    available: false,
    playing: false,
    status: 'None',
    title: '',
    artist: '',
    album: '',
    coverDataUrl: null,
    sourceApp: '',
  });
  const [brightness, setBrightness] = useState<BrightnessState>({
    supported: false,
    loading: true,
    method: 'none',
    value: 75,
  });
  const isDraggingBrightnessRef = useRef(false);
  const brightnessSeqRef = useRef(0);
  const latestBrightnessValueRef = useRef(75);
  const lastSentBrightnessRef = useRef<number | null>(null);
  const lastBrightnessSendAtRef = useRef(0);
  const brightnessThrottleRef = useRef<number | null>(null);

  const [volume, setVolume] = useState<VolumeState>({
    supported: false,
    loading: true,
    value: 65,
    muted: false,
  });
  const isDraggingVolumeRef = useRef(false);
  const volumeSeqRef = useRef(0);
  const latestVolumeValueRef = useRef(65);
  const lastSentVolumeRef = useRef<number | null>(null);
  const lastVolumeSendAtRef = useRef(0);
  const volumeThrottleRef = useRef<number | null>(null);

  const [customFocusMin, setCustomFocusMin] = useState<number>(25);
  const [customBreakMin, setCustomBreakMin] = useState<number>(5);
  const [ambientPlaying, setAmbientPlaying] = useState(false);

  // Estado do formulário de lembretes
  const [showReminderForm, setShowReminderForm] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [remText, setRemText] = useState('');
  const [remDate, setRemDate] = useState(() => getTodayISO());
  const [remTime, setRemTime] = useState(() => getDefaultTimeHHMM());
  const [remRepeat, setRemRepeat] = useState<ReminderRepeat>('none');

  // Monitor leve de CPU e RAM (só consulta quando o painel está aberto na aba Mídia)
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);

  // Área de transferência
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  // Notas rápidas com salvamento automático
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [noteTitleDraft, setNoteTitleDraft] = useState('');
  const [noteContentDraft, setNoteContentDraft] = useState('');
  const [noteSaveStatus, setNoteSaveStatus] = useState<'saved' | 'saving'>('saved');
  const noteSaveTimerRef = useRef<number | null>(null);
  const pendingNoteDraftRef = useRef<{
    id: string;
    title: string;
    content: string;
    dirty: boolean;
  }>({
    id: `note_${Date.now()}_init`,
    title: '',
    content: '',
    dirty: false,
  });

  useEffect(() => {
    if (appState?.settings.focusDefaultMinutes) {
      setCustomFocusMin(appState.settings.focusDefaultMinutes);
    }
    if (appState?.settings.focusBreakMinutes) {
      setCustomBreakMin(appState.settings.focusBreakMinutes);
    }
  }, [appState?.settings.focusDefaultMinutes, appState?.settings.focusBreakMinutes]);

  useEffect(() => {
    isDraggingPosRef.current = isDraggingPos;
  }, [isDraggingPos]);

  const refreshBrightness = useCallback(() => {
    const seq = ++brightnessSeqRef.current;
    bridge.getBrightness().then((b) => {
      if (seq === brightnessSeqRef.current && !isDraggingBrightnessRef.current) {
        setBrightness(b);
        latestBrightnessValueRef.current = b.value;
        lastSentBrightnessRef.current = b.value;
      }
    });
  }, [bridge]);

  const refreshVolume = useCallback(() => {
    const seq = ++volumeSeqRef.current;
    bridge.getVolume().then((v) => {
      if (seq === volumeSeqRef.current && !isDraggingVolumeRef.current) {
        setVolume(v);
        latestVolumeValueRef.current = v.value;
        lastSentVolumeRef.current = v.value;
      }
    });
  }, [bridge]);

  // Lê o brilho e volume atuais ao abrir o painel na aba de mídia
  useEffect(() => {
    if (expanded && activeTab === 'media') {
      refreshBrightness();
      refreshVolume();
    }
  }, [expanded, activeTab, refreshBrightness, refreshVolume]);

  useEffect(() => {
    return () => {
      if (brightnessThrottleRef.current !== null) {
        window.clearTimeout(brightnessThrottleRef.current);
      }
      if (volumeThrottleRef.current !== null) {
        window.clearTimeout(volumeThrottleRef.current);
      }
      stopAmbientSound();
    };
  }, []);

  const commitBrightness = useCallback(
    (val: number, seq: number) => {
      lastBrightnessSendAtRef.current = Date.now();
      lastSentBrightnessRef.current = val;
      bridge.setBrightness(val).then((b) => {
        if (!b.supported) {
          setBrightness(b);
          return;
        }
        if (seq === brightnessSeqRef.current && !isDraggingBrightnessRef.current) {
          setBrightness(b);
          latestBrightnessValueRef.current = b.value;
          lastSentBrightnessRef.current = b.value;
        }
      });
    },
    [bridge]
  );

  const handleBrightnessChange = useCallback(
    (nextVal: number) => {
      const seq = ++brightnessSeqRef.current;
      latestBrightnessValueRef.current = nextVal;
      setBrightness((prev) => ({ ...prev, value: nextVal }));

      const elapsed = Date.now() - lastBrightnessSendAtRef.current;
      if (elapsed >= 70) {
        if (brightnessThrottleRef.current !== null) {
          window.clearTimeout(brightnessThrottleRef.current);
          brightnessThrottleRef.current = null;
        }
        commitBrightness(nextVal, seq);
      } else {
        if (brightnessThrottleRef.current !== null) {
          window.clearTimeout(brightnessThrottleRef.current);
        }
        brightnessThrottleRef.current = window.setTimeout(() => {
          brightnessThrottleRef.current = null;
          commitBrightness(latestBrightnessValueRef.current, brightnessSeqRef.current);
        }, 70 - elapsed);
      }
    },
    [commitBrightness]
  );

  const handleBrightnessRelease = useCallback(() => {
    isDraggingBrightnessRef.current = false;
    if (brightnessThrottleRef.current !== null) {
      window.clearTimeout(brightnessThrottleRef.current);
      brightnessThrottleRef.current = null;
    }
    const target = latestBrightnessValueRef.current;
    if (target !== lastSentBrightnessRef.current) {
      commitBrightness(target, ++brightnessSeqRef.current);
    }
  }, [commitBrightness]);

  const commitVolume = useCallback(
    (val: number, seq: number) => {
      lastVolumeSendAtRef.current = Date.now();
      lastSentVolumeRef.current = val;
      bridge.setVolume(val).then((v) => {
        if (!v.supported) {
          setVolume(v);
          return;
        }
        if (seq === volumeSeqRef.current && !isDraggingVolumeRef.current) {
          setVolume(v);
          latestVolumeValueRef.current = v.value;
          lastSentVolumeRef.current = v.value;
        }
      });
    },
    [bridge]
  );

  const handleVolumeChange = useCallback(
    (nextVal: number) => {
      const seq = ++volumeSeqRef.current;
      latestVolumeValueRef.current = nextVal;
      setVolume((prev) => ({
        ...prev,
        value: nextVal,
        muted: nextVal > 0 ? false : prev.muted,
      }));

      const elapsed = Date.now() - lastVolumeSendAtRef.current;
      if (elapsed >= 60) {
        if (volumeThrottleRef.current !== null) {
          window.clearTimeout(volumeThrottleRef.current);
          volumeThrottleRef.current = null;
        }
        commitVolume(nextVal, seq);
      } else {
        if (volumeThrottleRef.current !== null) {
          window.clearTimeout(volumeThrottleRef.current);
        }
        volumeThrottleRef.current = window.setTimeout(() => {
          volumeThrottleRef.current = null;
          commitVolume(latestVolumeValueRef.current, volumeSeqRef.current);
        }, 60 - elapsed);
      }
    },
    [commitVolume]
  );

  const handleVolumeRelease = useCallback(() => {
    isDraggingVolumeRef.current = false;
    if (volumeThrottleRef.current !== null) {
      window.clearTimeout(volumeThrottleRef.current);
      volumeThrottleRef.current = null;
    }
    const target = latestVolumeValueRef.current;
    if (target !== lastSentVolumeRef.current) {
      commitVolume(target, ++volumeSeqRef.current);
    }
  }, [commitVolume]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !volume.muted;
    setVolume((prev) => ({ ...prev, muted: nextMuted }));
    bridge.setVolumeMute(nextMuted).then((v) => {
      setVolume(v);
    });
  }, [bridge, volume.muted]);

  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  const executeImmediateCloudSync = useCallback(async () => {
    const user = firebaseUserRef.current;
    const snap = appStateRef.current;
    if (!user || !snap) return;

    if (cloudPushTimerRef.current !== null) {
      window.clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
    }

    const baseAccount = {
      authenticated: true,
      uid: user.uid,
      displayName: user.displayName ?? null,
      email: user.email ?? null,
      photoURL: user.photoURL ?? null,
      lastSyncedAtMs: snap.account.lastSyncedAtMs,
    };

    await bridge.notifyAuthState({
      ...baseAccount,
      syncStatus: 'syncing',
      syncError: null,
    });

    try {
      const targetHash = serializeSettingsForSync(snap.settings);
      const res = await pushPreferencesToCloud(user, snap.settings);
      if (!res.offline) {
        lastSyncedHashRef.current = targetHash;
      }
      await bridge.notifyAuthState({
        ...baseAccount,
        lastSyncedAtMs: res.syncedAtMs,
        syncStatus: res.offline ? 'offline' : 'synced',
        syncError: null,
      });
    } catch (err) {
      await bridge.notifyAuthState({
        ...baseAccount,
        syncStatus: 'error',
        syncError: err instanceof Error ? err.message : 'Falha ao sincronizar preferências.',
      });
    }
  }, [bridge]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        initialCloudSyncUidRef.current = null;
        lastSyncedHashRef.current = null;
        if (cloudPushTimerRef.current !== null) {
          window.clearTimeout(cloudPushTimerRef.current);
          cloudPushTimerRef.current = null;
        }
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!firebaseUser || !appState) return;
    if (initialCloudSyncUidRef.current === firebaseUser.uid || cloudSyncInFlightRef.current) {
      return;
    }

    if (
      appState.account.authenticated &&
      appState.account.uid === firebaseUser.uid &&
      appState.account.lastSyncedAtMs !== null &&
      appState.account.syncStatus !== 'syncing'
    ) {
      lastSyncedHashRef.current = serializeSettingsForSync(appState.settings);
      initialCloudSyncUidRef.current = firebaseUser.uid;
      return;
    }

    cloudSyncInFlightRef.current = true;
    let cancelled = false;

    const runInitialSync = async () => {
      try {
        const res = await syncProfileAndPreferencesOnLogin(firebaseUser, appState.settings);
        if (cancelled) return;

        if (res.appliedRemoteSettings) {
          lastSyncedHashRef.current = serializeSettingsForSync(res.appliedRemoteSettings);
          await bridge.applyRemoteSettings(res.appliedRemoteSettings);
        } else if (!res.offline) {
          lastSyncedHashRef.current = serializeSettingsForSync(appState.settings);
        }

        initialCloudSyncUidRef.current = firebaseUser.uid;
        await bridge.notifyAuthState({
          authenticated: true,
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName ?? null,
          email: firebaseUser.email ?? null,
          photoURL: firebaseUser.photoURL ?? null,
          lastSyncedAtMs: res.syncedAtMs,
          syncStatus: res.offline ? 'offline' : 'synced',
          syncError: null,
        });
      } catch (err) {
        if (cancelled) return;
        initialCloudSyncUidRef.current = firebaseUser.uid;
        await bridge.notifyAuthState({
          authenticated: true,
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName ?? null,
          email: firebaseUser.email ?? null,
          photoURL: firebaseUser.photoURL ?? null,
          lastSyncedAtMs: appState.account.lastSyncedAtMs,
          syncStatus: 'error',
          syncError: err instanceof Error ? err.message : 'Erro ao sincronizar com a conta.',
        });
      } finally {
        cloudSyncInFlightRef.current = false;
      }
    };

    void runInitialSync();
    return () => {
      cancelled = true;
    };
  }, [appState, bridge, firebaseUser]);

  useEffect(() => {
    if (!firebaseUser || !appState) return;
    if (initialCloudSyncUidRef.current !== firebaseUser.uid) return;

    const currentHash = serializeSettingsForSync(appState.settings);
    if (lastSyncedHashRef.current === currentHash) return;

    if (cloudPushTimerRef.current !== null) {
      window.clearTimeout(cloudPushTimerRef.current);
    }

    const userSnapshot = firebaseUser;
    const settingsSnapshot = appState.settings;
    const prevSyncedAt = appState.account.lastSyncedAtMs;

    cloudPushTimerRef.current = window.setTimeout(async () => {
      cloudPushTimerRef.current = null;
      try {
        const res = await pushPreferencesToCloud(userSnapshot, settingsSnapshot);
        if (!res.offline) {
          lastSyncedHashRef.current = currentHash;
        }
        await bridge.notifyAuthState({
          authenticated: true,
          uid: userSnapshot.uid,
          displayName: userSnapshot.displayName ?? null,
          email: userSnapshot.email ?? null,
          photoURL: userSnapshot.photoURL ?? null,
          lastSyncedAtMs: res.syncedAtMs,
          syncStatus: res.offline ? 'offline' : 'synced',
          syncError: null,
        });
      } catch (err) {
        await bridge.notifyAuthState({
          authenticated: true,
          uid: userSnapshot.uid,
          displayName: userSnapshot.displayName ?? null,
          email: userSnapshot.email ?? null,
          photoURL: userSnapshot.photoURL ?? null,
          lastSyncedAtMs: prevSyncedAt,
          syncStatus: 'error',
          syncError: err instanceof Error ? err.message : 'Erro ao salvar preferências na conta.',
        });
      }
    }, 1500);

    return () => {
      if (cloudPushTimerRef.current !== null) {
        window.clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
    };
  }, [appState, bridge, firebaseUser]);

  // Carregamento inicial e listeners IPC
  useEffect(() => {
    let mounted = true;
    bridge.getState().then((s) => {
      if (mounted) setAppState(s);
    });
    bridge.getMedia().then((m) => {
      if (mounted) setMedia(m);
    });
    refreshBrightness();
    refreshVolume();

    const unsubState = bridge.onStateChange((next) => {
      setAppState(next);
    });
    const unsubMedia = bridge.onMediaUpdate((next) => {
      setMedia(next);
    });
    const unsubNav = bridge.onSettingsNavigate?.((cat) => {
      setPreviewSettingsCategory(cat);
    });
    const unsubCmd = bridge.onCommand((cmd) => {
      if (cmd.type === 'expand') {
        setIsMoveMode(false);
        setExpanded(true);
        setPinned(true);
      } else if (cmd.type === 'collapse') {
        setIsMoveMode(false);
        setExpanded(false);
        setPinned(false);
      } else if (cmd.type === 'start-move-mode') {
        setExpanded(false);
        setPinned(false);
        setIsMoveMode(true);
      } else if (cmd.type === 'open-tab' && cmd.tab) {
        setIsMoveMode(false);
        if (cmd.tab === 'settings') {
          if (!bridge.isElectron) {
            setShowPreviewSettings(true);
          }
          return;
        }
        setActiveTab(cmd.tab);
        setExpanded(true);
        setPinned(true);
      } else if (cmd.type === 'play-sound' && cmd.soundKind) {
        playShortSound(cmd.soundKind, cmd.soundTone);
      } else if (cmd.type === 'sync-now') {
        void executeImmediateCloudSync();
      }
    });

    return () => {
      mounted = false;
      unsubState();
      unsubMedia();
      unsubNav?.();
      unsubCmd();
    };
  }, [bridge, executeImmediateCloudSync, refreshBrightness, refreshVolume]);

  const measureSizes = useCallback(() => {
    const pillEl = pillMeasureRef.current;
    const panelEl = panelMeasureRef.current;
    if (pillEl) {
      const w = Math.ceil(pillEl.offsetWidth) + 28;
      setPillWidth(Math.min(196, Math.max(76, w)));
    }
    if (panelEl) {
      const h = Math.ceil(Math.max(panelEl.offsetHeight, panelEl.scrollHeight)) + 2;
      if (h > 42) {
        setPanelHeight(h);
      }
    }
  }, []);

  // Medição contínua da largura da pílula e da altura real (sem escala) do painel para morphing sem cortes
  useEffect(() => {
    const pillEl = pillMeasureRef.current;
    const panelEl = panelMeasureRef.current;

    measureSizes();
    const ro = new ResizeObserver(measureSizes);
    if (pillEl) ro.observe(pillEl);
    if (panelEl) ro.observe(panelEl);

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(() => {
        if (!cancelled) measureSizes();
      });
    }

    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [measureSizes]);

  const showPcMonitor = appState?.settings.showPcMonitor === true;

  // Atualiza CPU e RAM apenas enquanto o monitor estiver ativado e o painel aberto na aba Mídia
  useEffect(() => {
    if (!showPcMonitor || !expanded || activeTab !== 'media') {
      return;
    }

    let cancelled = false;
    let inFlight = false;

    const pollStats = () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      bridge
        .getSystemStats()
        .then((stats) => {
          if (!cancelled) {
            setSystemStats(stats);
          }
        })
        .finally(() => {
          inFlight = false;
        });
    };

    pollStats();
    const timer = window.setInterval(pollStats, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTab, bridge, expanded, showPcMonitor]);

  // Sincroniza nota selecionada quando o estado salvo carrega sem sobrescrever edição ativa
  useEffect(() => {
    const notes = appState?.notes ?? [];
    if (pendingNoteDraftRef.current.dirty) return;

    if (activeNoteId) {
      const found = notes.find((n) => n.id === activeNoteId);
      if (found) {
        if (found.title !== noteTitleDraft || found.content !== noteContentDraft) {
          setNoteTitleDraft(found.title);
          setNoteContentDraft(found.content);
          pendingNoteDraftRef.current = {
            id: found.id,
            title: found.title,
            content: found.content,
            dirty: false,
          };
        }
        return;
      }
    }

    if (notes.length > 0 && activeNoteId === null && !noteTitleDraft && !noteContentDraft) {
      const first = notes[0];
      setActiveNoteId(first.id);
      setNoteTitleDraft(first.title);
      setNoteContentDraft(first.content);
      pendingNoteDraftRef.current = {
        id: first.id,
        title: first.title,
        content: first.content,
        dirty: false,
      };
    }
  }, [activeNoteId, appState?.notes, noteContentDraft, noteTitleDraft]);

  const flushPendingNoteSave = useCallback(async () => {
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    const pending = pendingNoteDraftRef.current;
    if (!pending.dirty) return;
    pending.dirty = false;
    if (!pending.title.trim() && !pending.content.trim()) {
      setNoteSaveStatus('saved');
      return;
    }
    const savedId = pending.id;
    await bridge.noteSave({
      id: savedId,
      title: pending.title,
      content: pending.content,
    });
    setActiveNoteId((prev) => prev || savedId);
    setNoteSaveStatus('saved');
  }, [bridge]);

  useEffect(() => {
    if (!expanded || activeTab !== 'notes') {
      void flushPendingNoteSave();
    }
  }, [activeTab, expanded, flushPendingNoteSave]);

  useEffect(() => {
    const onUnload = () => {
      void flushPendingNoteSave();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      if (noteSaveTimerRef.current !== null) {
        window.clearTimeout(noteSaveTimerRef.current);
      }
    };
  }, [flushPendingNoteSave]);

  // Reforça a medição ao expandir, trocar de aba, passar o cursor ou alterar mídia
  useEffect(() => {
    const raf = window.requestAnimationFrame(measureSizes);
    return () => window.cancelAnimationFrame(raf);
  }, [
    measureSizes,
    expanded,
    activeTab,
    isPillHovered,
    media.title,
    media.playing,
    media.coverDataUrl,
    brightness.loading,
    brightness.supported,
    volume.loading,
    volume.supported,
    showPcMonitor,
    systemStats?.supported,
    appState?.clipboard.length,
    appState?.notes.length,
    appState?.firingReminderId,
    appState?.focusJustFinished,
  ]);

  // Informa a largura atual da pílula ao processo principal para ajustar hit-testing e alinhamento
  useEffect(() => {
    bridge.setPillWidth(pillWidth);
  }, [bridge, pillWidth]);

  // Sincroniza estado expandido com o processo principal
  useEffect(() => {
    bridge.setExpandedState(expanded);
    if (expanded) {
      setIsPillHovered(false);
    }
  }, [bridge, expanded]);

  // Hit-testing transparente no Electron para repassar cliques fora da ilha
  useEffect(() => {
    if (!bridge.isElectron) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingPosRef.current) return;
      const el = islandRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const padX = isMinimizedRef.current ? 10 : 0;
      const padY = isMinimizedRef.current ? 12 : 0;
      const inside =
        e.clientX >= rect.left - padX &&
        e.clientX <= rect.right + padX &&
        e.clientY >= rect.top - padY &&
        e.clientY <= rect.bottom + padY;
      bridge.setMouseIgnore(!inside);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [bridge]);

  // Esc para fechar quando expandida ou alternar na pré-visualização
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !bridge.isElectron &&
        appState?.settings.globalShortcut &&
        matchesAccelerator(e, appState.settings.globalShortcut)
      ) {
        e.preventDefault();
        if (expanded) {
          setExpanded(false);
          setPinned(false);
        } else {
          setExpanded(true);
          setPinned(true);
        }
        return;
      }

      if (e.key === 'Escape') {
        if (showPreviewSettings) {
          setShowPreviewSettings(false);
          return;
        }
        if (isMoveMode) {
          setIsMoveMode(false);
          return;
        }
        if (expanded) {
          setExpanded(false);
          setPinned(false);
          setIsEditingInput(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    appState?.settings.globalShortcut,
    bridge,
    expanded,
    isMoveMode,
    showPreviewSettings,
  ]);

  const clearLeaveTimer = useCallback(() => {
    if (leaveTimeoutRef.current !== null) {
      window.clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
  }, []);

  const handleMouseEnter = useCallback(() => {
    clearLeaveTimer();
    bridge.setMouseIgnore(false);
    if (!expanded) {
      setIsPillHovered(true);
    }
    if (appState?.settings.autoExpandOnHover === true && !expanded && !isMoveMode) {
      setExpanded(true);
    }
  }, [appState?.settings.autoExpandOnHover, bridge, clearLeaveTimer, expanded, isMoveMode]);

  const handleMouseLeave = useCallback(() => {
    if (isDraggingPosRef.current) return;
    clearLeaveTimer();
    if (!expanded) {
      leaveTimeoutRef.current = window.setTimeout(() => {
        setIsPillHovered(false);
        bridge.setMouseIgnore(true);
      }, 180);
      return;
    }
    setIsPillHovered(false);
    if (pinned || isEditingInput || appState?.settings.autoExpandOnHover !== true) {
      bridge.setMouseIgnore(true);
      return;
    }
    leaveTimeoutRef.current = window.setTimeout(() => {
      setExpanded(false);
      bridge.setMouseIgnore(true);
    }, 180);
  }, [
    appState?.settings.autoExpandOnHover,
    bridge,
    clearLeaveTimer,
    expanded,
    isEditingInput,
    pinned,
  ]);

  const handlePillClick = () => {
    clearLeaveTimer();
    if (isMoveMode) return;
    if (!expanded) {
      setIsPillHovered(false);
      setExpanded(true);
      setPinned(true);
    }
  };

  const handleCollapse = () => {
    clearLeaveTimer();
    setPinned(false);
    setExpanded(false);
    setIsEditingInput(false);
    setIsPillHovered(false);
    bridge.setMouseIgnore(true);
  };

  const resolveBaseAnchorX = useCallback(
    (pos: AppStateSnapshot['settings']['position']): PositionAnchorX => {
      if (pos.mode === 'preset') {
        if (pos.preset.endsWith('-left')) return 'left';
        if (pos.preset.endsWith('-right')) return 'right';
        return 'center';
      }
      return pos.anchorX ?? 'custom';
    },
    []
  );

  const straightAxisLock = appState?.settings.straightAxisLock ?? true;

  const startWindowDrag = useCallback(
    (e: React.PointerEvent, exitMoveModeOnEnd = false) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startScreenX = e.screenX;
      const startScreenY = e.screenY;
      const baseX = appState?.layout.resolvedX ?? appState?.settings.position.x ?? 0;
      const baseY = appState?.layout.resolvedY ?? appState?.settings.position.y ?? 0;
      const maxX = appState?.layout.maxX ?? 2000;
      const maxY = appState?.layout.maxY ?? 2000;
      const baseAnchorX: PositionAnchorX = appState
        ? resolveBaseAnchorX(appState.settings.position)
        : 'center';

      let latestX = baseX;
      let latestY = baseY;
      let latestAnchorX: PositionAnchorX = baseAnchorX;
      let lockedAxis: 'vertical' | 'horizontal' | null = null;
      let rafId: number | null = null;
      let moved = false;

      setIsDraggingPos(true);
      isDraggingPosRef.current = true;
      bridge.setDraggingWindow(true);

      const clampX = (v: number) => Math.min(maxX, Math.max(0, Math.round(v)));
      const clampY = (v: number) => Math.min(maxY, Math.max(0, Math.round(v)));
      const centerX = Math.round(maxX / 2);

      const snapHorizontal = (rawX: number): { x: number; anchorX: PositionAnchorX } => {
        if (Math.abs(rawX - centerX) <= 24) {
          return { x: centerX, anchorX: 'center' };
        }
        if (rawX <= 12) {
          return { x: 0, anchorX: 'left' };
        }
        if (maxX - rawX <= 12) {
          return { x: maxX, anchorX: 'right' };
        }
        return { x: rawX, anchorX: 'custom' };
      };

      const onPointerMove = (ev: PointerEvent) => {
        const dx = ev.screenX - startScreenX;
        const dy = ev.screenY - startScreenY;
        const dist = Math.hypot(dx, dy);
        if (dist > 3) {
          moved = true;
        }

        if (straightAxisLock) {
          if (lockedAxis === null && dist > 6) {
            lockedAxis = Math.abs(dy) >= Math.abs(dx) * 0.65 ? 'vertical' : 'horizontal';
          }

          if (lockedAxis === 'vertical') {
            latestX = baseX;
            latestAnchorX = baseAnchorX;
            latestY = clampY(baseY + dy);
          } else if (lockedAxis === 'horizontal') {
            latestY = baseY;
            const snapped = snapHorizontal(clampX(baseX + dx));
            latestX = snapped.x;
            latestAnchorX = snapped.anchorX;
          } else {
            latestX = baseX;
            latestY = baseY;
            latestAnchorX = baseAnchorX;
          }
        } else {
          latestY = clampY(baseY + dy);
          const snapped = snapHorizontal(clampX(baseX + dx));
          latestX = snapped.x;
          latestAnchorX = snapped.anchorX;
        }

        if (rafId === null) {
          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            bridge.previewManualPosition(latestX, latestY, latestAnchorX);
          });
        }
      };

      const finish = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        setIsDraggingPos(false);
        isDraggingPosRef.current = false;
        bridge.setDraggingWindow(false);

        if (moved) {
          void bridge.commitManualPosition(latestX, latestY, latestAnchorX);
          if (exitMoveModeOnEnd) {
            setIsMoveMode(false);
          }
        } else if (exitMoveModeOnEnd) {
          setIsMoveMode(false);
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [
      appState,
      bridge,
      resolveBaseAnchorX,
      straightAxisLock,
    ]
  );

  const settings = appState?.settings ?? {
    autoExpandOnHover: false,
    autoMinimizeIdle: true,
    hideInFullscreen: true,
    focusDefaultMinutes: 25,
    focusBreakMinutes: 5,
    focusAutoCycle: false,
    soundEnabled: true,
    focusAlertTone: 'chime' as AlertTone,
    reminderAlertTone: 'bell' as AlertTone,
    ambientSound: 'none' as AmbientSoundKind,
    ambientVolume: 35,
    globalShortcut: 'Alt+Space',
    launchAtStartup: false,
    showPcMonitor: false,
    straightAxisLock: true,
    features: {
      media: { visible: true, enabled: true },
      focus: { visible: true, enabled: true },
      reminders: { visible: true, enabled: true },
      clipboard: { visible: true, enabled: true },
      notes: { visible: true },
    },
    position: {
      mode: 'preset' as const,
      preset: 'top-center' as const,
      anchorX: 'center' as const,
      x: 0,
      y: 0,
    },
  };

  useEffect(() => {
    if (!ambientPlaying || settings.ambientSound === 'none') {
      stopAmbientSound();
      if (settings.ambientSound === 'none' && ambientPlaying) {
        setAmbientPlaying(false);
      }
      return;
    }
    startAmbientSound(settings.ambientSound, settings.ambientVolume);
  }, [ambientPlaying, settings.ambientSound, settings.ambientVolume]);

  useEffect(() => {
    if (ambientPlaying) {
      setWebAmbientVolume(settings.ambientVolume);
    }
  }, [ambientPlaying, settings.ambientVolume]);

  const layout = appState?.layout ?? {
    verticalAnchor: 'top' as const,
    horizontalAnchor: 'center' as const,
    resolvedX: 0,
    resolvedY: 0,
    maxX: 900,
    maxY: 600,
  };

  const focus = appState?.focus ?? {
    status: 'idle' as const,
    phase: 'focus' as const,
    completedCycles: 0,
    durationSeconds: 1500,
    remainingSeconds: 1500,
    endTimeMs: null,
    completedAtMs: null,
  };

  const firingReminder = appState?.reminders.find(
    (r) => r.id === appState.firingReminderId
  );

  const visibleTabs = useMemo(() => {
    const list: Array<{
      id: MainPanelTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      indicator:
        | 'none'
        | 'emerald-soft'
        | 'emerald-active'
        | 'emerald-paused'
        | 'amber-alert'
        | 'amber-overdue';
    }> = [];

    if (settings.features.media.visible) {
      list.push({
        id: 'media',
        label: 'Mídia',
        icon: Disc3,
        indicator:
          settings.features.media.enabled && media.playing ? 'emerald-soft' : 'none',
      });
    }
    if (settings.features.focus.visible) {
      list.push({
        id: 'focus',
        label: 'Foco',
        icon: Clock,
        indicator:
          settings.features.focus.enabled && focus.status === 'running'
            ? 'emerald-active'
            : settings.features.focus.enabled && focus.status === 'paused'
            ? 'emerald-paused'
            : 'none',
      });
    }
    if (settings.features.reminders.visible) {
      const hasOverdue = (appState?.reminders ?? []).some(
        (r) => !r.completedAtMs && r.overdue
      );
      list.push({
        id: 'reminders',
        label: 'Lembretes',
        icon: Bell,
        indicator: !settings.features.reminders.enabled
          ? 'none'
          : firingReminder
          ? 'amber-alert'
          : hasOverdue
          ? 'amber-overdue'
          : 'none',
      });
    }
    if (settings.features.clipboard.visible) {
      list.push({
        id: 'clipboard',
        label: 'Copiados',
        icon: ClipboardCopy,
        indicator: 'none',
      });
    }
    if (settings.features.notes.visible) {
      list.push({
        id: 'notes',
        label: 'Notas',
        icon: StickyNote,
        indicator: 'none',
      });
    }
    return list;
  }, [
    appState?.reminders,
    firingReminder,
    focus.status,
    media.playing,
    settings.features.clipboard.visible,
    settings.features.focus.enabled,
    settings.features.focus.visible,
    settings.features.media.enabled,
    settings.features.media.visible,
    settings.features.notes.visible,
    settings.features.reminders.enabled,
    settings.features.reminders.visible,
  ]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [activeTab, visibleTabs]);

  const hasOverdueReminder =
    settings.features.reminders.enabled &&
    (appState?.reminders ?? []).some((r) => !r.completedAtMs && r.overdue);
  const isMediaPlayingState = settings.features.media.enabled && media.playing;
  const isMediaPausedState =
    settings.features.media.enabled && !media.playing && Boolean(media.title);

  const hasActiveUsage =
    expanded ||
    isMoveMode ||
    isDraggingPos ||
    showPreviewSettings ||
    isPillHovered ||
    (settings.features.reminders.enabled && Boolean(firingReminder)) ||
    (settings.features.focus.enabled && (focus.status === 'running' || focus.status === 'paused'));

  useEffect(() => {
    if (!settings.autoMinimizeIdle || hasActiveUsage) {
      setIdleMinimizeReady(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setIdleMinimizeReady(true);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [hasActiveUsage, settings.autoMinimizeIdle]);

  const isMinimized = settings.autoMinimizeIdle && !hasActiveUsage && idleMinimizeReady;

  useEffect(() => {
    isMinimizedRef.current = isMinimized;
  }, [isMinimized]);

  useEffect(() => {
    if (expanded || !isPillHovered) return;
    setNowClockText(formatCurrentHHMM());
    const timer = window.setInterval(() => {
      setNowClockText(formatCurrentHHMM());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [expanded, isPillHovered]);

  const openNewReminderForm = () => {
    setEditingReminderId(null);
    setRemText('');
    setRemDate(getTodayISO());
    setRemTime(getDefaultTimeHHMM());
    setRemRepeat('none');
    setShowReminderForm(true);
  };

  const openEditReminderForm = (r: ReminderItem) => {
    setEditingReminderId(r.id);
    setRemText(r.text);
    setRemDate(r.dateISO);
    setRemTime(r.timeHHMM);
    setRemRepeat(r.repeat);
    setShowReminderForm(true);
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remText.trim()) return;
    await bridge.reminderSave({
      id: editingReminderId ?? undefined,
      text: remText.trim(),
      dateISO: remDate,
      timeHHMM: remTime,
      repeat: remRepeat,
    });
    setShowReminderForm(false);
    setEditingReminderId(null);
    setIsEditingInput(false);
  };

  const handleCopyHistoryItem = async (id: string) => {
    await bridge.clipboardCopy(id);
    setCopiedClipId(id);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedClipId(null);
    }, 1400);
  };

  const scheduleNoteAutoSave = (nextId: string, nextTitle: string, nextContent: string) => {
    pendingNoteDraftRef.current = {
      id: nextId,
      title: nextTitle,
      content: nextContent,
      dirty: true,
    };
    setNoteSaveStatus('saving');
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
    }
    noteSaveTimerRef.current = window.setTimeout(() => {
      noteSaveTimerRef.current = null;
      void flushPendingNoteSave();
    }, 350);
  };

  const handleSelectNote = async (noteId: string) => {
    await flushPendingNoteSave();
    const target = (appState?.notes ?? []).find((n) => n.id === noteId);
    if (!target) return;
    setActiveNoteId(target.id);
    setNoteTitleDraft(target.title);
    setNoteContentDraft(target.content);
    setNoteSaveStatus('saved');
    pendingNoteDraftRef.current = {
      id: target.id,
      title: target.title,
      content: target.content,
      dirty: false,
    };
  };

  const handleCreateNewNote = async () => {
    await flushPendingNoteSave();
    const newId = `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setActiveNoteId(null);
    setNoteTitleDraft('');
    setNoteContentDraft('');
    setNoteSaveStatus('saved');
    pendingNoteDraftRef.current = {
      id: newId,
      title: '',
      content: '',
      dirty: false,
    };
  };

  const handleDeleteActiveNote = async () => {
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    pendingNoteDraftRef.current.dirty = false;
    if (activeNoteId) {
      const updated = await bridge.noteDelete(activeNoteId);
      const next = updated.notes[0] ?? null;
      if (next) {
        setActiveNoteId(next.id);
        setNoteTitleDraft(next.title);
        setNoteContentDraft(next.content);
        pendingNoteDraftRef.current = {
          id: next.id,
          title: next.title,
          content: next.content,
          dirty: false,
        };
      } else {
        setActiveNoteId(null);
        setNoteTitleDraft('');
        setNoteContentDraft('');
        pendingNoteDraftRef.current = {
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: '',
          content: '',
          dirty: false,
        };
      }
    } else {
      setNoteTitleDraft('');
      setNoteContentDraft('');
      pendingNoteDraftRef.current = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: '',
        content: '',
        dirty: false,
      };
    }
    setNoteSaveStatus('saved');
  };

  // Prioridade na pílula fechada: Modo arrastar > Lembrete disparando > tempo do foco > título da música > olhos orgânicos esmeralda
  const renderCollapsedContent = () => {
    if (isMoveMode) {
      return (
        <div className="flex items-center gap-1.5 px-1 text-emerald-100">
          <Move className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] font-medium whitespace-nowrap">Arraste na tela</span>
        </div>
      );
    }

    if (settings.features.reminders.enabled && firingReminder) {
      return (
        <div className="flex items-center gap-2 min-w-0 px-1 max-w-[162px]">
          <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <MarqueeText
            text={firingReminder.text}
            className="text-xs font-medium text-amber-100"
          />
        </div>
      );
    }

    if (
      settings.features.focus.enabled &&
      (focus.status === 'running' || focus.status === 'paused')
    ) {
      const isBreak = focus.phase === 'break';
      return (
        <div className="flex items-center gap-2 px-1">
          {isBreak ? (
            <Coffee className="w-3.5 h-3.5 text-teal-300 shrink-0" />
          ) : (
            <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span
            className={`font-display text-[13px] font-semibold tracking-wide tabular-nums ${
              isBreak ? 'text-teal-100' : 'text-[#F4FBF7]'
            }`}
          >
            {formatMMSS(focus.remainingSeconds)}
          </span>
        </div>
      );
    }

    if (settings.features.media.enabled && media.title) {
      return (
        <div className="flex items-center gap-2 min-w-0 px-0.5 max-w-[164px]">
          {media.coverDataUrl ? (
            <img
              src={media.coverDataUrl}
              alt=""
              className="w-[18px] h-[18px] rounded-[5px] object-cover shrink-0 border border-emerald-300/25 shadow-sm"
            />
          ) : (
            <Disc3
              className={`w-3.5 h-3.5 text-emerald-400 shrink-0 ${
                media.playing ? 'animate-spin' : ''
              }`}
              style={{ animationDuration: '5s' }}
            />
          )}
          <MarqueeText
            text={media.title}
            className="text-xs font-medium text-[#EFFAF4]"
          />
          {media.playing && (
            <span
              aria-hidden="true"
              className="inline-flex items-end gap-[2px] h-3 shrink-0 pr-0.5"
            >
              <span
                className="orbe-eq-bar w-[2px] h-[11px] rounded-full bg-emerald-400"
                style={{ animationDelay: '0ms', animationDuration: '0.72s' }}
              />
              <span
                className="orbe-eq-bar w-[2px] h-[11px] rounded-full bg-emerald-300"
                style={{ animationDelay: '180ms', animationDuration: '0.62s' }}
              />
              <span
                className="orbe-eq-bar w-[2px] h-[11px] rounded-full bg-emerald-400"
                style={{ animationDelay: '90ms', animationDuration: '0.84s' }}
              />
              <span
                className="orbe-eq-bar w-[2px] h-[11px] rounded-full bg-emerald-300/85"
                style={{ animationDelay: '260ms', animationDuration: '0.68s' }}
              />
            </span>
          )}
        </div>
      );
    }

    return (
      <div
        aria-label="Orbe"
        className="relative flex items-center justify-center gap-2.5 px-1.5 py-0.5"
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-4 rounded-full blur-md transition-opacity duration-200 ${
            isPillHovered ? 'bg-emerald-400/30 opacity-100' : 'bg-emerald-400/18 opacity-80'
          }`}
        />
        <span className="relative flex items-center gap-2 shrink-0">
          <span
            className={`relative orbe-eye block w-[6px] h-[13px] rounded-full ${
              isPillHovered ? 'orbe-eye-hovered' : ''
            }`}
          />
          <span
            className={`relative orbe-eye block w-[6px] h-[13px] rounded-full ${
              isPillHovered ? 'orbe-eye-hovered' : ''
            }`}
            style={{ animationDelay: '0.04s' }}
          />
        </span>
        {isPillHovered && (
          <span className="relative font-display text-[12px] font-semibold tracking-wide text-[#ECFDF5] tabular-nums whitespace-nowrap">
            {nowClockText}
          </span>
        )}
      </div>
    );
  };

  const outerVerticalClass =
    layout.verticalAnchor === 'bottom' ? 'items-end pb-5' : 'items-start pt-5';
  const outerHorizontalClass =
    layout.horizontalAnchor === 'left'
      ? 'justify-start pl-6'
      : layout.horizontalAnchor === 'right'
      ? 'justify-end pr-6'
      : 'justify-center';

  const anchorOrigin = `${layout.verticalAnchor} ${layout.horizontalAnchor}`;

  const panelVerticalClass = layout.verticalAnchor === 'bottom' ? 'bottom-0' : 'top-0';
  const panelHorizontalClass =
    layout.horizontalAnchor === 'left'
      ? 'left-0'
      : layout.horizontalAnchor === 'right'
      ? 'right-0'
      : 'left-1/2';

  const panelTransform =
    layout.horizontalAnchor === 'center'
      ? expanded
        ? 'translateX(-50%) scale(1)'
        : 'translateX(-50%) scale(0.92)'
      : expanded
      ? 'scale(1)'
      : 'scale(0.92)';

  return (
    <div
      onMouseDown={(e) => {
        if (!bridge.isElectron && expanded && e.target === e.currentTarget) {
          handleCollapse();
        }
      }}
      className={`w-full h-full flex ${outerVerticalClass} ${outerHorizontalClass} ${
        bridge.isElectron ? '' : 'min-h-screen bg-neutral-950'
      }`}
    >
      <div
        ref={islandRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={!expanded ? handlePillClick : undefined}
        onPointerDown={!expanded && isMoveMode ? (e) => startWindowDrag(e, true) : undefined}
        style={{
          width: expanded ? 424 : isMinimized ? 58 : pillWidth,
          height: expanded ? panelHeight : isMinimized ? 11 : 34,
          borderRadius: expanded ? 28 : isMinimized ? 6 : 17,
          transformOrigin: anchorOrigin,
          transform: expanded
            ? 'scale(1)'
            : isMinimized
            ? `translateY(${layout.verticalAnchor === 'bottom' ? 4 : -4}px)`
            : isPillHovered
            ? 'scale(1.04)'
            : 'scale(1)',
        }}
        className={`relative text-[#F2FAF6] border backdrop-blur-2xl overflow-hidden ${
          expanded
            ? 'ilhinha-shell-open orbe-shell-surface'
            : `ilhinha-shell-closed ${
                isMoveMode
                  ? isDraggingPos
                    ? 'cursor-grabbing orbe-shell-closed-hovered border-emerald-300/60'
                    : 'cursor-grab orbe-shell-closed-hovered border-emerald-400/50'
                  : `cursor-pointer ${
                      isPillHovered
                        ? 'orbe-shell-closed-hovered'
                        : isMinimized && isMediaPlayingState
                        ? 'orbe-shell-closed-surface !border-emerald-400/45 !shadow-[0_0_12px_rgba(16,185,129,0.26)]'
                        : isMinimized && hasOverdueReminder
                        ? 'orbe-shell-closed-surface !border-amber-400/40 !shadow-[0_0_10px_rgba(251,191,36,0.2)]'
                        : isMinimized && isMediaPausedState
                        ? 'orbe-shell-closed-surface !border-emerald-400/24'
                        : 'orbe-shell-closed-surface'
                    }`
              }`
        }`}
      >
        {/* Camada 1: Pílula recolhida ou filete minimizado na borda */}
        <div
          aria-hidden={expanded}
          style={{
            opacity: expanded || isMinimized ? 0 : 1,
            transform: expanded
              ? 'scale(0.86)'
              : isMinimized
              ? 'scale(0.75)'
              : 'scale(1)',
            filter: expanded ? 'blur(3px)' : 'blur(0px)',
            transition: expanded
              ? 'opacity 90ms ease, transform 120ms ease, filter 90ms ease'
              : isMinimized
              ? 'opacity 140ms ease, transform 180ms ease'
              : 'opacity 180ms ease 60ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1) 40ms, filter 180ms ease 40ms',
          }}
          className={`absolute inset-0 flex items-center justify-center px-3.5 ${
            expanded || isMinimized ? 'pointer-events-none' : ''
          }`}
        >
          <div
            ref={pillMeasureRef}
            className="inline-flex items-center justify-center shrink-0 max-w-[164px]"
          >
            {renderCollapsedContent()}
          </div>
        </div>

        {/* Filete discreto na borda com indicação colorida de estado */}
        <div
          aria-hidden={!isMinimized || expanded}
          style={{
            opacity: !expanded && isMinimized ? 1 : 0,
            transition: !expanded && isMinimized ? 'opacity 180ms ease 60ms' : 'opacity 90ms ease',
          }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5"
        >
          {isMediaPlayingState ? (
            <>
              <span className="inline-flex items-end gap-[2.5px] h-[6px]">
                <span
                  className="orbe-eq-bar w-[2.5px] h-[6px] rounded-full bg-emerald-400"
                  style={{ animationDelay: '0ms', animationDuration: '0.68s' }}
                />
                <span
                  className="orbe-eq-bar w-[2.5px] h-[6px] rounded-full bg-teal-300"
                  style={{ animationDelay: '160ms', animationDuration: '0.56s' }}
                />
                <span
                  className="orbe-eq-bar w-[2.5px] h-[6px] rounded-full bg-emerald-300"
                  style={{ animationDelay: '80ms', animationDuration: '0.78s' }}
                />
                <span
                  className="orbe-eq-bar w-[2.5px] h-[6px] rounded-full bg-teal-300"
                  style={{ animationDelay: '220ms', animationDuration: '0.62s' }}
                />
                <span
                  className="orbe-eq-bar w-[2.5px] h-[6px] rounded-full bg-emerald-400"
                  style={{ animationDelay: '120ms', animationDuration: '0.72s' }}
                />
              </span>
              {hasOverdueReminder && (
                <span className="w-[3.5px] h-[3.5px] rounded-full bg-amber-400 animate-pulse shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
              )}
            </>
          ) : hasOverdueReminder ? (
            <>
              <span className="w-5 h-[2.5px] rounded-full bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(251,191,36,0.75)]" />
              {isMediaPausedState && (
                <span className="w-[3.5px] h-[3.5px] rounded-full bg-emerald-400/80" />
              )}
            </>
          ) : isMediaPausedState ? (
            <span className="inline-flex items-center gap-1">
              <span className="w-4 h-[2.5px] rounded-full bg-emerald-400/70 shadow-[0_0_6px_rgba(52,211,153,0.35)]" />
              <span className="w-[3px] h-[3px] rounded-full bg-emerald-200/70" />
            </span>
          ) : (
            <span className="w-5 h-[2px] rounded-full bg-[#6F877B]/65" />
          )}
        </div>

        {/* Camada 2: Painel expandido em largura fixa ancorada para evitar recortes durante o morphing */}
        <div
          ref={panelMeasureRef}
          aria-hidden={!expanded}
          inert={!expanded}
          style={{
            opacity: expanded ? 1 : 0,
            transform: panelTransform,
            filter: expanded ? 'blur(0px)' : 'blur(4px)',
            transformOrigin: anchorOrigin,
            transition: expanded
              ? 'opacity 210ms ease 75ms, transform 270ms cubic-bezier(0.32, 1.22, 0.62, 1) 50ms, filter 210ms ease 65ms'
              : 'opacity 110ms ease, transform 160ms cubic-bezier(0.4, 0, 1, 1), filter 110ms ease',
          }}
          className={`absolute ${panelVerticalClass} ${panelHorizontalClass} w-[424px] p-4 ${
            expanded ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="flex flex-col gap-3">
            {/* Cabeçalho de navegação */}
            <div className="flex items-center justify-between gap-2">
              {visibleTabs.length === 0 ? (
                <div className="flex items-center gap-2 px-1">
                  <Settings className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="font-display text-sm font-semibold text-[#E2F3EA]">
                    Orbe
                  </span>
                </div>
              ) : (
                <div
                  role="tablist"
                  aria-label="Guias da Orbe"
                  className="inline-flex items-center gap-1 bg-[#0B1410]/90 border border-emerald-300/12 p-1 rounded-full"
                >
                  {visibleTabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={tab.label}
                        title={tab.label}
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center justify-center rounded-full py-1.5 transition-all duration-200 cursor-pointer shrink-0 ${
                          isActive
                            ? 'px-3 bg-[#162A21]/90 backdrop-blur-md border border-emerald-400/38 text-[#ECFDF5] shadow-[inset_0_1px_0_rgba(167,243,208,0.16),0_2px_10px_rgba(16,185,129,0.14)]'
                            : 'px-2.5 border border-transparent text-[#859F92] hover:text-[#ECFDF5] hover:bg-emerald-300/[0.06]'
                        }`}
                      >
                        <span className="relative inline-flex items-center justify-center shrink-0">
                          <Icon
                            className={`w-3.5 h-3.5 transition-colors duration-200 ${
                              isActive ? 'text-emerald-300' : ''
                            }`}
                          />
                          {tab.indicator !== 'none' && (
                            <span
                              aria-hidden="true"
                              className={`absolute -top-0.5 -right-1 w-[5px] h-[5px] rounded-full ring-[1.5px] ${
                                isActive ? 'ring-[#162A21]' : 'ring-[#0B1410]'
                              } ${
                                tab.indicator === 'amber-alert'
                                  ? 'bg-amber-400 animate-pulse shadow-[0_0_6px_rgba(251,191,36,0.9)]'
                                  : tab.indicator === 'amber-overdue'
                                  ? 'bg-amber-400 shadow-[0_0_5px_rgba(251,191,36,0.7)]'
                                  : tab.indicator === 'emerald-active'
                                  ? 'bg-emerald-400 animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                                  : tab.indicator === 'emerald-paused'
                                  ? 'bg-emerald-400/75'
                                  : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
                              }`}
                            />
                          )}
                        </span>
                        <span
                          className={`grid transition-[grid-template-columns,opacity,margin] duration-200 ease-out ${
                            isActive
                              ? 'grid-cols-[1fr] opacity-100 ml-1.5'
                              : 'grid-cols-[0fr] opacity-0 ml-0'
                          }`}
                        >
                          <span className="overflow-hidden whitespace-nowrap text-[11px] font-semibold tracking-tight">
                            {tab.label}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleCollapse}
                title="Recolher ilha"
                aria-label="Recolher ilha"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#8FA69A] hover:text-[#F2FAF6] hover:bg-emerald-400/12 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {visibleTabs.length === 0 && (
              <div className="py-5 px-3 rounded-[18px] bg-[#101C16]/80 border border-emerald-300/10 flex flex-col items-center gap-3 text-center">
                <p className="text-xs text-[#9BB3A6] leading-relaxed">
                  Todas as guias da Orbe estão ocultas nas Configurações.
                </p>
                <button
                  type="button"
                  onClick={() => void bridge.openSettings('interface')}
                  className="px-3.5 py-1.5 rounded-full bg-emerald-400 text-[#03170F] hover:bg-emerald-300 text-xs font-semibold cursor-pointer transition-colors"
                >
                  Abrir Configurações
                </button>
              </div>
            )}

            {/* Banner de lembrete disparando */}
            {firingReminder && (
              <div className="p-3 rounded-[18px] bg-amber-500/12 border border-amber-400/28 flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <Bell className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-amber-50 break-words">
                      {firingReminder.text}
                    </div>
                    <div className="text-[11px] text-amber-200/75 tabular-nums mt-0.5">
                      {firingReminder.timeHHMM} · Lembrete agora
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => bridge.reminderSnooze(firingReminder.id, 10)}
                    className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/18 text-[11px] font-medium text-amber-50 cursor-pointer transition-colors"
                  >
                    Adiar 10 min
                  </button>
                  <button
                    type="button"
                    onClick={() => bridge.reminderComplete(firingReminder.id)}
                    className="px-3 py-1 rounded-full bg-amber-400 text-[#1F1202] hover:bg-amber-300 text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Feito
                  </button>
                </div>
              </div>
            )}

            {/* Seção Mídia + Brilho */}
            {visibleTabs.length > 0 && activeTab === 'media' && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-3 p-2.5 rounded-[18px] bg-[#101C16]/85 border border-emerald-300/10">
                  <div className="w-12 h-12 rounded-[12px] bg-[#16271F] border border-emerald-300/12 flex items-center justify-center overflow-hidden shrink-0">
                    {settings.features.media.enabled && media.coverDataUrl ? (
                      <img
                        src={media.coverDataUrl}
                        alt={media.title || 'Capa da mídia'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-5 h-5 text-emerald-400/55" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="font-display text-[15px] font-semibold tracking-[-0.01em] text-[#F4FBF7] truncate">
                      {!settings.features.media.enabled
                        ? 'Monitoramento pausado'
                        : media.title || 'Nada tocando'}
                    </div>
                    <div className="text-xs text-[#8FA69A] truncate mt-0.5">
                      {!settings.features.media.enabled
                        ? 'Reative em Configurações · Interface'
                        : media.title
                        ? media.artist || media.sourceApp || 'Reprodução do Windows'
                        : media.error || 'Abra Spotify, navegador ou outro player'}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => bridge.mediaAction('previous')}
                      disabled={!media.title}
                      aria-label="Faixa anterior"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#C5DDD1] hover:text-white hover:bg-emerald-400/14 disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => bridge.mediaAction('playpause')}
                      disabled={!media.title}
                      aria-label={media.playing ? 'Pausar' : 'Reproduzir'}
                      className="w-8 h-8 rounded-full flex items-center justify-center bg-emerald-400 text-[#03170F] hover:bg-emerald-300 shadow-[0_3px_12px_rgba(16,185,129,0.3)] disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
                    >
                      {media.playing ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => bridge.mediaAction('next')}
                      disabled={!media.title}
                      aria-label="Próxima faixa"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#C5DDD1] hover:text-white hover:bg-emerald-400/14 disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Brilho da tela (WMI / DDC-CI) */}
                {brightness.supported ? (
                  <div className="px-3.5 py-2.5 rounded-[18px] bg-[#101C16]/75 border border-emerald-300/10">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#D5E7DD]">
                        <Sun className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Brilho</span>
                      </div>
                      <span className="font-display text-xs font-semibold tabular-nums text-emerald-300">
                        {brightness.value}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={brightness.value}
                      style={{ '--slider-pct': `${brightness.value}%` } as React.CSSProperties}
                      onPointerDown={() => {
                        isDraggingBrightnessRef.current = true;
                      }}
                      onTouchStart={() => {
                        isDraggingBrightnessRef.current = true;
                      }}
                      onChange={(e) => handleBrightnessChange(Number(e.target.value))}
                      onPointerUp={handleBrightnessRelease}
                      onPointerCancel={handleBrightnessRelease}
                      onTouchEnd={handleBrightnessRelease}
                      onKeyUp={handleBrightnessRelease}
                      aria-label="Brilho da tela"
                      className="w-full mt-2 orbe-slider"
                    />
                  </div>
                ) : !brightness.loading ? (
                  <div className="px-3.5 py-2 rounded-[18px] bg-[#0F1914]/70 border border-emerald-300/8 flex items-center gap-2">
                    <Sun className="w-3.5 h-3.5 text-emerald-400/55 shrink-0" />
                    <p className="text-[11px] text-[#8CA397] leading-snug">
                      {brightness.reason || 'Seu monitor não aceita controle de brilho por software.'}
                    </p>
                  </div>
                ) : null}

                {/* Volume geral do Windows + Mute rápido */}
                {volume.supported ? (
                  <div className="px-3.5 py-2.5 rounded-[18px] bg-[#101C16]/75 border border-emerald-300/10">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleToggleMute}
                        title={volume.muted ? 'Ativar som do Windows' : 'Silenciar Windows'}
                        aria-label={volume.muted ? 'Ativar som' : 'Silenciar'}
                        className={`flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          volume.muted
                            ? 'text-red-300 hover:text-red-200'
                            : 'text-[#D5E7DD] hover:text-white'
                        }`}
                      >
                        {volume.muted || volume.value === 0 ? (
                          <VolumeX className="w-3.5 h-3.5 text-red-400" />
                        ) : volume.value < 45 ? (
                          <Volume1 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>{volume.muted ? 'Volume (Mudo)' : 'Volume'}</span>
                      </button>
                      <span
                        className={`font-display text-xs font-semibold tabular-nums ${
                          volume.muted ? 'text-red-300/85' : 'text-emerald-300'
                        }`}
                      >
                        {volume.muted ? 'Mudo' : `${volume.value}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={volume.value}
                      style={
                        {
                          '--slider-pct': `${volume.muted ? 0 : volume.value}%`,
                        } as React.CSSProperties
                      }
                      onPointerDown={() => {
                        isDraggingVolumeRef.current = true;
                      }}
                      onTouchStart={() => {
                        isDraggingVolumeRef.current = true;
                      }}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      onPointerUp={handleVolumeRelease}
                      onPointerCancel={handleVolumeRelease}
                      onTouchEnd={handleVolumeRelease}
                      onKeyUp={handleVolumeRelease}
                      aria-label="Volume do Windows"
                      className="w-full mt-2 orbe-slider"
                    />
                  </div>
                ) : !volume.loading ? (
                  <div className="px-3.5 py-2 rounded-[18px] bg-[#0F1914]/70 border border-emerald-300/8 flex items-center gap-2">
                    <VolumeX className="w-3.5 h-3.5 text-emerald-400/55 shrink-0" />
                    <p className="text-[11px] text-[#8CA397] leading-snug">
                      {volume.reason || 'Dispositivo de áudio indisponível.'}
                    </p>
                  </div>
                ) : null}

                {/* Monitor leve do PC (opcional, oculto por padrão; ativo apenas quando o painel está aberto) */}
                {settings.showPcMonitor && systemStats?.supported ? (
                  <div className="px-3.5 py-2.5 rounded-[18px] bg-[#101C16]/75 border border-emerald-300/10 grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#D5E7DD]">
                          <Cpu className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          CPU
                        </span>
                        <span className="font-display text-xs font-semibold tabular-nums text-emerald-300">
                          {systemStats.cpuPercent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-emerald-950/80 border border-emerald-300/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-[width] duration-300"
                          style={{ width: `${systemStats.cpuPercent}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[#849C90] tabular-nums">
                        {systemStats.cpuCores} núcleos lógicos
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5 min-w-0 pl-3 border-l border-emerald-300/10">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#D5E7DD]">
                          <MemoryStick className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          RAM
                        </span>
                        <span className="font-display text-xs font-semibold tabular-nums text-emerald-300">
                          {systemStats.ramPercent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-emerald-950/80 border border-emerald-300/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-teal-400 to-emerald-300 transition-[width] duration-300"
                          style={{ width: `${systemStats.ramPercent}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[#849C90] tabular-nums truncate">
                        {systemStats.ramUsedGb.toFixed(1)} / {systemStats.ramTotalGb.toFixed(1)} GB
                      </span>
                    </div>
                  </div>
                ) : settings.showPcMonitor && systemStats ? (
                  <div className="px-3.5 py-2 rounded-[18px] bg-[#0F1914]/70 border border-emerald-300/8 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] text-[#8CA397]">
                      <Cpu className="w-3.5 h-3.5 text-emerald-400/55 shrink-0" />
                      Monitor de CPU e RAM ativo no app desktop.
                    </span>
                    <span className="text-[10px] text-[#789184] tabular-nums shrink-0">
                      {systemStats.cpuCores} núcleos
                    </span>
                  </div>
                ) : null}
              </div>
            )}

            {/* Seção Foco (Pomodoro Foco ↔ Pausa + Áudio ambiente offline) */}
            {visibleTabs.length > 0 && activeTab === 'focus' && (
              <div className="flex flex-col items-center gap-2.5 py-0.5">
                {!settings.features.focus.enabled && (
                  <div className="w-full px-3 py-2 rounded-[14px] bg-amber-500/10 border border-amber-400/25 flex items-center justify-between gap-2 text-[11px] text-amber-100">
                    <span>Foco em segundo plano desativado.</span>
                    <button
                      type="button"
                      onClick={() => void bridge.openSettings('interface')}
                      className="text-amber-300 hover:text-amber-200 underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Configurar
                    </button>
                  </div>
                )}
                {appState?.focusJustFinished && (
                  <div className="w-full px-3 py-2 rounded-[16px] bg-emerald-500/16 border border-emerald-400/30 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-200">
                      Ciclo de foco concluído!
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => bridge.focusStart(customBreakMin, 'break')}
                        className="px-2.5 py-1 rounded-full bg-[#102019] border border-emerald-400/35 text-emerald-200 hover:bg-emerald-400/20 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap"
                      >
                        Pausa ({customBreakMin}m)
                      </button>
                      <button
                        type="button"
                        onClick={() => bridge.focusDismissFinished()}
                        className="px-2.5 py-1 rounded-full bg-emerald-400 text-[#03170F] hover:bg-emerald-300 text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        Ok
                      </button>
                    </div>
                  </div>
                )}

                {/* Fase Foco / Pausa + Ciclos + Ciclo automático */}
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 bg-[#0B1410]/90 border border-emerald-300/12 p-0.5 rounded-full">
                    <button
                      type="button"
                      disabled={focus.status !== 'idle'}
                      onClick={() => bridge.focusReset('focus')}
                      className={`px-2.5 py-1 rounded-full text-[11px] transition-colors whitespace-nowrap ${
                        focus.phase === 'focus'
                          ? 'bg-emerald-400/20 text-emerald-200 font-semibold'
                          : 'text-[#8FA69A] hover:text-white'
                      } ${focus.status !== 'idle' ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      Foco
                    </button>
                    <button
                      type="button"
                      disabled={focus.status !== 'idle'}
                      onClick={() => bridge.focusReset('break')}
                      className={`px-2.5 py-1 rounded-full text-[11px] transition-colors whitespace-nowrap ${
                        focus.phase === 'break'
                          ? 'bg-teal-400/22 text-teal-200 font-semibold'
                          : 'text-[#8FA69A] hover:text-white'
                      } ${focus.status !== 'idle' ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      Pausa
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {focus.completedCycles > 0 && (
                      <span className="text-[11px] text-[#8FA69A] tabular-nums whitespace-nowrap">
                        {focus.completedCycles}{' '}
                        {focus.completedCycles === 1 ? 'ciclo' : 'ciclos'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        bridge.updateSettings({ focusAutoCycle: !settings.focusAutoCycle })
                      }
                      title="Alternar automaticamente entre Foco e Pausa"
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        settings.focusAutoCycle
                          ? 'bg-emerald-400/18 text-emerald-200 border border-emerald-400/35'
                          : 'bg-[#0B1410] text-[#8FA69A] border border-emerald-300/10 hover:text-white'
                      }`}
                    >
                      <Repeat className="w-3 h-3" />
                      Ciclo auto
                    </button>
                  </div>
                </div>

                <div
                  className={`font-display text-[42px] leading-none font-semibold tracking-tight tabular-nums ${
                    focus.phase === 'break' ? 'text-teal-100' : 'text-[#F4FBF7]'
                  }`}
                >
                  {focus.status === 'idle'
                    ? formatMMSS(
                        (focus.phase === 'break' ? customBreakMin : customFocusMin) * 60
                      )
                    : formatMMSS(focus.remainingSeconds)}
                </div>

                {focus.status !== 'idle' && (
                  <div className="w-full max-w-[260px] h-1.5 rounded-full bg-emerald-950/80 border border-emerald-300/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        focus.phase === 'break'
                          ? 'bg-gradient-to-r from-teal-400 to-emerald-300 shadow-[0_0_10px_rgba(45,212,191,0.45)]'
                          : 'bg-gradient-to-r from-emerald-500 to-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.45)]'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            ((focus.durationSeconds - focus.remainingSeconds) /
                              Math.max(1, focus.durationSeconds)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                )}

                {focus.status === 'idle' && (
                  <div className="flex items-center gap-1.5">
                    {(focus.phase === 'break' ? [5, 10, 15] : [15, 25, 45]).map((preset) => {
                      const activeVal =
                        focus.phase === 'break' ? customBreakMin : customFocusMin;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            if (focus.phase === 'break') {
                              setCustomBreakMin(preset);
                              void bridge.updateSettings({ focusBreakMinutes: preset });
                            } else {
                              setCustomFocusMin(preset);
                              void bridge.updateSettings({ focusDefaultMinutes: preset });
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                            activeVal === preset
                              ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35'
                              : 'bg-[#111E18] text-[#8FA69A] border border-emerald-300/8 hover:text-[#ECFDF5]'
                          }`}
                        >
                          {preset} min
                        </button>
                      );
                    })}
                    <input
                      type="number"
                      min={1}
                      max={focus.phase === 'break' ? 60 : 180}
                      value={focus.phase === 'break' ? customBreakMin : customFocusMin}
                      onFocus={() => setIsEditingInput(true)}
                      onBlur={() => setIsEditingInput(false)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          if (focus.phase === 'break') {
                            const clamped = Math.min(60, Math.max(1, Math.round(v)));
                            setCustomBreakMin(clamped);
                            void bridge.updateSettings({ focusBreakMinutes: clamped });
                          } else {
                            const clamped = Math.min(180, Math.max(1, Math.round(v)));
                            setCustomFocusMin(clamped);
                            void bridge.updateSettings({ focusDefaultMinutes: clamped });
                          }
                        }
                      }}
                      aria-label={
                        focus.phase === 'break' ? 'Minutos de pausa' : 'Minutos de foco'
                      }
                      className="w-14 px-2 py-1 rounded-full bg-[#0A130F] border border-emerald-300/15 text-center text-[11px] font-medium text-[#ECFDF5] tabular-nums focus:outline-none focus:border-emerald-400/60"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2">
                  {focus.status === 'idle' && (
                    <button
                      type="button"
                      disabled={!settings.features.focus.enabled}
                      onClick={() =>
                        bridge.focusStart(
                          focus.phase === 'break' ? customBreakMin : customFocusMin,
                          focus.phase
                        )
                      }
                      className="px-4 py-1.5 rounded-full bg-emerald-400 text-[#03170F] text-xs font-semibold hover:bg-emerald-300 disabled:opacity-40 shadow-[0_3px_12px_rgba(16,185,129,0.28)] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {focus.phase === 'break' ? 'Iniciar pausa' : 'Iniciar'}
                    </button>
                  )}
                  {focus.status === 'running' && (
                    <button
                      type="button"
                      onClick={() => bridge.focusPause()}
                      className="px-4 py-1.5 rounded-full bg-emerald-400 text-[#03170F] text-xs font-semibold hover:bg-emerald-300 shadow-[0_3px_12px_rgba(16,185,129,0.28)] transition-colors cursor-pointer"
                    >
                      Pausar
                    </button>
                  )}
                  {focus.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => bridge.focusResume()}
                      className="px-4 py-1.5 rounded-full bg-emerald-400 text-[#03170F] text-xs font-semibold hover:bg-emerald-300 shadow-[0_3px_12px_rgba(16,185,129,0.28)] transition-colors cursor-pointer"
                    >
                      Continuar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => bridge.focusReset(focus.phase)}
                    className="px-3.5 py-1.5 rounded-full bg-[#122019] border border-emerald-300/12 text-[#CFE3D8] text-xs font-medium hover:bg-[#192D23] hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Zerar
                  </button>
                </div>

                {/* Som ambiente 100% offline */}
                <div className="w-full px-3 py-2 rounded-[16px] bg-[#101C16]/75 border border-emerald-300/10 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#CFE3D8] flex items-center gap-1.5 whitespace-nowrap">
                      <Waves className="w-3.5 h-3.5 text-emerald-400" />
                      Som ambiente
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'none', label: 'Off' },
                          { id: 'rain', label: 'Chuva' },
                          { id: 'brown', label: 'Ruído' },
                          { id: 'binaural', label: 'Calma' },
                        ] as const
                      ).map((item) => {
                        const isSelected =
                          item.id === 'none'
                            ? !ambientPlaying || settings.ambientSound === 'none'
                            : ambientPlaying && settings.ambientSound === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (item.id === 'none') {
                                setAmbientPlaying(false);
                                stopAmbientSound();
                                void bridge.updateSettings({ ambientSound: 'none' });
                              } else if (isSelected) {
                                setAmbientPlaying(false);
                                stopAmbientSound();
                              } else {
                                setAmbientPlaying(true);
                                void bridge.updateSettings({ ambientSound: item.id });
                              }
                            }}
                            className={`px-2 py-0.5 rounded-full text-[10px] transition-colors cursor-pointer whitespace-nowrap border ${
                              isSelected
                                ? 'bg-[#162A21]/90 border-emerald-400/38 text-emerald-100 font-semibold shadow-[inset_0_1px_0_rgba(167,243,208,0.12)]'
                                : 'bg-[#0B1410] text-[#8FA69A] border-emerald-300/10 hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {ambientPlaying && settings.ambientSound !== 'none' && (
                    <div className="flex items-center gap-2">
                      <Volume1 className="w-3 h-3 text-emerald-400/80 shrink-0" />
                      <input
                        type="range"
                        min={5}
                        max={100}
                        value={settings.ambientVolume}
                        style={
                          { '--slider-pct': `${settings.ambientVolume}%` } as React.CSSProperties
                        }
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setWebAmbientVolume(v);
                          void bridge.updateSettings({ ambientVolume: v });
                        }}
                        aria-label="Volume do som ambiente"
                        className="w-full orbe-slider"
                      />
                      <span className="text-[10px] text-emerald-300 tabular-nums w-7 text-right shrink-0">
                        {settings.ambientVolume}%
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Seção Lembretes */}
            {visibleTabs.length > 0 && activeTab === 'reminders' && (
              <div className="flex flex-col gap-2.5">
                {!settings.features.reminders.enabled && (
                  <div className="px-3 py-1.5 rounded-[12px] bg-amber-500/10 border border-amber-400/20 flex items-center justify-between gap-2 text-[11px] text-amber-100">
                    <span>Alertas automáticos pausados nas Configurações.</span>
                    <button
                      type="button"
                      onClick={() => void bridge.openSettings('interface')}
                      className="text-amber-300 hover:text-amber-200 underline cursor-pointer shrink-0"
                    >
                      Ativar
                    </button>
                  </div>
                )}
                {showReminderForm ? (
                  <form
                    onSubmit={handleSaveReminder}
                    className="flex flex-col gap-2 p-3 rounded-[18px] bg-[#101C16]/90 border border-emerald-300/12"
                  >
                    <input
                      type="text"
                      value={remText}
                      onFocus={() => setIsEditingInput(true)}
                      onBlur={() => setIsEditingInput(false)}
                      onChange={(e) => setRemText(e.target.value)}
                      placeholder="O que lembrar?"
                      maxLength={120}
                      autoFocus
                      className="w-full px-2.5 py-1.5 rounded-[12px] bg-[#070D0A]/85 border border-emerald-300/15 text-xs text-[#F2FAF6] placeholder:text-[#7B9286] focus:outline-none focus:border-emerald-400/60"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-[#8FA69A]">Data</span>
                          <button
                            type="button"
                            onClick={() => setRemDate(getTodayISO())}
                            className="text-[10px] text-emerald-300 hover:text-emerald-200 underline cursor-pointer"
                          >
                            Hoje
                          </button>
                        </div>
                        <input
                          type="date"
                          value={remDate}
                          onFocus={() => setIsEditingInput(true)}
                          onBlur={() => setIsEditingInput(false)}
                          onChange={(e) => setRemDate(e.target.value)}
                          className="w-full px-2 py-1 rounded-[12px] bg-[#070D0A]/85 border border-emerald-300/15 text-[11px] text-[#F2FAF6] tabular-nums focus:outline-none focus:border-emerald-400/60 [color-scheme:dark]"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-[#8FA69A]">Horário</span>
                        <input
                          type="time"
                          value={remTime}
                          onFocus={() => setIsEditingInput(true)}
                          onBlur={() => setIsEditingInput(false)}
                          onChange={(e) => setRemTime(e.target.value)}
                          className="w-full px-2 py-1 rounded-[12px] bg-[#070D0A]/85 border border-emerald-300/15 text-[11px] text-[#F2FAF6] tabular-nums focus:outline-none focus:border-emerald-400/60 [color-scheme:dark]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <select
                        value={remRepeat}
                        onFocus={() => setIsEditingInput(true)}
                        onBlur={() => setIsEditingInput(false)}
                        onChange={(e) => setRemRepeat(e.target.value as ReminderRepeat)}
                        aria-label="Repetição"
                        className="px-2.5 py-1 rounded-[12px] bg-[#070D0A]/90 border border-emerald-300/15 text-[11px] text-[#F2FAF6] focus:outline-none focus:border-emerald-400/60 [color-scheme:dark]"
                      >
                        <option value="none">Não repetir</option>
                        <option value="daily">Diário</option>
                        <option value="weekdays">Dias úteis</option>
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShowReminderForm(false);
                            setEditingReminderId(null);
                            setIsEditingInput(false);
                          }}
                          className="px-2.5 py-1 rounded-full bg-white/8 hover:bg-white/14 text-[11px] text-[#CBE0D5] cursor-pointer transition-colors"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={!remText.trim()}
                          className="px-3 py-1 rounded-full bg-emerald-400 text-[#03170F] hover:bg-emerald-300 disabled:opacity-40 text-[11px] font-semibold cursor-pointer transition-colors"
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#8FA69A] tabular-nums">
                      {appState?.reminders.filter((r) => r.completedAtMs === null).length || 0}{' '}
                      pendentes
                    </span>
                    <button
                      type="button"
                      onClick={openNewReminderForm}
                      className="px-3 py-1 rounded-full bg-emerald-400 text-[#03170F] hover:bg-emerald-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-[0_2px_10px_rgba(16,185,129,0.25)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Novo lembrete
                    </button>
                  </div>
                )}

                <div className="max-h-[168px] overflow-y-auto ilhinha-scroll flex flex-col gap-1.5 pr-0.5">
                  {(!appState?.reminders || appState.reminders.length === 0) && !showReminderForm && (
                    <div className="py-5 text-center text-xs text-[#7E968A]">
                      Nenhum lembrete agendado.
                    </div>
                  )}

                  {appState?.reminders
                    .slice()
                    .sort((a, b) => {
                      const aDone = a.completedAtMs !== null ? 1 : 0;
                      const bDone = b.completedAtMs !== null ? 1 : 0;
                      if (aDone !== bDone) return aDone - bDone;
                      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
                      return `${a.dateISO} ${a.timeHHMM}`.localeCompare(
                        `${b.dateISO} ${b.timeHHMM}`
                      );
                    })
                    .map((r) => {
                      const isDone = r.completedAtMs !== null;
                      return (
                        <div
                          key={r.id}
                          className={`px-3 py-2 rounded-[14px] border flex items-center justify-between gap-2 ${
                            r.overdue && !isDone
                              ? 'bg-red-500/10 border-red-400/25'
                              : isDone
                              ? 'bg-[#0C1410]/60 border-emerald-300/[0.05] opacity-55'
                              : 'bg-[#101C16]/80 border-emerald-300/[0.08]'
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <div
                              className={`text-xs font-medium truncate ${
                                isDone ? 'line-through text-[#8FA69A]' : 'text-[#F2FAF6]'
                              }`}
                            >
                              {r.text}
                            </div>
                            <div className="text-[11px] text-[#8FA69A] tabular-nums flex items-center gap-1.5 mt-0.5">
                              <span>
                                {formatDateShort(r.dateISO)} às {r.timeHHMM}
                              </span>
                              {r.repeat !== 'none' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatRepeatLabel(r.repeat)}</span>
                                </>
                              )}
                              {r.overdue && !isDone && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-red-300 font-medium">Atrasado</span>
                                </>
                              )}
                              {r.snoozedUntilMs && !isDone && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-200/85">Adiado</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!isDone && (
                              <button
                                type="button"
                                onClick={() => bridge.reminderComplete(r.id)}
                                title="Marcar como feito"
                                aria-label="Marcar como feito"
                                className="w-6 h-6 rounded-full flex items-center justify-center text-[#9BB4A7] hover:text-emerald-300 hover:bg-emerald-400/12 cursor-pointer transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {r.overdue && !isDone && (
                              <button
                                type="button"
                                onClick={() => bridge.reminderSnooze(r.id, 10)}
                                title="Adiar 10 minutos"
                                className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/18 text-[10px] text-[#EFFAF4] cursor-pointer"
                              >
                                +10m
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditReminderForm(r)}
                              title="Editar lembrete"
                              aria-label="Editar lembrete"
                              className="w-6 h-6 rounded-full flex items-center justify-center text-[#8FA69A] hover:text-white hover:bg-emerald-400/12 cursor-pointer transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => bridge.reminderDelete(r.id)}
                              title="Apagar lembrete"
                              aria-label="Apagar lembrete"
                              className="w-6 h-6 rounded-full flex items-center justify-center text-[#8FA69A] hover:text-red-300 hover:bg-red-400/12 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Seção Área de Transferência */}
            {visibleTabs.length > 0 && activeTab === 'clipboard' && (
              <div className="flex flex-col gap-2.5">
                {!settings.features.clipboard.enabled && (
                  <div className="px-3 py-1.5 rounded-[12px] bg-amber-500/10 border border-amber-400/20 flex items-center justify-between gap-2 text-[11px] text-amber-100">
                    <span>Captura automática pausada.</span>
                    <button
                      type="button"
                      onClick={() => void bridge.openSettings('interface')}
                      className="text-amber-300 hover:text-amber-200 underline cursor-pointer shrink-0"
                    >
                      Retomar
                    </button>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-[#8FA69A] tabular-nums">
                    <ClipboardCopy className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      {(appState?.clipboard.length || 0)} / 25 itens
                      {appState?.clipboard.some((c) => c.pinned)
                        ? ` · ${appState.clipboard.filter((c) => c.pinned).length} fixados`
                        : ''}
                    </span>
                  </div>
                  {(appState?.clipboard.length || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => void bridge.clipboardClear()}
                      className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-emerald-300/12 hover:bg-red-500/18 hover:border-red-400/30 text-[11px] text-[#CBE0D5] hover:text-red-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {appState?.clipboard.some((c) => c.pinned) &&
                      appState?.clipboard.some((c) => !c.pinned)
                        ? 'Limpar soltos'
                        : 'Limpar tudo'}
                    </button>
                  )}
                </div>

                <div className="max-h-[214px] overflow-y-auto ilhinha-scroll flex flex-col gap-1.5 pr-0.5">
                  {(!appState?.clipboard || appState.clipboard.length === 0) && (
                    <div className="py-6 px-3 text-center text-xs text-[#7E968A] leading-relaxed">
                      Copie qualquer texto (Ctrl+C) para guardar aqui automaticamente.
                    </div>
                  )}

                  {(appState?.clipboard ?? []).map((item) => {
                    const isCopied = copiedClipId === item.id;
                    const timeLabel = new Date(item.updatedAtMs).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={item.id}
                        className={`px-3 py-2 rounded-[14px] border flex items-start justify-between gap-2 transition-colors ${
                          item.pinned
                            ? 'bg-emerald-500/[0.08] border-emerald-400/25'
                            : 'bg-[#101C16]/80 border-emerald-300/[0.08] hover:border-emerald-300/20'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleCopyHistoryItem(item.id)}
                          title="Clique para copiar novamente"
                          className="flex-1 min-w-0 text-left cursor-pointer group"
                        >
                          <div className="text-xs text-[#EFFAF4] group-hover:text-emerald-200 line-clamp-2 break-words leading-snug transition-colors">
                            {item.text}
                          </div>
                          <div className="text-[10px] text-[#849C90] tabular-nums flex items-center gap-1.5 mt-1">
                            <span>{timeLabel}</span>
                            {item.pinned && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300/90 font-medium">Fixado</span>
                              </>
                            )}
                            {isCopied && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-300 font-medium flex items-center gap-0.5">
                                  <Check className="w-3 h-3" />
                                  Copiado
                                </span>
                              </>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void bridge.clipboardTogglePin(item.id)}
                            title={item.pinned ? 'Desafixar' : 'Fixar item'}
                            aria-label={item.pinned ? 'Desafixar' : 'Fixar item'}
                            className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                              item.pinned
                                ? 'text-amber-300 bg-amber-400/15 hover:bg-amber-400/25'
                                : 'text-[#8FA69A] hover:text-amber-200 hover:bg-emerald-400/10'
                            }`}
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void bridge.clipboardDelete(item.id)}
                            title="Apagar item"
                            aria-label="Apagar item"
                            className="w-6 h-6 rounded-full flex items-center justify-center text-[#8FA69A] hover:text-red-300 hover:bg-red-400/12 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Seção Notas Rápidas */}
            {visibleTabs.length > 0 && activeTab === 'notes' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-[#8FA69A] tabular-nums">
                    <StickyNote className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      {(appState?.notes.length || 0)} {(appState?.notes.length || 0) === 1 ? 'nota' : 'notas'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={noteSaveStatus === 'saving' ? 'text-amber-200/85' : 'text-emerald-300/85'}>
                      {noteSaveStatus === 'saving' ? 'Salvando...' : 'Salvo'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {(activeNoteId || noteTitleDraft || noteContentDraft) && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteActiveNote()}
                        title="Apagar esta nota"
                        aria-label="Apagar esta nota"
                        className="w-7 h-7 rounded-full bg-white/[0.05] border border-emerald-300/10 flex items-center justify-center text-[#8FA69A] hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCreateNewNote()}
                      className="px-2.5 py-1 rounded-full bg-emerald-400 text-[#03170F] hover:bg-emerald-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-[0_2px_10px_rgba(16,185,129,0.22)] whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nova nota
                    </button>
                  </div>
                </div>

                {(appState?.notes.length || 0) > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto ilhinha-scroll pb-0.5">
                    {(appState?.notes ?? []).map((n) => {
                      const isCurrent = activeNoteId === n.id;
                      const label =
                        n.title.trim() ||
                        n.content.trim().split(/\r?\n/)[0]?.slice(0, 18) ||
                        'Sem título';
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleSelectNote(n.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] max-w-[120px] truncate transition-colors cursor-pointer shrink-0 ${
                            isCurrent
                              ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/40 font-medium'
                              : 'bg-[#0B1410] text-[#8FA69A] border border-emerald-300/10 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col gap-1.5 p-2.5 rounded-[16px] bg-[#101C16]/85 border border-emerald-300/12">
                  <input
                    type="text"
                    value={noteTitleDraft}
                    maxLength={80}
                    onFocus={() => setIsEditingInput(true)}
                    onBlur={() => {
                      setIsEditingInput(false);
                      void flushPendingNoteSave();
                    }}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      const targetId = activeNoteId || pendingNoteDraftRef.current.id;
                      setNoteTitleDraft(nextTitle);
                      scheduleNoteAutoSave(targetId, nextTitle, noteContentDraft);
                    }}
                    placeholder="Título (opcional)"
                    aria-label="Título da nota"
                    className="w-full px-2 py-1 rounded-[10px] bg-[#070D0A]/80 border border-emerald-300/10 text-xs font-medium text-[#F2FAF6] placeholder:text-[#71897D] focus:outline-none focus:border-emerald-400/55"
                  />
                  <textarea
                    rows={5}
                    value={noteContentDraft}
                    maxLength={20000}
                    onFocus={() => setIsEditingInput(true)}
                    onBlur={() => {
                      setIsEditingInput(false);
                      void flushPendingNoteSave();
                    }}
                    onChange={(e) => {
                      const nextContent = e.target.value;
                      const targetId = activeNoteId || pendingNoteDraftRef.current.id;
                      setNoteContentDraft(nextContent);
                      scheduleNoteAutoSave(targetId, noteTitleDraft, nextContent);
                    }}
                    placeholder="Escreva uma anotação rápida..."
                    aria-label="Conteúdo da nota rápida"
                    className="w-full px-2 py-1.5 rounded-[10px] bg-[#070D0A]/80 border border-emerald-300/10 text-xs text-[#E8F5EE] placeholder:text-[#71897D] leading-relaxed resize-none ilhinha-scroll focus:outline-none focus:border-emerald-400/55"
                  />
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {/* Acesso à Central de Configurações independente no modo de pré-visualização web */}
      {!bridge.isElectron && !showPreviewSettings && (
        <button
          type="button"
          onClick={() => setShowPreviewSettings(true)}
          className="fixed bottom-5 right-5 z-30 px-4 py-2.5 rounded-xl bg-[#0D1712] border border-emerald-300/22 hover:border-emerald-300/45 text-xs font-medium text-[#E2F3EA] hover:text-white flex items-center gap-2 shadow-xl transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 text-emerald-400" />
          Central de Configurações
        </button>
      )}

      {!bridge.isElectron && showPreviewSettings && appState && (
        <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-[960px] max-w-[96vw] h-[660px] max-h-[92vh] rounded-2xl border border-emerald-300/20 overflow-hidden shadow-2xl">
            <SettingsCenter
              bridge={bridge}
              appState={appState}
              initialCategory={previewSettingsCategory}
              mode="preview"
              onClosePreview={() => setShowPreviewSettings(false)}
              onStartMovePreview={() => {
                setShowPreviewSettings(false);
                setExpanded(false);
                setPinned(false);
                setIsMoveMode(true);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

