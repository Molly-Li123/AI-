import { testImage } from './fixtures';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HistoryStore, inferGarmentTone } from '../server/historyStore';
import { GenerationQueue } from '../server/generationQueue';
import { buildOutfitGroups,buildImagePrompt } from '../src/utils/promptBuilder';
import { paletteFor } from '../src/utils/trendLibrary';

const filters={itemType:'裙子' as const,style:'极简通勤' as const,scene:'周末出游' as const,season:'秋冬' as const};
const profile={gender:'女' as const,age:28,height:162,weight:62};
const waitUntil=async(check:()=>Promise<boolean>)=>{for(let n=0;n<300;n++){if(await check())return;await new Promise(r=>setTimeout(r,40));}throw new Error('queue did not finish');};
test('twelve distinct palettes, four silhouettes, custom ideas and model profile reach every prompt',()=>{
  const groups=buildOutfitGroups(filters,'只穿平底鞋，想要有层次',profile);
  assert.equal(groups.length,4);assert.ok(groups.every(group=>group.variants.length===3));
  assert.equal(new Set(groups.flatMap(group=>group.variants.map(v=>v.palette?.id))).size,12);
  assert.equal(new Set(groups.map(group=>group.variants[0].silhouette)).size,4);
  for(const group of groups){
    const normalized=group.variants.map(v=>v.items.slice(1).map((item,i)=>item.replace(v.palette!.colors[[2,1,0][i%3]],'')).join(','));
    assert.equal(new Set(normalized).size,1);
    for(const variant of group.variants){
      const prompt=buildImagePrompt(filters,variant);
      for(const term of ['只穿平底鞋','162','62','28','女性','严禁给上传的核心单品改色','同组配色变体'])assert.ok(prompt.includes(term),term);
      assert.ok(variant.items.slice(1).every(item=>!item.includes('低跟')&&!item.includes('高跟')));
    }
  }
  const defaults=buildOutfitGroups(filters)[0].variants[0];
  assert.match(buildImagePrompt(filters,defaults),/25岁/);
});

test('records the garment color family and chooses coordinated palettes from it',async()=>{
  const sharp=(await import('sharp')).default;
  const red=await sharp({create:{width:120,height:160,channels:3,background:'#9a3138'}}).png().toBuffer();
  const blue=await sharp({create:{width:120,height:160,channels:3,background:'#315b98'}}).png().toBuffer();
  const neutral=await sharp({create:{width:120,height:160,channels:3,background:'#b2aca0'}}).png().toBuffer();
  assert.equal(await inferGarmentTone(red),'red');
  assert.equal(await inferGarmentTone(blue),'blue');
  assert.equal(await inferGarmentTone(neutral),'neutral');
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-tone-test-'));
  try{
    const store=new HistoryStore(root);
    const record=await store.create(red,'red.png',filters,'',profile);
    assert.equal(record.garmentTone,'red');
    assert.notEqual(record.groups[0].variants[0].palette?.id,paletteFor(0,0,'neutral',record.id).id);
  }finally{await rm(root,{recursive:true,force:true});}
});
test('persists every image, generates primaries first, retries one transient error and only fills a failed image',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-history-test-'));
  const source=await testImage();
  const oldFetch=globalThis.fetch;
  let failOnce=true;let permanent=true;
  const calls:{id:string;references:number}[]=[];
  globalThis.fetch=async(_url,init)=>{
    const form=init!.body as FormData;
    const prompt=String(form.get('prompt'));
    const id=prompt.match(/独立造型编号 (look-[1-4]-color-[1-4])/i)![1];
    calls.push({id,references:form.getAll('image[]').length});
    if(id==='look-1-color-1'&&failOnce){failOnce=false;return Response.json({error:{message:'temporary'}},{status:503});}
    if(id==='look-3-color-3'&&permanent)return Response.json({error:{message:'invalid provider request'}},{status:400});
    return Response.json({data:[{b64_json:source.toString('base64')}]});
  };
  try{
    const store=new HistoryStore(root);
    const record=await store.create(source,'skirt.png',filters,'平底鞋',profile);
    const queue=new GenerationQueue(store,{apiKey:'test',imageField:'image[]'});
    queue.enqueue(record.id);
    await waitUntil(async()=>{const r=await store.get(record.id);return r?.status==='incomplete';});
    const partial=(await store.get(record.id))!;
    assert.equal(partial.completed,11);assert.equal(partial.failed,1);
    assert.equal(partial.groups[0].variants[0].attempts,2);
    assert.ok(new Set(calls.slice(0,4).map(call=>call.id)).size===4);
    assert.ok(calls.slice(0,4).every(call=>call.id.endsWith('color-1')));
    assert.ok(calls.filter(call=>!call.id.endsWith('color-1')).every(call=>call.references===2));
    assert.equal((await new HistoryStore(root).list()).length,1);
    const first=partial.groups[0].variants[0];
    assert.ok((await readFile(path.join(root,record.id,first.id+'.webp'))).length>0);
    const failed=partial.groups[2].variants[2];failed.status='pending';partial.status='queued';await store.save(partial);
    permanent=false;const before=calls.length;queue.enqueue(partial.id);
    await waitUntil(async()=>{return(await store.get(record.id))?.status==='completed';});
    assert.equal(calls.length,before+1);
    const final=(await store.get(record.id))!;assert.equal(final.completed,12);assert.equal(final.failed,0);
    assert.equal(final.profile.height,162);assert.equal(final.requirements,'平底鞋');
  }finally{globalThis.fetch=oldFetch;await rm(root,{recursive:true,force:true});}
});
test('restart preserves successful images and marks ambiguous in-flight images instead of silently rebilling',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-restart-test-'));
  try{
    const source=await testImage();
    const store=new HistoryStore(root);const record=await store.create(source,'source.png',filters,'',profile);
    for(const item of record.groups.flatMap(g=>g.variants)){item.status='succeeded';item.imageUrl='/already-saved.webp';}
    record.groups[0].variants[0].status='generating';record.status='running';await store.save(record);
    const queue=new GenerationQueue(store,{apiKey:'test'});await queue.initialize();
    await waitUntil(async()=>{return(await store.get(record.id))?.status==='incomplete';});
    const saved=(await store.get(record.id))!;assert.equal(saved.completed,11);assert.equal(saved.failed,1);
    assert.equal(saved.groups[0].variants[0].errorCode,'PROCESS_INTERRUPTED');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('ready colors do not wait for an unrelated slow primary and reference images are prepared once per group',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-latency-test-'));
  const source=await testImage();const previousFetch=globalThis.fetch;
  const previousConcurrency=process.env.IMAGE_API_CONCURRENCY;process.env.IMAGE_API_CONCURRENCY='4';
  let releaseSlow!:()=>void;const slow=new Promise<void>(resolve=>{releaseSlow=resolve;});
  let notifyColor!:()=>void;const colorStarted=new Promise<void>(resolve=>{notifyColor=resolve;});
  let active=0,maxActive=0;const calls:string[]=[];const inputSizes:number[]=[];
  globalThis.fetch=async(_url,init)=>{
    const form=init!.body as FormData;const prompt=String(form.get('prompt'));
    const id=prompt.match(/独立造型编号 (look-[1-4]-color-[1-4])/)![1];calls.push(id);
    inputSizes.push((form.get('image[]') as Blob).size);
    assert.equal((form.get('image[]') as Blob).type,'image/jpeg');
    assert.equal(form.get('output_format'),'jpeg');
    active++;maxActive=Math.max(maxActive,active);
    if(id==='look-4-color-1')await slow;
    if(id==='look-1-color-2')notifyColor();
    await new Promise(resolve=>setTimeout(resolve,15));active--;
    return Response.json({data:[{b64_json:source.toString('base64')}]});
  };
  try{
    const store=new HistoryStore(root);const record=await store.create(source,'reference.png',filters,'摇滚金属风，保持自信',profile);
    let referenceReads=0;const read=store.styleReference.bind(store);store.styleReference=async(...args)=>{referenceReads++;return read(...args);};
    const queue=new GenerationQueue(store,{apiKey:'test'});queue.enqueue(record.id);
    await Promise.race([colorStarted,new Promise((_,reject)=>setTimeout(()=>reject(new Error('color waited for the slow primary')),2000))]);
    assert.equal((await store.get(record.id))!.groups[3].variants[0].status,'generating');
    releaseSlow();await waitUntil(async()=>(await store.get(record.id))?.status==='completed');
    assert.equal(maxActive,4);assert.equal(calls.length,12);assert.equal(referenceReads,4);
    const saved=(await store.get(record.id))!;assert.ok(saved.groups.flatMap(group=>group.variants).every(variant=>variant.durationMs!>0));
    assert.equal(saved.total,12);assert.ok(saved.completedAt);assert.ok(inputSizes.every(size=>size>0));
  }finally{releaseSlow();globalThis.fetch=previousFetch;if(previousConcurrency===undefined)delete process.env.IMAGE_API_CONCURRENCY;else process.env.IMAGE_API_CONCURRENCY=previousConcurrency;await rm(root,{recursive:true,force:true});}
});
test('old four-color history remains readable without removing images',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-old-history-'));
  try{
    const store=new HistoryStore(root);const record=await store.create(await testImage(),'old.png',filters,'',profile);
    for(const group of record.groups)group.variants.push({...group.variants[2],id:group.id+'-color-4',status:'succeeded',imageUrl:'/old-saved.webp'});
    record.total=16;await store.save(record);
    const restored=(await new HistoryStore(root).get(record.id))!;
    assert.equal(restored.total,16);assert.ok(restored.groups.every(group=>group.variants.length===4));assert.equal(restored.completed,4);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('download recovery saves the existing provider image without paying for another generation',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-download-recovery-'));const previousFetch=globalThis.fetch;
  try{
    const source=await testImage();const store=new HistoryStore(root);const record=await store.create(source,'ref.png',filters,'',profile);
    for(const variant of record.groups.flatMap(group=>group.variants)){variant.status='succeeded';variant.imageUrl='/old.webp';}
    const recovering=record.groups[0].variants[0];recovering.status='pending';recovering.imageUrl=null;recovering.recoveryUrl='https://assets.example/existing.jpeg';
    await store.save(record);let downloads=0;
    globalThis.fetch=async url=>{assert.equal(String(url),'https://assets.example/existing.jpeg');downloads++;return new Response(new Uint8Array(source),{headers:{'content-type':'image/png'}});};
    new GenerationQueue(store,{apiKey:'test',imageUrlHosts:'assets.example'}).enqueue(record.id);
    await waitUntil(async()=>(await store.get(record.id))?.status==='completed');
    const saved=(await store.get(record.id))!;assert.equal(downloads,1);assert.equal(saved.completed,12);assert.equal(saved.groups[0].variants[0].recoveryUrl,undefined);assert.equal(saved.groups[0].variants[0].attempts,0);
  }finally{globalThis.fetch=previousFetch;await rm(root,{recursive:true,force:true});}
});

test('late provider downloads automatically recover and unblock dependent colors without regenerating the primary',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'outfit-delayed-cdn-'));const previousFetch=globalThis.fetch;
  try{
    const source=await testImage();const store=new HistoryStore(root);const record=await store.create(source,'ref.png',filters,'',profile);
    let downloads=0,primaryGenerations=0,generations=0;
    globalThis.fetch=async(url,init)=>{
      if(String(url).startsWith('https://assets.example/')){
        downloads++;if(downloads<=3)return new Response('not ready',{status:503});
        return new Response(new Uint8Array(source),{headers:{'content-type':'image/png'}});
      }
      generations++;const prompt=String((init!.body as FormData).get('prompt'));
      if(prompt.includes('独立造型编号 look-1-color-1')){primaryGenerations++;return Response.json({data:[{url:'https://assets.example/delayed.jpeg'}]});}
      return Response.json({data:[{b64_json:source.toString('base64')}]});
    };
    new GenerationQueue(store,{apiKey:'test',imageUrlHosts:'assets.example'}).enqueue(record.id);
    await waitUntil(async()=>(await store.get(record.id))?.status==='completed');
    const saved=(await store.get(record.id))!;
    assert.equal(downloads,4);assert.equal(primaryGenerations,1);assert.equal(generations,12);assert.equal(saved.completed,12);assert.equal(saved.failed,0);
  }finally{globalThis.fetch=previousFetch;await rm(root,{recursive:true,force:true});}
});
