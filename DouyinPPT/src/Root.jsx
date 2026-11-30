import React from 'react';
import { AbsoluteFill, Composition, Series } from 'remotion';
import timeline from '../public/data/timeline.json';
import { C, FONT } from './lib';
import { Slide } from './Slide';

export const MVPresentation = () => (
  // 统一继承色：Remotion 里 AbsoluteFill 兄弟节点不会传色，不在这里设就会落成浏览器默认黑字
  <AbsoluteFill style={{ color: C.text, fontFamily: FONT }}>
    <Series>
      {timeline.slides.map((slide) => (
        <Series.Sequence
          key={slide.id}
          durationInFrames={slide.durationInFrames}
          name={`${String(slide.index).padStart(2, '0')} ${slide.id}`}
        >
          <Slide slide={slide} total={timeline.slides.length} />
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

export const RemotionRoot = () => (
  <Composition
    id="MVPresentation"
    component={MVPresentation}
    durationInFrames={timeline.totalFrames}
    fps={timeline.fps}
    width={timeline.width}
    height={timeline.height}
  />
);
