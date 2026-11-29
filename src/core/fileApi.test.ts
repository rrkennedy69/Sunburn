import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickArtwork, pickProject } from './fileApi';

function captureInput(): { input: () => HTMLInputElement; pendingClick: Promise<void> } {
  let found: HTMLInputElement | null = null;
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    found = this;
  });
  return {
    input: () => {
      if (!found) throw new Error('file input was not clicked');
      return found;
    },
    pendingClick: Promise.resolve(),
  };
}

function choose(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: { 0: file, length: 1, item: () => file },
  });
  input.dispatchEvent(new Event('change'));
}

afterEach(() => {
  document.querySelectorAll('input[type="file"]').forEach((node) => node.remove());
});

describe('browser file input', () => {
  it('keeps the desktop project and artwork filters', () => {
    const project = captureInput();
    const pendingProject = pickProject();
    expect(project.input().isConnected).toBe(true);
    expect(project.input().getAttribute('accept')).toBe('.obrn,.ovbrn,.json,.lbrn,.lbrn2');
    project.input().dispatchEvent(new Event('cancel'));

    const artwork = captureInput();
    const pendingArtwork = pickArtwork();
    expect(artwork.input().getAttribute('accept')).toBe('.svg,.dxf,.png,.jpg,.jpeg,.gif,.bmp,.webp');
    artwork.input().dispatchEvent(new Event('cancel'));

    return Promise.all([pendingProject, pendingArtwork]);
  });

  it('omits accept on iOS so .lbrn, .lbrn2, and .obrn are not greyed out', async () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    const project = captureInput();
    const pendingProject = pickProject();
    expect(project.input().hasAttribute('accept')).toBe(false);
    expect(project.input().accept).toBe('');
    project.input().dispatchEvent(new Event('cancel'));

    const artwork = captureInput();
    const pendingArtwork = pickArtwork();
    expect(artwork.input().hasAttribute('accept')).toBe(false);
    artwork.input().dispatchEvent(new Event('cancel'));
    await Promise.all([pendingProject, pendingArtwork]);
  });

  it('clicks the input before yielding so the tap is still a user gesture', () => {
    let clicked = false;
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {
      clicked = true;
    });
    const pending = pickProject();
    expect(clicked).toBe(true);
    document.querySelector('input[type="file"]')?.dispatchEvent(new Event('cancel'));
    return pending;
  });

  it('does not call the File System Access API', () => {
    const showOpenFilePicker = vi.fn();
    vi.stubGlobal('showOpenFilePicker', showOpenFilePicker);
    const captured = captureInput();
    const pending = pickProject();
    expect(showOpenFilePicker).not.toHaveBeenCalled();
    captured.input().dispatchEvent(new Event('cancel'));
    return pending;
  });

  it('reads a LightBurn file with File.text and rejects an unsupported file', async () => {
    const text = vi.spyOn(File.prototype, 'text');
    const captured = captureInput();
    const pending = pickProject();
    choose(captured.input(), new File([`<LightBurnProject></LightBurnProject>`], 'job.lbrn2', { type: 'text/xml' }));
    const picked = await pending;
    expect(text).toHaveBeenCalled();
    expect(picked).toMatchObject({ ok: true, kind: 'lightburn' });
    if (picked && picked.ok) expect(picked.file.text).toContain('LightBurnProject');

    const again = captureInput();
    const rejected = pickProject();
    choose(again.input(), new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    const bad = await rejected;
    expect(bad).toMatchObject({ ok: false });
    if (bad && !bad.ok) expect(bad.message).toContain('notes.txt');
  });

  it('reads an image with arrayBuffer and FileReader', async () => {
    const buffer = vi.spyOn(File.prototype, 'arrayBuffer');
    const reader = vi.spyOn(FileReader.prototype, 'readAsDataURL');
    const captured = captureInput();
    const pending = pickArtwork();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    choose(captured.input(), new File([png], 'scan.png', { type: 'image/png' }));
    const picked = await pending;
    expect(buffer).toHaveBeenCalled();
    expect(reader).toHaveBeenCalled();
    expect(picked).toMatchObject({ ok: true, kind: 'image' });
    if (picked && picked.ok) expect(picked.file.dataUrl).toMatch(/^data:image\/png/);
  });
});
