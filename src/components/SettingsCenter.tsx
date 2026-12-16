import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Clock3,
  Keyboard,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Move,
  Palette,
  Power,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { firebaseSignOut } from '../lib/firebase';
import { playShortSound } from '../lib/sound';
import {
  AlertTone,
  AppStateSnapshot,
  IlhinhaAPI,
  PositionAnchorX,
  PositionPreset,
  SettingsCategory,
} from '../types/ilhinha';

type SettingStatus = 'functional' | 'development' | 'unavailable';

const CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'general',
    label: 'Geral',
    description: 'Inicialização no Windows, comportamento de abertura e restauração.',
    icon: Settings,
  },
  {
    id: 'interface',
    label: 'Interface',
    description: 'Escolha o que aparece na Orbe e o que continua rodando em segundo plano.',
    icon: Layers,
  },
  {
    id: 'appearance',
    label: 'Aparência',
    description: 'Identidade visual atual e recursos planejados de temas e estilo.',
    icon: Palette,
  },
  {
    id: 'positioning',
    label: 'Posicionamento',
    description: 'Alinhamento na tela, arrasto guiado e coordenadas manuais.',
    icon: Move,
  },
  {
    id: 'animations',
    label: 'Animações',
    description: 'Comportamento visual de transições e futuras opções de movimento.',
    icon: Sparkles,
  },
  {
    id: 'notifications',
    label: 'Notificações',
    description: 'Preferências globais de som e toques para foco e lembretes.',
    icon: Bell,
  },
  {
    id: 'shortcuts',
    label: 'Atalhos',
    description: 'Atalho global de teclado para abrir ou recolher a Orbe.',
    icon: Keyboard,
  },
  {
    id: 'account',
    label: 'Conta',
    description: 'Perfil Google conectado, sincronização de preferências e encerramento de sessão.',
    icon: User,
  },
];

const POSITION_PRESETS: Array<{ id: PositionPreset; label: string }> = [
  { id: 'top-left', label: 'Topo Esq' },
  { id: 'top-center', label: 'Topo Centro' },
  { id: 'top-right', label: 'Topo Dir' },
  { id: 'bottom-left', label: 'Base Esq' },
  { id: 'bottom-center', label: 'Base Centro' },
  { id: 'bottom-right', label: 'Base Dir' },
];

const ALERT_TONES: Array<{ id: AlertTone; label: string }> = [
  { id: 'soft', label: 'Suave' },
  { id: 'chime', label: 'Cristal' },
  { id: 'bell', label: 'Sino' },
];

function keyEventToAccelerator(e: KeyboardEvent): string | null {
  const ignored = new Set(['Control', 'Shift', 'Alt', 'Meta', 'CapsLock', 'Tab']);
  if (ignored.has(e.key)) return null;

  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (mods.length === 0) return null;

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  else if (key === 'ArrowUp') key = 'Up';
  else if (key === 'ArrowDown') key = 'Down';
  else if (key === 'ArrowLeft') key = 'Left';
  else if (key === 'ArrowRight') key = 'Right';

  return [...mods, key].join('+');
}

function StatusIndicator({ status }: { status: SettingStatus }) {
  if (status === 'functional') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300/90 whitespace-nowrap shrink-0">
        <Check className="w-3 h-3 text-emerald-400" />
        Funcional
      </span>
    );
  }
  if (status === 'development') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300/80 whitespace-nowrap shrink-0">
        <Clock3 className="w-3 h-3 text-amber-300/80" />
        Em desenvolvimento
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C9387] whitespace-nowrap shrink-0">
      <Lock className="w-3 h-3 text-[#688074]" />
      Indisponível
    </span>
  );
}

function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange?: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled ? 'true' : undefined}
      disabled={disabled}
      onClick={() => {
        if (!disabled && onChange) {
          onChange(!checked);
        }
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        disabled
          ? 'cursor-not-allowed bg-[#0B120F] border-emerald-300/10 opacity-45'
          : checked
          ? 'cursor-pointer bg-emerald-500/85 border-emerald-300/50'
          : 'cursor-pointer bg-[#0B1410] border-emerald-300/18 hover:border-emerald-300/35'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
          checked
            ? 'translate-x-[22px] bg-[#041A10]'
            : 'translate-x-[3px] bg-[#8FA69A]'
        }`}
      />
    </button>
  );
}

function SettingRow({
  title,
  description,
  status,
  control,
}: {
  title: string;
  description: string;
  status: SettingStatus;
  control: React.ReactNode;
}) {
  const muted = status !== 'functional';
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div className="flex flex-col gap-1 min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <span
            className={`text-sm font-medium ${
              muted ? 'text-[#B3C8BD]' : 'text-[#EFFAF4]'
            }`}
          >
            {title}
          </span>
          <span aria-hidden="true" className="text-[#455A4F] text-xs">
            ·
          </span>
          <StatusIndicator status={status} />
        </div>
        <p className="text-xs text-[#879E92] leading-relaxed">{description}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

export function SettingsCenter({
  bridge,
  appState,
  initialCategory = 'general',
  mode,
  onClosePreview,
  onStartMovePreview,
}: {
  bridge: IlhinhaAPI;
  appState: AppStateSnapshot;
  initialCategory?: SettingsCategory;
  mode: 'window' | 'preview';
  onClosePreview?: () => void;
  onStartMovePreview?: () => void;
}) {
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  const [isRecordingShortcut, setIsRecordingShortcut] = useState(false);
  const [manualXDraft, setManualXDraft] = useState(String(appState.layout.resolvedX));
  const [manualYDraft, setManualYDraft] = useState(String(appState.layout.resolvedY));
  const [isEditingCoords, setIsEditingCoords] = useState(false);
  const [focusMinDraft, setFocusMinDraft] = useState(String(appState.settings.focusDefaultMinutes));
  const [breakMinDraft, setBreakMinDraft] = useState(String(appState.settings.focusBreakMinutes));
  const [isEditingFocusDurations, setIsEditingFocusDurations] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetSuccessNotice, setResetSuccessNotice] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const settings = appState.settings;
  const layout = appState.layout;
  const account = appState.account;

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [account.photoURL]);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (!bridge.onSettingsNavigate) return;
    return bridge.onSettingsNavigate((nextCat) => {
      setCategory(nextCat);
    });
  }, [bridge]);

  useEffect(() => {
    if (!isEditingCoords) {
      setManualXDraft(String(layout.resolvedX));
      setManualYDraft(String(layout.resolvedY));
    }
  }, [isEditingCoords, layout.resolvedX, layout.resolvedY]);

  useEffect(() => {
    if (!isEditingFocusDurations) {
      setFocusMinDraft(String(settings.focusDefaultMinutes));
      setBreakMinDraft(String(settings.focusBreakMinutes));
    }
  }, [isEditingFocusDurations, settings.focusBreakMinutes, settings.focusDefaultMinutes]);

  useEffect(() => {
    if (!isRecordingShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setIsRecordingShortcut(false);
        return;
      }
      const accel = keyEventToAccelerator(e);
      if (accel) {
        setIsRecordingShortcut(false);
        void bridge.updateSettings({ globalShortcut: accel });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bridge, isRecordingShortcut]);

  const currentAnchorX: PositionAnchorX =
    settings.position.mode === 'preset'
      ? settings.position.preset.endsWith('-left')
        ? 'left'
        : settings.position.preset.endsWith('-right')
        ? 'right'
        : 'center'
      : settings.position.anchorX ?? 'custom';

  const commitDraftCoordinates = (
    nextXRaw: string,
    nextYRaw: string,
    anchorOverride?: PositionAnchorX
  ) => {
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
    void bridge.commitManualPosition(x, y, anchorOverride ?? currentAnchorX);
  };

  const handleConfirmReset = async () => {
    await bridge.resetSettings();
    setConfirmReset(false);
    setResetSuccessNotice(true);
    window.setTimeout(() => {
      setResetSuccessNotice(false);
    }, 2600);
  };

  const activeCategoryMeta =
    CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];

  const visibleTabsCount = [
    settings.features.media.visible,
    settings.features.focus.visible,
    settings.features.reminders.visible,
    settings.features.clipboard.visible,
    settings.features.notes.visible,
  ].filter(Boolean).length;

  return (
    <div
      className="w-full h-full flex flex-col bg-[#060A08] text-[#F2FAF6] select-none overflow-hidden"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at top right, rgba(16, 185, 129, 0.08), transparent 52%)',
      }}
    >
      {/* Barra superior da janela independente */}
      <header
        className={`h-12 shrink-0 flex items-center justify-between px-5 border-b border-emerald-300/10 bg-[#080E0B]/95 ${
          mode === 'window' ? 'orbe-drag-region' : ''
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            aria-hidden="true"
            className="w-7 h-5 rounded-full bg-[#0C1712] border border-emerald-300/20 flex items-center justify-center gap-1 shrink-0"
          >
            <span className="w-[3px] h-[7px] rounded-full bg-emerald-300" />
            <span className="w-[3px] h-[7px] rounded-full bg-emerald-300" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-sm font-semibold tracking-tight text-[#F2FAF6] whitespace-nowrap">
              Orbe
            </span>
            <span aria-hidden="true" className="text-[#4B6156] text-xs">
              /
            </span>
            <span className="text-xs font-medium text-[#95ACA0] whitespace-nowrap truncate">
              Central de Configurações
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 orbe-no-drag shrink-0">
          {mode === 'window' ? (
            <>
              <button
                type="button"
                onClick={() => bridge.settingsWindowAction('minimize')}
                title="Minimizar"
                aria-label="Minimizar janela"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8FA69A] hover:text-[#F2FAF6] hover:bg-emerald-400/10 transition-colors cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => bridge.settingsWindowAction('maximize')}
                title="Maximizar ou restaurar"
                aria-label="Maximizar ou restaurar janela"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8FA69A] hover:text-[#F2FAF6] hover:bg-emerald-400/10 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => bridge.settingsWindowAction('close')}
                title="Fechar configurações"
                aria-label="Fechar configurações"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8FA69A] hover:text-red-200 hover:bg-red-500/20 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClosePreview}
              className="px-3 py-1.5 rounded-lg bg-[#101C16] border border-emerald-300/15 hover:border-emerald-300/35 text-xs font-medium text-[#D6EAE0] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Voltar ao Orbe
            </button>
          )}
        </div>
      </header>

      {/* Corpo principal: navegação lateral + área de conteúdo */}
      <div className="flex-1 min-h-0 flex">
        {/* Navegação lateral */}
        <aside className="w-[236px] shrink-0 border-r border-emerald-300/10 bg-[#080F0C]/90 flex flex-col justify-between p-4">
          <nav aria-label="Categorias de configurações" className="flex flex-col gap-1">
            {CATEGORIES.map((item) => {
              const Icon = item.icon;
              const isActive = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-400/14 text-emerald-200 font-semibold border border-emerald-400/28'
                      : 'text-[#97AEA2] hover:text-[#ECFDF5] hover:bg-emerald-300/[0.05] border border-transparent font-medium'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-emerald-300' : 'text-[#6F877B]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex flex-col gap-2.5 pt-4 border-t border-emerald-300/10">
            <div className="text-[11px] text-[#789084] px-1 leading-relaxed">
              Preferências na conta; notas, lembretes e copiados locais.
            </div>

            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full px-3 py-2 rounded-xl bg-[#0E1813] border border-emerald-300/12 hover:border-amber-300/35 hover:text-amber-100 text-xs font-medium text-[#C5DBD0] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
              Restaurar padrões
            </button>

            {bridge.isElectron && (
              <button
                type="button"
                onClick={() => bridge.quitApp()}
                className="w-full px-3 py-2 rounded-xl bg-[#0E1813] border border-emerald-300/10 hover:bg-red-500/15 hover:border-red-400/30 hover:text-red-200 text-xs font-medium text-[#9CB4A8] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Power className="w-3.5 h-3.5 shrink-0" />
                Encerrar Orbe
              </button>
            )}
          </div>
        </aside>

        {/* Área de conteúdo principal */}
        <main className="flex-1 min-w-0 overflow-y-auto ilhinha-scroll p-7">
          <div className="max-w-[740px] mx-auto flex flex-col gap-6">
            {/* Cabeçalho contextual da categoria */}
            <div className="flex flex-col gap-2 pb-4 border-b border-emerald-300/10">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F2FAF6]">
                  {activeCategoryMeta.label}
                </h1>

                <div className="flex items-center gap-3 text-[11px] text-[#849C90]">
                  <StatusIndicator status="functional" />
                  <span aria-hidden="true">·</span>
                  <StatusIndicator status="development" />
                  <span aria-hidden="true">·</span>
                  <StatusIndicator status="unavailable" />
                </div>
              </div>
              <p className="text-[13px] text-[#8FA69A] leading-relaxed">
                {activeCategoryMeta.description}
              </p>
            </div>

            {resetSuccessNotice && (
              <div
                role="status"
                className="px-4 py-3 rounded-xl bg-emerald-500/14 border border-emerald-400/30 text-xs text-emerald-100 flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                As configurações padrão do Orbe foram restauradas. Suas notas, lembretes e
                histórico de copiados foram preservados.
              </div>
            )}

            {/* 1. GERAL */}
            {category === 'general' && (
              <div className="flex flex-col gap-5">
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Iniciar com o Windows"
                    description="Abre a Orbe automaticamente na bandeja ao entrar no Windows (aplicativo empacotado)."
                    status="functional"
                    control={
                      <ToggleSwitch
                        checked={settings.launchAtStartup}
                        label="Iniciar com o Windows"
                        onChange={(next) =>
                          void bridge.updateSettings({ launchAtStartup: next })
                        }
                      />
                    }
                  />
                  <SettingRow
                    title="Expandir ao passar o mouse"
                    description="Abre o painel automaticamente quando o cursor repousa sobre a pílula."
                    status="functional"
                    control={
                      <ToggleSwitch
                        checked={settings.autoExpandOnHover}
                        label="Expandir ao passar o mouse"
                        onChange={(next) =>
                          void bridge.updateSettings({ autoExpandOnHover: next })
                        }
                      />
                    }
                  />
                  <SettingRow
                    title="Recolher automaticamente quando inativa"
                    description="Minimiza a Orbe junto à borda mesmo com mídia tocando, indicando os estados ativos por cores, e expande ao passar o mouse."
                    status="functional"
                    control={
                      <ToggleSwitch
                        checked={settings.autoMinimizeIdle}
                        label="Recolher automaticamente quando inativa"
                        onChange={(next) =>
                          void bridge.updateSettings({ autoMinimizeIdle: next })
                        }
                      />
                    }
                  />
                  <SettingRow
                    title="Esconder em aplicativos em tela cheia"
                    description="Oculta a pílula automaticamente durante vídeos ou jogos em tela cheia."
                    status="functional"
                    control={
                      <ToggleSwitch
                        checked={settings.hideInFullscreen}
                        label="Esconder em apps em tela cheia"
                        onChange={(next) =>
                          void bridge.updateSettings({ hideInFullscreen: next })
                        }
                      />
                    }
                  />
                </section>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Duração padrão de foco e pausa"
                    description="Define os minutos iniciais do temporizador de Foco e do intervalo de Pausa."
                    status="functional"
                    control={
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070D0A] border border-emerald-300/15 text-xs text-[#D8EAE0]">
                          <span className="text-[#879E92]">Foco</span>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            value={focusMinDraft}
                            onFocus={() => setIsEditingFocusDurations(true)}
                            onBlur={() => {
                              setIsEditingFocusDurations(false);
                              const val = Number(focusMinDraft);
                              const clamped = Number.isFinite(val) && val >= 1
                                ? Math.min(180, Math.round(val))
                                : settings.focusDefaultMinutes;
                              setFocusMinDraft(String(clamped));
                              if (clamped !== settings.focusDefaultMinutes) {
                                void bridge.updateSettings({ focusDefaultMinutes: clamped });
                              }
                            }}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setFocusMinDraft(raw);
                              const val = Number(raw);
                              if (raw !== '' && Number.isFinite(val) && val >= 1 && val <= 180) {
                                void bridge.updateSettings({ focusDefaultMinutes: Math.round(val) });
                              }
                            }}
                            aria-label="Minutos padrão de foco"
                            className="w-12 bg-transparent text-right font-semibold text-[#F2FAF6] tabular-nums focus:outline-none"
                          />
                          <span className="text-[11px] text-[#7D9589]">min</span>
                        </label>
                        <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070D0A] border border-emerald-300/15 text-xs text-[#D8EAE0]">
                          <span className="text-[#879E92]">Pausa</span>
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={breakMinDraft}
                            onFocus={() => setIsEditingFocusDurations(true)}
                            onBlur={() => {
                              setIsEditingFocusDurations(false);
                              const val = Number(breakMinDraft);
                              const clamped = Number.isFinite(val) && val >= 1
                                ? Math.min(60, Math.round(val))
                                : settings.focusBreakMinutes;
                              setBreakMinDraft(String(clamped));
                              if (clamped !== settings.focusBreakMinutes) {
                                void bridge.updateSettings({ focusBreakMinutes: clamped });
                              }
                            }}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setBreakMinDraft(raw);
                              const val = Number(raw);
                              if (raw !== '' && Number.isFinite(val) && val >= 1 && val <= 60) {
                                void bridge.updateSettings({ focusBreakMinutes: Math.round(val) });
                              }
                            }}
                            aria-label="Minutos padrão de pausa"
                            className="w-11 bg-transparent text-right font-semibold text-[#F2FAF6] tabular-nums focus:outline-none"
                          />
                          <span className="text-[11px] text-[#7D9589]">min</span>
                        </label>
                      </div>
                    }
                  />

                  <SettingRow
                    title="Restaurar configurações padrão"
                    description="Reverte preferências de interface, posição, som e atalho para os valores originais, preservando notas, lembretes e copiados."
                    status="functional"
                    control={
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="px-3.5 py-2 rounded-xl bg-[#111E18] border border-emerald-300/15 hover:border-amber-300/40 text-xs font-medium text-[#E2F3EA] hover:text-amber-100 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Restaurar padrões
                      </button>
                    }
                  />
                </section>
              </div>
            )}

            {/* 2. INTERFACE (Visibilidade vs Funcionamento interno) */}
            {category === 'interface' && (
              <div className="flex flex-col gap-5">
                <div className="px-4 py-3 rounded-xl bg-[#0D1712]/70 border border-emerald-300/10 text-xs text-[#9BB3A6] leading-relaxed">
                  Você pode ocultar abas para simplificar a janela da Orbe sem interromper
                  o funcionamento interno (ou desativar o monitoramento em segundo plano de forma
                  independente). Atualmente{' '}
                  <span className="text-emerald-300 font-semibold tabular-nums">
                    {visibleTabsCount} de 5
                  </span>{' '}
                  abas principais estão visíveis.
                </div>

                {/* Mídia */}
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                        Mídia
                      </h2>
                      <p className="text-xs text-[#879E92]">
                        Controle do player ativo no Windows (SMTC), brilho e volume.
                      </p>
                    </div>
                    <StatusIndicator status="functional" />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Exibir aba Mídia na Orbe
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Mostra ou oculta a guia Mídia ao expandir a pílula.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.media.visible}
                      label="Exibir aba Mídia na Orbe"
                      onChange={(visible) =>
                        void bridge.updateSettings({ features: { media: { visible } } })
                      }
                    />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Monitorar reprodução do Windows em segundo plano
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Mantém o serviço SMTC ativo e exibe o nome da música na pílula fechada,
                        mesmo se a aba estiver oculta.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.media.enabled}
                      label="Monitorar reprodução do Windows em segundo plano"
                      onChange={(enabled) =>
                        void bridge.updateSettings({ features: { media: { enabled } } })
                      }
                    />
                  </div>
                </section>

                {/* Monitor do PC */}
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                        Monitor do PC (CPU e RAM)
                      </h2>
                      <p className="text-xs text-[#879E92]">
                        Oculto por padrão. Só realiza leituras enquanto estiver ativado e com o
                        painel da Orbe aberto na aba Mídia.
                      </p>
                    </div>
                    <StatusIndicator status="functional" />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Exibir cartão de CPU e RAM na aba Mídia
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Quando desativado, o cartão permanece oculto e nenhuma leitura de sistema é
                        executada.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.showPcMonitor}
                      label="Exibir monitor do PC na aba Mídia"
                      onChange={(next) =>
                        void bridge.updateSettings({ showPcMonitor: next })
                      }
                    />
                  </div>
                </section>

                {/* Foco */}
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                        Foco (Pomodoro)
                      </h2>
                      <p className="text-xs text-[#879E92]">
                        Temporizador de concentração, pausas e som ambiente offline.
                      </p>
                    </div>
                    <StatusIndicator status="functional" />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Exibir aba Foco na Orbe
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Oculta a guia do temporizador quando você não quiser vê-la no painel.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.focus.visible}
                      label="Exibir aba Foco na Orbe"
                      onChange={(visible) =>
                        void bridge.updateSettings({ features: { focus: { visible } } })
                      }
                    />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Manter temporizador de foco ativo em segundo plano
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Permite contagem regressiva na pílula e disparo de alertas ao terminar o
                        ciclo. Ao desativar, um ciclo em andamento é pausado.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.focus.enabled}
                      label="Manter temporizador de foco ativo em segundo plano"
                      onChange={(enabled) =>
                        void bridge.updateSettings({ features: { focus: { enabled } } })
                      }
                    />
                  </div>
                </section>

                {/* Lembretes */}
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                        Lembretes
                      </h2>
                      <p className="text-xs text-[#879E92]">
                        Agendamentos locais com repetição diária ou dias úteis.
                      </p>
                    </div>
                    <StatusIndicator status="functional" />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Exibir aba Lembretes na Orbe
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Remove a guia visual mantendo seus agendamentos salvos localmente.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.reminders.visible}
                      label="Exibir aba Lembretes na Orbe"
                      onChange={(visible) =>
                        void bridge.updateSettings({ features: { reminders: { visible } } })
                      }
                    />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Verificar e disparar alertas agendados em segundo plano
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Quando ligado, os lembretes continuam disparando no horário mesmo com a
                        aba oculta.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.reminders.enabled}
                      label="Verificar e disparar alertas agendados em segundo plano"
                      onChange={(enabled) =>
                        void bridge.updateSettings({ features: { reminders: { enabled } } })
                      }
                    />
                  </div>
                </section>

                {/* Área de Transferência */}
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                        Área de Transferência (Copiados)
                      </h2>
                      <p className="text-xs text-[#879E92]">
                        Histórico local dos últimos 25 textos copiados e itens fixados.
                      </p>
                    </div>
                    <StatusIndicator status="functional" />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Exibir aba Copiados na Orbe
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Mostra ou oculta o histórico de textos na barra superior da Orbe.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.clipboard.visible}
                      label="Exibir aba Copiados na Orbe"
                      onChange={(visible) =>
                        void bridge.updateSettings({ features: { clipboard: { visible } } })
                      }
                    />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Capturar textos copiados automaticamente (Ctrl+C)
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Desative para pausar a captura automática por privacidade, mantendo os
                        itens já salvos intactos.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.clipboard.enabled}
                      label="Capturar textos copiados automaticamente"
                      onChange={(enabled) =>
                        void bridge.updateSettings({ features: { clipboard: { enabled } } })
                      }
                    />
                  </div>
                </section>

                {/* Notas Rápidas */}
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                        Notas Rápidas
                      </h2>
                      <p className="text-xs text-[#879E92]">
                        Opera sob demanda apenas quando você escreve na guia Notas, sem processo
                        contínuo em segundo plano.
                      </p>
                    </div>
                    <StatusIndicator status="functional" />
                  </div>
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Exibir aba Notas na Orbe
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Suas anotações salvas continuam preservadas no arquivo local ao ocultar a
                        aba.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.features.notes.visible}
                      label="Exibir aba Notas na Orbe"
                      onChange={(visible) =>
                        void bridge.updateSettings({ features: { notes: { visible } } })
                      }
                    />
                  </div>
                </section>
              </div>
            )}

            {/* 3. APARÊNCIA */}
            {category === 'appearance' && (
              <div className="flex flex-col gap-5">
                <div className="px-5 py-4 rounded-2xl bg-[#0D1712]/85 border border-emerald-400/20 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      aria-hidden="true"
                      className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#10241B] to-[#050806] border border-emerald-400/40 flex items-center justify-center shrink-0"
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F2FAF6]">
                        Obsidiana & Esmeralda (Tema ativo)
                      </div>
                      <p className="text-xs text-[#8FA69A]">
                        Identidade visual padrão do Orbe nesta versão. As opções abaixo estão
                        preparadas para futuras atualizações.
                      </p>
                    </div>
                  </div>
                  <StatusIndicator status="functional" />
                </div>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Tema claro"
                    description="Alternância para superfície clara de alto contraste durante o dia."
                    status="development"
                    control={<ToggleSwitch checked={false} disabled label="Tema claro" />}
                  />
                  <SettingRow
                    title="Temas adicionais"
                    description="Pacotes visuais extras como Grafite Neutro, Âmbar Noturno e Aurora."
                    status="development"
                    control={
                      <select
                        disabled
                        aria-disabled="true"
                        aria-label="Temas adicionais"
                        value="obsidiana"
                        className="px-3 py-1.5 rounded-xl bg-[#080F0C] border border-emerald-300/10 text-xs text-[#7E968A] opacity-55 cursor-not-allowed"
                      >
                        <option value="obsidiana">Obsidiana & Esmeralda</option>
                      </select>
                    }
                  />
                  <SettingRow
                    title="Cores de destaque personalizadas"
                    description="Escolha da cor principal para botões, controles deslizantes e olhos da Orbe."
                    status="development"
                    control={
                      <div
                        aria-disabled="true"
                        className="flex items-center gap-2 opacity-45 cursor-not-allowed"
                      >
                        <span className="w-5 h-5 rounded-full bg-emerald-400 border border-white/40" />
                        <span className="w-5 h-5 rounded-full bg-sky-400/50 border border-white/15" />
                        <span className="w-5 h-5 rounded-full bg-amber-400/50 border border-white/15" />
                      </div>
                    }
                  />
                  <SettingRow
                    title="Transparência ajustável"
                    description="Controle granular de opacidade e intensidade do vidro fosco."
                    status="unavailable"
                    control={
                      <div className="flex items-center gap-2 opacity-45 cursor-not-allowed">
                        <input
                          type="range"
                          disabled
                          aria-disabled="true"
                          aria-label="Transparência ajustável"
                          value={96}
                          min={50}
                          max={100}
                          readOnly
                          className="w-24 orbe-slider cursor-not-allowed"
                        />
                        <span className="text-xs text-[#8FA69A] tabular-nums">96%</span>
                      </div>
                    }
                  />
                  <SettingRow
                    title="Personalização de bordas e elementos"
                    description="Ajuste de arredondamento da pílula, espessura de contorno e densidade dos cartões."
                    status="development"
                    control={
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="px-3 py-1.5 rounded-xl bg-[#080F0C] border border-emerald-300/10 text-xs text-[#7E968A] opacity-55 cursor-not-allowed whitespace-nowrap"
                      >
                        Padrão (28 px)
                      </button>
                    }
                  />
                </section>
              </div>
            )}

            {/* 4. POSICIONAMENTO */}
            {category === 'positioning' && (
              <div className="flex flex-col gap-5">
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                          Posições preajustadas e arrasto na tela
                        </h2>
                        <StatusIndicator status="functional" />
                      </div>
                      <p className="text-xs text-[#879E92] mt-1">
                        Fixe a Orbe em um dos cantos ou ative o modo arrastar para movê-la
                        diretamente na área de trabalho.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (mode === 'window') {
                          void bridge.startMoveMode();
                        } else {
                          onStartMovePreview?.();
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-400 text-[#03170F] hover:bg-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Move className="w-3.5 h-3.5" />
                      Arrastar na tela
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {POSITION_PRESETS.map((preset) => {
                      const isActive =
                        settings.position.mode === 'preset' &&
                        settings.position.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => void bridge.setPositionPreset(preset.id)}
                          className={`py-2 px-3 rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap border ${
                            isActive
                              ? 'bg-[#162A21]/90 border-emerald-400/38 text-emerald-100 font-semibold shadow-[inset_0_1px_0_rgba(167,243,208,0.12)]'
                              : 'bg-[#09100D] text-[#A2B8AC] border-emerald-300/10 hover:border-emerald-300/28 hover:text-white font-medium'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-emerald-300/[0.08] flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[#E2F3EA]">
                        Travar eixo reto ao arrastar
                      </div>
                      <p className="text-xs text-[#829A8E]">
                        Mantém o alinhamento horizontal ou vertical original durante o arrasto
                        livre.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.straightAxisLock}
                      label="Travar eixo reto ao arrastar"
                      onChange={(next) =>
                        void bridge.updateSettings({ straightAxisLock: next })
                      }
                    />
                  </div>

                  <div className="pt-2 border-t border-emerald-300/[0.08] grid grid-cols-2 gap-3">
                    <label className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#070D0A] border border-emerald-300/12 focus-within:border-emerald-400/55">
                      <span className="text-xs text-[#8FA69A] whitespace-nowrap">
                        {currentAnchorX === 'center'
                          ? 'X (Centro)'
                          : currentAnchorX === 'left'
                          ? 'X (Esq)'
                          : currentAnchorX === 'right'
                          ? 'X (Dir)'
                          : 'X (Manual px)'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={layout.maxX}
                        value={manualXDraft}
                        onFocus={() => setIsEditingCoords(true)}
                        onBlur={() => {
                          setIsEditingCoords(false);
                          if (
                            currentAnchorX === 'custom' ||
                            Number(manualXDraft) !== layout.resolvedX
                          ) {
                            commitDraftCoordinates(manualXDraft, manualYDraft, 'custom');
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitDraftCoordinates(manualXDraft, manualYDraft, 'custom');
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
                            void bridge.commitManualPosition(
                              clamped,
                              layout.resolvedY,
                              'custom'
                            );
                          }
                        }}
                        aria-label="Coordenada horizontal X em pixels"
                        className="w-20 bg-transparent text-right text-xs font-semibold text-[#F2FAF6] tabular-nums focus:outline-none"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#070D0A] border border-emerald-300/12 focus-within:border-emerald-400/55">
                      <span className="text-xs text-[#8FA69A] whitespace-nowrap">Y (px)</span>
                      <input
                        type="number"
                        min={0}
                        max={layout.maxY}
                        value={manualYDraft}
                        onFocus={() => setIsEditingCoords(true)}
                        onBlur={() => {
                          setIsEditingCoords(false);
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
                            void bridge.commitManualPosition(
                              layout.resolvedX,
                              clamped,
                              currentAnchorX
                            );
                          }
                        }}
                        aria-label="Coordenada vertical Y em pixels"
                        className="w-20 bg-transparent text-right text-xs font-semibold text-[#F2FAF6] tabular-nums focus:outline-none"
                      />
                    </label>
                  </div>
                </section>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Personalização avançada das dimensões"
                    description="Ajuste livre da largura da pílula em repouso e da largura do painel expandido."
                    status="development"
                    control={
                      <span className="text-xs text-[#7E968A] tabular-nums opacity-60">
                        424 px × auto
                      </span>
                    }
                  />
                  <SettingRow
                    title="Seleção dedicada de monitor"
                    description="Escolha em qual tela exibir a Orbe em setups com múltiplos monitores."
                    status="unavailable"
                    control={
                      <select
                        disabled
                        aria-disabled="true"
                        aria-label="Monitor de exibição"
                        value="primary"
                        className="px-3 py-1.5 rounded-xl bg-[#080F0C] border border-emerald-300/10 text-xs text-[#7E968A] opacity-55 cursor-not-allowed"
                      >
                        <option value="primary">Monitor principal</option>
                      </select>
                    }
                  />
                </section>
              </div>
            )}

            {/* 5. ANIMAÇÕES */}
            {category === 'animations' && (
              <div className="flex flex-col gap-5">
                <div className="px-4 py-3 rounded-xl bg-[#0D1712]/70 border border-emerald-300/10 text-xs text-[#9BB3A6] leading-relaxed">
                  Nesta versão, a Orbe utiliza a animação elástica padrão ao expandir e recolher,
                  respeitando automaticamente a preferência de movimento reduzido do Windows.
                </div>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Novos estilos de animação"
                    description="Escolha entre curva elástica, deslizamento linear ou abertura suave sem rebote."
                    status="development"
                    control={
                      <select
                        disabled
                        aria-disabled="true"
                        aria-label="Estilo de animação"
                        value="elastic"
                        className="px-3 py-1.5 rounded-xl bg-[#080F0C] border border-emerald-300/10 text-xs text-[#7E968A] opacity-55 cursor-not-allowed"
                      >
                        <option value="elastic">Elástico padrão</option>
                      </select>
                    }
                  />
                  <SettingRow
                    title="Controle avançado de transições"
                    description="Ajuste de velocidade de abertura, atraso de recolhimento e desfoque de transição."
                    status="development"
                    control={
                      <div className="flex items-center gap-2 opacity-45 cursor-not-allowed">
                        <Sliders className="w-3.5 h-3.5 text-[#8FA69A]" />
                        <span className="text-xs text-[#8FA69A] tabular-nums">290 ms</span>
                      </div>
                    }
                  />
                  <SettingRow
                    title="Modo de animações reduzidas"
                    description="Substituição manual das animações de morphing e piscar dos olhos dentro do app."
                    status="development"
                    control={
                      <ToggleSwitch
                        checked={false}
                        disabled
                        label="Modo de animações reduzidas"
                      />
                    }
                  />
                </section>
              </div>
            )}

            {/* 6. NOTIFICAÇÕES */}
            {category === 'notifications' && (
              <div className="flex flex-col gap-5">
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Som nos alertas"
                    description="Reproduz um toque discreto quando um ciclo de foco termina ou um lembrete dispara."
                    status="functional"
                    control={
                      <ToggleSwitch
                        checked={settings.soundEnabled}
                        label="Som nos alertas"
                        onChange={(next) =>
                          void bridge.updateSettings({ soundEnabled: next })
                        }
                      />
                    }
                  />

                  <SettingRow
                    title="Toque de conclusão do Foco"
                    description="Clique em uma opção para ouvir e definir o timbre usado ao finalizar foco ou pausa."
                    status="functional"
                    control={
                      <div className="flex items-center gap-1.5">
                        {ALERT_TONES.map((tone) => (
                          <button
                            key={tone.id}
                            type="button"
                            onClick={() => {
                              playShortSound('focus', tone.id);
                              void bridge.updateSettings({ focusAlertTone: tone.id });
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap border ${
                              settings.focusAlertTone === tone.id
                                ? 'bg-[#162A21]/90 border-emerald-400/38 text-emerald-100 font-semibold shadow-[inset_0_1px_0_rgba(167,243,208,0.12)]'
                                : 'bg-[#09100D] text-[#9BB3A6] border-emerald-300/12 hover:text-white'
                            }`}
                          >
                            {tone.label}
                          </button>
                        ))}
                      </div>
                    }
                  />

                  <SettingRow
                    title="Toque dos Lembretes"
                    description="Define e testa o toque sonoro disparado para lembretes agendados."
                    status="functional"
                    control={
                      <div className="flex items-center gap-1.5">
                        {ALERT_TONES.map((tone) => (
                          <button
                            key={tone.id}
                            type="button"
                            onClick={() => {
                              playShortSound('reminder', tone.id);
                              void bridge.updateSettings({ reminderAlertTone: tone.id });
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap border ${
                              settings.reminderAlertTone === tone.id
                                ? 'bg-[#162A21]/90 border-emerald-400/38 text-emerald-100 font-semibold shadow-[inset_0_1px_0_rgba(167,243,208,0.12)]'
                                : 'bg-[#09100D] text-[#9BB3A6] border-emerald-300/12 hover:text-white'
                            }`}
                          >
                            {tone.label}
                          </button>
                        ))}
                      </div>
                    }
                  />
                </section>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Modo Não Perturbe programado"
                    description="Silencia automaticamente notificações e toques da Orbe em horários definidos."
                    status="development"
                    control={
                      <ToggleSwitch
                        checked={false}
                        disabled
                        label="Modo Não Perturbe programado"
                      />
                    }
                  />
                  <SettingRow
                    title="Canal visual de alertas fora da Orbe"
                    description="Cartões flutuantes independentes para alertas quando a pílula estiver oculta."
                    status="unavailable"
                    control={
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#7E968A] opacity-60">
                        <Volume2 className="w-3.5 h-3.5" />
                        Nativo do Windows
                      </span>
                    }
                  />
                </section>
              </div>
            )}

            {/* 7. ATALHOS */}
            {category === 'shortcuts' && (
              <div className="flex flex-col gap-5">
                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <h2 className="font-display text-sm font-semibold text-[#F2FAF6]">
                          Atalho global da Orbe
                        </h2>
                        <StatusIndicator status="functional" />
                      </div>
                      <p className="text-xs text-[#879E92] mt-1">
                        Abre ou recolhe a Orbe rapidamente de qualquer aplicativo no Windows.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsRecordingShortcut((v) => !v)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isRecordingShortcut
                          ? 'bg-amber-400 text-[#1F1202] font-semibold'
                          : 'bg-[#09100D] text-emerald-200 border border-emerald-400/28 hover:bg-emerald-400/15'
                      }`}
                    >
                      {isRecordingShortcut
                        ? 'Pressione a combinação...'
                        : settings.globalShortcut || 'Gravar atalho'}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { accel: 'Alt+Space', label: 'Alt + Espaço' },
                      { accel: 'Ctrl+Shift+Space', label: 'Ctrl + Shift + Espaço' },
                      { accel: 'Ctrl+Alt+O', label: 'Ctrl + Alt + O' },
                      { accel: '', label: 'Desativado' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setIsRecordingShortcut(false);
                          void bridge.updateSettings({ globalShortcut: preset.accel });
                        }}
                        className={`py-2 px-2.5 rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap truncate border ${
                          settings.globalShortcut === preset.accel
                            ? 'bg-[#162A21]/90 border-emerald-400/38 text-emerald-100 font-semibold shadow-[inset_0_1px_0_rgba(167,243,208,0.12)]'
                            : 'bg-[#09100D] text-[#9BB3A6] border-emerald-300/10 hover:text-white font-medium'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {appState.shortcutError && (
                    <p className="text-xs text-amber-300 leading-relaxed">
                      {appState.shortcutError}
                    </p>
                  )}
                </section>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Atalhos diretos por aba"
                    description="Combinações exclusivas para abrir diretamente Mídia, Foco, Copiados ou Notas."
                    status="development"
                    control={
                      <span className="text-xs text-[#7E968A] opacity-60 whitespace-nowrap">
                        Não configurado
                      </span>
                    }
                  />
                  <SettingRow
                    title="Atalho global para colagem rápida"
                    description="Inserção automática do último item copiado ou fixado diretamente no cursor."
                    status="unavailable"
                    control={
                      <span className="text-xs text-[#7E968A] opacity-60 whitespace-nowrap">
                        Indisponível
                      </span>
                    }
                  />
                </section>
              </div>
            )}

            {/* 8. CONTA */}
            {category === 'account' && (
              <div className="flex flex-col gap-5">
                <div className="p-5 rounded-2xl bg-[#0D1712]/85 border border-emerald-300/14 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    {account.photoURL && !avatarLoadFailed ? (
                      <img
                        src={account.photoURL}
                        alt={account.displayName || 'Foto da conta'}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarLoadFailed(true)}
                        className="w-12 h-12 rounded-2xl object-cover border border-emerald-300/25 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-[#12241C] border border-emerald-300/25 flex items-center justify-center shrink-0 font-display text-base font-semibold text-emerald-200">
                        {(account.displayName || account.email || 'O')
                          .trim()
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F2FAF6] truncate">
                        {account.displayName || 'Conta Google conectada'}
                      </div>
                      <div className="text-xs text-[#9BB3A6] truncate mt-0.5">
                        {account.email || 'Sessão ativa'}
                      </div>
                      <div className="text-[11px] mt-1.5 flex items-center gap-1.5">
                        {account.syncStatus === 'syncing' ? (
                          <span className="text-emerald-300">Sincronizando preferências...</span>
                        ) : account.syncStatus === 'offline' ? (
                          <span className="text-amber-300/85">
                            Modo offline — preferências salvas localmente
                          </span>
                        ) : account.syncStatus === 'error' ? (
                          <span className="text-red-300">
                            Falha na sincronização. Tente novamente.
                          </span>
                        ) : account.lastSyncedAtMs ? (
                          <span className="text-emerald-300/90 tabular-nums">
                            Sincronizado às{' '}
                            {new Date(account.lastSyncedAtMs).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        ) : (
                          <span className="text-[#8FA69A]">Preferências prontas na conta</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <StatusIndicator status="functional" />
                </div>

                <section className="rounded-2xl bg-[#0D1712]/85 border border-emerald-300/12 divide-y divide-emerald-300/[0.07]">
                  <SettingRow
                    title="Sincronização de preferências na conta"
                    description="Salva abas visíveis, posição, tempos de foco, sons e atalho global no seu perfil Google. Notas, lembretes e copiados continuam apenas neste PC."
                    status="functional"
                    control={
                      <button
                        type="button"
                        disabled={account.syncStatus === 'syncing'}
                        onClick={() => void bridge.requestCloudSyncNow()}
                        className="px-3.5 py-2 rounded-xl bg-[#112019] border border-emerald-400/28 hover:bg-emerald-400/15 disabled:opacity-55 text-xs font-medium text-emerald-100 flex items-center gap-2 transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-emerald-300 ${
                            account.syncStatus === 'syncing' ? 'animate-spin' : ''
                          }`}
                        />
                        {account.syncStatus === 'syncing'
                          ? 'Sincronizando...'
                          : 'Sincronizar agora'}
                      </button>
                    }
                  />
                  <SettingRow
                    title="Sessão Google conectada"
                    description="Mantém o acesso direto à Orbe ao iniciar o Windows até que você encerre a sessão manualmente."
                    status="functional"
                    control={
                      <button
                        type="button"
                        disabled={signingOut}
                        onClick={async () => {
                          setSigningOut(true);
                          try {
                            await firebaseSignOut();
                            await bridge.authSignOut();
                            onClosePreview?.();
                          } finally {
                            setSigningOut(false);
                          }
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#111A16] border border-emerald-300/14 hover:bg-red-500/15 hover:border-red-400/35 hover:text-red-200 disabled:opacity-50 text-xs font-medium text-[#D6EAE0] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        {signingOut ? 'Saindo...' : 'Sair da conta'}
                      </button>
                    }
                  />
                  <SettingRow
                    title="Sincronização de notas e lembretes"
                    description="Replicação em nuvem de notas rápidas, lembretes e histórico de área de transferência entre computadores."
                    status="unavailable"
                    control={
                      <ToggleSwitch
                        checked={false}
                        disabled
                        label="Sincronização de notas e lembretes"
                      />
                    }
                  />
                </section>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Diálogo de confirmação para restaurar padrões */}
      {confirmReset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-[420px] rounded-2xl bg-[#0C1511] border border-emerald-300/20 p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex flex-col gap-1.5">
              <h2
                id="reset-dialog-title"
                className="font-display text-lg font-semibold text-[#F2FAF6]"
              >
                Restaurar configurações padrão?
              </h2>
              <p className="text-xs text-[#94ACA0] leading-relaxed">
                Todas as preferências de comportamento, interface, posição, toques e atalho
                global voltarão aos valores originais. Suas notas, lembretes e itens copiados
                não serão apagados.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-4 py-2 rounded-xl bg-[#122019] border border-emerald-300/15 hover:text-white text-xs font-medium text-[#CBE0D5] cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReset()}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#1F1202] text-xs font-semibold cursor-pointer transition-colors"
              >
                Confirmar restauração
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
