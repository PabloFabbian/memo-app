export function wavePath(peaks: ArrayLike<number>, range: { from: number; count: number }, bars: number): string {
  const total = Math.max(1, Math.round(bars));
  const length = peaks.length;
  let d = '';
  for (let i = 0; i < total; i += 1) {
    const a = range.from + (i / total) * range.count;
    const b = range.from + ((i + 1) / total) * range.count;
    const lo = Math.max(0, Math.floor(a));
    const hi = Math.min(length, Math.max(lo + 1, Math.ceil(b)));
    let peak = 0;
    for (let k = lo; k < hi; k += 1) if (peaks[k] > peak) peak = peaks[k];
    const h = Math.max(1.2, Math.sqrt(peak / 255) * 17);
    const x = ((i + 0.5) * 200) / total;
    d += `M${x.toFixed(2)} ${(20 - h).toFixed(1)}V${(20 + h).toFixed(1)}`;
  }
  return d;
}

export function barsFor(width: number): number {
  return Math.min(6000, Math.max(8, Math.round(width / 3)));
}

export function clipRange(offset: number, duration: number, sampleRate: number, bucket: number): { from: number; count: number } {
  return { from: (offset * sampleRate) / bucket, count: Math.max(1, (duration * sampleRate) / bucket) };
}
