import type { ParsedMachineSettings } from '@/io/lightburnConfig/types';
import { uniqueName } from '@/io/lightburnConfig/text';

export const MACHINE_SETTINGS_KEY = 'sunburn.machineSettings.v1';
export const MACHINE_SETTINGS_UPDATED_EVENT = 'sunburn:machine-settings-updated';

export interface StoredMachineSettings extends ParsedMachineSettings {
  importedAt: string;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

export function loadMachineSettings(storage: KeyValueStore | null = defaultStorage()): StoredMachineSettings[] {
  try {
    const raw = storage?.getItem(MACHINE_SETTINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStored);
  } catch {
    return [];
  }
}

export function saveMachineSettings(
  settings: StoredMachineSettings[],
  storage: KeyValueStore | null = defaultStorage(),
): void {
  try {
    storage?.setItem(MACHINE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage may be unavailable */
  }
}

export function mergeMachineSettings(
  existing: StoredMachineSettings[],
  incoming: ParsedMachineSettings[],
  now = new Date().toISOString(),
): StoredMachineSettings[] {
  const next = [...existing];
  const names = next.map((s) => s.name);
  for (const item of incoming) {
    const name = uniqueName(item.name, names);
    names.push(name);
    next.push({ ...item, name, importedAt: now });
  }
  return next;
}

function isStored(value: unknown): value is StoredMachineSettings {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<StoredMachineSettings>;
  return typeof s.id === 'string' && typeof s.name === 'string' && Array.isArray(s.settings);
}

function defaultStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
