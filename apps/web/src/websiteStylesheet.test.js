// A business's website has a stylesheet of its own, built from the files `tailwind.website.config.js` names and no others: a
// file the website draws with that is not named there loses its styles on the real page and nowhere else, so no other test sees
// it (Q13-b: the contact form's boxes had been bare since the form's look got a file of its own).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, matchesGlob, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import config from '../tailwind.website.config.js';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const at = (file) => relative(WEB, file).replace(/\\/g, '/');

/** Every file of ours the website is made of: what its first file imports, and what those import. */
function drawnWith(first) {
  const seen = new Set();
  const read = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const found = ['', '.js', '.jsx', '/index.js'].map((end) => resolve(dirname(file), from + end)).find((path) => /\.jsx?$/.test(path) && existsSync(path));
      if (found) read(found);
    }
  };
  read(resolve(WEB, first));
  return [...seen].map(at).sort();
}

const files = drawnWith('src/websiteMain.jsx');
const styled = files.filter((file) => /\bclassName=|\w*[cC]lass(Name)?\s*=\s*['"`]/.test(readFileSync(resolve(WEB, file), 'utf8')));
const named = (file) => config.content.some((glob) => matchesGlob(file, glob.replace(/^\.\//, '')));

describe('the website’s own stylesheet', () => {
  it('names every file the website draws with that gives anything a style', () => {
    expect(styled).toEqual(expect.arrayContaining(['src/pages/GymPublicPage.jsx', 'src/pages/pageForm.jsx', 'src/pages/pageFormLook.js', 'src/pages/WebsitePayOnline.jsx']));
    expect(styled.filter((file) => !named(file))).toEqual([]);
  });

  it('a box to type in has its round corners, its room inside and its ring on the real page', async () => {
    const built = await postcss([tailwind({ ...config, content: config.content.map((glob) => resolve(WEB, glob).replace(/\\/g, '/')) })]).process('@tailwind utilities;', { from: undefined });
    const { inputClass } = await import('./pages/pageFormLook.js');
    const missing = inputClass.split(' ').filter((name) => !built.css.includes(`.${name.replace(/[^\w-]/g, '\\$&')}`));
    expect(missing).toEqual([]);
  });
});
