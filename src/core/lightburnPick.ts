import { isElectron } from './fileApi';
import { isIosFilePicker } from './filePick';
import { LIGHTBURN_CONFIG_ACCEPT } from '@/io/lightburnConfig/detect';
import type { ConfigFileInput } from '@/io/lightburnConfig/types';

export interface LightBurnPickResult {
  files: ConfigFileInput[];
}

let closeActivePick: ((result: LightBurnPickResult | null) => void) | null = null;

/**
 * Opens the LightBurn config picker in the same tap. iOS omits `accept` so
 * custom extensions stay selectable; desktop keeps the extension filter.
 */
export function pickLightBurnConfigFiles(): Promise<LightBurnPickResult | null> {
  if (isElectron()) return pickElectron();
  return pickBrowser();
}

async function pickElectron(): Promise<LightBurnPickResult | null> {
  const api = window.openburn!;
  const path = await api.openFile([
    {
      name: 'LightBurn Config',
      extensions: ['lbzip', 'lbdev', 'lbprefs', 'clb', 'lbset', 'ini', 'json', 'xml'],
    },
    { name: 'All Files', extensions: ['*'] },
  ]);
  if (!path) return null;
  const name = path.split(/[\\/]/).pop() ?? 'config';
  const bin = await api.readBinary(path);
  const bytes = base64ToBytes(bin.data);
  return { files: [{ name, bytes }] };
}

function pickBrowser(): Promise<LightBurnPickResult | null> {
  closeActivePick?.(null);

  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  if (!isIosFilePicker()) input.accept = LIGHTBURN_CONFIG_ACCEPT;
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
    const finish = (result: LightBurnPickResult | null) => {
      if (settled) return;
      settled = true;
      if (closeActivePick === finish) closeActivePick = null;
      input.remove();
      resolve(result);
    };
    closeActivePick = finish;

    input.addEventListener('change', () => {
      const list = input.files;
      if (!list || list.length === 0) {
        finish(null);
        return;
      }
      void readAll(list)
        .then((files) => finish({ files }))
        .catch(() => finish({ files: [] }));
    });
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

async function readAll(list: FileList): Promise<ConfigFileInput[]> {
  const files: ConfigFileInput[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const file = list.item(i);
    if (!file) continue;
    files.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  }
  return files;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
