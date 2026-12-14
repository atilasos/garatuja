import type { StarterDef } from '../core/types';
import { guideStroke } from './lib/art';
import { border, classroom, colors } from './lib/classroom';

const boxes = [[800, 600], [340, 235], [1260, 235], [340, 965], [1260, 965]]
  .map(([x, y]) => ({ x: x - 280, y: y - 164, w: 560, h: 328 }));

export default {
  id: 'ideas', label: { pt: 'Mapa de ideias', en: 'Idea map' }, category: classroom, startWithText: true,
  writingAreas: () => boxes.map(box => ({ x: box.x + 24, y: box.y + 24, w: box.w - 48, h: box.h - 48, centered: true })),
  paper(ctx) {
    for (const side of [-1, 1]) {
      for (const row of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(800 + side * 280, 600 + row * 50);
        ctx.quadraticCurveTo(800 + side * 460, 600 + row * 50, 800 + side * 460, 600 + row * 201);
        guideStroke(ctx, '#867a75', 7, [13, 16]);
      }
    }
  },
  foreground(ctx) { boxes.forEach((box, i) => border(ctx, box, colors[i], 70)); },
} satisfies StarterDef;
