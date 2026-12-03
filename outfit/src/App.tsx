import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, CircleHelp, History, ImagePlus, Leaf, LoaderCircle, ScanLine, ShieldCheck, SlidersHorizontal, Sparkles, WandSparkles, X } from 'lucide-react';
import type { ModelProfile, OutfitFilters, UploadedItem } from './types';
import type { ItemType } from '../shared/options';
import ImageUploader from './components/ImageUploader';
import FilterSelector from './components/FilterSelector';
import GenerateButton from './components/GenerateButton';
import ResultGrid from './components/ResultGrid';
import Inspiration from './components/Inspiration';
import { useOutfitGenerate } from './hooks/useOutfitGenerate';
import PersonalPreferences from './components/PersonalPreferences';
import HistoryPanel from './components/HistoryPanel';
import { mediaUrl } from './utils/api';
import { TREND_RESEARCH_DATE, TREND_SOURCES } from './utils/trendLibrary';

const blankFilters: OutfitFilters = { itemType: '', style: '', scene: '', season: '' };
const examples: Array<{ name: string; src: string; itemType: ItemType }> = [
  { name: '针织上衣', src: '/images/sample-shirt.jpg', itemType: '上衣' },
  { name: '休闲外套', src: '/images/sample-jacket.jpg', itemType: '外套' },
  { name: '黑色肩包', src: '/images/sample-bag.jpg', itemType: '包袋' },
];

function Brand({ small = false }: { small?: boolean }) {
  return <div className={`brand ${small ? 'brand-small' : ''}`}><span className="brand-symbol"><Sparkles size={small ? 16 : 21} strokeWidth={1.8} /></span><span>Outfit<span className="brand-light">Match</span><span className="brand-dot">.</span></span></div>;
}

export default function App() {
  const [uploaded, setUploaded] = useState<UploadedItem | null>(null);
  const [filters, setFilters] = useState<OutfitFilters>(blankFilters);
  const [guideOpen, setGuideOpen] = useState(false);
  const [sampleLoading, setSampleLoading] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState('');
  const [slow, setSlow] = useState(false);
  const [requirements, setRequirements] = useState('');
  const [profile, setProfile] = useState<ModelProfile>({ gender: '默认' });
  const [historyOpen, setHistoryOpen] = useState(false);
  const { loading, record, history, historyLoading, historyError, error, generate, regenerate, retry, reset, openRecord, refreshHistory } = useOutfitGenerate();
  const dialog = useRef<HTMLDialogElement>(null);
  const resultsAnchor = useRef<HTMLDivElement>(null);
  const helpButton = useRef<HTMLButtonElement>(null);
  const ready = Boolean(uploaded && filters.itemType && filters.style && filters.scene && filters.season);
  const selectionCount = Object.values(filters).filter(Boolean).length;
  const profileValid = (profile.age === undefined || (Number.isInteger(profile.age) && profile.age >= 5 && profile.age <= 100))
    && (profile.height === undefined || (profile.height >= 80 && profile.height <= 250))
    && (profile.weight === undefined || (profile.weight >= 15 && profile.weight <= 300));

  useEffect(() => () => { if (uploaded) URL.revokeObjectURL(uploaded.url); }, [uploaded]);
  useEffect(() => {
    if (guideOpen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [guideOpen]);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const timer = window.setTimeout(() => setSlow(true), 45_000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  function uploadItem(item: UploadedItem) {
    setUploaded(item);
    reset();
    setSampleError('');
  }

  async function useExample(example: typeof examples[number]) {
    if (sampleLoading) return;
    setSampleLoading(example.name);
    setSampleError('');
    try {
      const response = await fetch(example.src);
      if (!response.ok) throw new Error('示例图片暂时无法加载，请上传自己的照片。');
      const blob = await response.blob();
      const file = new File([blob], `${example.name}.jpg`, { type: 'image/jpeg' });
      const bitmap = await createImageBitmap(file);
      uploadItem({ file, url: URL.createObjectURL(file), width: bitmap.width, height: bitmap.height });
      bitmap.close();
      setFilters({ ...blankFilters, itemType: example.itemType });
    } catch (reason) { setSampleError(reason instanceof Error ? reason.message : '示例加载失败，请上传自己的照片。'); }
    finally { setSampleLoading(null); }
  }

  function changeFilters(next: OutfitFilters) { setFilters(next); }
  function startGeneration() {
    if (!ready || !uploaded || loading || !profileValid) return;
    void generate({ image: uploaded.file, filters, requirements, profile });
    if (window.innerWidth < 768) window.setTimeout(() => resultsAnchor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  }
  async function restoreRecord(id: string) {
    await openRecord(id);
    resultsAnchor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  useEffect(() => {
    if (!record) return;
    setFilters(record.filters); setRequirements(record.requirements); setProfile(record.profile);
    let cancelled = false; let objectUrl = '';
    void (async () => {
      const response = await fetch(mediaUrl(record.referenceUrl));
      if (!response.ok) return;
      const blob = await response.blob(); const bitmap = await createImageBitmap(blob);
      if (cancelled) { bitmap.close(); return; }
      objectUrl = URL.createObjectURL(blob);
      setUploaded({ file: new File([blob], record.originalName, {type: blob.type}), url: objectUrl, width: bitmap.width, height: bitmap.height });
      bitmap.close();
    })().catch(() => {});
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [record?.id]);

  return <>
    <a className="skip-link" href="#workspace">跳到穿搭工作台</a>
    <header className="site-header"><div className="header-inner"><a href="/" className="brand-link" aria-label="OutfitMatch 首页"><Brand /></a><div className="header-right"><span className="header-tagline">上传一件单品，生成你的专属穿搭搭配图</span><span className="nav-divider" /><button className="guide-button history-trigger" onClick={() => { setHistoryOpen(true); void refreshHistory(); }}><History size={16} /><span>历史记录</span></button><button ref={helpButton} className="guide-button" onClick={() => setGuideOpen(true)}><CircleHelp size={16} /><span>使用指南</span></button><span className="beta-badge">BETA</span></div></div></header>
    <main>
      <section className="hero"><div className="hero-copy"><div className="hero-eyebrow"><span className="tiny-sparkle"><Sparkles size={13} /></span>你的 AI 私人搭配师<span className="eyebrow-dash" /><span className="hero-english">A NEW WAY TO GET DRESSED</span></div><h1>你的单品，<span>新的灵感。</span><span className="headline-star">✳</span></h1><p>不必买更多，也能穿得不一样。上传一件衣服，发现属于你的 4 种穿搭可能。</p></div><div className="hero-stamp"><span className="stamp-label">ONE PIECE.</span><span className="stamp-main">Endless<br />possibilities<span>↗</span></span></div></section>
      <div className="workspace" id="workspace"><aside className="control-column">
        <div className="control-panel"><div className="panel-heading"><span className="step-number">01</span><div><h2>从一件单品开始</h2><p>把它交给我们，搭配留给灵感。</p></div>{uploaded && <span className="complete-check"><Check size={15} /></span>}</div>
          <fieldset disabled={loading} className="upload-fieldset"><ImageUploader uploaded={uploaded} onUpload={uploadItem} /></fieldset>
          {!uploaded && <div className="sample-section"><span className="sample-label">还没想好？试试这些单品 <ChevronRight size={12} /></span><div className="sample-list">{examples.map(example => <button key={example.name} className="sample-button" onClick={() => void useExample(example)} disabled={Boolean(sampleLoading)}><span className="sample-image"><img src={example.src} alt={example.name} />{sampleLoading === example.name && <span className="sample-spinner"><LoaderCircle size={18} className="spin" /></span>}</span><span>{example.name}</span><ArrowRight size={11} /></button>)}</div>{sampleError && <p className="field-error">{sampleError}</p>}</div>}
          {uploaded ? <div className="filters-wrap"><div className="panel-heading filter-heading"><span className="step-number">02</span><div><h2>今天，想怎么穿？</h2><p>告诉我们你的偏好，搭配更合心意。</p></div></div><FilterSelector filters={filters} onChange={changeFilters} disabled={loading} /></div> : <div className="filters-preview"><span className="preview-icon"><SlidersHorizontal size={17} strokeWidth={1.6} /></span><div><strong>一点偏好，让搭配更懂你</strong><p>上传后，选择风格、场景和季节</p></div><span className="lock-step">02</span></div>}
          <PersonalPreferences requirements={requirements} onRequirements={setRequirements} profile={profile} onProfile={setProfile} disabled={loading} />
          {!profileValid && <p className="field-error">请检查年龄（5–100）、身高（80–250 cm）与体重（15–300 kg）。</p>}
          <p className="generation-volume">4 个造型方向 × 每组 3 张配色图 = 12 张真实图片<br /><span>四套主图优先，完成一张就展示一张。</span></p>
          <GenerateButton disabled={!ready || !profileValid} loading={loading} onClick={startGeneration} again={Boolean(record)} />
          <p className={`generate-hint ${ready ? 'is-ready' : ''}`}>{loading ? <><ScanLine size={12} /> {slow ? '生成时间较长，请稍候…' : '正在为你认真打磨每一套造型'}</> : uploaded ? ready ? <><Check size={12} /> 准备好了，一起发现新的穿搭</> : `再选 ${4 - selectionCount} 项偏好，就可以开始了` : '先上传一件单品，开启穿搭灵感'}</p>
        </div>
        <div className="privacy-note"><ShieldCheck size={15} strokeWidth={1.5} /><p>照片与结果保存在本机历史<span>生成时会发送至你配置的图片服务</span></p></div>
      </aside>
      <div className="inspiration-column" ref={resultsAnchor}>
        {loading || record || error ? <ResultGrid record={record} loading={loading} hasUploadedItem={Boolean(uploaded)} error={error} onRetry={id => void retry(id)} onRegenerate={ideas => void regenerate(ideas)} /> : <><div className="inspiration-heading"><div><span className="eyebrow">A LITTLE INSPIRATION</span><h2>好穿搭，从你喜欢的开始。</h2></div><span className="curated-badge"><span /> 日常灵感集</span></div><Inspiration /></>}
      </div></div>
      <section className="how-strip" aria-label="使用步骤"><div className="how-intro"><span>LESS GUESSWORK.<br /><strong>MORE YOU.</strong></span></div><div className="how-item"><span className="how-icon"><ImagePlus size={19} strokeWidth={1.5} /></span><div><h3>上传一件单品</h3><p>心爱的旧衣，也有新的可能</p></div><span className="how-index">01</span></div><div className="how-item"><span className="how-icon"><SlidersHorizontal size={19} strokeWidth={1.5} /></span><div><h3>选一点你的偏好</h3><p>不同场合，都有自己的样子</p></div><span className="how-index">02</span></div><div className="how-item"><span className="how-icon"><WandSparkles size={19} strokeWidth={1.5} /></span><div><h3>收获四套新搭配</h3><p>看得见的灵感，穿得出的日常</p></div><span className="how-index">03</span></div></section>
    </main>
    <section className="trend-sources"><details><summary>配色灵感与资料来源 · 更新于 {TREND_RESEARCH_DATE}</summary><p>参考近期时尚编辑报道与青年穿搭趋势，整理为配色和轮廓策略；用户想法优先。资料库为本次人工整理，并非模型训练或实时抓取。</p><div>{TREND_SOURCES.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a>)}</div></details></section>
    <HistoryPanel open={historyOpen} records={history} loading={historyLoading} error={historyError} currentId={record?.id} onClose={() => setHistoryOpen(false)} onOpen={id => void restoreRecord(id)} onRefresh={() => void refreshHistory()} />
    <footer className="site-footer"><Brand small /><span>让每一件喜欢的衣服，都有更多可能。</span><span className="footer-note"><Leaf size={12} /> 少一点闲置，多一点灵感</span></footer>
    <dialog ref={dialog} className="guide-dialog" onCancel={() => setGuideOpen(false)} onClick={event => { if (event.target === dialog.current) setGuideOpen(false); }} onClose={() => { setGuideOpen(false); helpButton.current?.focus(); }}><div className="guide-content"><button className="dialog-close" onClick={() => setGuideOpen(false)} aria-label="关闭使用指南"><X size={20} /></button><div className="guide-illustration"><Sparkles size={28} strokeWidth={1.5} /></div><span className="eyebrow">A LITTLE HELP</span><h2>三步，遇见新穿搭。</h2><ol><li><strong>拍下你的核心单品</strong><p>选一张清晰的照片，让颜色、版型和细节完整可见。支持 JPG、PNG 和 WEBP，大小不超过 10 MB。</p></li><li><strong>告诉我们今天的安排</strong><p>选择单品类型、穿搭风格、使用场景和季节。每一项都会帮助我们理解你的搭配需求。</p></li><li><strong>等待四组穿搭灵感</strong><p>为同一件单品生成四组全身造型，每组包含主配色和两张新配色，图片下方箭头可切换。已生成图片逐张保存，可从历史查看；失败项可单独补生成。</p></li></ol><p className="guide-footnote">生成图片需要一点时间；AI 可能无法完全还原服装细节，穿搭效果仅供灵感参考。</p><button className="guide-start" onClick={() => { setGuideOpen(false); document.getElementById('workspace')?.scrollIntoView({ behavior: 'smooth' }); }}>开始我的搭配 <ArrowRight size={16} /></button></div></dialog>
  </>;
}
