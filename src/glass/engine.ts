// Liquid glass after iOS 26, in WebGL2 so it also works in Safari.
//
// Each piece is a thin slab whose edge curves down like a lens. Light bends by
// Snell's law inside that edge band only, so the middle stays flat and calm
// while whatever passes the rim is squeezed, mirrored and split into colours.
//
// What it bends is real: the app's background (painted here) with the page on
// top of it, as pictured by snapshot.ts and moved along with the scroll. Cards
// and text slide under the dock and bend at its edge, as on iPhone.
//
// Light: a hairline rim, brightest on the side facing the light and on the
// opposite side, a soft glow inside it, and light spreading from a fingertip
// into the glass and onto the rims of pieces nearby.
//
// Built to stay smooth on a phone:
// - The dock is drawn straight to the screen by one canvas, labels included, so
//   dragging its lens touches neither layout nor paint. Other pieces share a
//   second context and are copied into a small canvas each.
// - A frame reads all positions first and then draws, and only what changed.
// - The page is pictured in strips, only while nothing moves, and each tab's
//   picture is kept.

import { watch, type Shot } from './snapshot';

export type Tone = 'clear' | 'regular' | 'dense';
/** What lies behind a piece: just the background, the page as well, or a sheet */
export type Layer = 'page' | 'float' | 'sheet';

interface Optics {
  /** Blur of what's behind, px */
  frost: number;
  /** Dark tint, 0..1 */
  tint: number;
  /** White lift, 0..1 */
  fill: number;
  /** How hard the edge bends, px */
  bend: number;
  /** Width of the curved edge, px */
  bezel: number;
  chroma: number;
  rim: number;
}

export const TONES: Record<Tone, Optics> = {
  // round buttons
  clear: { frost: 2.5, tint: 0.24, fill: 0.045, bend: 30, bezel: 15, chroma: 0.07, rim: 1 },
  // bars with labels
  regular: { frost: 5, tint: 0.42, fill: 0.05, bend: 34, bezel: 17, chroma: 0.06, rim: 1 },
  // sheets and toasts, which hold text
  dense: { frost: 26, tint: 0.7, fill: 0.045, bend: 46, bezel: 24, chroma: 0.04, rim: 0.8 },
};
/** A lens lifted by a finger. Its middle stays frosted so the label reads; its edge is clear and strong. */
const LIFTED: Optics = { frost: 7, tint: 0.34, fill: 0.09, bend: 38, bezel: 18, chroma: 0.1, rim: 1.25 };

/** A row of labels as pictures: plain, and in their selected look */
export interface Rows {
  version: number;
  off: HTMLCanvasElement;
  on: HTMLCanvasElement;
  /** Place within the piece, px */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A lens lying on a piece, read on every frame. Centre and size in the piece's px. */
export interface Lens {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 resting on its bar, 1 lifted by a finger */
  lift: number;
  zoom: number;
}

export interface GlassOpts {
  tone: Tone;
  layer: Layer;
  /** Draw on the dock's own canvas rather than in one of its own */
  stage?: boolean;
  /** Opacity, for pieces on the stage */
  fade?: () => number;
}

export const glassSupported: boolean = (() => {
  if (typeof window === 'undefined') return false;
  if (matchMedia('(prefers-reduced-transparency: reduce)').matches) return false;
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
})();

const dpr = () => Math.min(2, window.devicePixelRatio || 1);

// ---------------------------------------------------------------- Wallpaper

let wall: HTMLCanvasElement | null = null;
let wallVersion = 0;
let wallSize = { w: 1, h: 1 };

let colors: string[] = ['#2f5bff', '#c2410c', '#0f766e'];
let repaint: (() => void) | null = null;

/** The three glow colours (taken from the person's biggest subscriptions). */
export function setWallpaperColors(next: string[]) {
  if (next.join() === colors.join()) return;
  colors = next;
  repaint?.();
}

/** Paints the wallpaper into the fixed background canvas and keeps it sized to the screen. */
export function mountWallpaper(cv: HTMLCanvasElement): () => void {
  wall = cv;
  const paint = () => {
    const { width: W, height: H } = cv.getBoundingClientRect();
    if (!W || !H) return;
    const s = dpr();
    cv.width = Math.round(W * s);
    cv.height = Math.round(H * s);
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    paintWallpaper(ctx, W, H);
    wallSize = { w: W, h: H };
    wallVersion++;
    redrawAll();
  };
  repaint = paint;
  paint();
  const ro = new ResizeObserver(paint);
  ro.observe(cv);
  return () => {
    ro.disconnect();
    if (wall === cv) {
      wall = null;
      repaint = null;
    }
  };
}

/**
 * Near-black with three large, soft colour glows: the top-left, the right
 * side and the bottom, as in Bleu's original background.
 */
function paintWallpaper(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // the visible screen; the canvas runs a little past it under Safari's toolbar
  const vh = Math.min(H, window.innerHeight || H);
  const vm = Math.max(W, vh);

  const base = ctx.createRadialGradient(W / 2, -0.1 * vh, 0, W / 2, -0.1 * vh, Math.max(W * 1.2, vh * 0.7));
  base.addColorStop(0, '#0d1424');
  base.addColorStop(0.6, '#05070b');
  base.addColorStop(1, '#05070b');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  const glow = (cx: number, cy: number, color: string, alpha: number) => {
    const r = vm * 0.42;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const [R, G, B] = rgb(color);
    // a long, eased falloff stands in for the old CSS blur
    for (const [t, k] of [[0, 1], [0.25, 0.82], [0.5, 0.48], [0.75, 0.16], [1, 0]] as const) {
      g.addColorStop(t, `rgba(${R},${G},${B},${alpha * k})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  glow(0.1 * vm, 0.05 * vm, colors[0], 0.34);
  glow(W, 0.1 * vh + 0.35 * vm, colors[1], 0.24);
  glow(0.25 * vm, vh + 0.05 * vm, colors[2], 0.2);
}

function rgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return Number.isNaN(n) ? [47, 91, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ---------------------------------------------------------------- Page

interface Page {
  /** On the stage's context, sharp */
  tex: WebGLTexture;
  epoch: number;
  /** A small copy for sheets and toasts, which blur it anyway */
  small: HTMLCanvasElement;
  w: number;
  h: number;
  density: number;
}
const DENSITY = 1.25;
const SMALL = 0.4;
const STRIP = 200;

let pageEl: HTMLElement | null = null;
let retakePage = () => {};
/** One picture per tab, so coming back to a tab shows the right thing at once */
const pages = new Map<string, Page>();
let pageKey = '';
let page: Page | undefined;
let pageVersion = 0;
/** Fades the page's picture in when it's new */
let pageMix = 0;
let pageGoal = 0;

const showing = () => (page = pages.get(pageKey));

/** Pictures `el` for the glass floating above it. */
export function mountPage(el: HTMLElement): () => void {
  if (!glassSupported) return () => {};
  pageEl = el;
  const { stop, retake } = watch(el, isIdle, takePage, () => {
    pages.clear();
    page = undefined;
    pageGoal = 0;
    wake();
  });
  retakePage = retake;
  return () => {
    stop();
    pageEl = null;
    retakePage = () => {};
    pageMix = pageGoal = 0;
  };
}

/** Another tab is on screen: show its last picture if there is one. */
export function showPage(key: string) {
  if (key === pageKey) return;
  pageKey = key;
  pageVersion++;
  pageMix = pageGoal = showing() ? 1 : 0;
  wake();
}

/** Uploads a picture in strips, one per quiet frame, then swaps it in. False if it was overtaken. */
async function takePage(shot: Shot, live: () => boolean): Promise<boolean> {
  const R = stage;
  if (!R) return true;
  const g = R.gl;
  const key = pageKey;
  const { w, h, img } = shot;
  const tall = Math.min(h, 6000);
  const pw = Math.round(w * DENSITY);
  const ph = Math.round(tall * DENSITY);
  const tex = texture(g);
  g.activeTexture(g.TEXTURE3);
  g.bindTexture(g.TEXTURE_2D, tex);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, pw, ph, 0, g.RGBA, g.UNSIGNED_BYTE, null);
  const small = document.createElement('canvas');
  small.width = Math.round(w * SMALL);
  small.height = Math.round(tall * SMALL);
  const mx = small.getContext('2d')!;
  // Safari draws a canvas in the background, and uploading one that isn't finished waits
  // for it. So each strip is drawn two steps before it's needed, on one of three canvases.
  const ring = [0, 1, 2].map(() => {
    const c = document.createElement('canvas');
    c.width = pw;
    return { c, x: c.getContext('2d')! };
  });
  const step = Math.round(STRIP * DENSITY);
  const count = Math.ceil(ph / step);
  for (let i = 0; i < count + 2; i++) {
    await quiet();
    if (!live() || key !== pageKey || R !== stage) {
      if (R === stage) g.deleteTexture(tex);
      return false;
    }
    if (i >= 2) {
      const { c } = ring[(i - 2) % 3];
      const y = (i - 2) * step;
      g.activeTexture(g.TEXTURE3);
      g.bindTexture(g.TEXTURE_2D, tex);
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, y, g.RGBA, g.UNSIGNED_BYTE, c);
      mx.drawImage(c, 0, (y / DENSITY) * SMALL, small.width, (c.height / DENSITY) * SMALL);
    }
    if (i < count) {
      const { c, x } = ring[i % 3];
      c.height = Math.min(step, ph - i * step); // clears it too
      x.drawImage(img, 0, -i * step, w * DENSITY, h * DENSITY);
    }
  }
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
  g.generateMipmap(g.TEXTURE_2D);
  const old = pages.get(key);
  if (old?.epoch === R.epoch) g.deleteTexture(old.tex);
  pages.set(key, { tex, epoch: R.epoch, small, w, h: tall, density: DENSITY });
  showing();
  pageVersion++;
  pageGoal = 1;
  wake();
  return true;
}

/** True once nothing has moved and no finger has been down for a moment. */
export const isIdle = () => !touch.goal && performance.now() - busyAt > 160;
let busyAt = 0;
async function quiet() {
  do await new Promise((r) => setTimeout(r, 24));
  while (!isIdle());
}

// ---------------------------------------------------------------- Light

// Direction toward the light, y down: from the top left at rest.
const REST = Math.atan2(-0.82, -0.57);
let lightAngle = REST;
let lightGoal = REST;

/** Turns the light, in radians from its resting place (the phone's tilt). */
export function turnLight(by: number) {
  if (Math.abs(REST + by - lightGoal) < 0.03) return;
  lightGoal = REST + by;
  wake();
}

// The finger, as a light source.
const touch = { x: 0, y: 0, on: 0, goal: 0 };
const REACH = 150;

// ---------------------------------------------------------------- WebGL

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0,1); }`;

const FS = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D wall, page, row;
uniform vec2 view;     // the background's size
uniform vec2 org;      // the piece's top-left on it
uniform vec2 hs, sc;   // half its own size, and its scale on screen
uniform vec2 radii;    // corner radius: top, bottom
uniform vec4 pageAt;   // the page's rectangle on the background
uniform vec2 pageLook; // how much of it shows, texels per px
uniform vec4 shape;    // bezel, bend, chroma, zoom
uniform vec4 body;     // frost, tint, fill, rim
uniform vec4 rowAt;    // the lens's labels: rectangle from the piece's top-left
uniform float rowOn;     // 1: bent with everything behind the glass, 2: printed on top of it
uniform vec4 at;       // the piece's top-left on the canvas and canvas pixels per px
uniform float frame;   // canvas height
uniform float fade, shade; // opacity, and strength of its shadow
uniform float veil;     // tint of the sheet a piece sits on
uniform vec2 light;
uniform vec3 finger;   // px from the piece's top-left, strength
uniform float px;      // canvas pixels per CSS px

const vec3 INK = vec3(.055, .062, .082);
const float IOR = 1.5;

float sdb(vec2 p){
  float r = min(p.y < 0. ? radii.x : radii.y, min(hs.x, hs.y));
  vec2 q = abs(p) - hs + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
vec4 pageTap(vec2 t, float lod){
  vec2 inside = step(vec2(0.), t) * step(t, vec2(1.));
  return textureLod(page, t, lod) * inside.x * inside.y;
}
// background + page at a point, blurred by r px
vec3 behind(vec2 p, float r){
  vec2 w = org + (p + hs) * sc;
  vec3 c = texture(wall, clamp(w / view, .001, .999)).rgb;
  if (pageLook.x < .004) return c;
  vec2 t = (w - pageAt.xy) / pageAt.zw;
  vec4 g;
  if (r < .5) g = pageTap(t, 0.);
  else {
    float lod = max(0., log2(r * pageLook.y * .55));
    g = pageTap(t, lod);
    int n = r > 12. ? 10 : 16; // a wide blur leans on the mipmaps instead
    for (int i = 1; i < n; i++) {
      float f = float(i), a = f * 2.39996;
      g += pageTap(t + vec2(cos(a), sin(a)) * sqrt(f / float(n - 1)) * r / pageAt.zw, lod);
    }
    g /= float(n);
  }
  g *= pageLook.x;
  return c * (1. - g.a) + g.rgb;
}
vec4 label(vec2 p){
  vec2 t = (p + hs - rowAt.xy) / rowAt.zw;
  vec2 inside = step(vec2(0.), t) * step(t, vec2(1.));
  return texture(row, t) * inside.x * inside.y;
}
vec3 seen(vec2 p, float r){
  vec3 c = mix(behind(p, r), INK, veil);
  float l = dot(c, vec3(.299, .587, .114));
  c = max(mix(vec3(l), c, 1.35), 0.);                       // glass is a little richer than what's behind it
  c = mix(c, INK, body.y + (1. - body.y) * .5 * body.y * smoothstep(.25, .8, l)); // darker over bright things, for legibility
  c += body.z * (1. - c);
  if (rowOn != 1.) return c;
  vec4 t = label(p);
  return c * (1. - t.a) + t.rgb;
}

void main(){
  vec2 l = (vec2(gl_FragCoord.x, frame - gl_FragCoord.y) - at.xy) / at.zw - hs; // px from the middle, y down
  float d = sdb(l), a = clamp(.5 - d * px, 0., 1.);
  float dark = shade > 0. ? shade * (.42 * smoothstep(24., -14., sdb(l - vec2(0., 9.))) + .16 * smoothstep(5., -3., sdb(l - vec2(0., 1.)))) : 0.;
  if (a <= 0.) { o = vec4(0., 0., 0., dark * fade); return; }
  vec2 e = vec2(.5, 0.);
  vec2 n = normalize(vec2(sdb(l + e.xy) - sdb(l - e.xy), sdb(l + e.yx) - sdb(l - e.yx)) + 1e-6);
  float in_ = max(-d, 0.);
  float bez = min(shape.x, min(hs.x, hs.y) * .92);

  // the edge's height is a squircle arc; its slope sets how far light is bent
  float x = clamp(in_ / bez, 0., 1.), t = 1. - x;
  float t4 = min(t * t * t * t, .985);
  float hgt = pow(1. - t4, .25);
  float slope = .95 * t * t * t / pow(1. - t4, .75);
  float th = atan(slope), dev = th - asin(sin(th) / IOR);
  float shift = tan(dev) * shape.y * (.55 + .45 * hgt);

  vec2 p = l / shape.w;                                      // magnified while lifted
  float r = body.x * max(smoothstep(0., 1., x * 1.15 - .1), body.x > 12. ? .5 : 0.); // clear at the rim, where the bending shows
  vec3 c;
  if (shift < .15) c = seen(p, r);
  else {
    float k = shape.z;
    c = vec3(seen(p - n * shift * (1. - k), r).r, seen(p - n * shift, r).g, seen(p - n * shift * (1. + k), r).b);
  }

  // light
  float face = dot(n, light);
  float lit = pow(abs(face), 2.4) * (face > 0. ? 1. : .62);
  float line = exp(-pow(max(in_ - .35, 0.) / .75, 2.));
  float near = exp(-in_ / (bez * .3));
  vec3 warm = mix(vec3(1.), clamp(c * 1.8 + .25, 0., 1.), .35); // the rim picks up a little of the colour behind
  c *= 1. - .22 * near * (1. - lit);                         // the slab's own shade, for thickness
  c += warm * body.w * (line * (.09 + .72 * lit) + near * lit * .13);
  // a broad, faint reflection of the sky on the side facing the light
  c += .035 * body.w * smoothstep(.2, 1., dot(l / hs, light));

  // the finger lights the glass from inside, and nearby rims
  vec2 f = (l + hs - finger.xy) * sc;
  float ff = dot(f, f);
  c += finger.z * (.20 * exp(-ff / 1500.) * step(-.5, -d) + line * .8 * exp(-ff / 5200.));

  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; // no banding
  if (rowOn == 2.) { vec4 t = label(l); c = c * (1. - t.a) + t.rgb; }
  o = vec4(clamp(c, 0., 1.) * a, a + dark * (1. - a)) * fade;
}`;

const UNIFORMS = ['wall', 'page', 'row', 'view', 'org', 'hs', 'sc', 'radii', 'pageAt', 'pageLook', 'shape', 'body', 'rowAt', 'rowOn', 'at', 'frame', 'fade', 'shade', 'veil', 'light', 'finger', 'px'] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

/** A WebGL context with the glass program. The stage's canvas is on screen; the pool's is copied from. */
interface Renderer {
  gl: WebGL2RenderingContext;
  cv: HTMLCanvasElement;
  U: Uniforms;
  wall: WebGLTexture;
  /** The small page picture, on the pool */
  page: WebGLTexture;
  epoch: number;
  wallVersion: number;
  pageVersion: number;
  rows: Map<HTMLCanvasElement, WebGLTexture>;
}
let stage: Renderer | null = null;
let pool: Renderer | null = null;
let stageHost: HTMLElement | null = null;
let epochs = 0;

function texture(g: WebGL2RenderingContext) {
  const t = g.createTexture()!;
  g.activeTexture(g.TEXTURE3);
  g.bindTexture(g.TEXTURE_2D, t);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  return t;
}

function put(g: WebGL2RenderingContext, t: WebGLTexture, src: HTMLCanvasElement, mips: boolean) {
  g.activeTexture(g.TEXTURE3);
  g.bindTexture(g.TEXTURE_2D, t);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
  if (mips) {
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.generateMipmap(g.TEXTURE_2D);
  }
}

function bind(g: WebGL2RenderingContext, unit: number, t: WebGLTexture) {
  g.activeTexture(g.TEXTURE0 + unit);
  g.bindTexture(g.TEXTURE_2D, t);
}

function renderer(cv: HTMLCanvasElement, keep: boolean): Renderer | null {
  // iOS can drop a context while the app is in the background: start a new one
  cv.addEventListener('webglcontextlost', () => {
    if (!document.hidden) window.setTimeout(revive, 100);
  });
  const g = cv.getContext('webgl2', { preserveDrawingBuffer: keep, antialias: false });
  if (!g) return null;
  const sh = (t: number, src: string) => {
    const x = g.createShader(t)!;
    g.shaderSource(x, src);
    g.compileShader(x);
    if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x) ?? 'shader');
    return x;
  };
  const pr = g.createProgram()!;
  g.attachShader(pr, sh(g.VERTEX_SHADER, VS));
  g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS));
  g.bindAttribLocation(pr, 0, 'a');
  g.linkProgram(pr);
  g.useProgram(pr);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.enable(g.BLEND);
  g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  const U = Object.fromEntries(UNIFORMS.map((k) => [k, g.getUniformLocation(pr, k)])) as Uniforms;
  g.uniform1i(U.wall, 0);
  g.uniform1i(U.page, 1);
  g.uniform1i(U.row, 2);
  return { gl: g, cv, U, wall: texture(g), page: texture(g), epoch: ++epochs, wallVersion: -1, pageVersion: -1, rows: new Map() };
}

function makePool() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  pool = renderer(cv, true);
}

function makeStage() {
  stage?.cv.remove();
  stage = null;
  if (!stageHost) return;
  const cv = document.createElement('canvas');
  cv.className = 'glass-stage';
  cv.ariaHidden = 'true';
  stageHost.prepend(cv);
  stage = renderer(cv, false);
  if (!stage) cv.remove();
}

/** Gives the dock a canvas of its own, drawn straight to the screen. */
export function mountStage(host: HTMLElement): () => void {
  if (!glassSupported) return () => {};
  stageHost = host;
  makeStage();
  redrawAll();
  return () => {
    stage?.cv.remove();
    stage?.gl.getExtension('WEBGL_lose_context')?.loseContext();
    stage = null;
    stageHost = null;
    pages.clear();
    page = undefined;
  };
}

/** After a spell in the background: new contexts for any that are gone, and every piece redrawn. */
function revive() {
  if (pool?.gl.isContextLost()) makePool();
  if (stage?.gl.isContextLost()) {
    pages.clear();
    page = undefined;
    pageMix = pageGoal = 0;
    makeStage();
    retakePage();
  }
  redrawAll();
}

// ---------------------------------------------------------------- Pieces

interface Piece {
  el: HTMLElement;
  /** The sheet it lies on */
  sheet: Element | null;
  cv: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  opts: GlassOpts;
  key: string;
  /** Drawn coarsely while moving; to be sharpened at rest */
  rough: boolean;
  w: number;
  h: number;
  top: number;
  bottom: number;
  lens?: () => Lens;
  rows?: Rows;
  rect?: DOMRect;
}
export interface PieceHandle {
  /** Puts a lens and its labels on the piece */
  carry: (lens: (() => Lens) | undefined, rows?: Rows) => void;
  detach: () => void;
}

const pieces = new Set<Piece>();
/** Room around a piece's own canvas for its lens to grow into */
const LENS_PAD = 16;

const measurer =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver((list) => {
        for (const e of list) for (const p of pieces) if (p.el === e.target) measure(p);
        wake();
      });
function measure(p: Piece) {
  const cs = getComputedStyle(p.el);
  p.w = p.el.offsetWidth;
  p.h = p.el.offsetHeight;
  p.top = parseFloat(cs.borderTopLeftRadius) || 0;
  p.bottom = parseFloat(cs.borderBottomLeftRadius) || 0;
  p.key = '';
}

/** Turns `el` into glass, drawing into `cv` (a canvas inside it) or on the stage. */
export function attach(el: HTMLElement, cv: HTMLCanvasElement | null, opts: GlassOpts): PieceHandle | null {
  if (!glassSupported) return null;
  if (!pool && !opts.stage) makePool();
  const p: Piece = { el, sheet: opts.layer === 'sheet' ? el.closest('.sheet') : null, cv, ctx: cv?.getContext('2d') ?? null, opts, key: '', rough: false, w: 0, h: 0, top: 0, bottom: 0 };
  pieces.add(p);
  measure(p);
  measurer?.observe(el);
  wake();
  return {
    carry(lens, rows) {
      p.lens = lens;
      // room for the lens to grow past the piece
      if (p.cv) Object.assign(p.cv.style, lens ? { inset: `${-LENS_PAD}px`, width: `calc(100% + ${LENS_PAD * 2}px)`, height: `calc(100% + ${LENS_PAD * 2}px)`, borderRadius: '0' } : { inset: '', width: '', height: '', borderRadius: '' });
      p.rows = rows;
      p.key = '';
      wake();
    },
    detach() {
      this.carry(undefined);
      pieces.delete(p);
      measurer?.unobserve(el);
    },
  };
}

function redrawAll() {
  pieces.forEach((p) => (p.key = ''));
  wake();
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const n1 = (v: number) => v.toFixed(1);
let view = { w: 1, h: 1 };
let pageRect: DOMRect | null = null;

const isOver = (p: Piece) => p.opts.layer === 'float' && pageMix > 0.004 && !!page && !!pageRect && pageRect.bottom > p.rect!.top - 60 && pageRect.top < p.rect!.bottom + 60;

/** The finger's light as this piece sees it */
function glowOn(p: Piece) {
  const r = p.rect!;
  // not on sheets: they'd redraw all of themselves under every finger move
  if (touch.on < 0.01 || p.w * p.h > 60_000) return 0;
  const gap = Math.hypot(Math.max(r.left - touch.x, 0, touch.x - r.right), Math.max(r.top - touch.y, 0, touch.y - r.bottom));
  return gap < REACH ? touch.on * (gap > 0 ? 0.75 : 1) : 0;
}

/** Everything a piece's look depends on */
function keyOf(p: Piece): string {
  const r = p.rect!;
  const { opts } = p;
  const glow = glowOn(p);
  // The background is a soft gradient: pieces lying in the page or on a sheet needn't follow it pixel by pixel.
  const near = opts.layer === 'float' ? n1 : (v: number) => String(Math.round(v / 24));
  const l = p.lens?.();
  return [
    near(r.left), near(r.top), near(r.width), near(r.height), p.w, p.h, wallVersion, lightAngle.toFixed(2), opts.fade?.().toFixed(2),
    isOver(p) ? `${pageVersion} ${pageMix.toFixed(2)} ${n1(pageRect!.top)}` : '',
    glow ? `${n1(touch.x - r.left)} ${n1(touch.y - r.top)} ${glow.toFixed(2)}` : '',
    l ? `${n1(l.x)} ${n1(l.w)} ${n1(l.h)} ${l.lift.toFixed(3)}` : '', p.rows?.version,
  ].join(' ');
}

function ready(R: Renderer) {
  if (R.wallVersion !== wallVersion) {
    put(R.gl, R.wall, wall!, false);
    R.wallVersion = wallVersion;
  }
  bind(R.gl, 0, R.wall);
  if (R === pool) {
    if (page && R.pageVersion !== pageVersion) {
      put(R.gl, R.page, page.small, true);
      R.pageVersion = pageVersion;
    }
    bind(R.gl, 1, R.page);
  } else bind(R.gl, 1, page && page.epoch === R.epoch ? page.tex : R.page);
}

/**
 * Draws a piece and its lens. `ox`, `oy`: its top-left on the canvas in px;
 * `kx`, `ky`: how much the canvas itself has to scale it; `s`: canvas pixels per px.
 */
function paint(R: Renderer, p: Piece, ox: number, oy: number, kx: number, ky: number, s: number, frame: number) {
  const { gl, U } = R;
  const { opts } = p;
  const r = p.rect!;
  const sx = r.width / p.w;
  const sy = r.height / p.h;
  const T = TONES[opts.tone];
  const glow = glowOn(p);
  const over = isOver(p);
  gl.uniform2f(U.view, view.w, view.h);
  gl.uniform2f(U.sc, sx, sy);
  gl.uniform2f(U.light, Math.cos(lightAngle), Math.sin(lightAngle));
  gl.uniform1f(U.veil, opts.layer === 'sheet' ? TONES.dense.tint * 0.85 : 0);
  gl.uniform1f(U.frame, frame);
  gl.uniform1f(U.fade, opts.fade?.() ?? 1);
  gl.uniform1f(U.px, s * Math.min(kx, ky));
  if (over) gl.uniform4f(U.pageAt, pageRect!.left, pageRect!.top, page!.w, page!.h);
  gl.uniform2f(U.pageLook, over ? pageMix : 0, R === pool ? SMALL : page?.density ?? 1);

  const shape = (x: number, y: number, w: number, h: number, top: number, bottom: number, L: Optics, zoom: number, shade: number, row: HTMLCanvasElement | undefined, mode: number) => {
    const left = (ox + x * kx) * s;
    const up = (oy + y * ky) * s;
    const pad = shade ? 34 * s : 1;
    const x0 = Math.floor(left - pad);
    const y0 = Math.floor(up - pad);
    const x1 = Math.ceil(left + w * kx * s + pad);
    const y1 = Math.ceil(up + h * ky * s + pad);
    gl.viewport(x0, frame - y1, x1 - x0, y1 - y0);
    gl.uniform4f(U.at, left, up, kx * s, ky * s);
    gl.uniform2f(U.org, r.left + x * sx, r.top + y * sy);
    gl.uniform2f(U.hs, w / 2, h / 2);
    gl.uniform2f(U.radii, top, bottom);
    // little pieces bend less, or their edge would show the far side
    const little = Math.min(1, Math.min(w, h) / 64);
    gl.uniform4f(U.shape, L.bezel * little, L.bend * little, L.chroma, zoom);
    gl.uniform4f(U.body, L.frost, L.tint, L.fill, L.rim);
    gl.uniform3f(U.finger, (touch.x - r.left) / sx - x, (touch.y - r.top) / sy - y, glow);
    gl.uniform1f(U.shade, shade);
    if (row && p.rows) {
      let t = R.rows.get(row);
      if (!t) {
        // kept, since the same bars come and go; the oldest make room
        if (R.rows.size >= 16) {
          const [first, tex] = R.rows.entries().next().value!;
          gl.deleteTexture(tex);
          R.rows.delete(first);
        }
        t = texture(gl);
        put(gl, t, row, false);
        R.rows.set(row, t);
      }
      bind(gl, 2, t);
      gl.uniform4f(U.rowAt, p.rows.x - x, p.rows.y - y, p.rows.w, p.rows.h);
    }
    gl.uniform1f(U.rowOn, row ? mode : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // a button over the page: hide what would clash with its icon
  const body = opts.layer === 'float' && opts.tone === 'clear' ? { ...T, frost: 7, tint: 0.36 } : T;
  shape(0, 0, p.w, p.h, p.top, p.bottom, body, 1, opts.stage ? 1 : 0, p.rows?.off, 2);
  const l = p.lens?.();
  if (!l) return;
  const { lift } = l;
  // a resting lens is a soft patch on its bar; lifting turns it into clear glass
  const L: Optics = {
    frost: mix(T.frost, LIFTED.frost, lift),
    tint: mix(T.tint, LIFTED.tint, lift),
    fill: mix(T.fill + 0.115, LIFTED.fill, lift),
    bend: LIFTED.bend * lift,
    bezel: LIFTED.bezel,
    chroma: LIFTED.chroma,
    rim: mix(0.28, LIFTED.rim, lift),
  };
  shape(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h, 999, 999, L, l.zoom, lift, p.rows?.on, 1);
}

let bigAt = 0;
/** Draws a piece into its own canvas, by way of the pool */
function drawOwn(p: Piece, moving: boolean) {
  if (!pool || !p.cv || !p.ctx) return;
  const pad = p.lens ? LENS_PAD : 0;
  const w = p.w + pad * 2;
  const h = p.h + pad * 2;
  // big sheets are coarser while they move, which nobody can see
  p.rough = moving && w * h > 120_000;
  const s = Math.min(3, window.devicePixelRatio || 1, Math.sqrt((p.rough ? 330_000 : 900_000) / (w * h)));
  const pw = Math.round(w * s);
  const ph = Math.round(h * s);
  if (p.cv.width !== pw || p.cv.height !== ph) {
    p.cv.width = pw;
    p.cv.height = ph;
  }
  const { gl, cv } = pool;
  // Copying costs as much as the whole source canvas, so it doesn't stay at a sheet's size.
  // But resizing is dear too: never back and forth while a sheet is up.
  const now = performance.now();
  if (pw * ph > 300_000) bigAt = now;
  if (cv.width < pw || cv.height < ph) {
    cv.width = Math.max(cv.width, pw);
    cv.height = Math.max(cv.height, ph);
  } else if (now - bigAt > 1500 && cv.width * cv.height > pw * ph * 6) {
    cv.width = pw;
    cv.height = ph;
  }
  ready(pool);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  paint(pool, p, pad, pad, 1, 1, s, ph);
  p.ctx.globalCompositeOperation = 'copy';
  p.ctx.drawImage(cv, 0, cv.height - ph, pw, ph, 0, 0, pw, ph);
}

let stageRect: DOMRect | null = null;
function drawStage(on: Piece[]) {
  if (!stage || !stageRect) return;
  const { gl, cv } = stage;
  const s = Math.min(3, window.devicePixelRatio || 1);
  const pw = Math.round(stageRect.width * s);
  const ph = Math.round(stageRect.height * s);
  if (cv.width !== pw || cv.height !== ph) {
    cv.width = pw;
    cv.height = ph;
  }
  ready(stage);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  for (const p of on) paint(stage, p, p.rect!.left - stageRect.left, p.rect!.top - stageRect.top, p.rect!.width / p.w, p.rect!.height / p.h, s, ph);
}

const sheetAt = new WeakMap<Element, DOMRect>();
/** One frame: reads every position, then draws what changed. True if anything did. */
function drawAll(): boolean {
  if (!wall) return false;
  const seen: Piece[] = [];
  let riding = false;
  const moving = new Map<Element, boolean>();
  const sheetMoves = (sheet: Element) => {
    let m = moving.get(sheet);
    if (m === undefined) {
      const was = sheetAt.get(sheet);
      const r = sheet.getBoundingClientRect();
      sheetAt.set(sheet, r);
      moving.set(sheet, (m = !!was && (Math.abs(was.top - r.top) > 0.5 || Math.abs(was.width - r.width) > 0.5)));
    }
    return m;
  };
  for (const p of pieces) {
    if (!p.w || !p.h) continue;
    // glass on a sheet rides along with it, and is redrawn once the sheet has settled
    if (p.sheet && p.key && sheetMoves(p.sheet)) {
      riding = true;
      continue;
    }
    p.rect = p.el.getBoundingClientRect();
    const r = p.rect;
    if (r.width && r.bottom > 0 && r.top < window.innerHeight + 40 && r.right > 0 && r.left < window.innerWidth) seen.push(p);
  }
  pageRect = page && pageEl ? pageEl.getBoundingClientRect() : null;
  stageRect = stage?.cv.getBoundingClientRect() ?? null;
  view = { w: wallSize.w, h: wallSize.h };

  let moved = riding;
  let stageMoved = false;
  for (const p of seen) {
    const key = keyOf(p);
    const same = key === p.key;
    if (same && !p.rough) continue;
    p.key = key;
    moved = true;
    if (p.opts.stage) stageMoved = true;
    else drawOwn(p, !same);
  }
  if (stageMoved) drawStage(seen.filter((p) => p.opts.stage));
  return moved;
}

// Redraw while anything moves; stop after half a second of stillness.
let raf = 0;
let still = 0;
let last = 0;
function tick(now: number) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  // eased values: the page's picture, the finger's light and the light's angle
  const ease = (v: number, goal: number, rate: number) => (Math.abs(goal - v) < 0.004 ? goal : v + (goal - v) * (1 - Math.exp(-dt * rate)));
  pageMix = ease(pageMix, pageGoal, 9);
  touch.on = ease(touch.on, touch.goal, touch.goal ? 18 : 7);
  lightAngle = ease(lightAngle, lightGoal, 8);
  const moved = drawAll();
  if (moved) busyAt = performance.now();
  still = moved || pageMix !== pageGoal || touch.on !== touch.goal || lightAngle !== lightGoal ? 0 : still + 1;
  if (still < 30 && pieces.size) raf = requestAnimationFrame(tick);
}
export function wake() {
  still = 0;
  if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(tick);
}

if (typeof window !== 'undefined') {
  const opts = { capture: true, passive: true } as const;
  const at = (e: PointerEvent) => {
    touch.x = e.clientX;
    touch.y = e.clientY;
  };
  window.addEventListener('pointerdown', (e) => (at(e), (touch.goal = 1)), opts);
  window.addEventListener('pointermove', (e) => touch.goal && at(e), opts);
  for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, () => (touch.goal = 0), opts);
  ['scroll', 'resize', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchmove', 'wheel', 'keydown'].forEach((t) => window.addEventListener(t, wake, opts));
  for (const t of ['scroll', 'touchmove'] as const) window.addEventListener(t, () => (busyAt = performance.now()), opts);
  document.addEventListener('visibilitychange', () => document.hidden || revive());
  window.addEventListener('pageshow', revive);
  window.visualViewport?.addEventListener('resize', wake);
  window.visualViewport?.addEventListener('scroll', wake);
}
