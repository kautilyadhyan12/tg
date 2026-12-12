// The console's Content Security Policy (ROADMAP 18d-ii): only our own scripts and the named
// companies' may run, Square's card boxes and its card address are allowed, and nothing that
// would let an injected script run is.
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, isWebsitePage, websitePageContentSecurityPolicy } from './contentSecurityPolicy';

const directivesOf = (policy) => Object.fromEntries(policy.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

describe('the console policy, as built', () => {
  const built = directivesOf(contentSecurityPolicy({ apiAddresses: ['https://api.kwazo.example/v1', undefined, '', 'not an address'] }));

  // The camera's pose files on jsDelivr and Google's storage, and the run pages' address search, went
  // with the member pages (ROADMAP Stage 4 item 29). A picture or a clip may still come from any https
  // address (img-src, media-src), which runs nothing; everything that can run, style or send may not.
  it('lets no public file host or address search give a script, style, font, frame or worker, or be fetched', () => {
    const hosts = ['cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'storage.googleapis.com', 'nominatim.openstreetmap.org', 'api.locationiq.com'];
    for (const directive of ['default-src', 'script-src', 'style-src', 'font-src', 'connect-src', 'frame-src', 'worker-src']) {
      const values = built[directive];
      expect(values, directive).toBeDefined();
      // A bare scheme lets in every host, the ones above included.
      expect(values.filter((v) => ['https:', 'http:', '*'].includes(v)), `${directive} allows every address`).toEqual([]);
      for (const host of hosts) expect(values.filter((v) => v.includes(host)), `${directive} ${host}`).toEqual([]);
    }
  });

  it('runs no script written into the page, and no evaluated code, WebAssembly included', () => {
    expect(built['script-src']).not.toContain("'unsafe-inline'");
    expect(built['script-src']).not.toContain("'unsafe-eval'");
    expect(built['script-src']).not.toContain("'wasm-unsafe-eval'");
    for (const values of Object.values(built)) expect(values).not.toContain('*');
    expect(built['object-src']).toEqual(["'none'"]);
    expect(built['base-uri']).toEqual(["'self'"]);
  });

  it("allows Square's card boxes as Square's own page lists them, for its test area and live", () => {
    for (const host of ['https://web.squarecdn.com', 'https://sandbox.web.squarecdn.com']) {
      expect(built['script-src']).toContain(host);
      expect(built['frame-src']).toContain(host);
      expect(built['connect-src']).toContain(host);
      expect(built['style-src']).toContain(host);
    }
    for (const host of ['https://pci-connect.squareup.com', 'https://pci-connect.squareupsandbox.com', 'https://o160250.ingest.sentry.io']) expect(built['connect-src']).toContain(host);
    for (const host of ['https://square-fonts-production-f.squarecdn.com', 'https://d1g145x70srn7h.cloudfront.net', 'https://cash-f.squarecdn.com']) expect(built['font-src']).toContain(host);
  });

  it("allows the gym's plan checkout and the robot check, and the api by its origin alone", () => {
    expect(built['script-src']).toEqual(expect.arrayContaining(['https://cdn.paddle.com', 'https://checkout.razorpay.com', 'https://challenges.cloudflare.com']));
    expect(built['frame-src']).toEqual(expect.arrayContaining(['https://*.paddle.com', 'https://*.razorpay.com', 'https://challenges.cloudflare.com']));
    expect(built['connect-src']).toContain('https://api.kwazo.example');
    expect(built['connect-src'].filter((v) => v.includes('not an address') || v === 'undefined')).toEqual([]);
    expect(built['connect-src']).not.toContain('ws:');
  });

  it("Vite's development server adds only its own written-in script and its reload socket", () => {
    const dev = directivesOf(contentSecurityPolicy({ apiAddresses: ['http://127.0.0.4:3004'], dev: true }));
    expect(dev['script-src']).toContain("'unsafe-inline'");
    expect(dev['connect-src']).toEqual(expect.arrayContaining(['http://127.0.0.4:3004', 'ws:', 'wss:']));
    expect(dev['script-src']).not.toContain("'unsafe-eval'");
  });
});

describe("a business's website's own policy (Q6)", () => {
  const built = directivesOf(websitePageContentSecurityPolicy({ apiAddresses: ['https://api.kwazo.example/v1'] }));

  it('runs only its own script and the robot check, and takes no payment company or written-in script', () => {
    expect(built['script-src']).toEqual(["'self'", 'https://challenges.cloudflare.com']);
    expect(built['frame-src']).toEqual(['https://challenges.cloudflare.com']);
    for (const values of Object.values(built)) {
      expect(values.filter((v) => /square|paddle|razorpay/.test(v))).toEqual([]);
      expect(values).not.toContain("'unsafe-eval'");
      expect(values).not.toContain('*');
      expect(values).not.toContain('https:');
    }
    expect(built['object-src']).toEqual(["'none'"]);
    expect(built['worker-src']).toEqual(["'none'"]);
    // Its pictures and its form on its own address alone, built: never the api's (getkwazo.com); Vite's own server adds it.
    expect(built['connect-src']).toEqual(["'self'", 'https://challenges.cloudflare.com']);
    expect(built['img-src']).toEqual(["'self'", 'data:']);
    const dev = directivesOf(websitePageContentSecurityPolicy({ apiAddresses: ['http://localhost:3000'], dev: true }));
    expect(dev['connect-src']).toContain('http://localhost:3000');
  });

  it('is the one written into gym.html, and only there', () => {
    expect(isWebsitePage({ filename: 'C:\\app\\gym.html' })).toBe(true);
    expect(isWebsitePage({ filename: '/app/index.html' })).toBe(false);
    expect(isWebsitePage({ path: '/gym.html' })).toBe(true);
  });
});
