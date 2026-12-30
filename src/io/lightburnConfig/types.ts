import type { BedOrigin } from '@/gcode/types';
import type { Units } from '@/types/document';

export type LightBurnConfigKind = 'lbzip' | 'lbdev' | 'lbprefs' | 'clb' | 'lbset';

export interface ConfigFileInput {
  name: string;
  bytes: Uint8Array;
}

export interface SkipNote {
  file: string;
  reason: string;
}

export interface ParsedDevice {
  id: string;
  name: string;
  controller: string;
  liveControl: boolean;
  width: number;
  height: number;
  origin: BedOrigin;
  originNote?: string;
  baudRate: number;
  maxS: number;
  enableZ: boolean;
  relativeZOnly: boolean;
  optimizeZ: boolean;
  startGCode: string;
  endGCode: string;
  homeOnStartup: boolean;
  airAssistM7: boolean;
  rapidRate?: number;
  notes: string[];
}

export interface MappedPreferences {
  units?: Units;
  gridSize?: number;
  snapToGrid?: boolean;
  snapToObjects?: boolean;
  jogDistanceMm?: number;
  jogSpeedMmPerMin?: number;
  zFeedRateMmPerMin?: number;
  lockAspect?: boolean;
  notes: string[];
}

export interface ParsedPreferences {
  mapped: MappedPreferences;
  devices: ParsedDevice[];
  skippedKeys: string[];
}

export interface ParsedMaterial {
  id: string;
  name: string;
  thickness: string;
  description: string;
  speed: number;
  power: number;
  minPower: number;
  passes: number;
  mode: 'line' | 'fill';
  interval: number;
  kerf: number;
  zOffset: number;
  airAssist: boolean;
  cutType: string;
}

export interface GrblSetting {
  key: number;
  desc: string;
  value: string | number | boolean;
}

export interface ParsedMachineSettings {
  id: string;
  name: string;
  settings: GrblSetting[];
  maxS?: number;
  bedWidth?: number;
  bedHeight?: number;
  laserMode?: boolean;
  notes: string[];
}

export interface ImportPreview {
  sources: string[];
  devices: ParsedDevice[];
  preferences: ParsedPreferences | null;
  materials: ParsedMaterial[];
  machineSettings: ParsedMachineSettings[];
  skipped: SkipNote[];
  errors: string[];
}

export interface ImportSelection {
  devices: boolean;
  preferences: boolean;
  materials: boolean;
  machineSettings: boolean;
}

export const DEFAULT_IMPORT_SELECTION: ImportSelection = {
  devices: true,
  preferences: true,
  materials: true,
  machineSettings: true,
};
