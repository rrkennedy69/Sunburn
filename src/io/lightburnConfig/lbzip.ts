import { unzipSync } from 'fflate';
import { fileBaseName, fileExtension, looksLikeZip } from './text';

const MAX_ENTRIES = 250;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 24 * 1024 * 1024;

export interface UnpackedFile {
  name: string;
  bytes: Uint8Array;
}

export interface UnpackResult {
  files: UnpackedFile[];
  skipped: { file: string; reason: string }[];
  error?: string;
}

const KEEP_EXT = new Set(['lbdev', 'lbprefs', 'clb', 'lbset', 'ini', 'json', 'xml']);

export function unpackLbzip(bytes: Uint8Array, source = 'bundle.lbzip'): UnpackResult {
  if (!looksLikeZip(bytes)) {
    return { files: [], skipped: [], error: `${source} is not a LightBurn bundle (ZIP) file.` };
  }

  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(bytes);
  } catch {
    return { files: [], skipped: [], error: `${source} could not be unpacked.` };
  }

  const files: UnpackedFile[] = [];
  const skipped: { file: string; reason: string }[] = [];
  let total = 0;
  const names = Object.keys(unzipped);

  if (names.length > MAX_ENTRIES) {
    return { files: [], skipped: [], error: `${source} contains too many files to import safely.` };
  }

  for (const rawName of names) {
    const name = fileBaseName(rawName);
    if (!name || rawName.endsWith('/')) continue;
    const data = unzipped[rawName];
    if (!data) continue;
    if (data.byteLength > MAX_FILE_BYTES) {
      skipped.push({ file: `${source} → ${name}`, reason: 'This file is too large to import.' });
      continue;
    }
    total += data.byteLength;
    if (total > MAX_TOTAL_BYTES) {
      return { files: [], skipped, error: `${source} is too large to import safely.` };
    }

    const ext = fileExtension(name);
    const lower = name.toLowerCase();
    if (lower === 'prefs.ini' || lower === 'defaultprefs.ini' || KEEP_EXT.has(ext)) {
      if (isIgnorableBundleFile(lower, ext)) {
        skipped.push({ file: `${source} → ${name}`, reason: skipReason(lower, ext) });
        continue;
      }
      files.push({ name, bytes: data });
      continue;
    }
    skipped.push({ file: `${source} → ${name}`, reason: skipReason(lower, ext) });
  }

  if (files.length === 0 && skipped.length === 0) {
    return { files: [], skipped: [], error: `${source} is empty.` };
  }
  return { files, skipped };
}

function isIgnorableBundleFile(lower: string, ext: string): boolean {
  if (lower.includes('manifest')) return true;
  if (ext === 'json' && lower.includes('manifest')) return true;
  return false;
}

function skipReason(lower: string, ext: string): string {
  if (lower.includes('manifest')) return 'The bundle manifest is not needed in SunBurn.';
  if (ext === 'lbart' || lower.includes('art')) return 'Art libraries are not imported.';
  if (lower.includes('hotkey')) return 'Custom hotkeys are not imported.';
  if (lower.includes('materialtest') || lower.includes('material-test')) {
    return 'Material test presets are not imported.';
  }
  if (lower.includes('imagepreset') || lower.includes('image-preset')) {
    return 'Image presets are not imported.';
  }
  if (ext === 'lbrn' || ext === 'lbrn2') {
    return 'Project files inside a bundle are not opened here. Use File → Open LightBurn Project.';
  }
  return `SunBurn does not import .${ext || 'unknown'} files from a bundle.`;
}
