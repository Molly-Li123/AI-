import { useEffect, useRef, useState } from 'react';
import type { GenerationRecord, HistorySummary, ModelProfile, OutfitFilters } from '../types';
import { api, API_ORIGIN } from '../utils/api';
const selectionKey = 'outfitmatch-current-generation';
export function useOutfitGenerate() {
  const [record,setRecord]=useState<GenerationRecord|null>(null);
  const [history,setHistory]=useState<HistorySummary[]>([]);
  const [error,setError]=useState('');
  const [submitting,setSubmitting]=useState(false);
  const [historyLoading,setHistoryLoading]=useState(true);
  const [historyError,setHistoryError]=useState('');
  const selectedId=useRef<string|null>(null);
  const loading=submitting||Boolean(record&&['queued','running'].includes(record.status));
  const activeId=record&&['queued','running'].includes(record.status)?record.id:null;
  function remember(id:string|null) {
    selectedId.current=id;
    try { if(id)localStorage.setItem(selectionKey,id);else localStorage.removeItem(selectionKey); } catch { /* Server history remains available. */ }
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('generation', id); else url.searchParams.delete('generation');
    window.history.replaceState(null, '', url);
  }
  async function refreshHistory() {
    setHistoryLoading(true);
    try { const data=await api<{records:HistorySummary[]}>('/api/history');setHistory(data.records);setHistoryError(''); }
    catch(reason) {setHistoryError(reason instanceof Error?reason.message:'历史记录读取失败。');}
    finally {setHistoryLoading(false);}
  }
  async function openRecord(id:string) {
    remember(id);setError('');
    try {const next=await api<GenerationRecord>('/api/generations/'+id);if(selectedId.current===id)setRecord(next);}
    catch(reason) {if(selectedId.current===id)setError(reason instanceof Error?reason.message:'记录读取失败。');}
  }
  useEffect(()=>{void refreshHistory();try{const id=new URLSearchParams(window.location.search).get('generation')||localStorage.getItem(selectionKey);if(id)void openRecord(id);}catch{/* Optional preference. */}},[]);
  useEffect(()=>{
    if(!activeId)return;
    let cancelled=false; let timer:ReturnType<typeof setTimeout> | undefined;
    let stream:EventSource | undefined;
    let newest = '';
    const receive=(next:GenerationRecord)=>{
      if(cancelled||selectedId.current!==activeId||next.updatedAt<newest)return;
      newest=next.updatedAt;setRecord(next);setError('');
      if(!['queued','running'].includes(next.status)){stream?.close();if(timer)clearTimeout(timer);void refreshHistory();}
    };
    const poll=async()=>{
      try{const next=await api<GenerationRecord>('/api/generations/'+activeId);receive(next);if(!['queued','running'].includes(next.status))return;}
      catch(reason){if(!cancelled)setError(reason instanceof Error?reason.message:'连接中断，正在重连。');}
      if(!cancelled)timer=setTimeout(poll,1500);
    };
    if(typeof EventSource!=='undefined'){
      stream=new EventSource(API_ORIGIN+'/api/generations/'+activeId+'/events');
      stream.addEventListener('generation',event=>{try{receive(JSON.parse((event as MessageEvent).data));}catch{/* Reconnect uses the persisted snapshot. */}});
      stream.onopen=()=>{if(timer)clearTimeout(timer);timer=undefined;};
      stream.onerror=()=>{if(!cancelled&&!timer)timer=setTimeout(poll,500);};
    }else timer=setTimeout(poll,100);
    return()=>{cancelled=true;if(timer)clearTimeout(timer);stream?.close();};
  },[activeId]);
  async function generate({image,filters,requirements,profile}:{image:File;filters:OutfitFilters;requirements:string;profile:ModelProfile}) {
    if(submitting)return;setSubmitting(true);setError('');
    const id=crypto.randomUUID();remember(id);
    try {
      const form=new FormData();form.set('image',image,image.name);
      for(const[key,value]of Object.entries(filters))form.set(key,value);
      form.set('requirements',requirements);form.set('profile',JSON.stringify(profile));form.set('requestId',id);
      const next=await api<GenerationRecord>('/api/generations',{method:'POST',body:form});
      if(selectedId.current===id)setRecord(next);void refreshHistory();
    }catch(reason){
      try{const next=await api<GenerationRecord>('/api/generations/'+id);if(selectedId.current===id)setRecord(next);}
      catch{setError(reason instanceof Error?reason.message:'生成未能开始，请重试。');}
    }finally{setSubmitting(false);}
  }
  async function retry(variantId?:string){
    if(!record||loading)return;setSubmitting(true);setError('');
    try{const next=await api<GenerationRecord>('/api/generations/'+record.id+'/retry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({variantId})});if(selectedId.current===next.id)setRecord(next);}
    catch(reason){setError(reason instanceof Error?reason.message:'补生成未能开始。');}finally{setSubmitting(false);}
  }
  async function regenerate(requirements:string){
    if(!record||loading)return;
    const sourceId=record.id;
    const id=crypto.randomUUID();setSubmitting(true);setError('');remember(id);
    try{
      const next=await api<GenerationRecord>('/api/generations/'+sourceId+'/regenerate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:id,requirements})});
      if(selectedId.current===id)setRecord(next);void refreshHistory();
    }catch(reason){
      try{const next=await api<GenerationRecord>('/api/generations/'+id);if(selectedId.current===id)setRecord(next);}
      catch{remember(sourceId);setError(reason instanceof Error?reason.message:'重新生成未能开始，请重试。');}
    }finally{setSubmitting(false);}
  }
  function reset(){remember(null);setRecord(null);setError('');}
  return{loading,submitting,record,history,historyLoading,historyError,error,generate,regenerate,retry,reset,openRecord,refreshHistory};
}
