import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';

export const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
export const MONO = '"Consolas", "SFMono-Regular", monospace';
export const C = {
  bg: '#070B16',
  panel: 'rgba(19, 29, 51, 0.82)',
  line: 'rgba(126, 162, 214, 0.22)',
  text: '#F4F8FF',
  muted: '#9EAFCB',
  cyan: '#3CE0FF',
  violet: '#9B8CFF',
  green: '#57E6A8',
  red: '#FF7089',
  amber: '#FFC75A',
};

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };

export function enter(frame, delay = 0, dur = 14) {
  return {
    opacity: interpolate(frame, [delay, delay + dur], [0, 1], clamp),
    transform: `translateY(${interpolate(frame, [delay, delay + dur], [34, 0], clamp)}px)`,
  };
}

export function fade(frame, delay = 0, dur = 12) {
  return { opacity: interpolate(frame, [delay, delay + dur], [0, 1], clamp) };
}

export function Background({ frame }) {
  const drift = interpolate(frame, [0, 300], [0, -70], clamp);
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, color: C.text }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 78% 18%, rgba(60,224,255,0.16), transparent 42%),
                       radial-gradient(circle at 14% 72%, rgba(155,140,255,0.16), transparent 46%),
                       linear-gradient(160deg, #08101F 0%, #070B16 55%, #0A0D1C 100%)`,
          transform: `translateY(${drift / 4}px)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.22,
          backgroundImage: `linear-gradient(rgba(120,160,220,0.10) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(120,160,220,0.10) 1px, transparent 1px)`,
          backgroundSize: '72px 72px',
          transform: `translateY(${drift}px)`,
        }}
      />
      <div
        style={{
          position: 'absolute', left: -180, top: 240 + drift / 3,
          width: 420, height: 420, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(60,224,255,0.20), transparent 70%)',
          filter: 'blur(12px)',
        }}
      />
      <div
        style={{
          position: 'absolute', right: -200, top: 900 - drift / 2,
          width: 460, height: 460, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(155,140,255,0.18), transparent 70%)',
          filter: 'blur(14px)',
        }}
      />
    </AbsoluteFill>
  );
}

export function PageChrome({ slide, frame, total }) {
  const p = (slide.index - 0.5) / total;
  return (
    <>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: 'rgba(255,255,255,0.08)' }}>
        <div style={{
          height: '100%', width: `${p * 100}%`,
          background: `linear-gradient(90deg, ${C.cyan}, ${C.violet})`,
          boxShadow: `0 0 22px ${C.cyan}`,
        }} />
      </div>
      <div style={{
        position: 'absolute', top: 92, left: 76, right: 76,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        ...fade(frame, 2),
      }}>
        <div style={{ fontSize: 30, letterSpacing: 3, color: C.cyan, fontWeight: 700 }}>
          {slide.kicker}
        </div>
        <div style={{ fontSize: 28, color: C.muted, fontFamily: MONO }}>
          {String(slide.index).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </div>
      </div>
      <div style={{
        position: 'absolute', top: 160, left: 76, width: 58, height: 4,
        background: C.cyan, borderRadius: 4, ...enter(frame, 4, 10),
      }} />
    </>
  );
}

export function Title({ slide, frame }) {
  return (
    <div style={{
      position: 'absolute', top: 205, left: 72, right: 72,
      fontSize: 82, fontWeight: 900, lineHeight: 1.16, letterSpacing: 1,
      whiteSpace: 'pre-line', textShadow: '0 10px 40px rgba(0,0,0,0.45)',
      ...enter(frame, 6, 16),
    }}>
      {slide.title}
    </div>
  );
}

export function Card({ children, style = {}, accent = C.cyan, frame, delay = 0 }) {
  return (
    <div style={{
      background: C.panel,
      border: `1px solid ${C.line}`,
      borderLeft: `4px solid ${accent}`,
      borderRadius: 22,
      padding: '22px 26px',
      boxShadow: '0 18px 46px rgba(0,0,0,0.28)',
      ...enter(frame, delay),
      ...style,
    }}>
      {children}
    </div>
  );
}

export function Pill({ children, color = C.cyan, style = {} }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      padding: '10px 22px', borderRadius: 999,
      border: `1px solid ${color}66`, background: `${color}14`,
      color, fontSize: 30, fontWeight: 700, whiteSpace: 'nowrap',
      ...style,
    }}>
      {children}
    </span>
  );
}

export function Subtitle({ slide, frame }) {
  const cue = [...slide.cues].reverse().find(
    (c) => frame >= c.startFrame && frame < c.endFrame + 2,
  );
  if (!cue) return null;
  const local = Math.max(0, frame - cue.startFrame);
  const out = Math.max(0, cue.endFrame - frame);
  const opacity = Math.min(
    interpolate(local, [0, 7], [0, 1], clamp),
    interpolate(out, [0, 7], [0, 1], clamp),
  );
  return (
    <div style={{
      position: 'absolute', left: 64, right: 64, bottom: 300,
      display: 'flex', justifyContent: 'center', opacity,
    }}>
      <div style={{
        maxWidth: '100%', padding: '20px 32px',
        background: 'rgba(6, 11, 24, 0.88)',
        border: '1px solid rgba(160,200,255,0.22)',
        borderRadius: 24,
        boxShadow: '0 18px 50px rgba(0,0,0,0.45)',
        fontSize: 45, fontWeight: 700, lineHeight: 1.38,
        textAlign: 'center', letterSpacing: 0.5,
        textWrap: 'balance',
      }}>
        {cue.text}
      </div>
    </div>
  );
}

export function Footer({ frame }) {
  return (
    <div style={{
      position: 'absolute', bottom: 116, left: 0, right: 0,
      textAlign: 'center', fontSize: 24, color: 'rgba(180,200,230,0.55)',
      letterSpacing: 2, ...fade(frame, 12),
    }}>
      MINIMAX H3 · MV 无限画布
    </div>
  );
}
