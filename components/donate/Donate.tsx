"use client";

/*
 * Donate hero: glyphs fall into a pile around a quote, and can be picked up and thrown.
 * Ported from khazaaen-sousa/donate.html, simplified: Matter.js runs the world (Runner) and
 * clears the canvas each frame (Render); this file adds the glyphs' drawing, the empty zone
 * around the quote and the changing quotes. Glyph outlines are precomputed by
 * scripts/donate-glyphs.mjs.
 */
import Matter from "matter-js";
import { useEffect, useRef } from "react";

const CONFIG = {
  holdMs: 10000, // how long each quote stays before the next
  designWidth: 1440, // glyphs have their design size on a screen this wide, and scale with it...
  minScale: 0.35, // ...but never below this share of it (phones)...
  maxScale: 1.2, // ...nor above this one (very wide screens)
  clearMinWidth: 340, // the empty zone around the quote is at least this wide, in px...
  quoteMargin: 20, // ...and wider and taller than the quote's words by this much each side
  fillHeight: 0.7, // the pile rises to about this share of the screen height
  fill: 0.65, // how much of the room below that line the glyphs' outlines add up to
  dropMs: 3000, // how long the glyphs take to rain in
  gravity: 1.4,
  zoneFitMs: 900, // how long the empty zone takes to fit a new quote
  quoteFadeMs: 700, // matches the quote's fade-out
  recycleMs: 4000, // every so often...
  recycleCount: 3, // ...this many glyphs at the bottom fade and fall away, and as many new ones fall in
  recycleFadeMs: 1200, // how long a leaving glyph takes to fade out

  // Dragging and collisions
  dragStrength: 0.2, // how tightly a grabbed glyph follows the pointer (0.05 loose, 1 rigid)
  dragDamping: 0.1, // how much the pull is smoothed, so it doesn't wobble (0 to 0.5)
  airDrag: 0.012, // lower keeps glyphs moving or spinning for longer once thrown
  bounce: 0.05, // 0 thuds, 0.5 bounces off other glyphs
  friction: 0.8, // how much glyphs grip each other as they slide (0 to 1)
  weight: 0.001, // density: heavier glyphs push lighter ones aside harder
};

const QUOTES = [
  "Contribute to preserving the Arab heritage",
  "Help keep Palestinian memory open to all",
  "Every document saved is a story kept alive",
];

const BACKGROUND = "#896a47";
const GLYPHS_URL = "/donate/glyphs.json";

/** As written by scripts/donate-glyphs.mjs, in design px. */
type GlyphFile = { d: string; centre: Matter.Vector; outline: number[]; area: number; radius: number };
type Template = GlyphFile & { path: Path2D; points: Matter.Vector[] };
/** `passing`: falling through the zone (and the glyphs on it), for how long so far, in ms. */
/** `leaving`: fading out and falling away, for how long so far, in ms. */
type Glyph = { body: Matter.Body; template: Template; local: Matter.Vector; passing?: number; leaving?: number };
type Size = { width: number; height: number };

const { Bodies, Body, Composite, Engine, Events, Mouse, MouseConstraint, Query, Render, Runner, Sleeping } = Matter;

export function Donate() {
  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const quoteRef = useRef<HTMLParagraphElement>(null);
  const measureRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let stop = () => { };
    let destroyed = false;
    const quote = quoteRef.current!;
    // The zone is sized from the quote, so the font must be ready first.
    const fontReady = document.fonts.load(`500 32px ${getComputedStyle(quote).fontFamily}`).catch(() => { });
    Promise.all([fetch(GLYPHS_URL).then((r) => r.json() as Promise<GlyphFile[]>), fontReady])
      .then(([file]) => {
        if (destroyed) return;
        const templates = file.map((g) => ({
          ...g,
          path: new Path2D(g.d),
          points: Array.from({ length: g.outline.length / 2 }, (_, k) => ({ x: g.outline[2 * k], y: g.outline[2 * k + 1] })),
        }));
        stop = run(stageRef.current!, canvasRef.current!, quote, measureRef.current!, templates);
      })
      .catch((error) => console.error(`Could not load ${GLYPHS_URL}`, error));
    return () => {
      destroyed = true;
      stop();
    };
  }, []);

  const quoteClass =
    "pointer-events-none absolute top-1/2 left-1/2 m-0 w-full max-w-[min(340px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 text-center font-(family-name:--font-mona) text-[32px] leading-none font-medium text-balance text-[#111] uppercase";

  return (
    <section ref={stageRef} className="relative h-svh overflow-hidden" style={{ background: BACKGROUND }}>
      <canvas ref={canvasRef} className="absolute inset-0 block" />
      {/* Filled by run(); glyphs under its box stay draggable. */}
      <p
        ref={quoteRef}
        aria-live="polite"
        className={`${quoteClass} opacity-0 transition-opacity duration-700 data-visible:opacity-100`}
      />
      {/* An invisible copy of the next quote, measured to size the empty zone before it shows. */}
      <p ref={measureRef} aria-hidden className={`${quoteClass} invisible`} />
    </section>
  );
}

/** Builds the world and runs it; returns a function that stops everything. */
function run(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  quote: HTMLElement,
  measure: HTMLElement,
  templates: Template[],
) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 });
  engine.gravity.y = CONFIG.gravity;
  const render = Render.create({
    canvas,
    engine,
    options: {
      width: stage.clientWidth,
      height: stage.clientHeight,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      wireframes: false,
      background: "transparent",
    },
  });
  const runner = Runner.create();

  let width = 0,
    height = 0,
    scale = 1;
  let glyphs: Glyph[] = [];
  let walls: Matter.Body[] = [];
  let zone: Matter.Body | null = null;
  let zoneSize: Size = { width: 0, height: 0 };
  let zoneFit: { from: Size; to: Size; elapsed: number } | null = null;
  let dropQueue: Template[] = [];
  // On a narrow screen the zone spans nearly the whole width, and glyphs landing on it wedge
  // into an arch over it, so nothing reaches the space below. There, the glyphs that belong
  // below the zone fall first, straight through it, and only collide once they're under it.
  let passThrough = 0;
  let narrow = false;
  let recycleElapsed = 0;
  let dropEvery = 0,
    dropElapsed = 0;
  let quoteIndex = 0;
  const timers: number[] = [];

  /* ---------- world ---------- */

  // Floor and side walls just past the screen's edges, so glyphs are cropped at the edges.
  function buildWalls() {
    Composite.remove(engine.world, walls);
    const overhang = 45 * scale,
      thick = 400,
      tall = height * 6;
    walls = [
      Bodies.rectangle(width / 2, height + overhang + thick / 2, width * 3, thick, { isStatic: true }),
      Bodies.rectangle(-overhang - thick / 2, height - tall / 2, thick, tall, { isStatic: true }),
      Bodies.rectangle(width + overhang + thick / 2, height - tall / 2, thick, tall, { isStatic: true }),
    ];
    walls.forEach((wall) => (wall.render.visible = false));
    Composite.add(engine.world, walls);
  }

  // The invisible pill in the middle that keeps glyphs off the quote; they roll off its ends.
  function buildZone(size: Size) {
    if (zone) Composite.remove(engine.world, zone);
    zone = Bodies.rectangle(width / 2, height / 2, size.width, size.height, {
      isStatic: true,
      friction: 0.9,
      chamfer: { radius: Math.min(size.width, size.height) / 2 - 0.01, quality: 16 },
      render: { visible: false },
    });
    zoneSize = size;
    Composite.add(engine.world, zone);
  }

  function zoneSizeFor(text: string): Size {
    measure.textContent = text;
    const range = document.createRange();
    range.selectNodeContents(measure);
    const box = range.getBoundingClientRect();
    const w = Math.max(CONFIG.clearMinWidth, box.width + 2 * CONFIG.quoteMargin);
    const h = box.height + 2 * CONFIG.quoteMargin;
    return { width: Math.max(w, h), height: h };
  }

  // Roughly how many glyphs it takes to fill the screen around the zone up to the fill line.
  function planDrop() {
    const overhang = 45 * scale;
    const zoneArea = (zoneSize.width - zoneSize.height) * zoneSize.height + Math.PI * (zoneSize.height / 2) ** 2;
    const target = ((width + 2 * overhang) * (height * CONFIG.fillHeight + overhang) - zoneArea) * CONFIG.fill;
    dropQueue = [];
    for (let area = 0; area < target;) {
      const template = templates[Math.floor(Math.random() * templates.length)];
      dropQueue.push(template);
      area += template.area * scale * scale;
    }
    dropEvery = CONFIG.dropMs / dropQueue.length;

    const biggest = Math.max(...templates.map((t) => t.radius)) * scale;
    narrow = width / 2 + overhang - zoneSize.width / 2 < biggest * 2.5;
    recycleElapsed = 0;
    const room = target / CONFIG.fill;
    const zoneTop = height / 2 - zoneSize.height / 2;
    const roomBelow = (width + 2 * overhang) * (height + overhang - zoneTop) - zoneArea;
    passThrough = narrow ? Math.round(dropQueue.length * Math.min(1, Math.max(0, roomBelow / room))) : 0;
    dropElapsed = dropEvery;
  }

  // A glyph collides as its convex outline; `local` is where its drawing sits from the body's centre.
  // Drops the next glyph above the screen, as the original does: never onto another one. If
  // others are still falling in that column it goes just above them; if the pile there has
  // reached the top, another column is tried. If none has room for a while, the rest are skipped.
  let failedDrops = 0;
  function dropNext() {
    const template = dropQueue[0];
    const r = template.radius * scale;
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = r * 0.6 + Math.random() * (width - r * 1.2);
      const column = { min: { x: x - r, y: -height * 3 }, max: { x: x + r, y: r * 0.5 } };
      const inColumn = Query.region(bodies(), column);
      if (inColumn.some((body) => body.isSleeping || body.speed < 0.5)) continue;
      const y = Math.min(-r - 10, ...inColumn.map((body) => body.bounds.min.y - r - 6));
      if (y < -height * 2) continue;
      dropQueue.shift();
      failedDrops = 0;
      place(template, x, y);
      return;
    }
    if (++failedDrops > 40) dropQueue = [];
  }

  function place(template: Template, x: number, y: number) {
    const body = Bodies.fromVertices(
      x,
      y,
      [template.points.map((p) => ({ x: x + p.x * scale, y: y + p.y * scale }))],
      {
        friction: CONFIG.friction,
        frictionStatic: 1,
        restitution: CONFIG.bounce,
        frictionAir: CONFIG.airDrag,
        density: CONFIG.weight,
        slop: 0.02,
        render: { visible: false },
      },
    );
    const local = { x: x - body.position.x, y: y - body.position.y };
    Body.setAngle(body, (Math.random() - 0.5) * 1.2);
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.04);
    Composite.add(engine.world, body);
    const glyph: Glyph = { body, template, local };
    if (passThrough > 0) {
      passThrough--;
      body.collisionFilter.mask = 0;
      glyph.passing = 0;
    }
    glyphs.push(glyph);
  }

  function buildWorld() {
    Composite.remove(engine.world, glyphs.map((g) => g.body));
    glyphs = [];
    width = stage.clientWidth;
    height = stage.clientHeight;
    scale = Math.min(CONFIG.maxScale, Math.max(CONFIG.minScale, width / CONFIG.designWidth));
    Render.setSize(render, width, height);
    buildWalls();
    // Replaces the zone (buildZone removes the old one) at the new size and centre.
    buildZone(zoneSizeFor(QUOTES[quoteIndex]));
    zoneFit = null;
    planDrop();
    // Without motion the glyphs are shown already settled.
    // (Each update drops glyphs in on schedule, as when it runs.)
    if (reducedMotion) {
      for (let t = 0; t < CONFIG.dropMs + 8000; t += 1000 / 60) Engine.update(engine, 1000 / 60);
    }
  }

  const wakeAll = () => glyphs.forEach(({ body }) => Sleeping.set(body, false));

  // Each step: the next glyph falls in, and the zone grows or shrinks toward the next quote.
  Events.on(engine, "beforeUpdate", () => {
    const ms = runner.delta;
    if (dropQueue.length && (dropElapsed += ms) >= dropEvery) {
      dropElapsed = 0;
      dropNext();
    }
    // Once the first rain-in is over, the pile keeps renewing itself.
    if (!dropQueue.length && !reducedMotion && (recycleElapsed += ms) >= CONFIG.recycleMs) {
      recycleElapsed = 0;
      recycle();
    }
    for (const glyph of glyphs) if (glyph.leaving !== undefined) glyph.leaving += ms;
    const gone = glyphs.filter((g) => g.leaving! >= CONFIG.recycleFadeMs);
    if (gone.length) {
      Composite.remove(engine.world, gone.map((g) => g.body));
      glyphs = glyphs.filter((g) => !gone.includes(g));
    }
    // A glyph falling through collides again once it's below the zone (or after a while, if it
    // stopped inside it, which pushes it out).
    for (const glyph of glyphs) {
      if (glyph.passing === undefined) continue;
      glyph.passing += ms;
      if (glyph.body.bounds.min.y > zone!.bounds.max.y || glyph.passing > 6000) {
        glyph.body.collisionFilter.mask = 0xffffffff;
        glyph.passing = undefined;
      }
    }
    if (zoneFit) {
      zoneFit.elapsed = Math.min(zoneFit.elapsed + ms, CONFIG.zoneFitMs);
      const t = zoneFit.elapsed / CONFIG.zoneFitMs;
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const { from, to } = zoneFit;
      buildZone({ width: from.width + (to.width - from.width) * eased, height: from.height + (to.height - from.height) * eased });
      wakeAll();
      if (t === 1) zoneFit = null;
    }
  });

  /* ---------- drawing ---------- */

  // A few glyphs from the bottom of the pile stop colliding, so they fall out of the screen as
  // they fade, and the pile settles into the room they leave. As many new ones fall in on top
  // (on a narrow screen, through the zone, to reach the bottom).
  function recycle() {
    const bottom = glyphs
      .filter((g) => g.leaving === undefined && g.passing === undefined && g.body !== dragger.body && g.body.bounds.min.y < height)
      .sort((a, b) => b.body.bounds.max.y - a.body.bounds.max.y)
      .slice(0, CONFIG.recycleCount * 3);
    const leaving = bottom.sort(() => Math.random() - 0.5).slice(0, CONFIG.recycleCount);
    for (const glyph of leaving) {
      glyph.leaving = 0;
      glyph.body.collisionFilter.mask = 0;
      glyph.body.frictionAir = 0.04;
    }
    wakeAll();
    for (let i = 0; i < leaving.length; i++) dropQueue.push(templates[Math.floor(Math.random() * templates.length)]);
    if (narrow) passThrough += leaving.length;
  }

  // Render clears the canvas each frame; the glyphs are drawn on it here, as their real shapes.
  Events.on(render, "afterRender", () => {
    const ctx = render.context;
    ctx.fillStyle = "#000";
    for (const { body, template, local, leaving } of glyphs) {
      if (body.position.y + template.radius * scale < 0) continue;
      ctx.save();
      if (leaving !== undefined) ctx.globalAlpha = Math.max(0, 1 - leaving / CONFIG.recycleFadeMs);
      ctx.translate(body.position.x, body.position.y);
      ctx.rotate(body.angle);
      ctx.translate(local.x, local.y);
      ctx.scale(scale, scale);
      ctx.translate(-template.centre.x, -template.centre.y);
      ctx.fill(template.path);
      ctx.restore();
    }
    // A hand over glyphs that can be picked up.
    canvas.style.cursor = dragger.body ? "grabbing" : Query.point(bodies(true), mouse.position).length ? "grab" : "";
  });

  /* ---------- dragging ---------- */

  // Grabbing a glyph pulls it along with a springy link, so it still pushes the others aside.
  const mouse = Mouse.create(canvas);
  const dragger = MouseConstraint.create(engine, {
    mouse,
    constraint: { stiffness: CONFIG.dragStrength, damping: CONFIG.dragDamping, render: { visible: false } },
  });
  Composite.add(engine.world, dragger);
  // `staying`: leaves out glyphs fading away (they can't be picked up).
  const bodies = (staying = false) => glyphs.filter((g) => !staying || g.leaving === undefined).map((g) => g.body);

  // Matter.js takes over the wheel and every touch on the canvas, which would stop the page
  // scrolling to the footer. The wheel goes back to the page; a touch only grabs a glyph if it
  // starts on one, otherwise it scrolls.
  const m = mouse as Matter.Mouse & Record<"mousewheel" | "mousedown" | "mousemove" | "mouseup", (e: Event) => void>;
  canvas.removeEventListener("wheel", m.mousewheel);
  canvas.removeEventListener("touchstart", m.mousedown);
  canvas.removeEventListener("touchmove", m.mousemove);
  let touchDragging = false;
  const onTouchStart = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    const box = canvas.getBoundingClientRect();
    touchDragging = Query.point(bodies(), { x: touch.clientX - box.left, y: touch.clientY - box.top }).length > 0;
    if (touchDragging) m.mousedown(event);
  };
  const onTouchMove = (event: TouchEvent) => {
    if (touchDragging) m.mousemove(event);
  };
  canvas.addEventListener("touchstart", onTouchStart, { passive: false });
  canvas.addEventListener("touchmove", onTouchMove, { passive: false });

  /* ---------- quotes ---------- */

  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

  function showQuote() {
    quote.textContent = QUOTES[quoteIndex];
    quote.dataset.visible = "";
    later(CONFIG.holdMs, () => {
      delete quote.dataset.visible;
      // Once the quote has faded, the zone reshapes to fit the next one, then it shows.
      later(CONFIG.quoteFadeMs, () => {
        quoteIndex = (quoteIndex + 1) % QUOTES.length;
        zoneFit = { from: zoneSize, to: zoneSizeFor(QUOTES[quoteIndex]), elapsed: 0 };
        later(CONFIG.zoneFitMs, showQuote);
      });
    });
  }

  /* ---------- running ---------- */

  // A new width changes the glyphs' size, so they fall in again; a new height (a phone's
  // address bar, say) only moves the floor and the zone.
  let resizeTimer = 0;
  const observer = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (Math.abs(stage.clientWidth - width) > 1) return buildWorld();
      height = stage.clientHeight;
      Render.setSize(render, width, height);
      buildWalls();
      if (zone) Body.setPosition(zone, { x: width / 2, y: height / 2 });
      wakeAll();
    }, 150);
  });

  // Nothing runs while the hero is off screen (scrolled to the footer, say). The observer
  // also starts it, as soon as it reports the hero on screen.
  let drawing = false;
  const visibility = new IntersectionObserver(([entry]) => {
    runner.enabled = entry.isIntersecting;
    if (entry.isIntersecting === drawing) return;
    drawing = entry.isIntersecting;
    if (drawing) Render.run(render);
    else Render.stop(render);
  });

  buildWorld();
  observer.observe(stage);
  visibility.observe(stage);
  Runner.run(runner, engine);
  showQuote();

  return () => {
    timers.forEach(clearTimeout);
    clearTimeout(resizeTimer);
    observer.disconnect();
    visibility.disconnect();
    canvas.removeEventListener("touchstart", onTouchStart);
    canvas.removeEventListener("touchmove", onTouchMove);
    canvas.removeEventListener("mousedown", m.mousedown);
    canvas.removeEventListener("mousemove", m.mousemove);
    canvas.removeEventListener("mouseup", m.mouseup);
    canvas.removeEventListener("touchend", m.mouseup);
    Render.stop(render);
    Runner.stop(runner);
    Composite.clear(engine.world, false);
    Engine.clear(engine);
    Events.off(engine, "beforeUpdate");
    Events.off(render, "afterRender");
  };
}
