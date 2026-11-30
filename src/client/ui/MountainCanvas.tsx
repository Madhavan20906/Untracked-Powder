import { useEffect, useRef } from 'react';
import type { Mountain, Tier } from '../../shared/types.ts';
import type { Insets } from '../render/layout.ts';
import { Stage } from '../render/stage.ts';
import type { Groove } from '../render/tracks.ts';
import { prefersReducedMotion } from '../lib/game.ts';

type Props = {
  m: Mountain | null;
  signName: string;
  tiers: Tier[];
  grooves: Groove[];
  insets: Insets;
  onStage?: (s: Stage | null) => void;
  label: string;
};

/** Owns the canvas + Stage; everything interactive talks to the Stage directly. */
export function MountainCanvas({ m, signName, tiers, grooves, insets, onStage, label }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const s = new Stage(cv);
    s.reducedMotion = prefersReducedMotion();
    stage.current = s;
    onStage?.(s);
    const ro = new ResizeObserver(() => s.resize());
    ro.observe(cv);
    // canvas text needs the bundled fonts; redraw once they're in
    void document.fonts?.ready.then(() => s.resize());
    return () => {
      ro.disconnect();
      s.destroy();
      stage.current = null;
      onStage?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (m) stage.current?.setMountain(m, signName); }, [m, signName]);
  useEffect(() => { stage.current?.setInsets(insets); }, [insets.top, insets.bottom, insets.left, insets.right]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { stage.current?.setSnow(tiers, grooves); }, [tiers, grooves]);

  return <canvas ref={ref} className="stage" role="img" aria-label={label} />;
}
