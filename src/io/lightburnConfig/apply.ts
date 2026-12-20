import {
  loadMaterials,
  materialKey,
  saveMaterials,
  MATERIALS_UPDATED_EVENT,
  type MaterialEntry,
} from '@/core/materials';
import { uniqueName } from './text';
import type {
  ImportPreview,
  ImportSelection,
  MappedPreferences,
  ParsedDevice,
  ParsedMachineSettings,
  ParsedMaterial,
} from './types';
import {
  DEVICES_UPDATED_EVENT,
  loadDeviceLibrary,
  mergeDevices,
  saveDeviceLibrary,
  type StoredDevice,
} from '@/state/deviceLibrary';
import {
  MACHINE_SETTINGS_UPDATED_EVENT,
  loadMachineSettings,
  mergeMachineSettings,
  saveMachineSettings,
} from '@/state/machineSettingsStore';
import { store } from '@/state/store';

export interface ApplyResult {
  devicesAdded: number;
  materialsAdded: number;
  machineSettingsAdded: number;
  preferencesApplied: boolean;
  activatedDevice: string | null;
  notes: string[];
}

export function mergeMaterials(existing: MaterialEntry[], incoming: ParsedMaterial[]): MaterialEntry[] {
  const next = [...existing];
  const keys = new Set(next.map(materialKey));
  const names = next.map((m) => `${m.name}|${m.thickness}|${m.mode}`);
  for (const item of incoming) {
    const candidate: MaterialEntry = {
      id: item.id,
      name: item.name,
      thickness: item.thickness,
      speed: item.speed,
      power: item.power,
      passes: item.passes,
      mode: item.mode,
      kerf: item.kerf,
      minPower: item.minPower,
      interval: item.interval,
      zOffset: item.zOffset,
      airAssist: item.airAssist,
      description: item.description,
    };
    const key = materialKey(candidate);
    if (keys.has(key)) {
      const renamed = uniqueName(candidate.name, next.map((m) => m.name));
      candidate.name = renamed;
    }
    keys.add(materialKey(candidate));
    names.push(`${candidate.name}|${candidate.thickness}|${candidate.mode}`);
    next.push(candidate);
  }
  return next;
}

export function applyLightBurnImport(preview: ImportPreview, selection: ImportSelection): ApplyResult {
  const notes: string[] = [];
  let devicesAdded = 0;
  let materialsAdded = 0;
  let machineSettingsAdded = 0;
  let preferencesApplied = false;
  let activatedDevice: string | null = null;

  if (selection.devices && preview.devices.length > 0) {
    const library = loadDeviceLibrary();
    const merged = mergeDevices(library.devices, preview.devices);
    devicesAdded = merged.length - library.devices.length;
    const firstNew = merged[library.devices.length];
    const activeId = firstNew?.id ?? library.activeId;
    saveDeviceLibrary({ devices: merged, activeId });
    if (firstNew) {
      activateStoredDevice(firstNew);
      activatedDevice = firstNew.name;
    }
    window.dispatchEvent(new CustomEvent(DEVICES_UPDATED_EVENT));
    notes.push(`Imported ${devicesAdded} device${devicesAdded === 1 ? '' : 's'}.`);
  }

  if (selection.preferences && preview.preferences) {
    applyMappedPreferences(preview.preferences.mapped);
    preferencesApplied = true;
    notes.push('Imported matching LightBurn preferences.');
    notes.push(...preview.preferences.mapped.notes);
  }

  if (selection.materials && preview.materials.length > 0) {
    const existing = loadMaterials();
    const merged = mergeMaterials(existing, preview.materials);
    materialsAdded = merged.length - existing.length;
    saveMaterials(merged);
    window.dispatchEvent(new CustomEvent(MATERIALS_UPDATED_EVENT));
    notes.push(`Imported ${materialsAdded} material preset${materialsAdded === 1 ? '' : 's'}.`);
  }

  if (selection.machineSettings && preview.machineSettings.length > 0) {
    const existing = loadMachineSettings();
    const merged = mergeMachineSettings(existing, preview.machineSettings);
    machineSettingsAdded = merged.length - existing.length;
    saveMachineSettings(merged);
    applyUsefulMachineSettings(preview.machineSettings, selection.devices);
    window.dispatchEvent(new CustomEvent(MACHINE_SETTINGS_UPDATED_EVENT));
    notes.push(`Saved ${machineSettingsAdded} machine settings file${machineSettingsAdded === 1 ? '' : 's'}.`);
  }

  return { devicesAdded, materialsAdded, machineSettingsAdded, preferencesApplied, activatedDevice, notes };
}

export function activateStoredDevice(device: StoredDevice | ParsedDevice): void {
  store.updateDevice({
    name: device.name,
    baudRate: device.baudRate,
    maxS: device.maxS,
    origin: device.origin,
    homeBeforeJob: device.homeOnStartup,
    zAxisEnabled: device.enableZ,
    airAssistCommand: device.airAssistM7 ? 'M7' : 'M8',
    ...(device.rapidRate ? { rapidRate: device.rapidRate } : {}),
    startGCode: device.startGCode,
    endGCode: device.endGCode,
  });
  store.setBed(device.width, device.height);
  const library = loadDeviceLibrary();
  if (library.devices.some((d) => d.id === device.id)) {
    saveDeviceLibrary({ ...library, activeId: device.id });
    window.dispatchEvent(new CustomEvent(DEVICES_UPDATED_EVENT));
  }
}

function applyMappedPreferences(mapped: MappedPreferences): void {
  if (mapped.units) store.setUnits(mapped.units);
  if (mapped.gridSize) store.setWorkspace(mapped.gridSize, store.getState().showGrid);
  if (mapped.snapToGrid !== undefined || mapped.snapToObjects !== undefined) {
    store.setSnapSettings({
      enabled: true,
      ...(mapped.snapToGrid !== undefined ? { grid: mapped.snapToGrid } : {}),
      ...(mapped.snapToObjects !== undefined ? { objects: mapped.snapToObjects } : {}),
    });
  }
  if (mapped.jogDistanceMm || mapped.jogSpeedMmPerMin) {
    store.setJogSettings({
      ...(mapped.jogDistanceMm ? { distanceMm: mapped.jogDistanceMm } : {}),
      ...(mapped.jogSpeedMmPerMin ? { speedMmPerMin: mapped.jogSpeedMmPerMin } : {}),
    });
  }
  if (mapped.zFeedRateMmPerMin) store.updateDevice({ zFeedRate: mapped.zFeedRateMmPerMin });
  if (mapped.lockAspect !== undefined) store.setState({ lockAspect: mapped.lockAspect });
}

function applyUsefulMachineSettings(files: ParsedMachineSettings[], devicesImported: boolean): void {
  const first = files[0];
  if (!first) return;
  if (first.maxS && first.maxS > 0) store.updateDevice({ maxS: first.maxS });
  if (!devicesImported && first.bedWidth && first.bedHeight && first.bedWidth > 0 && first.bedHeight > 0) {
    store.setBed(first.bedWidth, first.bedHeight);
  }
}
