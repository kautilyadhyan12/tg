// A business's website's own stylesheet (ROADMAP Stage 2 item 29, Q6): the console's Tailwind look, built only from the files
// the website draws with, so a visitor never downloads the console's styles. `src/website.css` names this file. A file missing here loses its styles on the
// real page only: `src/websiteStylesheet.test.js` holds the list to what the website is made of.
import base from './tailwind.config.js';

/** @type {import('tailwindcss').Config} */
export default {
  ...base,
  content: [
    './gym.html',
    './src/websiteMain.jsx',
    './src/pages/GymPublicPage.jsx',
    './src/pages/WebsitePayOnline.jsx',
    './src/pages/WebsiteReport.jsx',
    './src/pages/PageLinkIcon.jsx',
    './src/pages/gymPublicView.js',
    './src/pages/gymPageLooks.js',
    './src/pages/pageForm.jsx',
    './src/pages/pageFormLook.js',
    './src/pages/websiteCanvas.jsx',
    './src/pages/websiteComic.jsx',
    './src/pages/websiteCutouts.jsx',
    './src/pages/websiteDots.jsx',
    './src/pages/websiteDrive.jsx',
    './src/pages/websiteFlyover.jsx',
    './src/pages/websiteGallery.jsx',
    './src/pages/websiteJump.jsx',
    './src/pages/websiteLiquid.jsx',
    './src/pages/websitePull.jsx',
    './src/pages/websiteShowroom.jsx',
    './src/pages/websiteStage.jsx',
    './src/pages/websiteTop.jsx',
    './src/pages/websiteWorld.jsx',
    './src/pages/websiteWorldRun.js',
    './src/pages/websiteWorldStill.jsx',
    './src/pages/websiteXray.jsx',
    './src/components/common/PhotoViewer.jsx',
  ],
};
