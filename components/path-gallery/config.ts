/** Timing and look of the gallery. */
export const GALLERY_CONFIG = {
  holdMs: 4000, // how long each shape rests before the next transition
  transitionMs: 4500, // total length of a transition
  moveShare: 0.72, // each image moves for this share of the transition...
  rippleRadius: 1400, // ...starting later the further from the centre (px at zoom 1)
  driftSpeed: 8, // while a shape rests, images glide along its lines at this speed (px/s at the reference width)
  driftEase: 0.8, // seconds the glide takes to get up to speed when the page opens; it never stops after
  seed: 7, // changes which image lands where
  background: "#896a47",
};

/**
 * The shapes, in playing order. Geometry is read from the SVG each time the page loads,
 * so replacing a file in public/gallery/svg is enough to update its shape.
 * `scale` enlarges or shrinks a shape if its central space doesn't suit the quote. At 70%
 * shape 3's square is too small to keep images on its sides beside the quote, hence 1.2.
 */
export const SHAPES = [
  {
    file: "/gallery/svg/shape-1.svg",
    scale: 1,
    quote: "Every Piece of Paper Has a Story",
  },
  {
    file: "/gallery/svg/shape-2.svg",
    scale: 1,
    quote: "Building the Memory of the Future",
  },
  {
    file: "/gallery/svg/shape-3.svg",
    scale: 1.2,
    quote: "Palestinian history, open to everyone",
  },
  {
    file: "/gallery/svg/shape-4.svg",
    scale: 1,
    quote: "The history of Palestine, as kept by its people",
  },
];

export type ShapeConfig = (typeof SHAPES)[number];

/**
 * The layout is built once, at `referenceWidth`, with these sizes. On any other width the
 * whole thing — lines, images, gaps and quote — scales together by stageWidth / referenceWidth,
 * like browser zoom, so the shapes never change.
 */
export const LAYOUT = {
  referenceWidth: 1440,
  /** Scale of the shapes' lines (SVG units → px) at the reference width. */
  zoom: 0.65,
  /** Side of the square every image's area equals, in px at the reference width. */
  imageSize: 48,
  /** Minimum empty space around every image, in px at the reference width. */
  gap: 6.5,
  /**
   * The shapes never scale below this; on narrower screens they stop shrinking and their
   * sides are clipped. At 0.6 images are still 29px (48 × 0.6), above `minImageSize`, so
   * everything stops together and nothing overlaps.
   */
  minScale: 0.6,
  /**
   * Images never get smaller than this on screen, in px. Only matters if `minScale` is
   * lowered below minImageSize / imageSize: images then stop shrinking before the shapes do
   * and grow around their own centre (staying on the lines, but closer together).
   */
  minImageSize: 28,
};

export const IMAGE_DIR = "/gallery/img/";

/** Shape lines, precomputed from the SVGs by scripts/gallery-shapes.mjs. */
export const SHAPES_URL = "/gallery/shapes.json";

/** How long an image takes to fade in once it has loaded, in ms. */
export const IMAGE_FADE_MS = 600;
