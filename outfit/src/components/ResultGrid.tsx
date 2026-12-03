import { useEffect, useState } from 'react';
import { Aperture,ArrowRight,RefreshCw,Sparkles } from 'lucide-react';
import type { GenerationRecord } from '../types';
import OutfitResultCard from './OutfitResultCard';
type Props={record:GenerationRecord|null;loading:boolean;hasUploadedItem:boolean;error:string;onRetry:(id?:string)=>void;onRegenerate:(requirements:string)=>void};
function SkeletonCard(){return <article className="result-card skeleton-card" aria-label="正在准备穿搭任务"><div className="skeleton-image"><div className="skeleton-glow"/><div className="skeleton-mark"><Sparkles size={17}/><span>正在准备这一套</span></div></div><div className="skeleton-copy"><div className="skeleton-line line-title"/><div className="skeleton-line line-text"/></div></article>;}
export default function ResultGrid({record,loading,hasUploadedItem,error,onRetry,onRegenerate}:Props){
  const [adjustments,setAdjustments]=useState('');
  useEffect(()=>setAdjustments(''),[record?.id]);
  const variantsPerGroup=record?.groups[0]?.variants.length||3;
  const primaryCount=record?.groups.filter(group=>group.variants[0].status==='succeeded').length||0;
  return <section className="result-section" id="outfit-results" aria-live="polite">
    <div className="section-header"><div><span className="eyebrow">YOUR PERSONAL LOOKBOOK</span><h2>{record?'你的四种穿搭可能':loading?'灵感正在成形':'灵感，一件一件来'}</h2><p className="section-subtitle">{record?'四个造型方向，每组 '+variantsPerGroup+' 种配色。点击图片下方箭头切换。':hasUploadedItem?'选好风格和日常，再加入你的具体想法。':'上传一件单品，发现新的穿法。'}</p></div>{record&&<span className="result-count"><span/>{record.completed}/{record.total} 张</span>}</div>
    {error&&<div className="alert-error" role="alert"><span className="error-mark">!</span><div><strong>连接或请求需要留意</strong><p>{error}</p></div></div>}
    {record&&<div className="generation-progress"><div><span className={loading?'loading-spinner':'progress-complete'}/><strong>{record.status==='queued'?'已保存任务，正在排队':loading?'正在逐张生成并保存':record.status==='completed'?record.total+' 张穿搭图全部保存':'本轮完成，有图片需要补生成'}</strong><span className="progress-primary">主图 {primaryCount}/4</span></div><progress value={record.completed} max={record.total}/><p>{loading?'可以刷新或关闭此页面；本地服务保持运行即可继续生成。':'结果已保存在本机，可随时从历史记录打开。'}{record.failed>0?' 有 '+record.failed+' 张未成功。':''}</p>{record.failed>0&&!loading&&<button className="small-outline-button" onClick={()=>onRetry()}><RefreshCw size={13}/>补齐失败的 {record.failed} 张</button>}{record.requirements&&<p className="record-requirements">本次想法：{record.requirements}</p>}{record.regenerationRequirements&&<p className="record-requirements">本轮调整：{record.regenerationRequirements}</p>}</div>}
    {record&&<form className="regenerate-panel" onSubmit={event=>{event.preventDefault();if(!loading)onRegenerate(adjustments);}}>
      <div><label htmlFor="regeneration-requirements"><RefreshCw size={15}/> 想再调整一下？</label><span>沿用这件单品和人物设置，上一轮留在历史里</span></div>
      <textarea id="regeneration-requirements" value={adjustments} onChange={event=>setAdjustments(event.target.value)} maxLength={1200} disabled={loading} placeholder="例如：背景改成复古唱片店，人物更自信一些，保留摇滚感，增加酒红和深蓝配色。" rows={3}/>
      <div className="regenerate-actions"><span>{adjustments.length}/1200 · 重新生成 4 组 × 3 张</span><button className="small-outline-button" type="submit" disabled={loading}><RefreshCw size={14}/>{loading?'这一轮正在生成…':'按新要求重新生成'}</button></div>
    </form>}
    {record?<div className="results-grid">{record.groups.map((group,index)=><OutfitResultCard key={record.id+group.id} group={group} index={index} busy={loading} onRetry={onRetry}/>)}</div>:loading?<div className="results-grid">{[0,1,2,3].map(index=><SkeletonCard key={index}/>)}</div>:<div className="empty-results"><div className="empty-art"><div className="empty-orbit"/><div className="empty-center"><Aperture size={24}/></div></div><div className="empty-caption"><span>一件单品 · 四种风格 · 十二种可能</span><ArrowRight size={15}/></div></div>}
  </section>;
}
