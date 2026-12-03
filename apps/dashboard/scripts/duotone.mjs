// One-off image treatment for the landing page (not part of the build).
// Usage: node scripts/duotone.mjs <in.jpg> <out-name> [cell]
// Crimson #8f1d2c → amber #ffb000 duotone + halftone dots. Writes public/img/<out>.webp/.avif (1200×800).
import sharp from "sharp";

const [, , src, name, cellArg] = process.argv;
const W = 1200;
const H = 800;
const CELL = Number(cellArg ?? 6);
const DARK = [0x1a, 0x05, 0x09];
const MID = [0x8f, 0x1d, 0x2c];
const LIGHT = [0xff, 0xb0, 0x00];

const { data } = await sharp(src)
  .resize(W, H, { fit: "cover", position: "attention" })
  .grayscale()
  .normalise()
  .raw()
  .toBuffer({ resolveWithObject: true });

const lum = (x, y) => data[Math.min(H - 1, y) * W + Math.min(W - 1, x)] / 255;
const ramp = (t) => {
  t = Math.max(0, Math.min(1, t));
  const [a, b, k] = t < 0.5 ? [DARK, MID, t * 2] : [MID, LIGHT, (t - 0.5) * 2];
  return a.map((v, i) => Math.round(v + (b[i] - v) * k));
};

// cell-average luminance → dot radius
const out = Buffer.alloc(W * H * 3);
for (let cy = 0; cy < H; cy += CELL) {
  for (let cx = 0; cx < W; cx += CELL) {
    let s = 0;
    let n = 0;
    for (let y = cy; y < cy + CELL && y < H; y++)
      for (let x = cx; x < cx + CELL && x < W; x++) {
        s += lum(x, y);
        n++;
      }
    const avg = s / n;
    const r = Math.sqrt(avg) * CELL * 0.72;
    const ox = cx + CELL / 2;
    const oy = cy + CELL / 2;
    for (let y = cy; y < cy + CELL && y < H; y++)
      for (let x = cx; x < cx + CELL && x < W; x++) {
        const l = lum(x, y);
        const d = Math.hypot(x + 0.5 - ox, y + 0.5 - oy);
        const inDot = Math.max(0, Math.min(1, r - d + 0.5)); // anti-aliased edge
        const t = l * (0.55 + 0.45 * inDot) + 0.12 * inDot;
        const c = ramp(t);
        out.set(c, (y * W + x) * 3);
      }
  }
}

const img = sharp(out, { raw: { width: W, height: H, channels: 3 } });
await img.clone().webp({ quality: 72 }).toFile(`public/img/${name}.webp`);
await img.clone().avif({ quality: 50 }).toFile(`public/img/${name}.avif`);
console.log("wrote", name);
