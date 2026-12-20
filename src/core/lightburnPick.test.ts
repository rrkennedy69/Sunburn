import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickLightBurnConfigFiles } from './lightburnPick';
import { LIGHTBURN_CONFIG_ACCEPT } from '@/io/lightburnConfig/detect';

function captureInput(): { input: () => HTMLInputElement } {
  let found: HTMLInputElement | null = null;
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    found = this;
  });
  return {
    input: () => {
      if (!found) throw new Error('file input was not clicked');
      return found;
    },
  };
}

afterEach(() => {
  document.querySelectorAll('input[type="file"]').forEach((node) => node.remove());
});

describe('LightBurn config picker', () => {
  it('sets the desktop accept list and allows multiple files', () => {
    const capture = captureInput();
    const pending = pickLightBurnConfigFiles();
    expect(capture.input().getAttribute('accept')).toBe(LIGHTBURN_CONFIG_ACCEPT);
    expect(capture.input().multiple).toBe(true);
    capture.input().dispatchEvent(new Event('cancel'));
    return pending;
  });

  it('omits accept on iOS so LightBurn config files stay selectable', () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    const capture = captureInput();
    const pending = pickLightBurnConfigFiles();
    expect(capture.input().hasAttribute('accept')).toBe(false);
    capture.input().dispatchEvent(new Event('cancel'));
    return pending;
  });
});
