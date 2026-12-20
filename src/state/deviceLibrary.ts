import type { ParsedDevice } from '@/io/lightburnConfig/types';
import { uniqueName } from '@/io/lightburnConfig/text';

export const DEVICE_LIBRARY_KEY = 'sunburn.devices.v1';
export const DEVICES_UPDATED_EVENT = 'sunburn:devices-updated';

export interface StoredDevice extends ParsedDevice {
  importedAt: string;
}

export interface DeviceLibrary {
  devices: StoredDevice[];
  activeId: string | null;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

export function emptyDeviceLibrary(): DeviceLibrary {
  return { devices: [], activeId: null };
}

export function loadDeviceLibrary(storage: KeyValueStore | null = defaultStorage()): DeviceLibrary {
  try {
    const raw = storage?.getItem(DEVICE_LIBRARY_KEY);
    if (!raw) return emptyDeviceLibrary();
    const parsed = JSON.parse(raw) as Partial<DeviceLibrary>;
    const devices = Array.isArray(parsed.devices) ? parsed.devices.filter(isStoredDevice) : [];
    const activeId = typeof parsed.activeId === 'string' && devices.some((d) => d.id === parsed.activeId)
      ? parsed.activeId
      : devices[0]?.id ?? null;
    return { devices, activeId };
  } catch {
    return emptyDeviceLibrary();
  }
}

export function saveDeviceLibrary(library: DeviceLibrary, storage: KeyValueStore | null = defaultStorage()): void {
  try {
    storage?.setItem(DEVICE_LIBRARY_KEY, JSON.stringify(library));
  } catch {
    /* storage may be unavailable */
  }
}

export function mergeDevices(existing: StoredDevice[], incoming: ParsedDevice[], now = new Date().toISOString()): StoredDevice[] {
  const next = [...existing];
  const names = next.map((d) => d.name);
  for (const device of incoming) {
    const name = uniqueName(device.name, names);
    names.push(name);
    next.push({ ...device, name, importedAt: now });
  }
  return next;
}

function isStoredDevice(value: unknown): value is StoredDevice {
  if (!value || typeof value !== 'object') return false;
  const d = value as Partial<StoredDevice>;
  return typeof d.id === 'string' && typeof d.name === 'string' && Number.isFinite(d.width) && Number.isFinite(d.height);
}

function defaultStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
