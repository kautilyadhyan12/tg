// What the build adds to a business's website (`websiteBuild.js`, Q14-a): its styles inside the page, and the file the api
// draws it with, named. A build that lost either would still open for a visitor, slowly or with no look, so it stops here.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAWN_MARK, withDrawing, withStylesInside } from '../websiteBuild.js';

// As Vite writes it.
const BUILT = `<head>
    <title>Business website</title>
    <script type="module" crossorigin src="/assets/gym-abc.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/hours-abc.js">
    <link rel="stylesheet" crossorigin href="/assets/one-abc.css">
    <link rel="stylesheet" crossorigin href="/assets/two-abc.css">
  </head>
  <body><div id="root">${DRAWN_MARK}</div></body>`;
const files = { '/assets/one-abc.css': `.a::after{content:"$& $'"}`, '/assets/two-abc.css': '.a{color:red}' };
const read = (href) => Promise.resolve(files[href]);

describe('the website’s built page', () => {
  it('holds its styles, in the order the browser would have read them, and asks for no stylesheet', async () => {
    const page = await withStylesInside(BUILT, read);
    expect(page).toContain(`<style>.a::after{content:"$& $'"}.a{color:red}</style>\n  </head>`);
    expect(page).not.toContain('rel="stylesheet"');
    // Its scripts are as they were.
    expect(page).toContain('src="/assets/gym-abc.js"');
    expect(page).toContain('href="/assets/hours-abc.js"');
  });

  it('is refused with no stylesheet, with one that would end the page’s own, or with no place for the drawing', async () => {
    await expect(withStylesInside('<head></head>', read)).rejects.toThrow('no stylesheet');
    await expect(withStylesInside(BUILT, () => Promise.resolve('</style><script>alert(1)</script>'))).rejects.toThrow('</style');
    expect(() => withDrawing('<div id="root"></div>', 'website-draw-abc.mjs')).toThrow('lost the place');
  });

  it('names its drawing file the way the api reads it', () => {
    const page = withDrawing(BUILT, 'website-draw-0123456789abcdef.mjs');
    const api = readFileSync(new URL('../../api/src/modules/orgs/gymPage/websiteDrawing.ts', import.meta.url), 'utf8');
    const place = new RegExp(/const PLACE = \/(.+)\/;/.exec(api)[1]);
    expect(place.exec(page)[1]).toBe('website-draw-0123456789abcdef.mjs');
    expect(place.test(BUILT)).toBe(false);
  });
});
