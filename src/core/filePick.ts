import { dropKindForFile, fileExtension, type DropKind } from './dropRouting';

export type PickPurpose = 'project' | 'artwork';

export type PickedKind = 'project' | 'lightburn' | 'svg' | 'dxf' | 'image';

export interface FilePickerNavigator {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

export interface FileSnapshot {
  name: string;
  text?: string;
  mime?: string;
  bytes?: Uint8Array;
  dataUrl?: string;
}

export type PickAssessment =
  | { ok: true; kind: PickedKind }
  | { ok: false; message: string };

/** Desktop `<input accept>` values. iOS gets an empty string, meaning no attribute. */
export const PROJECT_ACCEPT = '.obrn,.ovbrn,.json,.lbrn,.lbrn2';
export const ARTWORK_ACCEPT = '.svg,.dxf,.png,.jpg,.jpeg,.gif,.bmp,.webp';

/**
 * iPhone, iPad, and iPod, including iPadOS when it requests the desktop site.
 * That mode reports a Macintosh user agent, but `platform` stays `MacIntel`
 * and `maxTouchPoints` is greater than 1. A real Mac trackpad reports 0 or 1.
 */
export function isIosFilePicker(nav: FilePickerNavigator = currentNavigator()): boolean {
  const ua = nav.userAgent ?? '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

export function browserFileAccept(purpose: PickPurpose, ios: boolean): string {
  if (ios) return '';
  return purpose === 'project' ? PROJECT_ACCEPT : ARTWORK_ACCEPT;
}

/**
 * Text formats are read with `File.text()`. Raster images are read with
 * `arrayBuffer()`. An unknown name is text unless the browser already knows
 * it is a raster image (iOS photos often have no usable extension).
 */
export function shouldReadAsText(name: string, mime = ''): boolean {
  const kind = dropKindForFile(name);
  if (kind === 'image') return false;
  if (kind !== 'unsupported') return true;
  return !isRasterMime(mime);
}

/** Extension first; content only when the name does not say what the file is. */
export function incomingKind(file: FileSnapshot): DropKind {
  const byName = dropKindForFile(file.name);
  if (byName !== 'unsupported') return byName;
  const sniffed = sniffKind(file);
  return sniffed ?? 'unsupported';
}

export function assessPickedFile(purpose: PickPurpose, file: FileSnapshot): PickAssessment {
  const ext = fileExtension(file.name);
  const fromName = kindFromExtension(ext);
  let kind: PickedKind | null;

  if (fromName === 'json') {
    kind = looksLikeProjectText(file.text)
      ? 'project'
      : looksLikeLightBurn(file.text)
        ? 'lightburn'
        : null;
  } else if (fromName) {
    kind = fromName;
  } else {
    kind = sniffKind(file);
  }

  if (!kind) return rejected(purpose, file.name);
  if (contentConflicts(kind, file)) return mismatch(kind, file.name);

  const allowed =
    purpose === 'project'
      ? kind === 'project' || kind === 'lightburn'
      : kind === 'svg' || kind === 'dxf' || kind === 'image';
  if (!allowed) return rejected(purpose, file.name);
  return { ok: true, kind };
}

export function unsupportedFileMessage(name: string): string {
  return `${label(name)} is not a file SunBurn can open. Choose a .obrn, .lbrn, or .lbrn2 project, or an SVG, DXF, or image.`;
}

function currentNavigator(): FilePickerNavigator {
  if (typeof navigator === 'undefined') return {};
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  };
}

function kindFromExtension(ext: string): PickedKind | 'json' | null {
  if (ext === 'lbrn' || ext === 'lbrn2') return 'lightburn';
  if (ext === 'obrn' || ext === 'ovbrn') return 'project';
  if (ext === 'svg') return 'svg';
  if (ext === 'dxf') return 'dxf';
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'gif' || ext === 'bmp' || ext === 'webp') {
    return 'image';
  }
  if (ext === 'json') return 'json';
  return null;
}

function sniffKind(file: FileSnapshot): PickedKind | null {
  if (looksLikeLightBurn(file.text)) return 'lightburn';
  if (looksLikeProjectText(file.text)) return 'project';
  if (looksLikeSvgLoose(file.text)) return 'svg';
  if (looksLikeDxf(file.text)) return 'dxf';
  if (explicitRasterMime(file) || (file.bytes && looksLikeImageBytes(file.bytes))) return 'image';
  return null;
}

function contentConflicts(kind: PickedKind, file: FileSnapshot): boolean {
  if (kind === 'lightburn') return file.text !== undefined && !looksLikeLightBurn(file.text);
  if (kind === 'project') return file.text !== undefined && !looksLikeProjectText(file.text);
  if (kind === 'svg') return file.text !== undefined && !looksLikeSvg(file.text);
  if (kind === 'dxf') return file.text !== undefined && !looksLikeDxf(file.text);
  if (kind === 'image') return !!file.bytes && file.bytes.length > 0 && !looksLikeImageBytes(file.bytes);
  return false;
}

function looksLikeLightBurn(text: string | undefined): boolean {
  if (!text) return false;
  return /<LightBurnProject[\s>]/i.test(text.replace(/^\uFEFF/, '').slice(0, 16000));
}

function looksLikeProjectText(text: string | undefined): boolean {
  if (!text) return false;
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const data = JSON.parse(trimmed) as { format?: unknown; layers?: unknown };
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    return data.format === 'openburn' || Array.isArray(data.layers);
  } catch {
    return false;
  }
}

function looksLikeSvg(text: string | undefined): boolean {
  if (!text) return false;
  return /<svg[\s>/]/i.test(text.replace(/^\uFEFF/, '').slice(0, 20000));
}

function looksLikeSvgLoose(text: string | undefined): boolean {
  if (!text) return false;
  const head = text.replace(/^\uFEFF/, '').trimStart().slice(0, 2000);
  return /<svg[\s>/]/i.test(head) && !/<html[\s>]/i.test(head);
}

function looksLikeDxf(text: string | undefined): boolean {
  if (!text) return false;
  const sample = text.slice(0, 1500);
  if (sample.includes('AutoCAD Binary DXF')) return true;
  return /(?:^|\n)\s*0\s*(?:\r?\n|\r)\s*SECTION\b/i.test(sample);
}

function looksLikeImageBytes(bytes: Uint8Array): boolean {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return true;
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes.length >= 3 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return true;
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return true;
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

function isRasterMime(mime: string): boolean {
  const value = mime.toLowerCase().split(';')[0]?.trim() ?? '';
  return (
    value === 'image/png' ||
    value === 'image/jpeg' ||
    value === 'image/jpg' ||
    value === 'image/gif' ||
    value === 'image/bmp' ||
    value === 'image/webp' ||
    value === 'image/x-png' ||
    value === 'image/x-ms-bmp'
  );
}

function explicitRasterMime(file: FileSnapshot): string {
  if (file.mime && isRasterMime(file.mime)) return file.mime;
  const match = /^data:(image\/[a-z0-9.+-]+)/i.exec(file.dataUrl ?? '');
  if (match && isRasterMime(match[1])) return match[1];
  return '';
}

function label(name: string): string {
  const trimmed = name.trim();
  return trimmed ? `"${trimmed}"` : 'That file';
}

function rejected(purpose: PickPurpose, name: string): PickAssessment {
  const hint =
    purpose === 'project'
      ? 'Choose a SunBurn project (.obrn) or a LightBurn project (.lbrn or .lbrn2).'
      : 'Choose an SVG, DXF, or image (PNG, JPG, GIF, BMP, or WebP).';
  return { ok: false, message: `${label(name)} is not a file SunBurn can use here. ${hint}` };
}

function mismatch(kind: PickedKind, name: string): PickAssessment {
  const what =
    kind === 'lightburn'
      ? 'a LightBurn project'
      : kind === 'project'
        ? 'a SunBurn project'
        : kind === 'svg'
          ? 'an SVG file'
          : kind === 'dxf'
            ? 'a DXF file'
            : 'a PNG, JPG, GIF, BMP, or WebP image';
  return { ok: false, message: `${label(name)} does not look like ${what}.` };
}
