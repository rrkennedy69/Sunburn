import { useMemo, useState } from 'react';
import { applyLightBurnImport } from '@/io/lightburnConfig/apply';
import { previewHasImportableData } from '@/io/lightburnConfig/parse';
import {
  DEFAULT_IMPORT_SELECTION,
  type ImportPreview,
  type ImportSelection,
} from '@/io/lightburnConfig/types';
import { Modal } from './common';

interface Props {
  preview: ImportPreview;
  onClose: () => void;
  onImported?: (summary: string) => void;
}

export function LightBurnImportDialog({ preview, onClose, onImported }: Props) {
  const [selection, setSelection] = useState<ImportSelection>(() => ({
    devices: preview.devices.length > 0,
    preferences: !!preview.preferences,
    materials: preview.materials.length > 0,
    machineSettings: preview.machineSettings.length > 0,
  }));
  const [result, setResult] = useState<string | null>(null);

  const canImport = useMemo(
    () =>
      previewHasImportableData(preview) &&
      ((selection.devices && preview.devices.length > 0) ||
        (selection.preferences && !!preview.preferences) ||
        (selection.materials && preview.materials.length > 0) ||
        (selection.machineSettings && preview.machineSettings.length > 0)),
    [preview, selection],
  );

  const apply = () => {
    const applied = applyLightBurnImport(preview, selection);
    const summary = applied.notes.join(' ');
    setResult(summary || 'Nothing was imported.');
    onImported?.(summary);
  };

  return (
    <Modal
      title="LightBurn Migration / Import Preview"
      onClose={onClose}
      width={560}
      footer={
        result ? (
          <button className="btn primary" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={!canImport} onClick={apply}>
              Import selected
            </button>
          </>
        )
      }
    >
      <p className="hint" style={{ marginTop: 0 }}>
        Review what SunBurn found in {preview.sources.join(', ') || 'the selected files'}. Existing
        projects, devices, and material presets stay in place. Duplicate names get a number added.
      </p>

      {preview.errors.length > 0 && (
        <div className="import-notes">
          {preview.errors.map((error) => (
            <p key={error} className="home-error">
              {error}
            </p>
          ))}
        </div>
      )}

      {preview.devices.length > 0 && (
        <section className="import-section">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={selection.devices}
              onChange={(e) => setSelection((s) => ({ ...s, devices: e.target.checked }))}
            />
            Devices ({preview.devices.length})
          </label>
          <ul className="import-list">
            {preview.devices.map((device) => (
              <li key={device.id}>
                <strong>{device.name}</strong>
                {' — '}
                {device.width} × {device.height} mm, {device.controller}
                {device.liveControl ? '' : ' (bed size imported; live control is GRBL only)'}
              </li>
            ))}
          </ul>
        </section>
      )}

      {preview.preferences && (
        <section className="import-section">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={selection.preferences}
              onChange={(e) => setSelection((s) => ({ ...s, preferences: e.target.checked }))}
            />
            Preferences
          </label>
          <ul className="import-list">
            {preferenceLines(preview).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      {preview.materials.length > 0 && (
        <section className="import-section">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={selection.materials}
              onChange={(e) => setSelection((s) => ({ ...s, materials: e.target.checked }))}
            />
            Material presets ({preview.materials.length})
          </label>
          <ul className="import-list">
            {preview.materials.slice(0, 8).map((material) => (
              <li key={material.id}>
                {material.name}
                {material.thickness ? ` — ${material.thickness}` : ''}
                {` · ${material.mode === 'fill' ? 'Fill' : 'Line'} · ${material.speed} mm/s · ${material.power}%`}
              </li>
            ))}
            {preview.materials.length > 8 && <li>…and {preview.materials.length - 8} more</li>}
          </ul>
        </section>
      )}

      {preview.machineSettings.length > 0 && (
        <section className="import-section">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={selection.machineSettings}
              onChange={(e) => setSelection((s) => ({ ...s, machineSettings: e.target.checked }))}
            />
            Machine settings ({preview.machineSettings.length})
          </label>
          <ul className="import-list">
            {preview.machineSettings.map((item) => (
              <li key={item.id}>
                <strong>{item.name}</strong>
                {item.maxS !== undefined ? ` · $30 = ${item.maxS}` : ''}
                {item.bedWidth !== undefined && item.bedHeight !== undefined
                  ? ` · bed ${item.bedWidth} × ${item.bedHeight} mm`
                  : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(preview.skipped.length > 0 || preview.errors.length > 0) && (
        <section className="import-section">
          <h4 style={{ margin: '0 0 6px' }}>Skipped or partly supported</h4>
          <ul className="import-list">
            {preview.skipped.map((note, i) => (
              <li key={`${note.file}-${i}`}>
                {note.file}: {note.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result && <p className="hint">{result}</p>}
    </Modal>
  );
}

function preferenceLines(preview: ImportPreview): string[] {
  const mapped = preview.preferences?.mapped;
  if (!mapped) return [];
  const lines: string[] = [];
  if (mapped.units) lines.push(`Units: ${mapped.units === 'in' ? 'inches' : 'millimetres'}`);
  if (mapped.gridSize) lines.push(`Grid spacing: ${mapped.gridSize} mm`);
  if (mapped.snapToGrid !== undefined) lines.push(`Snap to grid: ${mapped.snapToGrid ? 'on' : 'off'}`);
  if (mapped.snapToObjects !== undefined) lines.push(`Snap to objects: ${mapped.snapToObjects ? 'on' : 'off'}`);
  if (mapped.jogDistanceMm) lines.push(`Jog distance: ${mapped.jogDistanceMm} mm`);
  if (mapped.jogSpeedMmPerMin) lines.push(`Jog speed: ${mapped.jogSpeedMmPerMin} mm/min`);
  if (mapped.zFeedRateMmPerMin) lines.push(`Z jog speed: ${mapped.zFeedRateMmPerMin} mm/min`);
  if (mapped.lockAspect !== undefined) lines.push(`Lock aspect ratio: ${mapped.lockAspect ? 'on' : 'off'}`);
  if (lines.length === 0) lines.push('Preferences were found, but none of them match a SunBurn setting.');
  return lines;
}

export { DEFAULT_IMPORT_SELECTION };
