import { describe, expect, it } from 'vitest';
import {
  cornerZones, insidePanel, intersectRect, outsideBands, panelAt, panelRows, restoreOutside, snapPanel,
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

  it('splits what lies outside the panel into rectangles that do not overlap', () => {
    const dirty = { x: 0, y: 0, w: 50, h: 40 };
    const bands = outsideBands(dirty, panel);
    expect(bands.reduce((sum, band) => sum + area(band), 0)).toBe(area(dirty) - area(panel));
    for (const [index, band] of bands.entries()) {
      expect(intersectRect(band, panel)).toBeUndefined();
      for (const other of bands.slice(index + 1)) expect(intersectRect(band, other)).toBeUndefined();
    }
    expect(outsideBands({ x: 12, y: 10, w: 5, h: 5 }, panel)).toEqual([]);
    expect(outsideBands({ x: 60, y: 0, w: 5, h: 5 }, panel)).toEqual([{ x: 60, y: 0, w: 5, h: 5 }]);
  });

  it('visits only the corner squares a dirty area reaches', () => {
    expect(cornerZones({ x: 0, y: 0, w: 50, h: 40 }, panel)).toEqual([
      { x: 10, y: 8, w: 6, h: 6 }, { x: 34, y: 8, w: 6, h: 6 },
      { x: 10, y: 22, w: 6, h: 6 }, { x: 34, y: 22, w: 6, h: 6 },
    ]);
    expect(cornerZones({ x: 18, y: 10, w: 10, h: 10 }, panel)).toEqual([]);
    expect(cornerZones({ x: 0, y: 0, w: 50, h: 40 }, { ...panel, r: 0 })).toEqual([]);
  });

  it('puts back every pixel painted outside the panel and keeps the ones inside', () => {
    const width = 50;
    const height = 40;
    const snapshot = new Uint8ClampedArray(width * height * 4).fill(255);
    const painted = new Uint8ClampedArray(width * height * 4).fill(40);
    // What the surface does: whole bands come straight from the snapshot, corners pixel by pixel.
    const dirty = { x: 3, y: 2, w: 44, h: 36 };
    const copy = (zone: Rect, from: Uint8ClampedArray, to: Uint8ClampedArray, toWidth: number, offset: { x: number; y: number }, fromWidth: number, origin: { x: number; y: number }) => {
      for (let row = 0; row < zone.h; row++) {
        for (let column = 0; column < zone.w; column++) {
          const source = ((zone.y + row - origin.y) * fromWidth + zone.x + column - origin.x) * 4;
          const target = ((zone.y + row - offset.y) * toWidth + zone.x + column - offset.x) * 4;
          for (let channel = 0; channel < 4; channel++) to[target + channel] = from[source + channel];
        }
      }
    };
    const page = { x: 0, y: 0 };
    for (const band of outsideBands(dirty, panel)) copy(band, snapshot, painted, width, page, width, page);
    for (const zone of cornerZones(dirty, panel)) {
      const target = new Uint8ClampedArray(zone.w * zone.h * 4);
      const source = new Uint8ClampedArray(zone.w * zone.h * 4);
      copy(zone, painted, target, zone.w, zone, width, page);
      copy(zone, snapshot, source, zone.w, zone, width, page);
      restoreOutside(target, source, zone, panel);
      copy(zone, target, painted, width, page, zone.w, zone);
    }
    let kept = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inDirty = x >= dirty.x && x < dirty.x + dirty.w && y >= dirty.y && y < dirty.y + dirty.h;
        const inside = insidePanel(panel, { x: x + .5, y: y + .5 });
        const expected = inside || !inDirty ? 40 : 255;
        if (painted[(y * width + x) * 4] !== expected) throw new Error(`pixel ${x},${y}`);
        if (inside) kept++;
      }
    }
    // The rounded corners take a few pixels away from the 30 × 20 rectangle.
    expect(kept).toBeGreaterThan(560);
    expect(kept).toBeLessThan(600);
    expect(painted[(8 * width + 10) * 4]).toBe(255);
    expect(painted[(18 * width + 10) * 4]).toBe(40);
  });

  it('restores whole rows above and below the panel and both ends of a row that crosses it', () => {
    const zone = { x: 36, y: 6, w: 8, h: 4 };
    const target = new Uint8ClampedArray(zone.w * zone.h * 4).fill(7);
    restoreOutside(target, new Uint8ClampedArray(zone.w * zone.h * 4).fill(200), zone, { ...panel, r: 0 });
    const row = (index: number) => Array.from({ length: zone.w }, (_, column) => target[(index * zone.w + column) * 4]);
    expect(row(0)).toEqual(Array(8).fill(200));
    expect(row(1)).toEqual(Array(8).fill(200));
    expect(row(2)).toEqual([7, 7, 7, 7, 200, 200, 200, 200]);
  });
});
