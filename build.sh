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
# birds demo page
npx esbuild src/birds-entry.js --bundle --minify --format=iife --target=es2019 --outfile=dist/birds.js --log-level=warning
python3 - <<'PY'
import re
t = open('template.html', encoding='utf-8').read()
b = open('dist/birds.js', encoding='utf-8').read().replace('</script', '<\\/script')
t = re.sub(r'<title>.*?</title>', '<title>Остров на реке — демо птиц</title>', t, count=1)
t = re.sub(r'<link rel="manifest"[^>]*>', '', t)
open('birds-demo.html', 'w', encoding='utf-8').write(t.replace('/*BUNDLE*/', b))
PY
rm -f dist/birds.js
ls -l birds-demo.html
python3 gen_pwa.py
ls -l index.html
