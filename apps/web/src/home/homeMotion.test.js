// @vitest-environment jsdom
// THE FRONT PAGE'S MOTION (ROADMAP Stage 4 item 12c). The worst thing it could do: leave a word or a button hidden, or
// end a number on something the design does not say. The page runs here as on a screen that allows motion, with every
// part laid out below the first screen, and each check is made once those parts have been reached.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../home.html'), 'utf8');
const designed = new DOMParser().parseFromString(page, 'text/html');
const watchers = [];

beforeAll(async () => {
  vi.useFakeTimers();
  document.documentElement.innerHTML = page.replace(/^<!doctype html>\s*<html[^>]*>/i, '').replace(/<\/html>\s*$/, '');
  globalThis.matchMedia = window.matchMedia = (query) => ({ media: query, matches: query === '(prefers-reduced-motion: no-preference)', addEventListener() {}, removeEventListener() {} });
  globalThis.ResizeObserver = window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(element) { this.callback([{ target: element, contentRect: { width: 1366, height: 700 } }]); }
    disconnect() {}
  };
  globalThis.IntersectionObserver = window.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; this.targets = new Set(); watchers.push(this); }
    observe(target) { this.targets.add(target); }
    unobserve(target) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); }
  };
  globalThis.requestAnimationFrame = window.requestAnimationFrame = (step) => setTimeout(() => step(Date.now()), 16);
  // Every part lies far down the page, below the first screen.
  window.Element.prototype.getBoundingClientRect = () => ({ top: 5000, bottom: 5600, left: 0, right: 1366, width: 1366, height: 600, x: 0, y: 5000 });
  await import('./home.js');
});
afterAll(() => vi.useRealTimers());

// The visitor scrolls through the page: every watched part comes into view.
const reachEverything = () => {
  for (const watcher of watchers) watcher.callback([...watcher.targets].map((target) => ({ target, isIntersecting: true })));
};
const $ = (selector) => document.querySelector(selector);
const number = (selector) => $(selector).firstChild.data;
const press = (element) => element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const tab = (name) => [...document.querySelectorAll('.console-tabs button')].find((b) => b.textContent === name);

describe('the motion keeps every word and every number of the design', () => {
  it("keeps each heading's words, split into the lines it was written with", () => {
    const headings = (from) => [...from.querySelectorAll('main h1, main h2, .footer-cta h2')];
    const before = headings(designed);
    const after = headings(document);
    expect(after.length).toBeGreaterThan(7);
    expect(after.map((h) => h.textContent)).toEqual(before.map((h) => h.textContent));
    for (const [i, heading] of after.entries()) {
      expect(heading.querySelectorAll(':scope > .ln'), heading.textContent).toHaveLength(before[i].querySelectorAll('br').length + 1);
    }
  });

  it('marks every part below the first screen to wait, and shows every one of them once it is reached', () => {
    const waiting = document.querySelectorAll('.will-reveal');
    expect(waiting.length).toBeGreaterThan(20);
    expect(document.querySelectorAll('.is-in')).toHaveLength(0);
    reachEverything();
    expect(document.querySelectorAll('.will-reveal:not(.is-in)')).toHaveLength(0);
  });

  it("counts each example number up from 0 and ends it on the design's own", () => {
    expect(number('.metric strong')).toBe('0');
    vi.advanceTimersByTime(1500);
    const halfway = Number(number('.metric strong'));
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(128);
    vi.advanceTimersByTime(6000);
    expect(number('.metric strong')).toBe('128');
    expect([...document.querySelectorAll('.meal-metrics strong')].map((s) => s.firstChild.data)).toEqual(['520', '32 g']);
    expect(number('.run-data div:first-child strong')).toBe('5.20 ');
    expect(number('.run-data div:last-child strong')).toBe('5:24 ');
  });

  it('counts the week again when Attendance is chosen again, and still ends on 128 however fast the tabs are pressed', () => {
    press(tab('At risk'));
    press(tab('Attendance'));
    expect(number('.metric strong')).toBe('0');
    vi.advanceTimersByTime(400);
    press(tab('Sell'));
    press(tab('Attendance'));
    vi.advanceTimersByTime(4000);
    expect(number('.metric strong')).toBe('128');
  });

  it('brings each icon in after its own wait, so they arrive as a wave', () => {
    const waits = [...document.querySelectorAll('.scene-object')].map((icon) => parseInt(icon.style.getPropertyValue('--d'), 10));
    expect(waits.length).toBeGreaterThan(100);
    expect(waits.every((wait) => wait >= 200 && wait <= 1300)).toBe(true);
    expect(new Set(waits).size).toBeGreaterThan(20);
  });

  it('keeps Sign in and Start free trial in reach: the bar steps away only while reading down, and is back on the way up, with the menu open, or when a key reaches it', () => {
    const header = $('.site-header');
    const hidden = () => header.classList.contains('is-hidden');
    const scrollTo = (y) => {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      window.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(20);
    };
    scrollTo(0);
    expect(header.classList.contains('is-scrolled')).toBe(false);
    scrollTo(900);
    expect(header.classList.contains('is-scrolled')).toBe(true);
    expect(hidden()).toBe(true);
    scrollTo(850);
    expect(hidden()).toBe(false);
    scrollTo(1400);
    expect(hidden()).toBe(true);
    $('.nav-action').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(hidden()).toBe(false);
    press($('.menu-toggle'));
    scrollTo(2600);
    expect(hidden()).toBe(false);
    press($('.menu-toggle'));
    scrollTo(3400);
    expect(hidden()).toBe(true);
    scrollTo(200);
    expect(hidden()).toBe(false);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });
});
