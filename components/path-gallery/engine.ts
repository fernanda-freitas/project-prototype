/*
 * The gallery engine: loads shapes and images, builds layouts, and runs the timeline on a
 * canvas. Imperative on purpose, so React stays out of the animation frame loop.
 * Ported from khazaaen-sousa/index.html.
 */
import { GALLERY_CONFIG, IMAGE_DIR, IMAGE_FADE_MS, LAYOUT, SHAPES, SHAPES_URL } from "./config";
import { drifted, driftDistance, type Pose } from "./drift";
import { lerp, type Path } from "./geometry";
import { GALLERY_IMAGES } from "./images";
import { buildLayouts, type GalleryFile, type Layout, type Rect, type ShapeInput } from "./layout";

type Pictured = GalleryFile & { bitmap: HTMLImageElement | null; loadedAt: number };

/** The precomputed shapes file (scripts/gallery-shapes.mjs). */
type ShapesFile = {
  zoom: number;
  scales: number[];
  shapes: { file: string; height: number; paths: { closed: boolean; length: number; points: number[] }[] }[];
};

// Widths the image optimizer serves (Next's default imageSizes).
const IMAGE_WIDTHS = [64, 96, 128, 256, 384];

export type GalleryEngine = {
  /** Moves to a shape from wherever the images are now, even mid-transition. */
  goTo(index: number): void;
  destroy(): void;
};

type Options = {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  quote: HTMLElement;
  /** Moves to the next shape on its own after each hold. */
  autoplay?: boolean;
  onShapeChange?: (index: number) => void;
};

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createGallery({ stage, canvas, quote, autoplay = true, onShapeChange }: Options): GalleryEngine {
  const ctx = canvas.getContext("2d")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The pool holds three copies of every file. Each shape takes as many as its paths can
  // hold at the set spacing, so a picture only repeats once the whole archive is in use.
  const files: Pictured[] = GALLERY_IMAGES.map(([file, width, height]) => ({
    file,
    aspect: width / height,
    isLandscape: width > height,
    bitmap: null,
    loadedAt: 0,
  }));
  const pool = shuffled([...files, ...files, ...files], mulberry32(GALLERY_CONFIG.seed));

  // Layouts are in reference px (see LAYOUT); `scale` maps them to the stage's width.
  let layouts: Layout[] = [];
  const rippleRadius = GALLERY_CONFIG.rippleRadius * LAYOUT.zoom;
  let scale = 1;
  let viewWidth = 0,
    viewHeight = 0;
  // The shapes' centre, from the top of the stage, in screen px: the middle of the first
  // screen, where the quote sits (top: 50svh). The stage extends down to the tallest shape.
  let originY = 0;
  let extentBelow = 0; // in reference px
  let shapeIndex = 0; // the shape on screen, or the one being moved to
  // Where the current transition starts: the previous shape's layout, still gliding, or the
  // poses images were frozen at if a transition was interrupted.
  let fromLayout: Layout | null = null;
  let fromPoses: (Pose | null)[] = [];
  // The glide never stops, not even during transitions, so images never come to a rest.
  let driftElapsed = 0;
  let phase: "hold" | "transition" = "hold";
  let phaseElapsed = 0;
  let lastFrame = 0;
  let quoteWidth = 0;
  let raf = 0;
  let destroyed = false;

  const transitionDuration = () => (reducedMotion ? 1 : GALLERY_CONFIG.transitionMs);

  /* ---------- sizing ---------- */

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = stage.clientWidth;
    viewHeight = stage.clientHeight;
    scale = Math.max(LAYOUT.minScale, viewWidth / LAYOUT.referenceWidth);
    stage.style.setProperty("--gallery-scale", String(scale));
    originY = quote.offsetTop;
    updateHeight();
    canvas.width = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, canvas.width / 2, originY * dpr);
    ctx.imageSmoothingQuality = "high";
    rewrapQuote();
  }

  // The stage grows down to the lowest image of any shape, so scrolling reveals them all.
  // The same height for all shapes keeps the page from jumping as they change.
  function updateHeight() {
    if (extentBelow) stage.style.setProperty("--gallery-height", `${Math.ceil(originY + extentBelow * scale)}px`);
  }

  // The quote's text box in reference px, so images keep clear of it whatever the shape's
  // scale or wording. Measured on a hidden copy at the reference size (scale 1), so the
  // layout is the same whatever width the page loads at, and the quote on screen is left alone.
  function measureQuote(text: string): Rect {
    const probe = quote.cloneNode() as HTMLElement;
    probe.style.visibility = "hidden";
    probe.style.setProperty("--gallery-scale", "1");
    probe.textContent = text;
    stage.append(probe);
    const range = document.createRange();
    range.selectNodeContents(probe);
    const box = range.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    probe.remove();
    return {
      x: box.left + box.width / 2 - (frame.left + frame.width / 2),
      y: box.top + box.height / 2 - (frame.top + originY),
      w: box.width,
      h: box.height,
    };
  }

  /* ---------- drawing ---------- */

  // An image's position at this point of the transition. An image only one of the two
  // shapes uses stays where it is and fades.
  function poseOf(i: number, progress: number): Pose | null {
    // Both ends keep gliding, so the blend starts and ends at the glide's own speed.
    const d = glide();
    const start = fromLayout ? drifted(fromLayout[i], d, LAYOUT.imageSize) : fromPoses[i],
      end = drifted(layouts[shapeIndex][i], d, LAYOUT.imageSize);
    if (!start && !end) return null;
    const a: Pose = start || { ...end!, alpha: 0 };
    const b: Pose = end || { ...start!, alpha: 0 };
    const delay = Math.min(1, Math.hypot(a.x, a.y) / rippleRadius) * (1 - GALLERY_CONFIG.moveShare);
    const t = easeInOut(Math.min(1, Math.max(0, (progress - delay) / GALLERY_CONFIG.moveShare)));
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      w: lerp(a.w, b.w, t),
      h: lerp(a.h, b.h, t),
      alpha: lerp(a.alpha ?? 1, b.alpha ?? 1, t),
    };
  }

  // How far every image has glided along its line since the page started.
  function glide() {
    return reducedMotion ? 0 : driftDistance(driftElapsed, GALLERY_CONFIG.driftSpeed, GALLERY_CONFIG.driftEase);
  }

  // Where an image is now: moving between shapes, or gliding on the current one.
  function currentPose(i: number): Pose | null {
    if (phase === "transition") return poseOf(i, phaseElapsed / transitionDuration());
    return drifted(layouts[shapeIndex][i], glide(), LAYOUT.imageSize);
  }

  function draw() {
    const now = performance.now();
    // Multiply needs an opaque backdrop to act on, so the background is painted here too.
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = GALLERY_CONFIG.background;
    // Drawing happens in reference px; these are the stage's edges in those units.
    const left = viewWidth / 2 / scale,
      top = originY / scale,
      bottom = (viewHeight - originY) / scale;
    ctx.fillRect(-left, -top, 2 * left, top + bottom);
    ctx.globalCompositeOperation = "multiply";

    // Below the minimum size, images stop shrinking: they grow around their own centre.
    const grow = Math.max(1, LAYOUT.minImageSize / (LAYOUT.imageSize * scale));

    pool.forEach((image, i) => {
      const pose = image.bitmap && currentPose(i);
      if (!pose || pose.alpha! <= 0) return;
      const w = pose.w * grow,
        h = pose.h * grow;
      if (Math.abs(pose.x) - w / 2 > left || pose.y + h / 2 < -top || pose.y - h / 2 > bottom) return;
      // Images appear as they arrive, each with a short fade.
      ctx.globalAlpha = pose.alpha! * Math.min(1, (now - image.loadedAt) / IMAGE_FADE_MS);
      ctx.drawImage(image.bitmap!, pose.x - w / 2, pose.y - h / 2, w, h);
    });
  }

  /* ---------- quote ---------- */

  // Splits the quote into its lines as the browser wraps them, so each can animate alone.
  function renderQuoteLines() {
    const words = SHAPES[shapeIndex].quote.split(" ").map((word) => {
      const span = document.createElement("span");
      span.textContent = word;
      return span;
    });
    quote.replaceChildren(...words.flatMap((span) => [span, " "]));

    const lines: string[][] = [];
    let lineTop: number | null = null;
    for (const word of words) {
      if (word.offsetTop !== lineTop) {
        lines.push([]);
        lineTop = word.offsetTop;
      }
      lines[lines.length - 1].push(word.textContent!);
    }

    quote.replaceChildren(
      ...lines.map((line, index) => {
        const span = document.createElement("span");
        span.dataset.line = "";
        span.style.setProperty("--line-index", String(index));
        span.textContent = line.join(" ");
        return span;
      }),
    );
    quoteWidth = quote.clientWidth;
  }

  function showQuote() {
    delete quote.dataset.settled;
    renderQuoteLines();
    quote.dataset.visible = "";
  }

  // A narrower stage can change where lines break. They rewrap without replaying the fade.
  function rewrapQuote() {
    if (!quote.querySelector("[data-line]") || quote.clientWidth === quoteWidth) return;
    quote.dataset.settled = "";
    renderQuoteLines();
  }

  /* ---------- timeline ---------- */

  // Starts the next transition from wherever the images are now, even mid-transition.
  function goTo(index: number) {
    if (index === shapeIndex || !layouts.length) return;
    if (phase === "hold") {
      fromLayout = layouts[shapeIndex];
    } else {
      // Interrupted mid-transition: start from wherever the images are right now.
      fromPoses = pool.map((_, i) => currentPose(i));
      fromLayout = null;
    }
    shapeIndex = index;
    phase = "transition";
    phaseElapsed = 0;
    delete quote.dataset.visible;
    onShapeChange?.(index);
  }

  function frame(now: number) {
    // Time only advances while the tab is visible, so a background tab never skips a shape.
    const step = Math.min(now - lastFrame, 100);
    phaseElapsed += step;
    driftElapsed += step;
    lastFrame = now;

    if (autoplay && phase === "hold" && phaseElapsed >= GALLERY_CONFIG.holdMs) {
      goTo((shapeIndex + 1) % SHAPES.length);
    }

    if (phase === "transition" && phaseElapsed >= transitionDuration()) {
      phase = "hold";
      phaseElapsed = 0;
      showQuote();
    }

    // Something always moves (a transition or the glide), so every frame is drawn.
    draw();
    raf = requestAnimationFrame(frame);
  }

  /* ---------- setup ---------- */

  // Through Next's image optimizer: resized to what the screen needs, as WebP/AVIF.
  function imageUrl(file: string) {
    const largestSide = LAYOUT.imageSize * 1.25 * scale * Math.min(window.devicePixelRatio || 1, 2);
    const width = IMAGE_WIDTHS.find((w) => w >= largestSide) ?? IMAGE_WIDTHS.at(-1)!;
    return `/_next/image?url=${encodeURIComponent(IMAGE_DIR + file)}&w=${width}&q=75`;
  }

  function loadImage(file: Pictured, urgent: boolean) {
    const el = new Image();
    el.decoding = "async";
    if (urgent) el.fetchPriority = "high";
    el.onload = () => {
      file.bitmap = el;
      file.loadedAt = performance.now();
    };
    el.onerror = () => console.warn("Could not load", file.file);
    el.src = imageUrl(file.file);
  }

  async function loadShapes(): Promise<{ height: number; paths: Path[] }[]> {
    const response = await fetch(SHAPES_URL);
    if (!response.ok) throw new Error(`${SHAPES_URL} was not found (run npm run gallery:shapes)`);
    const data: ShapesFile = await response.json();
    if (data.zoom !== LAYOUT.zoom || data.scales.join() !== SHAPES.map((s) => s.scale).join()) {
      console.warn(`${SHAPES_URL} is out of date with config.ts: run npm run gallery:shapes`);
    }
    return data.shapes.map(({ height, paths }) => ({
      height,
      paths: paths.map(({ closed, length, points }) => ({
        closed,
        length,
        points: Array.from({ length: points.length / 2 }, (_, k) => ({ x: points[2 * k], y: points[2 * k + 1] })),
      })),
    }));
  }

  const observer = new ResizeObserver(resize);

  async function start() {
    resize();
    observer.observe(stage);

    // Images keep clear of the quote, so the font that sets its size must be ready first.
    const family = getComputedStyle(quote).fontFamily;
    const fontReady = document.fonts.load(`500 32px ${family}`).catch(() => {});
    const [loaded] = await Promise.all([loadShapes(), fontReady]);
    if (destroyed) return;

    const shapes: ShapeInput[] = loaded.map((shape, i) => ({ ...shape, quote: measureQuote(SHAPES[i].quote) }));
    layouts = buildLayouts(shapes, pool, files, LAYOUT);
    extentBelow = Math.max(0, ...layouts.flat().map((r) => (r ? r.y + r.h / 2 : 0))) + LAYOUT.imageSize / 2;
    updateHeight();

    // No waiting for images: the first shape's load first, and each appears as it arrives.
    const firstShape = new Set(pool.filter((_, i) => layouts[0][i]));
    files.forEach((file) => {
      if (firstShape.has(file)) loadImage(file, true);
    });
    files.forEach((file) => {
      if (!firstShape.has(file)) loadImage(file, false);
    });

    showQuote();
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }

  start().catch((error) => {
    if (destroyed) return;
    console.error(error);
    quote.textContent = `Could not load the shapes: ${error.message}`;
    quote.dataset.visible = "";
  });

  return {
    goTo,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
    },
  };
}
