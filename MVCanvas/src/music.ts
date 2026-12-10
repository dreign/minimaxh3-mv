/**
 * 🎵 音乐 MV 分镜策略：把「音乐时间序描述」变成 3~8 秒的镜头表。
 *
 * 输入是 server/music_analyze.py 产出的 MusicTimeline（段落 / 情绪 / BPM / 鼓点），
 * 输出每镜的：起止秒、段落、情绪、人物表情/动作、机位运镜、生成提示词。
 * 纯函数、可复现（同 seed 同结果），不依赖 UI，可单独跑测试。
 *
 * 设计要点（来自 H3 实测）：
 *  - 切镜点优先落在段落边界与强 onset 上，其次才是均等时长；音频驱动下这样最不违和；
 *  - 每镜 3~8 秒：短于 3 秒 H3 出片不稳，长于 8 秒显存吃紧；
 *  - 演唱句 + 人物身份必须前置（模型对提示词开头权重最高，写长了人物会闭嘴/景别失效）；
 *  - 景别随情绪走：激昂副歌给全景/中全景，抒情主歌给特写，平静 intro/outro 给中景留环境；
 *  - 背景图作为第二参考图注入，提示词里明确「图1人物在图2场景中」。
 */
import type { MusicTimeline, Shot } from './types';
import { buildMotions, type Motion, type MotionStyle } from './motion';

export type MusicShot = {
  n: number;
  start: number;      // 秒
  end: number;
  seconds: number;
  section: string;     // intro/verse/prechorus/chorus/bridge/outro
  mood: string;        // 激昂有力/欢快明亮/平静温暖/忧伤低沉
  moodKey: 'fire' | 'joy' | 'calm' | 'blue';
  expression: string;  // 表情
  action: string;      // 动作
  motion: Motion;      // 机位运镜
  prompt: string;
  seed: number;
};

/** 段落中文名（提示词与 UI 展示） */
export const SECTION_CN: Record<string, string> = {
  intro: '前奏', verse: '主歌', prechorus: '预副歌', chorus: '副歌',
  bridge: '桥段', outro: '尾声',
};

/** 情绪 → 表情 / 动作素材池，全部围绕参考图人物，不带性别，避免和人物身份冲突 */
const MOOD_CONTENT: Record<string, {
  expression: string[]; action: string[]; sizeStyle: MotionStyle; energy: 0 | 1 | 2;
}> = {
  fire: {
    expression: ['眼神明亮而坚定', '眉峰微微收紧', '嘴唇微张气息很稳', '目光直视前方带着力量'],
    action: ['随鼓点有力地下压重心', '手臂随重拍扬起又落下', '身体随节奏大幅摆动', '每一步都踩在鼓点上'],
    sizeStyle: 'stage', energy: 2,
  },
  joy: {
    expression: ['眼角带笑', '唇角轻轻上扬', '眼神轻快明亮', '神情舒展'],
    action: ['脚步轻快地交替', '肩膀随节拍轻轻晃动', '转身时衣角扬起', '手部动作明快利落'],
    sizeStyle: 'mix', energy: 1,
  },
  calm: {
    expression: ['神情安静', '呼吸放缓', '目光柔和地停在远处', '眉眼舒展'],
    action: ['指尖轻轻收紧', '缓缓抬起眼', '安静地站在原地', '肩膀微微放松'],
    sizeStyle: 'story', energy: 0,
  },
  blue: {
    expression: ['眉眼低垂', '目光有些遥远', '唇边有一瞬的颤动', '神情克制而沉默'],
    action: ['脚步顿了一下', '下意识握紧手心', '缓缓侧过头', '长久地停在原地'],
    sizeStyle: 'emotion', energy: 0,
  },
};

export function moodKeyOf(mood: string): MusicShot['moodKey'] {
  if (/激昂|有力|激烈/.test(mood)) return 'fire';
  if (/欢快|明亮|喜悦/.test(mood)) return 'joy';
  if (/忧伤|低沉|悲伤/.test(mood)) return 'blue';
  return 'calm';
}

/** 段落对情绪的偏移：副歌偏激昂、桥段偏忧伤、前奏/尾声偏平静 */
function sectionMood(section: string, moodKey: MusicShot['moodKey']): MusicShot['moodKey'] {
  if (section === 'chorus') return moodKey === 'blue' ? 'fire' : moodKey;
  if (section === 'bridge') return moodKey === 'fire' ? 'blue' : moodKey;
  if (section === 'intro' || section === 'outro') return 'calm';
  return moodKey;
}

/** 取某时间点所在段落与情绪（时间序是按 start 升序的） */
function at<T extends { start: number; end: number }>(list: T[], t: number): T | undefined {
  return list.find((x) => t >= x.start && t < x.end) || list[Math.max(0, list.length - 1)];
}

/** 在 [lo, hi] 内找一个强 onset（力度 >= 阈值），找不到就返回 hi（段落边界） */
function nearestBeat(timeline: MusicTimeline, lo: number, hi: number, fallback: number): number {
  const candidates = (timeline.onsets || []).filter((b) => b.t > lo + 0.4 && b.t < hi - 0.4 && b.strength >= 0.32);
  if (!candidates.length) return fallback;
  // 优先靠近理想切点 fallback 的强拍
  return candidates.reduce((best, b) => Math.abs(b.t - fallback) < Math.abs(best - fallback) ? b.t : best, fallback);
}

/** 可复现的伪随机（同 seed 同分镜） */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export type BuildOpts = {
  minSeconds?: number;   // 默认 3
  maxSeconds?: number;   // 默认 8
  seed?: number;
  promptTemplate?: string; // 可手改；占位符 {motion} {expression} {action} {section} {mood}
  scene?: string;          // 背景描述，会写进提示词并强调「图2场景」（背景锁定时被忽略）
  poseLock?: boolean;      // 锁①人物姿态：保持参考图站姿/朝向，允许表情+手部小动作+口型
  bgLock?: boolean;        // 锁②背景：严格复刻图2场景，忽略场景预设，清掉运镜文案里的街道等场景词
};

export const DEFAULT_MUSIC_PROMPT =
  '图1中的人物（严格保持参考图的脸型、眉形、眼睛、鼻梁与唇形不变），'
  + '正在张嘴唱歌，嘴巴随歌词明显开合，画面主体始终是图1中的人物，'
  + '{motion}，{section}，{mood}，人物神情{expression}，{action}，'
  + '图2只作为环境参考：沿用图2的场景、建筑、光线与色调，不要出现图2里的人物，'
  + '环境清晰可辨，环境与人物同等重要，'
  + '电影级质感，镜内一个连续长镜头不切换，构图完整，画面纯净无多余元素';

/** 姿态锁定专用模板：锁定参考图的站姿/坐姿/身体朝向，但允许表情与手部的较小动作。
 *  和旧版「全身静止」的区别：现在允许自然的面部表情与手指/手腕的小幅动作，只压住会改变站姿的大动作。 */
export const POSE_LOCK_MUSIC_PROMPT =
  '图1中的人物，严格保持参考图的脸型、五官、发型、服装、站姿/坐姿与身体朝向不变，'
  + '身体重心与站位安静地稳定在原位，躯干保持参考图姿态，'
  + '嘴部张嘴唱歌，嘴巴随歌词与节拍自然开合，口型贴合唱词，'
  + '{motion}，{section}，{mood}，人物神情{expression}，{action}，'
  + '允许自然的面部表情变化与手指、手腕的小幅自然动作（如指尖轻动、手势轻微起落），但整体姿态与站位始终贴合参考图，'
  + '{bgClause}'
  + '电影级质感，镜内一个连续长镜头不切换，构图完整，画面纯净无多余元素';

/** 姿态锁定下的表情池：面部自然表情，可眼神流动、嘴角起伏，不改站姿 */
const POSE_LOCK_EXPRESSIONS = [
  '神情专注地望向前方，眉眼随情绪自然舒展',
  '眼神随唱词轻轻流动，眼睑自然开合',
  '面部表情自然丰富，唇角随旋律起伏',
  '目光柔和，眉梢与嘴角有细微的神情变化',
];

/** 姿态锁定下的动作池：允许手部小幅动作，但禁止改变站姿/转身/走动 */
const POSE_LOCK_ACTIONS = [
  '身体重心与站位稳定，手指自然轻动、手腕有细微起伏',
  '站姿保持不变，手部有小幅自然手势，肩线稳定',
  '维持参考图的身体朝向，指尖与手腕轻轻活动',
  '躯干稳定在原位，只有手部与面部的自然小幅动作',
];

/** 背景锁定句：严格贴合图2场景，不引入图2以外的场景元素（清掉街道等通用场景词由调用方处理） */
const BG_LOCK_CLAUSE = '背景严格取自图2：场景、建筑、光线、色调与图2一致，不出现图2以外的新场景与新人物，';
/** 未锁背景时的通用环境句 */
const BG_FREE_CLAUSE = '图2只作为环境参考：沿用图2的场景、建筑、光线与色调，不要出现图2里的人物，环境清晰可辨，';

/** 主函数：音乐时间序 → 分镜表（3~8 秒，切点对齐段落/鼓点） */
export function buildMusicShots(timeline: MusicTimeline, opts: BuildOpts = {}): MusicShot[] {
  const duration = Number(timeline?.duration) || 0;
  if (duration < 3) return [];
  const minS = Math.max(2, Math.round(opts.minSeconds ?? 3));
  const maxS = Math.max(minS, Math.round(opts.maxSeconds ?? 8));
  const seed = Number(opts.seed) || 20261211;
  const rnd = rng(seed);
  const poseLock = !!opts.poseLock;
  const bgLock = !!opts.bgLock;
  // 姿态锁定时默认切到专用模板；用户若手改过模板（且不是默认串）则尊重用户模板
  const isDefaultTpl = !opts.promptTemplate || opts.promptTemplate === DEFAULT_MUSIC_PROMPT || opts.promptTemplate === POSE_LOCK_MUSIC_PROMPT;
  const tpl = poseLock
    ? (isDefaultTpl ? POSE_LOCK_MUSIC_PROMPT : opts.promptTemplate!)
    : (opts.promptTemplate || DEFAULT_MUSIC_PROMPT);
  // 背景锁定时场景预设无效（忽略 scene），提示词里的背景句换成严格复刻图2
  const scene = bgLock ? '' : (opts.scene || '').trim();
  const bgClause = bgLock ? BG_LOCK_CLAUSE : BG_FREE_CLAUSE;

  /** 背景锁定：把运镜/景别文案里写死的通用场景词（街道/建筑/店铺/行人/屋顶/天空等）去掉，
   *  只保留取景范围描述，避免和"严格取自图2"冲突。 */
  const stripScene = (text: string) => bgLock
    ? text
        .replace(/，人物身后是完整的一段街道与建筑/g, '，人物身后是图2的环境')
        .replace(/，街道、店铺与行人都清晰可见/g, '，图2的环境清晰可见')
        .replace(/，上方是成片的屋顶、街道与天空/g, '，人物与图2的环境都清晰可见')
        .replace(/，画面绝大部分是建筑群、街道与天空/g, '，画面绝大部分是图2的环境')
    : text;

  // 1) 收集候选切点：0、所有段落边界、所有情绪边界、整首结束
  const bounds = new Set<number>([0]);
  for (const s of timeline.sections || []) {
    if (s.start > 0 && s.start < duration) bounds.add(Math.round(s.start * 100) / 100);
    if (s.end > 0 && s.end < duration) bounds.add(Math.round(s.end * 100) / 100);
  }
  for (const m of timeline.moods || []) {
    if (m.start > 0 && m.start < duration) bounds.add(Math.round(m.start * 100) / 100);
  }
  bounds.add(duration);
  const cuts = [...bounds].sort((a, b) => a - b);

  // 2) 合并过短/过长的区间：目标 3~8 秒，切点尽量挪到强拍
  const merged: number[] = [0];
  for (let i = 1; i < cuts.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = cuts[i];
    const last = i === cuts.length - 1;
    if (last) {
      if (cur - prev >= minS || merged.length === 1) merged.push(cur);
      else merged[merged.length - 1] = cur; // 尾巴太短就并进上一镜
      break;
    }
    if (cur - prev < minS) continue;                    // 太碎，等下一个边界
    if (cur - prev > maxS) {
      // 超长：在中间插入一个强拍切点
      const ideal = prev + maxS;
      merged.push(nearestBeat(timeline, prev, cur, Math.min(ideal, cur - minS)));
    } else {
      merged.push(cur);
    }
  }
  // 相邻仍可能 < minS，再扫描合并一次
  for (let i = 1; i < merged.length - 1; i++) {
    if (merged[i] - merged[i - 1] < minS) merged.splice(i, 1), i--;
  }
  if (merged[merged.length - 1] !== duration) merged[merged.length - 1] = duration;

  // 3) 逐镜生成内容
  const shots: MusicShot[] = [];
  for (let i = 0; i < merged.length - 1; i++) {
    const start = merged[i];
    const end = merged[i + 1];
    const seconds = Math.round((end - start) * 10) / 10;
    if (seconds < 2.5) continue;
    const mid = (start + end) / 2;
    const sec = at(timeline.sections || [], mid)?.section || 'verse';
    const moodRaw = at(timeline.moods || [], mid)?.mood || '平静温暖';
    const mk = sectionMood(sec, moodKeyOf(moodRaw));
    const content = MOOD_CONTENT[mk];
    const pick = (arr: string[]) => arr[Math.floor(rnd() * arr.length) % arr.length];
    // 姿势锁定：表情/动作换成细微池，运镜改成固定机位（只留极缓呼吸式浮动）
    const expression = pick(poseLock ? POSE_LOCK_EXPRESSIONS : content.expression);
    const action = pick(poseLock ? POSE_LOCK_ACTIONS : content.action);

    // 运镜：姿势锁定用固定机位；否则按情绪风格给一整套，再让景别随段落微调
    const motion: Motion = poseLock
      ? {
          label: '固定机位',
          text: '镜头固定不动，机位保持正面平视，只有极轻微的呼吸式浮动',
          size: '半身中景，取景到胸口以上，人物姿势与构图严格保持参考图原样',
          angle: '正面平视',
          move: '固定',
        }
      : buildMotionsForShot(i, merged.length - 1, content.sizeStyle, content.energy, seed + i * 31, sec, mk);

    const motionText = stripScene(motion.text);
    const fill = (s: string) => {
      let out = s
        .replace(/\{motion\}/g, motionText)
        .replace(/\{section\}/g, SECTION_CN[sec] || sec)
        .replace(/\{mood\}/g, moodRaw)
        .replace(/\{expression\}/g, expression)
        .replace(/\{action\}/g, action)
        .replace(/\{scene\}/g, scene)
        .replace(/\{dof\}/g, /特写|近景/.test(motion.size) ? '浅景深' : '深景深，环境清晰')
        // 姿态模板里的 {bgClause} 占位符
        .replace(/\{bgClause\}/g, bgClause);
      // 默认模板/手改模板里写死的通用背景句 → 背景锁定时换成严格复刻句
      if (bgLock) out = out.replace(/图2只作为环境参考：沿用图2的场景、建筑、光线与色调，不要出现图2里的人物，环境清晰可辨，/g, BG_LOCK_CLAUSE);
      return out;
    };

    shots.push({
      n: shots.length + 1,
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      seconds,
      section: sec,
      mood: moodRaw,
      moodKey: mk,
      expression,
      action,
      motion: { ...motion, text: motionText },
      prompt: fill(tpl),
      seed: seed + shots.length,
    });
  }
  return shots;
}

/** 单镜运镜：按情绪风格取景，副歌若连续多镜则每隔几镜插一个全景交代环境。 */
function buildMotionsForShot(
  idx: number, total: number, style: MotionStyle, energy: 0 | 1 | 2,
  seed: number, section: string, mood: MusicShot['moodKey'],
): Motion {
  const all = buildMotions(total, { style, energy, seed });
  let m = all[idx] || all[0];
  return m;
}

/** 生成给导演台 BotShot 用的字段（起止整秒字符串、标签、提示词等） */
export function toBotShots(shots: MusicShot[], scene = '') {
  return shots.map((s) => ({
    n: s.n,
    label: `镜${s.n} · ${s.seconds}s · ${SECTION_CN[s.section] || s.section} · ${s.mood}`,
    start: clock(s.start),
    end: clock(s.end),
    seconds: Math.max(1, Math.round(s.seconds)),
    prompt: s.prompt,
    motion: s.motion.text,
    motionLabel: s.motion.label,
    seed: s.seed,
    section: s.section,
    mood: s.mood,
    story: `${SECTION_CN[s.section] || s.section} · ${s.mood}，${s.expression}，${s.action}`,
  }));
}

function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
