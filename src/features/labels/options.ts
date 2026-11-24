import { fontDefs, canvasFont } from '../../fonts/stacks';
import type { ChoiceItem, L10n, OptionSpec } from '../../core/types';
import { labelIcons } from './icons';

/** The font choice is shared by Texto and Legenda: pick a letter style once, use it in both. */
export const fontOption: OptionSpec = {
  kind: 'choice', id: 'font', label: { pt: 'Letra', en: 'Letters' }, default: fontDefs[0].id, shared: 'font',
  items: fontDefs.map((font): ChoiceItem => ({
    value: font.id, label: font.label,
    preview(ctx, w, h, color) {
      ctx.fillStyle = color;
      const sample = 'Aa Bb';
      const size = h * .5;
      ctx.font = canvasFont(font.id, size);
      const measure = ctx.measureText(sample);
      const width = measure.actualBoundingBoxLeft + measure.actualBoundingBoxRight;
      const height = measure.actualBoundingBoxAscent + measure.actualBoundingBoxDescent;
      ctx.font = canvasFont(font.id, size * Math.min(1, (w - 12) / width, (h - 10) / height));
      const fitted = ctx.measureText(sample);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(sample, (w + fitted.actualBoundingBoxLeft - fitted.actualBoundingBoxRight) / 2,
        (h + fitted.actualBoundingBoxAscent - fitted.actualBoundingBoxDescent) / 2);
    },
  })),
};

/** Sizes of text, in page pixels (the sheet is 1600 wide). */
export const textSizes = [40, 60, 84, 116, 160];
export const labelSizes = [32, 44, 60, 80, 108];

export function sizeOption(steps: number[], fallback: number): OptionSpec {
  return { kind: 'size', id: 'size', label: { pt: 'Tamanho', en: 'Size' }, steps, default: fallback };
}

const typeNames = {
  text: { pt: 'Só texto', en: 'Text only' },
  callout: { pt: 'Legenda com seta', en: 'Arrow label' },
  number: { pt: 'Número', en: 'Number' },
  speech: { pt: 'Balão de fala', en: 'Speech balloon' },
  thought: { pt: 'Pensamento', en: 'Thought' },
  shout: { pt: 'Grito', en: 'Shout' },
  box: { pt: 'Narrador', en: 'Narrator' },
} satisfies Record<string, L10n>;

export type TypeName = keyof typeof typeNames;
export const typeLabel = (type: TypeName) => typeNames[type];

/** Kinds drawn as a shape around the text: balloons and the narrator box. */
const shaped = new Set<string>(['speech', 'thought', 'shout', 'box']);

/**
 * How far the text of a balloon runs before it wraps. Narrow is how every balloon was drawn
 * before this choice existed, so it stays the default.
 */
export const widthOption: OptionSpec = {
  kind: 'choice', id: 'width', label: { pt: 'Largura do balão', en: 'Balloon width' }, default: 'normal',
  visible: option => shaped.has(String(option('type'))),
  items: [
    { value: 'normal', label: { pt: 'Estreito', en: 'Narrow' }, icon: labelIcons.narrow,
      hint: { pt: 'Balão estreito: poucas palavras em cada linha.', en: 'Narrow balloon: a few words on each line.' } },
    { value: 'wide', label: { pt: 'Largo', en: 'Wide' }, icon: labelIcons.wide,
      hint: { pt: 'Balão largo: cabem mais palavras em cada linha.', en: 'Wide balloon: more words fit on each line.' } },
    { value: 'wider', label: { pt: 'Muito largo', en: 'Very wide' }, icon: labelIcons.wider,
      hint: { pt: 'Balão muito largo: uma frase inteira numa linha ou duas.', en: 'Very wide balloon: a whole sentence on one or two lines.' } },
  ],
};

export const typeOption: OptionSpec = {
  kind: 'choice', id: 'type', label: { pt: 'Tipo', en: 'Kind' }, default: 'callout',
  items: [
    { value: 'text', label: typeNames.text, icon: labelIcons.text },
    { value: 'callout', label: typeNames.callout, icon: labelIcons.callout },
    { value: 'number', label: typeNames.number, icon: labelIcons.number, level: 2 },
    { value: 'speech', label: typeNames.speech, icon: labelIcons.speech },
    { value: 'thought', label: typeNames.thought, icon: labelIcons.thought, level: 2 },
    { value: 'shout', label: typeNames.shout, icon: labelIcons.shout, level: 2 },
    { value: 'box', label: typeNames.box, icon: labelIcons.box, level: 2 },
  ],
};
