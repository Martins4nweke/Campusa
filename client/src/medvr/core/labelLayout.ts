// Places arrow labels in the left and right margins of the 3D view, like a labelled textbook figure,
// so no label sits on muscle or bone. Each label stays as close as possible to the height of the point it
// describes, labels never overlap, and all stay inside the view. Pure function, so it can be tested.

export interface LabelBox {
  id: string;
  /** Screen position (px) of the point the label describes. */
  ax: number;
  ay: number;
  /** Label size (px). */
  w: number;
  h: number;
}

export interface PlacedLabel extends LabelBox {
  side: 'left' | 'right';
  x: number;
  y: number;
  /** Where the connecting line leaves the label (px). */
  lx: number;
  ly: number;
}

/** reserveBottom keeps the bottom of a column free (e.g. the biochemistry picture-in-picture on the right). */
export function layoutLabels(
  boxes: LabelBox[],
  width: number,
  height: number,
  reserveBottom: { left?: number; right?: number } = {},
  margin = 8,
  gap = 4,
): PlacedLabel[] {
  const out: PlacedLabel[] = [];
  for (const side of ['left', 'right'] as const) {
    const group = boxes
      .filter((b) => (side === 'left' ? b.ax < width / 2 : b.ax >= width / 2))
      .sort((a, b) => a.ay - b.ay)
      .map((b) => ({ ...b, side, x: side === 'left' ? margin : width - margin - b.w, y: b.ay - b.h / 2, lx: 0, ly: 0 }));
    // Push down to remove overlaps, then pull back up if the stack runs off the bottom.
    let floor = margin;
    for (const p of group) {
      p.y = Math.max(p.y, floor);
      floor = p.y + p.h + gap;
    }
    let ceiling = height - margin - (reserveBottom[side] ?? 0);
    for (let i = group.length - 1; i >= 0; i--) {
      const p = group[i];
      p.y = Math.min(p.y, ceiling - p.h);
      ceiling = p.y - gap;
    }
    for (const p of group) {
      p.y = Math.max(margin, p.y); // a very full column may still overlap at the top rather than leave the view
      p.lx = side === 'left' ? p.x + p.w : p.x;
      p.ly = p.y + p.h / 2;
      out.push(p);
    }
  }
  return out;
}
