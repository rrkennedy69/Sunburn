import type { ParsedDevice } from './types';
import { asBoolean, asNumber, asRecord, asString, newId, parseJsonObject } from './text';

const GRBL_CONTROLLERS = /^(grbl|grbl-m3|grbl-lpc)/i;

export function isGrblController(name: string): boolean {
  return GRBL_CONTROLLERS.test(name.trim()) || /\bgrbl\b/i.test(name);
}

export function mapCutOrigin(value: unknown): { origin: 'bottom-left' | 'top-left'; note?: string } {
  const n = asNumber(value);
  if (n === undefined) return { origin: 'bottom-left' };
  if (n === 0) return { origin: 'bottom-left' };
  if (n === 2) return { origin: 'top-left' };
  if (n === 1 || n === 3) {
    return {
      origin: n === 3 ? 'top-left' : 'bottom-left',
      note: 'LightBurn origin is on the right side of the bed. SunBurn uses a left-side origin, so the matching left corner was kept.',
    };
  }
  if (n === 4) {
    return {
      origin: 'bottom-left',
      note: 'LightBurn origin is the centre of the bed. SunBurn uses a corner origin, so bottom-left was kept.',
    };
  }
  return { origin: 'bottom-left' };
}

export function parseDeviceList(data: unknown, source = 'device'): ParsedDevice[] {
  const root = asRecord(data);
  const list = root && Array.isArray(root.DeviceList) ? root.DeviceList : Array.isArray(data) ? data : null;
  if (!list) return [];
  const devices: ParsedDevice[] = [];
  for (const entry of list) {
    const parsed = parseDeviceEntry(entry, source);
    if (parsed) devices.push(parsed);
  }
  return devices;
}

export function parseLbdev(text: string, source = 'device.lbdev'): { devices: ParsedDevice[]; error?: string } {
  const data = parseJsonObject(text);
  if (!data) return { devices: [], error: `${source} is not valid JSON.` };
  const devices = parseDeviceList(data, source);
  if (devices.length === 0) {
    return { devices: [], error: `${source} does not contain a LightBurn DeviceList.` };
  }
  return { devices };
}

function parseDeviceEntry(entry: unknown, source: string): ParsedDevice | null {
  const rec = asRecord(entry);
  if (!rec) return null;
  const settings = asRecord(rec.Settings) ?? {};
  const display = asString(rec.DisplayName)?.trim();
  const controller = asString(rec.Name)?.trim() || asString(rec.ProfilePath)?.trim() || 'Unknown';
  const name = display || controller || 'Imported device';
  const width = asNumber(rec.Width);
  const height = asNumber(rec.Height);
  if (width === undefined || height === undefined || width <= 0 || height <= 0) return null;

  const origin = mapCutOrigin(settings.CutOrigin ?? rec.Origin ?? rec.CutOrigin);
  const liveControl = isGrblController(controller);
  const notes: string[] = [];
  if (!liveControl) {
    notes.push(
      `${name} uses a ${controller} controller. The name and bed size were imported. Live laser control in SunBurn currently supports GRBL.`,
    );
  }
  if (origin.note) notes.push(origin.note);

  const baud = asNumber(settings.BaudRate) ?? 115200;
  const maxS = asNumber(settings.S_Scale) ?? asNumber(settings.SValueMax) ?? asNumber(rec.SValueMax) ?? 1000;
  const home =
    asBoolean(rec.HomeOnStartup) ??
    asBoolean(rec.AutoHome) ??
    asBoolean(settings.HomeOnStartup) ??
    asBoolean(settings.AutoHome) ??
    false;
  const rapidMmPerSec = asNumber(settings.Sim_RapidSpeed);
  const rapidRate = rapidMmPerSec && rapidMmPerSec > 0 ? Math.round(rapidMmPerSec * 60) : undefined;

  return {
    id: newId('dev'),
    name,
    controller,
    liveControl,
    width,
    height,
    origin: origin.origin,
    originNote: origin.note,
    baudRate: baud > 0 ? baud : 115200,
    maxS: maxS > 0 ? maxS : 1000,
    enableZ: asBoolean(settings.EnableZ) ?? asBoolean(rec.EnableZ) ?? false,
    relativeZOnly: asBoolean(settings.RelativeZOnly) ?? asBoolean(rec.RelativeZOnly) ?? false,
    optimizeZ: asBoolean(settings.OptimizeZ) ?? asBoolean(rec.OptimizeZ) ?? false,
    startGCode: asString(settings.StartGCode) ?? asString(rec.StartGCode) ?? '',
    endGCode: asString(settings.EndGCode) ?? asString(rec.EndGCode) ?? '',
    homeOnStartup: home,
    airAssistM7: asBoolean(settings.AirAssistM7) ?? false,
    rapidRate,
    notes,
  };
}

export function looksLikeLbdev(text: string): boolean {
  const data = parseJsonObject(text);
  if (!data) return false;
  if (!Array.isArray(data.DeviceList)) return false;
  return !looksLikePrefsRoot(data);
}

export function looksLikePrefsRoot(data: Record<string, unknown>): boolean {
  return (
    'GridSpacing' in data ||
    'MoveJogDistance' in data ||
    'MoveJogSpeed' in data ||
    'Language' in data ||
    'units' in data ||
    'LockAspect' in data
  );
}
