/**
 * 📖 故事扩写引擎：把用户写的一小段故事概要，润色改写到「足够所有分镜的长度」。
 *
 * 没有外部 LLM 可用，所以用确定性的切句 + 分配 + 叙事润色模板：
 *  1. 按句读切成故事单位（长句再按逗号切）；
 *  2. 单位数 ≥ 镜数就合并相邻单位，单位数 < 镜数就把每个事件展开成连续多镜；
 *  3. 按故事事件把镜头分段，同段共用同一背景/道具/配角/光线（故事推进到新事件才换景，
 *     避免每镜随机刷新导致画面元素跳来跳去），再套「起承转合」引导 + 人物动作细节，
 *     补成一段有画面层次又有延续性的分镜描述。
 * 同一个 seed 拆出来的故事每次都一样，便于复现与断点续跑。
 *
 * 写作约束沿用 motion.ts：不出现「字幕/水印/入画/角度」等会把文字画到画面上的词，
 * 不用性别代词与固定服装，人物一律由参考图决定。配角写成「具体在哪、在做什么」，
 * 但不给面部细节，避免和参考图人物特征混合。 */

import { fillTemplate, motionRand, upgradeSingClause, SING_CORE, type Motion } from './motion';

export type StoryBeat = {
  /** 镜号，从 1 开始 */
  n: number;
  /** 镜润色后的故事段落（写进提示词的 {story}） */
  text: string;
  /** 本镜使用的原始故事种子，便于回看与手改 */
  source: string;
};

/** 按镜序落在起承转合的引导词，索引由镜号在总镜数中的位置决定 */
const LEADS = ['开场，', '紧接着，', '随后，', '就在这时，', '镜头继续，', '情绪渐浓，', '高潮处，', '而后，', '最后，'];

/**
 * 场景关键词 → 可拍的环境实体。概要命中关键词时优先用这些「故事里本来就有的景」，
 * 让背景贴着故事走；没命中就退回通用背景池。
 */
const SCENE_KEYWORDS: Array<[RegExp, string]> = [
  [/街|巷|路/, '身后是雨后泛着微光的旧街巷'],
  [/店|铺|馆|肆/, '近旁是一家木门半掩的老店'],
  [/窗/, '窗格里透出暖光'],
  [/门/, '那扇旧木门就在眼前'],
  [/雨|湿|水洼/, '潮湿的青石板映着微光'],
  [/灯|烛|火/, '屋檐下的灯轻轻晃着'],
  [/海|船|渡|河|江|湖/, '水面在夜色里泛着微光'],
  [/山|林|树|竹/, '身后是隐在薄雾里的树影'],
  [/茶|杯|酒|盏/, '手边摆着一只杯盏'],
  [/信|书|纸|笺/, '怀里揣着一封旧信'],
  [/雪|冬/, '空气里浮着细碎的雪'],
  [/花|草|叶/, '墙角有零星的花叶'],
  [/车|站|台/, '站台上有零星的灯'],
];

/** 概要里出现多人语义时，配角出现得更频繁 */
const MULTI_PEOPLE = /两人|二人|众人|人群|旁人|老友|朋友|相遇|重逢|店里的人|对面的人|他们|彼此|客人|行人/;

/** 通用背景池：给故事补上可拍的环境实体，不再只有光线 */
const BACKGROUND_DETAILS = [
  '身后是灯火疏落的街景',
  '临街的窗台摆着几样旧物',
  '墙根堆着几只旧木箱',
  '屋檐下垂着褪色的布帘',
  '石阶上落着几片湿叶',
  '远处是层层叠叠的屋檐',
  '窄巷两侧是斑驳的旧墙',
  '门边挂着一串轻轻晃动的铃',
  '街上留着一串浅浅的水痕',
  '空地上散着几处安静的影子',
  '廊下悬着一盏昏黄的小灯',
  '窗纸上映着模糊的光斑',
];

/** 道具：给人物手里/身边加可互动的实体，增强故事感 */
const PROP_DETAILS = [
  '手里握着一封旧信件',
  '肩上挎着一只旧布包',
  '指间捏着一枚小小的铜钥匙',
  '身侧靠着一把收起的伞',
  '袖口露出一截细链',
  '怀里抱着一叠薄纸',
  '桌边放着一盏小灯',
  '掌心托着一只温热的杯子',
  '腰间挂着一串旧饰物',
  '手边搁着一只小小的包袱',
];

/** 特写景别可用的近身背景（远景街景在特写里拍不到，会干扰模型） */
const CLOSE_BACKGROUNDS = [
  '窗纸上映着模糊的光斑',
  '门边挂着一串轻轻晃动的铃',
  '临街的窗台摆着几样旧物',
  '墙根堆着几只旧木箱',
  '手边搁着一只小小的包袱',
  '近处的木纹泛着旧色',
];

/** 特写景别可用的近身道具 */
const CLOSE_PROPS = [
  '手里握着一封旧信件',
  '指间捏着一枚小小的铜钥匙',
  '袖口露出一截细链',
  '掌心托着一只温热的杯子',
  '怀里抱着一叠薄纸',
  '指尖轻轻抚过衣角',
];

/** 全景/大全景可用的大件道具：远景里小物件看不见，「指间捏着钥匙」这类近景语言还会把镜头拉近 */
const WIDE_PROPS = [
  '肩上背着一只旧布包',
  '手里提着一把收起的伞',
  '身上披着一件旧斗篷',
  '手里提着一盏小灯',
  '身侧跟着一只旧木箱',
  '背上负着一只长形包袱',
];

/** 全景/大全景可用的大幅度动作：全身体态看得见，指尖/眼角这类细节在远处拍不到 */
const WIDE_ACTIONS = [
  '脚步渐渐慢下来',
  '在街道中间停住',
  '抬头望向远处的街口',
  '缓缓转过身',
  '站定，望向画面深处',
  '沿着街道慢慢向前走',
];

/** 配角/路人：写「具体在做什么、站在哪」，让画面里真的有人。
 *  旧版写「虚化的人影」「看不清面目的身影」，模型就照字面把配角糊掉/省掉——
 *  这正是「配角补了却还是只有主角」的原因。配角仍不给面部细节，避免和参考图人物特征混合。 */
const EXTRA_DETAILS = [
  '画面左侧有两个挑担的行人慢慢走过',
  '身后几步远站着一个撑伞的路人',
  '店门口坐着一位歇脚的客人',
  '街对面有三五个人聚在灯下',
  '廊柱旁站着一个等候的身影，衣角被风掀起',
  '一群行人从身后缓缓经过，身影清晰可辨',
  '摊位后有个掌柜正低头收拾东西',
  '不远处有个孩子小跑着穿过街道',
];

/** 判断是不是特写/近景——这类景别只放近身背景与道具，不放远景人群 */
const isCloseShot = (size = '') => /特写|近景|面部|眼部/.test(size);

/** 光线细节 */
const LIGHT_DETAILS = [
  '暖黄的路灯把影子拉得很长',
  '薄雾里透出清冷的光',
  '逆光勾出淡淡的轮廓',
  '雨后的空气清透',
  '夜色里浮着细小的尘埃',
  '斜阳落在肩头',
  '窗外的光慢慢暗下去',
  '水面上碎着一片霓虹',
  '烛火在风里轻轻晃',
  '天光从云缝里漏下来',
  '微光沿着墙根铺开',
  '风掀起发丝与衣角',
];

/** 人物动作与情绪细节：围绕参考图里的人物，不带性别 */
const ACTION_DETAILS = [
  '人物微微侧过头',
  '指尖轻轻收紧',
  '呼吸放得很慢',
  '眼角浮起一点极淡的笑意',
  '目光停在远处',
  '脚步顿了一下',
  '缓缓抬起眼',
  '沉默了几秒',
  '肩膀微微放松',
  '下意识握紧了手心',
  '唇边有一瞬的颤动',
  '安静地站在原地',
];

/** 收尾镜专用：让最后一段有落点 */
const CLOSING_DETAILS = [
  '一切慢慢安静下来',
  '镜头留在人物漫长的凝望里',
  '故事停在这个瞬间',
  '余韵在空气里散开',
];

/** 把故事概要切成故事单位。强标点优先，超过 32 字的长句再按逗号切，短碎片并回去。 */
export function splitStoryUnits(summary: string): string[] {
  const raw = String(summary || '').trim();
  if (!raw) return [];
  const sentences = raw.split(/[。！？!?；;\n]+/).map((s) => s.trim()).filter(Boolean);
  const units: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= 32) { units.push(sentence); continue; }
    const parts = sentence.split(/[，,、]+/).map((s) => s.trim()).filter(Boolean);
    let buf = '';
    for (const part of parts) {
      if (buf && (buf + part).length > 28) { units.push(buf); buf = part; }
      else buf = buf ? `${buf}，${part}` : part;
    }
    if (buf) units.push(buf);
  }
  return units.filter(Boolean);
}

/**
 * 把故事概要扩写成 n 段逐镜故事。
 * @param summary 用户输入的故事概要
 * @param n 镜数（由 MP3 时长与每镜秒数决定）
 * @param seed 基准种子，保证可复现
 */
export function expandStory(summary: string, n: number, seed: number, sizes: string[] = []): StoryBeat[] {
  const units = splitStoryUnits(summary);
  const count = Math.max(1, Math.floor(n) || 1);
  const rand = motionRand(seed + 7717);

  const hasPeople = MULTI_PEOPLE.test(summary);
  const storyBackgrounds = SCENE_KEYWORDS.filter(([re]) => re.test(summary)).map(([, text]) => text);
  const globalPool = [...storyBackgrounds, ...BACKGROUND_DETAILS];

  // 把单位分配成 count 份种子，并记下每镜属于哪个「故事事件」（seg）。
  // 单位多就合并相邻单位；单位少就把每个事件展开成连续多镜，后续镜聚焦该事件里的一个短语，
  // 不整段循环——循环会让故事倒回开头。
  type Seed = { text: string; seg: number };
  const seeds: Seed[] = [];
  if (units.length >= count) {
    for (let i = 0; i < count; i++) {
      const a = Math.floor((i * units.length) / count);
      const b = Math.max(a + 1, Math.floor(((i + 1) * units.length) / count));
      seeds.push({ text: units.slice(a, Math.min(b, units.length)).join('，'), seg: a });
    }
  } else if (units.length) {
    const per = Math.ceil(count / units.length);
    for (let i = 0; i < count; i++) {
      const seg = Math.floor(i / per) % units.length;
      const unit = units[seg];
      const sub = i % per;
      if (sub === 0 || per === 1) { seeds.push({ text: unit, seg }); continue; }
      const parts = unit.split(/[，,、]+/).map((s) => s.trim()).filter(Boolean);
      seeds.push({ text: parts.length > 1 ? parts[(sub - 1) % parts.length] : `${unit}的近景`, seg });
    }
  } else {
    for (let i = 0; i < count; i++) seeds.push({ text: '人物安静地出现在画面中', seg: 0 });
  }

  /** 从池子里抽一个，且不与上一个段重复 */
  const pickDifferent = (pool: string[], prev: number): [string, number] => {
    let idx = Math.floor(rand() * pool.length) % pool.length;
    if (pool.length > 1 && idx === prev) idx = (idx + 1 + Math.floor(rand() * (pool.length - 1))) % pool.length;
    return [pool[idx], idx];
  };

  // 关键：每个故事事件段固定一套视觉元素——背景/道具/配角/光线在段内延续，
  // 只有故事推进到新事件（换段）才换景。避免每镜随机刷新导致画面元素乱跳。
  const segCount = Math.max(1, ...seeds.map((s) => s.seg + 1));
  type Visual = { bg: string; closeBg: string; prop: string; closeProp: string; wideProp: string; extra: string; light: string; hasExtra: boolean };
  const visuals: Visual[] = [];
  let prevBg = -1, prevCloseBg = -1, prevProp = -1, prevCloseProp = -1, prevWideProp = -1;
  let prevExtra = -1, prevLight = -1;
  for (let s = 0; s < segCount; s++) {
    const segText = seeds.filter((x) => x.seg === s).map((x) => x.text).join('，');
    // 背景优先用「这一段故事自己写到的景」，其次全故事命中的景，最后才是通用池
    const segScenes = SCENE_KEYWORDS.filter(([re]) => re.test(segText)).map(([, text]) => text);
    const bgPool = segScenes.length ? segScenes : globalPool;
    const [bg, bi] = pickDifferent(bgPool, prevBg);
    const [closeBg, cbi] = pickDifferent(CLOSE_BACKGROUNDS, prevCloseBg);
    const [prop, pi] = pickDifferent(PROP_DETAILS, prevProp);
    const [closeProp, cpi] = pickDifferent(CLOSE_PROPS, prevCloseProp);
    const [wideProp, wpi] = pickDifferent(WIDE_PROPS, prevWideProp);
    const [extra, ei] = pickDifferent(EXTRA_DETAILS, prevExtra);
    const [light, li] = pickDifferent(LIGHT_DETAILS, prevLight);
    prevBg = bi; prevCloseBg = cbi; prevProp = pi; prevCloseProp = cpi; prevWideProp = wpi;
    prevExtra = ei; prevLight = li;
    visuals.push({
      bg, closeBg, prop, closeProp, wideProp, extra, light,
      // 配角也按段决定：多人故事这段大概率有人影，单人故事偶尔有；段内保持一致
      hasExtra: rand() < (hasPeople ? 0.72 : 0.34),
    });
  }

  let prevAction = -1;
  return seeds.map(({ text: source, seg }, i) => {
    // 镜数超过引导词池时，第二轮起不再回头用「开场」，改用「故事继续」承接
    const cycle = Math.floor(i / (LEADS.length - 1));
    const phase = i === count - 1
      ? LEADS.length - 1
      : count <= LEADS.length
        ? Math.round((i * (LEADS.length - 2)) / Math.max(1, count - 1))
        : i % (LEADS.length - 1);
    const lead = cycle > 0 && phase === 0 ? '故事继续，' : LEADS[phase];

    const v = visuals[seg];
    // 三种景别各用一套道具与动作：
    //  特写/近景 → 近身道具 + 细微表情；全景/大全景 → 大件道具 + 全身动作（小物件与指尖细节在远景里拍不到，
    //  写了反而会把镜头拉近，出现「选全景却出近景」）；中景 → 普通道具 + 普通动作。
    const close = isCloseShot(sizes[i]);
    const wide = /^(大)?全景/.test(sizes[i] || '');
    const bg = close ? v.closeBg : v.bg;
    const prop = close ? v.closeProp : wide ? v.wideProp : v.prop;
    // 动作细节每镜变化是人物自然在动，不算元素刷新；相邻镜仍不重复
    const [action, ai] = pickDifferent(wide ? WIDE_ACTIONS : ACTION_DETAILS, prevAction);
    prevAction = ai;
    const extra = !close && v.hasExtra ? v.extra : '';

    const closing = i === count - 1
      ? CLOSING_DETAILS[Math.floor(rand() * CLOSING_DETAILS.length) % CLOSING_DETAILS.length]
      : '';
    const pieces = [`${lead}${source}`, bg, prop];
    if (extra) pieces.push(extra);
    pieces.push(v.light, action);
    if (closing) pieces.push(closing);

    return { n: i + 1, source, text: pieces.join('，') };
  });
}

/** 演唱指令：必须紧跟人物描述、排在景别与故事之前。
 *  实测（同一参考图/同一段音频/同一 seed 对照）：把「张嘴唱歌、嘴巴随歌词明显开合」写在长故事之后时，
 *  人物全程闭嘴；放到开头后，中全景与近景都会明显开合。音频驱动本身没坏，是这句被后面的描述淹没了。
 *  「画面主体始终是图1中的人物」用来压住故事里提到的配角（如八戒），否则模型会改画配角、参考图人物丢失。 */
const SING_CLAUSE = `${SING_CORE}画面主体始终是图1中的人物，`;

/** 故事画布默认提示词：{story} 是本镜扩写后的故事段落，{dof} 按景别换成浅/深景深。
 *  顺序固定为：人物 → 演唱 → 构图三件套 {motion} → 故事。
 *  视频模型对提示词开头权重最高，景别或演唱排在一长串场景/道具/动作描述之后会被淹没，
 *  导致「全景/中景」看似没生效、人物闭着嘴不动。
 *  尾句改成「建筑、街道与附近的行人都清晰可辨」——旧版写「背景、道具与远处的人影自然融入画面」，
 *  模型把「融入」理解成虚化，背景直接糊没，这也是「环境背景没了」的直接原因。 */
export const DEFAULT_STORY_PROMPT =
  '图1中的人物（严格保持参考图的脸型、眉形、眼睛、鼻梁与唇形不变），'
  + SING_CLAUSE
  + '{motion}，{story}，背景里的建筑、街道与附近的行人都清晰可辨，环境与人物同等重要，故事感强，电影级柔光，{dof}，镜内一个连续长镜头不切换，构图完整';

/** 旧故事模板升级：①去掉压制背景的旧尾句；②把构图 {motion} 提到 {story} 之前；
 *  ③补上前置的演唱指令；④浅景深改成按景别决定的 {dof}。 */
export function upgradeStoryTemplate(tpl: string): string {
  let out = tpl
    .replace('背景、道具与远处的人影自然融入画面', '背景里的建筑、街道与附近的行人都清晰可辨，环境与人物同等重要')
    .replace('画面纯净无多余元素', '背景里的建筑、街道与附近的行人都清晰可辨，故事感强，构图完整')
    // 景深写死在模板里会让远景也虚化，改成占位符由景别决定
    .replace(/，?\s*浅景深(?=，|$)/g, '，{dof}');
  // 景别前置：旧模板是「{story}，{motion}」，景别会被长故事描述淹没，交换两者位置
  if (out.includes('{story}') && out.includes('{motion}') && out.indexOf('{story}') < out.indexOf('{motion}')) {
    out = out.replace('{story}', '\u0000').replace('{motion}', '{story}').replace('\u0000', '{motion}');
  }
  // 演唱指令要从句尾搬到人物描述后面，否则模型会让人物全程闭嘴（旧模板里这句排在最末，权重被淹没）
  return ensureSingClause(out);
}

/** 先替换 {story}，再交给通用模板处理运镜/场景占位符；老模板没有 {story} 就把故事放到最前。
 *  注意：全景/大全景里人物很小、五官看不清，若仍写「严格保持脸型、眉形、眼睛、鼻梁与唇形不变」，
 *  模型为了满足这条细节约束会把人物拉大，大全景就被画成中景/半身。远景改为保持服装与整体造型。 */
/** 把演唱指令补到人物描述后面（紧跟「图1中的人物（……）」），保证它在提示词前段拿到高权重 */
function ensureSingClause(tpl: string): string {
  return upgradeSingClause(tpl, '画面主体始终是图1中的人物');
}

/** 故事里提到别的角色（猴子/八戒/师父…）时补一句主体锁定：
 *  模型会照着文字把人画成孙悟空/猪八戒，把参考图人物整个顶掉（实测出现过）。 */
const OTHER_ROLE = /猴|僧|妖|佛|仙|师父|师兄|八戒|悟空|大圣|道人|书生|太子|将军/;

export function fillStoryTemplate(tpl: string, m: Motion, story: string, scene = ''): string {
  const wide = /^(大)?全景/.test(m.size);
  const close = /特写|近景/.test(m.size);
  let t = ensureSingClause(tpl);
  if (wide) {
    // 五官看不清，别强求脸型细节，否则模型会把人物拉大来满足这条约束；远景改为保持服装与整体造型
    t = t.replace(/严格保持参考图的脸型、眉形、眼睛、鼻梁与唇形不变/g, '严格保持参考图的服装、发型与整体造型')
      // 「嘴巴随歌词明显开合」在远景里是要不来的细节，留着会逼模型把人物放大；改成远处可见的演唱
      .replace('正在张嘴唱歌，嘴巴随歌词明显开合', '正在画面远处开口唱歌，仍能看出在唱');
  }
  // 景深跟着景别走：只有特写/近景才虚化背景，中景以上都要能看见环境
  const dof = close ? '浅景深，背景虚化成柔和的光斑' : '深景深，人物与背景都清晰';
  const storyText = story && OTHER_ROLE.test(story)
    ? `${story}，画面里始终是图1中的人物，不要换成别的角色`
    : story;
  const withStory = t.includes('{story}') ? t.replace(/\{story\}/g, storyText) : `${storyText}，${t}`;
  const withDof = withStory.includes('{dof}') ? withStory.replace(/\{dof\}/g, dof) : `${withStory}，${dof}`;
  return fillTemplate(withDof, m, scene);
}
