"""Makes Raven Trivia's original sounds (all synthesized here, nothing sampled):
  sounds/think.wav   32-second loop for the final round (G major, 120 bpm, 16 bars, ticking clock)
  sounds/dd.mp3      Daily Double sting
  sounds/timeup.mp3  time's-up horn
Run:  python3 tools/make_sounds.py   (needs numpy and ffmpeg)"""
import numpy as np, subprocess, os, wave
SR = 22050
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def env(n, a=0.005, d=0.25):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)
def mallet(freq, dur, d=0.35, vol=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2*np.pi*freq*t) + 0.35*np.sin(2*np.pi*freq*4*t)*np.exp(-t/0.05) + 0.12*np.sin(2*np.pi*freq*2*t)
    return s * env(n, 0.003, d) * vol
def bell(freq, dur, vol=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2*np.pi*freq*t) + 0.5*np.sin(2*np.pi*freq*2.756*t)*np.exp(-t/0.4) + 0.25*np.sin(2*np.pi*freq*5.4*t)*np.exp(-t/0.15)
    return s * env(n, 0.004, 0.9) * vol
def bass(freq, dur, vol=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2*np.pi*freq*t) + 0.3*np.sin(2*np.pi*freq*2*t) + 0.1*np.sin(2*np.pi*freq*3*t)
    return s * env(n, 0.01, 0.5) * vol
def tick(freq, vol=1.0):
    n = int(0.03 * SR); t = np.arange(n) / SR
    return np.sin(2*np.pi*freq*t) * np.exp(-t/0.006) * vol
def add(buf, x, at):
    i = int(at * SR); j = min(len(buf), i + len(x)); buf[i:j] += x[:j-i]

# ---------- think track ----------
BPM = 120; BEAT = 60 / BPM; BAR = 4 * BEAT; BARS = 16; LEN = BARS * BAR   # 32.0 s
buf = np.zeros(int((LEN + 3) * SR))
G, Em, C, D, Bm = [55, 59, 62], [52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 50, 54]
prog = [G, G, Em, Em, C, C, D, D, G, G, Bm, Bm, C, C, D, D]
pattern = [0, 2, 3, 1, 3, 2, 1, 2]      # chord-tone indexes per eighth note (3 = root an octave up)
for b, ch in enumerate(prog):
    tones = ch + [ch[0] + 12]
    for k, idx in enumerate(pattern):
        add(buf, mallet(hz(tones[idx] + 12), 0.5, 0.22, 0.30 if k % 2 == 0 else 0.22), b*BAR + k*BEAT/2)
    add(buf, bass(hz(ch[0] - 12), BEAT*2, 0.55), b*BAR)
    add(buf, bass(hz(ch[0] - 5), BEAT*2, 0.40), b*BAR + 2*BEAT)
    for q in range(4):
        add(buf, tick(2100 if q % 2 == 0 else 1500, 0.22), b*BAR + q*BEAT)
# a bell tune over the second half (bars 9-16): (midi, start beat in the bar, beats)
tune = [[(71,0,1),(74,1,1),(79,2,2)], [(78,0,1),(76,1,1),(74,2,2)], [(71,0,1),(74,1,1),(78,2,2)], [(79,0,2),(74,2,2)],
        [(76,0,1),(79,1,1),(84,2,2)], [(83,0,1),(81,1,1),(79,2,2)], [(78,0,2),(81,2,2)], [(78,0,1),(76,1,1),(74,2,2)]]
for i, bar in enumerate(tune):
    for m, st, ln in bar: add(buf, bell(hz(m), ln*BEAT + 0.8, 0.22), (8 + i)*BAR + st*BEAT)
loop = buf[:int(LEN*SR)].copy()
tail = buf[int(LEN*SR):]; loop[:len(tail)] += tail          # wrap ringing notes back to the start: seamless loop
loop = loop / np.max(np.abs(loop)) * 0.85
def write_wav(path, x):
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
write_wav("sounds/think.wav", loop)

# ---------- Daily Double sting ----------
dd = np.zeros(int(2.2 * SR)); n = int(0.45 * SR); t = np.arange(n) / SR
f = 300 * (1500/300) ** (t / 0.45); ph = 2*np.pi*np.cumsum(f) / SR
add(dd, np.sin(ph) * np.minimum(1, t/0.02) * 0.35 * (1 + 0.3*np.sin(2*np.pi*12*t)), 0)
for m in [55, 59, 62, 67, 71, 74]:
    nn = int(1.6 * SR); tt = np.arange(nn) / SR
    s = sum(np.sin(2*np.pi*hz(m)*h*tt) / h for h in range(1, 7)) * env(nn, 0.005, 0.55)
    add(dd, s * 0.12, 0.45)
for i, m in enumerate([79, 83, 86, 91]): add(dd, bell(hz(m), 1.2, 0.18), 0.5 + i*0.06)
dd = dd / np.max(np.abs(dd)) * 0.9
# ---------- time's-up horn ----------
tu = np.zeros(int(1.2 * SR))
for st, ln in ((0, 0.32), (0.4, 0.62)):
    nn = int(ln * SR); tt = np.arange(nn) / SR
    s = sum(np.sin(2*np.pi*146.8*h*tt) / h + np.sin(2*np.pi*148.2*h*tt) / h for h in range(1, 9))
    e = np.minimum(1, tt/0.015) * np.minimum(1, (ln - tt)/0.06)
    add(tu, s * e * 0.1, st)
tu = tu / np.max(np.abs(tu)) * 0.85
for name, x in (("dd", dd), ("timeup", tu)):
    write_wav("/tmp/%s.wav" % name, x)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/%s.wav" % name, "-ac", "1", "-b:a", "96k", "sounds/%s.mp3" % name], check=True)
print("made sounds/think.wav, sounds/dd.mp3, sounds/timeup.mp3")
