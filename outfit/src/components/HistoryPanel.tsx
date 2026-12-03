import { useEffect,useRef } from 'react';
import { History,RefreshCw,X } from 'lucide-react';
import type { HistorySummary } from '../types';
import { mediaUrl } from '../utils/api';
type Props={open:boolean;records:HistorySummary[];loading:boolean;error:string;currentId?:string;onClose:()=>void;onOpen:(id:string)=>void;onRefresh:()=>void};
export default function HistoryPanel({open,records,loading,error,currentId,onClose,onOpen,onRefresh}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open]);
  return <dialog ref={dialog} className="history-dialog" onCancel={onClose} onClick={event=>{if(event.target===dialog.current)onClose();}} onClose={onClose}>
    <div className="history-heading"><div><History size={20}/><h2>我的穿搭历史</h2></div><div><button onClick={onRefresh} aria-label="刷新历史"><RefreshCw size={17}/></button><button onClick={onClose} aria-label="关闭历史"><X size={20}/></button></div></div>
    <p className="history-description">原图、人物设置和生成结果保存在这台电脑，刷新或重启后仍可查看。旧版未保存的图片无法自动找回。</p>
    {loading&&<p className="history-note">正在读取…</p>}{error&&<p role="alert" className="field-error">{error}</p>}
    {!loading&&!records.length&&!error&&<div className="history-empty"><History size={32}/><h3>第一份灵感，从这次开始保存</h3><p>完成一次生成后，这里会留下你的完整搭配。</p></div>}
    <div className="history-list">{records.map(record=><button key={record.id} className={'history-entry '+(currentId===record.id?'is-current':'')} onClick={()=>{onOpen(record.id);onClose();}}>
      <img src={mediaUrl(record.coverUrl||record.referenceUrl)} alt={record.originalName} loading="lazy"/>
      <span className="history-entry-copy"><strong>{record.filters.style} · {record.originalName}</strong><span>{new Date(record.createdAt).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})} · {record.filters.scene} · {record.filters.season}</span><span>{record.status==='completed'?'全部完成':record.status==='incomplete'?'有图片待补生成':'正在生成'} · {record.completed}/{record.total} 张</span><span>{record.profile.gender==='默认'?'默认人物':record.profile.gender} · {record.profile.age||25}岁{record.profile.height?' · '+record.profile.height+'cm':''}{record.profile.weight?' · '+record.profile.weight+'kg':''}</span>{record.regenerationRequirements&&<span className="history-ideas">本轮调整：{record.regenerationRequirements}</span>}{record.requirements&&<span className="history-ideas">{record.requirements}</span>}</span>
    </button>)}</div>
  </dialog>;
}
