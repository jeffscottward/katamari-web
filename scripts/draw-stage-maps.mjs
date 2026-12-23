#!/usr/bin/env node
/** Draws the top-down plan of every stage in docs/design/stage-plans.json as an SVG picture. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plans = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/design/stage-plans.json'), 'utf8'));
const S = 16;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const center = ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2];

for (const p of plans) {
  if (p.level) {
    // A stage that exists brings its own zones, route and size, so the picture cannot be out of date.
    const level = JSON.parse(fs.readFileSync(path.join(ROOT, p.level), 'utf8'));
    const { minX, minZ, maxX, maxZ } = level.bounds;
    p.bounds = [minX, minZ, maxX, maxZ];
    p.zones = level.zones.map((z) => ({ name: z.name, from: z.fromCm, rect: z.rect, color: p.zones[z.name] }));
    p.route = level.route;
  }
  const [x0, z0, x1, z1] = p.bounds;
  const X = (x) => ((x - x0 + 1) * S).toFixed(1);
  const Z = (z) => ((z - z0 + 4) * S).toFixed(1);
  const w = (x1 - x0 + 2) * S, h = (z1 - z0 + 5) * S;
  const text = (x, z, s, size = 13, fill = '#f5efe2', extra = '') =>
    `<text x="${X(x)}" y="${Z(z)}" font-size="${size}" fill="${fill}" text-anchor="middle" ${extra}>${esc(s)}</text>`;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="system-ui, sans-serif">`,
    `<defs><marker id="a" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="#ffd447"/></marker></defs>`,
    `<rect width="${w}" height="${h}" fill="#14161f"/><text x="20" y="34" font-size="20" font-weight="700" fill="#fff">${esc(p.title)}</text>`];
  for (const z of p.zones) {
    const [a, b, c, d] = z.rect;
    out.push(`<rect x="${X(a)}" y="${Z(b)}" width="${(c - a) * S}" height="${(d - b) * S}" fill="${z.color}" fill-opacity=".34" stroke="${z.color}" stroke-width="2"/>`);
  }
  for (const f of p.features) {
    const [cx, cz, rw, rd] = [X(f.x), Z(f.z), (f.w * S) / 2, (f.d * S) / 2];
    if (f.t === 'water') out.push(`<ellipse cx="${cx}" cy="${cz}" rx="${rw}" ry="${rd}" fill="#3aa0dc"/>`);
    else if (f.t === 'hill') for (const k of [1, 0.7, 0.4]) out.push(`<ellipse cx="${cx}" cy="${cz}" rx="${rw * k}" ry="${rd * k}" fill="#4f9a45" fill-opacity=".55" stroke="#bfe8a6"/>`);
    else if (f.t === 'rail') out.push(`<rect x="${cx - rw}" y="${cz - rd}" width="${rw * 2}" height="${rd * 2}" fill="none" stroke="#dfe5f2" stroke-width="6" stroke-dasharray="3 7"/>`);
    else out.push(`<rect x="${cx - rw}" y="${cz - rd}" width="${rw * 2}" height="${rd * 2}" fill="#2b2a3d" fill-opacity=".75" stroke="#f5efe2" stroke-opacity=".5"/>`);
    out.push(text(f.x, f.z + 0.3, f.label, 11));
  }
  out.push(`<polyline points="${p.route.map(([x, z]) => `${X(x)},${Z(z)}`).join(' ')}" fill="none" stroke="#ffd447" stroke-width="5" stroke-linejoin="round" stroke-dasharray="2 9" stroke-linecap="round" marker-end="url(#a)"/>`);
  for (const g of p.gates) out.push(`<circle cx="${X(g.x)}" cy="${Z(g.z)}" r="17" fill="#e8553d" stroke="#fff" stroke-width="2"/>`, text(g.x, g.z + 0.28, `${g.cm}`, 12, '#fff', 'font-weight="700"'));
  for (const z of p.zones) {
    const [x] = center(z.rect);
    out.push(text(x, z.rect[1] + 1.1, `${z.name} · from ${z.from} cm`, 13, '#fff', 'font-weight="700" stroke="#14161f" stroke-width="3" paint-order="stroke"'));
  }
  const [sx, sz] = p.route[0];
  out.push(`<circle cx="${X(sx)}" cy="${Z(sz)}" r="9" fill="#fff"/>`, text(sx, sz + 1.5, 'START', 12, '#fff', 'font-weight="700"'));
  out.push(`<text x="${w - 16}" y="34" text-anchor="end" font-size="13" fill="#ffd447">yellow: item route · red: size gate in cm</text></svg>`);
  fs.writeFileSync(path.join(ROOT, `docs/design/img/${p.id}-plan.svg`), out.join('\n'));
  console.log(p.id, `${w}x${h}`);
}
