import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
for (const file of ['index.html', 'style.css', 'hills.svg', 'app.js', 'history.js']) {
  copyFileSync(file, 'dist/' + file);
}
