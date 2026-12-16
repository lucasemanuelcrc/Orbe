import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { AppSettings, FocusState, PersistedData, ReminderItem } from './types.cjs';

const DEFAULT_SETTINGS: AppSettings = {
  autoExpandOnHover: true,
  hideInFullscreen: true,
  focusDefaultMinutes: 25,
  soundEnabled: true,
};

const DEFAULT_FOCUS: FocusState = {
  status: 'idle',
  durationSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  endTimeMs: null,
  completedAtMs: null,
};

function getDataFilePath(): string {
  return path.join(app.getPath('userData'), 'ilhinha-data.json');
}

export function createDefaultData(): PersistedData {
  return {
    settings: { ...DEFAULT_SETTINGS },
    focus: { ...DEFAULT_FOCUS },
    reminders: [],
  };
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
  try {
    if (!fs.existsSync(filePath)) {
      const defaults = createDefaultData();
      savePersistedData(defaults);
      return defaults;
    }
    const rawText = fs.readFileSync(filePath, 'utf-8');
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

    return { settings, focus, reminders };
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
