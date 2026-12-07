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
sver = {os.path.splitext(os.path.basename(p))[0]: hashlib.md5(open(p, 'rb').read()).hexdigest()[:8] for p in sorted(glob.glob('sounds/*.mp3'))}
s = s.replace('__SOUND_VER__', json.dumps(sver)).replace('__VERSION__', VERSION)
def inline(m):
    js = open(m.group(1), encoding='utf-8').read()
    if '</script' in js.lower(): sys.exit('script contains </script: ' + m.group(1))
    return '<script>\n' + js + '\n</script>'
s = re.sub(r'<!--INLINE:([\w/.\-]+)-->', inline, s)
open('index.html', 'w', encoding='utf-8').write(s)
print(len(s)//1024, 'KB', 'v' + VERSION, len(sets), 'built-in sets')
