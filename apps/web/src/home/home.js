// THE FRONT PAGE (ROADMAP Stage 4 item 12c): the menu on smaller screens, the console example's tabs, the faint icons
// behind each section (they step out of the mouse's way, never over the words), the member pass that turns over and
// the meal scan, the headings fitted to their columns, the bar at the top, and the motion: each part as it is reached,
// and the borders, icons and cards as the page scrolls. It loads nothing: every icon points at a drawing already in
// the page, so the page's policy holds.
const menuButton = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");

function closeMenu() {
  menuButton.setAttribute("aria-expanded", "false");
}

menuButton.addEventListener("click", () => {
  const isOpen = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isOpen));
});

navLinks.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeMenu();
});

document.querySelector(".nav").addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menuButton.focus();
  }
});

const consoleViews = {
  staff: {
    title: "Members & staff",
    rows: [["Alex M.", "Member"], ["Sam R.", "Staff"], ["Jordan K.", "Member"]],
  },
  memberships: {
    title: "Memberships",
    rows: [["Alex M.", "Active"], ["Jordan K.", "Active"], ["Taylor L.", "Expired"]],
  },
  risk: {
    title: "Members at risk",
    rows: [["Taylor L.", "Last visit 21 days ago"], ["Jamie P.", "Last visit 18 days ago"], ["Casey N.", "Last visit 15 days ago"]],
  },
  sell: {
    title: "Sell",
    rows: [["Membership", "Monthly"], ["Class pass", "Single class"], ["Personal training", "Single session"]],
  },
  payments: {
    title: "Failed payments",
    rows: [["Taylor L.", "Card declined"], ["Casey N.", "Payment failed"], ["Jamie P.", "Card declined"]],
  },
  training: {
    title: "Personal training",
    rows: [["Jordan K.", "Today · 5:30 PM"], ["Alex M.", "Tomorrow · 8:00 AM"], ["Taylor L.", "Tomorrow · 10:00 AM"]],
  },
};

const tabs = [...document.querySelectorAll(".console-tabs button")];
const panel = document.querySelector("#console-panel");
const chartView = document.querySelector("#console-chart-view");
const listView = document.querySelector("#console-list-view");
const listTitle = document.querySelector("#console-list-title");
const list = document.querySelector("#console-list");

function selectTab(tab) {
  const view = consoleViews[tab.dataset.view];
  for (const item of tabs) {
    const selected = item === tab;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
  }

  panel.setAttribute("aria-labelledby", tab.id);
  chartView.hidden = Boolean(view);
  listView.hidden = !view;
  if (!view) {
    if (moving) countUp(chartView.querySelector(".metric strong"), 150);
    return;
  }

  listTitle.textContent = view.title;
  list.replaceChildren(...view.rows.map(([name, status]) => {
    const row = document.createElement("li");
    const label = document.createElement("strong");
    const detail = document.createElement("span");
    label.textContent = name;
    detail.textContent = status;
    row.append(label, detail);
    return row;
  }));
}

tabs.forEach((tab) => tab.addEventListener("click", () => selectTab(tab)));

document.querySelector(".console-tabs").addEventListener("keydown", (event) => {
  const index = tabs.indexOf(event.target);
  const indexes = {
    ArrowLeft: (index - 1 + tabs.length) % tabs.length,
    ArrowRight: (index + 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  if (!(event.key in indexes)) return;

  event.preventDefault();
  const tab = tabs[indexes[event.key]];
  selectTab(tab);
  tab.focus();
});

// Measure the pointer against the resting artwork so moving objects never chase it.
const pointerMotion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
// Each tile holds a short, staggered school. Adjacent rows bend in opposite directions.
const formation = [[.08,.48], [.23,.29], [.4,.55], [.57,.33], [.73,.59], [.91,.39]];
const svgNS = "http://www.w3.org/2000/svg";
for (const [sceneIndex, field] of document.querySelectorAll(".scene-art").entries()) {
  const scene = field.parentElement;
  const motifs = field.dataset.motifs.split(" ");
  // the icons lie on a layer a little taller than their section, so it can sit deeper than the words as the page moves
  const layer = document.createElement("div");
  layer.className = "scene-layer";
  field.append(layer);
  const active = new Map();
  let objects = [];
  let previous = null;
  let lastWidth = 0;
  let lastHeight = 0;

  function arrange(width, height) {
    if (!width || !height || (lastWidth === width && lastHeight === height)) return;
    lastWidth = width;
    lastHeight = height;
    previous = null;
    for (const { animation } of active.values()) animation.cancel();
    active.clear();
    const compact = width < 760;
    const columns = Math.max(1, Math.round(width / (compact ? 185 : 240)));
    const rows = Math.max(2, Math.ceil(height / (compact ? 102 : 127)));
    const tileW = width / columns;
    const tileH = height / rows;
    const fragment = document.createDocumentFragment();
    objects = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const seed = row * 7 + col * 3 + sceneIndex;
        for (const [i, [u, v]] of formation.entries()) {
          const across = (col + u + (row % 2) * .36) * tileW;
          const cx = across % width;
          const cy = (row + v + .17 * Math.sin(col * 1.7 + row * .85 + u * 3 + sceneIndex)) * tileH;
          const size = (compact ? 24 : 31) * (.82 + ((i + seed) % 4) * .13);
          const icon = document.createElementNS(svgNS, "svg");
          icon.setAttribute("class", "scene-object");
          icon.setAttribute("viewBox", "0 0 120 100");
          icon.setAttribute("focusable", "false");
          icon.style.left = cx + "px";
          icon.style.top = cy + "px";
          icon.style.width = size + "px";
          icon.style.setProperty("--angle", (-20 + ((seed + i * 3) % 9) * 4) + "deg");
          icon.style.setProperty("--tone", String(.45 + ((seed + i) % 4) * .1));
          // The icons come in as a wave from the top left when their part is reached.
          icon.style.setProperty("--d", Math.round(200 + cx / width * 700 + cy / height * 250) + "ms");
          const drawing = document.createElementNS(svgNS, "use");
          drawing.setAttribute("href", "#i-" + motifs[(seed + i) % motifs.length]);
          icon.append(drawing);
          fragment.append(icon);
          objects.push({ object: icon, cx, cy, radius: 9 + size * .6 });
        }
      }
    }
    layer.replaceChildren(fragment);
  }

  const resize = new ResizeObserver(([entry]) => arrange(entry.contentRect.width, entry.contentRect.height));
  resize.observe(layer);

  function passThrough(event) {
    if (event.pointerType === "touch") return;
    const box = layer.getBoundingClientRect();
    const end = { x: event.clientX - box.left, y: event.clientY - box.top, time: event.timeStamp };
    const start = previous && end.time - previous.time < 120 ? previous : end;
    previous = end;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    for (const [index, { object, cx, cy, radius }] of objects.entries()) {
      // Closest point on this movement segment also catches quick sweeps between events.
      const t = lengthSquared ? Math.max(0, Math.min(1, ((cx - start.x) * dx + (cy - start.y) * dy) / lengthSquared)) : 1;
      let awayX = cx - (start.x + t * dx);
      let awayY = cy - (start.y + t * dy);
      const distance = Math.hypot(awayX, awayY);
      if (distance >= radius) continue;

      const last = active.get(object);
      if (last && end.time - last.time < 115) continue;
      if (distance < 1) {
        // A direct hit splits across the path instead of pushing everything ahead.
        const speed = Math.sqrt(lengthSquared);
        const side = index % 2 ? 1 : -1;
        awayX = speed ? -dy / speed * side : 0;
        awayY = speed ? dx / speed * side : side;
      } else {
        awayX /= distance;
        awayY /= distance;
      }
      const strength = 1 - distance / radius;
      const travel = 32 * strength;
      const tilt = (awayX || awayY) * 12 * strength;
      const from = getComputedStyle(object).transform;
      last?.animation.cancel();
      const animation = object.animate([
        { transform: from, easing: "cubic-bezier(.18,.78,.25,1)" },
        { offset: .22, transform: `translate(${awayX * travel}px, ${awayY * travel}px) rotate(${tilt}deg)`, easing: "cubic-bezier(.22,.65,.33,1)" },
        { transform: "none" }
      ], { duration: 730 });
      active.set(object, { animation, time: end.time });
      animation.onfinish = () => {
        if (active.get(object)?.animation === animation) active.delete(object);
      };
    }
  }

  function forgetPath() { previous = null; }
  function syncMotion() {
    scene.removeEventListener("pointermove", passThrough);
    scene.removeEventListener("pointerleave", forgetPath);
    scene.removeEventListener("pointercancel", forgetPath);
    forgetPath();
    for (const { animation } of active.values()) animation.cancel();
    active.clear();
    if (pointerMotion.matches) {
      scene.addEventListener("pointermove", passThrough, { passive: true });
      scene.addEventListener("pointerleave", forgetPath);
      scene.addEventListener("pointercancel", forgetPath);
    }
  }

  pointerMotion.addEventListener("change", syncMotion);
  syncMotion();
}

const memberPass = document.querySelector(".studio-pass");
const turnPass = memberPass.querySelector(".pass-turn-button");
const passFront = memberPass.querySelector(".pass-front");
const passBooking = memberPass.querySelector(".pass-booking");
memberPass.classList.add("can-turn");
passBooking.setAttribute("aria-hidden", "true");
turnPass.hidden = false;
turnPass.addEventListener("click", () => {
  const booked = memberPass.classList.toggle("is-turned");
  passFront.setAttribute("aria-hidden", String(booked));
  passBooking.setAttribute("aria-hidden", String(!booked));
  turnPass.querySelector("span").textContent = booked ? "View member pass" : "View class booking";
});

const scanButton = document.querySelector(".scan-button");
const scanLayer = document.getElementById("meal-overlay");
scanButton.hidden = false;
scanButton.addEventListener("click", () => {
  scanLayer.hidden = !scanLayer.hidden;
  scanButton.setAttribute("aria-expanded", String(!scanLayer.hidden));
  scanButton.querySelector("span").textContent = scanLayer.hidden ? "Show scan overlay" : "Hide scan overlay";
});

// THE HEADINGS. Each is split into the lines it was written with, and a heading whose longest line would not fit its
// column is set just small enough that it does, measured again whenever a font arrives or its column changes width.
// A line that would have to shrink below six tenths of its size (a long one on a phone) wraps instead.
const headings = [...document.querySelectorAll("main h1, main h2, .footer-cta h2")];
for (const heading of headings) {
  if (heading.querySelector(":scope > .ln")) continue;
  const lines = [[]];
  for (const node of [...heading.childNodes]) {
    if (node.nodeName === "BR") lines.push([]);
    else lines.at(-1).push(node);
  }
  heading.replaceChildren(...lines.flatMap((nodes, index) => {
    const line = document.createElement("span");
    line.className = "ln";
    line.append(...nodes);
    return index ? [document.createElement("br"), line] : [line];
  }));
}

const widestLine = (heading) => Math.max(0, ...[...heading.querySelectorAll(":scope > .ln")].map((line) => line.offsetWidth));
function fitHeading(heading) {
  heading.classList.remove("is-wrapping");
  heading.style.removeProperty("font-size");
  const room = heading.clientWidth;
  let widest = widestLine(heading);
  if (!room || widest <= room) return;
  const designed = parseFloat(getComputedStyle(heading).fontSize);
  let size = designed;
  // letters' widths round to whole pixels at each size, so the first guess can still be a few pixels over
  for (let tries = 0; tries < 4 && widest > room; tries++) {
    size *= room / widest * .99;
    if (size < Math.max(32, designed * .6)) {
      heading.style.removeProperty("font-size");
      heading.classList.add("is-wrapping");
      return;
    }
    heading.style.fontSize = `${size.toFixed(2)}px`;
    widest = widestLine(heading);
  }
}
function fitHeadings() {
  for (const heading of headings) fitHeading(heading);
}
fitHeadings();
if ("ResizeObserver" in window) {
  const widths = new WeakMap();
  const columns = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (widths.get(target) === target.clientWidth) continue;
      widths.set(target, target.clientWidth);
      fitHeading(target);
    }
  });
  for (const heading of headings) columns.observe(heading);
}
document.fonts?.ready.then(fitHeadings);
document.fonts?.addEventListener?.("loadingdone", fitHeadings);

// THE MOTION. The opening plays in from the stylesheet alone. Here: each part below the first screen is marked to wait,
// hidden, until it is reached; the examples' numbers count up to the design's own; nothing moves where nobody can see
// it; and, as the page scrolls, the borders, the icons and the cards follow it. None of it runs for someone whose
// device asks for less motion, and every word stays on the page throughout.
const moving = matchMedia("(prefers-reduced-motion: no-preference)").matches && "IntersectionObserver" in window;
const designed = new WeakMap();
const counting = new WeakMap();

function countUp(strong, delay) {
  const text = strong?.firstChild;
  if (text?.nodeType !== Node.TEXT_NODE) return;
  if (!designed.has(strong)) designed.set(strong, text.data);
  const original = designed.get(strong);
  const parts = /^(\d+)(?:\.(\d+))?(\D.*)?$/s.exec(original);
  if (!parts) return;
  const decimals = parts[2]?.length ?? 0;
  const target = Number(parts[2] ? parts[1] + "." + parts[2] : parts[1]);
  const show = (value) => { text.data = value.toFixed(decimals) + (parts[3] ?? ""); };
  const run = {};
  counting.set(strong, run);
  show(0);
  setTimeout(() => {
    let start;
    const step = (now) => {
      if (counting.get(strong) !== run) return;
      start ??= now;
      const done = Math.min(1, (now - start) / 1100);
      if (done < 1) {
        show(target * (1 - (1 - done) ** 3));
        requestAnimationFrame(step);
      } else {
        text.data = original;
      }
    };
    requestAnimationFrame(step);
  }, delay);
}

if (moving) {
  const counts = [[".metric strong", 950], [".meal-metrics strong", 1500], [".run-data div:first-child strong", 900]];
  const reveal = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      reveal.unobserve(target);
      target.classList.add("is-in");
      for (const [selector, delay] of counts) for (const strong of target.querySelectorAll(selector)) countUp(strong, delay);
      const example = target.querySelector(".console");
      if (example) setTimeout(() => example.classList.add("is-ready"), 2400);
    }
  }, { rootMargin: "0px 0px -12% 0px" });

  const later = innerHeight * .92;
  const parts = ".business-copy, .member-copy, .feature-copy, .run-copy, .solo-copy, .questions-copy, .footer-cta, .business-visual, .member-visual, .feature-media, .run-preview, .solo-visual, .questions-visual, .scene-art";
  for (const part of document.querySelectorAll(parts)) {
    if (part.getBoundingClientRect().top > later) {
      part.classList.add("will-reveal");
      reveal.observe(part);
    } else if (part.classList.contains("scene-art")) {
      part.classList.add("is-in");
    }
  }

  const awake = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) target.classList.toggle("is-paused", !isIntersecting);
  }, { rootMargin: "200px 0px" });
  for (const part of document.querySelectorAll("main section, .site-footer")) awake.observe(part);
}

// THE BORDERS. Each border between two sections is drawn as liquid while it comes up the screen: its edge waves and
// settles into the design's own curve by the time it is two thirds of the way up, and its marker rolls along the
// track into its place. Scrolling back reverses it. The edge is the design's curve, sampled once.
const ease = (done) => 1 - (1 - done) ** 3;
const canTrace = moving && typeof SVGGeometryElement === "function" && "getPointAtLength" in SVGGeometryElement.prototype;
const seams = [];

function sampleEdge(svg, curve) {
  const probe = document.createElementNS(svgNS, "path");
  probe.setAttribute("d", curve);
  svg.append(probe);
  const length = probe.getTotalLength();
  const points = [];
  for (let i = 0; i <= 48; i++) {
    const { x, y } = probe.getPointAtLength(length * i / 48);
    points.push([x, y]);
  }
  probe.remove();
  return points;
}

// a smooth line through the points (Catmull-Rom, as cubic curves)
function smooth(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  const n = (value) => value.toFixed(1);
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return d;
}

function heightAt(points, x) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < x) i++;
  const [x0, y0] = points[i - 1];
  const [x1, y1] = points[i];
  return y0 + (y1 - y0) * ((x - x0) / (x1 - x0 || 1));
}

if (canTrace) {
  for (const seam of document.querySelectorAll(".scene-seam")) {
    const svg = seam.querySelector("svg");
    const water = svg?.querySelector("path:not(.track-rail, .seam-trail)");
    const shape = water?.getAttribute("d") ?? "";
    const cut = shape.indexOf(" V");
    if (cut < 0) continue;
    seams.push({
      seam,
      water,
      lines: [...svg.querySelectorAll(".track-rail, .seam-trail")],
      trail: svg.querySelector(".seam-trail"),
      marker: seam.querySelector(".track-marker"),
      points: sampleEdge(svg, shape.slice(0, cut)),
      close: shape.slice(cut),
      markerX: parseFloat(getComputedStyle(seam).getPropertyValue("--marker-x")) / 100 * 1440,
      done: -1,
    });
    seam.classList.add("is-live");
  }
}

function flow(item) {
  const box = item.seam.getBoundingClientRect();
  if (box.bottom < -120 || box.top > innerHeight + 120) return;
  const done = Math.min(1, Math.max(0, (innerHeight - box.top) / (innerHeight * .64)));
  if (Math.abs(done - item.done) < .002) return;
  item.done = done;
  const rest = ease(done);
  const height = 26 * (1 - rest);
  const turn = done * 3.4;
  const wave = (x) => height * (.72 * Math.sin(x / 1440 * Math.PI * 2.7 + turn) + .28 * Math.sin(x / 1440 * Math.PI * 5.2 - turn * 1.7 + 1.1));
  const live = item.points.map(([x, y]) => [x, y + wave(x)]);
  const edge = smooth(live);
  item.water.setAttribute("d", edge + item.close);
  for (const line of item.lines) line.setAttribute("d", edge);
  if (item.trail) {
    item.trail.style.strokeDashoffset = (17 * (1 - rest)).toFixed(2);
    item.trail.style.opacity = (.15 + .85 * rest).toFixed(3);
  }
  if (item.marker) {
    const travel = (1 - rest) * 288;
    const x = item.markerX - travel;
    const scale = item.seam.clientWidth / 1440;
    const radius = item.marker.offsetWidth / 2 || 18;
    item.marker.style.setProperty("--mx", `${(-travel / 14.4).toFixed(2)}%`);
    item.marker.style.setProperty("--my", `${((heightAt(live, x) - heightAt(item.points, item.markerX)) / .9).toFixed(2)}%`);
    item.marker.style.setProperty("--roll", `${(-travel * scale / radius * 57.3).toFixed(1)}deg`);
    item.marker.style.opacity = Math.min(1, rest * 1.5).toFixed(3);
  }
}

// THE DEPTH. The icons' layer moves a little slower than the page and the cards on the photos a little faster, each
// by how far its part sits from the middle of the screen, never more than a few steps.
const depth = [];
if (moving) {
  for (const field of document.querySelectorAll(".scene-art")) {
    const layer = field.querySelector(".scene-layer");
    if (layer) depth.push([layer, field, -.08, 44]);
  }
  for (const card of document.querySelectorAll(".console, .studio-pass, .form-preview, .meal-receipt, .solo-goal, .run-preview, .pass-phone")) {
    depth.push([card, card.parentElement, .05, 26]);
  }
}

function deepen() {
  const middle = innerHeight / 2;
  for (const [element, part, rate, most] of depth) {
    const box = part.getBoundingClientRect();
    if (box.bottom < -200 || box.top > innerHeight + 200) continue;
    const shift = Math.max(-most, Math.min(most, (box.top + box.height / 2 - middle) * rate));
    element.style.setProperty("--py", `${shift.toFixed(1)}px`);
  }
}

// THE BAR. It stays at the top; it takes the paper behind it once the page has moved; while someone reads down the
// page it steps out of the way, and the moment they scroll up it is back. The link of the section being read is lit.
const header = document.querySelector(".site-header");
const sections = [...navLinks.querySelectorAll('a[href^="#"]')]
  .map((link) => [link, document.querySelector(link.getAttribute("href"))])
  .filter(([, section]) => section);
let lastY = scrollY;

function followBar() {
  const y = scrollY;
  header.classList.toggle("is-scrolled", y > 8);
  const open = menuButton.getAttribute("aria-expanded") === "true";
  if (!moving || open || header.contains(document.activeElement) || y < 320) header.classList.remove("is-hidden");
  else if (Math.abs(y - lastY) > 6) header.classList.toggle("is-hidden", y > lastY);
  if (Math.abs(y - lastY) > 6 || y < 320) lastY = y;
  let current = null;
  for (const [link, section] of sections) if (section.getBoundingClientRect().top <= innerHeight * .35) current = link;
  for (const [link] of sections) link.classList.toggle("is-current", link === current);
}

let queued = false;
function frame() {
  queued = false;
  for (const item of seams) flow(item);
  deepen();
  followBar();
}
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(frame);
}
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", () => {
  fitHeadings();
  for (const item of seams) item.done = -1;
  schedule();
});
header.addEventListener("focusin", () => header.classList.remove("is-hidden"));
frame();
