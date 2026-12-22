import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import './website.css';
import { websiteApi, writtenPage } from './api/publicPageApi';
import { Website } from './pages/GymPublicPage';
import { websiteAt, writeDaysIn } from './pages/gymPublicView';
import { joinPressed, onceLoaded, withoutPlace } from './pages/websiteDrawn';

// A business's website on its own address (ROADMAP Stage 2 item 29, Q6): `kwazo.fyi/{slug}`, with `?embed=1` for the form
// alone in the business's own website. Its own small bundle (`gym.html`), never the console's. On that address the page,
// its photos and its form are all asked of the same address; Vite's own server on a laptop asks the api's. The page's data
// comes inside it, and the page itself already drawn (Q14-a), so the name, the prices and Join are on the screen before this
// runs: it takes over what is there, and opens the form of a membership whose Join was pressed meanwhile.

const { slug, embedded } = websiteAt(window.location);
const api = websiteApi(import.meta.env.DEV ? undefined : '');

const root = document.getElementById('root');
const written = writtenPage(slug);
const pressed = joinPressed(window.location.hash);
onceLoaded(() => {
  const bare = withoutPlace(window.location.href);
  if (bare !== null) window.history.replaceState(window.history.state, '', bare);
});

const website = (
  <StrictMode>
    <Website slug={slug} embedded={embedded} api={api} written={written} pressed={pressed} />
  </StrictMode>
);
// Drawn by the server, for this very address: taken over as it stands. Else drawn here, as before.
if (written !== null && written.drawn !== null && written.drawn.embedded === embedded && root.firstElementChild !== null) {
  writeDaysIn(written.drawn.locale);
  hydrateRoot(root, website);
} else createRoot(root).render(website);
