import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { build, defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { contentSecurityPolicyPlugin } from './src/contentSecurityPolicy.js'
import { websiteBuildPlugin } from './websiteBuild.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // The addresses the build talks to (`.env` and the shell's VITE_ ones), for the page's policy.
  // Last, the business websites' page gets its styles and the file the api draws it with (Q14-a).
  plugins: [react(), contentSecurityPolicyPlugin(loadEnv(mode, process.cwd(), 'VITE_')), websiteBuildPlugin({ build, plugins: () => [react()] })],
  // Three pages: the console and the pages it keeps (`index.html`, every address but one), the front page
  // (`home.html`, ROADMAP Stage 4 item 12a), which the server shows at the site's own address alone
  // (`infra/Caddyfile.selfhost`), and a business's website on its own address (`gym.html`, Q6), its own small bundle,
  // whose head the api writes before it is sent. In development they are at /home.html and /gym.html.
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        home: fileURLToPath(new URL('./home.html', import.meta.url)),
        gym: fileURLToPath(new URL('./gym.html', import.meta.url)),
      },
    },
  },
}))
