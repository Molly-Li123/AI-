import { useState } from 'react';
import { ArrowDownToLine,Check,ChevronLeft,ChevronRight,ImageOff,LoaderCircle,RefreshCw,Sparkles } from 'lucide-react';
import type { OutfitGroup } from '../types';
import { mediaUrl } from '../utils/api';
type Props={group:OutfitGroup;index:number;busy:boolean;onRetry:(id:string)=>void};
export default function OutfitResultCard({group,index,busy,onRetry}:Props){
  const [selected,setSelected]=useState(0);
  const [reload,setReload]=useState(0);
  const [imageState,setImageState]=useState<{key:string;loaded:boolean;failed:boolean}>({key:'',loaded:false,failed:false});
  const [downloading,setDownloading]=useState(false);
  const [downloadError,setDownloadError]=useState('');
  const result=group.variants[selected];
  const imageUrl=mediaUrl(result.imageUrl);
  const imageKey=imageUrl+(reload?'?reload='+reload:'');
  const currentImageState=imageState.key===imageKey?imageState:null;
  const failed=Boolean(currentImageState?.failed);
  const imageLoaded=Boolean(currentImageState?.loaded);
  const showImage=Boolean(imageUrl&&!failed);
  function selectColor(index:number){setSelected(index);setReload(0);setDownloadError('');}
  async function download(){
    if(!imageUrl||failed||downloading)return;
    setDownloading(true);setDownloadError('');let objectUrl:string|null=null;
    try{
      const response=await fetch(imageUrl);if(!response.ok)throw new Error('download failed');
      const blob=await response.blob();objectUrl=URL.createObjectURL(blob);
      const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download='outfitmatch-look-'+(index+1)+'-color-'+(selected+1)+'.'+(blob.type.includes('webp')?'webp':'png');anchor.click();
    }catch{setDownloadError('暂时无法下载，请稍候重试。');}
    finally{if(objectUrl)window.setTimeout(()=>URL.revokeObjectURL(objectUrl!),1000);setDownloading(false);}
  }
  return <article className="result-card" style={{animationDelay:index*90+'ms'}} aria-label={'造型 '+(index+1)+' '+group.direction}>
    <div className="result-visual">
      {showImage?<><img key={imageKey} src={imageKey} alt={group.title+' · '+(result.palette?.name||'原配色')+'全身穿搭效果图'} decoding="async" loading="eager" fetchPriority={selected===0?'high':'auto'} className={imageLoaded?'image-ready':'image-pending'} onLoad={()=>setImageState({key:imageKey,loaded:true,failed:false})} onError={()=>setImageState({key:imageKey,loaded:false,failed:true})}/>{!imageLoaded&&<div className="image-loading" role="status"><LoaderCircle size={19} className="spin"/><span>正在载入已保存的图片…</span></div>}</>
      :<div className={'image-fallback '+(['pending','generating'].includes(result.status)?'image-working':'')}>
        {result.status==='failed'||failed?<ImageOff size={25}/>:<Sparkles size={27}/>}
        <strong>{failed?'图片加载失败':result.status==='failed'?'这一张需要补生成':result.status==='generating'?'正在生成这套配色':'这套配色正在排队'}</strong>
        <p>{failed?'图片已保存在本机，可重新载入。':result.error||'主图优先生成，同组主图完成后立即生成另外两种配色。'}</p>
        {result.status==='generating'&&<LoaderCircle size={20} className="spin"/>}
        {failed&&<button className="small-outline-button" onClick={()=>setReload(value=>value+1)}>重新载入图片</button>}
        {result.status==='failed'&&<button className="small-outline-button" disabled={busy} onClick={()=>onRetry(result.id)}><RefreshCw size={13}/>只补这一张</button>}
      </div>}
    </div>
    <div className="color-navigation" aria-label={'造型 '+(index+1)+' 配色切换'}>
      <button aria-label={'造型 '+(index+1)+' 上一配色'} onClick={()=>selectColor((selected+group.variants.length-1)%group.variants.length)}><ChevronLeft size={18}/></button>
      <div><span>{selected===0?'主配色':'配色变体 '+selected}<em>{selected+1} / {group.variants.length}</em></span><strong>{result.palette?.name}</strong></div>
      <button aria-label={'造型 '+(index+1)+' 下一配色'} onClick={()=>selectColor((selected+1)%group.variants.length)}><ChevronRight size={18}/></button>
    </div>
    <div className="variant-dots">{group.variants.map((variant,dot)=><button key={variant.id} className={dot===selected?'selected':''} aria-label={'造型 '+(index+1)+' 配色 '+(dot+1)+' '+variant.palette?.name} aria-pressed={dot===selected} onClick={()=>selectColor(dot)}><span style={{background:variant.palette?.hex[0]||'#aaa'}}/>{variant.status==='succeeded'?<Check size={10}/>:variant.status==='failed'?<span className="dot-failed">!</span>:variant.status==='generating'?<LoaderCircle size={10} className="spin"/>:<span className="dot-pending"/>}</button>)}</div>
    <div className="result-copy">
      <div className="result-title-row"><div className="result-overline"><Sparkles size={12}/><span>造型 {String(index+1).padStart(2,'0')}</span><span className="direction-label">{group.direction}</span></div><div className="result-actions"><span className="result-style">{result.style}</span>{imageUrl&&<button onClick={()=>void download()} disabled={downloading} aria-label="下载穿搭图片">{downloading?<LoaderCircle size={15} className="spin"/>:<ArrowDownToLine size={15}/>}</button>}</div></div>
      {downloadError&&<p className="field-error" role="alert">{downloadError}</p>}
      <h3>{group.title}</h3><p className="result-description">{result.description}</p>
      {result.background&&<p className="result-background">场景氛围 · {result.background.split('；')[0]}</p>}
      {result.hairstyle&&<p className="result-background">发型搭配 · {result.hairstyle}</p>}
      {result.material&&<p className="result-background">材质重点 · {result.material}</p>}
      <div className="palette-swatches">{result.palette?.colors.map((color,colorIndex)=><span key={color}><i style={{background:result.palette?.hex[colorIndex]}}/>{color}</span>)}</div>
      <div className="item-list" aria-label="搭配单品">{result.items.map((item,itemIndex)=><span key={itemIndex}><Check size={12}/>{item}</span>)}</div>
      <div className="result-tags"><span>{result.scene}</span><span>{result.season}</span><span>{result.profile?.gender==='默认'?'默认人物':result.profile?.gender} · {result.profile?.age||25}岁</span></div>
    </div>
  </article>;
}
