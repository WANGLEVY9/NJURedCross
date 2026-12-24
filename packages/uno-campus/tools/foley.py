"""Master the CC0 foley and original musical gestures into one small PCM bank.
Usage: python tools/foley.py <directory with casino-audio.zip, impact-sounds.zip, interface-sounds.zip>.
Files are read from the official Kenney archives, never extracted or executed.
"""
from pathlib import Path
from zipfile import ZipFile
import argparse,hashlib,math,json,io
import numpy as np
from scipy import signal as dsp
from scipy.io import wavfile
import soundfile as sf

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('source',type=Path)
args=parser.parse_args()
files={}
credits={}
for pack in ('casino-audio','impact-sounds','interface-sounds'):
    src=args.source/(pack+'.zip')
    with ZipFile(src) as z:
        license_text=z.read('License.txt').decode('utf8').replace('\r','')
        assert 'CC0' in license_text
        credits[pack]={'source':'https://kenney.nl/assets/'+pack,'sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'names':set()}
        for p in z.namelist():
            if p.startswith('Audio/') and p.endswith('.ogg'):
                files[Path(p).stem]=(pack,z.read(p))

sr=24000
rng=np.random.default_rng(240521)
bank={}

def chan(k):
    pack,raw=files[k]
    credits[pack]['names'].add(k+'.ogg')
    x,hz=sf.read(io.BytesIO(raw))
    if x.ndim==2:x=x.mean(axis=1)
    g=math.gcd(sr,hz)
    x=dsp.resample_poly(x,sr//g,hz//g)
    x=x-x.mean()
    index=np.flatnonzero(abs(x)>.018*max(abs(x)))
    x=x[max(0,index[0]-180):min(len(x),index[-1]+384)]
    return x/max(abs(x))
def shape(x,lo=65,hi=10000):
    return dsp.sosfilt(dsp.butter(2,[lo,hi],fs=sr,btype='band',output='sos'),x)
def stretch(x,pitch=1):
    return dsp.resample_poly(x,100,round(100*pitch)) if pitch!=1 else x
def attack(x,a=.002,d=.025):
    t=np.arange(len(x))/sr
    u=np.minimum(np.minimum(t/max(.00001,a),(t[-1]-t)/max(.00001,d)),1)
    return x*np.sin(np.maximum(u,0)*np.pi/2)**2
def stack(*entries):
    y=np.zeros(max(round(t*sr)+len(x) for t,x in entries))
    for t,x in entries:
        i=round(t*sr)
        y[i:i+len(x)]+=x
    return y
def src(k,p=1,gain=1,limit=.45,lo=75,hi=9800,rev=False):
    x=shape(stretch(chan(k),p),lo,hi)
    if rev:x=x[::-1]
    return gain*attack(x[:round(limit*sr)],.0017,.018)
def room(x,amount=.115):
    # A few asymmetrical, low-passed early reflections, then a very short tail.
    ir=np.zeros(round(.194*sr));ir[0]=1
    for ms,v in [(8.7,.47),(17.1,-.39),(23.7,.26),(42.6,.21),(57.8,-.13)]:
        ir[round(ms*sr/1000)]=v*amount
    t=np.arange(len(ir))/sr
    ir+=shape(rng.normal(size=t.size),280,5900)*np.exp(-t*32)*amount*.032*(t>.019)
    return dsp.fftconvolve(x,ir)
def clip(name,x,peak=.83,body=.147):
    y=shape(x,47,10600)
    # Normalise by the strongest 45 ms, preserving the initial paper transient.
    w=max(1,min(round(.045*sr),len(y)))
    focus=np.max(np.sqrt(np.maximum(0,dsp.fftconvolve(y*y,np.ones(w)/w,mode='same'))))
    y=np.tanh(y*min(2.2/max(abs(y)),body/max(.000001,focus)))
    y*=min(1.,peak/max(abs(y)))
    hot=np.flatnonzero(abs(y)>.0018)
    bank[name]=attack(y[max(0,hot[0]-80):min(len(y),hot[-1]+270)],.001,.008)
def res(key,amount=1,length=.52,material='felt'):
    # Damped modes of a plucked bar, a struck piece of wood, or a rounded
    # ceramic chime. Slight detuning and a short noisy hammer transient.
    parts={'felt':[(1,1,1),(2.004,.28,.54),(3.014,.12,.49),(4.21,.098,.24),(6.47,.04,.16)],
           'wood':[(1,1,.86),(1.995,.25,.5),(3.91,.245,.31),(6.84,.12,.18)],
           'china':[(1,.86,.95),(1.003,.225,.99),(2.019,.21,.65),(2.91,.12,.57),(4.17,.069,.4)]}
    t=np.arange(round(sr*length))/sr
    base=440*2**((key-69)/12)
    y=np.zeros(len(t))
    for ratio,g,dec in parts[material]:
        if ratio*base>9800:continue
        f=base*ratio*rng.uniform(.9976,1.0024)
        phase=2*np.pi*(t*f+.012*f*(1-np.exp(-53*t))/53)+rng.uniform(-.36,.36)
        y+=np.sin(phase)*np.exp(-t/(length*dec*.30))*g
    y+=shape(rng.normal(size=t.size),max(420,base),5800)*np.exp(-t*99)*.067
    return attack(y,.0037,.046)*amount
def chimes(*notes):
    return room(stack(*[(a,res(n,g,d,k)) for a,n,g,d,k in notes]),.28)
def flutter(d=.37):
    t=np.arange(round(d*sr))/sr
    n=rng.standard_normal(t.size)
    return (shape(n,520,1770)*.25+shape(n,3300,8200)*.065)*np.sin(t*np.pi/d)**2

# Actual paper on every lift, drop, and deal. Several distinct recordings per
# action even if a player uses the same card twice.
for i,j in enumerate([1,2,3,4]):
    paper=src(f'card-place-{j}',.98 if i!=3 else 1.10,1,.255,110,8200)
    spot=np.argmax(abs(paper[:int(.156*sr)]))
    paper=paper[max(0,spot-int(.047*sr)):]
    knock=src(f'impactSoft_medium_00{i}',1.22,.32,.118,64,2800)
    clip('place'+str(i),room(stack((0,paper),(.018,knock)),.073),.91,.189)
for i,j in enumerate([1,2,4,5,6,8]):
    slip=src(f'card-slide-{j}',.88+(i%4)*.048,.96,.218,205,8640)
    clip('slip'+str(i),slip,.83,.167)
for i,j in enumerate([4,5,2]):
    paper=src(f'card-slide-{j}',1.12,.51,.167,400,6990)
    flex=src('card-place-'+str(i+1),1.04,.22,.145,210,3700,True)
    clip('lift'+str(i),stack((0,flex),(.029,paper),(.009,flutter(.119))),.77,.13)
clip('fan',stack((0,src('card-slide-1',1.01,.51)),(.039,src('card-slide-4',1.16,.54)),(.082,src('card-place-2',1.18,.50)),(.143,src('card-slide-5',.94,.7)),(.228,src('card-place-1',.98,.70))),.81,.119)
clip('flick',src('card-shove-3',1.18,.91,.282,165,6600),.81,.105)
for i in range(4):
    knock=src(f'impactWood_light_00{i}',.84+i*.032,.57,.10,95,4100)
    # Retain one clack per collision. Bounce times come from the dice solver.
    click=src(f'die-throw-{i+1}',1.15,.67,.071,180,9200)
    clip('die'+str(i),room(stack((0,click),(.003,knock)),.07),.88,.174)
for i,j in enumerate([2,3,4]):
    wood=src(f'impactWood_light_00{i}',1.46+i*.05,.76,.078,230,4600)
    bead=src('drop_00'+str(j),.93,.186,.081,320,5900)
    clip('tap'+str(i),stack((0,wood),(.009,bead)),.79,.163)
clip('close',stack((0,src('impactWood_light_004',.99)),(.012,src('drop_001',.86,.17))),.77,.137)
# The motif is related to the house score, a G-major pentatonic. A physical
# source starts the cue, a short musical phrase answers it, then silence.
clip('reverseA',stack((0,flutter(.293)),(.017,src('card-slide-6',.77,.43,.24,285,8800,True)),(.084,res(76,.105,.24,'felt'))),.82,.105)
clip('reverseB',stack((0,flutter(.22)),(.026,src('card-slide-5',.95,.32)),(.046,chimes((0,71,.156,.29,'wood'),(.059,79,.19,.42,'felt')))),.84,.132)
clip('two',stack((0,src('drop_002',.87,.2)),(.021,chimes((0,71,.56,.29,'wood'),(.114,78,.75,.39,'felt')))),.85,.188)
clip('four',stack((0,src('pluck_002',.85,.21)),(.007,chimes((0,67,.46,.31,'wood'),(.068,74,.51,.29,'felt'),(.15,79,.54,.34,'wood'),(.265,83,.5,.47,'china'),(.269,74,.32,.45,'felt')))),.82,.181)
clip('wild',stack((0,flutter(.31)),(.037,chimes((0,74,.35,.42,'china'),(.076,79,.32,.45,'china'),(.121,83,.23,.53,'china'),(.191,88,.17,.43,'china')))),.81,.161)
clip('skip',stack((0,src('pluck_001',.77,.45)),(.033,res(71,.41,.16,'wood')),(.121,src('drop_001',.71,.38)),(.122,res(62,.43,.18,'wood'))),.78,.165)
clip('uno',chimes((0,74,.52,.26,'wood'),(.117,83,.53,.48,'felt'),(.127,79,.35,.46,'china')),.79,.161)
clip('right',chimes((0,71,.65,.31,'felt'),(.088,78,.53,.3,'wood'),(.157,83,.46,.42,'china')),.78,.158)
clip('wrong',chimes((0,74,.54,.26,'wood'),(.11,67,.55,.37,'felt')),.78,.159)
clip('win',chimes((0,67,.66,.49,'felt'),(.075,71,.53,.48,'wood'),(.139,74,.55,.43,'felt'),(.241,79,.48,.54,'china'),(.415,83,.5,.62,'felt'),(.412,74,.42,.54,'felt'),(.431,62,.56,.64,'wood'),(.664,86,.29,.51,'china')),.83,.167)
clip('end',chimes((0,74,.62,.4,'felt'),(.162,71,.47,.43,'wood'),(.27,69,.27,.55,'felt'),(.389,67,.41,.65,'felt')),.8,.163)
clip('tie',chimes((0,69,.42,.24,'wood'),(.095,71,.52,.28,'wood')),.8,.165)
clip('first',chimes((0,67,.51,.3,'wood'),(.09,74,.51,.3,'felt'),(.154,79,.41,.43,'china')),.81,.16)
clip('rest',src('card-slide-8',.88,.6,.22,180,4700),.7,.12)
silence=np.zeros(int(sr*.033))
samples=[silence];index={}
at=len(silence)
for name,x in bank.items():
    index[name]=[round(at/sr,6),round(len(x)/sr,6)]
    at+=len(x)+len(silence)
    samples.extend([x,silence])
y=np.hstack(samples)
wavfile.write(root/'public/assets/uno/tabletop.wav',sr,np.round(y*32767).astype('int16'))
(root/'public/app/games/uno/foley-bank.js').write_text('// Generated by tools/foley.py. Seconds in tabletop.wav\nexport const FOLEY = '+json.dumps(index,indent=1)+';\n','utf8',newline='\n')
for info in credits.values():info['names']=sorted(info['names'])
(root/'docs/foley.json').write_text(json.dumps(credits,indent=2,ensure_ascii=False)+'\n','utf8',newline='\n')
print('Tabletop',len(bank),'sounds',round(len(y)/sr,2),'s','peak',round(float(np.max(abs(y))),3))
