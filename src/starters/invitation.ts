import type { StarterDef } from '../core/types';
import { ruled } from '../core/writing';
import { guideStroke, star } from './lib/art';
import { border, classroom, colors, rules } from './lib/classroom';

const writingAreas = () => [ruled(200, 411, 1200, 157, 1, true), ruled(248, 605, 1104, 116, 4, true)];

export default {
  id: 'invitation', label: { pt: 'Convite', en: 'Invitation' }, category: classroom, startWithText: true, writingAreas,
  paper(ctx, w, h) {
    rules(ctx, writingAreas());
    ctx.beginPath();
    const string = (x: number) => 66 + 96 * Math.sin(Math.PI * (x - 50) / (w - 100));
    for (let x = 50; x <= w - 50; x += 10) ctx.lineTo(x, string(x));
    guideStroke(ctx, '#68544c', 5);
    for (let i = 0; i < 11; i++) {
      const x = 150 + 130 * i;
      ctx.beginPath();
      ctx.moveTo(x - 53, string(x - 53));
      ctx.lineTo(x + 53, string(x + 53));
      ctx.lineTo(x - (string(x + 53) - string(x - 53)), string(x) + 99);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fill();
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        star(ctx, w / 2 + side * (i % 2 ? 633 : 670), h - 135 - 185 * i, i % 2 ? 29 : 44);
        ctx.fillStyle = colors[(i + 2 + side) % colors.length];
        ctx.fill();
      }
    }
  },
  foreground(ctx, w, h) { border(ctx, { x: 47, y: 47, w: w - 94, h: h - 94 }, colors[2], 54); },
} satisfies StarterDef;
