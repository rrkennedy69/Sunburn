import { describe, expect, it } from 'vitest';
import {
  assessPickedFile,
  browserFileAccept,
  incomingKind,
  isIosFilePicker,
  shouldReadAsText,
  type FilePickerNavigator,
} from './filePick';

const iphone: FilePickerNavigator = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  platform: 'iPhone',
  maxTouchPoints: 5,
};

const chromeIos: FilePickerNavigator = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1',
  platform: 'iPhone',
  maxTouchPoints: 5,
};

const ipad: FilePickerNavigator = {
  userAgent:
    'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  platform: 'iPad',
  maxTouchPoints: 5,
};

/** iPadOS "Request Desktop Website" reports a Mac, but still has a touch screen. */
const ipadDesktop: FilePickerNavigator = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  platform: 'MacIntel',
  maxTouchPoints: 5,
};

const mac: FilePickerNavigator = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  platform: 'MacIntel',
  maxTouchPoints: 0,
};

const android: FilePickerNavigator = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  platform: 'Linux armv8l',
  maxTouchPoints: 5,
};

const PROJECT = { format: 'openburn', version: 1, layers: [] };
const LIGHTBURN = `<?xml version="1.0" encoding="UTF-8"?>
<LightBurnProject AppVersion="1.7" FormatVersion="1">
  <CutSetting type="Cut"></CutSetting>
</LightBurnProject>`;
const SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>`;
const DXF = `0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF\n`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('iOS file-picker detection', () => {
  it('treats iPhone, iPad, and Chrome on iOS as iOS', () => {
    expect(isIosFilePicker(iphone)).toBe(true);
    expect(isIosFilePicker(chromeIos)).toBe(true);
    expect(isIosFilePicker(ipad)).toBe(true);
  });

  it('treats iPadOS desktop mode (Mac user agent with touch) as iOS', () => {
    expect(isIosFilePicker(ipadDesktop)).toBe(true);
  });

  it('keeps a real Mac and Android on the desktop filter', () => {
    expect(isIosFilePicker(mac)).toBe(false);
    expect(isIosFilePicker({ ...mac, maxTouchPoints: 1 })).toBe(false);
    expect(isIosFilePicker(android)).toBe(false);
  });
});

describe('browser file accept filter', () => {
  it('lists project and artwork extensions on desktop', () => {
    expect(browserFileAccept('project', false)).toBe('.obrn,.ovbrn,.json,.lbrn,.lbrn2');
    expect(browserFileAccept('artwork', false)).toBe('.svg,.dxf,.png,.jpg,.jpeg,.gif,.bmp,.webp');
  });

  it('drops the accept filter on iOS so custom extensions stay selectable', () => {
    expect(browserFileAccept('project', true)).toBe('');
    expect(browserFileAccept('artwork', true)).toBe('');
  });
});

describe('post-pick validation', () => {
  it('accepts SunBurn and LightBurn projects by extension and by content', () => {
    expect(assessPickedFile('project', { name: 'sign.obrn', text: JSON.stringify(PROJECT) })).toEqual({
      ok: true,
      kind: 'project',
    });
    expect(assessPickedFile('project', { name: 'old.ovbrn', text: JSON.stringify({ layers: [{}] }) })).toEqual({
      ok: true,
      kind: 'project',
    });
    expect(assessPickedFile('project', { name: 'job.JSON', text: JSON.stringify(PROJECT) })).toEqual({
      ok: true,
      kind: 'project',
    });
    expect(assessPickedFile('project', { name: 'laser.lbrn2', text: LIGHTBURN })).toEqual({
      ok: true,
      kind: 'lightburn',
    });
    expect(assessPickedFile('project', { name: 'laser.lbrn', text: LIGHTBURN })).toEqual({
      ok: true,
      kind: 'lightburn',
    });
    // iOS sometimes hands back a name with no extension.
    expect(assessPickedFile('project', { name: 'LightBurn project', text: LIGHTBURN })).toEqual({
      ok: true,
      kind: 'lightburn',
    });
    expect(assessPickedFile('project', { name: 'Design', text: JSON.stringify(PROJECT) })).toEqual({
      ok: true,
      kind: 'project',
    });
  });

  it('accepts SVG, DXF, and images for import, including files with no extension', () => {
    expect(assessPickedFile('artwork', { name: 'logo.svg', text: SVG })).toEqual({ ok: true, kind: 'svg' });
    expect(assessPickedFile('artwork', { name: 'bracket.dxf', text: DXF })).toEqual({ ok: true, kind: 'dxf' });
    expect(assessPickedFile('artwork', { name: 'photo.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) })).toEqual({
      ok: true,
      kind: 'image',
    });
    expect(assessPickedFile('artwork', { name: 'scan.png', bytes: PNG })).toEqual({ ok: true, kind: 'image' });
    expect(assessPickedFile('artwork', { name: 'Picture', mime: 'image/jpeg' })).toEqual({ ok: true, kind: 'image' });
    expect(assessPickedFile('artwork', { name: 'logo', text: SVG })).toEqual({ ok: true, kind: 'svg' });
  });

  it('rejects unsupported files with a friendly message', () => {
    const notes = assessPickedFile('project', { name: 'notes.txt', text: 'hello' });
    expect(notes.ok).toBe(false);
    if (!notes.ok) {
      expect(notes.message).toContain('notes.txt');
      expect(notes.message).toContain('.lbrn');
      expect(notes.message).toContain('.obrn');
    }

    const zip = assessPickedFile('artwork', { name: 'archive.zip', text: 'PK' });
    expect(zip.ok).toBe(false);
    if (!zip.ok) {
      expect(zip.message).toContain('archive.zip');
      expect(zip.message).toMatch(/SVG/i);
    }
  });

  it('rejects a matching extension whose contents are a different format', () => {
    const fake = assessPickedFile('project', { name: 'job.lbrn2', text: 'not xml' });
    expect(fake.ok).toBe(false);
    if (!fake.ok) expect(fake.message).toContain('job.lbrn2');

    const fakeSvg = assessPickedFile('artwork', { name: 'logo.svg', text: 'plain text' });
    expect(fakeSvg.ok).toBe(false);
    if (!fakeSvg.ok) expect(fakeSvg.message).toMatch(/svg/i);

    const fakePng = assessPickedFile('artwork', {
      name: 'photo.png',
      bytes: new Uint8Array([0x68, 0x65, 0x6c, 0x6c, 0x6f]),
    });
    expect(fakePng.ok).toBe(false);
  });

  it('does not treat a random JSON file as a project', () => {
    const result = assessPickedFile('project', { name: 'data.json', text: '{"hello":1}' });
    expect(result.ok).toBe(false);
  });
});

describe('reading and drop routing', () => {
  it('reads projects and unknown names as text, and known images as bytes', () => {
    expect(shouldReadAsText('job.lbrn2', '')).toBe(true);
    expect(shouldReadAsText('logo.svg', 'image/svg+xml')).toBe(true);
    expect(shouldReadAsText('part.dxf', '')).toBe(true);
    expect(shouldReadAsText('Design', '')).toBe(true);
    expect(shouldReadAsText('photo.png', 'image/png')).toBe(false);
    expect(shouldReadAsText('Picture', 'image/jpeg')).toBe(false);
  });

  it('sniffs extensionless drops and keeps known extensions on their existing route', () => {
    expect(incomingKind({ name: 'horns.lbrn2' })).toBe('lightburn');
    expect(incomingKind({ name: 'logo.svg' })).toBe('svg');
    expect(incomingKind({ name: 'photo.png' })).toBe('image');
    expect(incomingKind({ name: 'LightBurn project', text: LIGHTBURN })).toBe('lightburn');
    expect(incomingKind({ name: 'notes.txt', text: 'hello' })).toBe('unsupported');
  });
});
