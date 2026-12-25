/**
 * A smooth path through points that never overshoots them (monotone cubic). Used for
 * the camera: it speeds up and slows down softly, and never walks backwards.
 */
export function curve(points: ReadonlyArray<readonly [at: number, value: number]>): (t: number) => number {
  const n = points.length;
  const d = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const m = points.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  d.forEach((s, i) => {
    if (s === 0) return void (m[i] = m[i + 1] = 0);
    const a = m[i] / s;
    const b = m[i + 1] / s;
    const h = Math.hypot(a, b);
    if (h > 3) {
      m[i] = (3 * a * s) / h;
      m[i + 1] = (3 * b * s) / h;
    }
  });
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (t > points[i + 1][0]) i++;
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const w = x1 - x0;
    const u = (t - x0) / w;
    const u2 = u * u;
    const u3 = u2 * u;
    return y0 * (2 * u3 - 3 * u2 + 1) + m[i] * w * (u3 - 2 * u2 + u) + y1 * (3 * u2 - 2 * u3) + m[i + 1] * w * (u3 - u2);
  };
}
