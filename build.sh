#!/usr/bin/env bash
# Сборка сцены в один файл index.html (Three.js и весь код внутри)
set -e
cd "$(dirname "$0")"
mkdir -p dist
npx esbuild src/main.js --bundle --minify --format=iife --target=es2019 --outfile=dist/bundle.js --log-level=warning
python3 - <<'PY'
t = open('template.html', encoding='utf-8').read()
b = open('dist/bundle.js', encoding='utf-8').read().replace('</script', '<\\/script')
open('index.html', 'w', encoding='utf-8').write(t.replace('/*BUNDLE*/', b))
PY
rm -f dist/bundle.js
# wind demo page: the same scene with the new wind and a panel of sliders
npx esbuild src/demo-entry.js --bundle --minify --format=iife --target=es2019 --outfile=dist/demo.js --log-level=warning
python3 - <<'PY'
t = open('template.html', encoding='utf-8').read()
b = open('dist/demo.js', encoding='utf-8').read().replace('</script', '<\\/script')
import re
t = re.sub(r'<title>.*?</title>', '<title>Остров на реке — демо ветра</title>', t, count=1)
t = re.sub(r'<link rel="manifest"[^>]*>', '', t)
open('wind-demo.html', 'w', encoding='utf-8').write(t.replace('/*BUNDLE*/', b))
PY
rm -f dist/demo.js
ls -l wind-demo.html
# flashlight demo page: a dark room on the island's shore with the game's birch, bush, reeds, grass, water and tent
npx esbuild src/flash-entry.js --bundle --minify --format=iife --target=es2019 --outfile=dist/flash.js --log-level=warning
python3 - <<'PY'
t = open('template.html', encoding='utf-8').read()
b = open('dist/flash.js', encoding='utf-8').read().replace('</script', '<\\/script')
import re
t = re.sub(r'<title>.*?</title>', '<title>Остров на реке — демо фонарика</title>', t, count=1)
t = re.sub(r'<link rel="manifest"[^>]*>', '', t)
open('flashlight-demo.html', 'w', encoding='utf-8').write(t.replace('/*BUNDLE*/', b))
PY
rm -f dist/flash.js
ls -l flashlight-demo.html
# grass demo page (17.12): the island with the new grass (clumps, seed heads, cards painted by code) and a panel
npx esbuild src/grass-entry.js --bundle --minify --format=iife --target=es2019 --outfile=dist/grass.js --log-level=warning
python3 - <<'PY'
t = open('template.html', encoding='utf-8').read()
b = open('dist/grass.js', encoding='utf-8').read().replace('</script', '<\\/script')
import re
t = re.sub(r'<title>.*?</title>', '<title>Остров на реке — демо травы a5</title>', t, count=1)
t = re.sub(r'<link rel="manifest"[^>]*>', '', t)
open('grass-demo-a5.html', 'w', encoding='utf-8').write(t.replace('/*BUNDLE*/', b))
PY
rm -f dist/grass.js
ls -l grass-demo-a5.html
# birds lab page: only the birds, orbit camera, pose gallery (own template)
npx esbuild src/birds-lab.js --bundle --minify --format=iife --target=es2019 --outfile=dist/birds.js --log-level=warning
python3 - <<'PY'
t = open('birdlab-template.html', encoding='utf-8').read()
b = open('dist/birds.js', encoding='utf-8').read().replace('</script', '<\\/script')
open('birds-demo.html', 'w', encoding='utf-8').write(t.replace('/*BUNDLE*/', b))
PY
rm -f dist/birds.js
ls -l birds-demo.html
# rucksack page: the new rucksack on its own, orbit camera
npx esbuild src/backpack-demo.js --bundle --minify --format=iife --target=es2019 --outfile=dist/pack.js --log-level=warning
python3 - <<'PY'
b = open('dist/pack.js', encoding='utf-8').read().replace('</script', '<\\/script')
html = '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Остров на реке — рюкзак</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#d9dcd6}canvas{display:block}#n{position:fixed;left:12px;top:10px;font:14px system-ui,sans-serif;color:#333}</style></head><body><div id="n">Рюкзак ~60 л. Перетаскивайте, чтобы повернуть; колесо — приблизить.</div><script>' + b + '</script></body></html>'
open('backpack-demo.html', 'w', encoding='utf-8').write(html)
PY
rm -f dist/pack.js
ls -l backpack-demo.html
# fish lab page: carp and roach models, a school in a simple pool
npx esbuild src/fish-demo.js --bundle --minify --format=iife --target=es2019 --outfile=dist/fish.js --log-level=warning
python3 - <<'PY'
b = open('dist/fish.js', encoding='utf-8').read().replace('</script', '<\\/script')
html = '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Остров на реке — рыбы</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}canvas{display:block}</style></head><body><script>' + b + '</script></body></html>'
open('fish-demo.html', 'w', encoding='utf-8').write(html)
PY
rm -f dist/fish.js
ls -l fish-demo.html
# tent and fire pit pages (0.0.72): the new models on their own, orbit camera
for pair in "tent-demo:Палатка" "firepit-demo:Кострище"; do
  n="${pair%%:*}"; t="${pair#*:}"
  npx esbuild src/$n.js --bundle --minify --format=iife --target=es2019 --outfile=dist/$n.js --log-level=warning
  python3 - "$n" "$t" <<'PY'
import sys
n, t = sys.argv[1], sys.argv[2]
b = open(f'dist/{n}.js', encoding='utf-8').read().replace('</script', '<\\/script')
html = '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Остров на реке — ' + t.lower() + '</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}canvas{display:block}#n{position:fixed;left:12px;top:10px;font:14px system-ui,sans-serif;color:#333}</style></head><body><div id="n">' + t + '. Перетаскивайте, чтобы повернуть; колесо — приблизить.</div><script>' + b + '</script></body></html>'
open(f'{n}.html', 'w', encoding='utf-8').write(html)
PY
  rm -f dist/$n.js; ls -l $n.html
done
python3 gen_pwa.py
ls -l index.html
