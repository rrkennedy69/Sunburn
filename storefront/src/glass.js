// Liquid Glass optics. Pure: works out where light entering each point of a pane comes from.

const INDEX = 1.5; // glass

/**
 * How far light shifts sideways, by distance from the rim (s: 0 at the rim, 1 where the
 * pane turns flat). The rim is a rounded "squircle" bevel; the shift is Snell's law.
 * Scaled so that the strongest shift is 1.
 */
const SHIFT = (() => {
  const raw = Array.from({ length: 128 }, (_, i) => {
    const s = (i + 0.5) / 128, u = 1 - s;
    const height = (1 - u ** 4) ** 0.25;
    const tilt = Math.atan(Math.min(6, u ** 3 / (1 - u ** 4) ** 0.75));
    return (height + 0.35) * Math.tan(tilt - Math.asin(Math.sin(tilt) / INDEX));
  });
  const top = Math.max(...raw);
  return raw.map((v) => v / top);
})();

/**
 * RGBA pixels for an SVG displacement map of a rounded pane. Red is the sideways shift and
 * green the vertical one; 128 is none. Every shift points inwards, as in a convex lens.
 */
export const lensMap = (w, h, radius, rim) => {
  const out = new Uint8ClampedArray(w * h * 4);
  const r = Math.min(radius, w / 2, h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), corner = Math.hypot(ox, oy);
      const depth = r - corner - Math.min(Math.max(qx, qy), 0);
      // Outward direction: from the corner's centre, or straight out of the nearest side.
      let nx = 0, ny = 0;
      if (corner > 0) { nx = ox / corner; ny = oy / corner; } else if (qx > qy) nx = 1; else ny = 1;
      const s = depth / rim;
      const shift = s >= 1 ? 0 : SHIFT[Math.max(0, Math.min(127, Math.floor(s * 128)))];
      const i = (y * w + x) * 4;
      out[i] = 128 - Math.sign(px) * nx * shift * 127;
      out[i + 1] = 128 - Math.sign(py) * ny * shift * 127;
      out[i + 2] = 128;
      out[i + 3] = 255;
    }
  }
  return out;
};

/**
 * The SVG filter that bends a picture through that map. Red, green and blue bend by slightly
 * different amounts. Its area is given relative to the pane (the default units): WebKit measures
 * userSpaceOnUse from the page, which puts the bend outside the pane and leaves it blank.
 */
export const lensFilter = ({ id, map, blur, reach, rainbow }) => {
  const pass = (name, k, row) => `<feDisplacementMap in="soft" in2="map" scale="${(reach * 2 * k).toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="${name}0"/><feColorMatrix in="${name}0" type="matrix" values="${[0, 1, 2].map((c) => (c === row ? [0, 1, 2].map((n) => +(n === c)) : [0, 0, 0]).join(' ') + ' 0 0').join(' ')} 0 0 0 1 0" result="${name}"/>`;
  return `<svg width="0" height="0"><filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
    <feImage href="${map}" preserveAspectRatio="none" result="map"/><feGaussianBlur in="SourceGraphic" stdDeviation="${blur.toFixed(2)}" result="soft"/>
    ${pass('r', 1, 0)}${pass('g', 1 - 0.16 * rainbow, 1)}${pass('b', 1 - 0.32 * rainbow, 2)}<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen"/></filter></svg>`;
};
