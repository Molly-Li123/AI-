import assert from 'node:assert/strict';
import test from 'node:test';
import { ITEM_TYPES, SCENES, SEASONS, STYLES } from '../shared/options';
import { buildImagePrompt, buildOutfitStrategies, buildOutfitGroups } from '../src/utils/promptBuilder';
import { PALETTES, paletteFor } from '../src/utils/trendLibrary';

test('creates four genuinely distinct outfit directions that preserve each requested filter', () => {
  const filters = { itemType: '外套' as const, style: '法式松弛' as const, scene: '周末出游' as const, season: '春秋' as const };
  const strategies = buildOutfitStrategies(filters);
  assert.equal(strategies.length, 4);
  assert.equal(new Set(strategies.map(strategy => strategy.description)).size, 4);
  for (const strategy of strategies) {
    const prompt = buildImagePrompt(filters, strategy);
    assert.match(prompt, /核心单品必须像素级忠实于参考/);
    assert.match(prompt, /法式松弛/);
    assert.match(prompt, /周末出游/);
    assert.match(prompt, /春秋/);
    assert.match(prompt, /只输出一张独立的竖幅摄影图/);
    assert.ok(strategy.items[0]?.includes('外套'));
  }
});

test('does not add a second piece of the uploaded item category', () => {
  const shoes = buildOutfitStrategies({ itemType: '鞋子', style: '极简通勤', scene: '上班', season: '春秋' });
  assert.ok(shoes.every(outfit => !outfit.items.slice(1).some(item => /鞋/.test(item))));
  const bags = buildOutfitStrategies({ itemType: '包袋', style: '极简通勤', scene: '上班', season: '春秋' });
  assert.ok(bags.every(outfit => !outfit.items.slice(1).some(item => /包/.test(item))));
  const trousers = buildOutfitStrategies({ itemType: '裤子', style: '极简通勤', scene: '上班', season: '春秋' });
  assert.ok(trousers.every(outfit => !outfit.items.slice(1).some(item => /直筒西裤|牛仔裤|百褶中长裙|工装长裤/.test(item))));
  assert.ok(trousers.every(outfit => outfit.items.some(item => /衬衫|上衣|开衫|Polo/.test(item))));
});

test('builds season-appropriate layers for autumn and winter without duplicating a coat', () => {
  const winter = buildOutfitStrategies({ itemType: '裤子', style: '极简通勤', scene: '上班', season: '秋冬' });
  assert.ok(winter.every(outfit => outfit.items.some(item => /羊毛|绗缝|防风|防泼水/.test(item))));
  const outerwear = buildOutfitStrategies({ itemType: '外套', style: '极简通勤', scene: '上班', season: '秋冬' });
  assert.ok(outerwear.every(outfit => !outfit.items.some(item => /大衣|防风外套|绗缝夹克/.test(item))));
  assert.ok(outerwear.every(outfit => outfit.items.some(item => /衬衫|上衣|开衫|Polo/.test(item))));
});

test('uses the selected style to change the accompanying garments, not just the title', () => {
  const base = { itemType: '上衣' as const, scene: '周末出游' as const, season: '春夏' as const };
  const minimal = buildOutfitStrategies({ ...base, style: '极简通勤' });
  const outdoor = buildOutfitStrategies({ ...base, style: '轻户外' });
  assert.notDeepEqual(minimal.map(look => look.items), outdoor.map(look => look.items));
});

test('filter catalogs contain all options provided in the product brief', () => {
  assert.equal(ITEM_TYPES.length, 6);
  assert.equal(STYLES.length, 8);
  assert.equal(SCENES.length, 7);
  assert.equal(SEASONS.length, 3);
});

test('background direction follows user taste, season, scene and harmonious palette rules',()=>{
  const filters={itemType:'上衣' as const,style:'街头休闲' as const,scene:'聚会' as const,season:'秋冬' as const};
  const groups=buildOutfitGroups(filters,'old school 摇滚金属风，背景希望是唱片店');
  assert.equal(new Set(groups.map(group=>group.variants[0].background)).size,4);
  for(const group of groups){
    assert.equal(new Set(group.variants.map(variant=>variant.background)).size,1);
    for(const variant of group.variants){
      const prompt=buildImagePrompt(filters,variant);
      for(const term of ['唱片店','聚会','秋冬','接触阴影','透视','自然肤色','自信且亲和','低饱和呼应色','同组其余图片'])assert.ok(prompt.includes(term),term);
    }
  }
});

test('orders practical basics first, then structured and artistic outfits with varied fabrics',()=>{
  const filters={itemType:'上衣' as const,style:'法式松弛' as const,scene:'周末出游' as const,season:'春秋' as const};
  const groups=buildOutfitGroups(filters,'', {gender:'女'});
  assert.deepEqual(groups.map(group=>group.direction),['基础耐穿感','设计层次感','艺术柔和感','创意混搭感']);
  const prompts=groups.map(group=>buildImagePrompt(filters,group.variants[0]));
  assert.match(prompts[0],/容易直接照穿|最基础、经典、耐穿/);
  assert.ok(prompts.every(prompt=>prompt.includes('本组材质与设计重点')));
  assert.ok(new Set(groups.map(group=>group.variants[0].hairstyle)).size===4);
  assert.ok(groups.every(group=>group.variants.every(variant=>variant.hairstyle===group.variants[0].hairstyle)));
  assert.match(groups[0].variants[0].hairstyle!,/自然顺直|自然直发|低马尾/);
  assert.ok(new Set(groups.map(group=>group.variants[0].items.slice(1).join('|'))).size===4);
});

test('keeps style-appropriate hairstyles and rejects loud red-green color blocking',()=>{
  for(const itemType of ['外套','裙子','鞋子'] as const){
    const groups=buildOutfitGroups({itemType,style:'轻户外',scene:'旅行',season:'秋冬'},'',{gender:'女'});
    assert.ok(groups.every(group=>/马尾|短发|辫子/.test(group.variants[0].hairstyle!)));
  }
  for(const itemType of ['上衣','裤子','包袋'] as const){
    const groups=buildOutfitGroups({itemType,style:'极简通勤',scene:'上班',season:'春秋'},'',{gender:'男'});
    assert.ok(groups.every(group=>group.variants[0].hairstyle?.includes('短发')));
  }
  const groups=buildOutfitGroups({itemType:'裙子',style:'温柔约会',scene:'约会',season:'春夏'});
  for(const variant of groups.flatMap(group=>group.variants)){
    const prompt=buildImagePrompt({itemType:'裙子',style:'温柔约会',scene:'约会',season:'春夏'},variant);
    assert.match(prompt,/不.*鲜红和鲜绿相撞/);
    assert.match(prompt,/约70%.*约20%.*约10%/);
  }
});

test('varies lower silhouettes across styles, avoids skinny pants and includes expressive sportswear',()=>{
  for(const style of STYLES){
    const looks=buildOutfitStrategies({itemType:'上衣',style,scene:'周末出游',season:'春夏'},'',{gender:'女'});
    const lower=looks.map(look=>look.items.find(item=>/裤|裙|短裤/.test(item))||'');
    assert.equal(lower.length,4);
    assert.ok(new Set(lower).size>=3,style+': '+lower.join(' / '));
    assert.ok(!lower.some(item=>/小脚|紧身小腿口|束脚/.test(item)),style);
    assert.ok(lower.some(item=>/裙/.test(item)),style);
  }
  const sports=buildOutfitStrategies({itemType:'上衣',style:'机能运动',scene:'周末出游',season:'春夏'},'',{gender:'女'});
  assert.ok(sports[1].items.some(item=>/网球运动裙裤/.test(item)));
  assert.ok(sports[2].items.some(item=>/瑜伽裤/.test(item)));
  assert.ok(sports.every(look=>look.items.some(item=>/运动袜/.test(item))));
  const prompt=buildImagePrompt({itemType:'上衣',style:'街头休闲',scene:'周末出游',season:'春夏'},buildOutfitStrategies({itemType:'上衣',style:'街头休闲',scene:'周末出游',season:'春夏'})[0]);
  assert.match(prompt,/严禁小脚裤.*束脚裤/);
  const winterSport=buildOutfitStrategies({itemType:'上衣',style:'机能运动',scene:'周末出游',season:'秋冬'},'',{gender:'女'});
  assert.ok(winterSport.some(look=>look.items.some(item=>/运动裙裤/.test(item))));
  assert.ok(winterSport.some(look=>look.items.some(item=>/短裤搭配不透肤保暖打底袜/.test(item))));
  assert.ok(winterSport.some(look=>look.items.some(item=>/运动裙裤.*保暖打底袜/.test(item))));
});

test('palette selection uses garment color family and rotates across new looks',()=>{
  const seedA=buildOutfitGroups({itemType:'上衣',style:'街头休闲',scene:'聚会',season:'春夏'},'',{gender:'女'},'red','round-a');
  const seedB=buildOutfitGroups({itemType:'上衣',style:'街头休闲',scene:'聚会',season:'春夏'},'',{gender:'女'},'red','round-b');
  assert.deepEqual(seedA[0].variants[0].palette,paletteFor(0,0,'red','round-a'));
  assert.equal(new Set(seedA.flatMap(group=>group.variants.map(variant=>variant.palette?.id))).size,12);
  assert.notEqual(seedA[0].variants[0].palette?.id,seedB[0].variants[0].palette?.id);
  assert.ok(seedA.flatMap(group=>group.variants).every(variant=>PALETTES.some(palette=>palette.id===variant.palette?.id)));
  const prompt=buildImagePrompt({itemType:'上衣',style:'街头休闲',scene:'聚会',season:'春夏'},seedA[0].variants[0]);
  for(const term of ['logos','COMPLETELY UNCHANGED','Do not redesign, recolor, or replace','Generate ONLY','Xiaohongshu','35mm lens, f/2','visible falloff','film grain','a real moment rather than a studio catalog shot'])assert.ok(prompt.includes(term),term);
});
