import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './website.css';
import { websiteApi } from './api/publicPageApi';
import { Website } from './pages/GymPublicPage';
import { websiteAt } from './pages/gymPublicView';

// A business's website on its own address (ROADMAP Stage 2 item 29, Q6): `kwazo.fyi/{slug}`, with `?embed=1` for the form
// alone in the business's own website. Its own small bundle (`gym.html`), never the console's. On that address the page,
// its photos and its form are all asked of the same address; Vite's own server on a laptop asks the api's.

const { slug, embedded } = websiteAt(window.location);
const api = websiteApi(import.meta.env.DEV ? undefined : '');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Website slug={slug} embedded={embedded} api={api} />
  </StrictMode>,
);
