// Turns live DOM into pictures the glass can bend.
//
// A web page can't read its own pixels, so this copies an element into an SVG
// <foreignObject>, together with the app's styles, and draws that as an image.
// WebKit and Chrome both allow the result in WebGL as long as nothing in it
// loads from another site, so pictures are inlined first. Drawing one takes a
// phone long enough to drop frames, so it waits until nothing moves, and the
// engine draws it in strips. Scrolling only moves the finished picture.

const XHTML = 'http://www.w3.org/1999/xhtml';

let cssCache = { count: -1, text: '' };
function css(): string {
  const sheets = [...document.styleSheets];
  const count = sheets.reduce((n, s) => n + rules(s).length, 0);
  if (count !== cssCache.count) cssCache = { count, text: sheets.map((s) => rules(s).map((r) => r.cssText).join('\n')).join('\n') };
  return cssCache.text;
}
function rules(s: CSSStyleSheet): CSSRule[] {
  try {
    return [...s.cssRules];
  } catch {
    return [];
  }
}

// Pictures as data URLs. Null: the site doesn't allow reading it (Google's favicons).
const images = new Map<string, Promise<string | null>>();
function inlined(src: string): Promise<string | null> {
  if (src.startsWith('data:')) return Promise.resolve(src);
  // never readable, so don't ask
  if (src.startsWith('https://www.google.com/s2/')) return Promise.resolve(null);
  let p = images.get(src);
  if (!p) {
    p = fetch(src, { referrerPolicy: 'no-referrer' })
      .then((r) => (r.ok ? r.blob() : null))
      .then(
        (b) =>
          b &&
          new Promise<string>((done, fail) => {
            const f = new FileReader();
            f.onload = () => done(f.result as string);
            f.onerror = fail;
            f.readAsDataURL(b);
          }),
      )
      .catch(() => null);
    images.set(src, p);
  }
  return p;
}

/** A logo that can't be read becomes a plain tile in its brand's colour. */
function unread(img: HTMLElement) {
  const tile = img.parentElement;
  if (tile) tile.style.background = 'var(--tint, #9aa3b5)';
  img.remove();
}

const HOST_VARS = ['--safe-top', '--safe-bottom', '--vv-h'];

export interface Shot {
  img: HTMLImageElement;
  w: number;
  h: number;
}

/** Copies `el` as it looks now into an image, not yet drawn. Null if it has no size. */
export async function shoot(el: HTMLElement): Promise<Shot | null> {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return null;

  const copy = el.cloneNode(true) as HTMLElement;
  const from = [el, ...el.querySelectorAll<HTMLElement>('*')];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
  const waits: Promise<void>[] = [];
  const drop: Element[] = [];
  from.forEach((a, i) => {
    const b = to[i];
    if (a.tagName === 'CANVAS') drop.push(b);
    else if (a.tagName === 'IMG') {
      const img = b as HTMLImageElement;
      const src = (a as HTMLImageElement).currentSrc || (a as HTMLImageElement).src;
      img.removeAttribute('srcset');
      waits.push(inlined(src).then((u) => (u ? img.setAttribute('src', u) : unread(img))));
    }
    // a copy starts unscrolled, so push the contents of side-scrolling rails instead
    if (a.scrollLeft) for (const c of b.children) (c as HTMLElement).style.translate = `${-a.scrollLeft}px 0`;
  });
  drop.forEach((x) => x.remove());
  await Promise.all(waits);

  const cs = getComputedStyle(el);
  Object.assign(copy.style, { margin: '0', maxWidth: 'none', minHeight: '0', width: `${w}px`, height: `${h}px`, padding: cs.padding, position: 'relative', left: '0', top: '0', transform: 'none', opacity: '1' });

  const body = getComputedStyle(document.body);
  const host = document.createElementNS(XHTML, 'div') as HTMLElement;
  host.className = 'glass-capture';
  host.style.cssText = `font:${body.font};color:${cs.color};line-height:${parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) || 1.4};-webkit-font-smoothing:antialiased;width:${w}px;height:${h}px;`;
  // env() is empty inside an image, so pass the resolved values on
  const probe = document.createElement('i');
  document.body.append(probe);
  for (const v of HOST_VARS) {
    probe.style.cssText = `position:fixed;height:var(${v})`;
    host.style.setProperty(v, `${probe.offsetHeight}px`);
  }
  probe.remove();
  const style = document.createElementNS(XHTML, 'style');
  style.textContent = css();
  host.append(style, copy);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(host)}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return { img, w, h };
}

/** Draws `el` as it looks now, at `scale` pixels per CSS px. */
export async function capture(el: HTMLElement, scale: number): Promise<HTMLCanvasElement | null> {
  const shot = await shoot(el);
  if (!shot) return null;
  const cv = document.createElement('canvas');
  cv.width = Math.round(shot.w * scale);
  cv.height = Math.round(shot.h * scale);
  cv.getContext('2d')!.drawImage(shot.img, 0, 0, shot.w * scale, shot.h * scale);
  return cv;
}

/**
 * Hands `take` a new picture of `el` after each change, once things have
 * settled. `take` returns false if it was overtaken and wants another.
 */
export function watch(el: HTMLElement, idle: () => boolean, take: (shot: Shot, live: () => boolean) => Promise<boolean>, onFail: () => void): { stop: () => void; retake: () => void } {
  let timer = 0;
  let turn = 0;
  let dead = false;

  const run = async () => {
    if (dead) return;
    if (document.hidden || !idle()) return later(120);
    const mine = ++turn;
    const live = () => !dead && mine === turn;
    try {
      const shot = await shoot(el);
      if (shot && live() && !(await take(shot, live)) && live()) later(200);
    } catch (e) {
      console.warn('glass: the page could not be captured, bending the background only', e);
      stop();
      onFail();
    }
  };
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void run(), ms);
  };
  const changed = () => {
    turn++; // whatever is being drawn is out of date
    later(420);
  };

  // springs write styles every frame, so only real content changes count
  const mo = new MutationObserver(changed);
  mo.observe(el, { childList: true, characterData: true, subtree: true });
  const ro = new ResizeObserver(changed);
  ro.observe(el);
  // a rail inside the page moved: its picture is stale
  const slid = (e: Event) => e.target !== document && el.contains(e.target as Node) && changed();
  const o = { capture: true, passive: true } as const;
  window.addEventListener('scroll', slid, o);
  el.addEventListener('load', changed, o);
  later(300);

  function stop() {
    dead = true;
    clearTimeout(timer);
    mo.disconnect();
    ro.disconnect();
    window.removeEventListener('scroll', slid, o);
    el.removeEventListener('load', changed, o);
  }
  return { stop, retake: () => later(60) };
}
