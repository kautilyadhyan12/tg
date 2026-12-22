import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { writtenWebsitePageSchema } from '@app/shared';
import { websiteApi } from './api/publicPageApi';
import { Website } from './pages/GymPublicPage';
import { lookOf } from './pages/gymPageLooks';
import WebsiteLettering from './WebsiteLettering';

// A business's website drawn by the server, before it is sent (ROADMAP Stage 2 item 29, Q14-a; spec Part 3 §16.11): the very
// component the visitor's browser draws it with, so the two can never show a different price. The website's build makes this
// one file of its own (`vite.config.js`), named in the built page, and the api runs it (`gymPage/websiteDrawing.ts`). It is
// given what visitors may see and nothing else, and asks nobody for anything.

const api = websiteApi('');

/** The page as HTML. `written`: `{ slug, page, drawn }`, exactly what the page carries for the browser to read, and read here
 *  the same way: one the browser would not accept throws, and the page is sent undrawn. */
export function drawWebsite(written) {
  const { slug, page, drawn } = writtenWebsitePageSchema.required({ drawn: true }).parse(written);
  return renderToString(
    <StrictMode>
      <WebsiteLettering look={lookOf(page).look} />
      <Website slug={slug} embedded={drawn.embedded} api={api} written={{ page, drawn }} />
    </StrictMode>,
  );
}
