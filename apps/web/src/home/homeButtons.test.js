// @vitest-environment jsdom
// THE FRONT PAGE'S BUTTONS (ROADMAP Stage 4 item 12c). Every button the page has, pressed in the page itself:
// the menu, the console example's tabs, the member pass that turns over and the meal scan. The icons behind
// each section are drawn, each pointing at a drawing the page holds. The device here asks for less motion
// (every media query is false), and the page stays still.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

// jsdom's own URL is not one Node's file reader takes: the path is worked out from this file's.
const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../home.html'), 'utf8');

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
  // What the borders need to ripple, so that only the wish for less motion keeps them still.
  window.SVGElement.prototype.getTotalLength = () => 1440;
  window.SVGElement.prototype.getPointAtLength = (length) => ({ x: length, y: 40 });
  globalThis.SVGGeometryElement = window.SVGGeometryElement = class extends window.SVGElement {};
  // Two parts far down the page, which would wait hidden for the visitor if anything moved.
  for (const part of document.querySelectorAll('.run-copy, .footer-cta')) part.getBoundingClientRect = () => ({ top: 5000, bottom: 5400, left: 0, right: 600, width: 600, height: 400 });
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

    for (const [name, title] of [['Members & staff', 'Members & staff'], ['Memberships', 'Memberships'], ['Sell', 'Sell'], ['Payments', 'Payments'], ['Personal training', 'Personal training']]) {
      press(tab(name));
      expect($('#console-list-title').textContent, name).toBe(title);
      expect(rows(), name).toHaveLength(3);
    }
    press(tab('Payments'));
    expect(rows()).toEqual(['Taylor L.Paid', 'Casey N.Card declined', 'Jamie P.Paid']);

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

  it('shows what the scan found on the meal from the start, and hides and shows it again (Kd, 2026-12-08)', () => {
    const scan = $('.scan-button');
    expect(scan.hidden).toBe(false);
    expect($('#meal-overlay').hidden).toBe(false);
    expect(scan.getAttribute('aria-expanded')).toBe('true');
    expect(scan.textContent.trim()).toBe('Hide scan overlay');
    press(scan);
    expect($('#meal-overlay').hidden).toBe(true);
    expect(scan.getAttribute('aria-expanded')).toBe('false');
    expect(scan.textContent.trim()).toBe('Show scan overlay');
    press(scan);
    expect($('#meal-overlay').hidden).toBe(false);
    expect(scan.textContent.trim()).toBe('Hide scan overlay');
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
});

describe('a device that asks for less motion', () => {
  it('keeps the page still while it is read: the borders keep their curve, nothing waits hidden, no card or icon shifts, the numbers stay, and the bar never steps away', async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (const y of [0, 900, 1600, 2400, 3200, 2000]) {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      window.dispatchEvent(new Event('scroll'));
      await frame();
      await frame();
      expect($('.site-header').classList.contains('is-hidden'), String(y)).toBe(false);
    }
    expect(document.querySelectorAll('.scene-seam')).toHaveLength(8);
    expect(document.querySelectorAll('.scene-seam.is-live')).toHaveLength(0);
    const designed = new DOMParser().parseFromString(page, 'text/html');
    const edges = (root) => [...root.querySelectorAll('.scene-seam svg path')].map((p) => p.getAttribute('d'));
    expect(edges(document)).toEqual(edges(designed));
    expect(document.querySelectorAll('.will-reveal, .is-in')).toHaveLength(0);
    const shifting = document.querySelectorAll('.scene-layer, .console, .studio-pass, .form-preview, .meal-receipt, .solo-goal, .run-preview, .pass-phone');
    expect(shifting.length).toBeGreaterThan(9);
    for (const part of shifting) expect(part.style.getPropertyValue('--py'), part.className).toBe('');
    expect($('.metric strong').textContent).toBe('128');
  });
});
