import type { Rect, WritingArea } from '../../core/types';
import { guideStroke, roundRect } from './art';

export const classroom = { pt: 'Escrever e ilustrar', en: 'Write and illustrate' };
export const colors = ['#368577', '#cf6652', '#527eb1', '#9764ad', '#ca872b', '#528a37'];

/** Use exactly the same geometry for the printed rules and the writing tool. */
export function rules(ctx: CanvasRenderingContext2D, areas: WritingArea[]) {
  ctx.beginPath();
  for (const { x, y, w, h, spacing } of areas) {
    if (!spacing) continue;
    for (let offset = spacing * .75; offset < h; offset += spacing) {
      ctx.moveTo(x, y + offset);
      ctx.lineTo(x + w, y + offset);
    }
  }
  guideStroke(ctx, '#91aec6', 3);
}

export function border(ctx: CanvasRenderingContext2D, rect: Rect, color: string, radius = 32) {
  roundRect(ctx, rect, radius);
  guideStroke(ctx, '#fffaf0', 13);
  guideStroke(ctx, color, 8);
}
