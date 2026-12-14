import { stampSvg } from '../core/tooling/stamp-art';
import type { StampDef } from '../core/types';

const category = { pt: 'Matemática', en: 'Math' };
const symbols = [
  ['plus', 'Mais', 'Plus', 'M9 24h30M24 9v30'],
  ['minus', 'Menos', 'Minus', 'M9 24h30'],
  ['times', 'Vezes', 'Times', 'M12 12 36 36m0-24L12 36'],
  ['divide', 'A dividir por', 'Divided by', 'M9 24h30M24 11v1m0 24v1'],
  ['equals', 'Igual a', 'Equals', 'M9 17h30M9 31h30'],
  ['larger', 'Maior que', 'Greater than', 'M11 9 38 24 11 39'],
  ['smaller', 'Menor que', 'Less than', 'M37 9 10 24 37 39'],
  ['different', 'Diferente de', 'Not equal to', 'M9 17h30M9 31h30M32 7 16 41'],
];

function stamp(id: string, pt: string, en: string, art: string, tintable = false): StampDef {
  return { id: 'math-' + id, label: { pt, en }, category, tintable,
    src: stampSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${art}</svg>`) };
}

const dice = ['#fa8264', '#61b4d7', '#8dd8ac', '#f9c95e', '#c4a4ef', '#f39bbb'].map((color, index) => {
  const number = index + 1;
  const points = [[13, 13], [35, 35], [35, 13], [13, 35], [13, 24], [35, 24]].slice(0, number - number % 2);
  if (number % 2) points.push([24, 24]);
  const dots = points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.8" fill="#2a2a3c"/>`).join('');
  return stamp('die-' + number, 'Dado com ' + number, 'Die showing ' + number,
    `<rect x="3" y="3" width="42" height="42" rx="9" fill="${color}" stroke="#413844" stroke-width="2.5"/>${dots}`);
});

export default [
  ...dice,
  ...symbols.map(([id, pt, en, path]) => stamp(id, pt, en,
    `<path d="${path}" fill="none" stroke="black" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`, true)),
];
