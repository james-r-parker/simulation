// Serves the dashboard page on its own port and with its own dependency cache, so it never touches the app's
// (docs/designs/improvement-loop.md, Phase 3). `npm run dashboard` builds data.json first.
import { defineConfig } from 'vite';

export default defineConfig({
    cacheDir: '../../node_modules/.vite-dashboard',
    server: { port: 5174, open: false },
});
