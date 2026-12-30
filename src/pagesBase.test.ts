import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { PAGES_BASE, resolvePagesBase } from './pagesBase';

describe('GitHub Pages base path', () => {
  it('matches the Sunburn repository name', () => {
    expect(PAGES_BASE).toBe('/Sunburn/');
    expect(resolvePagesBase('build')).toBe('/Sunburn/');
  });

  it('keeps the dev server at the site root', () => {
    expect(resolvePagesBase('serve')).toBe('/');
  });

  it('normalizes an explicit base and still accepts a root override', () => {
    expect(resolvePagesBase('build', 'Sunburn')).toBe('/Sunburn/');
    expect(resolvePagesBase('build', '/Sunburn')).toBe('/Sunburn/');
    expect(resolvePagesBase('build', '/')).toBe('/');
  });

  it('builds the desktop app with relative assets (regression: blank window)', () => {
    const scripts: Record<string, string> = pkg.scripts;
    for (const name of ['build', 'dev:build', 'docs:screenshots', 'docs:icon']) {
      expect(scripts[name], name).toContain('--base ./');
    }
    expect(scripts['build:web']).not.toContain('--base');
  });
});
