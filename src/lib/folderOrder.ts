export function mergeOrder(all: number[], subset: number[]): number[] | null {
  const known = new Set(all);
  if (new Set(subset).size !== subset.length || !subset.every((id) => known.has(id))) return null;
  const chosen = new Set(subset);
  let next = 0;
  return all.map((id) => (chosen.has(id) ? subset[next++] : id));
}
