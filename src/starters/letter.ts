import type { StarterDef } from '../core/types';
import { ruled } from '../core/writing';
import { guideStroke, roundRect } from './lib/art';
import { classroom, colors, rules } from './lib/classroom';

const writingAreas = () => [ruled(930, 154, 535, 105), ruled(140, 284, 680, 108),
  ruled(140, 435, 1325, 96, 6), ruled(840, 1085, 625, 112, 1, true)];

export default {
  id: 'letter', label: { pt: 'Carta', en: 'Letter' }, category: classroom, startWithText: true, writingAreas,
  paper(ctx, w, h) {
    rules(ctx, writingAreas());
    const frame = { x: 33, y: 33, w: w - 66, h: h - 66 };
    roundRect(ctx, frame, 35);
    guideStroke(ctx, '#87b6d9', 10);
    ctx.lineDashOffset = 38;
    guideStroke(ctx, '#eb8d7b', 10, [38, 38]);
    ctx.lineDashOffset = 0;
    roundRect(ctx, { x: 150, y: 90, w: 168, h: 104 }, 14);
    guideStroke(ctx, colors[2], 7);
    ctx.beginPath();
    ctx.moveTo(155, 100);
    ctx.lineTo(234, 155);
    ctx.lineTo(313, 100);
    guideStroke(ctx, colors[2], 7);
    ctx.beginPath();
    ctx.moveTo(234, 175);
    ctx.bezierCurveTo(184, 142, 223, 121, 234, 140);
    ctx.bezierCurveTo(245, 121, 284, 142, 234, 175);
    ctx.fillStyle = '#e26869';
    ctx.fill();
  },
} satisfies StarterDef;
