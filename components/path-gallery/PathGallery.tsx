"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { GALLERY_CONFIG, SHAPES } from "./config";
import { createGallery, type GalleryEngine } from "./engine";
import { ShapeToggle } from "./ShapeToggle";
import styles from "./PathGallery.module.css";

type Props = {
  /** Shows the temporary shape switch. */
  controls?: boolean;
  /** Moves to the next shape on its own after each hold. */
  autoplay?: boolean;
};

/** Full-screen hero: archive images flowing along the lines of each shape. */
export function PathGallery({ controls = true, autoplay = true }: Props) {
  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const quoteRef = useRef<HTMLParagraphElement>(null);
  const engineRef = useRef<GalleryEngine | null>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const engine = createGallery({
      stage: stageRef.current!,
      canvas: canvasRef.current!,
      quote: quoteRef.current!,
      autoplay,
      onShapeChange: setIndex,
    });
    engineRef.current = engine;
    return () => engine.destroy();
  }, [autoplay]);

  return (
    <section
      ref={stageRef}
      className={styles.stage}
      style={{ "--gallery-background": GALLERY_CONFIG.background } as CSSProperties}
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      {/* Filled by the engine, which splits it into lines to animate. */}
      <p ref={quoteRef} className={styles.quote} aria-live="polite" />
      {controls && (
        <ShapeToggle count={SHAPES.length} index={index} onSelect={(i) => engineRef.current?.goTo(i)} />
      )}
    </section>
  );
}
