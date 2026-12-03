import { describe, expect, it } from 'vitest';
import {
  insidePanel, intersectRect, maxPanelRadius, nearestPanel, outsideRects, panelAt, panelRows, snapPanel, usablePanels,
} from '../../src/core/panels';
import { CANVAS_H, CANVAS_W, type PagePanel, type Rect, type StarterDef } from '../../src/core/types';

const starters = Object.values(import.meta.glob<StarterDef>('../../src/starters/*.ts', { eager: true, import: 'default' }));
const comics: Record<string, number[]> = {
  'comic-1': [1], 'comic-2': [2], 'comic-3': [3], 'comic-4': [2, 2], 'comic-6': [3, 3],
  'comic-1-2': [1, 2], 'comic-2-1': [2, 1], 'comic-strips-3': [1, 1, 1],
};
const area = (rect: Rect) => rect.w * rect.h;

describe('comic panel geometry', () => {
  it('lays rows of panels on whole pixels, inside the area and one gutter apart', () => {
    const page = { x: 48, y: 48, w: CANVAS_W - 96, h: CANVAS_H - 96 };
    const [top, left, right] = panelRows(page, [1, 2], 40, 18);
    expect(top).toEqual({ x: 48, y: 48, w: 1504, h: 532, r: 18 });
    expect(left).toEqual({ x: 48, y: 620, w: 732, h: 532, r: 18 });
    expect(right).toEqual({ x: 820, y: 620, w: 732, h: 532, r: 18 });
    for (const panel of panelRows(page, [3, 3], 40, 18)) {
      expect([panel.x, panel.y, panel.w, panel.h].every(Number.isInteger)).toBe(true);
      expect(panel.x + panel.w).toBeLessThanOrEqual(page.x + page.w);
    }
  });

  it('snaps a panel to whole pixels and keeps its corner radius possible', () => {
    expect(snapPanel({ x: 10.4, y: 19.6, w: 30.2, h: 8, r: 18 })).toEqual({ x: 10, y: 20, w: 31, h: 8, r: 4 });
  });

  it('keeps corners gently rounded: a larger radius is reduced to 48 px, wherever the panel comes from', () => {
    expect(maxPanelRadius).toBe(48);
    expect(snapPanel({ x: 100, y: 100, w: 600, h: 600, r: 300 })).toEqual({ x: 100, y: 100, w: 600, h: 600, r: 48 });
    expect(snapPanel({ x: 100, y: 100, w: 600, h: 600, r: 48 }).r).toBe(48);
    // A template plug-in may declare any panel: the page keeps the usable ones, normalised the same way.
    const plugin: StarterDef = {
      id: 'round', label: { pt: 'Redonda', en: 'Round' }, category: { pt: 'Estruturas', en: 'Layouts' }, paper() {},
      panels: () => [{ x: 100.4, y: 100, w: 600, h: 600, r: 300 }, { x: 800, y: 100, w: .2, h: 600, r: 0 }],
    };
    expect(usablePanels(plugin.panels?.(CANVAS_W, CANVAS_H))).toEqual([{ x: 100, y: 100, w: 600, h: 600, r: 48 }]);
    expect(usablePanels(undefined)).toEqual([]);
  });

  it('measures how near a panel is to its rounded outline, not to its bounding box', () => {
    const round: PagePanel = { x: 50, y: 50, w: 300, h: 300, r: 48 };
    const strip: PagePanel = { x: 0, y: 0, w: 45, h: 400, r: 0 };
    // (52, 52) is inside the box of the round panel but 17 px outside its corner; the strip is 7 px away.
    expect(insidePanel(round, { x: 52, y: 52 })).toBe(false);
    expect(nearestPanel([round, strip], { x: 52, y: 52 })).toBe(strip);
    expect(nearestPanel([round, strip], { x: 70, y: 70 })).toBe(round);
    expect(nearestPanel([round, strip], { x: 200, y: 200 })).toBe(round);
    expect(nearestPanel([], { x: 1, y: 1 })).toBeUndefined();
  });

  for (const [id, rows] of Object.entries(comics)) {
    it(`${id} declares the panels its frames show`, () => {
      const starter = starters.find(candidate => candidate.id === id);
      expect(starter?.label.pt).toMatch(/^Banda desenhada: /);
      const panels = starter?.panels?.(CANVAS_W, CANVAS_H) ?? [];
      expect(panels).toHaveLength(rows.reduce((sum, count) => sum + count, 0));
      const frames: number[][] = [];
      const ctx = new Proxy({}, {
        get: (_target, key) => key === 'roundRect' ? (...args: number[]) => { frames.push(args); } : () => {},
        set: () => true,
      }) as CanvasRenderingContext2D;
      starter?.foreground?.(ctx, CANVAS_W, CANVAS_H);
      expect(frames).toEqual(panels.map(({ x, y, w, h, r }) => [x, y, w, h, r]));
      for (const [index, panel] of panels.entries()) {
        expect(panel.x >= 0 && panel.y >= 0 && panel.x + panel.w <= CANVAS_W && panel.y + panel.h <= CANVAS_H).toBe(true);
        for (const other of panels.slice(index + 1)) expect(intersectRect(panel, other)).toBeUndefined();
      }
    });
  }

  it('declares panels only for the comic templates', () => {
    expect(starters.filter(starter => starter.panels).map(starter => starter.id).sort()).toEqual(Object.keys(comics).sort());
  });

  it('finds the panel under a point and none in the gutter, the margin or a cut corner', () => {
    const panels = panelRows({ x: 48, y: 48, w: 1504, h: 1104 }, [2], 40, 18);
    expect(panelAt(panels, { x: 400, y: 600 })).toBe(panels[0]);
    expect(panelAt(panels, { x: 1200, y: 600 })).toBe(panels[1]);
    expect(panelAt(panels, { x: 800, y: 600 })).toBeUndefined();
    expect(panelAt(panels, { x: 20, y: 600 })).toBeUndefined();
    expect(insidePanel(panels[0], { x: 49, y: 49 })).toBe(false);
    expect(insidePanel(panels[0], { x: 56, y: 56 })).toBe(true);
    expect(insidePanel(panels[0], { x: 49, y: 600 })).toBe(true);
    expect(insidePanel(panels[0], { x: 780, y: 600 })).toBe(false);
  });
});

describe('confining a gesture to its panel', () => {
  const panel: PagePanel = { x: 10, y: 8, w: 30, h: 20, r: 6 };

  /** Every pixel of `dirty`, marked 1 where `outsideRects` would put the snapshot back. */
  function restored(dirty: Rect, shape: PagePanel) {
    const marks = new Map<string, number>();
    const rects = outsideRects(dirty, shape);
    for (const rect of rects) {
      expect([rect.x, rect.y, rect.w, rect.h].every(Number.isInteger)).toBe(true);
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) marks.set(`${x},${y}`, (marks.get(`${x},${y}`) ?? 0) + 1);
      }
    }
    return { marks, rects };
  }

  it('puts back every pixel painted outside the panel, once, and none inside', () => {
    for (const dirty of [{ x: 0, y: 0, w: 50, h: 40 }, { x: 3, y: 2, w: 44, h: 36 }, { x: 12, y: 0, w: 9, h: 12 }, { x: 36, y: 24, w: 14, h: 16 }]) {
      const { marks } = restored(dirty, panel);
      let kept = 0;
      for (let y = dirty.y; y < dirty.y + dirty.h; y++) {
        for (let x = dirty.x; x < dirty.x + dirty.w; x++) {
          const inside = insidePanel(panel, { x: x + .5, y: y + .5 });
          if (inside) kept++;
          if ((marks.get(`${x},${y}`) ?? 0) !== (inside ? 0 : 1)) throw new Error(`pixel ${x},${y} of ${JSON.stringify(dirty)}`);
        }
      }
      expect(marks.size).toBe(area(dirty) - kept);
    }
  });

  it('costs nothing for a mark inside the panel and one rectangle for a mark outside it', () => {
    expect(outsideRects({ x: 18, y: 10, w: 10, h: 10 }, panel)).toEqual([]);
    expect(outsideRects({ x: 60, y: 0, w: 5, h: 5 }, panel)).toEqual([{ x: 60, y: 0, w: 5, h: 5 }]);
    expect(outsideRects({ x: 0, y: 0, w: 0, h: 5 }, panel)).toEqual([]);
    // Straight edges share rectangles: a square-cornered panel in the middle of a mark needs four.
    expect(outsideRects({ x: 0, y: 0, w: 50, h: 40 }, { ...panel, r: 0 })).toEqual([
      { x: 0, y: 0, w: 50, h: 8 }, { x: 0, y: 8, w: 10, h: 20 }, { x: 40, y: 8, w: 10, h: 20 }, { x: 0, y: 28, w: 50, h: 12 },
    ]);
  });

  it('restores only the pixels outside a panel with very round corners, not its corner squares', () => {
    // A whole-sheet panel with the largest radius a file may carry: the corner squares hold 1,44 million pixels.
    const sheet = { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H };
    const round: PagePanel = { ...sheet, r: 600 };
    const rects = outsideRects(sheet, round);
    const pixels = rects.reduce((sum, rect) => sum + area(rect), 0);
    let outside = 0;
    for (let y = 0; y < CANVAS_H; y++) {
      for (let x = 0; x < CANVAS_W; x++) if (!insidePanel(round, { x: x + .5, y: y + .5 })) outside++;
    }
    expect(pixels).toBe(outside);
    expect(outside).toBeLessThan(310_000);
    expect(rects.length).toBeLessThanOrEqual(2 * CANVAS_H);
    for (const rect of rects) {
      for (const [x, y] of [[rect.x, rect.y], [rect.x + rect.w - 1, rect.y], [rect.x, rect.y + rect.h - 1], [rect.x + rect.w - 1, rect.y + rect.h - 1]]) {
        expect(insidePanel(round, { x: x + .5, y: y + .5 })).toBe(false);
      }
    }
  });
});
