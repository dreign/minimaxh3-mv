# MiniMax H3 歌曲 MV 工作台

> 一张人物照片 + 一首歌，在**自己的电脑**上用 ComfyUI 生成一支对口型、卡节拍、带字幕的完整 MV。
> 不调用任何云端 API，素材不出本机，按小时算只有电费。

<p align="center">
  <img src="MVCanvas/presets/bot-mv-canvas.png" alt="MV 无限画布" width="100%" />
</p>

---

## 这是什么

给它三样东西：

| 输入 | 必填 | 说明 |
|---|---|---|
| 人物参考图 | ✅ | 一张清晰正脸/半身照。脸部占比大、光线均匀、无遮挡效果最好 |
| 歌曲 MP3 | ✅ | mp3 / wav 都行。**成片时长自动等于整首歌**，不用先剪 |
| 歌词 LRC / TXT | ⭕ | 不填也能出片；填了就按时间轴烧字幕 |

它替你做完整条链路：

```
参考图 ┐
MP3   ├→ 节拍分析 → 自动分镜 → 逐镜首帧图 → H3 逐镜生成 → 拼接 → 铺原曲 → 烧字幕 → MP4
歌词   ┘
```

几个关键设计：

- **卡点**：按鼓点 onset 吸附镜头切点，切镜落在拍子上。
- **锁人物**：每一镜都带同一张参考图；有首帧图时走图生视频，第一帧就是成片真实第一帧，脸不会跑。
- **镜内不切**：每个分镜固定 `one continuous take`，靠换机位/景别/光线做变化，避免模型自己乱切镜。
- **运镜不重样**：每镜的机位由「景别 × 机位 × 镜头运动」三维组合生成（8×5×15=600 种，只用水平机位/运镜，不做俯拍、仰拍、升降），按风格与幅度挑选，相邻两镜不撞机位、也不按固定周期循环；背后侧机位不会配到面部特写这类不搭的组合。可以整体重排，也可以只换某一镜。
- **长曲自动拆**：导演台节点按 MP3 时长切成 N 个 8 秒分镜，逐镜跑完自动拼成一条长视频。
- **素材和分镜自动绑定**：拆镜时把人物图 / MP3 快照进每一镜，可逐镜换图换音频、清空则跟随画布，改完点该镜 `▶` 即用新素材重跑。
- **可加第二张参考图**：工作流节点与导演台都能额外接一张图（服装 / 场景），走 H3 的 `ref_images.ref_image_1`，提示词里用 `<Picture 1>` / `<Picture 2>` 指代。代价是同尺寸约 +25% 耗时，详见 `MVCanvas/README.md`。

## 两种用法

| 方式 | 适合 | 入口 |
|---|---|---|
| **无限画布**（推荐） | 边做边改，看进度、单镜重跑、手动调分镜 | `MVCanvas/` |
| **命令行** | 一次跑完整首、批处理、挂机 | `MV制作交付/auto_mv.py` |

---

## 一、准备工作

> 先说清楚：**这不是开箱即用的一键软件**。它是一套跑在本机 ComfyUI 上的工作台，前置条件是已经能正常跑 MiniMax H3 的 ComfyUI 环境（模型数十 GB、若干自定义节点）。如果你还没搭过 H3，建议先在 ComfyUI 里跑通官方示例，再回来用这个仓库。

### 1. 环境

| 项 | 要求 |
|---|---|
| 系统 | Windows / Linux 均可（开发环境为 Windows） |
| 显卡 | NVIDIA，**建议 16GB 显存起**（实测 RTX 5080 Laptop 16GB） |
| ComfyUI | ≥ 0.38，跑在 `http://127.0.0.1:8188`（实测 0.46.2） |
| Node.js | 20.19+ 或 22.12+（Vite 7 的要求） |
| Python | 3.10+（命令行方式用，纯标准库，无需 pip 装包） |
| ffmpeg | `ffmpeg` 与 `ffprobe` 都在 PATH 里 |

### 2. 模型

放到 ComfyUI 对应的模型目录（`ComfyUI/models/...`）。文件名要和下面一致，否则工作流加载不到：

| 目录 | 文件 |
|---|---|
| `diffusion_models/` | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` |
| `text_encoders/` | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` |
| `vae/` | `minimax_h3_video_vae_fp16.safetensors`、`minimax_h3_audio_vae_fp32.safetensors` |
| `loras/` | `minimax_h3_turbo_4step_diffusion_model.safetensors`（4 步蒸馏 LoRA，提速关键） |

### 3. ComfyUI 自定义节点

| 节点包 | 提供的节点 | 是否必须 |
|---|---|---|
| `comfyui-kjnodes` | `MiniMaxH3MemoryEfficientSageAttentionPatch`，**最主要的加速手段** | 必须 |
| `comfyui-videohelpersuite` | `VHS_VideoCombine`（存视频） | 必须 |
| `ComfyUI_MiniMaxH3_Director` | `MiniMaxH3Director`（6 镜模板用的导演节点） | 必须 |
| `soundflow` | `SoundFlow_GetLength`（读歌曲时长） | 必须（导演台流程） |
| `comfyui-vrgamedevgirl` | `VRGDG_MiniMaxH3AudioDrive`（音频驱动） | 必须（bot 工作流） |
| `rgthree-comfy` | `Label` 等标注节点 | 可选（不影响出片） |
| `ComfyUI-MiniMax-H3-Turbo` | Turbo 采样节点（新版 ComfyUI 下等价于原版 euler，无额外提速） | 可选 |

核心节点（`MiniMaxH3ReferenceToVideo`、`ResolutionSelector`、`ComfyMathExpression`、`CreateVideo` / `SaveVideo` 等）随 ComfyUI 本体提供，不用单独装。

> 另外：**不要在 ComfyUI-Manager 里禁用** `comfyui-vrgamedevgirl`，禁了会把目录丢进 `.disabled`，工作流立刻报“节点不存在”。

### 4. 把工作流放进 ComfyUI

画布是通过 ComfyUI 的 `user` 目录扫描工作流的。把 `MV制作交付/MV_6镜头_H3参考生视频_工作流.json` 复制到：

```
ComfyUI/user/default/workflows/
```

或者直接复制你自己在 ComfyUI 里调好的 H3 工作流——画布会自动识别它有哪些可填槽位。

---

## 二、五分钟跑通（画布）

```bash
git clone https://github.com/dreign/minimaxh3-mv.git
cd minimaxh3-mv/MVCanvas

npm install
npm run build
npm start
```

浏览器打开 **http://127.0.0.1:8787**。

右上角有两个小圆点，先确认它们是绿的：

- **C** = ComfyUI 连通（`127.0.0.1:8188` 有响应）
- **F** = ffmpeg 可用

然后：

1. 点工具栏 **🧭 bot 导演台** —— 载入预设画布：参考图、MP3、导演台、拼接四个节点已经连好。
2. 在**参考图**节点上传照片，在 **MP3** 节点上传歌曲。
3. 导演台上填「起点」（从第几秒开始做，默认 0）和「每镜秒数」（默认 8），镜数会自动按歌长算出来。
4. 选**运镜风格**（混搭 / 叙事 / 情绪 / 舞台）和**动作幅度**（稳 / 中 / 大），然后点「🧩 按 MP3 拆分镜」看每镜分到的机位；不满意点「🎲 重排运镜」整体换一套，或展开某一镜单独重抽。
5. 点 **▶ 逐镜生成**。

之后就不用管了：它会一镜一镜排队跑，每个镜头显示进度和耗时，单镜可以单独重跑（▶）。全部跑完自动拼接成一条长视频，点 **下载长视频**。

**中途断了不用从头再来。** 按 ⏹ 停止、关掉页面、甚至某一镜报错，按钮都会变成 **⏵ 继续生成（剩 k 镜 · 从镜 n）**：已完成的镜头直接跳过，只补没完成的那几镜。如果中断时 ComfyUI 其实还在跑那一镜，再点继续会**接回原来的任务**继续等，不会重复占用 GPU；刷新页面后备注「⏸ 上次中断」的镜头也是同样的处理方式。

**单镜失败不会卡死整条流水线。** 显存紧、ComfyUI 重启、服务端轮询断线这类偶发问题，节点会按「失败自动重试（次）」（默认 3 次）退避重试——2s → 5s → 10s，每次换种子重提，重提前还会先试着接回服务端那次任务。次数用尽仍失败就把这镜标成 `⏭ 已跳过`（灰虚线）**自动继续下一镜**；连着 3 镜都失败会判定为环境问题，停下提示你去检查 ComfyUI。跳过的镜点 `▶` 单独补，或「继续生成」只补它们，补齐后再合成（缺镜会让画面整体前移、音画错位，所以跳过时不自动合成）。

<p align="center">
  <img src="MVCanvas/presets/botstage-done-2shots.png" alt="导演台跑完两镜并自动合成" width="88%" />
</p>

> 想看单镜效果可以先只跑第一镜，满意了再继续。整首 5 分钟的歌大约 38 镜，16GB 卡上要跑一个多小时。

### 👥 双人bot导演台（两位人物交替出镜）

工具栏点 **👥 双人bot导演台**（`GET /api/presets/bot-duo`），画布里是「👤 人物图 1 / 👤 人物图 2 → 双人导演台 → 拼接」，MP3 仍在歌曲节点上传。和单人版的区别：

1. **两张人物图各用一个「👤 人物参考图」节点**：各传一张照片后连线到导演台，**先连的算图1、后连的算图2**（连反了点导演台里的「⇄ 交换图1/图2」）。不依赖素材区那张参考图。
2. 点「🧩 按 MP3 拆分镜」，默认按 **镜1/3/5 用图1、镜2/4/6 用图2** 依次交替分配。
3. 每镜展开区都有「本镜人物 👤图1 / 👤图2」两个按钮，可**手动改选**这一镜用哪个人；改完点该镜的 ▶ 重跑即生效。
4. 每镜只把选中人物的图作为**主参考图**注入 H3（`ref_image_0`），另一人不传入，避免两人特征混合或同框。其余（运镜、场景种子、断点续跑、自动拼接）和单人导演台完全一致。

> 提示词统一写「图1中的人物」，指的是**本镜选中的那张主参考图**——所以镜2 选了图2 时，提示词里的「图1」就是图2 的人物，不用手改提示词。

### 🎞 Pika6 bot 导演台（Pika H3 Flex 6 步）

工具栏点 **🎞 Pika6 bot 导演台**（`GET /api/presets/bot-pika6`），载入「👤 人物参考图 + 歌曲 MP3 → 🎞 Pika6 导演台 → 拼接」。人物照在**独立的「👤 人物参考图」节点**里上传（已连到导演台，取先连的那一张），其余操作和单人导演台一致（按 MP3 拆镜、逐镜生成、断点续跑、自动拼接），差别只在模型链：

- **工作流** `Minimax+H3+bot+Pika6`，模型链取自 `H3_Preview_PikaFlex_6step`：`minimax_h3_fl2va_pruned_int8_convrot` + `pika_h3_flex_fl2va_v1_bf16` LoRA + `qwen3vl_32b_minimax_h3_nvfp4_awq` 文本编码 + int8 视频 VAE
- **采样** 固定 `lcm` + ManualSigmas **6 步**（`1.0 → 0.972973 → 0.923077 → 0.8 → 0.571429 → 0.333333 → 0.0`），步数写死在工作流里，前端**只能调清晰度（MP）**，采样步数显示为只读「6 步（固定）」
- **保留音频驱动**：ReferenceToVideo → `VRGDG_MiniMaxH3AudioDrive` → AudioCrop 按镜截取，口型跟音乐走
- **产物** ComfyUI 侧 `pikastage/S<n>`，服务端 `pikastage_S<n>_*.mp4`，与 4 步 turbo 版分开
- **实测速度**：8 秒镜 / 0.6MP 约 3 分钟（直连 178s，走服务端 265s），比 4 步 turbo 慢一些，精细度更好

### 📖 故事画布（两个版本：故事 Pika / 故事 pi）

工具栏点 **📖 故事 Pika 画布**（`GET /api/presets/story-pika`）或 **⚡ 故事 pi 画布**（`GET /api/presets/story-pi`），载入「👤 人物参考图 + 歌曲 MP3 → 故事画布 → 拼接」。两条画布是同一个故事节点的两个固定变体，各自锁死模型链、节点类型和产物前缀，**互不覆盖，也不用再回滚切换**：

| 画布 | 工作流 | 采样链 | 节点类型 | 产物前缀 | 实测 |
|---|---|---|---|---|---|
| 📖 故事 Pika | `Minimax+H3+bot+Pika6` | fl2va + lcm + 6 步 ManualSigmas | `storypikastage` | `storypika/S<n>` → `storypika_S<n>_*.mp4` | 约 3 分钟/镜 |
| ⚡ 故事 pi | `Minimax+H3+bot+piH3-DWD2` | euler + pi-Flow 2 步 + DWD Decode + Sage | `storypistage` | `storypi/S<n>` → `storypi_S<n>_*.mp4` | 196s/镜 |

两条画布的共同点是**不手写每镜提示词，而是写一段故事概要**：

1. 在人物参考图节点传一张人物照（已连到画布）。
2. 在画布节点里写一段故事概要（预设里自带一段可直接改写的示例）。
3. 点 **🧩 拆镜并改写故事**：按 MP3 时长算出镜数，把概要**润色扩写到足够每一镜的长度**——每镜分配一个故事种子，套用起承转合的引导词 + **实景背景 + 道具 + 虚化配角** + 光线 + 人物动作，补成一段有画面层次的分镜描述，再配上景别/机位/运动。概要里出现的街/店/窗/门/雨/灯等词会抽成对应实景；多人故事自动加看不清面目的虚化路人；特写景别只用近身道具不放远景。
4. 逐镜生成（各用本画布锁定的模型链）、断点续跑、自动拼接都和单人导演台一致。

- 旧入口 `GET /api/presets/story-bot` 仍可用（落到 pi 版）；老画布里的 `storystage` 节点照旧渲染、模型链下拉保留，只是不再是默认入口。
- 扩写逻辑在 `src/story.ts`（`splitStoryUnits` 切句 → `expandStory` 分配+润色 → `fillStoryTemplate` 拼提示词），**纯本地、确定性**：同一个基准种子拆出来的故事每次都一样，方便复现和断点续跑；引导词相邻不重复。
- 每镜故事都能**单独改写**：展开某镜 →「本镜故事」框改文字，只影响这一镜；改后点该镜 ▶ 重跑即可。重排运镜（🎲）只换机位，不会覆盖故事。
- 概要写多长都行：太长会按镜合并句子；太短则把每个事件**展开成连续多镜**（首镜讲事件、后续镜聚焦其中的短语，不整段循环回开头），始终保持「一镜一段」且叙事顺序往前走。
- 产物前缀按画布区分（`storypika` / `storypi`），与 Pika6 导演台、4 步 turbo 版都分开；旧 `storystage` 产物也仍可读取。
- 不写「字幕/水印/入画/角度」这类会诱发 H3 伪字幕的词；人物用「图1中的人物」跟随参考图，不写死性别与服装；配角一律虚化、不给脸和服装细节，避免串脸。默认模板尾句正向描述「背景、道具与远处的人影自然融入画面」，旧画布载入自动升级。
- **演唱指令和景别都要放在前段**：顺序是「人物 → 唱（张嘴唱歌，嘴巴随歌词明显开合）→ 景别/机位/运动 → 故事」。视频模型对开头权重最高：演唱句排在长篇场景描述之后时，人物会**全程闭嘴**（音频驱动没坏，是这句被淹没了）；景别埋在场景描述后面则会出现「选了全景却出半身」。实测同一参考图、同一段音频、同一 seed，只把演唱句前置，中全景和近景的嘴就明显开合（`workspace/outputs/口型对照_旧模板闭嘴_新模板开口.jpg`）。故事画布还会追加「画面主体始终是图1中的人物」，避免故事里提到的配角（如八戒）把参考图人物顶掉。
- **全景/大全景自动换说法**：把「保持脸型细节」换成「保持服装与整体造型」（远景五官看不清，强求脸型会把人物拉大、远景变中景），并换用大件道具、全身动作和深景深（「指间捏钥匙」「浅景深」这类近景语言会把镜头拉近）。
- **参考图的构图决定成片构图**：模型会复制参考图的取景。同一段「全景」提示词，用大头特写参考图出半身近景，换成全身立绘就出完整全身+街道全景（`workspace/outputs/景别对照_旧版_新提示词_全身参考图.jpg`）。要拍全景多的片子，参考图就用全身图；只要中近景就用大头照。

### 🎭 动作迁移画布（MiniMax H3）

工具栏点 **🎭 动作迁移画布**（`GET /api/presets/motion-transfer`），载入「👤 人物参考图 + 🎞 动作参考视频 → 🧩 动作迁移画布」。工作流 `Minimax+H3+动作迁移` 由 ComfyUI 自带的 `MiniMaxH3+动作迁移.json` 改造而来，默认 8 秒 / 24fps / 最长边 1024 / 8 步 euler，文件同时放在 ComfyUI workflows 目录和项目根目录。

- **图管人，视频管动作**：人物身份、脸、服装、背景只取「👤 人物参考图」；「🎞 动作参考视频」只提供动作节奏、肢体轨迹和镜头时序，不把视频里的人物和场景带进结果。
- **三段提示词分工**：#10 动作目标由工作流节点的提示词框提供（可改）；#11 主体一致性、#13 图像描述由预设写死，避免通用 prompt 槽位把三段覆盖成同一句话。
- **视频链路**：`workflow_lib` 新增 `VHS_LoadVideo` 视频槽位，上传走 `POST /api/upload` 的 `kind=video`，提交时拷进 ComfyUI input 并刷新动态 COMBO 定义；成片由工作流里的 `VHS_VideoCombine` 输出并登记到节点结果。
- 可在「⚙ 节点参数」里改秒数、fps、分辨率、步数和三段提示词；视频既可接上游节点，也可在工作流节点里直接上传。

### 另一条路线：🎬 bot MV 画布（旧入口）

固定 4 个 8 秒镜头的模板（原曲 1:28–2:00 段落）。**该按钮已从工具栏移除**，但预设 API `GET /api/presets/bot-mv` 仍保留，已保存的画布也照常可打开。

### 再一条路线：📽 分镜台流程

就是想逐镜精调提示词、走「首帧图 → i2v」那套时点它：一条 ① 参考图 → ④ 节拍分析 → ⑤ 分镜台 → ⑥ 首帧图 → ⑦ 逐镜生成 → ⑧ 合成 的完整链路，素材和常用参数都预先绑好，点开就能分析。

---

## 三、命令行跑整首

```bash
cd minimaxh3-mv/MV制作交付

# 先只分析，不渲染，输出分镜表给你看
python auto_mv.py --image 歌手.png --audio 歌曲.mp3 --lyrics 歌曲.lrc --dry-run

# 确认没问题再去掉 --dry-run 正式跑（竖屏示例）
python auto_mv.py --image 歌手.png --audio 歌曲.mp3 --lyrics 歌曲.lrc \
  --width 608 --height 1056 --burn-subs --turbo --steps 4
```

常用参数：

| 参数 | 说明 |
|---|---|
| `--image` / `--audio` | 参考图 / 歌曲（必填） |
| `--lyrics` | LRC 或 TXT；`--no-lyrics` 可强制不用 |
| `--scene` | 主题场景，**每行一个**（如 `舞台，聚光灯`、`雨夜天桥，霓虹`），会译成英文写进提示词。画布里提供 18 个场景预设，默认随机抽一个（命令行不传则为空） |
| `--shot-seconds` | 每个分镜多少秒，默认 `5.17`（切点仍会吸附鼓点） |
| `--max-shots` | 最多几个分镜，默认 `24` |
| `--width` / `--height` | 输出分辨率，默认 `864×480` 横屏；竖屏建议 `--width 608 --height 1056` |
| `--steps` | 采样步数，默认 `20`；配 `--turbo` 时用 `4` |
| `--burn-subs` | 把歌词烧进画面 |
| `--song-offset` | 从原曲第几秒开始做 |
| `--dry-run` | 只出分镜表，不调 ComfyUI |

`python auto_mv.py --help` 有完整列表。

---

## 四、成片在哪

| 方式 | 位置 |
|---|---|
| 画布 | 节点上直接点「下载」；文件实际在 ComfyUI 的 `output/` 目录下 |
| 命令行 | 默认写到 `MV制作交付/输出/`，可用 `--out-dir` 改 |

拼接用的中间片段也留在 `output/` 下，方便单独拿某一镜去二次剪辑。

---

## 五、路径配置

**不配也能启动**，但默认值是按作者的目录布局推断的（`~/ComfyUI-Shared/...`、`~/ComfyUI-Installs/...`）。**大多数人的 ComfyUI 装法不一样，第一次用请先设这几个变量**，否则会出现“工作流列表为空”或“找不到输出文件”。

| 变量 | 作用 | 默认 |
|---|---|---|
| `COMFY_URL` | ComfyUI 地址 | `http://127.0.0.1:8188` |
| `COMFY_INPUT` | ComfyUI 输入目录 | `~/ComfyUI-Shared/input` |
| `COMFY_OUTPUT` | ComfyUI 输出目录 | `~/ComfyUI-Shared/output` |
| `COMFY_USER_DIR` | ComfyUI 的 `user` 目录（扫工作流用） | `~/ComfyUI-Installs/ComfyUI/ComfyUI/user` |
| `COMFY_WORKFLOW_DIRS` | 直接指定工作流目录，分号分隔（优先级最高） | — |
| `PYTHON_BIN` | 生成层用的 Python 解释器 | `python` |

不知道填什么？在 ComfyUI 里存一次工作流，看它落在哪个目录，那个目录的上一级就是 `COMFY_USER_DIR`。

macOS / Linux：

```bash
export COMFY_USER_DIR="$HOME/ComfyUI/user"
export COMFY_INPUT="$HOME/ComfyUI/input"
export COMFY_OUTPUT="$HOME/ComfyUI/output"
npm start
```

Windows：

```bat
set COMFY_USER_DIR=D:\ComfyUI\user
set COMFY_INPUT=D:\ComfyUI\input
set COMFY_OUTPUT=D:\ComfyUI\output
npm start
```

---

## 六、性能参考

竖屏 MV，4 步蒸馏 LoRA + SageAttention，单镜 8 秒（192 帧），RTX 5080 Laptop 16GB：

| 配置 | 分辨率 / 帧数 | 单镜耗时 | 整首 38 镜 |
|---|---|---|---|
| **4 步 + Sage（推荐）** | 608×1056 / 192 | 130–150s | ≈ 85 分钟 |
| 8 步 + Sage | 608×1056 / 192 | ≈ 257s | ≈ 160 分钟 |
| 3 步 + Sage | 608×1056 / 192 | ≈ 115s | 草稿档，画质不可交付 |

两条经验（表中「整首 38 镜」按 306 秒的歌、导演台默认每镜 8 秒估算）：

1. **4 步就是最优解**。LoRA 本身是 4 步蒸馏版，跑 8 步纯属白算一倍时间。
2. **3 步只能当草稿**。发丝、纱料、金线刺绣会明显糊化。同一项目里**不要混用步数**，采样轨迹不同，画风会飘。

---

## 七、跑不通时

| 现象 | 原因 / 处理 |
|---|---|
| 右上角 C 是红的 | ComfyUI 没起，或不在 8188。先 `curl http://127.0.0.1:8188/system_stats` 确认 |
| 工作流下拉是空的 | 工作流没放进 `ComfyUI/user/default/workflows/`，或路径不对，设 `COMFY_USER_DIR` |
| 报“节点不存在” | 自定义节点缺包，或插件被 Manager 禁用丢进了 `.disabled`，把目录移回来 |
| 报 `Invalid audio file` | 音频必须传 ComfyUI 能访问的**绝对路径**，不能只给文件名 |
| 生成的画面糊、发灰 | 步数太低（<4），或分辨率被压到 512 附近 |
| 人物脸跑了 | 参考图不够清晰，或没走图生视频。用「取已生成帧当参考」比改提示词有效 |
| 镜头时长对不上 | H3 帧数受 `17n+5` 栅格约束，24fps 下 8 秒正好 192 帧。音频裁剪只吃整秒 |
| 跑得比预期慢一倍 | 检查是不是还在跑 8 步；再确认 SageAttention 节点生效 |

---

## 八、目录结构

```
MVCanvas/                    无限画布（前端 TS + React + Vite，后端 Node 内置 HTTP，无数据库）
  src/                       画布、节点、状态管理
  server/                    静态托管、任务调度、ComfyUI 桥接、ffmpeg 拼接
  presets/                   画布预设 JSON + 界面截图
  README.md                  画布技术说明
  MV无限画布_使用说明.md      逐节点操作手册、接口表、速度档
MV制作交付/
  auto_mv.py                 命令行一键管线（纯标准库）
  歌曲MV制作流程.md            命令行版完整流程
  分镜头需求_示例.md           分镜表模板
  MV_6镜头_..._工作流.json     ComfyUI 工作流模板
build_mv_workflow.py         从 Director 模板生成工作流的辅助脚本
```

---

## 九、限制

- 只针对 MiniMax H3 这条音视频联合生成链路；换模型要改 `server/workflow_lib.cjs` 和工作流 JSON。
- 仓库不含模型权重与示例素材，需自行准备（见[准备工作](#一准备工作)）。
- 单镜生成是串行的，没有多卡/并发调度。想要更快只能上更好的卡或改分辨率。
- 本机渲染，速度完全取决于显卡；16GB 显存是能跑通的下限，不是舒适线。

## License

MIT
