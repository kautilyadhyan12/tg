// THE FRONT PAGE (ROADMAP Stage 4 item 12c): the bar that stays at the top, the menu on smaller screens, the console
// example's tabs, the faint icons behind each section (they step out of the mouse's way and are never drawn over words
// or photos), the member pass that turns over and the meal scan. It loads nothing: every icon points at a drawing
// already in the page, so the page's policy holds.
const siteHeader = document.querySelector(".site-header");
const markStuck = () => siteHeader.classList.toggle("is-stuck", window.scrollY > 4);
window.addEventListener("scroll", markStuck, { passive: true });
markStuck();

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
  if (!view) return;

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
// What an icon is never drawn over: the words, the buttons, the photos and the examples on them.
const keepClear = [
  "h1, h2, p, .eyebrow, .button, .app-cta, .hero-actions, .feature-tags, .faq, .hero-index, .wordmark, footer nav, .legal",
  ".hero-visual, .hero-tags, .pass-phone, .business-visual, .console, .member-visual, .studio-pass, .pass-turn-button",
  ".feature-media, .form-preview, .meal-receipt, .run-image, .run-preview, .solo-visual, .solo-goal, .solo-milestones",
  ".questions-visual, .conversation-marks span",
].join(", ");
for (const [sceneIndex, field] of document.querySelectorAll(".scene-art").entries()) {
  const scene = field.parentElement;
  const motifs = field.dataset.motifs.split(" ");
  const active = new Map();
  let objects = [];
  let previous = null;
  let lastWidth = 0;
  let lastHeight = 0;

  function clearZones() {
    const origin = field.getBoundingClientRect();
    const margin = 14;
    return [...scene.querySelectorAll(keepClear)].map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0)
      .map((box) => ({
        left: box.left - origin.left - margin, right: box.right - origin.left + margin,
        top: box.top - origin.top - margin, bottom: box.bottom - origin.top + margin,
      }));
  }

  function arrange(width, height) {
    if (!width || !height || (lastWidth === width && lastHeight === height)) return;
    lastWidth = width;
    lastHeight = height;
    const zones = clearZones();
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
          const halfW = size / 2;
          const halfH = halfW * .84;
          if (zones.some((z) => cx + halfW > z.left && cx - halfW < z.right && cy + halfH > z.top && cy - halfH < z.bottom)) continue;
          const icon = document.createElementNS(svgNS, "svg");
          icon.setAttribute("class", "scene-object");
          icon.setAttribute("viewBox", "0 0 120 100");
          icon.setAttribute("focusable", "false");
          icon.style.left = cx + "px";
          icon.style.top = cy + "px";
          icon.style.width = size + "px";
          icon.style.setProperty("--angle", (-20 + ((seed + i * 3) % 9) * 4) + "deg");
          icon.style.setProperty("--tone", String(.45 + ((seed + i) % 4) * .1));
          const drawing = document.createElementNS(svgNS, "use");
          drawing.setAttribute("href", "#i-" + motifs[(seed + i) % motifs.length]);
          icon.append(drawing);
          fragment.append(icon);
          objects.push({ object: icon, cx, cy, radius: 9 + size * .6 });
        }
      }
    }
    field.replaceChildren(fragment);
  }

  const resize = new ResizeObserver(([entry]) => arrange(entry.contentRect.width, entry.contentRect.height));
  resize.observe(field);
  // The headings change size when their font arrives, so the clear places are measured again then.
  document.fonts?.ready.then(() => {
    lastWidth = 0;
    arrange(field.clientWidth, field.clientHeight);
  });

  function passThrough(event) {
    if (event.pointerType === "touch") return;
    const box = field.getBoundingClientRect();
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

if ("IntersectionObserver" in window) {
  const seams = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-crossing");
      seams.unobserve(entry.target);
    }
  }, { threshold: .35 });
  document.querySelectorAll(".scene-seam").forEach(seam => seams.observe(seam));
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
