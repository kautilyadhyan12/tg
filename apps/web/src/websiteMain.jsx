import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './website.css';
import { websiteApi, writtenPage } from './api/publicPageApi';
import { Website } from './pages/GymPublicPage';
import { websiteAt } from './pages/gymPublicView';

// A business's website on its own address (ROADMAP Stage 2 item 29, Q6): `kwazo.fyi/{slug}`, with `?embed=1` for the form
// alone in the business's own website. Its own small bundle (`gym.html`), never the console's. On that address the page,
// its photos and its form are all asked of the same address; Vite's own server on a laptop asks the api's. The page's data
// comes inside it (Q14-a), so the name, the prices and Join show with no second trip.

const { slug, embedded } = websiteAt(window.location);
const api = websiteApi(import.meta.env.DEV ? undefined : '');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Website slug={slug} embedded={embedded} api={api} written={writtenPage(slug)} />
  </StrictMode>,
);
