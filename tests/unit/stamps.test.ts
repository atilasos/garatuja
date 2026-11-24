import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stamps } from '../../src/core/registry';
import { stampSizes } from '../../src/tools/stamp';
import { catalog } from '../../src/stamps/noto/catalog';
import { outline, outlineBounds, removePaper, tracePath } from '../../src/stamps/ui/cutout';
import type { Point } from '../../src/core/types';

describe('stamp catalog', () => {
  it('has a unique id, both names and a source for every stamp', () => {
    const library = stamps.all();
    expect(library.length).toBeGreaterThanOrEqual(220);
    expect(new Set(library.map(stamp => stamp.id)).size).toBe(library.length);
    for (const { label, category, src } of library) {
      expect([label.pt, label.en, category.pt, category.en].every(name => name.trim().length)).toBe(true);
      expect(src).toBeTruthy();
    }
  });

  it('ships precisely the SVGs listed in the manifest as asset URLs', () => {
    const folder = new URL('../../src/stamps/noto/', import.meta.url);
    const files = catalog.flatMap(([, entries]) => entries.map(([code]) => `emoji_u${code}.svg`));
    expect(readdirSync(folder).filter(file => file.endsWith('.svg')).sort()).toEqual(files.sort());
    const bySource = new Map(stamps.all().map(stamp => [basename(new URL(stamp.src, 'http://localhost').pathname), stamp]));
    for (const file of files) {
      expect(readFileSync(new URL(file, folder), 'utf8')).toContain('<svg');
      expect(bySource.get(file)?.credit).toBe('Noto Emoji');
    }
  });
});

describe('stamp additions', () => {
  const byName = new Map(stamps.all().map(stamp => [stamp.label.pt, stamp]));

  it('offers whole-body people in a category of their own', () => {
    const people = stamps.all().filter(stamp => stamp.category.pt === 'Pessoas de corpo inteiro');
    expect(people.every(stamp => stamp.category.en === 'Whole-body people')).toBe(true);
    expect(people.map(stamp => stamp.label.pt)).toEqual(expect.arrayContaining([
      'Pessoa de pé', 'Mulher de pé', 'Homem de pé', 'Pessoa a andar', 'Pessoa a correr', 'Pessoa de cadeira de rodas',
    ]));
    expect(people.length).toBeGreaterThanOrEqual(12);
  });

  it('offers the health and everyday objects a story about a day needs', () => {
    const expected: [string, string, string][] = [
      ['Comprimido', 'Pill', 'Corpo e saúde'], ['Estetoscópio', 'Stethoscope', 'Corpo e saúde'],
      ['Óculos', 'Glasses', 'Corpo e saúde'], ['Escova de dentes', 'Toothbrush', 'Corpo e saúde'],
      ['Calendário', 'Calendar', 'Casa e objetos'], ['Telemóvel', 'Mobile phone', 'Casa e objetos'],
      ['Televisão', 'Television', 'Casa e objetos'], ['Comando de jogos', 'Game controller', 'Casa e objetos'],
      ['Relógio de pulso', 'Wristwatch', 'Casa e objetos'], ['Visto verde', 'Green check mark', 'Escola'],
    ];
    for (const [pt, en, category] of expected) {
      expect(byName.get(pt)).toMatchObject({ label: { pt, en }, category: { pt: category }, credit: 'Noto Emoji' });
    }
  });

  it('has one stamp per Portuguese name, so a name always picks the same stamp', () => {
    const names = stamps.all().map(stamp => stamp.label.pt);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
    // The check mark that takes the chosen colour was already in the library.
    expect(byName.get('Visto')).toMatchObject({ category: { pt: 'Setas e símbolos' }, tintable: true });
  });

  it('keeps the five stamp sizes and adds a larger one for close-ups', () => {
    expect(stampSizes.slice(0, 5)).toEqual([60, 115, 190, 295, 415]);
    expect(stampSizes).toHaveLength(6);
    expect(stampSizes[5]).toBeGreaterThanOrEqual(600);
    expect(stampSizes[5]).toBeLessThanOrEqual(700);
  });
});

describe('cutouts', () => {
  it('keeps the concave lasso outline, closes it, and clips its bounds to the sheet', () => {
    const path = [{ x: -5, y: 6 }, { x: 12, y: 3 }, { x: 4, y: 8 }, { x: 17, y: 20 }];
    const polygon = outline('lasso', path);
    const traced: (Point | string)[] = [];
    tracePath({
      beginPath: () => { traced.push('begin'); },
      moveTo: (x, y) => { traced.push({ x, y }); },
      lineTo: (x, y) => { traced.push({ x, y }); },
      closePath: () => { traced.push('close'); },
    }, polygon);
    expect(traced).toEqual(['begin', ...path, 'close']);
    expect(outlineBounds(polygon, 15, 19)).toEqual({ x: 0, y: 3, w: 15, h: 16 });
  });

  it('removes exact and near paper matches without touching ink or the lasso transparency', () => {
    const picture = new Uint8ClampedArray([255, 255, 255, 255, 11, 95, 220, 255, 6, 120, 180, 127, 0, 0, 0, 0]);
    const paper = new Uint8ClampedArray([255, 255, 255, 255, 0, 100, 218, 255, 23, 120, 180, 255, 255, 255, 255, 255]);
    expect(removePaper(picture, paper)).toBe(true);
    expect([...picture]).toEqual([255, 255, 255, 0, 11, 95, 220, 0, 6, 120, 180, 127, 0, 0, 0, 0]);
    expect(removePaper(paper.slice(), paper)).toBe(false);
  });
});
