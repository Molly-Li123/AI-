import { DEFAULT_IMAGE_CONCURRENCY } from '../shared/generation';
import type { GenerationRecord } from '../src/types';
import { HistoryStore } from './historyStore';
import { prepareProviderReference, recoverGeneratedImage, generateWithRetry, ProviderError, type ProviderConfig } from './imageProvider';

export class GenerationQueue {
  private queue: string[] = [];
  private active: string | null = null;
  private mutations = new Map<string, Promise<void>>();
  constructor(readonly store: HistoryStore, readonly config: ProviderConfig) {}
  async initialize() {
    const records = await this.store.list();
    for (const summary of [...records].reverse()) {
      if (!['queued','running'].includes(summary.status)) continue;
      const record = await this.store.get(summary.id);
      if (!record) continue;
      for (const variant of record.groups.flatMap(group=>group.variants)) {
        if (variant.status === 'generating') {
          variant.status = 'failed'; variant.errorCode = 'PROCESS_INTERRUPTED';
          variant.error = '服务重启时此图仍在生成，状态未确认。请检查后单独补生成。';
        }
      }
      record.status = 'queued'; await this.store.save(record); this.queue.push(record.id);
    }
    void this.drain();
  }
  enqueue(id: string) { if (id !== this.active && !this.queue.includes(id)) this.queue.push(id); void this.drain(); }
  isActive(id: string) { return this.active === id || this.queue.includes(id); }
  private async mutate(record: GenerationRecord, change: () => void) {
    const previous = this.mutations.get(record.id) || Promise.resolve();
    const next = previous.then(async () => { change(); await this.store.save(record); });
    this.mutations.set(record.id, next.catch(()=>{}));
    await next;
  }
  private async drain() {
    if (this.active || !this.queue.length) return;
    const id = this.queue.shift()!; this.active = id;
    try { const record = await this.store.get(id); if (record) await this.run(record); }
    catch (error) {
      console.error('[generation-job]', id, error instanceof Error ? error.message : 'job failed');
      const record = await this.store.get(id);
      if (record) { for (const item of record.groups.flatMap(group=>group.variants)) if (item.status === 'generating' || item.status === 'pending') { item.status='failed'; item.error='本地服务中断，请补生成。'; } record.status='incomplete'; await this.store.save(record); }
    } finally { this.active = null; this.mutations.delete(id); void this.drain(); }
  }
  private async run(record: GenerationRecord) {
    record.status = 'running'; record.startedAt = new Date().toISOString(); delete record.completedAt;
    await this.store.save(record);
    const rawImage = await this.store.reference(record.id);
    const image = await prepareProviderReference(rawImage);
    const concurrency = Math.max(1, Math.min(Number(process.env.IMAGE_API_CONCURRENCY) || DEFAULT_IMAGE_CONCURRENCY, 4));
    console.info('[outfit-job]', JSON.stringify({job:record.id,concurrency,referenceBytesBefore:rawImage.length,referenceBytes:image.length,total:record.total}));
    const references = new Map<string, Promise<Buffer>>();
    const tasks = record.groups.flatMap(group => group.variants.map((variant,color) => ({group,variant,color})))
      .filter(task => task.variant.status === 'pending').sort((a,b) => a.color-b.color);
    const active = new Set<Promise<void>>();
    const execute = async ({group,variant,color}: typeof tasks[number]) => {
      const startedAt = Date.now();
      await this.mutate(record, () => { variant.status='generating'; variant.startedAt=new Date(startedAt).toISOString(); delete variant.completedAt; delete variant.durationMs; delete variant.error; delete variant.errorCode; });
      try {
        const main = group.variants[0];
        if (color > 0 && main.status !== 'succeeded' && !variant.recoveryUrl) throw new ProviderError('先补齐本组主图，再生成同风格配色，确保人物与衣服版型连贯。', 'PRIMARY_REQUIRED', 409);
        let data: string;
        if (variant.recoveryUrl) data = await recoverGeneratedImage(variant.recoveryUrl,this.config);
        else {
          const anchor = color > 0 ? main : group.variants.find(item => item.status === 'succeeded');
          if (anchor && !references.has(anchor.id)) references.set(anchor.id, this.store.styleReference(record.id,anchor.id));
          const styleReference = anchor ? await references.get(anchor.id) : undefined;
          data = await generateWithRetry(image,record.filters,variant,this.config,async attempt => {
          await this.mutate(record, () => { variant.attempts += 1; });
          console.info('[outfit-image]', JSON.stringify({job:record.id,image:variant.id,attempt}));
        },styleReference);
        }
        const imageUrl = await this.store.saveImage(record.id,variant.id,data);
        await this.mutate(record, () => { variant.imageUrl=imageUrl; delete variant.recoveryUrl; variant.status='succeeded'; variant.completedAt=new Date().toISOString(); variant.durationMs=Date.now()-startedAt; });
      } catch(error) {
        await this.mutate(record, () => { variant.status='failed'; variant.completedAt=new Date().toISOString(); variant.durationMs=Date.now()-startedAt; variant.error=error instanceof Error?error.message:'生成失败，请补生成。'; variant.errorCode=error instanceof ProviderError?error.code:'SAVE_FAILED'; if(error instanceof ProviderError && error.recoveryUrl) variant.recoveryUrl=error.recoveryUrl; });
      }
    };
    // Main looks have priority; a finished group can start its colors immediately.
    // No color-round barrier: a slow primary never holds up the other groups.
    const drainReadyTasks = async () => {
      while (tasks.length || active.size) {
        while (active.size < concurrency) {
          const index = tasks.findIndex(({group,variant,color}) => Boolean(variant.recoveryUrl) || color === 0 || ['succeeded','failed'].includes(group.variants[0].status));
          if (index < 0) break;
          const task = tasks.splice(index,1)[0];
          const work = execute(task).finally(() => active.delete(work));
          active.add(work);
        }
        if (active.size) await Promise.race(active);
        else if (tasks.length) throw new Error('图片依赖状态异常，请补生成。');
      }
    };
    await drainReadyTasks();
    // Recover links once new work has finished, then release colors blocked by a recovered primary.
    // A second pass covers downloads from those newly released color images, without generating twice.
    for (let recoveryRound=0;recoveryRound<2;recoveryRound++) {
      const downloads = record.groups.flatMap(group => group.variants).filter(variant => variant.status === 'failed' && variant.recoveryUrl);
      if (!downloads.length) break;
      await Promise.all(downloads.map(async variant => {
        await this.mutate(record, () => { variant.status='generating'; delete variant.error; delete variant.errorCode; });
        try {
          const data = await recoverGeneratedImage(variant.recoveryUrl!,this.config);
          const imageUrl = await this.store.saveImage(record.id,variant.id,data);
          await this.mutate(record, () => { variant.imageUrl=imageUrl; variant.status='succeeded'; delete variant.recoveryUrl; variant.completedAt=new Date().toISOString(); variant.durationMs=Date.now()-Date.parse(variant.startedAt!); });
        } catch(error) {
          await this.mutate(record, () => { variant.status='failed'; variant.error=error instanceof Error?error.message:'下载失败，请稍后补图。'; variant.errorCode='PROVIDER_IMAGE_DOWNLOAD'; });
        }
      }));
      await this.mutate(record, () => {
        for (const group of record.groups) {
          if (group.variants[0].status !== 'succeeded') continue;
          group.variants.forEach((variant,color) => {
            if (variant.status === 'failed' && variant.errorCode === 'PRIMARY_REQUIRED') {
              variant.status='pending';delete variant.error;delete variant.errorCode;tasks.push({group,variant,color});
            }
          });
        }
      });
      if (tasks.length) await drainReadyTasks();
    }
    record.status = record.groups.every(group => group.variants.every(variant => variant.status === 'succeeded')) ? 'completed' : 'incomplete';
    record.completedAt = new Date().toISOString();
    await this.store.save(record);
    console.info('[outfit-job-complete]', JSON.stringify({job:record.id,completed:record.completed,failed:record.failed,durationMs:Date.parse(record.completedAt)-Date.parse(record.startedAt)}));
  }
}
