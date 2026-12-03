import type { Palette } from '../types';
// Curated editorial references, not model training or a live trend feed.
export const TREND_RESEARCH_DATE = '2026-11-16';
export const TREND_SOURCES = [
  { title: 'Vogue · 2026 秋冬色彩', url: 'https://www.vogue.com/article/fall-2026-color-trends' },
  { title: 'Who What Wear · 2026 冬季配色', url: 'https://www.whowhatwear.com/fashion/fashion-colour-combinations-winter-2026' },
  { title: 'Who What Wear · 2026 街头配色', url: 'https://www.whowhatwear.com/fashion/trends/london-fashion-colour-combinations-2026' },
  { title: 'Who What Wear · 2026 配色组合', url: 'https://www.whowhatwear.com/fashion/fashion-colour-combinations-2026' },
  { title: 'Depop · 2026 青年风格报告', url: 'https://downloads.ctfassets.net/itoh30v6uh9a/59FRCWfgu0u6Rn7EBTy2qQ/4319ad5f24ae3d95386e406eb9d4adc1/2026_Depop_Trends_Report_19.12.pdf' },
  { title: 'British Vogue · 2026 撞色组合', url: 'https://www.vogue.co.uk/article/2026-colour-combinations' },
];
export const PALETTES: Palette[] = [
  { id:'sky-cocoa',name:'天蓝 × 可可棕',colors:['天蓝色','巧克力棕','乳白色'],hex:['#9FCDE0','#50352E','#F4EEE2'],note:'冷暖对照，浅蓝负责提亮，棕色压住重心。' },
  { id:'mint-grey',name:'薄荷 × 岩灰',colors:['薄荷绿','岩石灰','银灰色'],hex:['#AFD2BD','#646A70','#C3C9CE'],note:'粉彩与都市灰相遇，用材质区分层次。' },
  { id:'clay-charcoal',name:'陶土棕 × 石墨灰',colors:['柔和陶土棕','石墨灰','燕麦白'],hex:['#A96650','#57565A','#E8E0D3'],note:'以暖棕灰为主，用低饱和陶土色在配饰或内搭中呼应。' },
  { id:'pink-taupe',name:'灰玫瑰 × 灰褐',colors:['灰调玫瑰粉','柔和灰褐色','深咖啡色'],hex:['#C19BA0','#9C8B80','#51443D'],note:'同为低饱和暖灰调，用配饰呼应玫瑰色细节。' },
  { id:'cobalt-cocoa',name:'灰调蓝 × 巧克力',colors:['灰调蓝色','巧克力棕','暖米白'],hex:['#7187B5','#50352E','#F0E8D7'],note:'低饱和蓝与深棕形成柔和冷暖对比，暖米白留出呼吸感。' },
  { id:'butter-olive',name:'奶油黄 × 橄榄',colors:['奶油黄','橄榄绿','深棕色'],hex:['#EEE39B','#6F7547','#543C30'],note:'轻盈黄调遇到自然绿，用深色鞋包收束。' },
  { id:'aqua-plum',name:'灰调水蓝 × 梅子棕',colors:['灰调水蓝色','柔和梅子棕','石灰白'],hex:['#9ABCC0','#715D69','#E8E8DC'],note:'灰调水蓝与柔和梅子棕以明度差形成细腻层次。' },
  { id:'berry-rose',name:'烟熏莓果 × 灰玫瑰',colors:['低饱和莓果色','灰调玫瑰粉','炭灰色'],hex:['#845262','#C9A2A5','#48464B'],note:'同一红紫色系控制饱和度，以炭灰压住甜度。' },
  { id:'teal-caramel',name:'灰调蓝绿 × 焦糖棕',colors:['灰调蓝绿色','柔和焦糖棕','暖灰白'],hex:['#5E8582','#A47755','#E7E0D6'],note:'蓝绿与暖棕以低饱和材质呼应，过渡柔和不突兀。' },
  { id:'butter-cocoa',name:'奶油黄 × 可可棕',colors:['柔和奶油黄','可可棕','暖白色'],hex:['#E8D997','#6A4D40','#F1EBDD'],note:'柔和暖黄与可可棕形成细腻明度层次，以袜子或内搭小面积呼应。' },
  { id:'burgundy-blue',name:'酒红 × 冰蓝',colors:['酒红色','冰蓝色','烟灰色'],hex:['#702E41','#BCD9E6','#747780'],note:'沉稳酒红与清透蓝色形成年轻的明暗对比。' },
  { id:'ecru-cognac',name:'奶白 × 天蓝 × 干邑',colors:['奶白色','晴空蓝','干邑棕'],hex:['#EDE8D8','#91BBD5','#9C613E'],note:'三色分主次，明亮但不单薄。' },
  { id:'purple-grey',name:'皇家紫 × 雾灰',colors:['皇家紫','浅雾灰','奶白色'],hex:['#755299','#B4B5BE','#F1ECDF'],note:'让紫色成为造型主角，灰白提供呼吸感。' },
  { id:'peach-navy',name:'蜜桃 × 海军蓝',colors:['柔和蜜桃色','深海军蓝','暖灰白'],hex:['#E5A98E','#293B55','#E8E2D8'],note:'暖亮桃色与深蓝形成易穿的冷暖对比。' },
  { id:'jade-sage',name:'灰调玉绿 × 鼠尾草',colors:['柔和玉绿色','鼠尾草灰绿','奶白色'],hex:['#638B79','#A7B3A0','#F0EBDD'],note:'相邻绿调以深浅变化呈现，奶白提供留白。' },
  { id:'orange-indigo',name:'杏橘 × 靛蓝',colors:['杏橘色','靛蓝色','燕麦白'],hex:['#DA9263','#354E78','#E4D9C5'],note:'暖橘与水洗蓝互补，控制饱和度避免刺眼。' },
];
export type GarmentTone = 'neutral' | 'warm' | 'cool' | 'red' | 'green' | 'blue' | 'purple';
const paletteOrders: Record<GarmentTone, number[]> = {
  neutral: [0,5,7,14,1,4,10,13,2,6,9,12,3,8,11,15],
  warm: [0,2,5,8,9,10,12,13,15,3,6,7,1,4,11,14],
  cool: [1,4,6,8,10,11,12,13,0,2,3,9,5,7,14,15],
  red: [0,2,3,4,6,8,9,10,11,12,13,15,1],
  green: [0,1,2,4,6,8,9,10,12,13,15,5,14],
  blue: [0,1,2,3,4,6,7,9,10,11,12,13,8],
  purple: [0,2,3,4,6,7,8,9,10,11,12,13,1,5,14,15],
};
function seedOffset(seed: string, length: number) {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % length;
}
export function paletteFor(group: number, variant: number, tone: GarmentTone = 'neutral', seed = ''): Palette {
  const order = paletteOrders[tone];
  return PALETTES[order[(seedOffset(seed + tone, order.length) + group * 3 + variant) % order.length]];
}
