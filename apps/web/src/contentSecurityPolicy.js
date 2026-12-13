// THE CONSOLE'S CONTENT SECURITY POLICY (ROADMAP 18d-ii): which scripts, frames and addresses the
// browser lets the app use. Square requires one for its card boxes (developer.squareup.com,
// "Web Payments SDK" and "Content Security Policy", read 2026-10-20), and it is what stops a
// changed copy of our page from running a script that draws a fake card box: only our own
// scripts and those of the companies named here may run. Written into the page as it is built
// (`vite.config.js`), so it travels with the console to whatever host serves it.
//
// Each outside address is here for one thing the app does:
//   Square: its card boxes, their scripts, styles, fonts and the address they send the card to.
//   Paddle and Razorpay: the checkout a gym pays its plan through (their own domains: neither
//     publishes a fixed list of hosts; to be narrowed once their checkouts are opened with keys).
//   Cloudflare: the robot check at sign-up and sign-in (developers.cloudflare.com, "Turnstile
//     Content Security Policy").
// No public file host may give the page a script, a style, a font, a frame or a worker, or be fetched,
// and no code is evaluated: the camera's pose files and the run pages' address search went with the
// member pages (ROADMAP Stage 4 item 29). A picture or a clip may come from any https address.

const SQUARE = ['https://web.squarecdn.com', 'https://sandbox.web.squarecdn.com'];
const SQUARE_CONNECT = ['https://pci-connect.squareup.com', 'https://pci-connect.squareupsandbox.com', 'https://o160250.ingest.sentry.io'];
// Square's list, and the fonts its card boxes were seen loading (`cash-f`, measured 2026-10-20).
const SQUARE_FONTS = ['https://square-fonts-production-f.squarecdn.com', 'https://d1g145x70srn7h.cloudfront.net', 'https://cash-f.squarecdn.com'];
const PADDLE = ['https://cdn.paddle.com', 'https://*.paddle.com'];
const RAZORPAY = ['https://checkout.razorpay.com', 'https://*.razorpay.com'];
const CLOUDFLARE = ['https://challenges.cloudflare.com'];

/** The origin of an address the app talks to, or null when there is none or it is not one. */
function originOf(address) {
  if (typeof address !== 'string' || address.trim() === '') return null;
  try {
    const url = new URL(address);
    return url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'wss:' || url.protocol === 'ws:' ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * The policy, as one string. `apiAddresses`: the api and the other servers the build talks to
 * (`VITE_API_URL` and the rest). `dev`: Vite's own development server, whose page carries one
 * script written into it and reloads over a websocket; never in a build.
 */
export function contentSecurityPolicy({ apiAddresses = [], dev = false } = {}) {
  const apis = [...new Set(apiAddresses.map(originOf).filter((o) => o !== null))];
  const webApis = apis.filter((o) => o.startsWith('http'));
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...(dev ? ["'unsafe-inline'"] : []), ...SQUARE, ...PADDLE, ...RAZORPAY, ...CLOUDFLARE],
    // The screens set colours on elements, and the companies' boxes bring their own styles and
    // fonts (Paddle's and Razorpay's checkouts are not proved on this laptop, which holds no keys
    // of theirs: their own domains are allowed).
    'style-src': ["'self'", "'unsafe-inline'", ...SQUARE, ...PADDLE, ...RAZORPAY],
    'font-src': ["'self'", 'data:', ...SQUARE_FONTS, ...PADDLE, ...RAZORPAY],
    // Pictures come from the api, from photos taken in the browser, and from outside pages a
    // gym links (a product's picture); a picture cannot run code.
    'img-src': ["'self'", 'data:', 'blob:', 'https:', ...webApis],
    'media-src': ["'self'", 'blob:', 'https:', ...webApis],
    'connect-src': ["'self'", ...apis, ...SQUARE, ...SQUARE_CONNECT, ...PADDLE, ...RAZORPAY, ...CLOUDFLARE, ...(dev ? ['ws:', 'wss:'] : [])],
    'frame-src': [...SQUARE, ...PADDLE, ...RAZORPAY, ...CLOUDFLARE],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values)].join(' ')}`)
    .join('; ');
}

/**
 * THE FRONT PAGE'S POLICY (ROADMAP Stage 4 item 12a): stricter than the console's, because the page
 * needs nothing from anybody. It talks to no api, takes no payment and shows no outside picture: only
 * its own script, stylesheet, pictures, clips and fonts, all from this site. Not even a style written
 * into the page (every style is in its stylesheet; its script moves things through the style object,
 * which a policy does not govern). `dev`: Vite's development server writes one script and its styles
 * into the page and reloads over a websocket; never in a build.
 */
export function frontPageContentSecurityPolicy({ dev = false } = {}) {
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...(dev ? ["'unsafe-inline'"] : [])],
    'style-src': ["'self'", ...(dev ? ["'unsafe-inline'"] : [])],
    // The build writes its smallest pictures (the clips' masks) into the stylesheet as data.
    'img-src': ["'self'", 'data:'],
    'media-src': ["'self'"],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...(dev ? ['ws:', 'wss:'] : [])],
    'frame-src': ["'none'"],
    'worker-src': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

/**
 * A BUSINESS'S WEBSITE'S POLICY (ROADMAP Stage 2 item 29, Q6): its own page (`gym.html`) on its own address. It runs only its
 * own script and Cloudflare's robot check (its form's), reads the page, its photos and sends its form to its own address alone
 * (the api's only on Vite's own server), takes no payment and frames nothing but the robot check. The looks set colours on elements, so a
 * style may be written on one. A business's words are only ever text: no script of theirs can run.
 */
export function websitePageContentSecurityPolicy({ apiAddresses = [], dev = false } = {}) {
  // Built, the page asks only its own address; Vite's own server on a laptop serves it from another, so the api's is let in there.
  const webApis = dev ? [...new Set(apiAddresses.map(originOf).filter((o) => o !== null && o.startsWith('http')))] : [];
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...(dev ? ["'unsafe-inline'"] : []), ...CLOUDFLARE],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', ...webApis],
    'media-src': ["'none'"],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...webApis, ...CLOUDFLARE, ...(dev ? ['ws:', 'wss:'] : [])],
    'frame-src': [...CLOUDFLARE],
    'worker-src': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values)].join(' ')}`)
    .join('; ');
}

/** Whether the page being built is a business's website (`gym.html`). */
export function isWebsitePage(ctx) {
  const name = (ctx && (ctx.filename || ctx.path)) || '';
  return /(^|[\\/])gym\.html$/.test(name);
}

/** Whether the page being built is the front page (`home.html`) rather than the console's. */
export function isFrontPage(ctx) {
  const name = (ctx && (ctx.filename || ctx.path)) || '';
  return /(^|[\\/])home\.html$/.test(name);
}

/** Vite's part: the policy written into the page's head, first, for the build and for Vite's
 *  own development server alike; the front page gets its own. */
export function contentSecurityPolicyPlugin(env) {
  const apiAddresses = [env.VITE_API_URL, env.VITE_AUTH_API_URL, env.VITE_WS_URL];
  let dev = false;
  return {
    name: 'content-security-policy',
    configResolved(config) {
      dev = config.command === 'serve';
    },
    transformIndexHtml(_html, ctx) {
      const content = isFrontPage(ctx)
        ? frontPageContentSecurityPolicy({ dev })
        : isWebsitePage(ctx)
          ? websitePageContentSecurityPolicy({ apiAddresses, dev })
          : contentSecurityPolicy({ apiAddresses, dev });
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}
