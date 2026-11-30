import React from 'react';
import { Audio, staticFile, useCurrentFrame } from 'remotion';
import { Background, Footer, PageChrome, Subtitle, Title } from './lib';
import { VISUALS } from './visuals';

export const Slide = ({ slide, total }) => {
  const frame = useCurrentFrame();
  const Visual = VISUALS[slide.visual] || (() => null);
  return (
    <>
      <Background frame={frame} />
      <PageChrome slide={slide} frame={frame} total={total} />
      <Title slide={slide} frame={frame} />
      <Visual slide={slide} frame={frame} />
      <Subtitle slide={slide} frame={frame} />
      <Footer frame={frame} />
      <Audio src={staticFile(slide.audio)} />
    </>
  );
};
