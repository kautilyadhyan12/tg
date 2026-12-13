// A business's website's own stylesheet (ROADMAP Stage 2 item 29, Q6): the console's Tailwind look, built only from the files
// the website draws with, so a visitor never downloads the console's styles. `src/website.css` names this file.
import base from './tailwind.config.js';

/** @type {import('tailwindcss').Config} */
export default {
  ...base,
  content: [
    './gym.html',
    './src/websiteMain.jsx',
    './src/pages/GymPublicPage.jsx',
    './src/pages/WebsiteReport.jsx',
    './src/pages/PageLinkIcon.jsx',
    './src/pages/gymPublicView.js',
    './src/pages/gymPageLooks.js',
    './src/components/common/PhotoViewer.jsx',
  ],
};
