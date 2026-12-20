import { looksLikeClb } from './clb';
import { looksLikeLbdev } from './lbdev';
import { looksLikeLbprefs } from './lbprefs';
import { looksLikeLbset } from './lbset';
import type { LightBurnConfigKind } from './types';
import { bytesToText, fileBaseName, fileExtension, looksLikeZip } from './text';

export const LIGHTBURN_CONFIG_EXTENSIONS = ['lbzip', 'lbdev', 'lbprefs', 'clb', 'lbset', 'ini', 'json', 'xml'] as const;

export const LIGHTBURN_CONFIG_ACCEPT = '.lbzip,.lbdev,.lbprefs,.clb,.lbset,.ini,.json,.xml';

export function detectConfigKind(name: string, bytes: Uint8Array): LightBurnConfigKind | null {
  const ext = fileExtension(name);
  const base = fileBaseName(name).toLowerCase();
  if (ext === 'lbzip' || looksLikeZip(bytes)) return 'lbzip';

  const text = bytesToText(bytes);
  if (ext === 'clb' || looksLikeClb(text)) return 'clb';
  if (ext === 'lbset' || looksLikeLbset(text)) return 'lbset';
  if (ext === 'lbdev' || looksLikeLbdev(text)) return 'lbdev';
  if (ext === 'lbprefs' || base === 'prefs.ini' || base === 'defaultprefs.ini' || looksLikeLbprefs(text)) {
    return 'lbprefs';
  }
  if (ext === 'xml' && looksLikeClb(text)) return 'clb';
  if ((ext === 'json' || ext === 'ini') && looksLikeLbset(text)) return 'lbset';
  if ((ext === 'json' || ext === 'ini') && looksLikeLbdev(text)) return 'lbdev';
  if ((ext === 'json' || ext === 'ini') && looksLikeLbprefs(text)) return 'lbprefs';
  return null;
}

export function isLightBurnConfigName(name: string): boolean {
  const ext = fileExtension(name);
  const base = fileBaseName(name).toLowerCase();
  return (
    (LIGHTBURN_CONFIG_EXTENSIONS as readonly string[]).includes(ext) ||
    base === 'prefs.ini' ||
    base === 'defaultprefs.ini'
  );
}
