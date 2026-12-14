import type { StarterDef } from '../core/types';
import { ruled } from '../core/writing';
import { grid, guideStroke } from './lib/art';
import { border, classroom, colors, rules } from './lib/classroom';

const cards = (w: number, h: number) => grid({ x: 46, y: 46, w: w - 92, h: h - 92 }, 3, 2, 44);
const writingAreas = (w: number, h: number) => cards(w, h).map(box =>
  ruled(box.x + 32, box.y + box.h - 55, box.w - 64, 106, 1, true));

export default {
  id: 'word-cards', label: { pt: 'Cartões de palavras', en: 'Word cards' }, category: classroom,
  writingAreas,
  paper(ctx, w, h) {
    rules(ctx, writingAreas(w, h));
    ctx.beginPath();
    for (const x of [w / 3 + 8, 2 * w / 3 - 8]) { ctx.moveTo(x, 15); ctx.lineTo(x, h - 15); }
    ctx.moveTo(15, h / 2);
    ctx.lineTo(w - 15, h / 2);
    guideStroke(ctx, '#a09587', 3, [12, 12]);
  },
  foreground(ctx, w, h) { cards(w, h).forEach((box, i) => border(ctx, box, colors[i])); },
} satisfies StarterDef;
