import {copyFileSync,cpSync,existsSync,renameSync} from 'node:fs';
renameSync('dist/start.html','dist/index.html');
for (const name of ['manifest.webmanifest','sw.js','icon-192.png','icon-512.png','icon-maskable.png']) {
  const source = existsSync(`public/${name}`) ? `public/${name}` : name;
  if(existsSync(source))copyFileSync(source,`dist/${name}`);
}

if(existsSync('public'))cpSync('public','dist',{recursive:true});
