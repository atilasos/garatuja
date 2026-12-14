import { keptOnSheet, type MeasureContext } from '../../core/labels';
import { maxPanels, minPanelSide, panelAt, snapPanel } from '../../core/panels';
import { CANVAS_H, CANVAS_W, type LabelObject, type PagePanel, type PageRecord, type ProjectRecord,
  type WritingArea, type WritingDraft, type WritingLayout } from '../../core/types';
import { maxPages } from '../pages/operations';

export const maxFileBytes = 160 * 1024 * 1024;
const maxImageBytes = 8 * 1024 * 1024;
const signature = [137, 80, 78, 71, 13, 10, 26, 10];
const format = 'garatuja';
const version = 2;

async function base64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x4000) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x4000)));
  return btoa(chunks.join(''));
}

class ArchiveTooLarge extends Error {}

export async function serializeWorks(projects: readonly ProjectRecord[], limit = maxFileBytes) {
  if (!projects.length) throw new Error('No work to export');
  const assets: string[] = [];
  const blobs = new Map<Blob, number>();
  const indexes = new Map<string, number>();
  let encodedSize = 0;
  async function asset(blob: Blob) {
    const known = blobs.get(blob);
    if (known !== undefined) return known;
    if (blob.size > maxImageBytes) throw new Error('A PNG is too large');
    const png = await base64(blob);
    const existing = indexes.get(png);
    const index = existing ?? assets.length;
    if (existing === undefined) {
      encodedSize += png.length;
      if (encodedSize > limit) throw new ArchiveTooLarge('The file is too large');
      assets.push(png);
      indexes.set(png, index);
    }
    blobs.set(blob, index);
    return index;
  }

  const works = [];
  for (const { title, author, audience, fps, comments, pages } of projects) {
    if (!pages.length || pages.length > maxPages) throw new Error('Unsupported page count');
    const records = [];
    for (const { text, labels, bitmap, paper, foreground, thumb, writingDraft, writingAreas, panels, panelClip } of pages) {
      // Optional fields are left out when unset: an older Garatuja ignores the ones it does not know.
      records.push({ text, labels, writingDraft, writingAreas, panels: panels?.length ? panels : undefined,
        panelClip: panelClip === false ? false : undefined, bitmap: await asset(bitmap), paper: await asset(paper),
        foreground: foreground && await asset(foreground), thumb: await asset(thumb) });
    }
    works.push({ title, author, audience, fps, comments, pages: records });
  }
  const file = new Blob([JSON.stringify({ format, version, works, assets })],
    { type: 'application/json' });
  if (file.size > limit) throw new ArchiveTooLarge('The file is too large');
  return file;
}

export async function archiveVolumes(projects: readonly ProjectRecord[], progress: (works: number) => void, limit = maxFileBytes) {
  const volumes: Blob[] = [];
  let batch: ProjectRecord[] = [];
  let estimated = 0;
  const estimate = (project: ProjectRecord) => {
    const assets = new Set<Blob>();
    for (const page of project.pages) {
      for (const blob of [page.bitmap, page.paper, page.foreground, page.thumb]) if (blob) assets.add(blob);
    }
    return [...assets].reduce((sum, blob) => sum + 4 * Math.ceil(blob.size / 3), 0);
  };
  async function pack(works: ProjectRecord[]): Promise<void> {
    try {
      volumes.push(await serializeWorks(works, limit));
    } catch (error) {
      if (!(error instanceof ArchiveTooLarge)) throw error;
      if (works.length > 1) {
        const middle = Math.ceil(works.length / 2);
        await pack(works.slice(0, middle));
        await pack(works.slice(middle));
        return;
      }
      const work = works[0];
      if (work.pages.length < 2) throw error;
      const middle = Math.ceil(work.pages.length / 2);
      await pack([{ ...work, pages: work.pages.slice(0, middle) }]);
      await pack([{ ...work, comments: [], pages: work.pages.slice(middle) }]);
    }
  }
  for (const [index, project] of projects.entries()) {
    const size = estimate(project);
    if (batch.length && estimated + size > limit) {
      await pack(batch);
      progress(index);
      batch = [];
      estimated = 0;
    }
    batch.push(project);
    estimated += size;
  }
  if (batch.length) await pack(batch);
  progress(projects.length);
  return volumes;
}

function requireValue(value: unknown): asserts value {
  if (!value) throw new Error('Invalid Garatuja file');
}

function record(value: unknown): Record<string, unknown> {
  requireValue(typeof value === 'object' && value !== null && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value));
}

function str(value: unknown) {
  requireValue(typeof value === 'string');
  return value;
}

function finite(value: unknown) {
  requireValue(typeof value === 'number' && Number.isFinite(value));
  return value;
}

function array(value: unknown): unknown[] {
  requireValue(Array.isArray(value));
  return value;
}

function point(value: unknown) {
  const { x, y } = record(value);
  return { x: finite(x), y: finite(y) };
}

function parseAnchor(value: unknown) {
  const anchor = point(value);
  requireValue(anchor.x >= 0 && anchor.y >= 0 && anchor.x <= CANVAS_W && anchor.y <= CANVAS_H);
  return anchor;
}

function parseRows(data: Record<string, unknown>) {
  const spacing = data.spacing === undefined ? undefined : finite(data.spacing);
  requireValue(spacing === undefined || spacing >= 24 && spacing <= CANVAS_H);
  requireValue(data.centered === undefined || typeof data.centered === 'boolean');
  return { ...(spacing ? { spacing } : {}), ...(data.centered ? { centered: true } : {}) };
}

function parseAreas(value: unknown): WritingArea[] {
  const areas = array(value);
  requireValue(areas.length > 0 && areas.length <= 64);
  return areas.map(item => {
    const data = record(item);
    const { x, y } = point(data);
    const w = finite(data.w);
    const h = finite(data.h);
    const rows = parseRows(data);
    requireValue(x >= 0 && y >= 0 && w >= 24 && h >= 24 && x + w <= CANVAS_W && y + h <= CANVAS_H);
    requireValue(!rows.spacing || Number.isInteger(h / rows.spacing));
    requireValue(data.circle === undefined || typeof data.circle === 'boolean');
    requireValue(!data.circle || w === h && !rows.spacing);
    return { x, y, w, h, ...rows, ...(data.circle ? { circle: true } : {}) };
  });
}

function parseOutline({ outline }: Record<string, unknown>) {
  requireValue(outline === undefined || typeof outline === 'boolean');
  return outline ? { outline: true } : {};
}

function parseWriting(value: unknown): WritingLayout {
  const data = record(value);
  const wrapWidth = finite(data.wrapWidth);
  requireValue(wrapWidth > 0 && wrapWidth <= CANVAS_W);
  return { wrapWidth, ...parseRows(data), ...parseOutline(data), ...(data.anchor === undefined ? {} : { anchor: parseAnchor(data.anchor) }) };
}

function parseWritingDraft(value: unknown): WritingDraft {
  const draft = record(value);
  const size = finite(draft.size);
  requireValue(size > 0 && size <= 300);
  return { ...point(draft), size, text: str(draft.text), font: str(draft.font), color: str(draft.color), ...parseOutline(draft),
    ...(draft.editing === undefined ? {} : { editing: str(draft.editing) }),
    ...(draft.anchor === undefined ? {} : { anchor: parseAnchor(draft.anchor) }) };
}

function parsePanels(value: unknown): PagePanel[] {
  const panels = array(value);
  requireValue(panels.length > 0 && panels.length <= maxPanels);
  return panels.map(item => {
    const data = record(item);
    const [x, y, w, h, r] = [data.x, data.y, data.w, data.h, data.r].map(finite);
    requireValue(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= CANVAS_W && y + h <= CANVAS_H);
    requireValue(r >= 0);
    // Judge the panel as the surface will use it: on whole pixels, with corners no rounder than
    // the app draws, and large enough to draw in. A larger radius is reduced, not refused.
    const panel = snapPanel({ x, y, w, h, r });
    requireValue(panel.w >= minPanelSide && panel.h >= minPanelSide);
    return panel;
  });
}

function label(value: unknown, measure?: MeasureContext): LabelObject {
  const data = record(value);
  const { kind, shape, width } = data;
  requireValue(kind === 'text' || kind === 'balloon' || kind === 'callout');
  requireValue(width === undefined || width === 'wide' || width === 'wider');
  requireValue(shape === undefined || shape === 'speech' || shape === 'thought' || shape === 'shout' || shape === 'box');
  const size = finite(data.size);
  requireValue(size > 0);
  requireValue(data.writing === undefined || kind === 'text' && size <= 300);
  const parsed: LabelObject = { id: crypto.randomUUID(), kind, ...point(data), size, text: str(data.text),
    ...(data.writing === undefined ? {} : { writing: parseWriting(data.writing) }),
    font: str(data.font), color: str(data.color), shape,
    target: data.target === undefined ? undefined : point(data.target),
    badge: data.badge === undefined ? undefined : str(data.badge), ...(width ? { width } : {}) };
  // A file can add a width to a balloon that sat near an edge. Text can only be measured in the
  // browser: there, a wide balloon is brought back onto the sheet. Other labels stay as files always had them.
  return width && measure ? keptOnSheet(parsed, measure) : parsed;
}

function comment(value: unknown): ProjectRecord['comments'][number] {
  const { kind, text, from } = record(value);
  requireValue(kind === 'gostei' || kind === 'pergunto' || kind === 'sugiro');
  return { id: crypto.randomUUID(), kind, text: str(text), from: str(from) };
}

interface Png {
  blob: Blob;
  width: number;
  height: number;
}

function decodePng(value: unknown): Png {
  const encoded = str(value);
  requireValue(encoded.length <= 4 * Math.ceil(maxImageBytes / 3));
  const binary = atob(encoded);
  requireValue(binary.length >= 57 && binary.length <= maxImageBytes);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  requireValue(signature.every((byte, i) => bytes[i] === byte));
  const header = new DataView(bytes.buffer);
  requireValue(header.getUint32(8) === 13 && header.getUint32(12) === 0x49484452); // IHDR
  requireValue(header.getUint32(bytes.length - 12) === 0 && header.getUint32(bytes.length - 8) === 0x49454e44); // IEND
  return { blob: new Blob([bytes], { type: 'image/png' }), width: header.getUint32(16), height: header.getUint32(20) };
}

export async function deserializeWorks(file: Blob, verifyImage?: (image: Blob) => Promise<void>,
  measure?: MeasureContext): Promise<ProjectRecord[]> {
  requireValue(file.size > 0 && file.size <= maxFileBytes);
  const parsed: unknown = JSON.parse(await file.text());
  const archive = record(parsed);
  requireValue(archive.format === format && (archive.version === 1 || archive.version === version));
  const works = (archive.version === 1 ? [archive] : array(archive.works)).map(record);
  requireValue(works.length > 0);
  const images = array(archive.assets);
  const pageCount = works.reduce((total, work) => total + array(work.pages).length, 0);
  requireValue(images.length > 0 && images.length <= pageCount * 4);
  const decoded = new Map<number, Png>();
  function png(value: unknown, thumb = false) {
    const index = finite(value);
    requireValue(Number.isInteger(index) && index >= 0 && index < images.length);
    const image = decoded.get(index) ?? decodePng(images[index]);
    requireValue(image.width === (thumb ? 240 : CANVAS_W) && image.height === (thumb ? 180 : CANVAS_H));
    decoded.set(index, image);
    return image.blob;
  }
  const projects = works.map(({ title, author, audience, fps, comments, pages }) => {
    const records = array(pages);
    requireValue(records.length > 0 && records.length <= maxPages);
    const importedPages: PageRecord[] = records.map(value => {
      const { text, labels, bitmap, paper, foreground, thumb, writingDraft, writingAreas, panels, panelClip } = record(value);
      requireValue(panelClip === undefined || typeof panelClip === 'boolean');
      const frames = panels === undefined ? undefined : parsePanels(panels);
      const draft = writingDraft === undefined ? undefined : parseWritingDraft(writingDraft);
      const originals = array(labels);
      const objects = originals.map(item => label(item, measure));
      if (draft?.editing) {
        const index = originals.findIndex(item => record(item).id === draft.editing);
        requireValue(objects[index]?.writing);
        draft.editing = objects[index].id;
      }
      // A text started on a page that confines drawing belongs to the panel that was tapped.
      requireValue(!draft?.anchor || !frames || panelClip === false || panelAt(frames, draft.anchor));
      return { id: crypto.randomUUID(), writingDraft: draft, text: str(text), labels: objects, bitmap: png(bitmap),
        ...(writingAreas === undefined ? {} : { writingAreas: parseAreas(writingAreas) }),
        paper: png(paper), foreground: foreground === undefined ? undefined : png(foreground), thumb: png(thumb, true),
        ...(frames ? { panels: frames } : {}), ...(panelClip === false ? { panelClip } : {}) };
    });
    const speed = finite(fps);
    requireValue(speed > 0 && speed <= 60);
    const now = Date.now();
    return { id: crypto.randomUUID(), title: str(title), author: str(author), audience: str(audience),
      fps: speed, comments: array(comments).map(comment), pages: importedPages, createdAt: now, updatedAt: now };
  });
  requireValue(decoded.size === images.length);
  if (verifyImage) for (const { blob } of decoded.values()) await verifyImage(blob);
  return projects;
}
