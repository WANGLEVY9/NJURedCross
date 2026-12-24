from pathlib import Path
import numpy as np, json
from scipy.io.wavfile import write
from scipy.signal import butter,sosfilt
sr=24000; bpm=90; beat=60/bpm; steps=64
rng=np.random.default_rng(1203)
n=round(sr*steps*beat);t=np.arange(n)/sr
bed=np.zeros(n)
hz=lambda m:440*2**((m-69)/12)
def add(dest,start,y):
 i=round(start*sr)
 part=min(n-i,len(y))
 if part>0:dest[i:i+part]+=y[:part]
 if len(y)>part:dest[:len(y)-part]+=y[part:]
def ticks(d):return np.arange(round(sr*d))/sr
def env(t,at,decay,release=.07):
 return (1-np.exp(-t/at))*np.exp(-t/decay)*np.clip((t[-1]-t)/release,0,1)
def ep(pos,key,amp=.036,d=1.7):
 u=ticks(d);w=2*np.pi*hz(key)*u
 z=np.sin(w+.86*np.exp(-7*u)*np.sin(2*w))+.13*np.sin(2.004*w+0.1)*np.exp(-3*u)+.12*np.sin(.998*w)
 add(bed,pos*beat,z*amp*env(u,.008,.62))
def bass(pos,key,amp=.11,d=.49):
 u=ticks(d);w=2*np.pi*hz(key)*u
 z=np.sin(w+.09*(1-np.exp(-u*20)))+.36*np.sin(w*2)+.18*np.sin(w*3)*np.exp(-u*7)
 add(bed,pos*beat,amp*z*env(u,.012,.36,.1))
def noise(u,lo,hi):
 return sosfilt(butter(3,[lo,hi],fs=sr,output='sos',btype='band'),rng.standard_normal(len(u)))
def brush(pos,amp,hi=8400):
 u=ticks(.20)
 add(bed,pos*beat,amp*noise(u,1600,hi)*env(u,.004,.033))
def kick(pos):
 u=ticks(.23)
 add(bed,pos*beat,.073*np.sin(2*np.pi*(54*u+.86*(1-np.exp(-62*u))))*env(u,.004,.068))
# 梧桐小夜曲 / 16 bars / A–A'–B–A''. Swing between piano, soft brushed accents and a plucked bass.
A=[([55,59,62,66,69],43,38),([54,59,62,66,71],40,47),([55,60,64,67,71],45,40),([54,60,64,69,71],38,45)]
B=[([55,60,64,67,71],36,43),([57,62,66,69,73],47,42),([56,60,64,67,71],40,47),([55,59,64,67,71],45,40)]
line=[(.55,74,1),(1,76,.75),(1.55,78,.72),(2.55,74,.83),(3.1,71,.64),(5.54,67,.72),(6.06,71,.76),(6.62,74,.67),(7.52,71,.7),(8.54,72,1),(9,76,.86),(9.57,79,.7),(10.58,76,.8),(11.06,72,.68),(13.6,69,.9),(14.05,72,.7),(14.55,71,.8),(15.06,69,.64)]
line2=[(.08,71,.7),(1,72,.8),(1.52,76,.75),(2.57,79,.9),(3.1,83,.55),(4.52,81,.8),(5.56,78,.67),(6.06,74,.62),(8.04,71,.76),(8.56,68,.62),(9.65,67,.6),(10.54,64,.6),(12.6,71,.76),(13.55,72,.77),(14.06,76,.75),(15.06,74,.54)]
for i,(notes,r,q) in enumerate(A+A+B+A):
 k=i*4
 accents=[(0,.03),(1.59,.018),(2.56,.022)] if i%8<4 else [(0,.026),(.62,.012),(2.05,.017),(3.56,.011)]
 for at,gain in accents:
  for j,m in enumerate(notes):ep(k+at+j*.010,m,gain*(.96+rng.random()*.08),1.25 if at==0 else .86)
 bass(k,r,.118,.65)
 if i%4!=3:bass(k+1.62,q,.079,.25)
 bass(k+2.06,r,.089,.54)
 if i%4!=2:bass(k+3.54,([42,44,39,42][i%4] if not 8<=i<12 else [46,41,44,42][i%4]),.067,.28)
 kick(k)
 if i not in [7,15]:kick(k+2.56)
 for b in [0,1,2,3]:brush(k+b+.57,.020+(b%2)*.006)
 for b in [1,3]:
  brush(k+b+.015,.034,5300)
  u=ticks(.15)
  add(bed,(k+b+.015)*beat,.022*np.sin(2*np.pi*285*u)*env(u,.003,.027))
for offset,melody in [(0,line),(16,line[3:8]+[(9.59,76,.64),(10.06,74,.82),(11.6,72,.76),(14.05,69,.8)]),(32,line2),(48,line[:11]+[(12.61,71,.7),(13.55,69,.64),(14.56,66,.6),(15.02,67,.6)])]:
 for k,m,v in melody:ep(k+offset,m,.057*v,1.02)
for delay,decay in [(.045,.063),(.082,.046),(.125,.032),(.23,.027),(.361,.022)]:
 bed+=decay*np.roll(bed,round(sr*delay))
bed=np.tanh(bed*2.33)
bed*=.835/max(abs(bed))
target=Path(__file__).resolve().parents[1]/'public/assets/uno'
write(target/'wutong.wav',sr,np.round(bed*32767).astype('int16'))
print(dict(seconds=len(bed)/sr,peak=float(abs(bed).max()),rms=float(np.mean(bed**2)**.5),join=float(abs(bed[-1]-bed[0]))))

# A phase-locked endgame stem, rendered at the same tempo. No pitch shifting:
# a palm-muted response, a light ticking shaker and small mallet notes enter
# only near the end of the hand. Both stems have exactly 64 beats.
calm=bed
bed=np.zeros(n)
rng=np.random.default_rng(893)
def mallet(pos,midi,amplitude,duration):
 u=ticks(duration);angle=2*np.pi*hz(midi)*u
 tone=np.sin(angle+.23*np.exp(-u*17)*np.sin(angle*3))
 tone+=.31*np.sin(angle*2.01)*np.exp(-u*13.5)
 tone+=.087*np.sin(angle*3.98)*np.exp(-u*18)
 add(bed,pos*beat,amplitude*env(u,.005,.18,.063)*tone)
for i,(notes,r,q) in enumerate(A+A+B+A):
 k=i*4
 roll=(0,2,1,3,2,3,4,3) if i%4<2 else (4,3,2,3,0,1,2,3)
 for b,j in enumerate(roll):
  onset=k+b//2+(.566 if b%2 else .0)
  if b not in [0,3] and not (i%4==3 and b>=6):
   mallet(onset,notes[j]+(12 if b in [2,6] else 0),.13 if b%2 else .091,.38)
  if b in (1,3,5,7):
   u=ticks(.083)
   add(bed,(onset+.215)*beat,.17*noise(u,4010,7020)*env(u,.008,.024,.031))
 for off in [0,1.57,2.566]:
  u=ticks(.21)
  add(bed,(k+off)*beat,.126*env(u,.003,.063)*np.sin(2*np.pi*(76*u+.57*(1-np.exp(-40*u)))))
 for off in [1,3]:
  brush(k+off,.12,5400)
  u=ticks(.10)
  add(bed,(k+off+.024)*beat,.095*env(u,.0024,.028)*np.sin(2*np.pi*465*u))
for dt,level in [(.065,.071),(.181,.051),(.365,.041)]:
 bed+=level*np.roll(bed,round(sr*dt))
# Conservative headroom even instantaneously mixed at full level.
bed*=.119/max(abs(bed))
from scipy.signal import resample_poly
# 18 kHz makes the 2/3 second beats land on exact sample boundaries.
light=resample_poly(bed,3,4,padtype='wrap')
assert len(light)==768000
write(target/'wutong-finale.wav',18000,np.round(light*32767).astype('int16'))
print(dict(stem_rms=float(np.mean(light**2)**.5),max_combined_peak=float(np.max(abs(calm+bed))),stem_join=float(abs(light[-1]-light[0]))))
