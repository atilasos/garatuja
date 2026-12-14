import { expect, test } from 'vitest';
import type { MeasureContext } from '../../src/core/labels';
import { CANVAS_H, CANVAS_W, type StarterDef } from '../../src/core/types';
import { fitWriting, ruled, writingAt } from '../../src/core/writing';
import { fontDefs } from '../../src/fonts/stacks';

const measure: MeasureContext = {
  font: '',
  measureText(value) {
    const size = Number(this.font.match(/(\d+)px/)?.[1]);
    return { width: value.length * size * .5, fontBoundingBoxAscent: size * .92, fontBoundingBoxDescent: size * .21 };
  },
};

test('a ruled field starts on the tapped row and keeps each baseline even when font and size change', () => {
  const block = ruled(100, 230, 900, 88, 5);
  const row = writingAt([block], { x: 995, y: 318 })!;
  expect(row).toEqual(ruled(100, 318, 900, 88, 4));
  for (const { id } of fontDefs) {
    for (const size of [40, 84, 160]) {
      const fit = fitWriting(row, 'Uma\nlinha', id, size, measure);
      expect(fit.fits).toBe(true);
      expect(fit.rect.y + fit.plain.baseline).toBeCloseTo(318);
      expect(fit.rect.y + fit.plain.baseline + fit.plain.lineHeight).toBeCloseTo(406);
    }
  }
});

test('titles shrink to retain a whole word and flag overflow before placement', () => {
  const area = ruled(100, 200, 300, 112, 1, true);
  const fit = fitWriting(area, 'Caracol', 'Andika', 84, measure);
  expect(fit.fits).toBe(true);
  expect(fit.size).toBeLessThan(84);
  expect(fit.plain.lines).toEqual(['Caracol']);
  expect(fit.rect.x + fit.rect.w / 2).toBe(250);
  expect(fitWriting(area, 'Um\nDois', 'Andika', 84, measure).fits).toBe(false);
});

test('the edge of a circle and its centre open the same inscribed field', () => {
  const areas = [{ x: 100, y: 200, w: 300, h: 300, circle: true }];
  const box = writingAt(areas, { x: 250, y: 350 })!;
  expect(writingAt(areas, { x: 395, y: 350 })).toEqual(box);
  expect(writingAt(areas, { x: 101, y: 201 })).toBeUndefined();
  expect(Math.hypot(box.w / 2, box.h / 2)).toBeLessThan(150);
});

test('all writable models have distinct, reachable writing areas inside the paper', async () => {
  const models = import.meta.glob<StarterDef>('../../src/starters/*.ts', { import: 'default' });
  let count = 0;
  for (const load of Object.values(models)) {
    const starter = await load();
    const areas = starter.writingAreas?.(CANVAS_W, CANVAS_H);
    if (!areas) continue;
    count++;
    for (const area of areas) {
      expect(area.x).toBeGreaterThanOrEqual(0);
      expect(area.y).toBeGreaterThanOrEqual(0);
      expect(area.x + area.w).toBeLessThanOrEqual(CANVAS_W);
      expect(area.y + area.h).toBeLessThanOrEqual(CANVAS_H);
      const step = area.spacing ?? area.h;
      for (let y = area.y + step / 2; y < area.y + area.h; y += step) {
        const point = { x: area.x + area.w / 2, y };
        expect(writingAt(areas, point), starter.id).toEqual(writingAt([area], point));
      }
    }
  }
  expect(count).toBeGreaterThanOrEqual(15);
});
