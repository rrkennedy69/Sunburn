import type { GrblSetting, ParsedMachineSettings } from './types';
import { asNumber, asRecord, asString, newId, parseJsonObject } from './text';

export function looksLikeLbset(text: string): boolean {
  const data = parseJsonObject(text);
  if (!data) return false;
  if (!Array.isArray(data.Settings)) return false;
  const first = asRecord(data.Settings[0]);
  return !!first && ('ID' in first || 'Desc' in first) && 'Value' in first;
}

export function parseLbset(text: string, source = 'machine.lbset'): { settings: ParsedMachineSettings | null; error?: string } {
  const data = parseJsonObject(text);
  if (!data) return { settings: null, error: `${source} is not valid JSON.` };
  if (!looksLikeLbset(text)) {
    return { settings: null, error: `${source} does not look like LightBurn machine settings.` };
  }

  const settings: GrblSetting[] = [];
  for (const entry of data.Settings as unknown[]) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const key = grblKeyFromId(asString(rec.ID) ?? '', asString(rec.Desc) ?? '');
    if (key === undefined) continue;
    const value = rec.Value;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue;
    settings.push({
      key,
      desc: asString(rec.Desc) ?? `$${key}`,
      value,
    });
  }

  if (settings.length === 0) {
    return { settings: null, error: `${source} does not contain any GRBL $ settings.` };
  }

  const byKey = new Map(settings.map((s) => [s.key, s]));
  const notes: string[] = [];
  const maxS = numeric(byKey.get(30)?.value);
  const bedWidth = numeric(byKey.get(130)?.value);
  const bedHeight = numeric(byKey.get(131)?.value);
  const laser = byKey.get(32)?.value;
  const laserMode = typeof laser === 'boolean' ? laser : numeric(laser) === 1;

  if (maxS !== undefined) notes.push(`$30 max S-value is ${maxS}.`);
  if (bedWidth !== undefined && bedHeight !== undefined) {
    notes.push(`$130/$131 bed travel is ${bedWidth} × ${bedHeight} mm.`);
  }
  notes.push('Machine settings are stored with the imported configuration. SunBurn does not write firmware $ values to the laser.');

  return {
    settings: {
      id: newId('lbset'),
      name: asString(data.Name)?.trim() || source,
      settings,
      maxS,
      bedWidth,
      bedHeight,
      laserMode: laser === undefined ? undefined : laserMode,
      notes,
    },
  };
}

function grblKeyFromId(id: string, desc: string): number | undefined {
  const fromDesc = /\$(\d+)/.exec(desc);
  if (fromDesc) return Number(fromDesc[1]);
  const hex = /^0x([0-9a-f]+)$/i.exec(id.trim());
  if (hex) {
    const raw = Number.parseInt(hex[1], 16);
    // Per-axis flags pack the axis in the high bits (0x20000 = X $2).
    return raw & 0xff;
  }
  const n = asNumber(id);
  return n;
}

function numeric(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}
