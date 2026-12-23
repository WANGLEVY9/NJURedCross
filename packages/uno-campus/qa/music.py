from mobile import *
meter="""window.players=[];
const RealAudio=Audio;window.Audio=class extends RealAudio{constructor(...a){super(...a);players.push(this)}};
window.musics=[];window.timeline=[];
const C=AudioContext;
window.AudioContext=class extends C{
 constructor(...a){super(...a);this.id=musics.length;this.layout=[];this.clips=[];this.samples=[];this.playingNotes=new Set();musics.push(this)}
 createGain(){const n=super.createGain(),id=this.layout.length;this.layout.push(n);const g=n.gain,set=g.setTargetAtTime.bind(g);
 g.setTargetAtTime=(...a)=>{if(id<3)timeline.push([this.id,id,...a]);return set(...a)};return n}
 createBufferSource(){const n=super.createBufferSource(),start=n.start.bind(n),stop=n.stop.bind(n);
 n.start=(...a)=>{if(!n.loop&&Math.abs(n.buffer?.duration-window.__instruments)<.001){
    this.samples.push([a[0],a[1],n.playbackRate.value]);
    this.playingNotes.add(n);
    n.addEventListener("ended",()=>this.playingNotes.delete(n),{once:true});
 }if(n.loop){n.mark={at:a[0],offset:a[1],length:n.buffer.duration,closed:0};this.clips.push(n.mark)}return start(...a)};
 n.stop=(...a)=>{if(n.mark)n.mark.closed++;return stop(...a)};return n}
}"""
def music(file=None):
 with game(file=file) as (b,url):
    p=bind(b.new_page(viewport=dict(width=1100,height=766),device_scale_factor=1))
    import wave
    root=Path(file).resolve().parent if file else Path('.')
    with wave.open(str(root/'public/assets/uno/trio.wav')) as f:
        length=f.getnframes()/f.getframerate()
    p.add_init_script("window.__instruments="+str(length)+";"+meter)
    p.goto(url);p.wait_for_selector('#hand button')
    hit(p,'music')
    until(p,'musics.some(a=>a.clips.length===2)')
    p.evaluate("window.master=musics.find(a=>a.clips.length===2)")
    first=p.evaluate('master.clips')
    assert first[0]==first[1] and not first[0]['closed'] and first[0]['length']>40
    hit(p,'settings');p.locator('[data-volume=bgm]').fill('50')
    hit(p,'testVoice')
    until(p,'timeline.some(([id,ix,x])=>id===master.id&&ix===0&&Math.abs(x-.315*.398)<1e-4)')
    until(p,'master.layout[0].gain.value>.305',timeout=4000)
    for value in ('calm','bright','groove','lounge','wutong'):
       measure=p.evaluate('master.samples.length')
       p.select_option('#musicList',value)
       p.wait_for_timeout(260)
       if value=='lounge':until(p,"players.some(a=>!a.paused&&a.currentTime>0)")
       if value in ('calm','bright','groove'):until(p,'master.state==="running"&&master.samples.length>='+str(measure+4))
       if value=='wutong':assert p.evaluate('players.every(a=>a.paused)')
       assert p.locator('#musicList').input_value()==value
    until(p,'master.clips.length===4')
    until(p,'master.playingNotes.size===0')
    assert p.evaluate('musics.length===1'), 'all tracks must share a single context'
    notes=p.evaluate('master.samples.length')
    hit(p,'close');pick(p,'finish')
    until(p,"timeline.some(([id,ix,x])=>id===master.id&&ix===2&&x===.62)")
    hit(p,'uno');p.locator('[data-card=c47]').click()
    until(p,'timeline.some(([id,ix,x])=>id===master.id&&ix===2&&x===1)')
    p.wait_for_timeout(710);p.locator('[data-card=c31]').click()
    p.wait_for_selector('[data-page=results][open]')
    until(p,'timeline.filter(([id,ix])=>id===master.id&&ix===2).at(-1)[2]===0')
    hit(p,'close');hit(p,'music')
    clips=p.evaluate('master.clips')
    assert all(c['closed']==1 for c in clips),clips
    hit(p,'music');until(p,'master.clips.length===6')
    last=p.evaluate('master.clips.slice(-2)')
    assert last[0]==last[1] and last[0]['offset']>.2
    assert not p.errors,p.errors
    print('music sample timing, intensity, duck/recovery and pause/resume pass',first[0],last[0])
    (out/'music.json').write_text(json.dumps(dict(layers=first,resumed=last,instrumentNotes=notes,contexts=p.evaluate('musics.length'),levels=p.evaluate('timeline.filter(([id,ix])=>id===master.id&&ix===2).map(k=>k[2])'),duckGain=.398),indent=2),'utf8')
if __name__=='__main__':music(sys.argv[1] if len(sys.argv)>1 else None)
