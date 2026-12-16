import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import {
  AppSettings,
  FocusState,
  IslandPositionConfig,
  PersistedData,
  PositionPreset,
  ReminderItem,
} from './types.cjs';

const VALID_PRESETS: PositionPreset[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

const DEFAULT_POSITION: IslandPositionConfig = {
  mode: 'preset',
  preset: 'top-center',
  x: 0,
  y: 0,
};

const DEFAULT_SETTINGS: AppSettings = {
  autoExpandOnHover: false,
  hideInFullscreen: true,
  focusDefaultMinutes: 25,
  soundEnabled: true,
  position: { ...DEFAULT_POSITION },
};

const DEFAULT_FOCUS: FocusState = {
  status: 'idle',
  durationSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  endTimeMs: null,
  completedAtMs: null,
};

function getDataFilePath(): string {
  return path.join(app.getPath('userData'), 'orbe-data.json');
}

function getLegacyDataFilePath(): string {
  return path.join(app.getPath('userData'), 'ilhinha-data.json');
}

export function createDefaultData(): PersistedData {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      position: { ...DEFAULT_POSITION },
    },
    focus: { ...DEFAULT_FOCUS },
    reminders: [],
  };
}

function sanitizePosition(raw: unknown): IslandPositionConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_POSITION };
  }
  const p = raw as Record<string, unknown>;
  const mode = p.mode === 'manual' ? 'manual' : 'preset';
  const preset =
    typeof p.preset === 'string' && VALID_PRESETS.includes(p.preset as PositionPreset)
      ? (p.preset as PositionPreset)
      : 'top-center';
  const x = typeof p.x === 'number' && Number.isFinite(p.x) ? Math.max(0, Math.round(p.x)) : 0;
  const y = typeof p.y === 'number' && Number.isFinite(p.y) ? Math.max(0, Math.round(p.y)) : 0;
  return { mode, preset, x, y };
}

function sanitizeReminder(raw: unknown): ReminderItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.text !== 'string') return null;
  const repeat =
    r.repeat === 'daily' || r.repeat === 'weekdays' || r.repeat === 'none'
      ? r.repeat
      : 'none';
  return {
    id: r.id,
    text: r.text.trim(),
    dateISO: typeof r.dateISO === 'string' ? r.dateISO : new Date().toISOString().slice(0, 10),
    timeHHMM: typeof r.timeHHMM === 'string' ? r.timeHHMM : '09:00',
    repeat,
    completedAtMs: typeof r.completedAtMs === 'number' ? r.completedAtMs : null,
    snoozedUntilMs: typeof r.snoozedUntilMs === 'number' ? r.snoozedUntilMs : null,
    overdue: Boolean(r.overdue),
    createdAtMs: typeof r.createdAtMs === 'number' ? r.createdAtMs : Date.now(),
  };
}

export function loadPersistedData(): PersistedData {
  const filePath = getDataFilePath();
  const legacyPath = getLegacyDataFilePath();
  try {
    let sourcePath = filePath;
    if (!fs.existsSync(filePath)) {
      if (fs.existsSync(legacyPath)) {
        sourcePath = legacyPath;
      } else {
        const defaults = createDefaultData();
        savePersistedData(defaults);
        return defaults;
      }
    }

    const rawText = fs.readFileSync(sourcePath, 'utf-8');
    const parsed = JSON.parse(rawText) as Partial<PersistedData>;

    const focusMinutes =
      typeof parsed.settings?.focusDefaultMinutes === 'number' &&
      parsed.settings.focusDefaultMinutes >= 1 &&
      parsed.settings.focusDefaultMinutes <= 180
        ? Math.round(parsed.settings.focusDefaultMinutes)
        : DEFAULT_SETTINGS.focusDefaultMinutes;

    const settings: AppSettings = {
      autoExpandOnHover:
        typeof parsed.settings?.autoExpandOnHover === 'boolean'
          ? parsed.settings.autoExpandOnHover
          : DEFAULT_SETTINGS.autoExpandOnHover,
      hideInFullscreen:
        typeof parsed.settings?.hideInFullscreen === 'boolean'
          ? parsed.settings.hideInFullscreen
          : DEFAULT_SETTINGS.hideInFullscreen,
      focusDefaultMinutes: focusMinutes,
      soundEnabled:
        typeof parsed.settings?.soundEnabled === 'boolean'
          ? parsed.settings.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      position: sanitizePosition(parsed.settings?.position),
    };

    const rawFocus = parsed.focus;
    const focusStatus =
      rawFocus?.status === 'running' || rawFocus?.status === 'paused' || rawFocus?.status === 'idle'
        ? rawFocus.status
        : 'idle';
    const durationSeconds =
      typeof rawFocus?.durationSeconds === 'number' && rawFocus.durationSeconds >= 60
        ? rawFocus.durationSeconds
        : settings.focusDefaultMinutes * 60;
    const remainingSeconds =
      typeof rawFocus?.remainingSeconds === 'number' && rawFocus.remainingSeconds >= 0
        ? rawFocus.remainingSeconds
        : durationSeconds;

    const focus: FocusState = {
      status: focusStatus,
      durationSeconds,
      remainingSeconds,
      endTimeMs: typeof rawFocus?.endTimeMs === 'number' ? rawFocus.endTimeMs : null,
      completedAtMs: typeof rawFocus?.completedAtMs === 'number' ? rawFocus.completedAtMs : null,
    };

    const reminders = Array.isArray(parsed.reminders)
      ? parsed.reminders.map(sanitizeReminder).filter((x): x is ReminderItem => x !== null)
      : [];

    const result = { settings, focus, reminders };
    if (sourcePath === legacyPath) {
      savePersistedData(result);
    }
    return result;
  } catch {
    return createDefaultData();
  }
}

export function savePersistedData(data: PersistedData): void {
  const filePath = getDataFilePath();
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Evita derrubar o app se houver falha pontual de escrita no disco
  }
}
