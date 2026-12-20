import { parseClb } from './clb';
import { detectConfigKind } from './detect';
import { parseLbdev } from './lbdev';
import { parseLbprefs } from './lbprefs';
import { parseLbset } from './lbset';
import { unpackLbzip } from './lbzip';
import type { ConfigFileInput, ImportPreview, ParsedDevice, ParsedMachineSettings, ParsedMaterial, SkipNote } from './types';
import { bytesToText, fileBaseName } from './text';

export function emptyPreview(): ImportPreview {
  return {
    sources: [],
    devices: [],
    preferences: null,
    materials: [],
    machineSettings: [],
    skipped: [],
    errors: [],
  };
}

export function parseLightBurnConfigFiles(files: ConfigFileInput[]): ImportPreview {
  const preview = emptyPreview();
  if (files.length === 0) {
    preview.errors.push('No files were selected.');
    return preview;
  }

  for (const file of files) {
    ingestFile(file, preview);
  }

  preview.devices = dedupeDevices(preview.devices);
  if (
    preview.devices.length === 0 &&
    !preview.preferences &&
    preview.materials.length === 0 &&
    preview.machineSettings.length === 0 &&
    preview.errors.length === 0
  ) {
    preview.errors.push('None of the selected files contained LightBurn devices, preferences, materials, or machine settings.');
  }
  return preview;
}

function ingestFile(file: ConfigFileInput, preview: ImportPreview): void {
  const name = fileBaseName(file.name) || 'file';
  preview.sources.push(name);
  const kind = detectConfigKind(name, file.bytes);
  if (!kind) {
    preview.skipped.push({
      file: name,
      reason: 'This file is not a LightBurn bundle, device, preferences, material library, or machine settings file.',
    });
    return;
  }

  if (kind === 'lbzip') {
    const unpacked = unpackLbzip(file.bytes, name);
    if (unpacked.error) preview.errors.push(unpacked.error);
    preview.skipped.push(...unpacked.skipped);
    if (unpacked.files.length === 0 && !unpacked.error) {
      preview.errors.push(`${name} did not contain any LightBurn configuration files SunBurn can read.`);
    }
    for (const inner of unpacked.files) {
      ingestUnpacked(inner.name, inner.bytes, preview, name);
    }
    return;
  }

  ingestUnpacked(name, file.bytes, preview);
}

function ingestUnpacked(name: string, bytes: Uint8Array, preview: ImportPreview, bundle?: string): void {
  const label = bundle ? `${bundle} → ${name}` : name;
  const kind = detectConfigKind(name, bytes);
  const text = bytesToText(bytes);

  if (kind === 'lbzip') {
    preview.skipped.push({ file: label, reason: 'Nested bundles are not unpacked.' });
    return;
  }
  if (kind === 'lbdev') {
    const parsed = parseLbdev(text, label);
    if (parsed.error) preview.errors.push(parsed.error);
    preview.devices.push(...parsed.devices);
    for (const device of parsed.devices) {
      for (const note of device.notes) preview.skipped.push({ file: label, reason: note });
    }
    return;
  }
  if (kind === 'lbprefs') {
    const parsed = parseLbprefs(text, label);
    if (parsed.error) {
      preview.errors.push(parsed.error);
      return;
    }
    if (parsed.prefs) {
      preview.preferences = mergePreferences(preview.preferences, parsed.prefs);
      preview.devices.push(...parsed.prefs.devices);
      if (parsed.prefs.skippedKeys.length > 0) {
        preview.skipped.push({
          file: label,
          reason: `Some LightBurn preferences have no matching SunBurn setting and were left out (${parsed.prefs.skippedKeys.slice(0, 6).join(', ')}${parsed.prefs.skippedKeys.length > 6 ? ', …' : ''}).`,
        });
      }
    }
    return;
  }
  if (kind === 'clb') {
    const parsed = parseClb(text, label);
    if (parsed.error) preview.errors.push(parsed.error);
    preview.materials.push(...parsed.materials);
    for (const note of parsed.notes) preview.skipped.push({ file: label, reason: note });
    return;
  }
  if (kind === 'lbset') {
    const parsed = parseLbset(text, label);
    if (parsed.error) preview.errors.push(parsed.error);
    if (parsed.settings) preview.machineSettings.push(parsed.settings);
    return;
  }

  preview.skipped.push({
    file: label,
    reason: 'This file is not a LightBurn configuration file SunBurn can import.',
  });
}

function mergePreferences(
  current: ImportPreview['preferences'],
  next: NonNullable<ImportPreview['preferences']>,
): NonNullable<ImportPreview['preferences']> {
  if (!current) return next;
  return {
    mapped: { ...current.mapped, ...next.mapped, notes: [...current.mapped.notes, ...next.mapped.notes] },
    devices: [...current.devices, ...next.devices],
    skippedKeys: [...new Set([...current.skippedKeys, ...next.skippedKeys])],
  };
}

function dedupeDevices(devices: ParsedDevice[]): ParsedDevice[] {
  const seen = new Set<string>();
  const out: ParsedDevice[] = [];
  for (const device of devices) {
    const key = `${device.name.toLowerCase()}|${device.controller.toLowerCase()}|${device.width}x${device.height}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(device);
  }
  return out;
}

export function previewHasImportableData(preview: ImportPreview): boolean {
  return (
    preview.devices.length > 0 ||
    !!preview.preferences ||
    preview.materials.length > 0 ||
    preview.machineSettings.length > 0
  );
}

export type { ParsedDevice, ParsedMachineSettings, ParsedMaterial, SkipNote };
