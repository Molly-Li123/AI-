import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { GenerationRecord, HistorySummary, ModelProfile, OutfitFilters } from '../src/types';
import type { ItemType } from '../shared/options';
import { buildOutfitGroups } from '../src/utils/promptBuilder';
import type { GarmentTone } from '../src/utils/trendLibrary';

export async function inferGarmentTone(image: Buffer, itemType?: ItemType | ''): Promise<GarmentTone> {
  const metadata = await sharp(image, { limitInputPixels: 40_000_000 }).metadata();
  if (!metadata.width || !metadata.height) return 'neutral';
  const regions: Record<string, [number,number,number,number]> = {
    上衣: [0.2,0.16,0.6,0.53], 外套: [0.17,0.14,0.66,0.61], 裤子: [0.2,0.4,0.6,0.55], 裙子: [0.18,0.38,0.64,0.57], 鞋子: [0.12,0.64,0.76,0.32], 包袋: [0.2,0.2,0.6,0.6],
  };
  const [x,y,w,h] = regions[itemType || ''] || [0.18,0.18,0.64,0.64];
  const left = Math.max(0, Math.min(metadata.width - 1, Math.round(metadata.width * x)));
  const top = Math.max(0, Math.min(metadata.height - 1, Math.round(metadata.height * y)));
  const width = Math.max(1, Math.min(metadata.width - left, Math.round(metadata.width * w)));
  const height = Math.max(1, Math.min(metadata.height - top, Math.round(metadata.height * h)));
  const { data, info } = await sharp(image, { limitInputPixels: 40_000_000 })
    .extract({ left, top, width, height }).resize(32, 40, { fit: 'cover', position: 'centre' }).raw().toBuffer({ resolveWithObject: true });
  const scores: Record<GarmentTone, number> = { neutral: 0, warm: 0, cool: 0, red: 0, green: 0, blue: 0, purple: 0 };
  for (let pixel = 0; pixel < info.width * info.height; pixel++) {
    const offset = pixel * info.channels;
    const red = data[offset] / 255, green = data[offset + 1] / 255, blue = data[offset + 2] / 255;
    const maximum = Math.max(red, green, blue), minimum = Math.min(red, green, blue), delta = maximum - minimum;
    const luminance = (maximum + minimum) / 2;
    if (luminance < 0.12 || luminance > 0.9 || delta < 0.11) continue;
    let hue = maximum === red ? ((green - blue) / delta) % 6 : maximum === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
    hue = (hue * 60 + 360) % 360;
    const tone: GarmentTone = hue < 18 || hue >= 345 ? 'red' : hue < 48 ? 'warm' : hue < 78 ? 'green' : hue < 160 ? 'green' : hue < 195 ? 'cool' : hue < 255 ? 'blue' : hue < 285 ? 'purple' : hue < 325 ? 'red' : 'warm';
    scores[tone] += 1;
  }
  const dominant = Object.entries(scores).filter(([tone]) => tone !== 'neutral').sort((a, b) => b[1] - a[1])[0];
  return dominant && dominant[1] > 8 ? dominant[0] as GarmentTone : 'neutral';
}

export class HistoryStore {
  readonly root: string;
  private listeners = new Map<string, Set<(snapshot: string) => void>>();
  subscribe(id: string, listener: (snapshot: string) => void) {
    const set = this.listeners.get(id) || new Set(); set.add(listener); this.listeners.set(id, set);
    return () => { set.delete(listener); if (!set.size) this.listeners.delete(id); };
  }
  constructor(root = process.env.OUTFIT_DATA_DIR || path.resolve('.data/generations')) { this.root = root; }
  validId(id: string) { return /^[a-f0-9-]{36}$/.test(id); }
  async save(record: GenerationRecord) {
    record.updatedAt = new Date().toISOString();
    const variants = record.groups.flatMap(group => group.variants);
    record.completed = variants.filter(item => item.status === 'succeeded').length;
    record.failed = variants.filter(item => item.status === 'failed').length;
    const directory = path.join(this.root, record.id);
    await mkdir(directory, { recursive: true });
    const temporary = path.join(directory, 'record-' + randomUUID() + '.tmp');
    await writeFile(temporary, JSON.stringify(record), { mode: 0o600 });
    await rename(temporary, path.join(directory, 'record.json'));
    const snapshot = JSON.stringify(record);
    for (const listener of this.listeners.get(record.id) || []) listener(snapshot);
  }
  async get(id: string): Promise<GenerationRecord | null> {
    if (!this.validId(id)) return null;
    try { return JSON.parse(await readFile(path.join(this.root, id, 'record.json'), 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  }
  async list(): Promise<HistorySummary[]> {
    await mkdir(this.root, { recursive: true });
    const ids = (await readdir(this.root)).filter(id => this.validId(id));
    const records = await Promise.all(ids.map(id => this.get(id).catch(() => null)));
    return records.filter((record): record is GenerationRecord => Boolean(record)).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map(record => {
      const { groups, ...rest } = record;
      return { ...rest, coverUrl: groups.flatMap(group => group.variants).find(variant => variant.imageUrl)?.imageUrl || null };
    });
  }
  async create(image: Buffer, originalName: string, filters: OutfitFilters, requirements: string, profile: ModelProfile, requestedId?: string, context: { parentId?: string; regenerationRequirements?: string; garmentTone?: GarmentTone } = {}) {
    const id = requestedId && this.validId(requestedId) ? requestedId : randomUUID();
    const now = new Date().toISOString();
    const instructions = [requirements, context.regenerationRequirements ? '本次重新生成的要求（与之前偏好冲突时以本段为准）：' + context.regenerationRequirements : ''].filter(Boolean).join('\n\n');
    const garmentTone = context.garmentTone || await inferGarmentTone(image, filters.itemType);
    const groups = buildOutfitGroups(filters, instructions, profile, garmentTone, id);
    const record: GenerationRecord = { id, createdAt: now, updatedAt: now, status: 'queued', filters, requirements, profile, originalName,
      referenceUrl: '/api/media/' + id + '/reference.png', groups, ...context, garmentTone, completed: 0, failed: 0, total: groups.reduce((sum, group) => sum + group.variants.length, 0) };
    await mkdir(path.join(this.root,id), { recursive:true });
    await writeFile(path.join(this.root,id,'reference.png'), image, { mode: 0o600 });
    await this.save(record);
    return record;
  }
  async reference(id: string) { return readFile(path.join(this.root,id,'reference.png')); }
  async styleReference(id: string, variantId: string) { return sharp(path.join(this.root,id,variantId+'.webp')).resize({width:1536,height:1536,fit:'inside',withoutEnlargement:true}).jpeg({quality:90,chromaSubsampling:'4:4:4'}).toBuffer(); }
  async saveImage(id: string, variantId: string, dataUrl: string) {
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) throw new Error('图片尚未下载到本地，无法保存历史。');
    const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(',')+1), 'base64');
    const target = path.join(this.root,id,variantId+'.webp');
    await sharp(buffer, { limitInputPixels:40_000_000 }).webp({ quality:92, effort:2 }).toFile(target+'.tmp');
    await rename(target+'.tmp',target);
    return '/api/media/'+id+'/'+variantId+'.webp';
  }
}
