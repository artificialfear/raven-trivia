"""Build index.html: inlines the libraries, src/*.js and the built-in sets (sets/*.txt) into one file.
Edit src/ and sets/, then run:  python3 build.py   (never hand-edit index.html)"""
import re, os, sys, json, glob, hashlib
os.chdir(os.path.dirname(os.path.abspath(__file__)))
VERSION = open('VERSION').read().strip()
s = open('src/index.src.html', encoding='utf-8').read()
sets = {}
for f in sorted(glob.glob('sets/*.txt')):
    t = open(f, encoding='utf-8').read(); m = re.search(r'^# Set:\s*(.+)$', t, re.M)
    sets[(m.group(1) if m else os.path.splitext(os.path.basename(f))[0]).strip()] = t
s = s.replace('__BUILTIN_SETS__', json.dumps(sets, ensure_ascii=False).replace('</', '<\\/'))
# sound files keep their names when replaced, so tag each with a content hash: browsers fetch the new one
sver = {os.path.splitext(os.path.basename(p))[0]: hashlib.md5(open(p, 'rb').read()).hexdigest()[:8] for p in sorted(glob.glob('sounds/*.mp3') + glob.glob('sounds/*.wav'))}
# fonts are inlined (no Google Fonts request), so the board looks the same on any network
import base64
FONTS = [('Oswald', 500, 'oswald-latin-500-normal'), ('Oswald', 700, 'oswald-latin-700-normal'),
         ('Atkinson Hyperlegible', 400, 'atkinson-hyperlegible-latin-400-normal'), ('Atkinson Hyperlegible', 700, 'atkinson-hyperlegible-latin-700-normal')]
fcss = ''.join("@font-face{font-family:'%s';font-style:normal;font-weight:%d;font-display:swap;src:url(data:font/woff2;base64,%s) format('woff2')}\n" % (fam, w, base64.b64encode(open('fonts/%s.woff2' % f, 'rb').read()).decode()) for fam, w, f in FONTS)
s = s.replace('__FONT_CSS__', fcss)
s = s.replace('__SOUND_VER__', json.dumps(sver)).replace('__VERSION__', VERSION)
def inline(m):
    js = open(m.group(1), encoding='utf-8').read()
    if '</script' in js.lower(): sys.exit('script contains </script: ' + m.group(1))
    return '<script>\n' + js + '\n</script>'
s = re.sub(r'<!--INLINE:([\w/.\-]+)-->', inline, s)
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else '.'
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(s)
print(len(s)//1024, 'KB', 'v' + VERSION, len(sets), 'built-in sets')
