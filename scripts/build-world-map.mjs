/**
 * Builds lib/world-map-data.json — a compact world map for the admin analytics
 * page: one path per country, keyed by ISO 3166-1 alpha-2 code.
 *
 * @svg-maps/world ships ~1.2 MB of full-precision relative paths. We parse
 * them, simplify the outlines (Ramer–Douglas–Peucker) and re-emit absolute
 * paths, which keeps the shape at the sizes we render (<= 900px wide) and
 * makes the file small enough to ship with the admin page.
 *
 * Usage: node scripts/build-world-map.mjs
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const source = require('@svg-maps/world');
const map = source.default || source;

const EPSILON = 0.6; // in map units (viewBox is 1010 x 666)

function parseSubpaths(path) {
  const subpaths = [];
  let current = [0, 0];
  let points = null;

  const tokens = path.match(/[mez]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === 'm' || token === 'M') {
      index += 1;
      const x = Number(tokens[index++]);
      const y = Number(tokens[index++]);
      current = [current[0] + x, current[1] + y];
      points = [current];
      subpaths.push(points);
      continue;
    }
    if (token === 'z' || token === 'Z') {
      index += 1;
      continue;
    }
    if (!points) {
      index += 1;
      continue;
    }
    const x = Number(token);
    const y = Number(tokens[index + 1]);
    index += 2;
    current = [current[0] + x, current[1] + y];
    points.push(current);
  }
  return subpaths;
}

function distanceToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function simplify(points, epsilon) {
  if (points.length < 3) return points;
  let maxDistance = 0;
  let splitIndex = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance = distanceToSegment(points[i], first, last);
    if (distance > maxDistance) {
      maxDistance = distance;
      splitIndex = i;
    }
  }
  if (maxDistance <= epsilon) return [first, last];
  return [
    ...simplify(points.slice(0, splitIndex + 1), epsilon).slice(0, -1),
    ...simplify(points.slice(splitIndex), epsilon),
  ];
}

const format = (value) => String(Math.round(value * 10) / 10);

function toPath(subpaths) {
  return subpaths
    .map((points) => simplify(points, EPSILON))
    .filter((points) => points.length >= 3)
    .map((points) => {
      const [first, ...rest] = points;
      const lines = rest.map(([x, y]) => `L${format(x)} ${format(y)}`).join('');
      return `M${format(first[0])} ${format(first[1])}${lines}Z`;
    })
    .join('');
}

const countries = [];
for (const location of map.locations) {
  const id = String(location.id).toUpperCase();
  if (!id || !location.path) continue;
  const path = toPath(parseSubpaths(location.path));
  if (path) countries.push({ id, path });
}

const json = JSON.stringify({ viewBox: map.viewBox, countries });
writeFileSync(new URL('../lib/world-map-data.json', import.meta.url), json);
console.log(`countries: ${countries.length}`);
console.log(`bytes: ${Buffer.byteLength(json)} (${(Buffer.byteLength(json) / 1024).toFixed(0)} KB)`);
