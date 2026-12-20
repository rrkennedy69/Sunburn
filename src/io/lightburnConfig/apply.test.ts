import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadMaterials, MATERIAL_STORAGE_KEY } from '@/core/materials';
import { store } from '@/state/store';
import { loadDeviceLibrary, DEVICE_LIBRARY_KEY } from '@/state/deviceLibrary';
import { loadMachineSettings, MACHINE_SETTINGS_KEY } from '@/state/machineSettingsStore';
import { applyLightBurnImport } from './apply';
import { SAMPLE_CLB, SAMPLE_LBDEV, SAMPLE_LBSET, SAMPLE_PREFS, SAMPLE_RUIDA_LBDEV, encode } from './fixtures';
import { parseLightBurnConfigFiles } from './parse';

const original = {
  units: store.getState().doc.units,
  bed: { ...store.getState().doc.bed },
  device: { ...store.getState().device },
  gridSize: store.getState().gridSize,
  jog: { ...store.getState().jog },
};

beforeEach(() => {
  localStorage.removeItem(MATERIAL_STORAGE_KEY);
  localStorage.removeItem(DEVICE_LIBRARY_KEY);
  localStorage.removeItem(MACHINE_SETTINGS_KEY);
});

afterEach(() => {
  store.setUnits(original.units);
  store.setBed(original.bed.width, original.bed.height);
  store.updateDevice(original.device);
  store.setWorkspace(original.gridSize, store.getState().showGrid);
  store.setJogSettings(original.jog);
  localStorage.removeItem(MATERIAL_STORAGE_KEY);
  localStorage.removeItem(DEVICE_LIBRARY_KEY);
  localStorage.removeItem(MACHINE_SETTINGS_KEY);
});

describe('apply LightBurn import', () => {
  it('persists devices, prefs, materials, and machine settings without wiping defaults', () => {
    const beforeMaterials = loadMaterials().length;
    const preview = parseLightBurnConfigFiles([
      { name: 'laser.lbdev', bytes: encode(SAMPLE_LBDEV) },
      { name: 'prefs.ini', bytes: encode(SAMPLE_PREFS) },
      { name: 'lib.clb', bytes: encode(SAMPLE_CLB) },
      { name: 'machine.lbset', bytes: encode(SAMPLE_LBSET) },
    ]);
    const result = applyLightBurnImport(preview, {
      devices: true,
      preferences: true,
      materials: true,
      machineSettings: true,
    });

    expect(result.devicesAdded).toBeGreaterThan(0);
    expect(loadDeviceLibrary().devices.some((d) => d.name === 'Ortur LM2Pro')).toBe(true);
    expect(store.getState().device.name).toBe('Ortur LM2Pro');
    expect(store.getState().doc.bed.width).toBe(400);
    expect(store.getState().doc.units).toBe('in');
    expect(store.getState().gridSize).toBe(5);
    expect(store.getState().jog.distanceMm).toBe(10);
    expect(loadMaterials().length).toBe(beforeMaterials + 3);
    expect(loadMachineSettings()[0]?.maxS).toBe(1000);
  });

  it('keeps a Ruida device and records the GRBL note', () => {
    const preview = parseLightBurnConfigFiles([{ name: 'ruida.lbdev', bytes: encode(SAMPLE_RUIDA_LBDEV) }]);
    applyLightBurnImport(preview, {
      devices: true,
      preferences: false,
      materials: false,
      machineSettings: false,
    });
    const device = loadDeviceLibrary().devices.find((d) => d.name === 'Hoshiguma');
    expect(device?.liveControl).toBe(false);
    expect(store.getState().doc.bed.width).toBe(600);
  });

  it('does not import unchecked sections', () => {
    const preview = parseLightBurnConfigFiles([{ name: 'lib.clb', bytes: encode(SAMPLE_CLB) }]);
    const before = loadMaterials().length;
    applyLightBurnImport(preview, {
      devices: false,
      preferences: false,
      materials: false,
      machineSettings: false,
    });
    expect(loadMaterials().length).toBe(before);
  });
});
