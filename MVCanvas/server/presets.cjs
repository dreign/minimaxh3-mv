// presets.cjs — 画布预设（一键载入一套已经跑通的流程）
// 目前提供 bot-mv：用 Minimax+H3+bot 工作流把一首歌切成 4 个 8 秒镜头，逐镜数字人口播，再拼接成片。
const fs = require('node:fs');
const path = require('node:path');

/** 与 workspace/mv_bot_1125/make_mv.mjs 保持一致：1:28–2:00 四个 8 秒镜头 */
const SHOTS = [
  {
    n: 1, label: '镜1 · 中景推近', start: '1:28', end: '1:36', seed: 2026112501, prefix: 'mvbot/S1',
    prompt: '图1中的人物，半身中景正面朝向镜头开口吟唱，随音乐自然开口演唱，口型贴合唱词，眼神平静而专注，镜头从半身缓慢推近到胸口以上，背景灯笼暖光轻微虚化，电影级柔光，浅景深，稳定运镜，画面纯净无多余元素',
  },
  {
    n: 2, label: '镜2 · 近景特写', start: '1:36', end: '1:44', seed: 2026112502, prefix: 'mvbot/S2',
    prompt: '图1中人物的近景特写，脸部占据画面主要位置，轻声吟唱，随音乐自然开口演唱，口型贴合唱词，睫毛轻颤、呼吸感明显，侧逆光从右后方勾出碎发轮廓，背景深青色完全虚化，镜头极缓慢向右平移，电影级浅景深，画面纯净无多余元素',
  },
  {
    n: 3, label: '镜3 · 侧光爆发', start: '1:44', end: '1:52', seed: 2026112503, prefix: 'mvbot/S3',
    prompt: '图1中的人物，三四侧机位，戏腔高音爆发，随音乐自然开口演唱，口型贴合唱词，眉头微蹙情绪强烈，夜风吹起衣袂与碎发，暖黄顶光与冷青环境光形成强对比，镜头轻微手持晃动，电影级质感，画面纯净无多余元素',
  },
  {
    n: 4, label: '镜4 · 拉远全景', start: '1:52', end: '2:00', seed: 2026112504, prefix: 'mvbot/S4',
    prompt: '图1中的人物站在古建长廊下，镜头从近景缓缓拉远成全景，人物面向镜头持续吟唱，随音乐自然开口演唱，口型贴合唱词，身后灯笼成排向远处延伸，花瓣在空气中飘落，冷暖光交织，电影级大景深，画面纯净无多余元素',
  },
];

function firstFile(dir, test) {
  try {
    return fs.readdirSync(dir).filter(test).map((f) => path.join(dir, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || '';
  } catch { return ''; }
}

const assetUrl = (file, sub) => `/media/${sub}/${encodeURIComponent(path.basename(file))}`;

/** 生成 bot MV 画布（真实素材路径由服务端填，前端直接 applyPreset） */
function botMvCanvas({ workspace, workflowId = 'Minimax+H3+bot' }) {
  const assetsDir = path.join(workspace, 'assets');
  const projDir = path.join(workspace, 'mv_bot_1125');

  const image = path.join(projDir, 'character.png');
  const imageOk = fs.existsSync(image) ? image : firstFile(assetsDir, (f) => f.startsWith('image_') && /\.(png|jpe?g|webp)$/i.test(f));
  const audio = firstFile(assetsDir, (f) => f.startsWith('audio_') && /声声慢/.test(f)) || firstFile(assetsDir, (f) => f.startsWith('audio_') && /\.mp3$/i.test(f));

  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const nodes = [
    node('bot-image', 'image', '① 角色参考图', 0, 80),
    node('bot-audio', 'audio', '② 歌曲 MP3', 0, 540),
    // 2×2 排布：四段镜头并排，拼接节点在右侧收口，视口里能一眼看全
    ...SHOTS.map((s, i) => node(`bot-shot-${s.n}`, 'workflow', s.label, 430 + (i % 2) * 430, Math.floor(i / 2) * 720, {
      wf: {
        workflowId,
        patch: {
          115: { aspect_ratio: '9:16 (Portrait Widescreen)', megapixels: 0.6, multiple: 32 },
          177: { start_time: s.start, end_time: s.end },
          129: { noise_seed: s.seed },
          142: { filename_prefix: s.prefix, frame_rate: 24 },
        },
        prompt: s.prompt,
        seed: s.seed,
        width: 608,
        height: 1056,
        useImage: true,
        useAudio: true,
        outputName: `MVbot_S${s.n}`,
      },
    })),
    node('bot-stitch', 'stitch', '⑩ 拼接成片', 1280, 340, {
      start: '1:28',
      title: '',
      fade: 0.6,
      outputName: 'botMV_拼接',
    }),
  ];

  const edges = [];
  for (const s of SHOTS) {
    edges.push({ id: `e-bot-img-${s.n}`, source: 'bot-image', sourceHandle: 'out', target: `bot-shot-${s.n}`, targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } });
    edges.push({ id: `e-bot-aud-${s.n}`, source: 'bot-audio', sourceHandle: 'out', target: `bot-shot-${s.n}`, targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } });
    edges.push({ id: `e-bot-out-${s.n}`, source: `bot-shot-${s.n}`, sourceHandle: 'out', target: 'bot-stitch', targetHandle: 'in', animated: true, style: { stroke: '#f472b6' } });
  }

  const shots = SHOTS.map((s, i) => ({
    id: `shot-${s.n}`, index: s.n, start: i * 8, end: (i + 1) * 8, frames: 192,
    section: 'chorus', lyric: s.label.replace(/^镜\d · /, ''), prompt: s.prompt,
  }));

  const missing = [];
  if (!imageOk) missing.push('角色参考图（workspace/mv_bot_1125/character.png）');
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: 'bot-mv',
    name: 'bot MV · 4×8 秒数字人',
    note: '素材 → 4 个 bot 镜头（各 8 秒，AudioCrop 分段的独立参数）→ 拼接成片。逐镜运行后，拼接节点会自动接住 4 段输出。',
    workflowId,
    nodes,
    edges,
    shots,
    assets: {
      image: imageOk ? { name: path.basename(imageOk), path: imageOk, url: assetUrl(imageOk, imageOk.startsWith(projDir) ? 'mv_bot_1125' : 'assets') } : null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, turbo: true, steps: 4,
      seed: 2026112501, useLyrics: false, burnSubs: false, duration: 32,
      scene: '',
    },
    missing,
  };
}

/** bot 导演台画布：一个节点按 MP3 真实时长拆分镜、逐镜跑 bot、自动合成一条长视频
 *  （镜数/每镜秒数都在节点里改，这里只给一套能直接开跑的默认值） */
function botMvAuto({ workspace, workflowId = 'Minimax+H3+bot' }) {
  const assetsDir = path.join(workspace, 'assets');
  const projDir = path.join(workspace, 'mv_bot_1125');

  const image = path.join(projDir, 'character.png');
  const imageOk = fs.existsSync(image) ? image : firstFile(assetsDir, (f) => f.startsWith('image_') && /\.(png|jpe?g|webp)$/i.test(f));
  const audio = firstFile(assetsDir, (f) => f.startsWith('audio_') && /声声慢/.test(f)) || firstFile(assetsDir, (f) => f.startsWith('audio_') && /\.mp3$/i.test(f));

  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const nodes = [
    node('bot-auto-image', 'image', '① 角色参考图', 0, 80),
    node('bot-auto-audio', 'audio', '② 歌曲 MP3', 0, 560),
    node('bot-auto-stage', 'botstage', '🎬 bot 导演台', 430, 140, {
      workflowId,
      audioStart: '0:00',
      shotSeconds: 8,
      shotCount: '',
      megapixels: 0.6,
      steps: 4,
      aspect: '9:16 (Portrait Widescreen)',
      baseSeed: 2026112601,
      autoStitch: true,
      title: '',
      fade: 0.6,
      outputName: 'botMV_长视频',
      shots: [],
    }),
    node('bot-auto-stitch', 'stitch', '⑩ 拼接成片（可选）', 960, 140, {
      start: '0:00', title: '', fade: 0.6, outputName: 'botMV_长视频_拼接',
    }),
  ];

  const edges = [
    { id: 'e-auto-img', source: 'bot-auto-image', sourceHandle: 'out', target: 'bot-auto-stage', targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-auto-aud', source: 'bot-auto-audio', sourceHandle: 'out', target: 'bot-auto-stage', targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-auto-out', source: 'bot-auto-stage', sourceHandle: 'out', target: 'bot-auto-stitch', targetHandle: 'in', animated: true, style: { stroke: '#a78bfa' } },
  ];

  const missing = [];
  if (!imageOk) missing.push('角色参考图（workspace/mv_bot_1125/character.png）');
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: 'bot-mv-auto',
    name: 'bot 导演台 · 按 MP3 时长拆分镜',
    note: '② 歌曲 MP3 的真实时长决定镜数与截取区间：点「按 MP3 拆分镜」自动生成 N 个 8 秒分镜，逐镜跑 Minimax+H3+bot，跑完自动拼成一条长视频。整首 144 秒约 18 镜、1 小时 GPU。',
    workflowId,
    nodes,
    edges,
    shots: [],
    assets: {
      image: imageOk ? { name: path.basename(imageOk), path: imageOk, url: assetUrl(imageOk, imageOk.startsWith(projDir) ? 'mv_bot_1125' : 'assets') } : null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, turbo: true, steps: 4,
      seed: 2026112601, useLyrics: false, burnSubs: false, duration: 0,
      scene: '',
    },
    missing,
  };
}

/** 双人bot导演台画布：和 bot 导演台一样按 MP3 拆镜，但节点自带两张人物图，逐镜交替出镜 */
function botDuo({ workspace, workflowId = 'Minimax+H3+bot' }) {
  const assetsDir = path.join(workspace, 'assets');
  const audio = firstFile(assetsDir, (f) => /\.mp3$/i.test(f));
  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const nodes = [
    node('duo-ref1', 'refimage', '👤 人物图 1', -380, -60),
    node('duo-ref2', 'refimage', '👤 人物图 2', -380, 250),
    node('duo-audio', 'audio', '① 歌曲 MP3', 0, 80),
    node('duo-stage', 'duostage', '👥 双人bot导演台', 360, 80, {
      workflowId,
      audioStart: '0:00',
      shotSeconds: 8,
      shotCount: '',
      megapixels: 0.6,
      steps: 4,
      aspect: '9:16 (Portrait Widescreen)',
      baseSeed: 2026112601,
      autoStitch: true,
      title: '',
      fade: 0.6,
      outputName: '双人botMV_长视频',
      shots: [],
    }),
    node('duo-stitch', 'stitch', '⑩ 拼接成片（可选）', 900, 80, {
      start: '0:00', title: '', fade: 0.6, outputName: '双人botMV_长视频_拼接',
    }),
  ];
  const edges = [
    // 连线顺序决定编号：先连的 ref1 = 图1，后连的 ref2 = 图2
    { id: 'e-duo-ref1', source: 'duo-ref1', sourceHandle: 'out', target: 'duo-stage', targetHandle: 'in', animated: true, style: { stroke: '#f9a8d4' } },
    { id: 'e-duo-ref2', source: 'duo-ref2', sourceHandle: 'out', target: 'duo-stage', targetHandle: 'in', animated: true, style: { stroke: '#f9a8d4' } },
    { id: 'e-duo-aud', source: 'duo-audio', sourceHandle: 'out', target: 'duo-stage', targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-duo-out', source: 'duo-stage', sourceHandle: 'out', target: 'duo-stitch', targetHandle: 'in', animated: true, style: { stroke: '#f472b6' } },
  ];
  const missing = [];
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: 'bot-duo',
    name: '👥 双人bot导演台 · 两人物交替出镜',
    note: '两个「👤 人物图 1 / 2」节点各传一张人物照并连到导演台（先连=图1），点「按 MP3 拆分镜」后默认镜1/3/5 用图1、镜2/4/6 用图2；每镜都能手动切换人物，改完点该镜 ▶ 重跑即可。逐镜跑完自动拼成一条长视频。',
    workflowId,
    nodes,
    edges,
    shots: [],
    assets: {
      image: null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, turbo: true, steps: 4,
      seed: 2026112601, useLyrics: false, burnSubs: false, duration: 0,
      scene: '',
    },
    missing,
  };
}

/** Pika H3 Flex 6 步版 bot 导演台：工作流 H3_Preview_PikaFlex_6step 的模型链
 *  （fl2va int8 + Pika Flex fl2va LoRA + lcm + 6 步 ManualSigmas），
 *  叠加 bot 的音频驱动结构（ReferenceToVideo + AudioDrive + AudioCrop）。
 *  步数固定 6，前端只调分辨率/清晰度。 */
function botPika6({ workspace, workflowId = 'Minimax+H3+bot+Pika6' }) {
  const assetsDir = path.join(workspace, 'assets');
  const audio = firstFile(assetsDir, (f) => /\.(mp3|m4a|wav)$/i.test(f));
  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const nodes = [
    node('pika-ref', 'refimage', '👤 人物参考图', -380, 80),
    node('pika-audio', 'audio', '① 歌曲 MP3', 0, 80),
    node('pika-stage', 'pikastage', '🎞 Pika6 bot 导演台', 360, 80, {
      workflowId,
      audioStart: '0:00',
      shotSeconds: 8,
      shotCount: '',
      megapixels: 0.6,
      steps: 6,
      aspect: '9:16 (Portrait Widescreen)',
      baseSeed: 2026112901,
      autoStitch: true,
      title: '',
      fade: 0.6,
      outputName: 'Pika6botMV_长视频',
      shots: [],
    }),
    node('pika-stitch', 'stitch', '⑩ 拼接成片（可选）', 900, 80, {
      start: '0:00', title: '', fade: 0.6, outputName: 'Pika6botMV_长视频_拼接',
    }),
  ];
  const edges = [
    { id: 'e-pika-ref', source: 'pika-ref', sourceHandle: 'out', target: 'pika-stage', targetHandle: 'in', animated: true, style: { stroke: '#f9a8d4' } },
    { id: 'e-pika-aud', source: 'pika-audio', sourceHandle: 'out', target: 'pika-stage', targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-pika-out', source: 'pika-stage', sourceHandle: 'out', target: 'pika-stitch', targetHandle: 'in', animated: true, style: { stroke: '#38bdf8' } },
  ];
  const missing = [];
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: 'bot-pika6',
    name: '🎞 Pika6 bot 导演台 · Pika H3 Flex 6 步',
    note: '在「👤 人物参考图」节点里传一张人物照（已连到导演台），按 MP3 拆分镜后逐镜生成。工作流取自 H3_Preview_PikaFlex_6step 的模型链（fl2va int8 + Pika Flex LoRA + lcm + 6 步 ManualSigmas），保留音频驱动口型。步数固定 6，只能调清晰度（MP）；产物前缀 pikastage，8 秒镜约 3 分钟。',
    workflowId,
    nodes,
    edges,
    shots: [],
    assets: {
      image: null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, turbo: true, steps: 6,
      seed: 2026112901, useLyrics: false, burnSubs: false, duration: 0,
      scene: '',
    },
    missing,
  };
}

/** 故事画布（两个独立版本）：输入故事概要 → 拆镜时润色扩写到每一镜 → 逐镜生成视频。
 *  variant='pika' 锁 Pika6 6 步，variant='pi' 锁 pi-H3 2 步 DWD + Sage；
 *  节点类型、产物前缀、输出名都分开，两条链可以并存，不用再回滚切换。
 *  扩写逻辑在前端 src/story.ts，节点结构与 botPika6 同构。 */
function storyBotCanvas({ workspace, variant = 'pi' }) {
  const isPika = variant === 'pika';
  const workflowId = isPika ? 'Minimax+H3+bot+Pika6' : 'Minimax+H3+bot+piH3-DWD2';
  const prefix = isPika ? 'storypika' : 'storypi';
  const kind = isPika ? 'storypikastage' : 'storypistage';
  const label = isPika ? '📖 故事 Pika 画布' : '⚡ 故事 pi 画布';
  const steps = isPika ? 6 : 2;
  const videoName = isPika ? 'StoryPikaMV_长视频' : 'StoryPiMV_长视频';
  const assetsDir = path.join(workspace, 'assets');
  const audio = firstFile(assetsDir, (f) => /\.(mp3|m4a|wav)$/i.test(f));
  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const sampleStory = '深夜，一名旅人独自走在雨后的旧街。街灯昏黄，影子被拉得很长。他在一家老店门前停下脚步，抬头望见窗里透出的暖光。犹豫片刻，他轻轻推开那扇门。店里的人抬起头，两人目光相遇，都愣住了。多年未见的老友，终于在这一刻重逢。';

  const nodes = [
    node(`${prefix}-ref`, 'refimage', '👤 人物参考图', -380, 80),
    node(`${prefix}-audio`, 'audio', '① 歌曲 MP3', 0, 80),
    node(`${prefix}-stage`, kind, label, 360, 80, {
      workflowId,
      synopsis: sampleStory,
      audioStart: '0:00',
      shotSeconds: 8,
      shotCount: '',
      megapixels: 0.6,
      steps,
      aspect: '9:16 (Portrait Widescreen)',
      baseSeed: 2026112901,
      autoStitch: true,
      title: '',
      fade: 0.6,
      outputName: videoName,
      shots: [],
    }),
    node(`${prefix}-stitch`, 'stitch', '⑩ 拼接成片（可选）', 900, 80, {
      start: '0:00', title: '', fade: 0.6, outputName: `${videoName}_拼接`,
    }),
  ];
  const edges = [
    { id: `e-${prefix}-ref`, source: `${prefix}-ref`, sourceHandle: 'out', target: `${prefix}-stage`, targetHandle: 'in', animated: true, style: { stroke: '#f9a8d4' } },
    { id: `e-${prefix}-aud`, source: `${prefix}-audio`, sourceHandle: 'out', target: `${prefix}-stage`, targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } },
    { id: `e-${prefix}-out`, source: `${prefix}-stage`, sourceHandle: 'out', target: `${prefix}-stitch`, targetHandle: 'in', animated: true, style: { stroke: isPika ? '#38bdf8' : '#fbbf24' } },
  ];
  const missing = [];
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: isPika ? 'story-pika' : 'story-pi',
    name: isPika ? '📖 故事 Pika 画布 · Pika6 6步' : '⚡ 故事 pi 画布 · pi-H3 2步 DWD + Sage',
    note: isPika
      ? '故事概要 → 润色扩写到每一镜 → 逐镜生成。固定 Pika H3 Flex fl2va + lcm + 6 步 ManualSigmas，产物前缀 storypika，约 3 分钟/镜。想试 2 步 DWD 请用顶部「⚡ 故事 pi 画布」。'
      : '故事概要 → 润色扩写到每一镜 → 逐镜生成。固定 pi-H3 2步 DWD + Sage（euler + pi-Flow + DWD Decode），产物前缀 storypi，实测约 3 分钟/镜。想要 Pika6 6 步原版请用顶部「📖 故事 Pika 画布」。',
    workflowId,
    nodes,
    edges,
    shots: [],
    assets: {
      image: null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, turbo: true, steps,
      seed: 2026112901, useLyrics: false, burnSubs: false, duration: 0,
      scene: '',
    },
    missing,
  };
}

const storyPikaBot = ({ workspace }) => storyBotCanvas({ workspace, variant: 'pika' });
const storyPiBot = ({ workspace }) => storyBotCanvas({ workspace, variant: 'pi' });
/** 旧入口兼容：外部保存的 /api/presets/story-bot 链接仍可用，落到 pi 版 */
const storyBot = ({ workspace }) => ({
  ...storyBotCanvas({ workspace, variant: 'pi' }),
  id: 'story-bot',
  name: '📖 故事 bot 画布（旧入口 → 故事 pi 画布）',
});

/** 默认分镜台流程画布：①参考图 ②MP3 ③歌词 → ④节拍分析 → ⑤分镜台 → ⑥首帧图 → ⑦H3 逐镜 → ⑧合成
 *  与默认初始画布同构，区别是素材已经绑好、参数按工作区常见值收口，载入即可点「分析」开跑 */
function storyboardFlow({ workspace }) {
  const assetsDir = path.join(workspace, 'assets');
  const projDir = path.join(workspace, 'mv_bot_1125');

  const image = path.join(projDir, 'character.png');
  const imageOk = fs.existsSync(image) ? image : firstFile(assetsDir, (f) => f.startsWith('image_') && /\.(png|jpe?g|webp)$/i.test(f));
  const audio = firstFile(assetsDir, (f) => f.startsWith('audio_') && /声声慢/.test(f)) || firstFile(assetsDir, (f) => f.startsWith('audio_') && /\.mp3$/i.test(f));
  const lyrics = firstFile(assetsDir, (f) => f.startsWith('lyrics') && /\.(lrc|txt)$/i.test(f))
    || firstFile(assetsDir, (f) => /\.(lrc|txt)$/i.test(f));

  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const nodes = [
    node('sb-image', 'image', '① 人物参考图', 0, 40),
    node('sb-audio', 'audio', '② 歌曲 MP3', 0, 260),
    node('sb-lyrics', 'lyrics', '③ 歌词 LRC/TXT（可选）', 0, 450),
    node('sb-analyze', 'analyze', '④ 节拍与歌词分析', 330, 200),
    node('sb-storyboard', 'storyboard', '⑤ 分镜台（可编辑）', 660, 40),
    node('sb-keyframe', 'keyframe', '⑥ 分镜首帧图', 1000, 40),
    node('sb-generate', 'generate', '⑦ H3 镜头生成', 1340, 40),
    node('sb-export', 'export', '⑧ 合成与导出', 1680, 220),
    node('sb-workflow', 'workflow', '🧩 其他工作流', 1340, 660),
  ];

  const edges = [
    { id: 'e-sb-img-analyze', source: 'sb-image', sourceHandle: 'out', target: 'sb-analyze', targetHandle: 'image', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-sb-aud-analyze', source: 'sb-audio', sourceHandle: 'out', target: 'sb-analyze', targetHandle: 'audio', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-sb-lyr-analyze', source: 'sb-lyrics', sourceHandle: 'out', target: 'sb-analyze', targetHandle: 'lyrics', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-sb-analyze-story', source: 'sb-analyze', target: 'sb-storyboard', animated: true, style: { stroke: '#a78bfa' } },
    { id: 'e-sb-story-kf', source: 'sb-storyboard', target: 'sb-keyframe', animated: true, style: { stroke: '#fb923c' } },
    { id: 'e-sb-kf-gen', source: 'sb-keyframe', target: 'sb-generate', animated: true, style: { stroke: '#f472b6' } },
    { id: 'e-sb-gen-export', source: 'sb-generate', target: 'sb-export', animated: true, style: { stroke: '#34d399' } },
  ];

  const missing = [];
  if (!imageOk) missing.push('人物参考图（workspace/assets）');
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: 'storyboard',
    name: '分镜台流程 · 分析→首帧→逐镜→合成',
    note: '默认那条完整链路：① 参考图 + ② MP3（③ 歌词可选）→ ④ 节拍分析切分镜 → ⑤ 分镜台逐镜改提示词 → ⑥ 首帧图 → ⑦ H3 逐镜生成 → ⑧ 合成。也可以直接点右上「⚡ 一键生成 MV」跑完整条。',
    nodes,
    edges,
    shots: [],
    assets: {
      image: imageOk ? { name: path.basename(imageOk), path: imageOk, url: assetUrl(imageOk, imageOk.startsWith(projDir) ? 'mv_bot_1125' : 'assets') } : null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: lyrics ? { name: path.basename(lyrics), path: lyrics, url: assetUrl(lyrics, 'assets') } : null,
    },
    params: {
      width: 864, height: 480, fps: 24, steps: 20, turbo: false,
      seed: 42, duration: 0, maxShots: 24,
      useLyrics: !!lyrics, burnSubs: !!lyrics,
      scene: '',
    },
    missing,
  };
}

/** 动作迁移画布：人物参考图 + 动作参考视频 → MiniMax H3 动作迁移工作流。
 *  工作流 Minimax+H3+动作迁移.json 由 MiniMaxH3+动作迁移.json 改造而来（秒数/fps/分辨率给默认值）。
 *  三段提示词各有分工：#10 由节点 prompt 绑定（动作目标），#11/#13 在 patch 里写死，
 *  避免通用 prompt 槽位把「主体一致性」「图像描述」两段覆盖成同一句话。 */
function motionTransfer({ workspace, workflowId = 'Minimax+H3+动作迁移' }) {
  const assetsDir = path.join(workspace, 'assets');
  const audio = firstFile(assetsDir, (f) => /\.(mp3|m4a|wav)$/i.test(f));
  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const ACTION_PROMPT = '项目目标：让图片1中的人物在图片1的原始背景和场景中，严格模仿视频1中的人物动作。最高优先级：视频1只作为动作参考，必须逐帧跟随视频1的动作节奏、肢体轨迹、身体重心、手臂摆动、腿部步伐、头部转向、姿态幅度、动作时序和镜头运动。不要使用视频1的人物身份、服装、脸部、背景或场景。不要把视频1背景带入结果。必须严格保持视频1的原始时间轴，不要时间重映射，不要提前或延后动作，不要删除中间动作帧，不要补出参考视频中没有的动作。图片1中的人物与场景是：';
  const LOCK_PROMPT = '图片1是视觉内容的最高优先级，负责人物身份、脸部五官、发型、体型、服装、颜色、材质、光照、背景、场景、构图和空间关系。生成结果必须保持图片1的人物在图片1的背景下运动，只迁移视频1的动作、姿势、身体运动、镜头节奏和时间节奏。不得保留视频1的背景，不得替换成视频1场景，不得改变图片1的环境与主体身份。不得根据图片1重新设计动作；视频1的每一段姿态变化都必须完整保留，动作起止点、速度曲线和停顿时机必须与视频1一致。';
  const DESC_PROMPT = '详细描述图片中的人物身份、脸部五官、发型、体型、服装、颜色、材质、背景、场景、光照、构图和空间关系。不要描述动作姿势，不要推测运动，不要添加新动作。直接输出结果，不超过160个字。';

  const nodes = [
    node('motion-ref', 'refimage', '👤 人物参考图', -380, 60),
    node('motion-video', 'videoref', '🎞 动作参考视频', -380, 400),
    node('motion-stage', 'workflow', '🧩 动作迁移画布', 80, 150, {
      wf: {
        workflowId,
        prompt: `${ACTION_PROMPT}人物在原场景中自然起舞，动作连贯，节奏贴合参考视频。`,
        seed: 2026120101,
        width: 0,
        height: 0,
        outputName: 'H3动作迁移',
        useImage: true,
        useAudio: false,
        useVideo: true,
        patch: {
          11: { value: LOCK_PROMPT },
          13: { value: DESC_PROMPT },
          7: { value: 8 },
          9: { value: 1024 },
          12: { value: 24 },
          14: { steps: 8 },
        },
      },
    }),
  ];
  const edges = [
    { id: 'e-motion-ref', source: 'motion-ref', sourceHandle: 'out', target: 'motion-stage', targetHandle: 'in', animated: true, style: { stroke: '#f9a8d4' } },
    { id: 'e-motion-vid', source: 'motion-video', sourceHandle: 'out', target: 'motion-stage', targetHandle: 'in', animated: true, style: { stroke: '#38bdf8' } },
  ];

  return {
    id: 'motion-transfer',
    name: '🎭 动作迁移画布 · MiniMax H3',
    note: '「👤 人物参考图」决定人物身份与背景，「🎞 动作参考视频」只提供动作/节奏；点工作流节点里的 ▶ 运行，结果自动登记到拼接节点。默认 8 秒 / 24fps / 最长边 1024 / 8 步 euler，可在节点参数面板里改。',
    workflowId,
    nodes,
    edges,
    shots: [],
    assets: {
      image: null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, steps: 8, turbo: false,
      seed: 2026120101, useLyrics: false, burnSubs: false, duration: 0,
      scene: '',
    },
    missing: [],
  };
}

/** 音乐 MV 生成器：人物图 + 背景图 + MP3 → 节奏/段落/情绪分析 → 3~8s 智能分镜 → Pika6 逐镜生成。 */
function musicMv({ workspace, workflowId = 'Minimax+H3+bot+Pika6' }) {
  const assetsDir = path.join(workspace, 'assets');
  const audio = firstFile(assetsDir, (f) => /\.(mp3|m4a|wav)$/i.test(f));
  const node = (id, kind, label, x, y, data = {}) => ({ id, type: kind, position: { x, y }, data: { kind, label, ...data } });

  const nodes = [
    node('mv-ref', 'refimage', '👤 人物参考图', -420, 60),
    node('mv-bg', 'refimage', '🖼 背景参考图', -420, 300),
    node('mv-audio', 'audio', '① 歌曲 MP3', -420, 560),
    node('mv-stage', 'musicmvstage', '🎵 音乐 MV 生成器', 40, 180, {
      workflowId,
      audioStart: '0:00',
      shotSeconds: 6,
      megapixels: 0.6,
      steps: 6,
      aspect: '9:16 (Portrait Widescreen)',
      baseSeed: 2026121101,
      autoStitch: true,
      title: '', fade: 0.6,
      outputName: 'MusicMV_成片',
      minSec: 3, maxSec: 8,
      scene: '',
      shots: [],
    }),
    node('mv-stitch', 'stitch', '⑩ 拼接成片', 620, 180, {
      start: '0:00', title: '', fade: 0.6, outputName: 'MusicMV_拼接',
    }),
  ];
  const edges = [
    // 顺序要保证：图1人物（mv-ref）先连、图2背景（mv-bg）后连，导演台按连线顺序取 ref1/ref2
    { id: 'e-mv-ref', source: 'mv-ref', sourceHandle: 'out', target: 'mv-stage', targetHandle: 'in', animated: true, style: { stroke: '#f9a8d4' } },
    { id: 'e-mv-bg', source: 'mv-bg', sourceHandle: 'out', target: 'mv-stage', targetHandle: 'in', animated: true, style: { stroke: '#93c5fd' } },
    { id: 'e-mv-aud', source: 'mv-audio', sourceHandle: 'out', target: 'mv-stage', targetHandle: 'in', animated: true, style: { stroke: '#60a5fa' } },
    { id: 'e-mv-out', source: 'mv-stage', sourceHandle: 'out', target: 'mv-stitch', targetHandle: 'in', animated: true, style: { stroke: '#34d399' } },
  ];
  const missing = [];
  if (!audio) missing.push('歌曲 MP3（workspace/assets）');

  return {
    id: 'music-mv',
    name: '🎵 音乐 MV 生成器 · 节奏/段落/情绪智能分镜',
    note: '上传人物图 + 背景图 + MP3，点「分析音乐并智能拆镜」：后端检测 BPM、段落（前奏/主歌/副歌/桥段/尾声）与情绪时间序，结合机位运镜、人物表情/动作切成 3~8 秒镜头，再走 Pika6 逐镜生成并拼接。产物前缀 musicmv。',
    workflowId,
    nodes,
    edges,
    shots: [],
    assets: {
      image: null,
      audio: audio ? { name: path.basename(audio), path: audio, url: assetUrl(audio, 'assets') } : null,
      lyrics: null,
    },
    params: {
      width: 608, height: 1056, fps: 24, steps: 6, turbo: true,
      seed: 2026121101, useLyrics: false, burnSubs: false, duration: 0, scene: '',
    },
    missing,
  };
}

module.exports = { botMvCanvas, botMvAuto, botDuo, botPika6, storyBotCanvas, storyPikaBot, storyPiBot, storyBot, motionTransfer, musicMv, storyboardFlow, SHOTS };
