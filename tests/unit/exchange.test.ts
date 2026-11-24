import { crc32, deflateSync } from 'node:zlib';
import { expect, test } from 'vitest';
import type { ProjectRecord } from '../../src/core/types';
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
    [{ ...good, h: 1200 }], [{ ...good, r: -1 }], [{ ...good, r: 400 }], [{ x: 48, y: 48, w: 732, h: 1104 }],
    [{ ...good, y: Number.NaN }], Array(25).fill(good),
  ]) await expect(withPanels(bad)).rejects.toThrow();
  // A panel is judged as the surface will use it: on whole pixels. One that rounds to nothing
  // would leave the whole page a margin, and one smaller than a fingertip cannot be drawn in.
  for (const bad of [
    [{ x: 48.1, y: 48.1, w: .2, h: .2, r: .1 }], [{ ...good, w: 47 }], [{ ...good, h: 47.4, r: 10 }], [{ x: 10.5, y: 10, w: 47.9, h: 300, r: 0 }],
  ]) await expect(withPanels(bad)).rejects.toThrow();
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
