import type { L10n, PagePanel, Point, Rect } from './types';

/** A page never needs more panels than this; imported files are held to it. */
export const maxPanels = 24;

export const outsidePanels: L10n = {
  pt: 'Aqui é a margem. Começa dentro de uma vinheta. Para desenhar na folha toda, vai a Organizar e desliga «Dentro da vinheta».',
  en: 'This is the margin. Start inside a panel. To draw on the whole sheet, go to Arrange and turn off “Inside the panel”.',
};

/** Whole-pixel copy of a panel, so its straight edges fall between pixels and its corners stay round. */
export function snapPanel(panel: PagePanel): PagePanel {
  const x = Math.round(panel.x);
  const y = Math.round(panel.y);
  const w = Math.round(panel.x + panel.w) - x;
  const h = Math.round(panel.y + panel.h) - y;
  return { x, y, w, h, r: Math.max(0, Math.min(panel.r, w / 2, h / 2)) };
}

/** Split an area into rows of panels: `rows[i]` is how many panels row `i` holds. */
export function panelRows(area: Rect, rows: readonly number[], gap: number, r: number): PagePanel[] {
  const h = (area.h - gap * (rows.length - 1)) / rows.length;
  return rows.flatMap((count, row) => {
    const w = (area.w - gap * (count - 1)) / count;
    return Array.from({ length: count }, (_, column) =>
      snapPanel({ x: area.x + column * (w + gap), y: area.y + row * (h + gap), w, h, r }));
  });
}

export function insidePanel(panel: PagePanel, p: Point): boolean {
  if (p.x < panel.x || p.y < panel.y || p.x >= panel.x + panel.w || p.y >= panel.y + panel.h) return false;
  // Distance into the corner squares; zero along the straight edges.
  const dx = Math.max(panel.x + panel.r - p.x, p.x - (panel.x + panel.w - panel.r), 0);
  const dy = Math.max(panel.y + panel.r - p.y, p.y - (panel.y + panel.h - panel.r), 0);
  return dx * dx + dy * dy <= panel.r * panel.r;
}

export function panelAt(panels: readonly PagePanel[], p: Point): PagePanel | undefined {
  return panels.find(panel => insidePanel(panel, p));
}

export function intersectRect(a: Rect, b: Rect): Rect | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

/** The parts of `area` outside the bounding box of `panel`: whole rectangles that never overlap. */
export function outsideBands(area: Rect, panel: Rect): Rect[] {
  const inner = intersectRect(area, panel);
  if (!inner) return area.w > 0 && area.h > 0 ? [area] : [];
  const right = area.x + area.w;
  const bottom = area.y + area.h;
  return [
    { x: area.x, y: area.y, w: area.w, h: inner.y - area.y },
    { x: area.x, y: inner.y + inner.h, w: area.w, h: bottom - inner.y - inner.h },
    { x: area.x, y: inner.y, w: inner.x - area.x, h: inner.h },
    { x: inner.x + inner.w, y: inner.y, w: right - inner.x - inner.w, h: inner.h },
  ].filter(band => band.w > 0 && band.h > 0);
}

/** The parts of `area` inside the four corner squares of a whole-pixel `panel`, where the rounding decides. */
export function cornerZones(area: Rect, panel: PagePanel): Rect[] {
  const side = Math.ceil(panel.r);
  if (!side) return [];
  const xs = [...new Set([panel.x, Math.max(panel.x + side, panel.x + panel.w - side)])];
  const ys = [...new Set([panel.y, Math.max(panel.y + side, panel.y + panel.h - side)])];
  const zones: Rect[] = [];
  for (const y of ys) {
    for (const x of xs) {
      const zone = intersectRect(area, { x, y, w: Math.min(side, panel.x + panel.w - x), h: Math.min(side, panel.y + panel.h - y) });
      if (zone) zones.push(zone);
    }
  }
  return zones;
}

/**
 * Copy `source` over `target` wherever a pixel of `area` has its centre outside `panel`.
 * Both buffers hold the RGBA rows of `area`, which uses whole page pixels.
 */
export function restoreOutside(target: Uint8ClampedArray, source: Uint8ClampedArray, area: Rect, panel: PagePanel) {
  for (let row = 0; row < area.h; row++) {
    const start = row * area.w * 4;
    let from = area.w;
    let to = 0;
    for (let column = 0; column < area.w; column++) {
      if (!insidePanel(panel, { x: area.x + column + .5, y: area.y + row + .5 })) continue;
      from = Math.min(from, column);
      to = column + 1;
    }
    // A panel is convex, so the pixels of a row that belong to it are one run.
    if (from >= to) target.set(source.subarray(start, start + area.w * 4), start);
    else {
      target.set(source.subarray(start, start + from * 4), start);
      target.set(source.subarray(start + to * 4, start + area.w * 4), start + to * 4);
    }
  }
}
