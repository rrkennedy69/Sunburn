import type { ParsedMaterial } from './types';
import { newId } from './text';

export function looksLikeClb(text: string): boolean {
  return /<LightBurnLibrary[\s>]/i.test(text.replace(/^\uFEFF/, '').slice(0, 4000));
}

export function parseClb(text: string, source = 'library.clb'): { materials: ParsedMaterial[]; error?: string; notes: string[] } {
  const xml = text.replace(/^\uFEFF/, '');
  if (!looksLikeClb(xml)) {
    return { materials: [], error: `${source} is not a LightBurn material library.`, notes: [] };
  }
  if (typeof DOMParser === 'undefined') {
    return { materials: [], error: `${source} could not be parsed in this environment.`, notes: [] };
  }

  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) {
    return { materials: [], error: `${source} is not valid XML.`, notes: [] };
  }
  const root = doc.querySelector('LightBurnLibrary');
  if (!root) {
    return { materials: [], error: `${source} is missing a LightBurnLibrary root.`, notes: [] };
  }

  const materials: ParsedMaterial[] = [];
  const notes: string[] = [];
  const libraryName = root.getAttribute('DisplayName')?.trim();

  for (const material of Array.from(root.querySelectorAll(':scope > Material'))) {
    const materialName = material.getAttribute('name')?.trim() || libraryName || 'Material';
    for (const entry of Array.from(material.querySelectorAll(':scope > Entry'))) {
      const thicknessRaw = entry.getAttribute('Thickness') ?? '';
      const desc = entry.getAttribute('Desc')?.trim() ?? '';
      const noThick = entry.getAttribute('NoThickTitle')?.trim() ?? '';
      const thickness = formatThickness(thicknessRaw, noThick);
      const cuts = Array.from(entry.querySelectorAll(':scope > CutSetting'));
      if (cuts.length === 0) {
        notes.push(`${materialName}${desc ? ` / ${desc}` : ''} has no cut settings and was skipped.`);
        continue;
      }
      for (const cut of cuts) {
        const parsed = parseCutSetting(cut, materialName, thickness, desc);
        if (parsed) materials.push(parsed);
        else notes.push(`${materialName} has a cut setting SunBurn could not read.`);
      }
    }
  }

  if (materials.length === 0) {
    return { materials: [], error: `${source} does not contain any usable material presets.`, notes };
  }
  return { materials, notes };
}

function parseCutSetting(
  cut: Element,
  materialName: string,
  thickness: string,
  desc: string,
): ParsedMaterial | null {
  const type = (cut.getAttribute('type') || 'Cut').trim();
  const speed = num(cut, 'speed', 20);
  const power = num(cut, 'maxPower', 50);
  if (!Number.isFinite(speed) || !Number.isFinite(power)) return null;
  const mode: 'line' | 'fill' = /scan|image|offset/i.test(type) ? 'fill' : 'line';
  const name = desc ? `${materialName} — ${desc}` : materialName;
  return {
    id: newId('mat'),
    name,
    thickness,
    description: desc,
    speed,
    power,
    minPower: num(cut, 'minPower', power),
    passes: Math.max(1, Math.round(num(cut, 'numPasses', 1))),
    mode,
    interval: num(cut, 'interval', 0.1),
    kerf: num(cut, 'kerf', 0),
    zOffset: num(cut, 'zOffset', 0),
    airAssist: bool(cut, 'runBlower', true),
    cutType: type,
  };
}

function formatThickness(raw: string, noThickTitle: string): string {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) {
    const rounded = Math.round(n * 1000) / 1000;
    return `${rounded} mm`;
  }
  if (noThickTitle) return noThickTitle;
  return '';
}

function childValue(el: Element, tag: string): string | undefined {
  const node = el.querySelector(`:scope > ${tag}`);
  if (!node) return undefined;
  return node.getAttribute('Value') ?? node.textContent ?? undefined;
}

function num(el: Element, tag: string, fallback: number): number {
  const raw = childValue(el, tag);
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function bool(el: Element, tag: string, fallback: boolean): boolean {
  const raw = childValue(el, tag);
  if (raw === undefined || raw === '') return fallback;
  if (raw === '1' || raw.toLowerCase() === 'true') return true;
  if (raw === '0' || raw.toLowerCase() === 'false') return false;
  return fallback;
}
