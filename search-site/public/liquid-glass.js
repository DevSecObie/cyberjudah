// Liquid Glass for the search site, after Apple's "Adopting Liquid Glass" guide
// (developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass):
// glass only on the floating controls (tab bar, search field), a light that follows the pointer,
// a tab bar that shrinks while you scroll down, and real refraction at the edge in Chromium.
// Safari and Firefox keep the frosted glass from liquid-glass.css. Plain JS, no library.

const SVGNS = "http://www.w3.org/2000/svg";
const chromium = /Chrome\/|Chromium\//.test(navigator.userAgent); // Chrome, Edge, Brave, Samsung; not iOS (CriOS is WebKit)
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const reduceGlass = matchMedia("(prefers-reduced-transparency: reduce)");
let defs = null;
let serial = 0;

function svgDefs() {
  if (defs) return defs;
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  defs = document.createElementNS(SVGNS, "defs");
  svg.append(defs);
  document.body.append(svg);
  return defs;
}

// Signed distance from (x, y) to a rounded rectangle w x h with radius r (negative inside).
function sdf(x, y, w, h, r) {
  const qx = Math.abs(x - w / 2) - (w / 2 - r);
  const qy = Math.abs(y - h / 2) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// A displacement map: flat in the middle, bending toward the centre inside the bezel,
// so whatever is behind the edge looks pulled in through thick curved glass.
function displacementMap(w, h, r, bezel) {
  const k = 0.5; // half resolution is plenty; the filter stretches it back
  const cw = Math.max(2, Math.round(w * k));
  const ch = Math.max(2, Math.round(h * k));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(cw, ch);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const x = (i + 0.5) / k;
      const y = (j + 0.5) / k;
      const d = -sdf(x, y, w, h, r);
      let dx = 0;
      let dy = 0;
      if (d > 0 && d < bezel) {
        const t = 1 - d / bezel;
        const m = t * t;
        const nx = sdf(x + 1, y, w, h, r) - sdf(x - 1, y, w, h, r);
        const ny = sdf(x, y + 1, w, h, r) - sdf(x, y - 1, w, h, r);
        const len = Math.hypot(nx, ny) || 1;
        dx = (nx / len) * m;
        dy = (ny / len) * m;
      }
      const p = (j * cw + i) * 4;
      img.data[p] = 128 + dx * 127;
      img.data[p + 1] = 128 + dy * 127;
      img.data[p + 2] = 128;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

// One filter per glass element: the map, three slightly different bends for the colour
// fringe at the rim (red bends least, blue most), put back together.
function refractionFilter(id, w, h, r) {
  const bezel = Math.min(r, Math.min(w, h) / 2, 22);
  const scale = Math.round(Math.min(34, bezel * 1.4));
  const f = document.createElementNS(SVGNS, "filter");
  f.id = id;
  f.setAttribute("filterUnits", "userSpaceOnUse");
  f.setAttribute("primitiveUnits", "userSpaceOnUse");
  f.setAttribute("x", "0");
  f.setAttribute("y", "0");
  f.setAttribute("width", String(w));
  f.setAttribute("height", String(h));
  f.setAttribute("color-interpolation-filters", "sRGB");
  f.innerHTML = `
    <feImage href="${displacementMap(w, h, r, bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="dr"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="${scale + 3}" xChannelSelector="R" yChannelSelector="G" result="dg"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="${scale + 6}" xChannelSelector="R" yChannelSelector="G" result="db"/>
    <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/>
    <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g"/>
    <feColorMatrix in="db" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b"/>
    <feBlend in="r" in2="g" mode="screen" result="rg"/>
    <feBlend in="rg" in2="b" mode="screen"/>`;
  return f;
}

function radiusOf(el, h) {
  const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  return Math.min(r, h / 2);
}

function refract(el) {
  if (!chromium || reduceGlass.matches) {
    el.style.removeProperty("--lg-refract");
    return;
  }
  const { width, height } = el.getBoundingClientRect();
  const w = Math.round(width);
  const h = Math.round(height);
  if (w < 8 || h < 8) return;
  const key = `${w}x${h}`;
  if (el.dataset.lgSize === key) return;
  el.dataset.lgSize = key;
  const id = el.dataset.lgId || (el.dataset.lgId = `lg-refract-${++serial}`);
  document.getElementById(id)?.remove();
  svgDefs().append(refractionFilter(id, w, h, radiusOf(el, h)));
  el.style.setProperty("--lg-refract", `url(#${id})`);
}

// The light: a soft highlight that follows the pointer across the glass.
function shine(el) {
  if (el.querySelector(":scope > .lg-shine")) return;
  const s = document.createElement("span");
  s.className = "lg-shine";
  s.setAttribute("aria-hidden", "true");
  el.prepend(s);
  el.addEventListener("pointermove", (e) => {
    const b = el.getBoundingClientRect();
    el.style.setProperty("--lg-x", `${(((e.clientX - b.left) / b.width) * 100).toFixed(1)}%`);
    el.style.setProperty("--lg-y", `${(((e.clientY - b.top) / b.height) * 100).toFixed(1)}%`);
  });
  el.addEventListener("pointerleave", () => {
    el.style.removeProperty("--lg-x");
    el.style.removeProperty("--lg-y");
  });
}

function glass(el) {
  if (!el) return;
  el.classList.add("lg");
  shine(el);
  refract(el);
  new ResizeObserver(() => refract(el)).observe(el);
}

// The tab bar shrinks while you scroll down and comes back when you scroll up (iOS tab bars do this).
function minimizeOnScroll(app) {
  // The page or an inner pane may be what scrolls, so listen for both.
  const last = new WeakMap();
  let ticking = false;
  addEventListener(
    "scroll",
    (e) => {
      if (ticking) return;
      ticking = true;
      const el = e.target === document ? document.scrollingElement : e.target;
      requestAnimationFrame(() => {
        const y = el.scrollTop;
        const before = last.get(el) ?? 0;
        if (y < 40 || y < before - 6) app.classList.remove("lg-min");
        else if (y > before + 6) app.classList.add("lg-min");
        last.set(el, y);
        ticking = false;
      });
    },
    { passive: true, capture: true },
  );
}

export function liquidGlass() {
  const app = document.getElementById("app");
  if (!app) return;
  glass(app.querySelector(".tg-modebar .tg-seg"));
  glass(app.querySelector(".tg-composer .tg-input"));
  if (!reduceMotion.matches) minimizeOnScroll(app);
  reduceGlass.addEventListener?.("change", () => {
    for (const el of app.querySelectorAll(".lg")) {
      delete el.dataset.lgSize;
      refract(el);
    }
  });
}
