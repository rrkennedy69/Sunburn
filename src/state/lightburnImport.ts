import { pickLightBurnConfigFiles } from '@/core/lightburnPick';
import { parseLightBurnConfigFiles } from '@/io/lightburnConfig/parse';
import type { ImportPreview } from '@/io/lightburnConfig/types';

export const LIGHTBURN_IMPORT_EVENT = 'sunburn:import-lightburn';
export const LIGHTBURN_PREVIEW_EVENT = 'sunburn:lightburn-preview';

export interface LightBurnPreviewDetail {
  preview: ImportPreview;
}

/**
 * Start the picker in the same tap, then parse. Call this directly from a
 * click handler so iOS does not drop the file dialog.
 */
export function startLightBurnConfigImport(): Promise<ImportPreview | null> {
  const pending = pickLightBurnConfigFiles();
  return pending.then((picked) => {
    if (!picked) return null;
    if (picked.files.length === 0) {
      return {
        sources: [],
        devices: [],
        preferences: null,
        materials: [],
        machineSettings: [],
        skipped: [],
        errors: ['Could not read the selected files.'],
      };
    }
    return parseLightBurnConfigFiles(picked.files);
  });
}

export function requestLightBurnConfigImport(): void {
  window.dispatchEvent(new Event(LIGHTBURN_IMPORT_EVENT));
}
