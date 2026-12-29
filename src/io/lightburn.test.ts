import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primeFontLibrary, resetFontLibrary } from '@/text/outline';
import { FabricImage } from 'fabric';
import { parseLightBurn, serializeLightBurn, type LightBurnImportResult } from './lightburn';

function fixture(name: string): string {
  return readFileSync(resolve(__dirname, '__fixtures__', name), 'utf8');
}

function onlyText(result: LightBurnImportResult): import('fabric').Textbox {
  const texts = result.objects.filter((o) => o.type === 'textbox');
  expect(texts).toHaveLength(1);
  return texts[0] as import('fabric').Textbox;
}

const project = (body: string) =>
  `<LightBurnProject><CutSetting type="Cut"><index Value="0"/><name Value="C00"/>
  <speed Value="100"/><maxPower Value="50"/><runBlower Value="1"/></CutSetting>${body}</LightBurnProject>`;

describe('parseLightBurn transforms and settings', () => {
  afterEach(() => vi.restoreAllMocks());

  /** jsdom does not decode pictures: hand out a 100 x 50 one. */
  function stubImages(): void {
    vi.spyOn(FabricImage, 'fromURL').mockImplementation(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 100;
      canvas.height = 50;
      canvas.toDataURL = () => 'data:image/png;base64,AAAA';
      return new FabricImage(canvas);
    });
  }

  it('reads air assist under the name LightBurn uses', async () => {
    const result = await parseLightBurn(
      project('<Shape Type="Rect" CutIndex="0" W="10" H="10"><XForm>1 0 0 1 5 5</XForm></Shape>'),
    );
    expect(result.layers[0].settings.airAssist).toBe(true);
    const { xml } = await serializeLightBurn(
      result.objects,
      result.layers,
      { width: 100, height: 100 },
      'lbrn2',
    );
    expect(xml).toContain('<runBlower Value="1"/>');
  });

  it('applies the scale and mirroring of the XForm to bitmaps', async () => {
    stubImages();
    const result = await parseLightBurn(
      project('<Shape Type="Bitmap" CutIndex="0" W="20" H="10" Data="AAAA"><XForm>-2 0 0 3 50 50</XForm></Shape>'),
    );
    const [a, b, c, d] = result.objects[0].calcTransformMatrix();
    expect(a * 100).toBeCloseTo(-40, 6);
    expect(d * 50).toBeCloseTo(30, 6);
    expect(b).toBeCloseTo(0, 6);
    expect(c).toBeCloseTo(0, 6);
  });

  it('keeps rotated bitmaps through export and import', async () => {
    stubImages();
    const image = await FabricImage.fromURL('');
    image.set({ scaleX: 0.4, scaleY: 0.4, angle: 30, flipY: true, left: 60, top: 40 });
    const { xml, warnings } = await serializeLightBurn(
      [image],
      [],
      { width: 200, height: 200 },
      'lbrn2',
    );
    expect(warnings).toEqual([]);
    const [again] = (await parseLightBurn(xml)).objects;
    const before = image.calcTransformMatrix();
    again.calcTransformMatrix().slice(0, 4).forEach((n, i) => expect(n).toBeCloseTo(before[i], 4));
  });

  it('applies the scale of the XForm to text', async () => {
    const box = onlyText(
      await parseLightBurn(
        project('<Shape Type="Text" CutIndex="0" Font="Inter" Str="Hi" H="10"><XForm>2 0 0 2 5 5</XForm></Shape>'),
      ),
    );
    expect(box.getObjectScaling().x * box.fontSize).toBeCloseTo(20, 6);
  });
});

describe('parseLightBurn text import', () => {
  afterEach(() => {
    delete (window as unknown as { openburn?: unknown }).openburn;
    resetFontLibrary();
  });

  it('imports a text with BackupPath as an editable textbox (GitHub #1)', async () => {
    const result = await parseLightBurn(fixture('text-backuppath.lbrn2'));

    const box = onlyText(result);
    expect(box.text).toBe('ZA VEDNO V\nNAŠIH SRCIH');
    expect(box.fontSize).toBe(25);
    expect(box.fontFamily).toBe('Arial Black');
    // Outlines are kept for a lossless round-trip but do not replace the text.
    expect(result.objects.some((o) => o.type === 'path')).toBe(false);
    expect(box.get('lightburnBackupPath')).toContain('VertList');
  });

  it('imports a text without BackupPath as an editable textbox', async () => {
    const result = await parseLightBurn(fixture('text-plain.lbrn2'));

    const box = onlyText(result);
    expect(box.text).toBe('Hello');
    expect(box.fontSize).toBe(10);
    expect(box.get('lightburnBackupPath')).toBeUndefined();
  });

  it('maps Ah/Av onto textAlign and vertical anchoring', async () => {
    const aligned = onlyText(await parseLightBurn(fixture('text-align.lbrn2')));
    expect(aligned.textAlign).toBe('right');
    expect(aligned.originY).toBe('bottom');

    const plain = onlyText(await parseLightBurn(fixture('text-plain.lbrn2')));
    expect(plain.textAlign).toBe('left');
    expect(plain.originY).toBe('top');
  });

  it('reads rotation from the XForm', async () => {
    const box = onlyText(await parseLightBurn(fixture('text-rotate.lbrn2')));
    expect(box.angle).toBeCloseTo(90, 3);
  });

  it('does not wrap a single imported line', async () => {
    const box = onlyText(await parseLightBurn(fixture('text-backuppath.lbrn2')));
    expect(box.textLines).toHaveLength(2);
    expect(box.textLines[0]).toBe('ZA VEDNO V');
    expect(box.textLines[1]).toBe('NAŠIH SRCIH');
  });

  it('falls back to the backup contours when there is no string', async () => {
    const result = await parseLightBurn(fixture('text-no-string.lbrn2'));

    expect(result.objects.some((o) => o.type === 'textbox')).toBe(false);
    const paths = result.objects.filter((o) => o.type === 'path');
    expect(paths).toHaveLength(1);
  });

  it('falls back to Inter and keeps the original family when it is not installed', async () => {
    const box = onlyText(await parseLightBurn(fixture('text-backuppath.lbrn2')));
    // No Electron bridge in this environment → no font index → no swap.
    expect(box.fontFamily).toBe('Arial Black');
    expect(box.get('lightburnFontFamily')).toBe('Arial Black');
  });

  it('does not warn for text that already uses Inter', async () => {
    const inter = await parseLightBurn(fixture('text-plain.lbrn2'));
    expect(inter.warnings).toHaveLength(0);
  });

  it('swaps to Inter with a warning when the family is missing from the index', async () => {
    // Simulate the desktop app: an index that knows Inter but not Arial Black.
    window.openburn = {
      isElectron: true,
      platform: 'linux',
      fonts: {
        list: async () => ({ fonts: [{ family: 'Inter', style: 'regular', file: '/f/inter.ttf' }] }),
        read: async () => '',
      },
    } as unknown as typeof window.openburn;
    resetFontLibrary();
    await primeFontLibrary();

    const result = await parseLightBurn(fixture('text-backuppath.lbrn2'));
    const box = onlyText(result);
    expect(box.fontFamily).toBe('Inter');
    expect(box.get('lightburnFontFamily')).toBe('Arial Black');
    expect(result.warnings.join(' ')).toMatch(/Arial Black.*not installed/);
  });

  it('keeps the family in place when the index knows it', async () => {
    window.openburn = {
      isElectron: true,
      platform: 'linux',
      fonts: {
        list: async () => ({
          fonts: [{ family: 'Arial Black', style: 'regular', file: '/f/arial-black.ttf' }],
        }),
        read: async () => '',
      },
    } as unknown as typeof window.openburn;
    resetFontLibrary();
    await primeFontLibrary();

    const result = await parseLightBurn(fixture('text-backuppath.lbrn2'));
    const box = onlyText(result);
    expect(box.fontFamily).toBe('Arial Black');
    expect(result.warnings.join(' ')).not.toMatch(/not installed/);
  });
});
