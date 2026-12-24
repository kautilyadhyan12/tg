import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { build, defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { contentSecurityPolicyPlugin } from './src/contentSecurityPolicy.js'
import { picturesAsFiles, websiteBuildPlugin } from './websiteBuild.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // The addresses the build talks to (`.env` and the shell's VITE_ ones), for the page's policy.
  // Last, a business's website, a build of its own (Q14-a, `websiteBuild.js`).
  plugins: [
    react(),
    contentSecurityPolicyPlugin(loadEnv(mode, process.cwd(), 'VITE_')),
    websiteBuildPlugin({ build, plugins: () => [react(), contentSecurityPolicyPlugin(loadEnv(mode, process.cwd(), 'VITE_'))] }),
  ],
  // Two pages here: the console and the pages it keeps (`index.html`, every address but one), and the front page
  // (`home.html`, ROADMAP Stage 4 item 12a), which the server shows at the site's own address alone
  // (`infra/Caddyfile.selfhost`). The third, a business's website on its own address (`gym.html`, Q6), which the api writes
  // before it is sent, is built after them by itself (above). In development they are at /home.html and /gym.html.
  build: {
    assetsInlineLimit: picturesAsFiles,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        home: fileURLToPath(new URL('./home.html', import.meta.url)),
      },
    },
  },
}))
