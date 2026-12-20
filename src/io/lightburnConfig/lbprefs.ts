import type { Units } from '@/types/document';
import { parseDeviceList, looksLikePrefsRoot } from './lbdev';
import type { MappedPreferences, ParsedPreferences } from './types';
import { asBoolean, asNumber, asRecord, parseJsonObject } from './text';

const MAPPED_KEYS = new Set([
  'units',
  'Units',
  'GridSpacing',
  'GridSnapEnabled',
  'ObjSnapEnabled',
  'MoveJogDistance',
  'MoveJogSpeed',
  'MoveJogZSpeed',
  'LockAspect',
  'DeviceList',
]);

export function parseLbprefs(text: string, source = 'prefs.ini'): { prefs: ParsedPreferences | null; error?: string } {
  const data = parseJsonObject(text);
  if (!data) return { prefs: null, error: `${source} is not valid JSON.` };
  if (!looksLikePrefsRoot(data) && !Array.isArray(data.DeviceList)) {
    return { prefs: null, error: `${source} does not look like LightBurn preferences.` };
  }

  const settings = firstDeviceSettings(data);
  const mapped = mapPreferences(data, settings);
  const devices = parseDeviceList(data, source);
  const skippedKeys = Object.keys(data)
    .filter((key) => !MAPPED_KEYS.has(key) && !key.startsWith('DockState_'))
    .slice(0, 12);

  return {
    prefs: {
      mapped,
      devices,
      skippedKeys,
    },
  };
}

export function looksLikeLbprefs(text: string): boolean {
  const data = parseJsonObject(text);
  return !!data && looksLikePrefsRoot(data);
}

function firstDeviceSettings(data: Record<string, unknown>): Record<string, unknown> | null {
  if (!Array.isArray(data.DeviceList) || data.DeviceList.length === 0) return asRecord(data.Settings);
  const first = asRecord(data.DeviceList[0]);
  return first ? asRecord(first.Settings) : null;
}

function mapPreferences(
  data: Record<string, unknown>,
  deviceSettings: Record<string, unknown> | null,
): MappedPreferences {
  const notes: string[] = [];
  const units = mapUnits(data.units ?? data.Units ?? deviceSettings?.Units);
  const gridSize = asNumber(data.GridSpacing) ?? asNumber(deviceSettings?.GridSpacing);
  const snapToGrid = asBoolean(data.GridSnapEnabled) ?? asBoolean(deviceSettings?.GridSnapEnabled);
  const snapToObjects = asBoolean(data.ObjSnapEnabled) ?? asBoolean(deviceSettings?.ObjSnapEnabled);
  const jogDistanceMm = asNumber(data.MoveJogDistance);
  const jogSpeed = asNumber(data.MoveJogSpeed);
  const zSpeed = asNumber(data.MoveJogZSpeed);
  const lockAspect = asBoolean(data.LockAspect);

  let jogSpeedMmPerMin: number | undefined;
  if (jogSpeed !== undefined && jogSpeed > 0) {
    // LightBurn stores MoveJogSpeed in millimetres per second.
    jogSpeedMmPerMin = Math.round(jogSpeed * 60);
    notes.push(`Jog speed ${trimNum(jogSpeed)} mm/s was imported as ${jogSpeedMmPerMin} mm/min.`);
  }

  let zFeedRateMmPerMin: number | undefined;
  if (zSpeed !== undefined && zSpeed > 0) {
    zFeedRateMmPerMin = Math.round(zSpeed * 60);
    notes.push(`Z jog speed ${trimNum(zSpeed)} mm/s was imported as ${zFeedRateMmPerMin} mm/min.`);
  }

  if (units === 'in') notes.push('Display units were set to inches.');
  if (units === 'mm') notes.push('Display units were set to millimetres.');

  return {
    units,
    gridSize: gridSize && gridSize > 0 ? gridSize : undefined,
    snapToGrid,
    snapToObjects,
    jogDistanceMm: jogDistanceMm && jogDistanceMm > 0 ? jogDistanceMm : undefined,
    jogSpeedMmPerMin,
    zFeedRateMmPerMin,
    lockAspect,
    notes,
  };
}

function mapUnits(value: unknown): Units | undefined {
  const n = asNumber(value);
  if (n === 1) return 'in';
  if (n === 0) return 'mm';
  if (typeof value === 'string') {
    const v = value.toLowerCase();
    if (v === 'in' || v === 'inch' || v === 'inches') return 'in';
    if (v === 'mm' || v === 'millimeter' || v === 'millimetre') return 'mm';
  }
  return undefined;
}

function trimNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}
