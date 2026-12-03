import { ArrowUpRight, Shirt, Sparkles } from 'lucide-react';

export default function Inspiration() {
  return <div className="inspiration">
    <div className="inspiration-label"><span>THE EVERYDAY EDIT</span><span>穿搭灵感参考 <ArrowUpRight size={13} /></span></div>
    <div className="inspiration-grid">
      <article className="inspiration-card"><div className="inspiration-photo"><img src="/images/inspiration-neutral.jpg" alt="时尚街拍灵感：自然随性的城市穿搭" /></div><div className="inspiration-info"><span>01 / LESS, BUT BETTER</span><h3>简单一点，也很出彩。</h3><p>日常单品，也藏着新的搭配方式</p></div></article>
      <article className="inspiration-card"><div className="inspiration-photo"><img src="/images/inspiration-city.jpg" alt="时尚街拍灵感：明亮色彩的松弛造型" /></div><div className="inspiration-info"><span>02 / MAKE IT YOURS</span><h3>每一种风格，都可以是你。</h3><p>跟着心情穿，不必被风格定义</p></div></article>
    </div>
    <div className="inspiration-note"><div className="note-icon"><Shirt size={18} strokeWidth={1.5} /></div><p><strong>让已有的单品，穿出新鲜感。</strong><span>上传照片后，为你生成 4 套完整造型。以上为街拍灵感参考。</span></p><Sparkles className="note-sparkle" size={20} strokeWidth={1.4} /></div>
  </div>;
}
