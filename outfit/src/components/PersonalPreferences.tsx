import type { ModelProfile } from '../types';
type Props = { requirements:string; onRequirements:(value:string)=>void; profile:ModelProfile; onProfile:(value:ModelProfile)=>void; disabled:boolean };
export default function PersonalPreferences({requirements,onRequirements,profile,onProfile,disabled}:Props){
  const numeric=(key:'age'|'height'|'weight',value:string)=>onProfile({...profile,[key]:value===''?undefined:Number(value)});
  return <fieldset className="personal-preferences" disabled={disabled}>
    <div className="preference-heading"><span className="step-number">03</span><div><h2>按你的样子，穿你的想法</h2><p>选填 · 有具体要求，就让它优先。</p></div></div>
    <label className="requirements-label" htmlFor="outfit-ideas">我的穿搭想法<span>{requirements.length}/1200</span></label>
    <textarea id="outfit-ideas" value={requirements} maxLength={1200} onChange={event=>onRequirements(event.target.value)} placeholder="例如：想要利落又有个性，喜欢蓝色，不穿高跟鞋；周末看展，保留裙子的层次。" rows={4}/>
    <div className="profile-fields">
      <label>人物性别<select value={profile.gender} onChange={event=>onProfile({...profile,gender:event.target.value as ModelProfile['gender']})}><option value="默认">默认</option><option value="女">女</option><option value="男">男</option></select></label>
      <label>年龄 · 岁<input type="number" min={5} max={100} step={1} placeholder="默认 25" value={profile.age??''} onChange={event=>numeric('age',event.target.value)}/></label>
      <label>身高 · cm<input type="number" min={80} max={250} placeholder="可不填" value={profile.height??''} onChange={event=>numeric('height',event.target.value)}/></label>
      <label>体重 · kg<input type="number" min={15} max={300} step={0.5} placeholder="可不填" value={profile.weight??''} onChange={event=>numeric('weight',event.target.value)}/></label>
    </div><p className="preference-footnote">未填写采用默认成年模特；填写后参考身材比例。脸部、发型与妆容随造型调整，AI 体型效果仅作视觉参考。</p>
  </fieldset>;
}
