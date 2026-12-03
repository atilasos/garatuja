import type { L10n, PagePanel, Point, Rect } from './types';

/** A page never needs more panels than this; imported files are held to it. */
export const maxPanels = 24;
/** A panel narrower or shorter than this is too small to draw in: 48 px is the smallest target of the desk. */
export const minPanelSide = 48;

export const outsidePanels: L10n = {
  pt: 'Aqui é a margem. Começa dentro de uma vinheta. Para desenhar na folha toda, vai a Organizar e desliga «Dentro da vinheta».',
  en: 'This is the margin. Start inside a panel. To draw on the whole sheet, go to Arrange and turn off “Inside the panel”.',
};

/**
 * Corners are never rounder than this. The templates use 18 px; a larger radius, from a file or
 * a template plug-in, is reduced, so text and tools can treat every panel as a gently rounded box.
 */
export const maxPanelRadius = 48;

/**
 * The one way a panel is made ready for use, wherever it comes from (a template, a saved page, a
 * file): on whole pixels, so its straight edges fall between pixels, and with a possible radius.
 */
export function snapPanel(panel: PagePanel): PagePanel {
  const x = Math.round(panel.x);
  const y = Math.round(panel.y);
  const w = Math.round(panel.x + panel.w) - x;
  const h = Math.round(panel.y + panel.h) - y;
  return { x, y, w, h, r: Math.max(0, Math.min(panel.r, maxPanelRadius, w / 2, h / 2)) };
}

/** The panels of a template or of a saved page, ready for use; those that round to nothing are left out. */
export function usablePanels(panels: readonly PagePanel[] | undefined): PagePanel[] {
  return (panels ?? []).map(snapPanel).filter(panel => panel.w > 0 && panel.h > 0);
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

/** The panel under a point, or else the one whose rounded outline is closest to it. */
export function nearestPanel(panels: readonly PagePanel[], p: Point): PagePanel | undefined {
  // A rounded box is every point within `r` of the box drawn `r` further in.
  const distance = ({ x, y, w, h, r }: PagePanel) => Math.max(0, Math.hypot(
    Math.max(x + r - p.x, p.x - (x + w - r), 0), Math.max(y + r - p.y, p.y - (y + h - r), 0)) - r);
  return panelAt(panels, p) ?? panels.reduce<PagePanel | undefined>(
    (best, panel) => !best || distance(panel) < distance(best) ? panel : best, undefined);
}

export function intersectRect(a: Rect, b: Rect): Rect | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

/**
 * Whole-pixel rectangles that cover exactly the pixels of `area` whose centre lies outside `panel`.
 * `area` uses whole page pixels and `panel` is a whole-pixel panel (see `snapPanel`). The work is
 * one small calculation per row, whatever the corner radius: nothing inside the panel is visited.
 */
export function outsideRects(area: Rect, panel: PagePanel): Rect[] {
  if (area.w <= 0 || area.h <= 0) return [];
  const inner = intersectRect(area, panel);
  if (!inner) return [area];
  const areaRight = area.x + area.w;
  const rects: Rect[] = [];
  const add = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) rects.push({ x, y, w, h }); };
  add(area.x, area.y, area.w, inner.y - area.y);
  // Rows that cross the panel: what lies left and right of the run of pixels inside it.
  // Consecutive rows with the same run share one rectangle, so straight edges cost two.
  let open: { y: number; from: number; to: number } | undefined;
  const close = (end: number) => {
    if (!open) return;
    add(area.x, open.y, open.from - area.x, end - open.y);
    add(open.to, open.y, areaRight - open.to, end - open.y);
    open = undefined;
  };
  const panelRight = panel.x + panel.w;
  for (let y = inner.y; y < inner.y + inner.h; y++) {
    const cy = y + .5;
    const dy = Math.max(panel.y + panel.r - cy, cy - (panel.y + panel.h - panel.r), 0);
    const inset = dy > 0 ? panel.r - Math.sqrt(Math.max(0, panel.r * panel.r - dy * dy)) : 0;
    let from = Math.max(inner.x, Math.ceil(panel.x + inset - .5));
    let to = Math.min(inner.x + inner.w, Math.floor(panelRight - inset - .5) + 1);
    // The square root may land a hair off the edge: settle the two end pixels with the same test as everything else.
    while (from < to && !insidePanel(panel, { x: from + .5, y: cy })) from++;
    while (from > inner.x && insidePanel(panel, { x: from - .5, y: cy })) from--;
    while (to > from && !insidePanel(panel, { x: to - .5, y: cy })) to--;
    while (to < inner.x + inner.w && insidePanel(panel, { x: to + .5, y: cy })) to++;
    if (from >= to) from = to = inner.x;
    if (open && open.from === from && open.to === to) continue;
    close(y);
    open = { y, from, to };
  }
  close(inner.y + inner.h);
  add(area.x, inner.y + inner.h, area.w, area.y + area.h - inner.y - inner.h);
  return rects;
}
