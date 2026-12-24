"""Assemble CC0 VSCO CE and synthesized samples for the club's three scores.
Run with Python, numpy and scipy. The browser only schedules short buffer slices.
"""
import argparse, hashlib, json, math, warnings
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description='Render the optional BGM instruments from local VSCO 2 CE samples.')
parser.add_argument('library', type=Path)
directory = parser.parse_args().library
sources = json.loads((root/'docs/instruments.json').read_text('utf8'))
sr = 24000
rng = np.random.default_rng(921701)
samples = {}


def time(duration):
    return np.arange(round(sr * duration)) / sr


def noise(t, lo, hi):
    raw = rng.normal(size=t.size)
    return signal.sosfilt(signal.butter(2, [lo, hi], btype='band', output='sos', fs=sr), raw)


def save(name, y, note, volume):
    y = y - y.mean()
    # Single room for all instruments. Early reflections are followed by
    # a short decaying noise response. No convolver is needed during play.
    r = time(.42)
    ir = noise(r, 115, 5700) * np.exp(-r * 16)
    ir[:351] = 0
    ir *= .127 / np.linalg.norm(ir)
    ir[round(.0221 * sr)] += .089
    ir[round(.0346 * sr)] -= .056
    ir[round(.0515 * sr)] += .032
    ir[0] += 1
    x = signal.fftconvolve(y, ir)
    x = x[:len(y) + round(.086 * sr)]
    x[:39] *= np.linspace(0, 1, 39)**2
    x[-1360:] *= np.cos(np.linspace(0, np.pi / 2, 1360))**2
    active = x[:min(round(sr * .26), len(x))]
    x *= min(.876 / abs(x).max(), volume / np.sqrt(np.mean(active * active)))
    samples[name] = (x, note)


def acoustic(key, note, origin, length, level, tuning, damping=.24, low=58, high=8800):
    # Source notes are never embedded whole. Keep the natural attack and
    # a short part of the resonance. The runtime releases on key-up.
    path = directory / origin
    source = next(k for k in sources if k['name'] == origin)
    if hashlib.sha256(path.read_bytes()).hexdigest() != source['sha256']:
        raise ValueError(origin)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", wavfile.WavFileWarning)
        rate, data = wavfile.read(path)
    y = data.astype(np.float64)
    if y.ndim == 2:
        y = y.mean(axis=1)
    y /= max(abs(y))
    y = signal.sosfilt(signal.butter(2,[low, high], btype='bandpass', fs=rate, output='sos'), y)
    start = max(0, np.flatnonzero(abs(y) > max(abs(y))*.044)[0] - round(rate*.006))
    y = y[start:start+round(length*rate)]
    factor = math.gcd(rate, sr)
    y = signal.resample_poly(y, sr//factor, rate//factor)
    t = np.arange(y.size)/sr
    y *= np.exp(-damping*t)
    save(key+str(note), y, note + tuning, level)


# The piano map and the marimba labels follow different octave conventions.
# Use measured fundamentals and preserve small natural differences in tuning.
acoustic('piano',53,'Keys/Upright Piano/Player_dyn1_rr1_016.wav',2.10,.211,-.02)
acoustic('piano',61,'Keys/Upright Piano/Player_dyn2_rr1_020.wav',1.97,.206,-.01)
acoustic('piano',69,'Keys/Upright Piano/Player_dyn2_rr1_024.wav',1.98,.205,.02)
acoustic('piano',77,'Keys/Upright Piano/Player_dyn2_rr1_028.wav',1.89,.194,.04)
for midi, label, diff in [(55,'G3',-.11), (59,'B3',-.14), (65,'F4',-.01), (69,'A4',-.09),
                          (72,'C5',-.11), (76,'E5',-.12), (79,'G5',-.05)]:
    acoustic('harp',midi,'Strings/Harp/KSHarp_'+label+'_mf.wav',1.68,.181,diff,.69)
for midi, label, diff in [(65,'F3',-.01), (72,'C4',.04), (79,'G4',-.02)]:
    acoustic('bar',midi,'Percussion/Marimba/Marimba_hit_Outrigger_'+label+'_loud_01.wav',1.14,.206,diff,.50)
for midi, label, diff in [(36,'C1',-.21),(45,'A1',.40)]:
    acoustic('plucked',midi,'Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_'+label+'_v1_rr1.wav',1.46,.233,diff,.26,32,4300)
acoustic('jingle',60,'Percussion/Tamb1-Shake_v1_rr1_Sum.wav',.36,.079,0,3.8,1200,9600)

# Supporting Rhodes-like tines and the brushes are generated offline.
for m in [63, 76]:
    t = time(2.2)
    a = 2*np.pi*440*2**((m-69)/12)*t
    # Hammer, tine, and lower resonance with a soft tremolo.
    x = np.sin(a + 1.208*np.exp(-t*6.2)*np.sin(1.001*a))
    x += .155*np.sin(a*2.002)*np.exp(-t*4) + .093*np.sin(.9981*a)
    x *= (1-np.exp(-t/.0058)) * np.exp(-t/.432) * (1+.033*np.sin(t*2*np.pi*4.6))
    x += .092 * noise(t, 210, 845)*np.exp(-89*t)
    save('tine' + str(m), np.tanh(x*.906), m, .228)


t = time(.461)
save('foot', np.sin(2*np.pi*(56*t + 1.64*(1-np.exp(-33*t)))) * np.exp(-17*t), 60, .147)
t = time(.227)
save('brush', noise(t, 2240, 8710) * (1-np.exp(-t/.016))*np.exp(-23*t), 60, .10)
save('shaker', noise(t, 4660, 9850) * (1-np.exp(-t/.008))*np.exp(-49*t), 60, .085)
save('rim', (.78*np.sin(t*2*np.pi*423) + .32*np.sin(t*2*np.pi*694) +
             .20*np.sin(t*2*np.pi*1170))*np.exp(-71*t) + .23*noise(t,790,6300)*np.exp(-57*t), 60, .088)
save('skin', np.sin(2*np.pi*(194*t + .72*(1-np.exp(-77*t)))) * np.exp(-21*t)
     + .21*noise(t,630,4830)*np.exp(-70*t), 60, .153)
space = np.zeros(round(sr*.034))
recording = [space]
offset = len(space)
index = {}
for key, (pcm, midi) in samples.items():
    index[key] = [round(offset / sr, 7), round(len(pcm) / sr, 7), midi]
    recording.extend([pcm, space])
    offset += len(pcm) + len(space)
y = np.concatenate(recording)
wavfile.write(root/'public/assets/uno/trio.wav', sr, np.rint(y*32767).astype('int16'))
(root/'public/app/games/uno/instrument-bank.js').write_text(
    '// Generated by tools/instruments.py. Offset, duration, MIDI pitch.\nexport const NOTES = ' +
    json.dumps(index, indent=1) + ';\n', 'utf8', newline='\n')
print(len(samples), round(len(y) / sr, 3), 's', 'peak', round(np.max(np.abs(y)), 3))
