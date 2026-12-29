import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseClb } from './clb';
import {
  SAMPLE_CLB,
  SAMPLE_LBDEV,
  SAMPLE_LBSET,
  SAMPLE_PREFS,
  SAMPLE_RUIDA_LBDEV,
  encode,
} from './fixtures';
import { mapCutOrigin, parseLbdev } from './lbdev';
import { parseLbprefs } from './lbprefs';
import { parseLbset } from './lbset';
import { unpackLbzip } from './lbzip';
import { parseLightBurnConfigFiles } from './parse';
import { mergeMaterials } from './apply';
import { DEFAULT_MATERIALS } from '@/core/materials';

describe('LightBurn .lbdev', () => {
  it('maps every corner origin', () => {
    expect([0, 1, 2, 3].map((n) => mapCutOrigin(n))).toEqual([
      { origin: 'bottom-left' },
      { origin: 'bottom-right' },
      { origin: 'top-left' },
      { origin: 'top-right' },
    ]);
  });

  it('reads a GRBL device profile', () => {
    const { devices, error } = parseLbdev(SAMPLE_LBDEV);
    expect(error).toBeUndefined();
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      name: 'Ortur LM2Pro',
      controller: 'GRBL',
      liveControl: true,
      width: 400,
      height: 400,
      origin: 'bottom-left',
      baudRate: 115200,
      maxS: 1000,
      homeOnStartup: true,
      startGCode: 'G21',
      endGCode: 'M5',
    });
  });

  it('imports a Ruida device name and bed size and notes GRBL-only live control', () => {
    const { devices } = parseLbdev(SAMPLE_RUIDA_LBDEV);
    expect(devices[0]?.name).toBe('Hoshiguma');
    expect(devices[0]?.controller).toBe('Ruida');
    expect(devices[0]?.liveControl).toBe(false);
    expect(devices[0]?.width).toBe(600);
    expect(devices[0]?.enableZ).toBe(true);
    expect(devices[0]?.notes.join(' ')).toMatch(/GRBL/);
  });

  it('rejects malformed device files', () => {
    expect(parseLbdev('not json').error).toMatch(/JSON/);
    expect(parseLbdev('{"hello":true}').error).toMatch(/DeviceList/);
  });
});

describe('LightBurn prefs', () => {
  it('maps units, grid, snap, and jog settings', () => {
    const { prefs, error } = parseLbprefs(SAMPLE_PREFS);
    expect(error).toBeUndefined();
    expect(prefs?.mapped.units).toBe('in');
    expect(prefs?.mapped.gridSize).toBe(5);
    expect(prefs?.mapped.snapToGrid).toBe(true);
    expect(prefs?.mapped.jogDistanceMm).toBe(10);
    expect(prefs?.mapped.jogSpeedMmPerMin).toBe(6000);
    expect(prefs?.mapped.zFeedRateMmPerMin).toBe(600);
    expect(prefs?.devices[0]?.name).toBe('Shop GRBL');
    expect(prefs?.devices[0]?.origin).toBe('top-left');
  });

  it('rejects malformed prefs', () => {
    expect(parseLbprefs('{').error).toMatch(/JSON/);
  });
});

describe('LightBurn .clb', () => {
  it('reads materials, thickness, and cut settings', () => {
    const { materials, error } = parseClb(SAMPLE_CLB);
    expect(error).toBeUndefined();
    expect(materials).toHaveLength(3);
    expect(materials[0]).toMatchObject({
      name: 'Plywood — Cut',
      thickness: '3 mm',
      speed: 18,
      power: 55,
      minPower: 45,
      mode: 'line',
      kerf: 0.15,
      airAssist: true,
    });
    expect(materials[1]?.mode).toBe('fill');
    expect(materials[1]?.airAssist).toBe(false);
    expect(materials[2]?.thickness).toBe('Mark');
    expect(materials[2]?.mode).toBe('fill');
  });

  it('rejects malformed libraries', () => {
    expect(parseClb('<svg></svg>').error).toMatch(/material library/);
    expect(parseClb('<LightBurnLibrary><Material').error).toMatch(/valid XML|usable/);
  });
});

describe('LightBurn .lbset', () => {
  it('reads GRBL $ settings and useful bed values', () => {
    const { settings, error } = parseLbset(SAMPLE_LBSET);
    expect(error).toBeUndefined();
    expect(settings?.maxS).toBe(1000);
    expect(settings?.bedWidth).toBe(400);
    expect(settings?.bedHeight).toBe(430);
    expect(settings?.settings.some((s) => s.key === 30)).toBe(true);
  });

  it('rejects malformed machine settings', () => {
    expect(parseLbset('[]').error).toMatch(/JSON|machine settings/);
  });
});

describe('LightBurn .lbzip', () => {
  it('unpacks devices, prefs, libraries, and machine settings', () => {
    const zip = zipSync({
      'devices.lbdev': encode(SAMPLE_LBDEV),
      'prefs.ini': encode(SAMPLE_PREFS),
      'library.clb': encode(SAMPLE_CLB),
      'machine.lbset': encode(SAMPLE_LBSET),
      'bundle.manifest': encode('{"format":"1.0"}'),
    });
    const unpacked = unpackLbzip(zip, 'shop.lbzip');
    expect(unpacked.error).toBeUndefined();
    expect(unpacked.files.map((f) => f.name).sort()).toEqual([
      'devices.lbdev',
      'library.clb',
      'machine.lbset',
      'prefs.ini',
    ]);
    expect(unpacked.skipped.some((s) => /manifest/i.test(s.reason))).toBe(true);

    const preview = parseLightBurnConfigFiles([{ name: 'shop.lbzip', bytes: zip }]);
    expect(preview.devices.length).toBeGreaterThanOrEqual(1);
    expect(preview.preferences).not.toBeNull();
    expect(preview.materials.length).toBe(3);
    expect(preview.machineSettings).toHaveLength(1);
  });

  it('rejects a file that is not a zip', () => {
    expect(unpackLbzip(encode('nope'), 'bad.lbzip').error).toMatch(/bundle/);
  });
});

describe('multi-file import preview', () => {
  it('parses several files at once and lists skipped files', () => {
    const preview = parseLightBurnConfigFiles([
      { name: 'laser.lbdev', bytes: encode(SAMPLE_LBDEV) },
      { name: 'prefs.ini', bytes: encode(SAMPLE_PREFS) },
      { name: 'notes.txt', bytes: encode('hello') },
    ]);
    expect(preview.devices.some((d) => d.name === 'Ortur LM2Pro')).toBe(true);
    expect(preview.preferences).not.toBeNull();
    expect(preview.skipped.some((s) => s.file === 'notes.txt')).toBe(true);
  });

  it('reports invalid files in plain language', () => {
    const preview = parseLightBurnConfigFiles([{ name: 'broken.lbdev', bytes: encode('{') }]);
    expect(preview.errors.join(' ')).toMatch(/JSON|DeviceList|LightBurn/);
  });
});

describe('material merge', () => {
  it('keeps existing presets and renames duplicates', () => {
    const incoming = parseClb(SAMPLE_CLB).materials;
    const merged = mergeMaterials(DEFAULT_MATERIALS, incoming);
    expect(merged.length).toBe(DEFAULT_MATERIALS.length + incoming.length);
    const again = mergeMaterials(merged, incoming);
    expect(again.length).toBe(merged.length + incoming.length);
    expect(again.some((m) => m.name.includes('(2)'))).toBe(true);
  });
});
