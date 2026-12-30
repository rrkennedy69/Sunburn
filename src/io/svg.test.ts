import { describe, expect, it } from 'vitest';
import { prepareSvgForImport } from './svg';

const scaleOf = (attrs: string) =>
  prepareSvgForImport(`<svg xmlns="http://www.w3.org/2000/svg" ${attrs}></svg>`).scale;

describe('io/svg import scale', () => {
  it('measures one user unit from the page size and the viewBox', () => {
    expect(scaleOf('width="100mm" height="50mm" viewBox="0 0 200 100"')).toBeCloseTo(0.5, 9);
    expect(scaleOf('width="1in" height="1in" viewBox="0 0 96 96"')).toBeCloseTo(25.4 / 96, 9);
  });

  it('follows the ratio when only one side is declared', () => {
    expect(scaleOf('width="500mm" viewBox="0 0 1000 400"')).toBeCloseTo(0.5, 9);
    expect(scaleOf('height="200mm" viewBox="0 0 1000 400"')).toBeCloseTo(0.5, 9);
  });

  it('reads plain numbers as CSS pixels', () => {
    expect(scaleOf('viewBox="0 0 10 10"')).toBeCloseTo(25.4 / 96, 9);
    expect(scaleOf('width="96" height="96"')).toBeCloseTo(25.4 / 96, 9);
  });

  it('leaves files without any size alone', () => {
    expect(scaleOf('')).toBeNull();
  });
});
