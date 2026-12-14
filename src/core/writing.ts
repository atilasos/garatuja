import { clamp, layoutPlain, longestWordWidth, type MeasureContext, type PlainLayout } from './labels';
import { insidePanel } from './panels';
import type { PagePanel, Point, Rect, WritingArea } from './types';

/** The first ruled row starts above its line, leaving a quarter of the row for descenders. */
export function ruled(x: number, baseline: number, w: number, spacing: number, rows = 1, centered = false): WritingArea {
  return { x, y: baseline - spacing * .75, w, h: rows * spacing, spacing, ...(centered ? { centered } : {}) };
}

/** A tap anywhere in a shape or on a row picks the same starting point. */
export function writingAt(areas: readonly WritingArea[] | undefined, point: Point): WritingArea | undefined {
  const area = areas?.find(box => box.circle
    ? Math.hypot(point.x - box.x - box.w / 2, point.y - box.y - box.h / 2) <= box.w / 2 + 5
    : point.x >= box.x - 12 && point.x <= box.x + box.w + 12 &&
      point.y >= box.y - 14 && point.y <= box.y + box.h + 14);
  if (!area) return;
  if (area.circle) {
    // The full circle accepts taps. Write in its inscribed square, clear of the outline.
    const side = Math.floor(area.w * .67);
    return { x: area.x + (area.w - side) / 2, y: area.y + (area.h - side) / 2,
      w: side, h: side, centered: true };
  }
  const { spacing } = area;
  if (!spacing) return area;
  const offset = clamp(Math.floor((point.y - area.y) / spacing) * spacing, 0, area.h - spacing);
  return { ...area, y: area.y + offset, h: area.h - offset };
}

/** Align the actual font baseline with the rule, even when the child changes font.
 * Prefer whole words. Use smaller letters in short headings before splitting a word. */
export function fitWriting(area: WritingArea, text: string, font: string, requested: number, ctx: MeasureContext) {
  const { spacing, centered } = area;
  const inset = Math.min(32, area.w * .04);
  const w = area.w - 2 * inset;
  const maximum = spacing ? Math.min(requested, Math.floor(spacing * .68)) : requested;
  const minimum = Math.min(maximum, 32);
  const measure = (size: number) => {
    const plain = layoutPlain(text, font, size, w, ctx, spacing);
    const h = plain.lines.length * plain.lineHeight;
    const y = spacing ? area.y + .75 * spacing - plain.baseline : area.y + (area.h - h) / 2;
    const rect = { x: area.x + inset, y: spacing ? y : Math.max(area.y, y), w, h };
    const fits = h <= area.h && plain.width <= w;
    const whole = longestWordWidth(text, word => ctx.measureText(word).width) <= w;
    return { plain, rect, size, fits, whole, centered };
  };
  let best = measure(maximum);
  // A forced line break cannot be fixed by shrinking the letters. Keep the draft readable.
  if (spacing && text.split('\n').length > area.h / spacing) return best;
  if (!best.fits || !best.whole) {
    let low = minimum;
    let high = maximum - 1;
    best = measure(minimum);
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const next = measure(mid);
      if (next.fits && next.whole) {
        best = next;
        low = mid + 1;
      } else high = mid - 1;
    }
  }
  return best;
}

type InkLayout = Omit<PlainLayout, 'width'>;

/**
 * The ink of each line of a block at `rect`, measured as it will be painted. Glyphs may reach
 * outside their line box: the tail of a handwritten j goes left of it and below it.
 */
function inkOf(ctx: CanvasRenderingContext2D, plain: InkLayout, rect: Rect, centered: boolean, stroke: number): Rect[] {
  ctx.font = plain.font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return plain.lines.flatMap((line, i) => {
    if (!line.trim()) return [];
    const m = ctx.measureText(line);
    const base = rect.y + i * plain.lineHeight + plain.baseline;
    const x = rect.x + (centered ? (rect.w - m.width) / 2 : 0);
    const left = x - Math.max(0, m.actualBoundingBoxLeft);
    const right = x + Math.max(m.width, m.actualBoundingBoxRight);
    const top = Math.min(rect.y + i * plain.lineHeight, base - m.actualBoundingBoxAscent);
    const bottom = Math.max(rect.y + (i + 1) * plain.lineHeight, base + m.actualBoundingBoxDescent);
    // Include the outline and one pixel all round for the soft edge of the glyphs.
    const pad = 1 + Math.ceil(stroke / 2);
    return [{ x: Math.floor(left) - pad, y: Math.floor(top) - pad,
      w: Math.ceil(right) - Math.floor(left) + pad * 2, h: Math.ceil(bottom) - Math.floor(top) + pad * 2 }];
  });
}

/** Move a block just enough for the ink (including overhangs) to clear a rounded frame. */
export function keepInkInside(ctx: CanvasRenderingContext2D, plain: InkLayout, rect: Rect, panel: PagePanel, centered = false, stroke = 0): Rect | undefined {
  const ink = inkOf(ctx, plain, rect, centered, stroke);
  if (!ink.length) return rect;
  const left = Math.min(...ink.map(box => box.x));
  const right = Math.max(...ink.map(box => box.x + box.w));
  const up = Math.min(...ink.map(box => box.y));
  const down = Math.max(...ink.map(box => box.y + box.h));
  if (right - left > panel.w || down - up > panel.h) return;
  // A panel is convex: a line is whole when the four corners of its ink are inside.
  const whole = (boxes: Rect[]) => boxes.every(box =>
    [[box.x, box.y], [box.x + box.w - 1, box.y], [box.x, box.y + box.h - 1], [box.x + box.w - 1, box.y + box.h - 1]]
      .every(([x, y]) => insidePanel(panel, { x: x + .5, y: y + .5 })));
  // First the smallest move that brings the ink inside the frame; if a rounded corner still cuts
  // it, a move into the box that the corners leave free (0,3 of the radius further in).
  for (const inset of [0, Math.ceil(panel.r * .3)]) {
    const room = { x: panel.x + inset, y: panel.y + inset, w: panel.w - 2 * inset, h: panel.h - 2 * inset };
    if (right - left > room.w || down - up > room.h) break;
    const dx = left < room.x ? room.x - left : Math.min(0, room.x + room.w - right);
    const dy = up < room.y ? room.y - up : Math.min(0, room.y + room.h - down);
    const moved = ink.map(box => ({ ...box, x: box.x + dx, y: box.y + dy }));
    if (whole(moved)) return { ...rect, x: rect.x + dx, y: rect.y + dy };
  }
  return undefined;
}
