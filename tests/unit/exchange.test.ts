import { crc32, deflateSync } from 'node:zlib';
import { expect, test } from 'vitest';
import type { ProjectRecord } from '../../src/core/types';
import { layoutLabel } from '../../src/core/labels';
import { archiveVolumes, deserializeWorks, serializeWorks } from '../../src/features/exchange/format';

function chunk(type: string, contents: Uint8Array) {
  const name = Buffer.from(type);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(contents.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, contents])));
  return Buffer.concat([header, name, contents, crc]);
}

function png(width: number, height: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const image = deflateSync(Buffer.alloc((width + 1) * height, 0));
  return new Blob([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', header), chunk('IDAT', image), chunk('IEND', new Uint8Array()),
  ], { type: 'image/png' });
}

function work(): ProjectRecord {
  const paper = png(1600, 1200);
  const thumb = png(240, 180);
  const first: ProjectRecord['pages'][number] = { id: 'original', text: 'Olá, avó!', bitmap: paper, paper, thumb,
    foreground: paper, labels: [{ id: 'label', kind: 'balloon', shape: 'speech', text: 'Olá!', x: 2, y: 3, size: 24,
      color: '#123456', font: 'Andika', target: { x: 4, y: 5 } }] };
  return { id: 'work', title: 'À janela', author: 'Lia', audience: 'A avó', fps: 12, pages: [first, { ...first, id: 'duplicate' }],
    comments: [{ id: 'comment', kind: 'gostei', text: 'Gostei do céu.', from: 'Ana' }], createdAt: 0, updatedAt: 0 };
}

test('round-trips Unicode, drawings and qualitative comments with new IDs and shared assets', async () => {
  const original = work();
  const file = await serializeWorks([original]);
  const [imported] = await deserializeWorks(file);
  expect(imported.id).not.toBe(original.id);
  expect(imported.pages.map(page => page.id)).not.toEqual(original.pages.map(page => page.id));
  expect(imported.pages.map(page => page.text)).toEqual(['Olá, avó!', 'Olá, avó!']);
  expect(imported).toMatchObject({ title: 'À janela', author: 'Lia', audience: 'A avó', fps: 12,
    comments: [{ kind: 'gostei', text: 'Gostei do céu.', from: 'Ana' }] });
  expect(imported.comments[0].id).not.toBe(original.comments[0].id);
  expect(imported.pages[0].labels[0]).toMatchObject({ text: 'Olá!', target: { x: 4, y: 5 } });
  expect(imported.pages[0].labels[0].id).not.toBe('label');
  expect(imported.pages[0].bitmap).toBe(imported.pages[1].paper);
  expect(await imported.pages[0].bitmap.arrayBuffer()).toEqual(await original.pages[0].bitmap.arrayBuffer());
});

test('rejects malformed JSON, missing pages, out-of-range assets and wrong PNG dimensions', async () => {
  await expect(deserializeWorks(new Blob(['{']))).rejects.toThrow();
  await expect(deserializeWorks(new Blob(['{"format":"garatuja","version":1,"pages":[]}']))).rejects.toThrow();
  const file = await serializeWorks([work()]);
  const json = await file.text();
  await expect(deserializeWorks(new Blob([json.replace('"bitmap":0', '"bitmap":999')]))).rejects.toThrow();
  await expect(deserializeWorks(new Blob([json.replace('"thumb":1', '"thumb":0')]))).rejects.toThrow();
});

test('makes each volume independently importable and reports progress', async () => {
  const works = ['Mar', 'Terra', 'Céu'].map(title => ({ ...work(), title }));
  const limit = (await serializeWorks(works.slice(0, 1))).size + 10;
  const progress: number[] = [];
  const files = await archiveVolumes(works, count => progress.push(count), limit);
  expect(files).toHaveLength(3);
  expect(files.every(file => file.size <= limit)).toBe(true);
  const imported = await Promise.all(files.map(file => deserializeWorks(file)));
  expect(imported.flat().map(work => work.title)).toEqual(['Mar', 'Terra', 'Céu']);
  expect(progress).toEqual([1, 2, 3]);
});

test('preserves an unplaced writing draft in an archive', async () => {
  const original = work();
  const writingDraft = { x: 40, y: 32, size: 84, font: 'andika', color: '#112233', text: 'Uma frase\n'.repeat(40) };
  original.pages[0].writingDraft = writingDraft;
  const [imported] = await deserializeWorks(await serializeWorks([original]));
  expect(imported.pages[0].writingDraft).toEqual(writingDraft);
});

test('round-trips comic panels and the choice to draw across them, and leaves both out when unset', async () => {
  const original = work();
  const panels = [{ x: 48, y: 48, w: 732, h: 1104, r: 18 }, { x: 820, y: 48, w: 732, h: 1104, r: 18 }];
  original.pages[0] = { ...original.pages[0], panels, panelClip: false };
  const file = await serializeWorks([original]);
  const archive = JSON.parse(await file.text());
  // The format number stays: an older Garatuja opens this file and ignores the fields it does not know.
  expect(archive.version).toBe(2);
  expect(Object.keys(archive.works[0].pages[1]).sort()).toEqual(['bitmap', 'foreground', 'labels', 'paper', 'text', 'thumb']);
  const [imported] = await deserializeWorks(file);
  expect(imported.pages[0].panels).toEqual(panels);
  expect(imported.pages[0].panelClip).toBe(false);
  expect('panels' in imported.pages[1]).toBe(false);
  expect('panelClip' in imported.pages[1]).toBe(false);
  const confined = { ...original, pages: [{ ...original.pages[0], panelClip: true }] };
  const [again] = await deserializeWorks(await serializeWorks([confined]));
  expect(again.pages[0].panels).toEqual(panels);
  expect('panelClip' in again.pages[0]).toBe(false);
});

test('rejects comic panels that are malformed, off the sheet or too many', async () => {
  const original = work();
  original.pages = [{ ...original.pages[0], panels: [{ x: 48, y: 48, w: 732, h: 1104, r: 18 }] }];
  const json = await (await serializeWorks([original])).text();
  const withPanels = (panels: unknown, panelClip?: unknown) => {
    const archive = JSON.parse(json);
    archive.works[0].pages[0].panels = panels;
    if (panelClip !== undefined) archive.works[0].pages[0].panelClip = panelClip;
    return deserializeWorks(new Blob([JSON.stringify(archive)]));
  };
  const good = { x: 48, y: 48, w: 732, h: 1104, r: 18 };
  await expect(withPanels([good])).resolves.toHaveLength(1);
  for (const bad of [
    'panels', [], [null], [{ ...good, x: '48' }], [{ ...good, w: 0 }], [{ ...good, x: -1 }], [{ ...good, w: 1600 }],
    [{ ...good, h: 1200 }], [{ ...good, r: -1 }], [{ x: 48, y: 48, w: 732, h: 1104 }],
    [{ ...good, y: Number.NaN }], Array(25).fill(good),
  ]) await expect(withPanels(bad)).rejects.toThrow();
  // A panel is judged as the surface will use it: on whole pixels. One that rounds to nothing
  // would leave the whole page a margin, and one smaller than a fingertip cannot be drawn in.
  for (const bad of [
    [{ x: 48.1, y: 48.1, w: .2, h: .2, r: .1 }], [{ ...good, w: 47 }], [{ ...good, h: 47.4, r: 10 }], [{ x: 10.5, y: 10, w: 47.9, h: 300, r: 0 }],
  ]) await expect(withPanels(bad)).rejects.toThrow();
  // A radius larger than the app draws is not a reason to refuse the file: it is reduced to 48 px.
  const [round] = await withPanels([{ ...good, r: 400 }, { x: 100, y: 100, w: 600, h: 600, r: 300 }]);
  expect(round.pages[0].panels).toEqual([{ ...good, r: 48 }, { x: 100, y: 100, w: 600, h: 600, r: 48 }]);
  const [fractional] = await withPanels([{ x: 48.4, y: 47.6, w: 474.67, h: 532, r: 18 }, { ...good, w: 48, h: 48 }]);
  expect(fractional.pages[0].panels).toEqual([{ x: 48, y: 48, w: 475, h: 532, r: 18 }, { x: 48, y: 48, w: 48, h: 48, r: 18 }]);
  await expect(withPanels([good], 'no')).rejects.toThrow();
  await expect(withPanels([good], 0)).rejects.toThrow();
});

test('keeps the tap that opened a text on a comic page, and rejects one off the sheet', async () => {
  const original = work();
  const writingDraft = { x: 64, y: 329, anchor: { x: 400, y: 375 }, size: 160, font: 'andika', color: '#112233', text: 'ab' };
  original.pages[0].writingDraft = writingDraft;
  const json = await (await serializeWorks([original])).text();
  const [imported] = await deserializeWorks(new Blob([json]));
  expect(imported.pages[0].writingDraft).toEqual(writingDraft);
  for (const anchor of ['{"x":400}', '{"x":400,"y":-1}', '{"x":1601,"y":10}', '[400,375]', '"here"']) {
    await expect(deserializeWorks(new Blob([json.replace('"anchor":{"x":400,"y":375}', '"anchor":' + anchor)]))).rejects.toThrow();
  }
});

test('round-trips the width of a balloon, leaves it out when unset and rejects unknown widths', async () => {
  const original = work();
  const narrow = original.pages[0].labels[0];
  original.pages = [{ ...original.pages[0], labels: [narrow, { ...narrow, id: 'wide', width: 'wide' }, { ...narrow, id: 'wider', width: 'wider' }] }];
  const file = await serializeWorks([original]);
  const json = await file.text();
  expect(JSON.parse(json).version).toBe(2);
  const [imported] = await deserializeWorks(file);
  expect(imported.pages[0].labels.map(label => label.width)).toEqual([undefined, 'wide', 'wider']);
  expect('width' in imported.pages[0].labels[0]).toBe(false);
  for (const width of ['"huge"', '"normal"', '2', 'true', 'null']) {
    await expect(deserializeWorks(new Blob([json.replace('"width":"wide"', '"width":' + width)]))).rejects.toThrow();
  }
});

/** Every glyph is half a font-size wide, whatever the font. */
function ruler() {
  const context = {
    font: '',
    measureText(text: string) {
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(context.font)?.[1] ?? 10);
      return { width: Array.from(text).length * size / 2 };
    },
  };
  return context;
}

test('brings a wide balloon of an imported file back onto the sheet, and leaves the other labels where they are', async () => {
  const original = work();
  const balloon = { ...original.pages[0].labels[0], x: 1000, y: 300, size: 60, text: 'uma frase bastante comprida para um balão', target: { x: 1300, y: 700 } };
  original.pages = [{ ...original.pages[0], labels: [balloon, { ...balloon, id: 'wider', width: 'wider' }, { ...balloon, id: 'low', width: 'wide', y: 1150 }] }];
  const file = await serializeWorks([original]);
  const [imported] = await deserializeWorks(file, undefined, ruler());
  const [narrow, wider, low] = imported.pages[0].labels;
  // A label without the field keeps its place, as files always did.
  expect(narrow).toMatchObject({ x: 1000, y: 300, target: { x: 1300, y: 700 } });
  expect('width' in narrow).toBe(false);
  for (const label of [wider, low]) {
    const { bounds } = layoutLabel(label, ruler());
    expect(label.x).toBeGreaterThanOrEqual(0);
    expect(label.y).toBeGreaterThanOrEqual(0);
    expect(label.x + bounds.w).toBeLessThanOrEqual(1600);
    expect(label.y + bounds.h).toBeLessThanOrEqual(1200);
  }
  expect(wider.x).toBeLessThan(1000);
  expect(wider.y).toBe(300);
  // The tail travels with the balloon.
  expect((wider.target?.x ?? 0) - wider.x).toBe(300);
  expect(low.y).toBeLessThan(1150);
  // Without a way to measure text (a plain parse), the file is read as it is.
  const [plain] = await deserializeWorks(file);
  expect(plain.pages[0].labels[1]).toMatchObject({ x: 1000, width: 'wider' });
});

test('rejects a text draft whose tap lies outside every panel of a page that confines drawing', async () => {
  const original = work();
  const panels = [{ x: 100, y: 100, w: 600, h: 600, r: 300 }];
  const draft = { x: 300, y: 380, size: 40, font: 'andika', color: '#112233', text: 'ab' };
  const archive = async (anchor: { x: number; y: number }, panelClip?: false) => {
    const page = { ...original.pages[0], panels, writingDraft: { ...draft, anchor }, ...(panelClip === false ? { panelClip } : {}) };
    return deserializeWorks(await serializeWorks([{ ...original, pages: [page] }]));
  };
  await expect(archive({ x: 400, y: 400 })).resolves.toHaveLength(1);
  // Inside the bounding box of the panel, but in the corner its rounding cuts away.
  await expect(archive({ x: 110, y: 110 })).rejects.toThrow();
  await expect(archive({ x: 50, y: 400 })).rejects.toThrow();
  // When the child chose to draw across the panels, a text may start anywhere.
  await expect(archive({ x: 110, y: 110 }, false)).resolves.toHaveLength(1);
});

test('restores writing areas and links an unfinished correction to the imported text', async () => {
  const original = work();
  const page = original.pages[0];
  const anchor = { x: 850, y: 130 };
  page.writingAreas = [{ x: 120, y: 90, w: 1000, h: 100, spacing: 100, centered: true },
    { x: 500, y: 320, w: 220, h: 220, circle: true }];
  const style = { x: 350, y: 100, font: 'Andika', color: '#234567', size: 60 };
  page.labels = [{ ...style, id: 'title', kind: 'text', text: 'Título', writing: { wrapWidth: 936, anchor, outline: true, centered: true, spacing: 100 } }];
  page.writingDraft = { ...style, anchor, outline: true, text: 'Título\nmais longo', editing: 'title' };
  const file = await serializeWorks([original]);
  const [imported] = await deserializeWorks(file);
  const copy = imported.pages[0];
  expect(copy.writingAreas).toEqual(page.writingAreas);
  expect(copy.labels[0].writing).toEqual(page.labels[0].writing);
  expect(copy.labels[0].id).not.toBe('title');
  expect(copy.writingDraft).toEqual({ ...page.writingDraft, editing: copy.labels[0].id });

  const json = await file.text();
  for (const change of [
    { writingAreas: [{ ...page.writingAreas[0], y: -1 }] },
    { writingAreas: [{ ...page.writingAreas[0], spacing: 0 }] },
    { writingAreas: [{ ...page.writingAreas[1], h: 500 }] },
    { labels: [{ ...page.labels[0], writing: { wrapWidth: 0 } }] },
    { writingDraft: { ...page.writingDraft, anchor: { x: 1601, y: 5 } } },
    { writingDraft: { ...page.writingDraft, editing: 'missing' } },
  ]) {
    const archive = JSON.parse(json);
    Object.assign(archive.works[0].pages[0], change);
    await expect(deserializeWorks(new Blob([JSON.stringify(archive)]))).rejects.toThrow();
  }
});
