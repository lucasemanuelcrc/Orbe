import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Clock,
  Disc3,
  Move,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  RotateCcw,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { getBridge } from './lib/bridge';
import { playShortSound } from './lib/sound';
import {
  AppStateSnapshot,
  BrightnessState,
  MediaState,
  PanelTab,
  PositionPreset,
  ReminderItem,
  ReminderRepeat,
} from './types/ilhinha';

const POSITION_PRESETS: Array<{ id: PositionPreset; label: string }> = [
  { id: 'top-left', label: 'Topo Esq' },
  { id: 'top-center', label: 'Topo Centro' },
  { id: 'top-right', label: 'Topo Dir' },
  { id: 'bottom-left', label: 'Base Esq' },
  { id: 'bottom-center', label: 'Base Centro' },
  { id: 'bottom-right', label: 'Base Dir' },
];

function formatMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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

export default function App() {
  const bridge = useMemo(() => getBridge(), []);
  const islandRef = useRef<HTMLDivElement | null>(null);
  const pillMeasureRef = useRef<HTMLDivElement | null>(null);
  const panelMeasureRef = useRef<HTMLDivElement | null>(null);
  const leaveTimeoutRef = useRef<number | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isPillHovered, setIsPillHovered] = useState(false);
  const [isMoveMode, setIsMoveMode] = useState(false);
  const [isDraggingPos, setIsDraggingPos] = useState(false);
  const isDraggingPosRef = useRef(false);
  const [pillWidth, setPillWidth] = useState(78);
  const [panelHeight, setPanelHeight] = useState(210);
  const [activeTab, setActiveTab] = useState<PanelTab>('media');
  const [isEditingInput, setIsEditingInput] = useState(false);

  const [appState, setAppState] = useState<AppStateSnapshot | null>(null);
  const [manualXDraft, setManualXDraft] = useState('0');
  const [manualYDraft, setManualYDraft] = useState('0');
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
  const [customFocusMin, setCustomFocusMin] = useState<number>(25);

  // Estado do formulário de lembretes
  const [showReminderForm, setShowReminderForm] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [remText, setRemText] = useState('');
  const [remDate, setRemDate] = useState(() => getTodayISO());
  const [remTime, setRemTime] = useState(() => getDefaultTimeHHMM());
  const [remRepeat, setRemRepeat] = useState<ReminderRepeat>('none');

  useEffect(() => {
    if (appState?.settings.focusDefaultMinutes) {
      setCustomFocusMin(appState.settings.focusDefaultMinutes);
    }
  }, [appState?.settings.focusDefaultMinutes]);

  useEffect(() => {
    if (appState?.layout && !isEditingInput && !isDraggingPos) {
      setManualXDraft(String(appState.layout.resolvedX));
      setManualYDraft(String(appState.layout.resolvedY));
    }
  }, [appState?.layout, isDraggingPos, isEditingInput]);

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

  // Lê o brilho atual ao abrir o painel na aba de mídia
  useEffect(() => {
    if (expanded && activeTab === 'media') {
      refreshBrightness();
    }
  }, [expanded, activeTab, refreshBrightness]);

  useEffect(() => {
    return () => {
      if (brightnessThrottleRef.current !== null) {
        window.clearTimeout(brightnessThrottleRef.current);
      }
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

  // Carregamento inicial e listeners IPC
  useEffect(() => {
    let mounted = true;
    bridge.getState().then((s) => {
      if (mounted) setAppState(s);
    });
    bridge.getMedia().then((m) => {
      if (mounted) setMedia(m);
    });

    const unsubState = bridge.onStateChange((next) => {
      setAppState(next);
    });
    const unsubMedia = bridge.onMediaUpdate((next) => {
      setMedia(next);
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
      } else if (cmd.type === 'open-tab' && cmd.tab) {
        setIsMoveMode(false);
        setActiveTab(cmd.tab);
        setExpanded(true);
        setPinned(true);
      } else if (cmd.type === 'play-sound' && cmd.soundKind) {
        playShortSound(cmd.soundKind);
      }
    });

    return () => {
      mounted = false;
      unsubState();
      unsubMedia();
      unsubCmd();
    };
  }, [bridge]);

  // Medição contínua da largura da pílula e da altura do painel para morphing sem cortes
  useEffect(() => {
    const pillEl = pillMeasureRef.current;
    const panelEl = panelMeasureRef.current;

    const updateSizes = () => {
      if (pillEl) {
        const w = Math.ceil(pillEl.getBoundingClientRect().width) + 28;
        setPillWidth(Math.min(240, Math.max(76, w)));
      }
      if (panelEl) {
        const h = Math.ceil(panelEl.getBoundingClientRect().height);
        if (h > 40) {
          setPanelHeight(h);
        }
      }
    };

    updateSizes();
    const ro = new ResizeObserver(updateSizes);
    if (pillEl) ro.observe(pillEl);
    if (panelEl) ro.observe(panelEl);
    return () => ro.disconnect();
  }, []);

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
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      bridge.setMouseIgnore(!inside);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [bridge]);

  // Esc para fechar quando expandida ou cancelar modo arrastar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isMoveMode) {
          setIsMoveMode(false);
          setExpanded(true);
          setPinned(true);
          setActiveTab('settings');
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
  }, [expanded, isMoveMode]);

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
    setIsPillHovered(false);
    if (pinned || isEditingInput || appState?.settings.autoExpandOnHover !== true) {
      bridge.setMouseIgnore(true);
      return;
    }
    leaveTimeoutRef.current = window.setTimeout(() => {
      setExpanded(false);
      bridge.setMouseIgnore(true);
    }, 180);
  }, [appState?.settings.autoExpandOnHover, bridge, clearLeaveTimer, isEditingInput, pinned]);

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

      let latestX = baseX;
      let latestY = baseY;
      let rafId: number | null = null;
      let moved = false;

      setIsDraggingPos(true);
      isDraggingPosRef.current = true;
      bridge.setDraggingWindow(true);

      const clampX = (v: number) => Math.min(maxX, Math.max(0, Math.round(v)));
      const clampY = (v: number) => Math.min(maxY, Math.max(0, Math.round(v)));

      const onPointerMove = (ev: PointerEvent) => {
        const dx = ev.screenX - startScreenX;
        const dy = ev.screenY - startScreenY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          moved = true;
        }
        latestX = clampX(baseX + dx);
        latestY = clampY(baseY + dy);

        if (rafId === null) {
          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            bridge.previewManualPosition(latestX, latestY);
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
          void bridge.commitManualPosition(latestX, latestY);
          if (exitMoveModeOnEnd) {
            setIsMoveMode(false);
          }
        } else if (exitMoveModeOnEnd) {
          setIsMoveMode(false);
          setExpanded(true);
          setPinned(true);
          setActiveTab('settings');
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [
      appState?.layout.maxX,
      appState?.layout.maxY,
      appState?.layout.resolvedX,
      appState?.layout.resolvedY,
      appState?.settings.position.x,
      appState?.settings.position.y,
      bridge,
    ]
  );

  const settings = appState?.settings ?? {
    autoExpandOnHover: false,
    hideInFullscreen: true,
    focusDefaultMinutes: 25,
    soundEnabled: true,
    position: {
      mode: 'preset' as const,
      preset: 'top-center' as const,
      x: 0,
      y: 0,
    },
  };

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
    durationSeconds: 1500,
    remainingSeconds: 1500,
    endTimeMs: null,
    completedAtMs: null,
  };

  const firingReminder = appState?.reminders.find(
    (r) => r.id === appState.firingReminderId
  );

  const commitDraftCoordinates = (nextXRaw: string, nextYRaw: string) => {
    const parsedX = Number(nextXRaw);
    const parsedY = Number(nextYRaw);
    const x = Number.isFinite(parsedX)
      ? Math.min(layout.maxX, Math.max(0, Math.round(parsedX)))
      : layout.resolvedX;
    const y = Number.isFinite(parsedY)
      ? Math.min(layout.maxY, Math.max(0, Math.round(parsedY)))
      : layout.resolvedY;
    setManualXDraft(String(x));
    setManualYDraft(String(y));
    void bridge.commitManualPosition(x, y);
  };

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

  // Prioridade na pílula fechada: Modo arrastar > Lembrete disparando > tempo do foco > título da música > olhos piscando
  const renderCollapsedContent = () => {
    if (isMoveMode) {
      return (
        <div className="flex items-center gap-1.5 px-1 text-white">
          <Move className="w-3.5 h-3.5 text-white/85 shrink-0" />
          <span className="text-[11px] font-medium whitespace-nowrap">Arraste na tela</span>
        </div>
      );
    }

    if (firingReminder) {
      const needsScroll = firingReminder.text.length > 22;
      return (
        <div className="flex items-center gap-2 min-w-0 px-1 max-w-[205px]">
          <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <div className="overflow-hidden whitespace-nowrap flex-1 min-w-0">
            <span
              className={`inline-block text-xs font-medium text-amber-100 ${
                needsScroll ? 'animate-ilhinha-marquee' : ''
              }`}
              style={
                needsScroll
                  ? ({ '--marquee-offset': '-40%' } as React.CSSProperties)
                  : undefined
              }
            >
              {firingReminder.text}
            </span>
          </div>
        </div>
      );
    }

    if (focus.status === 'running' || focus.status === 'paused') {
      return (
        <div className="flex items-center gap-2 px-1">
          <Clock className="w-3.5 h-3.5 text-white/80 shrink-0" />
          <span className="text-xs font-medium tracking-wide tabular-nums text-white">
            {formatMMSS(focus.remainingSeconds)}
          </span>
        </div>
      );
    }

    if (media.title) {
      const needsScroll = media.title.length > 22;
      return (
        <div className="flex items-center gap-2 min-w-0 px-1 max-w-[195px]">
          <Disc3
            className={`w-3.5 h-3.5 text-white/80 shrink-0 ${
              media.playing ? 'animate-spin' : ''
            }`}
            style={{ animationDuration: '5s' }}
          />
          <div className="overflow-hidden whitespace-nowrap flex-1 min-w-0">
            <span
              className={`inline-block text-xs font-medium text-white/95 ${
                needsScroll ? 'animate-ilhinha-marquee' : ''
              }`}
              style={
                needsScroll
                  ? ({ '--marquee-offset': '-40%' } as React.CSSProperties)
                  : undefined
              }
            >
              {media.title}
            </span>
          </div>
        </div>
      );
    }

    return (
      <div aria-label="Orbe" className="flex items-center justify-center gap-2 px-1.5 py-0.5">
        <span
          className={`orbe-eye block w-[5px] h-[11px] rounded-full transition-colors duration-200 ${
            isPillHovered ? 'bg-white' : 'bg-white/90'
          }`}
        />
        <span
          className={`orbe-eye block w-[5px] h-[11px] rounded-full transition-colors duration-200 ${
            isPillHovered ? 'bg-white' : 'bg-white/90'
          }`}
          style={{ animationDelay: '0.04s' }}
        />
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
        bridge.isElectron
          ? ''
          : 'min-h-screen bg-gradient-to-b from-neutral-900 via-neutral-950 to-black'
      }`}
    >
      <div
        ref={islandRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={!expanded ? handlePillClick : undefined}
        onPointerDown={!expanded && isMoveMode ? (e) => startWindowDrag(e, true) : undefined}
        style={{
          width: expanded ? 396 : pillWidth,
          height: expanded ? panelHeight : 34,
          borderRadius: expanded ? 28 : 17,
          transformOrigin: anchorOrigin,
          transform: !expanded && isPillHovered ? 'scale(1.035)' : 'scale(1)',
        }}
        className={`relative text-white border backdrop-blur-2xl overflow-hidden ${
          expanded
            ? 'ilhinha-shell-open bg-black/92 border-white/14 shadow-[0_24px_60px_rgba(0,0,0,0.75)]'
            : `ilhinha-shell-closed shadow-[0_10px_28px_rgba(0,0,0,0.55)] ${
                isMoveMode
                  ? isDraggingPos
                    ? 'cursor-grabbing bg-black/95 border-white/55'
                    : 'cursor-grab bg-black/95 border-white/45'
                  : `cursor-pointer ${
                      isPillHovered
                        ? 'bg-black/94 border-white/28'
                        : 'bg-black/88 border-white/12'
                    }`
              }`
        }`}
      >
        {/* Camada 1: Pílula recolhida com fade suave */}
        <div
          aria-hidden={expanded}
          style={{
            opacity: expanded ? 0 : 1,
            transform: expanded ? 'scale(0.86)' : 'scale(1)',
            filter: expanded ? 'blur(3px)' : 'blur(0px)',
            transition: expanded
              ? 'opacity 90ms ease, transform 120ms ease, filter 90ms ease'
              : 'opacity 180ms ease 90ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1) 70ms, filter 180ms ease 70ms',
          }}
          className={`absolute inset-0 flex items-center justify-center px-3.5 ${
            expanded ? 'pointer-events-none' : ''
          }`}
        >
          <div ref={pillMeasureRef} className="inline-flex items-center justify-center">
            {renderCollapsedContent()}
          </div>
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
          className={`absolute ${panelVerticalClass} ${panelHorizontalClass} w-[396px] p-4 ${
            expanded ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="flex flex-col gap-3">
            {/* Cabeçalho de navegação */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-white/[0.06] p-1 rounded-full">
                {(
                  [
                    { id: 'media', label: 'Mídia' },
                    { id: 'focus', label: 'Foco' },
                    { id: 'reminders', label: 'Lembretes' },
                    { id: 'settings', label: 'Ajustes' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onPointerDown={(e) => startWindowDrag(e, false)}
                  title="Arrastar posição do Orbe"
                  aria-label="Arrastar posição do Orbe"
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                    isDraggingPos
                      ? 'cursor-grabbing bg-white/20 text-white'
                      : 'cursor-grab text-white/55 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCollapse}
                  title="Recolher ilha"
                  aria-label="Recolher ilha"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Banner de lembrete disparando */}
            {firingReminder && (
              <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <Bell className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-amber-50 break-words">
                      {firingReminder.text}
                    </div>
                    <div className="text-[11px] text-amber-200/70 tabular-nums mt-0.5">
                      {firingReminder.timeHHMM} · Lembrete agora
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => bridge.reminderSnooze(firingReminder.id, 10)}
                    className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/18 text-[11px] font-medium text-white cursor-pointer transition-colors"
                  >
                    Adiar 10 min
                  </button>
                  <button
                    type="button"
                    onClick={() => bridge.reminderComplete(firingReminder.id)}
                    className="px-3 py-1 rounded-full bg-white text-black hover:bg-white/90 text-[11px] font-medium cursor-pointer transition-colors"
                  >
                    Feito
                  </button>
                </div>
              </div>
            )}

            {/* Seção Mídia + Brilho */}
            {activeTab === 'media' && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.05] border border-white/[0.06]">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center overflow-hidden shrink-0">
                    {media.coverDataUrl ? (
                      <img
                        src={media.coverDataUrl}
                        alt={media.title || 'Capa da mídia'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-5 h-5 text-white/45" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {media.title || 'Nada tocando'}
                    </div>
                    <div className="text-xs text-white/55 truncate">
                      {media.title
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
                      className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => bridge.mediaAction('playpause')}
                      disabled={!media.title}
                      aria-label={media.playing ? 'Pausar' : 'Reproduzir'}
                      className="w-8 h-8 rounded-full flex items-center justify-center bg-white text-black hover:bg-white/90 disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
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
                      className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Brilho da tela (WMI / DDC-CI) */}
                {brightness.supported ? (
                  <div className="px-3 py-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-white/75">
                        <Sun className="w-3.5 h-3.5 text-white/70" />
                        <span>Brilho</span>
                      </div>
                      <span className="text-xs tabular-nums text-white/65">
                        {brightness.value}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={brightness.value}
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
                      className="w-full mt-2 ilhinha-slider"
                    />
                  </div>
                ) : !brightness.loading ? (
                  <div className="px-3 py-2 rounded-2xl bg-white/[0.03] border border-white/[0.05] flex items-center gap-2">
                    <Sun className="w-3.5 h-3.5 text-white/40 shrink-0" />
                    <p className="text-[11px] text-white/50 leading-snug">
                      {brightness.reason || 'Seu monitor não aceita controle de brilho por software.'}
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            {/* Seção Foco */}
            {activeTab === 'focus' && (
              <div className="flex flex-col items-center gap-3 py-1">
                {appState?.focusJustFinished && (
                  <div className="w-full px-3 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-200">
                      Ciclo de foco concluído!
                    </span>
                    <button
                      type="button"
                      onClick={() => bridge.focusDismissFinished()}
                      className="px-2.5 py-1 rounded-full bg-emerald-400/20 hover:bg-emerald-400/30 text-[11px] font-medium text-emerald-100 cursor-pointer"
                    >
                      Ok
                    </button>
                  </div>
                )}

                <div className="text-4xl font-semibold tracking-tight tabular-nums text-white">
                  {focus.status === 'idle'
                    ? formatMMSS(customFocusMin * 60)
                    : formatMMSS(focus.remainingSeconds)}
                </div>

                {focus.status !== 'idle' && (
                  <div className="w-full max-w-[260px] h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-white rounded-full transition-all duration-500"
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
                    {[15, 25, 45].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCustomFocusMin(preset)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                          customFocusMin === preset
                            ? 'bg-white/20 text-white'
                            : 'bg-white/[0.06] text-white/60 hover:text-white'
                        }`}
                      >
                        {preset} min
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={customFocusMin}
                      onFocus={() => setIsEditingInput(true)}
                      onBlur={() => setIsEditingInput(false)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          setCustomFocusMin(Math.min(180, Math.max(1, Math.round(v))));
                        }
                      }}
                      aria-label="Minutos de foco"
                      className="w-14 px-2 py-1 rounded-full bg-white/[0.06] border border-white/12 text-center text-[11px] text-white tabular-nums focus:outline-none focus:border-white/35"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  {focus.status === 'idle' && (
                    <button
                      type="button"
                      onClick={() => bridge.focusStart(customFocusMin)}
                      className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90 transition-colors cursor-pointer"
                    >
                      Iniciar
                    </button>
                  )}
                  {focus.status === 'running' && (
                    <button
                      type="button"
                      onClick={() => bridge.focusPause()}
                      className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90 transition-colors cursor-pointer"
                    >
                      Pausar
                    </button>
                  )}
                  {focus.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => bridge.focusResume()}
                      className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90 transition-colors cursor-pointer"
                    >
                      Continuar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => bridge.focusReset()}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 text-white/85 text-xs font-medium hover:bg-white/15 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Zerar
                  </button>
                </div>
              </div>
            )}

            {/* Seção Lembretes */}
            {activeTab === 'reminders' && (
              <div className="flex flex-col gap-2.5">
                {showReminderForm ? (
                  <form
                    onSubmit={handleSaveReminder}
                    className="flex flex-col gap-2 p-2.5 rounded-2xl bg-white/[0.05] border border-white/[0.08]"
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
                      className="w-full px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-white/40"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-white/50">Data</span>
                          <button
                            type="button"
                            onClick={() => setRemDate(getTodayISO())}
                            className="text-[10px] text-white/75 hover:text-white underline cursor-pointer"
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
                          className="w-full px-2 py-1 rounded-xl bg-black/50 border border-white/15 text-[11px] text-white tabular-nums focus:outline-none focus:border-white/40 [color-scheme:dark]"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-white/50">Horário</span>
                        <input
                          type="time"
                          value={remTime}
                          onFocus={() => setIsEditingInput(true)}
                          onBlur={() => setIsEditingInput(false)}
                          onChange={(e) => setRemTime(e.target.value)}
                          className="w-full px-2 py-1 rounded-xl bg-black/50 border border-white/15 text-[11px] text-white tabular-nums focus:outline-none focus:border-white/40 [color-scheme:dark]"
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
                        className="px-2.5 py-1 rounded-xl bg-black/60 border border-white/15 text-[11px] text-white focus:outline-none focus:border-white/40 [color-scheme:dark]"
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
                          className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 text-[11px] text-white/80 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={!remText.trim()}
                          className="px-3 py-1 rounded-full bg-white text-black hover:bg-white/90 disabled:opacity-40 text-[11px] font-medium cursor-pointer"
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-white/60">
                      {appState?.reminders.filter((r) => r.completedAtMs === null).length || 0}{' '}
                      pendentes
                    </span>
                    <button
                      type="button"
                      onClick={openNewReminderForm}
                      className="px-3 py-1 rounded-full bg-white text-black hover:bg-white/90 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Novo lembrete
                    </button>
                  </div>
                )}

                <div className="max-h-[168px] overflow-y-auto ilhinha-scroll flex flex-col gap-1.5 pr-0.5">
                  {(!appState?.reminders || appState.reminders.length === 0) && !showReminderForm && (
                    <div className="py-5 text-center text-xs text-white/45">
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
                          className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                            r.overdue && !isDone
                              ? 'bg-red-500/10 border-red-400/25'
                              : isDone
                              ? 'bg-white/[0.02] border-white/[0.04] opacity-55'
                              : 'bg-white/[0.04] border-white/[0.06]'
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <div
                              className={`text-xs font-medium truncate ${
                                isDone ? 'line-through text-white/60' : 'text-white'
                              }`}
                            >
                              {r.text}
                            </div>
                            <div className="text-[11px] text-white/55 tabular-nums flex items-center gap-1.5 mt-0.5">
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
                                  <span className="text-amber-200/80">Adiado</span>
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
                                className="w-6 h-6 rounded-full flex items-center justify-center text-white/70 hover:text-emerald-300 hover:bg-white/10 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {r.overdue && !isDone && (
                              <button
                                type="button"
                                onClick={() => bridge.reminderSnooze(r.id, 10)}
                                title="Adiar 10 minutos"
                                className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/18 text-[10px] text-white/85 cursor-pointer"
                              >
                                +10m
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditReminderForm(r)}
                              title="Editar lembrete"
                              aria-label="Editar lembrete"
                              className="w-6 h-6 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => bridge.reminderDelete(r.id)}
                              title="Apagar lembrete"
                              aria-label="Apagar lembrete"
                              className="w-6 h-6 rounded-full flex items-center justify-center text-white/60 hover:text-red-300 hover:bg-white/10 cursor-pointer"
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

            {/* Seção Configurações */}
            {activeTab === 'settings' && (
              <div className="flex flex-col gap-2 text-xs">
                <label className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-white/[0.04] cursor-pointer">
                  <span className="text-white/85">Expandir ao passar o mouse</span>
                  <input
                    type="checkbox"
                    checked={settings.autoExpandOnHover}
                    onChange={(e) =>
                      bridge.updateSettings({ autoExpandOnHover: e.target.checked })
                    }
                    className="accent-white w-3.5 h-3.5"
                  />
                </label>

                <label className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-white/[0.04] cursor-pointer">
                  <span className="text-white/85">Esconder em apps em tela cheia</span>
                  <input
                    type="checkbox"
                    checked={settings.hideInFullscreen}
                    onChange={(e) =>
                      bridge.updateSettings({ hideInFullscreen: e.target.checked })
                    }
                    className="accent-white w-3.5 h-3.5"
                  />
                </label>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.04] cursor-pointer">
                    <span className="text-white/85">Som nos alertas</span>
                    <input
                      type="checkbox"
                      checked={settings.soundEnabled}
                      onChange={(e) =>
                        bridge.updateSettings({ soundEnabled: e.target.checked })
                      }
                      className="accent-white w-3.5 h-3.5"
                    />
                  </label>

                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.04]">
                    <span className="text-white/85">Foco (min)</span>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={settings.focusDefaultMinutes}
                      onFocus={() => setIsEditingInput(true)}
                      onBlur={() => setIsEditingInput(false)}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val >= 1 && val <= 180) {
                          bridge.updateSettings({ focusDefaultMinutes: val });
                        }
                      }}
                      aria-label="Foco padrão em minutos"
                      className="w-12 px-1.5 py-0.5 rounded-lg bg-black/50 border border-white/15 text-right text-white tabular-nums focus:outline-none focus:border-white/40"
                    />
                  </div>
                </div>

                {/* Posicionamento da ilha */}
                <div className="p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-white/80">
                      Posição na tela
                    </span>
                    <div className="flex items-center gap-1.5">
                      {settings.position.mode === 'manual' && (
                        <span className="text-[10px] text-white/50">Manual</span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingInput(false);
                          setExpanded(false);
                          setPinned(false);
                          setIsMoveMode(true);
                        }}
                        className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/18 text-[11px] font-medium text-white flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Move className="w-3 h-3" />
                        Arrastar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {POSITION_PRESETS.map((preset) => {
                      const isActive =
                        settings.position.mode === 'preset' &&
                        settings.position.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => bridge.setPositionPreset(preset.id)}
                          className={`py-1 px-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            isActive
                              ? 'bg-white text-black'
                              : 'bg-white/[0.06] text-white/75 hover:bg-white/12 hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <label className="flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-black/40 border border-white/10">
                      <span className="text-[11px] text-white/55">X (px)</span>
                      <input
                        type="number"
                        min={0}
                        max={layout.maxX}
                        value={manualXDraft}
                        onFocus={() => setIsEditingInput(true)}
                        onBlur={() => {
                          setIsEditingInput(false);
                          commitDraftCoordinates(manualXDraft, manualYDraft);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitDraftCoordinates(manualXDraft, manualYDraft);
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setManualXDraft(raw);
                          const val = Number(raw);
                          if (raw !== '' && Number.isFinite(val)) {
                            const clamped = Math.min(
                              layout.maxX,
                              Math.max(0, Math.round(val))
                            );
                            void bridge.commitManualPosition(clamped, layout.resolvedY);
                          }
                        }}
                        aria-label="Posição horizontal X em pixels"
                        className="w-16 bg-transparent text-right text-[11px] text-white tabular-nums focus:outline-none"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-black/40 border border-white/10">
                      <span className="text-[11px] text-white/55">Y (px)</span>
                      <input
                        type="number"
                        min={0}
                        max={layout.maxY}
                        value={manualYDraft}
                        onFocus={() => setIsEditingInput(true)}
                        onBlur={() => {
                          setIsEditingInput(false);
                          commitDraftCoordinates(manualXDraft, manualYDraft);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitDraftCoordinates(manualXDraft, manualYDraft);
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setManualYDraft(raw);
                          const val = Number(raw);
                          if (raw !== '' && Number.isFinite(val)) {
                            const clamped = Math.min(
                              layout.maxY,
                              Math.max(0, Math.round(val))
                            );
                            void bridge.commitManualPosition(layout.resolvedX, clamped);
                          }
                        }}
                        aria-label="Posição vertical Y em pixels"
                        className="w-16 bg-transparent text-right text-[11px] text-white tabular-nums focus:outline-none"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[11px] text-white/45 flex items-center gap-1.5">
                    <Settings className="w-3 h-3" />
                    Salvo localmente
                  </span>
                  <button
                    type="button"
                    onClick={() => bridge.quitApp()}
                    className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-red-500/25 text-white/85 hover:text-red-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    Sair do Orbe
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
