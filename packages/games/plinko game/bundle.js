const fs = require('fs');
const path = require('path');

const baseDir = __dirname;
const indexHtml = fs.readFileSync(path.join(baseDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(baseDir, 'css', 'style.css'), 'utf8');
const configJs = fs.readFileSync(path.join(baseDir, 'js', 'config.js'), 'utf8');
const audioJs = fs.readFileSync(path.join(baseDir, 'js', 'audio.js'), 'utf8');
const physicsJs = fs.readFileSync(path.join(baseDir, 'js', 'physics.js'), 'utf8');
const sdkJs = fs.readFileSync(path.join(baseDir, 'js', 'sdk.js'), 'utf8');
const gameJs = fs.readFileSync(path.join(baseDir, 'js', 'game.js'), 'utf8');

// Replace CSS link with inline <style>
let standalone = indexHtml.replace(
  '<link rel="stylesheet" href="css/style.css">',
  `<style>\n${css}\n</style>`
);

// Replace JS script tags with inline <script>
const scriptsBundle = [
  '<script>',
  `/* PLINKO CONFIG */\n${configJs}`,
  `/* PLINKO AUDIO */\n${audioJs}`,
  `/* PLINKO PHYSICS */\n${physicsJs}`,
  `/* PLINKO BRIDGE SDK */\n${sdkJs}`,
  `/* PLINKO GAME CONTROLLER */\n${gameJs}`,
  '</script>'
].join('\n\n');

standalone = standalone.replace(
  /<script src="js\/config\.js"><\/script>[\s\S]*?<script src="js\/game\.js"><\/script>/,
  scriptsBundle
);

fs.writeFileSync(path.join(baseDir, 'plinko-html5.html'), standalone, 'utf8');
console.log('plinko-html5.html generated successfully! File size:', fs.statSync(path.join(baseDir, 'plinko-html5.html')).size, 'bytes');
