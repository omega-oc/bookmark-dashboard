import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
for (const file of ['index.html', 'style.css', 'orbit.js', 'app.js', 'history.js', 'features.js', 'sync.js', 'collection.js', 'manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png']) {
  copyFileSync(file, 'dist/' + file);
}
