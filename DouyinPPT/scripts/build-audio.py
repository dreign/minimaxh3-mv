#!/usr/bin/env python3
"""为动态 PPT 的每一页生成配音、词级字幕时间轴与全局 SRT。

依赖：edge-tts（已安装）、ffmpeg/ffprobe、node（读取 script.mjs）。
用法：python scripts/build-audio.py
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "public" / "audio"
DATA = ROOT / "public" / "data"
OUT = ROOT / "out"
FPS = 30
VOICE = "zh-CN-YunxiNeural"
RATE = "+8%"
TAIL_SEC = 0.55


def run(cmd, **kw):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, **kw)


def load_slides():
    r = run(["node", "-e", "import('./scripts/script.mjs').then(m=>process.stdout.write(JSON.stringify(m.SLIDES)))"])
    if r.returncode != 0:
        raise RuntimeError(f"读取脚本失败: {r.stderr}")
    return json.loads(r.stdout)


def probe_duration(path: Path) -> float:
    r = run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(path),
    ])
    return float(r.stdout.strip())


def parse_vtt(path: Path):
    text = path.read_text(encoding="utf-8-sig")
    cue_re = re.compile(
        r"(\d\d):(\d\d):(\d\d),(\d\d\d)\s*-->\s*(\d\d):(\d\d):(\d\d),(\d\d\d)"
    )

    def sec(h, m, s, ms):
        return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000

    cues = []
    blocks = re.split(r"\n\s*\n", text)
    for block in blocks:
        lines = [x.strip() for x in block.splitlines() if x.strip()]
        # VTT 每块是「序号 / 时间轴 / 文本」，不能假定时间轴在第一行
        ti = next((i for i, line in enumerate(lines) if "-->" in line), None)
        if ti is None or ti + 1 >= len(lines):
            continue
        m = cue_re.search(lines[ti])
        if not m:
            continue
        start, end = sec(*m.groups()[:4]), sec(*m.groups()[4:])
        caption = "".join(lines[ti + 1:]).strip()
        if caption:
            cues.append({"start": start, "end": end, "text": caption})
    # 相邻 cue 有时重叠几十毫秒，后一条的起点优先
    for i in range(len(cues) - 1):
        if cues[i]["end"] > cues[i + 1]["start"]:
            cues[i]["end"] = cues[i + 1]["start"]
    return cues


def tts(text: str, media: Path, vtt: Path):
    if media.exists() and vtt.exists() and media.stat().st_size > 1000:
        return  # 已生成过则复用，改字幕解析后不用重新联网合成
    txt = AUDIO / "_input.txt"
    txt.write_text(text, encoding="utf-8")
    cmd = [
        "edge-tts", "--voice", VOICE, f"--rate={RATE}",
        "-f", str(txt), "--write-media", str(media),
        "--write-subtitles", str(vtt), "--no-progress",
    ]
    last = ""
    for attempt in range(3):
        r = run(cmd)
        if r.returncode == 0 and media.exists() and media.stat().st_size > 1000:
            return
        last = r.stderr[-400:]
        time.sleep(2 + attempt * 2)
    raise RuntimeError(f"TTS 失败: {last}")


def srt_time(sec: float) -> str:
    ms = int(round(sec * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def main():
    AUDIO.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    slides = load_slides()
    timeline = []
    srt = []
    srt_index = 0
    global_sec = 0.0
    script_md = [
        "# 抖音动态 PPT · 口播稿",
        "",
        "> 配音由 edge-tts 生成，字幕时间轴与画面完全同步。",
        "",
    ]

    for i, slide in enumerate(slides, 1):
        sid = slide["id"]
        media = AUDIO / f"{i:02d}_{sid}.mp3"
        vtt = AUDIO / f"{i:02d}_{sid}.vtt"
        print(f"[{i}/{len(slides)}] {sid} ...", flush=True)
        tts(slide["narration"], media, vtt)
        duration = probe_duration(media)
        frames = math.ceil((duration + TAIL_SEC) * FPS)
        cues = [
            {
                "startFrame": max(0, round(c["start"] * FPS)),
                "endFrame": min(frames, round(c["end"] * FPS)),
                "text": c["text"],
            }
            for c in parse_vtt(vtt)
        ]
        item = dict(slide)
        item.update({
            "index": i,
            "audio": f"/audio/{media.name}",
            "durationInFrames": frames,
            "durationSeconds": round(duration, 3),
            "cues": cues,
        })
        timeline.append(item)

        for c in cues:
            a = global_sec + c["startFrame"] / FPS
            b = global_sec + c["endFrame"] / FPS
            srt_index += 1
            srt.extend([str(srt_index), f"{srt_time(a)} --> {srt_time(b)}", c["text"], ""])
        global_sec += frames / FPS

        script_md.extend([
            f"## {i:02d}. {slide['title'].replace(chr(10), ' / ')}",
            "",
            slide["narration"],
            "",
        ])

    payload = {
        "fps": FPS,
        "width": 1080,
        "height": 1920,
        "totalFrames": sum(s["durationInFrames"] for s in timeline),
        "slides": timeline,
    }
    (DATA / "timeline.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT / "字幕.srt").write_text("\n".join(srt) + "\n", encoding="utf-8")
    (OUT / "口播稿.md").write_text("\n".join(script_md) + "\n", encoding="utf-8")
    print(f"完成：{len(timeline)} 页，{payload['totalFrames']} 帧，"
          f"{payload['totalFrames'] / FPS:.1f} 秒", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"错误：{exc}", file=sys.stderr)
        sys.exit(1)
