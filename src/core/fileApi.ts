import {
  assessPickedFile,
  browserFileAccept,
  isIosFilePicker,
  shouldReadAsText,
  type PickedKind,
  type PickPurpose,
} from './filePick';

export interface PickedFile {
  name: string;
  path?: string;
  text?: string;
  bytes?: Uint8Array;
  dataUrl?: string;
  mime?: string;
}

const MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
};

function ext(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

/** MIME type for images imported from disk (browser fallback and drag & drop). */
export function mimeForFile(name: string): string {
  return MIME[ext(name)] ?? 'application/octet-stream';
}

export const PROJECT_FILTER = [{ name: 'SunBurn Project', extensions: ['obrn'] }];
export const PROJECT_OPEN_FILTERS = [
  { name: 'SunBurn Project', extensions: ['obrn', 'ovbrn'] },
];

export const LIGHTBURN_FILTER = [
  { name: 'LightBurn Project', extensions: ['lbrn2', 'lbrn'] },
];
export const ARTWORK_FILTER = [
  { name: 'Artwork', extensions: ['svg', 'dxf', 'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'] },
  { name: 'All Files', extensions: ['*'] },
];

export function isElectron(): boolean {
  return typeof window !== 'undefined' && !!window.openburn?.isElectron;
}

export type PickOutcome =
  | { ok: true; file: PickedFile; kind: PickedKind }
  | { ok: false; message: string };

function outcomeFor(purpose: PickPurpose, file: PickedFile): PickOutcome {
  const verdict = assessPickedFile(purpose, file);
  if (!verdict.ok) return verdict;
  return { ok: true, file, kind: verdict.kind };
}

/**
 * Browser file picker. iOS cannot map custom extensions such as `.lbrn` to a
 * UTI, so an `accept` list greys those files out — on iOS the attribute is
 * omitted and the file is checked after the user picks it.
 *
 * `click()` runs before this function returns. iOS drops a programmatic click
 * that happens after an `await`, and it also ignores a click on an input that
 * is not in the document. Callers have to invoke this directly from the tap.
 * The File System Access API (`showOpenFilePicker`) is not used: iOS does not
 * implement it.
 */
/** Resolves the picker that is currently open, so a second tap does not leak it. */
let closeActivePick: ((result: PickOutcome | null) => void) | null = null;

function browserPick(purpose: PickPurpose): Promise<PickOutcome | null> {
  closeActivePick?.(null);

  const input = document.createElement('input');
  input.type = 'file';
  const accept = browserFileAccept(purpose, isIosFilePicker());
  if (accept) input.accept = accept;
  // In the document and inside the viewport. display:none or a negative
  // offset makes iOS ignore the programmatic click.
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  input.style.position = 'fixed';
  input.style.left = '0';
  input.style.top = '0';
  input.style.width = '1px';
  input.style.height = '1px';
  input.style.opacity = '0.01';
  document.body.appendChild(input);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: PickOutcome | null) => {
      if (settled) return;
      settled = true;
      if (closeActivePick === finish) closeActivePick = null;
      input.remove();
      resolve(result);
    };
    closeActivePick = finish;

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      void readBrowserFile(file)
        .then((picked) => finish(outcomeFor(purpose, picked)))
        .catch(() => finish({ ok: false, message: `Could not read "${file.name}".` }));
    });
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

async function readBrowserFile(file: File): Promise<PickedFile> {
  const name = file.name;
  const mime = file.type || '';
  if (!shouldReadAsText(name, mime)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = mime || mimeForFile(name);
    const dataUrl = await readAsDataUrl(bytes, type);
    return { name, bytes, dataUrl, mime: type };
  }
  return { name, text: await file.text(), mime };
}

export async function pickArtwork(): Promise<PickOutcome | null> {
  if (isElectron()) {
    const api = window.openburn!;
    const path = await api.openFile(ARTWORK_FILTER);
    if (!path) return null;
    const name = path.split(/[\\/]/).pop() ?? 'file';
    const e = ext(name);
    if (e === 'svg' || e === 'dxf') {
      return outcomeFor('artwork', { name, path, text: await api.readFile(path) });
    }
    const bin = await api.readBinary(path);
    const mime = mimeForFile(name);
    return outcomeFor('artwork', { name, path, mime, dataUrl: `data:${mime};base64,${bin.data}` });
  }
  return browserPick('artwork');
}

export async function pickProject(): Promise<PickOutcome | null> {
  if (isElectron()) {
    const api = window.openburn!;
    const path = await api.openFile([
      ...PROJECT_OPEN_FILTERS,
      ...LIGHTBURN_FILTER,
      { name: 'All Files', extensions: ['*'] },
    ]);
    if (!path) return null;
    const name = path.split(/[\\/]/).pop() ?? 'project.obrn';
    return outcomeFor('project', { name, path, text: await api.readFile(path) });
  }
  return browserPick('project');
}

export async function saveProjectFile(
  suggestedName: string,
  content: string,
  existingPath: string | null,
): Promise<string | null> {
  if (isElectron()) {
    const api = window.openburn!;
    let path = existingPath;
    if (!path) {
      const fileName = /\.(obrn|ovbrn)$/i.test(suggestedName) ? suggestedName : `${suggestedName}.obrn`;
      path = await api.saveFile({
        defaultPath: fileName,
        filters: PROJECT_FILTER,
      });
    }
    if (!path) return null;
    await api.writeFile(path, content);
    return path;
  }

  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const fileName = /\.(obrn|ovbrn)$/i.test(suggestedName) ? suggestedName : `${suggestedName}.obrn`;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return a.download;
}

export async function saveTextFile(
  suggestedName: string,
  content: string,
  extension: string,
  mime = 'text/plain',
  filters?: { name: string; extensions: string[] }[],
): Promise<boolean> {
  if (isElectron()) {
    const api = window.openburn!;
    const path = await api.saveFile({
      defaultPath: suggestedName,
      filters: filters ?? [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
    if (!path) return false;
    await api.writeFile(path, content);
    return true;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

export function readAsDataUrl(bytes: Uint8Array, mime: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Load a file bundled in `public/`. In the packaged app the renderer is loaded
 * over file://, where fetch() cannot read local files, so we go through IPC.
 */
export async function loadBinaryAsset(relativePath: string): Promise<ArrayBuffer> {
  const rel = relativePath.replace(/^\/+/, '');
  if (isElectron() && window.location.protocol === 'file:') {
    const b64 = await window.openburn!.readAppAsset(rel);
    return base64ToArrayBuffer(b64);
  }
  const url = `${import.meta.env.BASE_URL}${rel}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${relativePath} (${res.status})`);
  return res.arrayBuffer();
}
