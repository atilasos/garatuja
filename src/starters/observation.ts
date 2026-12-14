import type { StarterDef } from '../core/types';
import { ruled } from '../core/writing';
import { guideStroke } from './lib/art';
import { border, classroom, colors, rules } from './lib/classroom';

const writingAreas = () => [ruled(250, 195, 1150, 155, 1, true),
  ruled(92, 1090, 616, 120, 1, true), ruled(810, 383, 700, 101, 8)];

export default {
  id: 'observation', label: { pt: 'Ficha de observação', en: 'Observation sheet' }, category: classroom,
  writingAreas,
  paper(ctx) {
    rules(ctx, writingAreas());
    ctx.beginPath();
    ctx.moveTo(160, 165);
    ctx.lineTo(211, 216);
    guideStroke(ctx, colors[1], 28);
    ctx.beginPath();
    ctx.arc(120, 125, 62, 0, Math.PI * 2);
    guideStroke(ctx, colors[0], 15);
    ctx.beginPath();
    ctx.arc(120, 125, 39, Math.PI, 1.5 * Math.PI);
    guideStroke(ctx, '#8ccfe2', 10);
  },
  foreground(ctx) { border(ctx, { x: 70, y: 280, w: 660, h: 680 }, colors[0]); },
} satisfies StarterDef;
