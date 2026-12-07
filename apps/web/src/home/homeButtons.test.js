// @vitest-environment jsdom
// THE FRONT PAGE'S BUTTONS (ROADMAP Stage 4 item 12c). Every button the page has, pressed in the page itself:
// the menu, the console example's tabs, the member pass that turns over and the meal scan. The bar marks itself once
// the page scrolls. The icons behind each section are drawn, each pointing at a drawing the page holds, and never over
// the words or the photo of the opening, laid out here at a laptop's size.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

// jsdom's own URL is not one Node's file reader takes: the path is worked out from this file's.
const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../home.html'), 'utf8');
const box = (left, top, right, bottom) => ({ left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top });
const HERO_FIELD = box(0, 0, 1366, 700);
const HERO_HEADING = box(56, 150, 560, 480);
const HERO_PHOTO = box(600, 90, 1310, 650);

beforeAll(async () => {
  document.documentElement.innerHTML = page.replace(/^<!doctype html>\s*<html[^>]*>/i, '').replace(/<\/html>\s*$/, '');
  // What jsdom lacks: a screen size the icons are laid out for, and the two media and scroll watchers.
  globalThis.matchMedia = window.matchMedia = (query) => ({ media: query, matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.ResizeObserver = window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(element) { this.callback([{ target: element, contentRect: { width: 1366, height: 700 } }]); }
    disconnect() {}
  };
  globalThis.IntersectionObserver = window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  // jsdom lays nothing out: the opening's field, heading and photo are given a laptop's places; all else has none.
  const places = [['#gyms > .scene-art', HERO_FIELD], ['#hero-title', HERO_HEADING], ['#gyms .hero-visual', HERO_PHOTO]];
  window.Element.prototype.getBoundingClientRect = function place() {
    const found = places.find(([selector]) => this.matches(selector));
    return found ? found[1] : box(0, 0, 0, 0);
  };
  await import('./home.js');
});

const $ = (selector) => document.querySelector(selector);
const press = (element) => element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const key = (element, name) => element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

describe('the menu on smaller screens', () => {
  it('opens and closes on its button, closes on Escape and when a link in it is chosen', () => {
    const menu = $('.menu-toggle');
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    press(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    press(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    press(menu);
    key(menu, 'Escape');
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    press(menu);
    // A link to a section of this page (jsdom cannot open another page).
    press($('#nav-links a[href="#members"]'));
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });
});

describe("the console example's tabs", () => {
  const tab = (name) => [...document.querySelectorAll('.console-tabs button')].find((b) => b.textContent === name);
  const rows = () => [...document.querySelectorAll('#console-list li')].map((li) => li.textContent);

  it('shows each tab its own example list, and Attendance its week of check-ins', () => {
    press(tab('At risk'));
    expect($('#console-chart-view').hidden).toBe(true);
    expect($('#console-list-view').hidden).toBe(false);
    expect($('#console-list-title').textContent).toBe('Members at risk');
    expect(rows()).toEqual(['Taylor L.Last visit 21 days ago', 'Jamie P.Last visit 18 days ago', 'Casey N.Last visit 15 days ago']);
    expect(tab('At risk').getAttribute('aria-selected')).toBe('true');
    expect(tab('Attendance').getAttribute('aria-selected')).toBe('false');
    expect($('#console-panel').getAttribute('aria-labelledby')).toBe('tab-risk');

    for (const [name, title] of [['Members & staff', 'Members & staff'], ['Memberships', 'Memberships'], ['Sell', 'Sell'], ['Failed payments', 'Failed payments'], ['Personal training', 'Personal training']]) {
      press(tab(name));
      expect($('#console-list-title').textContent, name).toBe(title);
      expect(rows(), name).toHaveLength(3);
    }

    press(tab('Attendance'));
    expect($('#console-chart-view').hidden).toBe(false);
    expect($('#console-list-view').hidden).toBe(true);
  });

  it('moves between the tabs with the arrow keys, Home and End', () => {
    press(tab('Attendance'));
    key(tab('Attendance'), 'ArrowRight');
    expect(document.activeElement).toBe(tab('Members & staff'));
    expect(tab('Members & staff').getAttribute('aria-selected')).toBe('true');
    key(tab('Members & staff'), 'End');
    expect(document.activeElement).toBe(tab('Personal training'));
    key(tab('Personal training'), 'ArrowRight');
    expect(document.activeElement).toBe(tab('Attendance'));
    key(tab('Attendance'), 'ArrowLeft');
    expect(document.activeElement).toBe(tab('Personal training'));
    key(tab('Personal training'), 'Home');
    expect(document.activeElement).toBe(tab('Attendance'));
    expect($('#console-chart-view').hidden).toBe(false);
  });
});

describe('the bar that stays at the top', () => {
  it('shows its shadow once the page has scrolled, and not at the very top', () => {
    const scrolled = (y) => {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      window.dispatchEvent(new Event('scroll'));
      return $('.site-header').classList.contains('is-stuck');
    };
    expect(scrolled(0)).toBe(false);
    expect(scrolled(400)).toBe(true);
    expect(scrolled(0)).toBe(false);
  });
});

describe('the member pass and the meal scan', () => {
  it('turns the pass over to the class booked and back', () => {
    const turn = $('.pass-turn-button');
    expect(turn.hidden).toBe(false);
    expect(turn.textContent.trim()).toBe('View class booking');
    press(turn);
    expect($('.studio-pass').classList.contains('is-turned')).toBe(true);
    expect($('.pass-booking').getAttribute('aria-hidden')).toBe('false');
    expect($('.pass-front').getAttribute('aria-hidden')).toBe('true');
    expect(turn.textContent.trim()).toBe('View member pass');
    press(turn);
    expect($('.studio-pass').classList.contains('is-turned')).toBe(false);
    expect(turn.textContent.trim()).toBe('View class booking');
  });

  it('shows and hides what the scan found on the meal', () => {
    const scan = $('.scan-button');
    expect(scan.hidden).toBe(false);
    expect($('#meal-overlay').hidden).toBe(true);
    press(scan);
    expect($('#meal-overlay').hidden).toBe(false);
    expect(scan.getAttribute('aria-expanded')).toBe('true');
    expect(scan.textContent.trim()).toBe('Hide scan overlay');
    press(scan);
    expect($('#meal-overlay').hidden).toBe(true);
    expect(scan.textContent.trim()).toBe('Show scan overlay');
  });
});

describe('the icons behind each section', () => {
  it('draws them in every section and the end of the page, each pointing at a drawing the page holds', () => {
    const fields = [...document.querySelectorAll('.scene-art')];
    expect(fields).toHaveLength(9);
    for (const field of fields) {
      const icons = field.querySelectorAll('svg.scene-object > use');
      expect(icons.length, field.parentElement.id || field.parentElement.className).toBeGreaterThan(20);
      for (const use of icons) expect(document.getElementById(use.getAttribute('href').slice(1)), use.getAttribute('href')).not.toBeNull();
    }
    // Behind the words, never in front of them, and never in the way of a click.
    expect(fields.every((f) => f.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it("never draws one over the opening's heading or its photo, and still fills the space around them", () => {
    const icons = [...document.querySelectorAll('#gyms > .scene-art svg.scene-object')].map((icon) => {
      const x = parseFloat(icon.style.left);
      const y = parseFloat(icon.style.top);
      const half = parseFloat(icon.style.width) / 2;
      return box(x - half, y - half, x + half, y + half);
    });
    const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    expect(icons.length).toBeGreaterThan(20);
    expect(icons.filter((icon) => meets(icon, HERO_HEADING) || meets(icon, HERO_PHOTO))).toEqual([]);
    // Without the heading and the photo there, the same field would have drawn icons on both.
    expect(icons.some((icon) => icon.top < HERO_HEADING.top - 40 && icon.left < HERO_HEADING.right)).toBe(true);
  });
});
