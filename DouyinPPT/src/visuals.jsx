import React from 'react';
import { interpolate } from 'remotion';
import { C, Card, Pill, clamp, enter, fade, MONO } from './lib';

const Area = ({ children }) => (
  <div style={{ position: 'absolute', top: 470, left: 72, right: 72, bottom: 350 }}>
    {children}
  </div>
);

// 01 封面
export function CoverVisual({ slide, frame }) {
  const pulse = interpolate(frame % 90, [0, 45, 90], [0.96, 1.06, 0.96], clamp);
  return (
    <Area>
      <div style={{ position: 'absolute', left: '50%', top: 250, transform: 'translateX(-50%)', width: 480, height: 480 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{
            position: 'absolute', inset: i * 46,
            borderRadius: '50%', border: `2px solid ${i === 1 ? C.violet : C.cyan}55`,
            transform: `scale(${pulse + i * 0.03})`,
            boxShadow: i === 0 ? `0 0 80px ${C.cyan}22` : 'none',
            ...fade(frame, 4 + i * 5),
          }} />
        ))}
        <div style={{
          position: 'absolute', inset: 150, borderRadius: '50%',
          background: `radial-gradient(circle at 35% 30%, ${C.cyan}, ${C.violet} 70%, #1B2450)`,
          boxShadow: `0 0 90px ${C.violet}77`,
          transform: `scale(${pulse})`,
          ...enter(frame, 8, 20),
        }} />
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 44, fontWeight: 900, letterSpacing: 4, ...fade(frame, 24),
        }}>H3</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 220, display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap' }}>
        {slide.points.map((p, i) => (
          <Pill key={p} color={i === 1 ? C.green : i === 2 ? C.violet : C.cyan} style={enter(frame, 34 + i * 8)}>
            {p}
          </Pill>
        ))}
      </div>
    </Area>
  );
}

// 02 本地 vs 云端
export function CompareVisual({ slide, frame }) {
  const col = (title, items, accent, x, delay) => (
    <div style={{ position: 'absolute', left: x, top: 40, width: 430, ...enter(frame, delay) }}>
      <div style={{ fontSize: 38, fontWeight: 900, color: accent, marginBottom: 26 }}>{title}</div>
      {items.map((t, i) => (
        <div key={t} style={{
          display: 'flex', gap: 14, alignItems: 'center', marginBottom: 18,
          padding: '18px 20px', borderRadius: 16,
          background: `${accent}12`, border: `1px solid ${accent}33`,
          fontSize: 32, ...enter(frame, delay + 10 + i * 7),
        }}>
          <span style={{ color: accent, fontWeight: 900 }}>{title === '之前' ? '×' : '✓'}</span>
          {t}
        </div>
      ))}
    </div>
  );
  return (
    <Area>
      {col('之前', slide.before, C.red, 0, 6)}
      {col('现在', slide.after, C.green, 506, 14)}
      <div style={{
        position: 'absolute', left: '50%', top: 250, transform: 'translateX(-50%)',
        width: 76, height: 76, borderRadius: '50%', background: '#0C1428',
        border: `2px solid ${C.violet}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 26, fontWeight: 900, color: C.violet, ...fade(frame, 28),
      }}>VS</div>
    </Area>
  );
}

// 03 四层架构
export function StackVisual({ slide, frame }) {
  return (
    <Area>
      {slide.layers.map((l, i) => (
        <div key={l.tag} style={{
          position: 'absolute', left: i * 16, right: i * 16,
          top: 20 + i * 178,
          display: 'flex', alignItems: 'center', gap: 24,
          padding: '24px 28px', borderRadius: 20,
          background: C.panel, border: `1px solid ${C.line}`,
          borderLeft: `5px solid ${[C.cyan, C.violet, C.green, C.amber][i]}`,
          ...enter(frame, 8 + i * 9),
        }}>
          <div style={{
            width: 108, textAlign: 'center', fontSize: 24, fontWeight: 900,
            color: [C.cyan, C.violet, C.green, C.amber][i], fontFamily: MONO,
          }}>{l.tag}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 38, fontWeight: 800 }}>{l.name}</div>
            <div style={{ fontSize: 26, color: C.muted, marginTop: 8 }}>{l.desc}</div>
          </div>
        </div>
      ))}
    </Area>
  );
}

// 04 流水线
export function PipelineVisual({ slide, frame }) {
  const yEnd = interpolate(frame, [16, 150], [0, 690], clamp);
  return (
    <Area>
      <div style={{ position: 'absolute', left: 52, top: 56, width: 3, height: 690, background: C.line }} />
      <div style={{ position: 'absolute', left: 43, top: 56, width: 21, height: 21, borderRadius: '50%', background: C.cyan, boxShadow: `0 0 26px ${C.cyan}`, transform: `translateY(${yEnd}px)` }} />
      {slide.steps.map((s, i) => (
        <div key={s} style={{
          position: 'absolute', left: 96, right: 0, top: 16 + i * 132,
          display: 'flex', alignItems: 'center', gap: 22,
          padding: '18px 24px', borderRadius: 18,
          background: i === 4 ? `${C.violet}1A` : C.panel,
          border: `1px solid ${i === 4 ? `${C.violet}66` : C.line}`,
          ...enter(frame, 10 + i * 7),
        }}>
          <span style={{ fontFamily: MONO, fontSize: 26, color: C.cyan }}>{String(i + 1).padStart(2, '0')}</span>
          <span style={{ fontSize: 38, fontWeight: 700 }}>{s}</span>
          {i === 4 && <Pill color={C.violet} style={{ marginLeft: 'auto', fontSize: 24 }}>GPU 主战场</Pill>}
        </div>
      ))}
    </Area>
  );
}

// 05 8 秒栅格
export function EquationVisual({ slide, frame }) {
  const grow = interpolate(frame, [12, 52], [0, 1], clamp);
  return (
    <Area>
      <div style={{
        position: 'absolute', top: 90, left: 0, right: 0, textAlign: 'center',
        fontSize: 82, fontFamily: MONO, fontWeight: 900, color: C.cyan,
        textShadow: `0 0 40px ${C.cyan}66`, ...enter(frame, 8, 18),
      }}>{slide.formula}</div>
      <div style={{
        position: 'absolute', top: 235, left: 0, right: 0, textAlign: 'center',
        fontSize: 34, color: C.muted, ...fade(frame, 24),
      }}>{slide.meta}</div>
      <div style={{ position: 'absolute', top: 340, left: 24, right: 24, display: 'flex', gap: 8 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} style={{
            flex: 1, height: 92, borderRadius: 12,
            background: `linear-gradient(180deg, ${C.cyan}, ${C.violet})`,
            opacity: 0.25 + 0.5 * grow,
            transform: `scaleY(${grow})`, transformOrigin: 'bottom',
            ...fade(frame, 32 + i * 4),
          }} />
        ))}
      </div>
      <div style={{ position: 'absolute', top: 490, left: 0, right: 0, display: 'flex', gap: 20, justifyContent: 'center' }}>
        {slide.notes.map((n, i) => <Pill key={n} color={C.green} style={enter(frame, 60 + i * 8)}>{n}</Pill>)}
      </div>
    </Area>
  );
}

// 06 600 种组合
export function ComboVisual({ slide, frame }) {
  return (
    <Area>
      <div style={{ position: 'absolute', top: 20, left: 0, right: 0, display: 'flex', justifyContent: 'space-between' }}>
        {slide.dims.map((d, i) => (
          <div key={d.label} style={{
            width: 282, textAlign: 'center', ...enter(frame, 8 + i * 8),
          }}>
            <div style={{
              width: 200, height: 200, margin: '0 auto 18px', borderRadius: '50%',
              border: `3px solid ${[C.cyan, C.violet, C.green][i]}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 92, fontWeight: 900, fontFamily: MONO,
              color: [C.cyan, C.violet, C.green][i],
              boxShadow: `0 0 42px ${[C.cyan, C.violet, C.green][i]}33`,
            }}>{d.n}</div>
            <div style={{ fontSize: 32, fontWeight: 800 }}>{d.label}</div>
            <div style={{ fontSize: 22, color: C.muted, marginTop: 8, lineHeight: 1.5 }}>
              {d.items.join(' · ')}
            </div>
          </div>
        ))}
      </div>
      <div style={{
        position: 'absolute', top: 350, left: 0, right: 0, textAlign: 'center',
        fontSize: 88, fontWeight: 900, fontFamily: MONO, whiteSpace: 'nowrap',
        background: `linear-gradient(90deg, ${C.cyan}, ${C.violet})`,
        WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
        ...enter(frame, 36, 20),
      }}>{slide.total}</div>
      <div style={{ position: 'absolute', top: 520, left: 0, right: 0, display: 'flex', gap: 16, justifyContent: 'center' }}>
        {slide.styles.map((s, i) => <Pill key={s} color={i % 2 ? C.violet : C.cyan} style={enter(frame, 52 + i * 7)}>{s}</Pill>)}
      </div>
    </Area>
  );
}

// 07 故事扩写
const GROUP_COLORS = [C.cyan, C.violet, C.green, C.amber, C.red, '#7DD3FC'];
export function StoryVisual({ slide, frame }) {
  return (
    <Area>
      <div style={{
        padding: '22px 26px', borderRadius: 18, background: C.panel,
        border: `1px solid ${C.line}`, fontSize: 32, lineHeight: 1.5,
        ...enter(frame, 6),
      }}>
        <span style={{ color: C.cyan, fontWeight: 900, marginRight: 14 }}>概要</span>
        {slide.synopsis}
      </div>
      <div style={{ position: 'absolute', top: 160, left: 0, right: 0, display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 14 }}>
        {Array.from({ length: slide.shots }).map((_, i) => {
          const g = Math.floor(i / 3) % slide.groups;
          return (
            <div key={i} style={{
              height: 76, borderRadius: 14,
              background: `${GROUP_COLORS[g]}25`, border: `2px solid ${GROUP_COLORS[g]}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 22, fontFamily: MONO, color: GROUP_COLORS[g],
              ...enter(frame, 18 + i * 2.2),
            }}>S{i + 1}</div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', top: 350, left: 0, right: 0, textAlign: 'center', fontSize: 28, color: C.muted, ...fade(frame, 52) }}>
        {slide.shots} 镜 · {slide.groups} 套视觉元素 · 段内共用，换事件才换景
      </div>
      <div style={{ position: 'absolute', top: 430, left: 0, right: 0, display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center' }}>
        {slide.chips.map((chip, i) => (
          <Pill key={chip} color={GROUP_COLORS[i % GROUP_COLORS.length]} style={enter(frame, 58 + i * 5)}>{chip}</Pill>
        ))}
      </div>
    </Area>
  );
}

// 08 口型前置
export function LipsyncVisual({ slide, frame }) {
  const mouthH = 14 + Math.abs(Math.sin(frame / 5)) * 34;
  const face = (accent, open) => (
    <div style={{
      width: 168, height: 168, borderRadius: '50%',
      background: `radial-gradient(circle at 35% 30%, #2A3A63, #111A30)`,
      border: `3px solid ${accent}`, position: 'relative', flexShrink: 0,
      ...fade(frame, open ? 50 : 20),
    }}>
      <div style={{ position: 'absolute', left: 44, top: 62, width: 16, height: 16, borderRadius: '50%', background: accent }} />
      <div style={{ position: 'absolute', right: 44, top: 62, width: 16, height: 16, borderRadius: '50%', background: accent }} />
      <div style={{
        position: 'absolute', left: '50%', top: 108, transform: 'translateX(-50%)',
        width: 46, height: open ? mouthH : 8, borderRadius: '0 0 24px 24px',
        background: open ? C.red : '#54627C',
      }} />
    </div>
  );
  const promptCard = (text, accent, top, delay, tag) => (
    <div style={{
      position: 'absolute', top, left: 0, right: 200,
      padding: '22px 26px', borderRadius: 18,
      background: C.panel, border: `1px solid ${accent}66`,
      whiteSpace: 'pre-line', fontSize: 27, lineHeight: 1.55,
      fontFamily: MONO, ...enter(frame, delay),
    }}>
      <div style={{ color: accent, fontSize: 28, fontWeight: 900, marginBottom: 10 }}>{tag}</div>
      {text}
    </div>
  );
  return (
    <Area>
      {promptCard(slide.before, C.red, 30, 8, '✕ 演唱句埋在末尾 → 闭嘴')}
      <div style={{ position: 'absolute', left: 40, top: 250, right: 200, ...fade(frame, 38) }}>
        <Pill color={C.amber}>只把这句挪到人物后面</Pill>
      </div>
      {promptCard(slide.after, C.green, 340, 46, '✓ 演唱句前置 → 张嘴跟唱')}
      <div style={{ position: 'absolute', right: 0, top: 96 }}>{face(C.red, false)}</div>
      <div style={{ position: 'absolute', right: 0, top: 420 }}>{face(C.green, true)}</div>
      <div style={{
        position: 'absolute', left: 0, right: 0, top: 590, textAlign: 'center',
        fontSize: 38, fontWeight: 900, color: C.cyan, ...enter(frame, 70),
      }}>{slide.conclusion}</div>
    </Area>
  );
}

// 09 三个真相
export function PromptVisual({ slide, frame }) {
  return (
    <Area>
      {slide.items.map((it, i) => (
        <div key={it.bad} style={{
          position: 'absolute', top: 30 + i * 196, left: 0, right: 0,
          padding: '20px 24px', borderRadius: 18,
          background: C.panel, border: `1px solid ${C.line}`,
          ...enter(frame, 8 + i * 12),
        }}>
          <div style={{ fontSize: 30, color: C.red, fontWeight: 700 }}>✕ {it.bad}</div>
          <div style={{ fontSize: 26, color: C.violet, margin: '10px 0 10px 40px' }}>↓</div>
          <div style={{ fontSize: 32, color: C.green, fontWeight: 800 }}>✓ {it.good}</div>
        </div>
      ))}
    </Area>
  );
}

// 10 重试流水线
export function RetryVisual({ slide, frame }) {
  const hi = Math.floor(frame / 18) % slide.steps.length;
  return (
    <Area>
      {slide.steps.map((s, i) => (
        <div key={s} style={{
          position: 'absolute', top: 10 + i * 108, left: 0, right: 0,
          padding: '16px 24px', borderRadius: 16,
          display: 'flex', alignItems: 'center', gap: 20,
          background: i === hi ? `${C.amber}22` : C.panel,
          border: `1px solid ${i === hi ? C.amber : C.line}`,
          fontSize: 34, fontWeight: 700,
          ...enter(frame, 6 + i * 7),
        }}>
          <span style={{ fontFamily: MONO, color: C.cyan, fontSize: 24 }}>{String(i + 1).padStart(2, '0')}</span>
          {s}
        </div>
      ))}
      <div style={{ position: 'absolute', top: 570, left: 0, right: 0, display: 'flex', gap: 8 }}>
        {Array.from({ length: 18 }).map((_, i) => (
          <div key={i} style={{
            flex: 1, height: 44, borderRadius: 8,
            background: i === 6 ? C.red : i === 7 || i === 8 ? C.amber : i < 6 ? C.green : `${C.muted}33`,
            opacity: 0.5 + 0.5 * interpolate(frame, [10 + i * 2, 26 + i * 2], [0, 1], clamp),
            ...fade(frame, 10 + i * 2),
          }} />
        ))}
      </div>
      <div style={{ position: 'absolute', top: 650, left: 0, right: 0, ...fade(frame, 66) }}>
        <Pill color={C.red}>{slide.guard}</Pill>
      </div>
    </Area>
  );
}

// 11 性能柱状图
export function ChartVisual({ slide, frame }) {
  const max = Math.max(...slide.bars.map((b) => b.seconds));
  return (
    <Area>
      <div style={{ position: 'absolute', top: 10, right: 0, ...enter(frame, 30, 18) }}>
        <Pill color={C.green} style={{ fontSize: 40, padding: '14px 28px' }}>1.42×</Pill>
      </div>
      {slide.bars.map((b, i) => {
        const w = interpolate(frame, [14 + i * 10, 58 + i * 10], [0, (b.seconds / max) * 690], clamp);
        return (
          <div key={b.label} style={{ position: 'absolute', top: 90 + i * 178, left: 0, right: 0, ...enter(frame, 8 + i * 10) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <span style={{ fontSize: 38, fontWeight: 800, color: b.hi ? C.green : C.text }}>{b.label}</span>
              <span style={{ fontSize: 34, fontFamily: MONO, color: b.hi ? C.green : C.muted }}>{b.seconds}s · {b.note}</span>
            </div>
            <div style={{ height: 66, borderRadius: 14, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
              <div style={{
                width: w, height: '100%', borderRadius: 14,
                background: b.hi ? `linear-gradient(90deg, ${C.green}, ${C.cyan})` : `linear-gradient(90deg, ${C.violet}, #4B5B85)`,
                boxShadow: b.hi ? `0 0 32px ${C.green}66` : 'none',
              }} />
            </div>
          </div>
        );
      })}
      <div style={{ position: 'absolute', top: 570, left: 0, right: 0, textAlign: 'center', ...fade(frame, 64) }}>
        <Pill color={C.amber}>{slide.footer}</Pill>
      </div>
    </Area>
  );
}

// 12 收尾
export function OutroVisual({ slide, frame }) {
  return (
    <Area>
      <div style={{ position: 'absolute', top: 90, left: 0, right: 0, display: 'flex', flexWrap: 'wrap', gap: 18, justifyContent: 'center' }}>
        {slide.tags.map((t, i) => <Pill key={t} color={[C.cyan, C.violet, C.green, C.amber][i]} style={enter(frame, 6 + i * 7)}>{t}</Pill>)}
      </div>
      <div style={{
        position: 'absolute', top: 280, left: 0, right: 0,
        padding: '34px 28px', borderRadius: 22,
        background: C.panel, border: `1px solid ${C.cyan}55`,
        textAlign: 'center', ...enter(frame, 40, 18),
      }}>
        <div style={{ fontSize: 26, color: C.muted, marginBottom: 14 }}>开源仓库</div>
        <div style={{ fontSize: 44, fontWeight: 900, fontFamily: MONO, color: C.cyan, wordBreak: 'break-all' }}>
          github.com/dreign/<br />minimaxh3-mv
        </div>
      </div>
      <div style={{
        position: 'absolute', top: 700, left: 0, right: 0, textAlign: 'center',
        fontSize: 52, fontWeight: 900, color: C.amber,
        textShadow: `0 0 40px ${C.amber}55`, ...enter(frame, 64, 18),
      }}>点赞 · 收藏 · 试试看</div>
    </Area>
  );
}

// 12 ComfyUI 工作流：JSON 节点图
export function WorkflowVisual({ slide, frame }) {
  return (
    <Area>
      <div style={{ position: 'absolute', top: 20, left: 0, width: 430, ...enter(frame, 6) }}>
        <div style={{ fontSize: 30, color: C.muted, marginBottom: 18 }}>工作流 JSON 里有什么</div>
        {slide.nodes.map((n, i) => (
          <div key={n} style={{
            padding: '16px 20px', marginBottom: 12, borderRadius: 14,
            background: C.panel, border: `1px solid ${[C.cyan, C.violet, C.green, C.amber, C.red][i]}66`,
            fontSize: 30, fontFamily: MONO, color: [C.cyan, C.violet, C.green, C.amber, C.red][i],
            ...enter(frame, 12 + i * 6),
          }}>{n}</div>
        ))}
      </div>
      <div style={{ position: 'absolute', top: 20, right: 0, width: 470, ...enter(frame, 14) }}>
        <div style={{ fontSize: 30, color: C.muted, marginBottom: 18 }}>画布怎么用它</div>
        {slide.flow.map((s, i) => (
          <div key={s} style={{
            display: 'flex', alignItems: 'center', gap: 16,
            padding: '18px 20px', marginBottom: 14, borderRadius: 14,
            background: i === 3 ? `${C.violet}1A` : C.panel,
            border: `1px solid ${i === 3 ? `${C.violet}66` : C.line}`,
            fontSize: 29, ...enter(frame, 20 + i * 8),
          }}>
            <span style={{ fontFamily: MONO, fontSize: 22, color: C.cyan }}>{String(i + 1).padStart(2, '0')}</span>
            {s}
          </div>
        ))}
      </div>
    </Area>
  );
}

// 13 音频驱动链
export function AudioChainVisual({ slide, frame }) {
  const wave = interpolate(frame, [0, 24], [0, 34], clamp);
  return (
    <Area>
      {slide.chain.map((c, i) => (
        <div key={c.name} style={{
          position: 'absolute', top: 10 + i * 152, left: 0, right: 0,
          display: 'flex', alignItems: 'center', gap: 20,
          padding: '22px 24px', borderRadius: 18,
          background: i === 3 ? `${C.green}18` : C.panel,
          border: `1px solid ${i === 3 ? `${C.green}66` : C.line}`,
          ...enter(frame, 8 + i * 8),
        }}>
          <div style={{
            width: 68, height: 68, borderRadius: '50%', flexShrink: 0,
            border: `3px solid ${i === 3 ? C.green : C.cyan}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 24, fontFamily: MONO, color: i === 3 ? C.green : C.cyan,
          }}>{String(i + 1).padStart(2, '0')}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 38, fontWeight: 800 }}>{c.name}</div>
            <div style={{ fontSize: 26, color: C.muted, marginTop: 6 }}>{c.desc}</div>
          </div>
          {i === 3 && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height: 44 }}>
              {[0.5, 1, 0.7, 1, 0.4, 0.9].map((k, j) => (
                <div key={j} style={{
                  width: 8, height: wave * k, borderRadius: 4,
                  background: C.green, ...fade(frame, 40 + j * 3),
                }} />
              ))}
            </div>
          )}
        </div>
      ))}
      <div style={{ position: 'absolute', top: 640, left: 0, right: 0, ...fade(frame, 58) }}>
        <Pill color={C.amber}>{slide.note}</Pill>
      </div>
    </Area>
  );
}

// 14/15 模型链
export function ModelChainVisual({ slide, frame }) {
  const accent = slide.accent === 'violet' ? C.violet : C.cyan;
  return (
    <Area>
      <div style={{ position: 'absolute', top: 10, left: 0, right: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 34, color: C.muted }}>模型链</div>
        <Pill color={accent} style={{ fontSize: 34, padding: '12px 26px' }}>{slide.mode}</Pill>
      </div>
      {slide.nodes.map((n, i) => (
        <div key={n} style={{
          position: 'absolute', top: 90 + i * 132, left: i * 12, right: i * 12,
          padding: '22px 26px', borderRadius: 16,
          background: C.panel, border: `1px solid ${C.line}`,
          borderLeft: `5px solid ${accent}`,
          display: 'flex', alignItems: 'center', gap: 20,
          fontSize: 32, fontFamily: MONO, ...enter(frame, 10 + i * 8),
        }}>
          <span style={{ color: accent, fontSize: 24 }}>0{i + 1}</span>
          {n}
        </div>
      ))}
      <div style={{ position: 'absolute', top: 640, left: 0, right: 0, ...fade(frame, 56) }}>
        <Pill color={C.green}>{slide.meta}</Pill>
      </div>
    </Area>
  );
}

// 16 节点类型定位 / patch
export function PatchVisual({ slide, frame }) {
  return (
    <Area>
      {slide.roles.map((r, i) => (
        <div key={r.role} style={{
          position: 'absolute', top: 10 + i * 132, left: 0, right: 0,
          display: 'flex', alignItems: 'center', gap: 16,
          padding: '18px 22px', borderRadius: 14,
          background: C.panel, border: `1px solid ${C.line}`,
          ...enter(frame, 8 + i * 7),
        }}>
          <span style={{ fontFamily: MONO, fontSize: 27, color: C.cyan, width: 300 }}>{r.role}</span>
          <span style={{ fontSize: 22, color: C.muted }}>→</span>
          <span style={{ fontSize: 30, fontWeight: 700 }}>{r.use}</span>
        </div>
      ))}
      <div style={{
        position: 'absolute', top: 570, left: 0, right: 0,
        padding: '20px 24px', borderRadius: 16,
        background: `${C.red}18`, border: `1px solid ${C.red}66`,
        fontSize: 30, color: C.red, fontWeight: 800, ...enter(frame, 52),
      }}>⚠ {slide.warning}</div>
    </Area>
  );
}

// 17 首帧图 → i2v
export function I2vVisual({ slide, frame }) {
  return (
    <Area>
      {slide.steps.map((s, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        return (
          <div key={s} style={{
            position: 'absolute', top: 30 + row * 260, left: col * 486,
            width: 430, minHeight: 190,
            padding: '26px 28px', borderRadius: 18,
            background: i === 2 ? `${C.green}18` : C.panel,
            border: `1px solid ${i === 2 ? `${C.green}66` : C.line}`,
            fontSize: 34, fontWeight: 700, lineHeight: 1.4,
            ...enter(frame, 8 + i * 9),
          }}>
            <span style={{ fontFamily: MONO, fontSize: 22, color: C.cyan, display: 'block', marginBottom: 12 }}>
              STEP {i + 1}
            </span>
            {s}
          </div>
        );
      })}
      <div style={{ position: 'absolute', top: 590, left: 0, right: 0, ...fade(frame, 54) }}>
        <Pill color={C.amber}>{slide.note}</Pill>
      </div>
    </Area>
  );
}

// 18 参数面板
export function ParamsVisual({ slide, frame }) {
  const colors = [C.violet, C.cyan, C.green, C.amber];
  return (
    <Area>
      <div style={{
        position: 'absolute', top: 10, left: 0, right: 0,
        padding: '18px 24px', borderRadius: 16,
        background: C.panel, border: `1px solid ${C.line}`,
        fontSize: 28, color: C.muted, ...enter(frame, 6),
      }}>⚙ 节点参数 · 来自 /object_info</div>
      {slide.widgets.map((w, i) => (
        <div key={w.name} style={{
          position: 'absolute', top: 100 + i * 118, left: 0, right: 0,
          display: 'flex', alignItems: 'center', gap: 20,
          padding: '18px 22px', borderRadius: 14,
          background: C.panel, border: `1px solid ${colors[i]}55`,
          ...enter(frame, 12 + i * 7),
        }}>
          <div style={{ width: 150, fontSize: 30, fontWeight: 800, color: colors[i] }}>{w.name}</div>
          <div style={{
            flex: 1, padding: '10px 18px', borderRadius: 10,
            background: 'rgba(0,0,0,0.28)', border: `1px solid ${C.line}`,
            fontSize: 27, fontFamily: MONO, color: C.text,
          }}>{w.value}</div>
        </div>
      ))}
      <div style={{ position: 'absolute', top: 590, left: 0, right: 0, ...fade(frame, 52) }}>
        <Pill color={C.green}>{slide.note}</Pill>
      </div>
    </Area>
  );
}

export const VISUALS = {
  cover: CoverVisual,
  compare: CompareVisual,
  stack: StackVisual,
  pipeline: PipelineVisual,
  equation: EquationVisual,
  combo: ComboVisual,
  story: StoryVisual,
  lipsync: LipsyncVisual,
  prompt: PromptVisual,
  retry: RetryVisual,
  chart: ChartVisual,
  workflow: WorkflowVisual,
  audiochain: AudioChainVisual,
  modelchain: ModelChainVisual,
  patch: PatchVisual,
  i2v: I2vVisual,
  params: ParamsVisual,
  outro: OutroVisual,
};
