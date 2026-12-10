# -*- coding: utf-8 -*-
"""
music_analyze.py — 音乐 MV 生成器的「音乐时间序描述」分析器。

参考 mp3-visualizer/src/analysis.rs 的算法（FFT 分频段能量 / onset / Kick-Snare-Hihat
分类 / BPM / 节拍相位），用纯 Python + ffmpeg 离线实现，不依赖 numpy/scipy：

  1. ffmpeg 把 MP3 解成单声道 16kHz PCM；
  2. 每 50ms 一帧，做 1024 点迭代 FFT（Cooley-Tukey），算低/中/高频段能量；
  3. 分频段能量高于局部均值 + 处于上升沿 → 鼓点事件（Kick/Snare/Hihat，带强度）；
  4. Kick 间隔取中位数 → BPM；节拍网格由此推出；
  5. 用能量包络 + 低频密度 + 频谱质心做段落检测（intro/verse/pre-chorus/chorus/bridge/outro）；
  6. 把每个时间片的「能量(arousal) + 明亮度(valence)」映射到情绪象限
     （激昂 / 欢快 / 平静 / 忧伤），得到音乐时间序描述供分镜使用。

用法（一般由 pipeline_bridge.py 调用）：
  python music_analyze.py <audio_path> [--rate 16000] [--hop 0.05] [--max-events 4000]
输出：一行 JSON（stdout），字段见 analyze() 的返回。
"""
from __future__ import annotations

import argparse
import cmath
import json
import math
import subprocess
import sys
from array import array
from pathlib import Path

# ---- 参数 ----
FFT_SIZE = 1024          # 2 的幂，迭代 FFT
BANDS = 24               # 对数分频段数（时间序描述够用）
MIN_DB = -90.0
MAX_DB = -10.0


def decode_pcm(path: Path, rate: int = 16000) -> array:
    """ffmpeg 解码为单声道 s16le PCM。"""
    cp = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1",
         "-ar", str(rate), "pipe:1"],
        capture_output=True, check=True,
    )
    samples = array("h")
    samples.frombytes(cp.stdout)
    if sys.byteorder != "little":
        samples.byteswap()
    return samples


def fft_real(x: list[float]) -> list[float]:
    """原地迭代 Cooley-Tukey FFT，返回幅度谱（长度 n/2）。输入长度须为 2 的幂。"""
    n = len(x)
    a = [complex(v, 0.0) for v in x]
    # 位反转置换
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            a[i], a[j] = a[j], a[i]
    # 蝶形运算
    length = 2
    while length <= n:
        ang = -2.0 * math.pi / length
        wlen = complex(math.cos(ang), math.sin(ang))
        for i in range(0, n, length):
            w = complex(1.0, 0.0)
            for k in range(length // 2):
                u = a[i + k]
                v = a[i + k + length // 2] * w
                a[i + k] = u + v
                a[i + k + length // 2] = u - v
                w *= wlen
        length <<= 1
    return [abs(a[i]) / (n * 0.5) for i in range(n // 2)]


def band_energies(mag: list[float], rate: int) -> tuple[float, float, float, float]:
    """返回 (low 20-160Hz, mid 160-2000Hz, high 4000-12000Hz, centroid 归一化 0..1)。"""
    bin_hz = rate / FFT_SIZE
    lo = lambda f: max(1, min(len(mag) - 1, int(f / bin_hz)))

    def avg(a: int, b: int) -> float:
        if b <= a:
            return 0.0
        return sum(mag[a:b]) / (b - a)

    low = avg(lo(20), lo(160))
    mid = avg(lo(160), lo(2000))
    high = avg(lo(4000), lo(12000)) if lo(12000) < len(mag) else avg(lo(4000), len(mag) - 1)
    # 频谱质心：能量重心频率归一化到 0..1（对数刻度，20Hz..12kHz）
    total = sum(mag) or 1.0
    centroid_hz = sum(m * i * bin_hz for i, m in enumerate(mag)) / total
    c = math.log2(max(20.0, centroid_hz) / 20.0) / math.log2(12000.0 / 20.0)
    return low, mid, high, max(0.0, min(1.0, c))


def median(vals: list[float]) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    return s[len(s) // 2]


def smooth(vals: list[float], w: int) -> list[float]:
    if w <= 1 or not vals:
        return vals[:]
    out = []
    for i in range(len(vals)):
        seg = vals[max(0, i - w):min(len(vals), i + w + 1)]
        out.append(sum(seg) / len(seg))
    return out


def analyze(path: Path, rate: int = 16000, hop: float = 0.05) -> dict:
    samples = decode_pcm(path, rate)
    frame = max(1, int(rate * hop))
    n_frames = len(samples) // frame
    if n_frames < 4:
        raise ValueError("音频过短，无法分析")

    # 预计算汉宁窗
    hann = [0.5 * (1.0 - math.cos(2.0 * math.pi * i / (FFT_SIZE - 1)))
            for i in range(FFT_SIZE)]

    rms: list[float] = []
    lows: list[float] = []
    mids: list[float] = []
    highs: list[float] = []
    cents: list[float] = []
    for i in range(n_frames):
        seg = samples[i * frame:(i + 1) * frame]
        if len(seg) < frame:
            break
        # 抽取 FFT_SIZE 点（hop=50ms 时 frame=800 < 1024，补零；不足则按帧长缩放）
        win = [0.0] * FFT_SIZE
        for k in range(min(len(seg), FFT_SIZE)):
            win[k] = (seg[k] / 32768.0) * hann[k]
        mag = fft_real(win)
        low, mid, high, cen = band_energies(mag, rate)
        rms.append(math.sqrt(sum((v / 32768.0) ** 2 for v in seg) / len(seg)))
        lows.append(low)
        mids.append(mid)
        highs.append(high)
        cents.append(cen)

    n = len(rms)
    if n < 4:
        raise ValueError("有效帧太少")

    # ---- onset 检测：分频段能量显著高于局部均值且处于上升沿 ----
    hist_w = max(4, int(1.0 / hop))   # 1 秒窗口
    cooldown = {"kick": 0.16, "snare": 0.13, "hihat": 0.09}
    beats: list[dict] = []
    last = {"kick": -10.0, "snare": -10.0, "hihat": -10.0}
    bands = (("kick", lows, 1.35), ("snare", mids, 1.30), ("hihat", highs, 1.28))
    for i in range(hist_w, n - 1):
        t = i * hop
        picked = None
        for kind, series, k in bands:
            lo = max(0, i - hist_w)
            avg = sum(series[lo:i]) / max(1, i - lo)
            cur = series[i]
            prev = series[i - 1]
            if cur > avg * k and cur > prev and t - last[kind] >= cooldown[kind]:
                strength = max(0.2, min(1.0, (cur - avg) / (avg + 1e-6) * 0.8))
                picked = {"kind": kind, "t": round(t, 3), "strength": round(strength, 3)}
                last[kind] = t
                break
        if picked:
            beats.append(picked)

    # ---- BPM：kick 间隔中位数，折叠到 70..180 ----
    kick_times = [b["t"] for b in beats if b["kind"] == "kick"]
    intervals = [b - a for a, b in zip(kick_times, kick_times[1:]) if 0.25 < b - a < 1.5]
    bpm = 0.0
    if intervals:
        bpm = 60.0 / median(intervals)
        while bpm < 70:
            bpm *= 2
        while bpm > 180:
            bpm /= 2
    beat_period = 60.0 / bpm if bpm > 0 else 0.0

    # ---- 归一化能量/明亮度序列（平滑）----
    rms_s = smooth(rms, 4)
    cen_s = smooth(cents, 4)
    rms_sorted = sorted(rms_s)
    q25 = rms_sorted[int(len(rms_s) * 0.25)]
    q50 = rms_sorted[int(len(rms_s) * 0.50)]
    q70 = rms_sorted[int(len(rms_s) * 0.70)]
    q90 = rms_sorted[int(len(rms_s) * 0.90)]
    cen_sorted = sorted(cen_s)
    cen50 = cen_sorted[len(cen_sorted) // 2]

    # ---- 段落检测：1 秒粒度的能量等级 → 合并成 intro/verse/chorus/bridge/outro ----
    sec = max(1, int(1.0 / hop))
    levels = []
    for i in range(0, n, sec):
        chunk = rms_s[i:i + sec]
        e = sum(chunk) / len(chunk) if chunk else 0.0
        c = sum(cen_s[i:i + sec]) / min(sec, max(1, len(cen_s) - i)) if i < len(cen_s) else 0.5
        low_r = sum(lows[i:i + sec]) / len(chunk) if chunk else 0.0
        if e < q25 * 1.05:
            lv = 0          # 安静
        elif e > q90:
            lv = 2          # 高能量
        else:
            lv = 1
        levels.append({"t": round(i * hop, 2), "energy": e, "centroid": c, "low": low_r, "lv": lv})

    # 段落标注：先用能量相对中位数定等级，再做「最小持续 4 秒」的状态机，
    # 避免每秒都在 verse/bridge 之间抖动（上一版 144 秒切了 43 段，太碎）。
    # 规则：开头安静段=intro；结尾安静段=outro；高于 q70 且连续=chorus；
    # 中部明显低于中位数且连续=bridge；其余=verse。
    raw: list[str] = []
    nlv = len(levels)
    for idx, s in enumerate(levels):
        e = s["energy"]
        if idx <= 2 and e < q50:
            name = "intro"
        elif idx >= nlv - 3 and e < q50:
            name = "outro"
        elif e >= q70:
            name = "chorus"
        elif e < q25 and 3 <= idx <= nlv - 4:
            name = "bridge"
        else:
            name = "verse"
        raw.append(name)

    # 中值滤波：窗口 5（=5 秒），把孤立 1~2 秒的跳变抹平
    def vote(i: int) -> str:
        lo, hi = max(0, i - 2), min(nlv, i + 3)
        window = raw[lo:hi]
        order = {"verse": 0, "chorus": 1, "bridge": 2, "intro": 3, "outro": 4}
        return max(window, key=lambda v: (window.count(v), -order[v]))

    states = [vote(i) for i in range(nlv)]
    # 最短段长：不足 MIN 秒的段并入相邻（并到更长的那侧）
    MIN_SEC = 4
    changed = True
    while changed and len(states) > 3:
        changed = False
        runs = []
        start = 0
        for i in range(1, nlv + 1):
            if i == nlv or states[i] != states[start]:
                runs.append((start, i, states[start]))
                start = i
        for ri, (a, b, nm) in enumerate(runs):
            if b - a >= MIN_SEC or nm in ("intro", "outro"):
                continue
            prev = runs[ri - 1] if ri > 0 else None
            nxt = runs[ri + 1] if ri + 1 < len(runs) else None
            target = None
            if prev and nxt:
                target = prev if (prev[1] - prev[0]) >= (nxt[1] - nxt[0]) else nxt
            elif prev:
                target = prev
            elif nxt:
                target = nxt
            if target:
                for k in range(a, b):
                    states[k] = target[2]
                changed = True
                break

    sections: list[dict] = []
    for i, s in enumerate(levels):
        sections.append({"start": s["t"], "end": round(s["t"] + sec * hop, 2),
                         "section": states[i], "energy": round(s["energy"], 5),
                         "centroid": round(s["centroid"], 3)})
    # 合并同名相邻段
    merged: list[dict] = []
    for s in sections:
        if merged and merged[-1]["section"] == s["section"]:
            merged[-1]["end"] = s["end"]
        else:
            merged.append(dict(s))

    # ---- 情绪时间序：每 2 秒一片，能量→arousal，明亮度→valence ----
    MOOD = {
        (1, 1): "欢快明亮", (1, 0): "激昂有力",
        (0, 1): "平静温暖", (0, 0): "忧伤低沉",
    }
    mood_span = max(2, int(2.0 / hop))
    moods: list[dict] = []
    for i in range(0, n, mood_span):
        e = sum(rms_s[i:i + mood_span]) / min(mood_span, max(1, n - i))
        c = sum(cen_s[i:i + mood_span]) / min(mood_span, max(1, len(cen_s) - i))
        arousal = 1 if e > q50 else 0
        valence = 1 if c > cen50 else 0
        moods.append({"start": round(i * hop, 2),
                      "end": round(min(n, i + mood_span) * hop, 2),
                      "mood": MOOD[(arousal, valence)],
                      "arousal": arousal, "valence": valence,
                      "energy": round(e, 5), "brightness": round(c, 3)})

    # ---- 每小节节拍相位强度（便于分镜在重拍上切）----
    onsets = [b for b in beats if b["strength"] >= 0.32]
    if len(onsets) > 4000:
        onsets = onsets[::len(onsets) // 4000]

    duration = round(n * hop, 3)
    return {
        "duration": duration,
        "sampleRate": rate,
        "hop": hop,
        "bpm": round(bpm, 1),
        "beatPeriod": round(beat_period, 3),
        "beatCount": len(beats),
        "beats": beats,
        "onsets": onsets,
        "sections": merged,
        "moods": moods,
        "thresholds": {"q25": round(q25, 5), "q50": round(q50, 5),
                       "q70": round(q70, 5), "q90": round(q90, 5),
                       "centroid50": round(cen50, 3)},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--rate", type=int, default=16000)
    ap.add_argument("--hop", type=float, default=0.05)
    args = ap.parse_args()
    result = analyze(Path(args.audio), args.rate, args.hop)
    print("RESULT " + json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
