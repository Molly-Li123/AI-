import { ArrowRight, LoaderCircle, Sparkles } from 'lucide-react';

export default function GenerateButton({ disabled, loading, onClick, again }: { disabled: boolean; loading: boolean; onClick: () => void; again: boolean }) {
  return <button type="button" className="generate-button" disabled={disabled || loading} onClick={onClick}>
    {loading ? <LoaderCircle size={17} className="spin" /> : <Sparkles size={17} />}
    <span>{loading ? '正在生成搭配图…' : again ? '再生成 4 套穿搭' : '生成穿搭推荐'}</span>
    {!loading && <ArrowRight size={17} />}
  </button>;
}
