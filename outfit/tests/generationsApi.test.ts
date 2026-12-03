import { testImage } from './fixtures';
import assert from 'node:assert/strict';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer,type Server} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
async function listen(server:Server){server.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');return address.port;}
test('async API validates profiles, deduplicates submission, serves all 12 local images and restores history',async()=>{
  const temporary=await mkdtemp(path.join(os.tmpdir(),'outfit-api-test-'));
  const root=path.join(temporary,'.data','generations');
  const source=await testImage();
  let calls=0;let rejectOne=true;
  const provider=createServer(async(request,response)=>{
    const chunks:Buffer[]=[];for await(const chunk of request)chunks.push(Buffer.from(chunk));
    const parsed=new Request('http://local/images/edits',{method:'POST',headers:{'content-type':request.headers['content-type']!},body:new Uint8Array(Buffer.concat(chunks))});
    const form=await parsed.formData();const prompt=String(form.get('prompt'));calls++;
    response.setHeader('Content-Type','application/json');
    if(rejectOne&&prompt.includes('独立造型编号 look-2-color-3'))return response.writeHead(400).end(JSON.stringify({error:{message:'test rejection'}}));
    return response.end(JSON.stringify({data:[{b64_json:source.toString('base64')}]}));
  });
  const upstreamPort=await listen(provider);const reserved=createServer();const port=await listen(reserved);await new Promise<void>(r=>reserved.close(()=>r()));
  const endpoint='http://127.0.0.1:'+port;
  function launch(){return spawn(process.execPath,['--import','tsx','server/index.ts'],{cwd:process.cwd(),stdio:'pipe',env:{...process.env,NODE_ENV:'test',PORT:String(port),OUTFIT_DATA_DIR:root,IMAGE_API_KEY:'test-key',IMAGE_API_BASE_URL:'http://127.0.0.1:'+upstreamPort+'/v1',IMAGE_API_CONCURRENCY:'2'}});}
  let child=launch();
  const ready=async()=>{for(let i=0;i<50;i++){try{if((await fetch(endpoint+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw new Error('server not ready');};
  const form=(id:string,profile={gender:'男',age:30,height:180,weight:80})=>{const body=new FormData();body.set('image',new Blob([new Uint8Array(source)],{type:'image/png'}),'shirt.png');for(const[k,v]of Object.entries({itemType:'上衣',style:'街头休闲',scene:'周末出游',season:'秋冬'}))body.set(k,v);body.set('requestId',id);body.set('requirements','不穿高跟鞋，喜欢彩色');body.set('profile',JSON.stringify(profile));return body;};
  const waitRecord=async(id:string,status:string)=>{for(let i=0;i<100;i++){const r=await(await fetch(endpoint+'/api/generations/'+id)).json();if(r.status===status)return r;await new Promise(r=>setTimeout(r,30));}throw new Error('did not finish');};
  try{
    await ready();
    const invalid=await fetch(endpoint+'/api/generations',{method:'POST',body:form(randomUUID(),{gender:'男',age:-1,height:180,weight:80})});assert.equal(invalid.status,400);assert.equal(calls,0);
    const id=randomUUID();
    const duplicate=await Promise.all([fetch(endpoint+'/api/generations',{method:'POST',body:form(id)}),fetch(endpoint+'/api/generations',{method:'POST',body:form(id)})]);
    assert.ok(duplicate.every(r=>r.status===202));
    const partial=await waitRecord(id,'incomplete');assert.equal(calls,12);assert.equal(partial.completed,11);assert.equal(partial.failed,1);assert.equal(partial.groups.length,4);
    const retry=await fetch(endpoint+'/api/generations/'+id+'/retry',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({variantId:'look-2-color-3'})});rejectOne=false;assert.equal(retry.status,202);
    const record=await waitRecord(id,'completed');assert.equal(calls,13);assert.equal(record.completed,12);
    const media=await fetch(endpoint+record.groups[3].variants[2].imageUrl);assert.equal(media.status,200);assert.equal(media.headers.get('content-type'),'image/webp');
    const disallowed=await fetch(endpoint+'/api/media/'+id+'/record.json');assert.equal(disallowed.status,404);
    const events=await fetch(endpoint+'/api/generations/'+id+'/events');
    assert.equal(events.headers.get('content-type'),'text/event-stream');
    const reader=events.body!.getReader();const first=await reader.read();
    const snapshot=new TextDecoder().decode(first.value);assert.match(snapshot,/event: generation/);assert.match(snapshot,/"completed":12/);await reader.cancel();
    const newId=randomUUID();
    const adjustment='背景换成复古唱片店，酒红配色，更自信';
    const regenerations=await Promise.all([1,2].map(()=>fetch(endpoint+'/api/generations/'+id+'/regenerate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:newId,requirements:adjustment})})));
    assert.ok(regenerations.every(response=>response.status===202));
    const regenerated=await waitRecord(newId,'completed');
    assert.equal(calls,25);assert.equal(regenerated.parentId,id);assert.equal(regenerated.total,12);
    assert.equal(regenerated.regenerationRequirements,adjustment);assert.equal(regenerated.profile.height,180);
    assert.ok(regenerated.groups.flatMap((group:any)=>group.variants).every((variant:any)=>variant.requirements.includes(adjustment)&&variant.requirements.includes('不穿高跟鞋')));
    assert.equal((await(await fetch(endpoint+'/api/generations/'+id)).json()).completed,12);
    child.kill('SIGTERM');await once(child,'exit');child=launch();await ready();
    const history=await(await fetch(endpoint+'/api/history')).json();assert.equal(history.records.length,2);assert.equal(history.records[0].completed,12);assert.equal(history.records[0].profile.height,180);
    await fetch(endpoint+'/api/generations',{method:'POST',body:form(id)});assert.equal(calls,25);
  }finally{child.kill('SIGTERM');if(child.exitCode===null)await once(child,'exit');await new Promise<void>(r=>provider.close(()=>r()));await rm(temporary,{recursive:true,force:true});}
});
