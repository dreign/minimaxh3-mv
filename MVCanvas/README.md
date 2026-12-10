# MV 无限画布工作台

一个**本地运行**的无限画布软件，专门用来做歌曲 MV：把参考图、MP3、歌词拖进画布，自动分析节拍分镜、逐镜用 ComfyUI H3 生成、再铺原曲和字幕导出成片。

---

## 一、为什么选这套技术

| 层 | 选型 | 理由 |
|---|---|---|
| 画布前端 | **TypeScript + React + Vite** | 无限画布/节点编辑器是典型的高交互 UI，React 生态最成熟；TS 保证节点数据结构可靠；Vite 秒级热更新 |
| 画布引擎 | **React Flow (@xyflow/react)** | 节点拖拽、平移缩放、连线、MiniMap、自动布局开箱即用，是这类工具的事实标准；自己写 SVG 画布会浪费大量时间在交互细节上 |
| 状态 | **Zustand** | 画布节点/边、素材、分镜、任务状态集中管理，比 Context 更轻、重渲染更少 |
| 本地服务 | **Node.js 22 内置 HTTP** | Web 层零第三方依赖，启动快、部署简单；负责上传、任务调度、进度、视频 Range 流 |
| 生成层 | **Python 3.13 + 现有 `auto_mv.py`** | ComfyUI H3 调用、节拍分析、歌词配时、ffmpeg 合成已经在本机跑通，直接复用而不是重写 |
| 样式 | 原生 CSS（浅色主题） | 无 UI 库依赖，视觉可控，和你的 IDE 浅色主题一致 |

**没选什么**：PyQt/Electron（打包重、画布生态弱）、纯 HTML 单文件（状态一复杂就难维护）、FastAPI（本机 Python 没装，Node 内置模块已经够用，少一个环境）。

---

## 二、快速启动

```bash
git clone https://github.com/dreign/minimaxh3-mv.git
cd minimaxh3-mv/MVCanvas

npm install          # 首次
npm run build        # 构建前端（改过 src 后需要重新构建）
npm start            # 启动本地服务
```

浏览器打开 **http://127.0.0.1:8787**

> 开发模式：终端 1 跑 `npm start`，终端 2 跑 `npm run dev`，打开 `http://127.0.0.1:5173`，改动会热更新，API 自动代理到 8787。

**前置条件**：ComfyUI 已启动在 `127.0.0.1:8188`（页面右上角 `C` 绿灯表示连通），ffmpeg 在 PATH（`F` 绿灯）。

**路径配置**（不配也能跑，默认值按 `~` 推断；ComfyUI 装在别处时用环境变量覆盖）：

| 变量 | 作用 | 默认 |
|---|---|---|
| `COMFY_URL` | ComfyUI 地址 | `http://127.0.0.1:8188` |
| `COMFY_INPUT` | ComfyUI 输入目录（参考图/音频拷贝到这里） | `~/ComfyUI-Shared/input` |
| `COMFY_OUTPUT` | ComfyUI 输出目录（读取生成结果） | `~/ComfyUI-Shared/output` |
| `COMFY_USER_DIR` | ComfyUI `user` 目录（扫描工作流） | `~/ComfyUI-Installs/ComfyUI/ComfyUI/user` |
| `COMFY_WORKFLOW_DIRS` | 直接指定工作流目录，分号分隔（优先级最高） | — |
| `PYTHON_BIN` | 生成层 Python 解释器 | `python` |

Windows PowerShell 示例：

```powershell
$env:COMFY_INPUT = "D:\ComfyUI\input"
$env:COMFY_USER_DIR = "D:\ComfyUI\user"
npm start
```

---

## 三、界面与工作流

画布上从左到右 8 类节点，连线约束是 `素材→分析→分镜→首帧图→生成→导出`：

```
① 人物参考图 ┐
② 歌曲 MP3  ├→ ④ 节拍与场景分析 → ⑤ 分镜台 → ⑥ 分镜首帧图 → ⑦ H3 镜头生成 → ⑧ 合成与导出
③ 歌词(选填)┘
```

1. **上传素材**：参考图（正脸照，上传后默认完整显示全图、可用滑块调节预览大小）+ MP3 必填（上传后节点内可直接播放试听）；**歌词可选**（上传 `.lrc`/`.txt` 或直接粘贴）。歌词节点顶部有 **「使用歌词」开关**：关闭后即使已上传歌词也完全不用（分镜无台词、成片无字幕）；关闭后再分析会重新生成不含歌词的分镜。在「节拍与歌词分析」节点选**主题场景**：输入框上方有 18 个预设（现代舞台 / 大型演唱会 / 乐队现场 / 山水景色 / 雨夜天桥 / 赛博都市…）和「🎲 随机」按钮，点一下即填入，**默认随机抽一个**；也可以自己改（多行，每行一个场景）
2. **分析**：点「分析节拍 / 自动配时」。脚本用鼓点吸附镜头切点；有歌词时按 LRC 时间或字数配时，无歌词则按节拍 + 主题场景生成画面（无字幕）。**成片时长自动等于歌曲全长**，无需手动设置
3. **改分镜**：在「分镜台」逐镜改提示词、帧数、增删镜头；卡片显示每镜的「变化」标签（同场景内景别/光线/运镜/动作自动错开），点「🎲 重排镜头变化」可在各自场景组内重新分配。底部时间轴同步显示各镜时间和歌词，并可切换显示首帧图 / 镜头视频缩略图（悬停播放）；用 bot 导演台拆的镜头也会进时间轴（分镜台为空时自动切换来源，两边都有则可在标题旁切换）
4. **生成首帧图**：先在节点内的「横屏 16:9 / 竖屏 9:16」选方向（或下拉选具体分辨率），再点「生成 N 张首帧图」。用 H3 Image 以参考人物 + 每镜的**首帧图提示词**（静态，与视频提示词分开写）生成静态首帧，节点内以缩略图网格预览（图片完整显示不裁切，可用「预览大小」滑块调整显示尺寸、网格自动重排，不影响生成分辨率）。H3 Image 的**出图宽高也可配置**（勾选「自定义 H3 Image 出图宽高」后自由填数值，默认跟随视频尺寸），用于更大画布超采样出图。首帧是后续视频的**真实第一帧**
5. **生成镜头**：设置种子，点「生成全部镜头」。步长默认 20；勾选「4步Turbo」会自动锁定为 4 步并加载 Turbo LoRA（快约 5 倍、细节略降），取消勾选恢复 20。有首帧图时自动走 **i2v**（首帧→视频画面一致）；没有则退回 r2v（参考图直生）
6. **导出**：点「拼接 + 铺原曲 + 字幕」（歌词关闭时按钮变为「拼接 + 铺原曲（无字幕）」），完成后节点内直接播放/下载 MP4

顶部还有「⚡ 一键生成 MV」，把 2–6 步连起来自动跑完（含首帧图）。

**六项关键约定**：
- **歌词可选 + 总开关**：没有歌词也能出 MV；即使上传了歌词，也能用歌词节点的「使用歌词」开关一键关闭——关闭后歌词不参与分镜、不烧字幕，后端会忽略一切歌词来源。
- **时长 = 歌曲时长**：后端用 ffprobe 实测整首时长，忽略任何前端截断值；分镜帧数保持 H3 的 `17n+5` 栅格并补足到不短于歌曲，`finalize` 用 `-t 歌曲时长 + -shortest` 精确截断，成片与歌曲等长。
- **主题场景多行输入 + 镜头分组**：每行一个场景，可写环境（海边/舞台）、人物（歌手/观众/乐队）、镜头氛围（霓虹/复古/孤独/聚光灯）。翻译成英文后从 `Setting and environment:` / `Characters and performer styling:` / `Camera style and mood:` 三个维度写入提示词（含首帧图），未写到的维度用「跟随场景」的描述补齐；例如「海边日落，温暖」→ `Setting and environment: seaside sunset. Characters and performer styling: match the setting above. Camera style and mood: warm.`。多个场景时按行把镜头切成**连续组**，一组镜头固定一个场景，不会来回跳场；分析节点显示翻译与分组覆盖范围，⑤ 分镜台每镜显示所属场景。直接填英文则原样使用。
- **一个分镜 = 一个连续镜头，变化只发生在分镜之间**：每个分镜固定 `one continuous take with a single camera setup: no cuts, no camera-angle changes and no inserts inside this shot`，镜内不切镜头、不换机位、不插空镜（避免 H3 在一个分镜里自行切镜）。想要变化就让**不同分镜用不同机位**：每镜按全片序号错开轮换机位与景别（正面 / 左前 3/4 / 右侧 / 背后过肩 / 侧面 / 远机位…）、光线、运镜、表演动作，副歌偏全景、主歌偏近景；以 `Variation for this shot in the same scene: …` 写入提示词并同时作用于首帧图，场景与人物身份不变。段落只给氛围基调（`Section mood:`，不含机位），全片机位描述只有一套来源，不会互相打架。⑤ 分镜台显示中文变化标签、可「重排镜头变化」；⑦ 的种子 seed 参与轮换，换种子重新分析可得到另一套组合。
- **首帧图提示词与视频提示词分开写**：每镜有两套提示词，互不干扰。首帧图提示词（`shot.framePrompt`，只给 H3 Image）写静态画面——机位/景别前置并补一句构图覆盖（`framing: extreme close-up …, so the eyes fill most of the frame; light: …`）、人物造型、场景、定格动作，末尾 `Still frame, a single frozen moment, no motion blur, sharp focus`；视频提示词（`shot.prompt`，只给 H3 视频）写机位 + 运镜 + 音景 + 镜内不切镜头。首帧不再从视频提示词截取，所以 `dolly-in / push-in / tracking` 这类运镜不会污染静帧（后端对老数据仍保留退化逻辑：剥掉运镜/音景后再补静态尾巴）。⑤ 分镜台每镜有「🖼 首帧图提示词」「🎞 视频提示词」两个文本框分别编辑，「重排镜头变化」会同时替换两套提示词里各自的变化句。

**横屏 / 竖屏**：「分镜首帧图」和「H3 镜头生成」两个节点都有同一个方向选择器（▭ 横屏 16:9 / ▯ 竖屏 9:16），加上分辨率下拉可细分。横屏有 864×480 / 736×416 / 608×352，竖屏 9:16 有 480×864 / 544×960 / 608×1080；⑦ 节点还新增「视频宽高」两个数字框，可**直接填任意宽高**（256–2048，失焦或点「应用」生效，自动对齐到 32 的倍数），不再局限于预设。两处尺寸双向联动（同一份参数），首帧图、视频、最终成片自动贯通。

**H3 Image 出图尺寸可配置**：⑥ 节点默认让 H3 Image 以视频尺寸出图；勾选「自定义 H3 Image 出图宽高」后可单独填写出图宽/高（256–2048，自动对齐到 32 的倍数——ComfyUI 的 H3 节点 width/height 步长就是 32），另带「×2」（按视频尺寸两倍超采样）与「同视频」快捷按钮。自定义尺寸只作用于 `MiniMaxH3ImageConditioning` 与参考图 resize，**保存前会自动缩放回视频尺寸**（`ImageScale`，比例不同时中心裁切），因此 `keyframes_meta.json` 记录的仍是视频尺寸，i2v 校验照常通过。建议与视频保持相同宽高比；尺寸越大细节越好，但更慢、更占显存，改动后需重新生成首帧图。

> 注意：首帧图是视频的真实第一帧，尺寸必须与视频一致。**切换方向/分辨率后，已生成的首帧图会自动作废**（节点会提示「旧首帧图已作废，请重新生成」）；后端也会校验 `keyframes_meta.json` 里的尺寸，不符时退回 r2v，不会出现「选了竖屏却用横屏首帧」的错配。

画布可自由拖动、滚轮缩放、框选、MiniMap 导航；「保存画布 / 加载画布」可把整个工程（含素材路径、分镜、参数）导出为 JSON。

**节点删除**：节点标题栏右侧 `✕` 删除单个节点；选中节点/连线后按 `Delete` / `Backspace`，或点顶部「✕ 删除选中」批量删除。删除节点会连带清理挂在它身上的连线（不留悬空边）。每次删除都会在底部提示条给一次「撤销」（也可 `Ctrl+Z`），节点按原位置恢复、连线一并回来。输入框/下拉框内打字与退格不受影响。实现在 `store.removeNodes/removeEdges/undoDelete`（`lastDeleted` 单步快照），键盘监听在 `App.tsx`。

### ⑨ 其他工作流（把 ComfyUI 里的工作流做成选项）

除了 MV 这条主线，画布右下角还有一个独立节点 **🧩 其他工作流**：它**自动扫描** ComfyUI 的工作流目录，把里面的 `.json` 全部变成下拉选项，选中即可直接跑，不用打开 ComfyUI 界面。

```
默认扫描：ComfyUI/user/default/workflows  +  ComfyUI/user/workflows
覆盖方式：环境变量 COMFY_WORKFLOW_DIRS="D:/wf1;D:/wf2"（分号分隔）
```

- **自动绑定**：扫描时按节点类型识别可供画布填充的槽位——`LoadImage`→参考图、`LoadAudio`→歌曲、文本节点（`text/prompt/value`）→提示词、`seed`→种子、`width/height`→宽高。节点里只显示该工作流**真正有的**槽位，改一下勾选就能决定是否覆盖（图片/音频会自动拷进 ComfyUI 的 input 目录）。
- **可选项**：每个工作流显示节点数、更新时间、缺失插件（如 `SetNode/GetNode`）提示；换工作流不用重启服务，点 `↻` 重新扫描即可（新丢一个 json 进去立刻出现在列表里）。
- **执行**：UI 工作流 → API prompt 自动转换（含 rgthree Label/Note 跳过、seed 的 `control_after_generate` 跳过、VHS 字典式 widgets），提交到 ComfyUI 后轮询 `/history`，输出文件自动拷到 `workspace/outputs/` 并在节点里播放/下载。
- **节点参数面板**：节点下半部分有「⚙ 节点参数」，按 ComfyUI 的 `/object_info` 把工作流里**每个节点**的 widget 参数渲染成表单——下拉（枚举）、数字（带 min/max/step）、勾选框、文本框/多行文本自动区分；只列真正可改的项（连线驱动的输入、已被上方图/音/提示词/种子/宽高接管的项会自动隐藏），支持搜索、按节点折叠、改动项高亮与单项 `↺` 还原、整条工作流「重置」。改完直接点运行，值就以 `patch` 形式提交，并且按工作流分别存 localStorage，刷新/重开还在。
- **兜底**：非常规参数也能用请求里的 `patch`（`{ "节点id": { "输入名": 值 } }`）直接覆盖，等价于手动改节点——面板就是这个 patch 的可视化版本。
- **每个节点独立绑定**：工作流节点也可以自带配置（`node.data.wf = { workflowId, patch, prompt, seed, width, height, outputName, refImage2, refImage2Name }`）。有这份配置时，节点的下拉框与参数面板只读写自己这一份，不再碰全局选中项——所以同一张画布上可以放 4 个都用 `Minimax+H3+bot` 的节点，各自截取歌曲不同的 8 秒，互不干扰。`refImage2` 是第二张参考图（可选，接到 `ref_images.ref_image_1`）。

### 📽 分镜台流程预设（默认那条链路）

顶部 **📽 分镜台流程**（`GET /api/presets/storyboard`）把默认画布（① 参考图 → ④ 节拍分析 → ⑤ 分镜台 → ⑥ 首帧图 → ⑦ 逐镜生成 → ⑧ 合成，② MP3 / ③ 歌词挂 ④）直接铺好，并且**素材已绑定**：

- 图取 `workspace/mv_bot_1125/character.png`（没有就用 `assets` 里最新的 `image_*`），歌取 `assets` 里的《声声慢·戏腔版》，歌词取最新的 `lyrics_*`（没有则 `useLyrics=false`）。
- 参数按常规档：864×480 / 24fps / 20 步 / `duration=0`（整首）/ `maxShots=24`；勾 Turbo 自动转 4 步。
- 和 `bot-mv`、`bot-mv-auto` 平级：这套走分镜台逐镜编辑，那两套走 `Minimax+H3+bot` 数字人口播。

### ⑩ 拼接成片 + bot MV 画布（按钮已移除）

**🎬 bot MV 画布**按钮已从工具栏移除；`GET /api/presets/bot-mv` 预设与已保存的画布仍保留，下面是它的结构说明：

| 节点 | 内容 |
|---|---|
| ① 角色参考图 | 自动指向 `workspace/mv_bot_1125/character.png` |
| ② 歌曲 MP3 | 自动指向 `workspace/assets` 里的《声声慢·戏腔版》 |
| 镜1–镜4 | 4 个「其他工作流」节点，都用 `Minimax+H3+bot`，各自 patch：`AudioCrop` 1:28–1:36 / 1:36–1:44 / 1:44–1:52 / 1:52–2:00、独立 seed、独立 `filename_prefix`，提示词按「中景推近→近景特写→侧光爆发→拉远全景」写好 |
| ⑩ 拼接成片 | 收口节点：按连线顺序取 4 段输出，铺原曲对应起点，可选片名与淡入淡出 |

- **拼接**：`POST /api/stitch`（`server/stitch.cjs`）用 ffmpeg 把各段先 `scale/pad/fps` 统一到同一规格再 `concat`，音轨按 `start` 截取并补静音到总长，可选 `drawtext` 片名（默认微软雅黑，`MV_FONT_PATH` 可覆盖）与淡入淡出；同步返回 `url/width/height/duration`，节点里直接播放/下载。4×8 秒竖屏实测 **1.4 秒**出片。
- **收片逻辑**：工作流节点跑完会把 `result.primary` 写进 `store.wfResults[nodeId]`，拼接节点顺着入边取（连线顺序即拼接顺序）；没有任何连线结果时，可以手动从 `workspace/outputs` 里挑 MP4，按加入顺序拼。
- **画布持久化**：节点/连线变化会防抖 300ms 写进 `localStorage["mvcanvas.canvas.v1"]`，刷新页面不会再被打回初始流程；`保存画布` 仍然导出完整 JSON（含素材、参数、分镜）。

### ⑪ bot 导演台（按 MP3 时长自动拆分镜 → 逐镜 bot → 一条长视频）

顶部 **🧭 bot 导演台**（`GET /api/presets/bot-mv-auto`）是单节点方案，不用再手摆 4 个镜头节点：

| 能力 | 说明 |
|---|---|
| 真实时长 | 进节点就对 MP3 调 `GET /api/probe`（ffprobe），顶部显示「音频 144.2s / 可用 144s」 |
| 自动拆分 | 点「🧩 按 MP3 拆分镜」，按「截取起点 + 截取时长 + 每镜秒数」算 N 镜；截取时长留空＝做到歌曲结尾，镜数留空＝按每镜秒数铺满，手填镜数则均分 |
| 运镜系统 | 景别（8）× 机位（5）× 镜头运动（15）= **600 种组合**（只用水平机位与水平运镜，不做俯拍/仰拍/升降），按「风格（混搭/叙事/情绪/舞台）× 幅度（稳/中/大）」挑选。**每种风格有自己的景别池**（`STYLE_SIZES`）：叙事＝近景/半身/中景/中全景为主 + 约 2/9 全景或大全景，情绪＝特写为主 + 偶尔中全景，舞台＝全景为主，混搭＝八种全覆盖；相邻两镜不撞景别与机位、无固定周期。`{motion}` / `{size}` / `{angle}` / `{move}` 四个占位符可拆用。支持「🎲 重排运镜」（全局，保留区间与种子）和单镜重抽 |
| 场景预设 | 18 个适合 MV 的场景（现代舞台 / 大型演唱会 / 乐队现场 / 山水景色 / 雨夜天桥 / 赛博都市…）+「🎲 随机」，**默认随机抽一个**。场景写进每镜提示词的 `{scene}` 占位符，随节点持久化；要换场景点选后再「🧩 按 MP3 拆分镜」重建提示词 |
| 逐镜参数 | 每镜独立 `AudioCrop` 区间、独立 `noise_seed`、独立 `filename_prefix`；节点角色（AudioCrop / ResolutionSelector / noise_seed / VHS_VideoCombine）按**节点类型**定位，工作流改版 id 变了也不怕 |
| 素材自动绑定 | 拆镜时把画布上的人物图 / MP3 **快照进每一镜**（`refImage` / `refImage2` / `audio` + 名称），每镜各自记住素材版本，换上游素材不改已拆的镜、重跑可复现。展开某镜 →「本镜素材」可「换图 / 换音频 / 跟随画布」，只影响本镜；`runOnce` 取该镜绑定、空值回退画布素材，改完点 `▶` 即用新素材重跑。双人版 `person` 仍决定图1/图2（两张都快照，换人不丢素材） |
| 串行执行 | ComfyUI 单队列：逐镜提交 + 1.5s 轮询，单镜进度条实时更新，可 ⏹ 停止，也可只重跑某一镜 |
| 断点续跑 | 停止/报错/刷新后按钮变「⏵ 继续生成（剩 k 镜 · 从镜 n）」，只跑未完成的镜；中断时服务端还在跑的那一镜会按 `runId` **接回原任务**，不重复占 GPU。停止的镜标记为 `paused`（橙色），真实错误标红，两种都能被继续接手 |
| 失败自愈 | 单镜失败（显存紧、ComfyUI 重启、8787 轮询断线）先按「失败自动重试（次）」（默认 **3**）**退避重试**（2s→5s→10s，每次换种子 +101），期间仍先试着接回服务端那次任务；次数用尽就把这镜标成 `skipped`（灰虚线）**自动跳过、继续下一镜**，不再整条流水线卡死。连着 3 镜都失败会判定为环境问题、停下并提示检查 ComfyUI。跳过的镜点 `▶` 或「继续生成」可单独补齐，补齐后再合成（缺镜会让后面画面整体前移、音画错位，所以不自动合成）。逻辑抽在 `src/retry.ts`，`retry-test.mjs` 覆盖 26 条断言 |
| 自动合成 | 全部 done 后自动 `POST /api/stitch`（可关），铺原曲起点、片名、淡入淡出，输出一条长视频 |
| 下游可选 | 已完成的分镜会展开给「⑩ 拼接成片」，连过去可换起点/片名再拼一版 |
| 速度档 | 「⚡ 极速 / ⚖ 均衡 / 🎬 高质」一键切「采样步数 + 清晰度」，节点里实时给出「≈ 几分/镜 · 全片多久」 |

- **为什么默认每镜 8 秒**：`AudioCrop` 只吃整秒，H3 长度栅格是 `17n+5`——24fps 下 8 秒 = 192 帧正好对齐，误差 0；换其它秒数会有几帧补偿，长视频里逐镜累计可能导致口型漂移。
- **规模参考**：整首 144 秒 ≈ 18 镜 × 8 秒；单镜 608×1056 约 4.1–4.4 分钟，全片约 **1.3 小时 GPU**（节点里直接显示预估）。
- **两条链路都支持续跑**：导演台靠每镜的 `runId` 接回；`⑦ H3 镜头生成` / `⑥ 分镜首帧图` 走服务端 `resume:true` —— `cmd_generate` 跳过 `shots/shot_XX.mp4`、`cmd_keyframes` 跳过 `keyframes/keyframe_XX.png`（>4KB/>1KB 视为有效），只补缺失的，最后仍写完整的 `generate_meta.json` / `keyframes_meta.json`。

### 👥 双人bot导演台（`GET /api/presets/bot-duo`）

工具栏 **👥 双人bot导演台** 载入「👤 人物图 1 / 👤 人物图 2 → 双人导演台 → 拼接」，MP3 在歌曲节点上传。它与单人导演台共用同一套实现（`BotStageNodeInner` 的 `duo` 开关），只是参考图与选人逻辑不同：

| 差异点 | 说明 |
|---|---|
| 两张人物图 | 用两个独立的 **`refimage`（👤 人物参考图）节点**各装一张图，连线到导演台；**按连线顺序编号，先连=图1、后连=图2**（`nodeData.duoSwap` 可对调），**不依赖素材区参考图**；两张都就绪才能生成 |
| 交替分配 | 点「🧩 按 MP3 拆分镜」时按镜号奇偶交替：镜1/3/5 → 图1，镜2/4/6 → 图2，写入每镜的 `person` 字段 |
| 手动选人 | 每镜显示「本镜人物 👤图1 / 👤图2」切换按钮，点选即改 `person`；改完点该镜 ▶ 重跑生效（提示词与区间不变） |
| 注入方式 | 每镜只把选中人物的图作为主参考图传给 `runWorkflow.image`（→ `ref_image_0`），`image2` 传 null——**不让两人同框**，避免特征混合。提示词的「图1中的人物」即指本镜主图，无需手改 |
| 输出命名 | ComfyUI 侧 `duostage/S<n>`，服务端产物 `duostage_S<n>_*.mp4`，与单人版分开 |

运镜、场景、种子、速度档、断点续跑、自动拼接、时间轴镜像（带 `person` 字段）等全部沿用单人导演台，行为一致。

### 🎞 Pika6 bot 导演台（`GET /api/presets/bot-pika6`）

工具栏 **🎞 Pika6 bot 导演台** 载入「歌曲 MP3 → 🎞 Pika6 导演台 → 拼接」，走工作流 **`Minimax+H3+bot+Pika6`**（第三个 `BotStageNodeInner` 变体，`pika` 开关）。

| 项目 | 说明 |
|---|---|
| 模型链 | 取自 `H3_Preview_PikaFlex_6step`：`minimax_h3_fl2va_pruned_int8_convrot` + `pika_h3_flex_fl2va_v1_bf16`（strength 1.0）+ `qwen3vl_32b_minimax_h3_nvfp4_awq` CLIP + `minimax_h3_video_vae_int8_convrot` |
| 采样 | `KSamplerSelect = lcm` + **ManualSigmas 6 步**（`1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0`），取代 BasicScheduler |
| 音频驱动 | 结构与 4 步 bot 完全一致：ReferenceToVideo → `VRGDG_MiniMaxH3AudioDrive` → AudioCrop（按镜截取），口型跟随原曲 |
| 人物图 | 用独立的 **`refimage`（👤 人物参考图）节点**（与双人版同一套），上传一张后连线到导演台，取**先连的那一张**；`image2` 仍传 null |
| 可调项 | 步数写死（前端只读显示「6 步（固定）」），`patchFor` **不 patch `roles.sched`**；速度档只切清晰度（0.45 / 0.6 / 0.75 MP）；种子、宽高比、提示词、运镜、场景照常可改 |
| 产物 | ComfyUI `pikastage/S<n>` → 服务端 `pikastage_S<n>_*.mp4` |
| 实测 | 8 秒 / 0.6MP：直连 ComfyUI 178s，经 8787 265s；画质与人物一致性正常，口型正常 |

> 该工作流由 `Minimax+H3+bot.json` 改造生成（节点 id 保持 177/115/129/142 等不变，`roles` 定位沿用），文件在 ComfyUI 的 `user/default/workflows/Minimax+H3+bot+Pika6.json`，可在 ComfyUI 里直接打开对照。

**实现位置**：`src/nodes/index.tsx` 的 `BotStageNodeInner({ duo, pika })` + 导出（`BotStageNode` / `DuoStageNode` / `PikaStageNode`）、`nodeTypes.duostage` / `nodeTypes.pikastage`；`src/store.ts` 的 `NodeKind`；`src/App.tsx` 的节点菜单/预设按钮/配色；`server/presets.cjs` 的 `botDuo()` / `botPika6()` + `server/server.js` 预设路由。

### 📖 故事画布（两个独立版本：`story-pika` / `story-pi`）

工具栏 **📖 故事 Pika 画布**（`GET /api/presets/story-pika`）和 **⚡ 故事 pi 画布**（`GET /api/presets/story-pi`）各载入一条「👤 人物参考图 + 歌曲 MP3 → 故事画布 → 拼接」。两者都是 `BotStageNodeInner({ story, storyChain })` 的变体，共用同一套故事扩写逻辑，但**各自锁死模型链、节点类型与产物前缀，不再需要在节点里切换/回滚**：

| 画布预设 | 节点 `type` | 工作流 | 默认步数 | ComfyUI 前缀 | 服务端产物 | 实测 |
|---|---|---|---|---|---|---|
| `story-pika` | `storypikastage` | `Minimax+H3+bot+Pika6` | 6（ManualSigmas 写死） | `storypika/S<n>` | `storypika_S<n>_*.mp4` | 约 178s/镜 |
| `story-pi` | `storypistage` | `Minimax+H3+bot+piH3-DWD2` | 2（pi-Flow + DWD Decode） | `storypi/S<n>` | `storypi_S<n>_*.mp4` | 196s/镜 |

旧入口 `GET /api/presets/story-bot` 仍可用（落到 pi 版）；老画布里的 `storystage` 节点照旧渲染，保留模型链下拉。两条画布都**不手写每镜提示词，而是写一段故事概要，拆镜时自动润色扩写到每一镜**。

| 项目 | 说明 |
|---|---|
| 故事概要 | 画布节点里的 `synopsis` 文本框（预设自带一段 106 字示例，可直接改写）；必填，拆镜前会校验 |
| 拆镜 | 点 **🧩 拆镜并改写故事**：按 MP3 时长算出镜数（同导演台规则：整秒、每镜秒数、镜数），再把概要扩写到 n 段 |
| 扩写算法 | `src/story.ts`：`splitStoryUnits` 按句读切分（长句按逗号再切）→ `expandStory` 按镜数分配种子（单位多则合并、单位少则把事件展开成连续多镜），每镜套「起承转合」引导词 + **实景背景 + 道具 + 虚化配角 + 光线 + 人物动作**，补成有画面层次的分镜描述；同 seed 可复现、相邻引导词不重复 |
| 场景与配角 | `SCENE_KEYWORDS` 从概要里的街/店/窗/门/雨/灯/海/山/信/雪等词抽对应实景，未命中用通用背景池；每镜必带一件道具；多人语义（老友/相遇/人群等）时约 72% 镜头加虚化路人、单人故事约 34%；`CLOSE_BACKGROUNDS`/`CLOSE_PROPS` 让大特写/近景只用近身元素，不放远景人群；配角一律不给脸与服装细节，避免串脸 |
| 提示词 | `DEFAULT_STORY_PROMPT` 用 `{story}` 占位符，顺序是「人物 → 演唱 → `{motion}` → `{story}`」——**演唱句必须紧跟人物描述**，排在长故事之后时人物会全程闭嘴（音频驱动正常，是这句被淹没）；景别/机位同样前置，否则会被长故事描述淹没导致景别不生效；`fillStoryTemplate` 在**全景/大全景**时把「严格保持脸型、眉形、眼睛、鼻梁与唇形不变」替换成「保持服装、发型与整体造型」（远景五官看不清，强求脸型细节会把人物拉大、远景变中景）、把「浅景深」换成「深景深」，并用大件道具（`WIDE_PROPS`）与全身动作（`WIDE_ACTIONS`）——「指间捏钥匙」「眼角笑意」这类近景语言会把镜头拉近；人物固定「图1中的人物」，不写死性别/服装，不写「字幕/水印/入画/角度」等会诱发伪字幕的词；尾句正向描述「背景、道具与远处的人影自然融入画面」，旧画布载入时 `upgradeStoryTemplate` 自动替换掉压制场景的「画面纯净无多余元素」，把 `{motion}` 提到 `{story}` 前，并把旧的句尾演唱句搬成前置的 `SING_CORE`（bot 导演台走 `upgradeSingClause` 同样处理） |
| 景别与参考图 | 实测：**参考图的构图决定成片构图**。同一段「全景」提示词，大头特写参考图出半身近景，全身立绘参考图出完整全身+街道全景（4 步 turbo 与 Pika6 表现一致，不是 Pika6 特有）。要拍全景多的片子，参考图用全身图（人物占画面 70–90%）；只要中近景用大头照 |
| 单镜改写 | 展开某镜 →「本镜故事（可单独改写）」框改文字，只影响本镜；提示词里的旧故事片段会原地替换。改后点该镜 ▶ 重跑即可 |
| 重排运镜 | 🎲 只换景别/机位/运动，`applyMotion` 用 `shot.story` 重拼提示词，不会覆盖故事 |
| 产物 | 按画布取 `storypika/S<n>` 或 `storypi/S<n>` → 服务端 `storypika_S<n>_*.mp4` / `storypi_S<n>_*.mp4`；旧 `storystage` 产物仍可读取，三者与 Pika6 导演台、4 步 turbo 版都分开 |
| 其余 | 参考图取上游 `refimage`（先连那张）、音频驱动、断点续跑、自动拼接、时间轴镜像等全部沿用单人/Pika6 导演台 |

**实现位置**：`src/story.ts`（`splitStoryUnits` / `expandStory` / `fillStoryTemplate` / `DEFAULT_STORY_PROMPT`）；`src/nodes/index.tsx` 的 `BotStageNodeInner({ story, storyChain })` + `StoryPikaStageNode` / `StoryPiStageNode`（`StoryStageNode` 为旧画布兼容）+ 故事概要/单镜故事 UI + `storyPrefix`；`src/store.ts` 的 `NodeKind.storypikastage` / `storypistage`；`src/App.tsx` 的节点菜单/预设按钮/连线规则/配色；`server/presets.cjs` 的 `storyBotCanvas({ variant })` / `storyPikaBot()` / `storyPiBot()` + `server/server.js` 预设路由。

### 🎵 音乐 MV 生成器（`GET /api/presets/music-mv`）

「👤 人物参考图 + 🖼 背景参考图 + ① 歌曲 MP3 → 🎵 音乐 MV 生成器 → ⑩ 拼接」。生成器是 `BotStageNodeInner({ music, pika })` 变体：锁定 Pika6 6 步、产物前缀 `musicmv`；**背景参考图（图2场景）用独立 `refimage` 节点连线进来**（第2个连入），与人物图一致，节点内上传仅作老画布兼容。

| 环节 | 实现 |
|---|---|
| 音乐分析 | `server/music_analyze.py`：ffmpeg 解码 + 纯 Python FFT 分频段能量 → onset/Kick-Snare-Hihat → BPM/节拍相位；段落（intro/verse/prechorus/chorus/bridge/outro）与情绪四象限。`POST /api/music-analyze` 返回时间序 |
| 智能分镜 | `src/music.ts` `buildMusicShots()`：按段落边界与强鼓点切成 3~8 秒镜（可调），每镜配段落/情绪/表情/动作 + `motion.ts` 的景别机位运镜，生成前置演唱句的提示词 |
| 🧍 锁1·人物姿态锁定 | 节点开关 `poseLock`：切到 `POSE_LOCK_MUSIC_PROMPT`，身体站姿/坐姿/朝向/重心严格保持参考图，允许面部表情 + 手指手腕小幅动作，口型随 MP3，运镜固定；关闭则按音乐情绪自由表演。切换自动换默认模板，手改模板不覆盖 |
| 🖼 锁2·背景图锁定 | 节点开关 `bgLock`：场景严格取自背景参考图，「场景预设」失效（UI 划掉），背景句换 `BG_LOCK_CLAUSE`（不出现图2以外新场景），`stripScene()` 清掉景别文案里写死的街道/建筑/店铺/行人/屋顶词；两锁可独立或组合开 |
| 连续生成 | 「从镜 N 连续生成到末镜」按钮：`runShots(shots[i>=N-1])`，从起点镜跑到最后一镜，已完成的自动跳过 |
| 双参考图 | 图1人物、图2背景都由上游 `refimage` 节点连线进来（第2个连入的是背景），写进 `shot.refImage2`，`runWorkflow({ image, image2 })` 后由 `workflow_lib.attachExtraRefImage` 接到 `MiniMaxH3ReferenceToVideo.ref_image_1`；节点内上传仅老画布兼容 |
| 生成/拼接 | 复用导演台逐镜运行：断点续跑、重试 3 次跳过、逐镜换素材/提示词、自动铺原曲拼接 |

**实现位置**：`src/music.ts`、`server/music_analyze.py`、`src/nodes/index.tsx` 的 `MusicMvStageNode`、`src/store.ts` 的 `NodeKind.musicmvstage`、`App.tsx` 按钮与连线规则、`server/presets.cjs` 的 `musicMv()`、`server/server.js` 的 `music-mv` / `music-analyze` 路由。

### 🎭 动作迁移画布（`GET /api/presets/motion-transfer`）

顶部 **🎭 动作迁移画布** 载入「👤 人物参考图 + 🎞 动作参考视频 → 🧩 动作迁移画布」。工作流 `Minimax+H3+动作迁移`（项目根目录与 ComfyUI workflows 目录各一份）由 `MiniMaxH3+动作迁移.json` 改造，把秒数/fps/分辨率/步数给了可直接运行的默认值。

| 项目 | 说明 |
|---|---|
| 人物图 | `refimage` 节点 → `LoadImage` #8：人物身份、脸、服装、背景的唯一来源；`WorkflowNode.onRun` 从上游节点取图（没有 refimage 连线才回退全局素材区），缺图时直接提示而不提交 |
| 动作视频 | `videoref` 节点 → `VHS_LoadVideo` #22：只取动作/节奏/镜头时序，不带入视频里的人物与场景；也可在 workflow 节点内直接上传兜底 |
| 提示词 | #10 动作目标由节点 prompt 绑定；#11 主体一致性、#13 图像描述由预设 patch 写死，防止通用 prompt 槽位把三段覆盖成同一句 |
| 默认参数 | #7 秒数=8（17n+5 帧对齐）、#12 fps=24、#9 最长边=1024、#14 steps=8（euler）；都能在「⚙ 节点参数」里改 |
| 输出 | 工作流 `VHS_VideoCombine` → `wfResults[nodeId]`，拼接节点按连线顺序收片 |
| 后端 | `workflow_lib` 新增 `VIDEO_LOADERS` / `slots.video`，上传走 `/api/upload` 的 `kind=video`，提交前拷进 ComfyUI input 并强制刷新动态 COMBO 定义 |

**实现位置**：新节点 `src/nodes/index.tsx` 的 `VideoRefNode` + `WorkflowNode` 的 `useVideo`/`videoSrc` 与 `imageSrc`（上游 refimage）绑定；`src/store.ts` 的 `NodeKind.videoref` 与 `WfNodeConfig.video`；`src/api.ts` 的 `upload('video')` 与 `runWorkflow({ video })`；`server/workflow_lib.cjs` 的视频槽位/绑定；`server/presets.cjs` 的 `motionTransfer()`；`server/server.js` 的 `motion-transfer` 路由。

#### 提速（608×1056 / 192 帧实测，同一台 5080 Laptop）

| 档位 | 采样步数 | 清晰度 | 单镜实测 | 相对默认 | 画质 |
|---|---|---|---|---|---|
| 🎬 高质（旧默认） | 8 | 0.6MP（608×1056） | **257s** | 1.00× | 基准 |
| ⚖ 均衡（现默认） | 4 | 0.6MP（608×1056） | **181s** | **1.42×** | 肉眼与 8 步同级 |
| ⚡ 极速 | 4 | 0.45MP（480×864） | **124s** | **2.07×** | 细节略软，适合草稿/远景 |

- 该 LoRA 本身是 `minimax_h3_turbo_4step`（4 步蒸馏），原来跑 8 步等于多算一倍；改 4 步后采样从 186s 降到 93s。
- 单镜还有约 70–88s 的固定开销（TE/权重装载 + VAE 解码 + 封装），它不随步数下降，所以总提速是 1.4×而不是 2×；再往下压只能减分辨率。
- **同一项目别混用步数**：4 步与 8 步是同 seed 不同采样轨迹，服装/色调会变（实测金白 ↔ 银蓝）。整片统一档位，中途换档要重跑前面已出的镜头。
- 工作流 `user/default/workflows/Minimax+H3+bot.json` 的 `BasicScheduler` 已由 8 改为 4（原文件备份为 `Minimax+H3+bot.json.bak-8step`）；导演台仍会按节点里的「采样步数」覆盖，所以画布里选什么就是什么。

---

## 四、数据怎么流

```
浏览器
  │ 上传(base64) / 分析 / 生成 / 合成
  ▼
server/server.js  (Node 内置 http)
  │ 写 workspace/assets、workspace/jobs/<id>
  │ spawn server/pipeline_bridge.py
  ▼
pipeline_bridge.py
  │ importlib 复用 MV制作交付/auto_mv.py 的函数
  ├─ analyze:   probe_duration → analyze_audio → parse_lyrics → build_shots
  ├─ keyframes: build_keyframe_prompt(H3 Image) → submit_and_wait_image → 存 keyframes/*.png
  ├─ generate:  有首帧→build_i2v_prompt(first_frame) 否则 build_shot_prompt(r2v)
  │             → submit_and_wait(ComfyUI H3) → normalize_shot
  └─ compose:   concat_shots → finalize(原曲/ASS字幕)
  ▼
workspace/outputs/<job>_MV.mp4  ← /media/... 以 Range 方式回传给 <video>
```

关键点：

- **分镜可编辑**：画布改过的 `shots` 会作为 `config.shots` 传给 Python 桥，覆盖自动分镜；帧数自动吸附到 H3 的 `17n+5` 栅格。
- **H3 自带音频被丢弃**：最终音轨始终是你的 MP3，避免模型自合成声音干扰。
- **首帧图 → i2v**：`keyframes` 任务把每张首帧复制到 ComfyUI 的 input 目录并写 `keyframes_meta.json`（`width`/`height` 是保存尺寸=视频尺寸，另有 `sourceWidth`/`sourceHeight` 记录 H3 Image 实际出图尺寸）；`generate` 复用同一 jobId，检测到该 meta 且**尺寸与当前参数一致**时用 `MiniMaxH3ImageToVideo` 把首帧设为 `first_frame`，视频第一帧与首帧几乎一致（实测平均像素差 3.1/255）。尺寸不符则退回 r2v 并在日志里说明。
- **自定义出图尺寸**：`build_keyframe_prompt()` 用 `args.keyframe_width/height`（默认等于视频宽高）设置 `MiniMaxH3ImageConditioning` 与参考图 resize；与视频尺寸不同时，在 `VAEDecode` 与 `SaveImage` 之间插入 `ImageScale` 缩放到视频尺寸，保证首帧与 i2v 一致。参数由 `/api/keyframes` 的 `params.keyframeSizeMode` / `keyframeWidth` / `keyframeHeight` 传入，后端收敛到 256–2048。
- **H3 模型分工**：首帧图用 `minimax_h3_image` + `minimax_h3_image_vae`（6 步 euler）；视频用 `minimax_h3_fl2va`（i2v）或 `minimax_h3_ref2va`（r2v）；文本编码器都是 Qwen3-VL-32B nvfp4。
- **任务状态**：Python 桥持续写 `keyframes_state.json` / `state.json` / `compose_state.json`，Node 按阶段优先读取，浏览器每 1.5 秒轮询。
- **素材不重复拷贝**：上传文件落在 `workspace/assets`，路径直接传给 Python；参考图由桥复制到 ComfyUI 的共享 input 目录。

---

## 五、核心文件

| 文件 | 作用 |
|---|---|
| `src/App.tsx` | 主界面、工具栏、时间轴、任务日志轮询 |
| `src/nodes/index.tsx` | 8 种自定义节点及上传/编辑/首帧预览/播放交互 |
| `src/store.ts` | Zustand 状态、初始节点与连线、连接合法性规则 |
| `src/api.ts` | 前端 API 客户端与任务轮询 |
| `server/server.js` | Node 后端：静态托管、上传、任务、进度、视频流 |
| `server/pipeline_bridge.py` | Python 桥：命令分发、状态写入、复用 auto_mv.py |
| `../MV制作交付/auto_mv.py` | 已验证的 H3 生成 + ffmpeg 合成核心（不改动） |

---

## 六、已知限制

- 目前是**单机单用户**工作台，没有账号与权限；监听 `127.0.0.1`，不对外网开放。
- 整首歌约 30+ 镜，16GB 显存下耗时 2–3 小时；建议先用 60 秒样片试跑。
- 画布工程 JSON 保存的是素材**绝对路径**，换机器后需要重新上传素材。
- 生成任务在 Node 服务重启后会继续跑完（子进程 detached），但日志轮询会断开；可在「任务日志」刷新后重选任务。
- T8 音频锁（让画面听着歌演）仍是实验功能，未接入画布；当前走「H3 出画面 + 铺原曲」稳妥路线。

---

## 七、API 一览（便于二次开发）

| 端点 | 说明 |
|---|---|
| `GET /api/health` | ComfyUI / ffmpeg 连通性 |
| `POST /api/upload` | `{kind,name,data(base64)}` 上传素材 |
| `POST /api/save-text` | 粘贴歌词保存为 lrc/txt |
| `POST /api/analyze` | 分析节拍与歌词，返回分镜 |
| `POST /api/assets/verify` | 校验持久化素材文件是否仍在磁盘 |
| `POST /api/keyframes` | 启动逐镜首帧图生成（H3 Image） |
| `GET /api/keyframes/:id` | 读取首帧图结果与 URL |
| `POST /api/generate` | 启动逐镜视频生成（带 jobId 时复用首帧走 i2v） |
| `POST /api/compose` | 拼接 + 铺曲 + 字幕 |
| `GET /api/job/:id` | 任务状态与日志 |
| `GET /api/jobs` | 所有任务 |
| `GET /api/outputs` | 成片列表 |
| `GET /api/workflows` | 扫描 ComfyUI workflows 目录，返回选项 + 可绑定槽位（`?refresh=1` 强制重扫） |
| `GET /api/workflows/:id/nodes` | 该工作流每节点的可编辑参数清单（类型/当前值/枚举/min/max），供参数面板渲染 |
| `POST /api/workflows/run` | 运行指定工作流：`{workflowId,image,image2,audio,prompt,seed,width,height,patch,outputName}`；`image2` 会在 `ref_images.ref_image_1` 上补一个 LoadImage（只改本次请求） |
| `GET /api/workflows/run/:id` | 工作流运行状态/日志/输出文件 |
| `GET /api/uploads` | 已上传素材清单（供工作流节点挑选） |
| `GET /api/presets/motion-transfer` | 动作迁移画布预设（人物图 + 动作参考视频 + H3 动作迁移工作流） |
| `GET /api/presets/storyboard` | 分镜台流程预设：默认那条 ①→⑧ 链路 + 已绑定素材/参数 |
| `GET /api/presets/bot-mv` | bot MV 画布预设：带真实素材路径的节点/连线/参数 |
| `GET /api/presets/bot-mv-auto` | bot 导演台画布预设（按 MP3 时长自动拆分镜） |
| `GET /api/presets/bot-duo` | 双人bot导演台画布预设（两张人物图交替出镜） |
| `GET /api/presets/bot-pika6` | Pika6 bot 导演台画布预设（Pika H3 Flex 6 步模型链） |
| `GET /api/presets/story-pika` | 故事 Pika 画布预设（Pika6 6 步，产物前缀 `storypika`） |
| `GET /api/presets/story-pi` | 故事 pi 画布预设（pi-H3 2 步 DWD + Sage，产物前缀 `storypi`） |
| `GET /api/presets/story-bot` | 旧故事画布入口（兼容，落到 pi 版） |
| `GET /api/probe?path=` | 媒体探测（ffprobe）：时长/分辨率/编码，导演台拆分镜用 |
| `POST /api/stitch` | 拼接成片：`{clips,audio,start,fade,title,outputName}` → 成片 URL |
| `GET /media/...` | 素材/成片文件，支持 Range |
