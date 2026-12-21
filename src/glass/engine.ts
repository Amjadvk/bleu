// Real refracting glass that also works in Safari (WebGL2).
//
// The optics are ported from CRYSTAL by zerowing.in (zerowing.in/crystal), its
// "blown-crystal" recipe: each glass piece is a solid slab with rounded edges
// and a gently domed crown, ray-traced from a camera in front of it. Light
// refracts in, crosses the slab (bouncing once inside where it can't get out),
// refracts out and lands on the background behind, so the background magnifies
// and smears at the rim. Fresnel reflection of a studio softbox, a specular
// highlight and a soft rim "sheen" light the glass; there is no blur and no
// milky tint on the clear tones.
//
// WebGL can't read the page, so what the glass bends is the app's background,
// which this module paints itself on a fixed full-screen canvas. Each glass
// element gets its own small canvas showing its slice, so glass stacks with the
// page like any element. All pieces share one WebGL context, and a frame loop
// redraws a piece only when it moved, so idle screens cost nothing.

export type Tone = 'clear' | 'regular' | 'dense';

interface Preset {
  /** Thickness and crown, as multiples of the size-based defaults (CRYSTAL's --glass-depth, --glass-dome) */
  depth: number;
  dome: number;
  ior: number;
  chroma: number;
  /** 0 = sharp background, 1 = frosted */
  frost: number;
  tint: [number, number, number, number];
}

const INK: [number, number, number] = [8 / 255, 10 / 255, 18 / 255];
const PRESETS: Record<Tone, Preset> = {
  // CRYSTAL's tokens: depth 1.08, dome 0.22, IOR 1.48, chroma 0.015, zero frost, zero tint
  clear: { depth: 1.08, dome: 0.22, ior: 1.48, chroma: 0.015, frost: 0, tint: [...INK, 0] },
  regular: { depth: 1.08, dome: 0.22, ior: 1.48, chroma: 0.015, frost: 0, tint: [...INK, 0.08] },
  // Sheets and toasts sit over cards the shader can't see, so they keep some frost and
  // tint for legible text (CRYSTAL's dropdown menu does the same, more lightly).
  // A flat crown also lets the shader skip tracing their large flat middle.
  dense: { depth: 1.05, dome: 0, ior: 1.48, chroma: 0.012, frost: 0.4, tint: [...INK, 0.42] },
};

/** CRYSTAL's sheen="0.82": the studio rim light on the glass edges */
const SHEEN = 0.82;

export interface GlassOpts {
  tone: Tone;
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
/** Glass is ray-traced per pixel; like CRYSTAL, it renders at most at 1.5×. */
const glassDpr = () => Math.min(1.5, window.devicePixelRatio || 1);

// ---------------------------------------------------------------- Wallpaper

let wall: HTMLCanvasElement | null = null;
let soft: HTMLCanvasElement | null = null;
let wallVersion = 0;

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
    soft = frosted(cv);
    wallVersion++;
    if (gl) upload();
    wake();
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

/** A blurred copy for frosted glass: downscaling twice is a cheap, smooth blur. */
function frosted(src: HTMLCanvasElement) {
  const step = (from: CanvasImageSource, w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const x = c.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(from, 0, 0, c.width, c.height);
    return c;
  };
  const a = step(src, src.width / 4, src.height / 4);
  return step(a, a.width / 4, a.height / 4);
}

// ---------------------------------------------------------------- WebGL

const VS = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv = a*.5+.5; gl_Position = vec4(a,0,1); }`;

const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D sharp, soft;
uniform vec2 view;   // background size, CSS px
uniform vec2 org;    // the element's top-left on the background
uniform vec2 hs;     // half the element's untransformed size
uniform float scale; // its on-screen scale (a pressed button swells)
uniform float rTop, rBot;
uniform vec4 prof;   // half depth, edge rounding, dome, index of refraction
uniform vec4 look;   // frost, chroma, sheen, press
uniform vec4 tint;   // rgb, strength
uniform vec2 light;  // the light, on the background

const float CAMERA = 780.0;
const float BACKGROUND = -190.0;

vec3 sceneAt(vec2 w, float frost) {
  vec2 t = clamp(w / view, 0.001, 0.999);
  vec3 a = pow(texture(sharp, t).rgb, vec3(2.2));
  vec3 b = pow(texture(soft, t).rgb, vec3(2.2));
  return mix(a, b, clamp(frost, 0.0, 1.0));
}
// px from the element's centre -> the background
vec2 onWall(vec2 local) { return org + (local + hs) * scale; }
vec3 scene(vec2 local, float frost) { return sceneAt(onWall(local), frost); }

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
float outline(vec2 p) {
  float r = min(p.y < 0.0 ? rTop : rBot, min(hs.x, hs.y));
  return box(p, hs, r);
}
vec3 field(vec2 p) {
  float d = outline(p);
  vec2 e = vec2(0.5, 0.0);
  vec2 n = vec2(outline(p + e.xy) - outline(p - e.xy), outline(p + e.yx) - outline(p - e.yx));
  return vec3(d, normalize(n + 1e-6));
}
// A rounded slab with a smooth convex crown, and its gradient.
vec4 solid(vec3 p) {
  vec3 boundary = field(p.xy);
  vec2 radius = max(hs, vec2(20.0));
  float dome = prof.z * exp(-1.5 * dot(p.xy / radius, p.xy / radius));
  vec2 domeGradient = -3.0 * dome * p.xy / (radius * radius);
  float rounding = prof.y;
  vec2 q = vec2(boundary.x + rounding, abs(p.z) - prof.x - dome + rounding);
  vec2 outside = max(q, 0.0);
  float ol = length(outside);
  vec2 wgt = ol > 0.0001 ? outside / ol : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  float distance = min(max(q.x, q.y), 0.0) + ol - rounding;
  vec3 gradient = wgt.x * vec3(boundary.yz, 0.0) + wgt.y * vec3(-domeGradient, sign(p.z));
  return vec4(distance, gradient);
}
bool enterSolid(vec3 origin, vec3 direction, out vec3 hit) {
  vec3 bounds = vec3(hs + 6.0, prof.x + prof.z + 10.0);
  vec3 inv = 1.0 / (direction + vec3(0.000001));
  vec3 a = (-bounds - origin) * inv, b = (bounds - origin) * inv;
  vec3 nb = min(a, b), fb = max(a, b);
  float nearD = max(max(nb.x, nb.y), nb.z), farD = min(min(fb.x, fb.y), fb.z);
  float travel = max(0.0, nearD);
  if (farD < travel) return false;
  for (int i = 0; i < 56; i++) {
    hit = origin + direction * travel;
    float d = solid(hit).x;
    if (d < 0.12) return true;
    travel += max(0.06, d * 0.74);
    if (travel > farD) break;
  }
  return false;
}
vec3 exitSolid(vec3 origin, vec3 direction, out float traveled) {
  float travel = 0.6;
  vec3 point = origin + direction * travel;
  float limit = 2.0 * (hs.x + hs.y) + 2.0 * prof.x;
  for (int i = 0; i < 48; i++) {
    point = origin + direction * travel;
    float d = -solid(point).x;
    if (i > 1 && d < 0.12) break;
    travel += max(0.10, d * 0.74);
    if (travel > limit) break;
  }
  traveled = travel;
  return point;
}
// What the glass reflects: a blurred mirror of the background plus a studio softbox and fill.
vec3 environment(vec3 dir, vec2 local) {
  vec3 mirrored = sceneAt(view * 0.5 + dir.xy * view * 0.42, 0.9);
  float softbox = exp(-pow((dir.x + 0.42) / 0.16, 2.0) - pow((dir.y + 0.58) / 0.28, 4.0));
  float fill = exp(-pow((dir.x - 0.7) / 0.10, 2.0) - pow(dir.y / 0.55, 4.0));
  return mix(mirrored, scene(local, 0.65), 0.20) + vec3(0.96, 0.98, 1.0) * (softbox * 1.65 + fill * 0.32);
}

void main() {
  vec2 local = (vec2(uv.x, 1.0 - uv.y) - 0.5) * hs * 2.0;   // CSS px from the centre, y down
  float d = outline(local);
  float cover = clamp(0.5 - d * 1.5, 0.0, 1.0);
  if (cover <= 0.0) { o = vec4(0.0); return; }

  float frost = look.x, chroma = look.y, sheen = look.z, press = look.w, ior = prof.w;
  vec3 origin = vec3(0.0, 0.0, CAMERA);
  vec3 viewRay = normalize(vec3(local, -CAMERA));
  vec3 front, rear, normal, outgoing;
  float pathLength;

  if (prof.z < 0.01 && d < -prof.y - 1.0) {
    // flat middle of a crownless slab: two parallel faces, no need to march
    front = vec3(local, prof.x);
    normal = vec3(0.0, 0.0, 1.0);
    vec3 inside = refract(viewRay, normal, 1.0 / ior);
    pathLength = 2.0 * prof.x / max(-inside.z, 0.05);
    rear = front + inside * pathLength;
    outgoing = viewRay;
  } else {
    if (!enterSolid(origin, viewRay, front)) { o = vec4(0.0); return; }
    vec3 frontNormal = normalize(solid(front).yzw);
    vec3 inside = refract(viewRay, frontNormal, 1.0 / ior);
    rear = exitSolid(front, inside, pathLength);
    vec3 rearNormal = normalize(solid(rear).yzw);
    outgoing = refract(inside, -rearNormal, ior);
    // one internal bounce instead of a dark band where the first exit totally reflects
    if (dot(outgoing, outgoing) < 0.01) {
      inside = reflect(inside, rearNormal);
      float more;
      rear = exitSolid(rear, inside, more);
      pathLength += more;
      rearNormal = normalize(solid(rear).yzw);
      outgoing = refract(inside, -rearNormal, ior);
      if (dot(outgoing, outgoing) < 0.01) outgoing = reflect(inside, rearNormal);
    }
    normal = frontNormal;
    outgoing = normalize(outgoing);
  }

  vec3 reflected = environment(reflect(viewRay, normal), local);
  vec3 transmitted;
  if (outgoing.z < -0.045) {
    float dist = (BACKGROUND - rear.z) / outgoing.z;
    vec2 landing = (rear.xy + outgoing.xy * dist) * CAMERA / (CAMERA - BACKGROUND);
    vec2 disp = clamp(landing - local, vec2(-180.0), vec2(180.0));
    float grazing = 1.0 - max(dot(normal, -viewRay), 0.0);
    float filtering = clamp(grazing * grazing * 1.6 + length(disp) / 300.0 + frost, 0.02, 0.92);
    transmitted = vec3(
      scene(local + disp * (1.0 - chroma), filtering).r,
      scene(local + disp, filtering).g,
      scene(local + disp * (1.0 + chroma), filtering).b);
  } else transmitted = environment(outgoing, local);
  transmitted *= exp(-vec3(0.00032, 0.00015, 0.00007) * min(pathLength, 250.0));
  transmitted = mix(transmitted, pow(tint.rgb, vec3(2.2)), tint.a);

  float f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  float facing = max(dot(normal, -viewRay), 0.0);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - facing, 5.0);
  vec3 color = mix(transmitted, reflected, fresnel);
  vec2 centre = onWall(vec2(0.0));
  vec3 toLight = normalize(vec3(light - centre - front.xy * scale, 500.0));
  vec3 halfVector = normalize(toLight - viewRay);
  color += vec3(0.97, 0.985, 1.0) * pow(max(dot(normal, halfVector), 0.0), 160.0) * (0.04 + press * 0.10);
  // studio lighting for a dark scene: a soft rim where the slab turns away, and a broad top softbox
  color += vec3(1.0, 0.98, 0.95) * sheen * (pow(1.0 - facing, 2.5) * 0.55 + pow(max(dot(normal, normalize(vec3(-0.25, -0.75, 0.6))), 0.0), 24.0) * 0.35);
  color *= 1.0 + press * 0.06;

  color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
  o = vec4(color * cover, cover);
}`;

let gl: WebGL2RenderingContext | null = null;
let glCanvas: HTMLCanvasElement | null = null;
let U: Record<string, WebGLUniformLocation | null> = {};
const tex: WebGLTexture[] = [];

function init(): boolean {
  if (gl) return true;
  if (!glassSupported) return false;
  glCanvas = document.createElement('canvas');
  glCanvas.width = glCanvas.height = 64;
  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    gl = null;
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    glCanvas = null;
    if (init()) redrawAll();
  });
  const g = glCanvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  if (!g) return false;
  const sh = (t: number, s: string) => {
    const x = g.createShader(t)!;
    g.shaderSource(x, s);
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
  U = Object.fromEntries(['sharp', 'soft', 'view', 'org', 'hs', 'scale', 'rTop', 'rBot', 'prof', 'look', 'tint', 'light'].map((k) => [k, g.getUniformLocation(pr, k)]));
  for (let i = 0; i < 2; i++) {
    const t = g.createTexture()!;
    g.activeTexture(g.TEXTURE0 + i);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    tex[i] = t;
  }
  g.uniform1i(U.sharp, 0);
  g.uniform1i(U.soft, 1);
  gl = g;
  upload();
  return true;
}

function upload() {
  if (!gl || !wall || !soft) return;
  [wall, soft].forEach((src, i) => {
    gl!.activeTexture(gl!.TEXTURE0 + i);
    gl!.bindTexture(gl!.TEXTURE_2D, tex[i]);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, src);
  });
  redrawAll();
}

// ---------------------------------------------------------------- Pieces

interface Piece {
  el: HTMLElement;
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  opts: GlassOpts;
  key: string;
}

const pieces = new Set<Piece>();

/** Turns `el` into glass, drawing into `cv` (a canvas inside it). Returns the cleanup. */
export function attach(el: HTMLElement, cv: HTMLCanvasElement, opts: GlassOpts): () => void {
  if (!init()) return () => {};
  const piece: Piece = { el, cv, ctx: cv.getContext('2d')!, opts, key: '' };
  pieces.add(piece);
  wake();
  return () => {
    pieces.delete(piece);
  };
}

function redrawAll() {
  pieces.forEach((p) => (p.key = ''));
  wake();
}

function draw(p: Piece): boolean {
  const r = p.el.getBoundingClientRect();
  const w = p.el.offsetWidth;
  const h = p.el.offsetHeight;
  const down = p.el.classList.contains('glass-down') ? 1 : 0;
  const key = `${r.left.toFixed(1)} ${r.top.toFixed(1)} ${r.width.toFixed(1)} ${w} ${h} ${wallVersion} ${p.opts.tone} ${down}`;
  if (key === p.key) return false;
  p.key = key;
  if (!gl || !glCanvas || !wall || !w || !h) return true;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return true;

  const s = glassDpr();
  const pw = Math.round(w * s);
  const ph = Math.round(h * s);
  if (p.cv.width !== pw || p.cv.height !== ph) {
    p.cv.width = pw;
    p.cv.height = ph;
  }
  if (glCanvas.width < pw || glCanvas.height < ph) {
    glCanvas.width = Math.max(glCanvas.width, pw);
    glCanvas.height = Math.max(glCanvas.height, ph);
  }

  const cs = getComputedStyle(p.el);
  const P = PRESETS[p.opts.tone];
  const view = wall.getBoundingClientRect();
  // CRYSTAL's slab from the element's size: thicker for bigger pieces, capped at 44 px
  const half = Math.min(w, h) / 2;
  const depth = Math.min(44, Math.max(half * 0.36, Math.min(half * 0.7, 14))) * P.depth;
  gl.viewport(0, 0, pw, ph);
  gl.uniform2f(U.view, view.width, view.height);
  gl.uniform2f(U.org, r.left - view.left, r.top - view.top);
  gl.uniform2f(U.hs, w / 2, h / 2);
  gl.uniform1f(U.scale, r.width / w);
  gl.uniform1f(U.rTop, parseFloat(cs.borderTopLeftRadius) || 0);
  gl.uniform1f(U.rBot, parseFloat(cs.borderBottomLeftRadius) || 0);
  gl.uniform4f(U.prof, depth, Math.min(depth * 0.73, half * 0.9), depth * 0.48 * P.dome, P.ior);
  gl.uniform4f(U.look, P.frost, P.chroma, SHEEN, down);
  gl.uniform4f(U.tint, ...P.tint);
  // CRYSTAL's resting light: up and to the left of the screen
  gl.uniform2f(U.light, view.width * 0.18, -view.height * 0.25);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  p.ctx.globalCompositeOperation = 'copy';
  p.ctx.drawImage(glCanvas, 0, glCanvas.height - ph, pw, ph, 0, 0, pw, ph);
  return true;
}

// Redraw while anything moves; stop after half a second of stillness.
let raf = 0;
let still = 0;
function tick() {
  raf = 0;
  let moved = false;
  pieces.forEach((p) => {
    if (draw(p)) moved = true;
  });
  still = moved ? 0 : still + 1;
  if (still < 30 && pieces.size) raf = requestAnimationFrame(tick);
}
export function wake() {
  still = 0;
  if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(tick);
}

if (typeof window !== 'undefined') {
  const opts = { capture: true, passive: true } as const;
  ['scroll', 'resize', 'pointerdown', 'pointermove', 'pointerup', 'touchmove', 'wheel', 'keydown'].forEach((t) => window.addEventListener(t, wake, opts));
  window.visualViewport?.addEventListener('resize', wake);
  window.visualViewport?.addEventListener('scroll', wake);
}
