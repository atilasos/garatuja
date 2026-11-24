import { describe, expect, it } from 'vitest';
import {
  arrowGeometry, defaultTarget, distanceToSegment, ellipseTail, hasWidth, hitLabel, keptOnSheet, labelExtent, labelFits, labelMargin, labelRenderer, layoutLabel, layoutPlain,
  legibleInk, contrastWithWhite, movedLabel, nextBadge, onColor, shoutPoints, thoughtTrail, typeOf, typePatch, wrapText,
  type MeasureContext,
} from '../../src/core/labels';
import { CANVAS_H, CANVAS_W, type LabelObject, type Point } from '../../src/core/types';
import { canvasFont, fontDef, fontDefs } from '../../src/fonts/stacks';

/** Every glyph is half a font-size wide, whatever the font: wrapping becomes predictable. */
function ruler(): MeasureContext {
  const context: MeasureContext = {
    font: '',
    measureText(text: string) {
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(context.font)?.[1] ?? 10);
      return { width: Array.from(text).length * size / 2 };
    },
  };
  return context;
}

function label(patch: Partial<LabelObject> = {}): LabelObject {
  return { id: 'a', kind: 'callout', x: 100, y: 100, text: 'raiz', font: 'Andika', size: 40, color: '#292a33', target: { x: 400, y: 400 }, ...patch };
}

describe('wrapText', () => {
  const measure = (text: string) => Array.from(text).length;

  it('wraps at word boundaries and keeps explicit newlines', () => {
    expect(wrapText('uma casa muito grande', 10, measure)).toEqual(['uma casa', 'muito', 'grande']);
    expect(wrapText('a\n\nb', 10, measure)).toEqual(['a', '', 'b']);
    expect(wrapText('', 10, measure)).toEqual(['']);
  });

  it('breaks a word wider than the line by code point, never inside an emoji', () => {
    expect(wrapText('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapText('😀😀😀😀😀', 2, measure)).toEqual(['😀😀', '😀😀', '😀']);
  });

  it('never returns a line wider than the limit (for words that can be broken)', () => {
    const lines = wrapText('Os meninos foram ao jardim ver as flores amarelas e vermelhas', 16, measure);
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(16);
    expect(lines.join(' ')).toBe('Os meninos foram ao jardim ver as flores amarelas e vermelhas');
  });

  it('lays plain text out with the same wrapping', () => {
    const plain = layoutPlain('um dois tres quatro', 'Andika', 20, 100, ruler());
    expect(plain.lines.length).toBeGreaterThan(1);
    expect(plain.width).toBeLessThanOrEqual(100);
    expect(plain.lineHeight).toBeCloseTo(20 * fontDef('Andika').lineHeight);
  });
});

describe('layout', () => {
  it('sizes a callout around its text and badge', () => {
    const plain = layoutLabel(label(), ruler());
    const numbered = layoutLabel(label({ badge: '1' }), ruler());
    expect(plain.bounds.x).toBe(100);
    expect(plain.bounds.w).toBeGreaterThan(plain.textBox.w);
    expect(numbered.bounds.w).toBeGreaterThan(plain.bounds.w);
    expect(numbered.badge?.r).toBeGreaterThan(0);
    expect(numbered.textBox.x).toBeGreaterThan(plain.textBox.x);
  });

  it('does not depend on where the label sits (moving never re-wraps)', () => {
    const long = 'Uma frase bastante comprida que obriga a mudar de linha duas vezes';
    const a = layoutLabel(label({ text: long, x: 10, y: 10 }), ruler());
    const b = layoutLabel(label({ text: long, x: 900, y: 700 }), ruler());
    expect(a.lines).toEqual(b.lines);
    expect(a.bounds.w).toBe(b.bounds.w);
  });

  it('centres balloon text inside the ellipse and keeps the anchor at the top-left', () => {
    const balloon = layoutLabel(label({ kind: 'balloon', shape: 'speech', text: 'Olá!' }), ruler());
    expect(balloon.align).toBe('center');
    expect(balloon.bounds.x).toBe(100);
    const centre = balloon.bounds.x + balloon.bounds.w / 2;
    expect(balloon.textBox.x + balloon.textBox.w / 2).toBeCloseTo(centre);
    expect(balloon.bounds.w).toBeGreaterThan(balloon.textBox.w);
  });

  it('has a sensible size for an empty label', () => {
    const empty = layoutLabel(label({ text: '' }), ruler());
    expect(empty.lines).toEqual(['']);
    expect(empty.bounds.w).toBeGreaterThan(40);
    expect(empty.bounds.h).toBeGreaterThan(40);
  });

  it('adds the arrow tip to the footprint', () => {
    const item = label({ target: { x: 900, y: 800 } });
    const extent = labelExtent(item, layoutLabel(item, ruler()));
    expect(extent.x + extent.w).toBeGreaterThan(900);
    expect(extent.y + extent.h).toBeGreaterThan(800);
  });
});

describe('balloon width', () => {
  const question = 'E se pedíssemos uma avaliação?';
  const balloon = (patch: Partial<LabelObject> = {}) => label({ kind: 'balloon', shape: 'speech', text: question, ...patch });
  const shapes = ['speech', 'thought', 'shout', 'box'] as const;
  const sizes = [32, 44, 60, 80, 108];

  it('keeps the narrow default and lets the text run 1,7 and 2,6 times further', () => {
    // With the ruler every glyph is 20 px wide at size 40: 13, 22 and 33 characters to a line.
    expect(layoutLabel(balloon(), ruler())).toMatchObject({ wrapWidth: 260, lines: ['E se', 'pedíssemos', 'uma', 'avaliação?'] });
    expect(layoutLabel(balloon({ width: 'wide' }), ruler())).toMatchObject({ wrapWidth: 442, lines: ['E se pedíssemos uma', 'avaliação?'] });
    expect(layoutLabel(balloon({ width: 'wider' }), ruler())).toMatchObject({ wrapWidth: 676, lines: [question] });
    const narrow = layoutLabel(balloon(), ruler());
    const wide = layoutLabel(balloon({ width: 'wide' }), ruler());
    expect(wide.bounds.w).toBeGreaterThan(narrow.bounds.w * 1.5);
    expect(wide.bounds.h).toBeLessThan(narrow.bounds.h * .7);
  });

  it('draws a label without the field exactly as before the choice existed', () => {
    for (const shape of shapes) {
      for (const size of sizes) {
        const factor = { speech: 6.5, thought: 6.5, shout: 6, box: 13 }[shape];
        const plain = layoutLabel(balloon({ shape, size }), ruler());
        expect(plain.wrapWidth).toBe(Math.min(size * factor, CANVAS_W * .8));
        expect(layoutLabel(balloon({ shape, size, width: undefined }), ruler())).toEqual(plain);
      }
    }
  });

  it('applies only to balloons and the narrator box', () => {
    expect(shapes.every(hasWidth)).toBe(true);
    expect(hasWidth('text') || hasWidth('callout')).toBe(false);
    for (const kind of ['text', 'callout'] as const) {
      const plain = label({ kind, text: question });
      expect(layoutLabel({ ...plain, width: 'wider' }, ruler())).toEqual(layoutLabel(plain, ruler()));
    }
  });

  it('wraps at these widths for every kind and letter size', () => {
    const widths = (shape: typeof shapes[number], width?: LabelObject['width']) =>
      sizes.map(size => layoutLabel(balloon({ shape, size, width }), ruler()).wrapWidth);
    // The largest letters reach the edge of the sheet first: there the shape around the text sets the limit.
    expect(widths('speech')).toEqual([208, 286, 390, 520, 702]);
    expect(widths('speech', 'wide')).toEqual([354, 486, 663, 884, 1021]);
    expect(widths('speech', 'wider')).toEqual([541, 744, 1014, 1050, 1021]);
    expect(widths('thought')).toEqual([208, 286, 390, 520, 702]);
    expect(widths('thought', 'wide')).toEqual([354, 486, 663, 884, 975]);
    expect(widths('thought', 'wider')).toEqual([541, 744, 1014, 1016, 975]);
    expect(widths('shout')).toEqual([192, 264, 360, 480, 648]);
    expect(widths('shout', 'wide')).toEqual([326, 449, 612, 777, 749]);
    expect(widths('shout', 'wider')).toEqual([499, 686, 800, 777, 749]);
    expect(widths('box')).toEqual([416, 572, 780, 1040, 1280]);
    expect(widths('box', 'wide')).toEqual([707, 972, 1280, 1280, 1280]);
    expect(widths('box', 'wider')).toEqual([1082, 1280, 1280, 1280, 1280]);
  });

  it('never lets a wide balloon leave the sheet or wrap past 80 % of its width', () => {
    const long = Array(40).fill('palavra').join(' ');
    for (const shape of shapes) {
      for (const size of sizes) {
        for (const width of [undefined, 'wide', 'wider'] as const) {
          const item = balloon({ shape, size, width, text: long });
          const layout = layoutLabel(item, ruler());
          expect(layout.wrapWidth).toBeLessThanOrEqual(CANVAS_W * .8);
          expect(layout.bounds.w + 2 * labelMargin(layout)).toBeLessThanOrEqual(CANVAS_W);
          expect(labelFits(layout) || layout.bounds.h > CANVAS_H - 2 * labelMargin(layout)).toBe(true);
          const moved = movedLabel({ ...item, x: 5000, y: 0 }, layout, 0, 0);
          expect(moved.x + layout.bounds.w).toBeLessThanOrEqual(CANVAS_W);
          // Wider never means narrower than the default.
          expect(layout.wrapWidth).toBeGreaterThanOrEqual(layoutLabel(balloon({ shape, size, text: long }), ruler()).wrapWidth);
        }
      }
    }
  });
});

describe('bringing an imported wide balloon onto the sheet', () => {
  const shout = (patch: Partial<LabelObject> = {}) => label({
    kind: 'balloon', shape: 'shout', width: 'wide', size: 80, target: undefined,
    text: 'Socorro, venham\ndepressa que a\nponte vai cair\ne o rio está a\nsubir muito!', ...patch,
  });
  /** How far the points of the painted shout reach, tail included. */
  const reach = (item: LabelObject) => {
    const points = shoutPoints(layoutLabel(item, ruler()).bounds, item.target);
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };

  it('uses the painted outline, with spikes, stroke and tail, not only the box of the shape', () => {
    // Where the editor leaves a five-line shout made at the foot of the sheet: its box fits, its spikes do not.
    const made = shout({ x: 300, y: 0 });
    const layout = layoutLabel(made, ruler());
    const placed = { ...made, ...movedLabel({ ...made, y: CANVAS_H }, layout, 0, 0), target: { x: 400, y: 30 } };
    expect(labelFits(layout)).toBe(true);
    expect(reach(placed).bottom).toBeGreaterThan(CANVAS_H);
    const kept = keptOnSheet(placed, ruler());
    const stroke = layout.lineWidth / 2;
    expect(reach(kept).bottom).toBeLessThanOrEqual(CANVAS_H - stroke);
    expect(reach(kept).top).toBeGreaterThanOrEqual(stroke);
    expect(kept.width).toBe('wide');
    expect(kept.x).toBe(placed.x);
    expect(placed.y - kept.y).toBeLessThan(40);
    // The tail keeps its place relative to the balloon.
    expect((kept.target?.y ?? 0) - kept.y).toBeCloseTo(30 - placed.y, 6);
    // A balloon already on the sheet is returned as it is.
    expect(keptOnSheet(kept, ruler())).toBe(kept);
  });

  it('counts the curved edges of a tail, which swing wider than its tip', () => {
    /** The points the two edges of a speech tail pass through, sampled along the curves. */
    const tailPoints = (item: LabelObject) => {
      const { bounds } = layoutLabel(item, ruler());
      const tail = ellipseTail({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, bounds.w / 2, bounds.h / 2, item.target!, item.size * .95);
      if (!tail) throw new Error('This balloon has no tail');
      const curve = (from: Point, control: Point, to: Point) => Array.from({ length: 101 }, (_, i) => {
        const t = i / 100;
        return { x: (1 - t) ** 2 * from.x + 2 * t * (1 - t) * control.x + t * t * to.x, y: (1 - t) ** 2 * from.y + 2 * t * (1 - t) * control.y + t * t * to.y };
      });
      return [...curve(tail.p2, tail.c2, tail.tip), ...curve(tail.tip, tail.c1, tail.p1)];
    };
    // A wide balloon at the top right, its tail drawn all the way to the top-left corner of the sheet.
    const made = label({ kind: 'balloon', shape: 'speech', width: 'wide', size: 60, text: 'Olá', x: 1350, y: 20, target: { x: 20, y: 20 } });
    const placed = { ...made, ...movedLabel(made, layoutLabel(made, ruler()), 0, 0) };
    const stroke = layoutLabel(placed, ruler()).lineWidth / 2;
    expect(placed.target).toEqual({ x: 20, y: 20 });
    // Tip and balloon are on the sheet, but an edge of the long tail bulges well above it.
    expect(Math.min(...tailPoints(placed).map(point => point.y))).toBeLessThan(-30);
    const kept = keptOnSheet(placed, ruler());
    const points = tailPoints(kept);
    expect(Math.min(...points.map(point => point.y))).toBeGreaterThanOrEqual(stroke);
    expect(Math.min(...points.map(point => point.x))).toBeGreaterThanOrEqual(stroke);
    expect(kept.width).toBe('wide');
    // Balloon and tail moved together, and no further than the bulge required.
    expect((kept.target?.y ?? 0) - kept.y).toBeCloseTo(20 - placed.y, 6);
    expect(kept.y - placed.y).toBeLessThan(80);
    expect(keptOnSheet(kept, ruler())).toBe(kept);
  });

  it('counts the little bubbles that trail from a thought', () => {
    const made = label({ kind: 'balloon', shape: 'thought', width: 'wide', size: 108, text: 'Hum', x: 700, y: 400, target: { x: 30, y: 420 } });
    const circles = (item: LabelObject) => {
      const { bounds } = layoutLabel(item, ruler());
      const bump = item.size * .3;
      return thoughtTrail({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, bounds.w / 2 - bump, bounds.h / 2 - bump, item.target!, item.size);
    };
    expect(circles(made).length).toBe(3);
    expect(Math.min(...circles(made).map(circle => circle.x - circle.r))).toBeLessThan(30);
    const kept = keptOnSheet({ ...made, x: made.x - 20, target: { x: 10, y: 420 } }, ruler());
    const stroke = layoutLabel(kept, ruler()).lineWidth / 2;
    expect(Math.min(...circles(kept).map(circle => circle.x - circle.r))).toBeGreaterThanOrEqual(stroke);
  });

  it('takes the width away from a balloon that fits nowhere on the sheet, before moving it', () => {
    const huge = shout({ size: 108, width: 'wider', x: 900, y: 900, text: Array(30).fill('palavra').join(' ') });
    expect(labelFits(layoutLabel(huge, ruler()))).toBe(false);
    const kept = keptOnSheet(huge, ruler());
    expect('width' in kept).toBe(false);
    // Still taller than the sheet: it is centred on it, and inside it from left to right.
    const { left, right, top, bottom } = reach(kept);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(CANVAS_W);
    expect(top).toBeLessThan(0);
    expect(bottom).toBeGreaterThan(CANVAS_H);
    // One that fits keeps the width it was given, wherever the file put it.
    const fine = keptOnSheet(shout({ x: 5000, y: -400, text: 'Socorro!' }), ruler());
    expect(fine.width).toBe('wide');
    expect(reach(fine).right).toBeLessThanOrEqual(CANVAS_W);
    expect(reach(fine).top).toBeGreaterThanOrEqual(0);
  });
});

describe('hit testing', () => {
  it('hits the shape, the leader line and nothing else', () => {
    const item = label();
    const layout = layoutLabel(item, ruler());
    const inside = { x: layout.bounds.x + layout.bounds.w / 2, y: layout.bounds.y + layout.bounds.h / 2 };
    expect(hitLabel(item, layout, inside)).toBe(true);
    const mid = { x: (inside.x + 400) / 2, y: (inside.y + 400) / 2 };
    expect(hitLabel(item, layout, mid)).toBe(true);
    expect(hitLabel(item, layout, { x: 1500, y: 1100 })).toBe(false);
    expect(hitLabel({ ...item, target: undefined }, layout, mid)).toBe(false);
  });

  it('returns the topmost label first', () => {
    const below = label({ id: 'below', x: 100, y: 100, target: undefined });
    const above = label({ id: 'above', x: 110, y: 110, target: undefined });
    const point = { x: 130, y: 130 };
    const found = labelRenderer.at(ruler() as unknown as CanvasRenderingContext2D, [below, above], point);
    expect(found?.id).toBe('above');
    expect(labelRenderer.at(ruler() as unknown as CanvasRenderingContext2D, [below, above], { x: 5, y: 5 })).toBeUndefined();
  });
});

describe('arrow and tail geometry', () => {
  const box = { x: 100, y: 100, w: 200, h: 80 };

  it('starts the arrow at the box and ends exactly on the target', () => {
    const arrow = arrowGeometry(box, { x: 600, y: 140 }, 6);
    expect(arrow).toBeDefined();
    if (!arrow) return;
    expect(arrow.tip).toEqual({ x: 600, y: 140 });
    expect(arrow.head[0]).toEqual({ x: 600, y: 140 });
    expect(arrow.from.x).toBeLessThan(300);
    expect(arrow.from.x).toBeGreaterThan(200);
    expect(arrow.from.y).toBeCloseTo(140);
    expect(arrow.head[1].y).not.toBeCloseTo(arrow.head[3].y);
  });

  it('draws no arrow when the target is inside the box or touching it', () => {
    expect(arrowGeometry(box, { x: 200, y: 140 }, 6)).toBeUndefined();
    expect(arrowGeometry(box, { x: 302, y: 140 }, 6)).toBeUndefined();
  });

  it('attaches a speech tail on the side facing the target', () => {
    const c = { x: 300, y: 300 };
    const tail = ellipseTail(c, 150, 80, { x: 300, y: 600 }, 60);
    expect(tail).toBeDefined();
    if (!tail) return;
    expect(tail.tip).toEqual({ x: 300, y: 600 });
    expect(tail.p1.y).toBeGreaterThan(c.y);
    expect(tail.p2.y).toBeGreaterThan(c.y);
    expect(Math.abs(tail.p1.x - tail.p2.x)).toBeGreaterThan(20);
    expect(ellipseTail(c, 150, 80, { x: 320, y: 310 }, 60)).toBeUndefined();
  });

  it('trails thought bubbles towards the target, getting smaller', () => {
    const trail = thoughtTrail({ x: 300, y: 300 }, 150, 80, { x: 300, y: 700 }, 50);
    expect(trail).toHaveLength(3);
    expect(trail[0].r).toBeGreaterThan(trail[2].r);
    expect(trail[0].y).toBeLessThan(trail[2].y);
    expect(thoughtTrail({ x: 300, y: 300 }, 150, 80, { x: 310, y: 305 }, 50)).toEqual([]);
  });

  it('stretches the nearest spike of a shout balloon to the target', () => {
    const bounds = { x: 100, y: 100, w: 300, h: 160 };
    const plain = shoutPoints(bounds);
    const aimed = shoutPoints(bounds, { x: 250, y: 600 });
    expect(aimed).toHaveLength(plain.length);
    expect(aimed.some(point => point.x === 250 && point.y === 600)).toBe(true);
  });

  it('measures distances to segments', () => {
    expect(distanceToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it('puts the default target on the page, below the label when there is room', () => {
    const below = defaultTarget({ x: 100, y: 100, w: 200, h: 80 }, 64);
    expect(below.y).toBeGreaterThan(180);
    const bottom = defaultTarget({ x: 100, y: CANVAS_H - 100, w: 200, h: 80 }, 64);
    expect(bottom.y).toBeLessThan(CANVAS_H - 100);
  });
});

describe('moving', () => {
  it('keeps the shape on the page and carries the target along', () => {
    const item = label({ x: 50, y: 50, target: { x: 300, y: 300 } });
    const layout = layoutLabel(item, ruler());
    const moved = movedLabel(item, layout, 200, 100);
    expect(moved.x).toBe(250);
    expect(moved.target).toEqual({ x: 500, y: 400 });
    const clamped = movedLabel(item, layout, -500, -500);
    const inset = labelMargin(layout);
    expect(clamped.x).toBe(inset);
    expect(clamped.y).toBe(inset);
    expect(clamped.target).toEqual({ x: 250 + inset, y: 250 + inset });
    const far = movedLabel(item, layout, 5000, 5000);
    expect(far.x + layout.bounds.w + inset).toBeLessThanOrEqual(CANVAS_W);
    expect(far.y + layout.bounds.h + inset).toBeLessThanOrEqual(CANVAS_H);
  });
});

describe('kinds, numbers and colours', () => {
  it('maps what the child picks to kind, shape and badge and back', () => {
    for (const type of ['text', 'callout', 'number', 'speech', 'thought', 'shout', 'box'] as const) {
      const patch = typePatch(type, []);
      expect(typeOf({ kind: patch.kind, shape: patch.shape, badge: patch.badge })).toBe(type);
    }
    expect(typePatch('number', []).badge).toBe('1');
    expect(typePatch('thought', []).kind).toBe('balloon');
  });

  it('numbers new labels with the smallest free number', () => {
    expect(nextBadge([])).toBe('1');
    expect(nextBadge([{ badge: '1' }, { badge: '2' }, { badge: '3' }])).toBe('4');
    expect(nextBadge([{ badge: '1' }, { badge: '3' }])).toBe('2');
    expect(nextBadge([{ badge: undefined }, { badge: 'A' }])).toBe('1');
  });

  it('darkens colours that cannot be read on white and leaves good ones alone', () => {
    expect(contrastWithWhite('#ffca49')).toBeLessThan(2);
    expect(contrastWithWhite(legibleInk('#ffca49'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastWithWhite(legibleInk('#ffca49', 3))).toBeGreaterThanOrEqual(3);
    expect(legibleInk('#292a33')).toBe('#292a33');
    expect(onColor('#292a33')).toBe('#ffffff');
    expect(onColor('#f8e99b')).toBe('#292a33');
  });
});

describe('serialization', () => {
  it('survives JSON and structuredClone with an identical layout', () => {
    const labels: LabelObject[] = [
      label({ id: 'x', badge: '2' }),
      label({ id: 'y', kind: 'balloon', shape: 'thought', text: 'Será?\nTalvez 😀', target: { x: 50, y: 700 } }),
      label({ id: 'z', kind: 'text', text: 'Título', target: undefined, font: 'Fredoka' }),
    ];
    const viaJson: LabelObject[] = JSON.parse(JSON.stringify(labels));
    const viaClone = structuredClone(labels);
    for (const copy of [viaJson, viaClone]) {
      expect(copy.map(item => layoutLabel(item, ruler()).bounds)).toEqual(labels.map(item => layoutLabel(item, ruler()).bounds));
      expect(copy.map(item => typeOf(item))).toEqual(['number', 'thought', 'text']);
    }
  });

  it('keeps unknown font ids usable and offers the four school fonts', () => {
    expect(fontDefs.map(font => font.id)).toEqual(['Andika', 'Playwrite PT', 'Fredoka', 'Courier Prime']);
    expect(canvasFont('Playwrite PT', 40)).toContain('"Playwrite PT"');
    expect(canvasFont('Outra', 40)).toContain('"Outra"');
  });
});
