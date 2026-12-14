import type { StarterDef } from '../core/types';
import { ruled } from '../core/writing';
import { arrow, grid } from './lib/art';
import { border, classroom, colors, rules } from './lib/classroom';

const frames = (w: number) => grid({ x: 54, y: 80, w: w - 108, h: 550 }, 3, 1, 84);
const writingAreas = (w: number) => frames(w).map(box => ruled(box.x, 765, box.w, 108, 4));

export default {
  id: 'story-three', label: { pt: 'História em três partes', en: 'Three-part story' }, category: classroom,
  writingAreas,
  paper(ctx, w) { rules(ctx, writingAreas(w)); },
  foreground(ctx, w) {
    frames(w).forEach((box, i) => {
      border(ctx, box, colors[i]);
      if (i) arrow(ctx, box.x - 66, 355, box.x - 18, 355, 0, 6);
    });
  },
} satisfies StarterDef;
