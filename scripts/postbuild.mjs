// Runs automatically after `npm run build` (npm's "postbuild" lifecycle hook).
//
// Vite only builds the Minutics app (root: 'app'), and outputs it to
// app/dist/app (see vite.config.mjs). This script adds the marketing
// website — which is a single self-contained static index.html with no
// build step of its own — into the same app/dist output directory, at the
// root, so that a single "app/dist" (see vercel.json outputDirectory) can
// serve both:
//
//   app/dist/index.html   -> marketing site (minutics.com)
//   app/dist/favicon.svg  -> marketing site favicon
//   app/dist/app/...      -> the Minutics app (app.minutics.com, via
//                            middleware.js host-based rewriting)
//   app/dist/piapp/...    -> the Pi Minutics app (piapp.minutics.com, via
//                            middleware.js host-based rewriting)
//
// This is plain Node fs, so it works the same on Windows, macOS and Linux.

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

// Determine which build to process (supports "piapp" argument)
const target = process.argv[2] || "app";

function copy(src, dest) {
  if (!existsSync(src)) {
    console.warn(`[postbuild] skipping missing file: ${src}`);
    return;
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.log(`[postbuild] copied ${src} -> ${dest}`);
}

function copyDir(src, dest) {
  if (!existsSync(src)) {
    console.warn(`[postbuild] skipping missing dir: ${src}`);
    return;
  }
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    const s = join(src, entry);
    const d = join(dest, entry);
    if (statSync(s).isDirectory()) copyDir(s, d);
    else copyFileSync(s, d);
  }
  console.log(`[postbuild] copied dir ${src} -> ${dest}`);
}

if (target === "piapp") {
  // Pi app build: outputs to app/dist/piapp so middleware can rewrite piapp.minutics.com
  const outDir = join(projectRoot, 'app', 'dist');
  const piappOutDir = join(outDir, 'piapp');

  if (!existsSync(piappOutDir)) {
    throw new Error(`[postbuild] expected Pi app build output at ${piappOutDir} — did the Pi Vite build run first?`);
  }

  // Root-level app static files for the Pi app
  copy(join(projectRoot, 'piapp', 'favicon.png'), join(piappOutDir, 'favicon.png'));
  copy(join(projectRoot, 'piapp', 'robots.txt'), join(piappOutDir, 'robots.txt'));
  copy(join(projectRoot, 'piapp', 'life_hub_banner.png'), join(piappOutDir, 'life_hub_banner.png'));
  copy(join(projectRoot, 'piapp', 'validation-key.txt'), join(piappOutDir, 'validation-key.txt'));

  console.log('[postbuild] Pi app postbuild complete');
} else {
  // Normal app build
  const outDir = join(projectRoot, 'app', 'dist');
  const appOutDir = join(outDir, 'app');

  if (!existsSync(outDir)) {
    throw new Error(`[postbuild] expected build output at ${outDir} — did the Vite build run first?`);
  }

  // Android landing page (app.minutics.com) — the web frontend is no longer
  // served there; only /api/* lives on that host. It must be a SEPARATE
  // directory from /app so the Android wrapper can still bundle /app as its
  // local WebView assets.
  copy(join(projectRoot, 'landing', 'index.html'), join(outDir, 'app-landing', 'index.html'));
  copy(join(projectRoot, 'app', 'assets', 'logo.png'), join(outDir, 'app-landing', 'logo.png'));
  copy(join(projectRoot, 'landing', 'google-play-badge.png'), join(outDir, 'app-landing', 'google-play-badge.png'));

  // Marketing website (served at the output root, i.e. minutics.com)
  copy(join(projectRoot, 'index.html'), join(outDir, 'index.html'));
  copy(join(projectRoot, 'favicon.svg'), join(outDir, 'favicon.svg'));
  // Privacy policy served at https://minutics.com/privacypolicy
  copy(join(projectRoot, 'privacypolicy', 'index.html'), join(outDir, 'privacypolicy', 'index.html'));
  // Delete-account guide served at https://minutics.com/deleteaccount
  copy(join(projectRoot, 'deleteaccount', 'index.html'), join(outDir, 'deleteaccount', 'index.html'));
  // Minigame arcade served at https://minutics.com/download
  // Minigame arcade served at https://minutics.com/download (landing + games)
  copyDir(join(projectRoot, 'download'), join(outDir, 'download'));
  // Terms and Conditions served at https://minutics.com/termsandcondition
  copy(join(projectRoot, 'termsandcondition', 'index.html'), join(outDir, 'termsandcondition', 'index.html'));
  // Accessibility prominent-disclosure video for Play Console
  copy(join(projectRoot, 'video', 'accessibility-disclosure.mp4'), join(outDir, 'video', 'accessibility-disclosure.mp4'));
  // Foreground service permission demo video for Play Console
  copy(join(projectRoot, 'video', 'foreground-service.mp4'), join(outDir, 'video', 'foreground-service.mp4'));
  // Company ownership declaration PDF
  copy(join(projectRoot, 'legal', 'Minutics_Product_Ownership_Declaration_Final.pdf'), join(outDir, 'legal', 'Minutics_Product_Ownership_Declaration_Final.pdf'));
  // Self-hosted Google Fonts for the marketing site (referenced as /fonts/...)
  copyDir(join(projectRoot, 'fonts'), join(outDir, 'fonts'));
  // Real app screenshots referenced by the Screens showcase section
  copyDir(join(projectRoot, 'shots'), join(outDir, 'shots'));

  // Root-level app static files not covered by Vite's asset pipeline
  // (not referenced from app/index.html, so Vite doesn't copy them), but
  // expected by middleware.js at app.minutics.com's root path.
  copy(join(projectRoot, 'app', 'favicon.png'), join(appOutDir, 'favicon.png'));
  copy(join(projectRoot, 'app', 'robots.txt'), join(appOutDir, 'robots.txt'));
  copy(join(projectRoot, 'app', 'life_hub_banner.png'), join(appOutDir, 'life_hub_banner.png'));

  // Service workers must live at the site root (scope = /), not inside /app/.
  // (Legacy sw.js copy removed — only firebase-messaging-sw.js is registered.)
  copy(join(appOutDir, 'firebase-messaging-sw.js'), join(outDir, 'firebase-messaging-sw.js'));

  // Admin panel pages (admin.minutics.com) — static, self-contained files
  // served via middleware rewrites: /admin/panel.html + /admin/error.html.
  copyDir(join(projectRoot, 'admin'), join(outDir, 'admin'));

  console.log('[postbuild] Normal app postbuild complete');
}
