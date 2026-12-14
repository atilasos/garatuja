import { ruled } from '../core/writing';
import type { StarterDef } from '../core/types';
import { panel, writingLines } from './lib/art';
import { classroom } from './lib/classroom';

export default {
  id: 'book-page', label: { pt: 'Página de livro', en: 'Book page' }, category: classroom,
  writingAreas: w => [ruled(110, 852, w - 220, 92, 4)],
  paper(ctx, w, h) {
    writingLines(ctx, { x: 110, y: 760, w: w - 220, h: h - 820 }, 92);
  },
  foreground(ctx, w) {
    panel(ctx, { x: 100, y: 70, w: w - 200, h: 640 }, 24);
  },
} satisfies StarterDef;
