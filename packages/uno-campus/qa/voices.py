from multi import *
from mobile import center_el,touch,snap
def two(folder="."):
 with game(folder=folder) as (b,url):
    a=seat(b,url,'甲',1180,704)
    code=a.locator('.roomCode strong').inner_text()
    a.locator('#roomStarter').select_option('roll')
    a.wait_for_timeout(190)
    c=seat(b,url,'乙',390,844,code,True)
    d=seat(b,url,'丙',667,320,code,True,True)
    try:
        hit(d,'voice');hit(d,'startVoice')
        until(d,"document.getElementById('voiceState').innerText.includes('拒绝')")
        assert stats(d)['live']==0
        hit(d,'close')
        hit(a,'voice');a.locator('#transmit').select_option("hold")
        assert stats(a)['asked']==0
        hit(a,'startVoice');a.wait_for_selector('[data-action=hang]')
        hit(a,'close')
        startmic(c)
        until(a,"pcs.some(x=>x.connectionState==='connected')")
        assert stats(a)['muted']==1
        hit(c,'voice');c.locator('#transmit').select_option('hold')
        snap(c,'voiceSheet')
        hit(c,'close')
        assert stats(c)['muted']==1
        hit(a,'startRoom')
        for p in (a,c,d):p.wait_for_selector('#ritual[open]')
        one=get(a);two=get(c);three=get(d)
        assert one['opening'] and one['opening']==two['opening']==three['opening']
        assert one['opening']['winner']==two['turn']==one['turn']==three['turn']
        assert len(one['opening']['runs'])>=1
        print('three player roll confirmed',one['turn'],len(one['opening']['runs']))
        hit_time=time.time()
        a.locator('#skipRoll').click()
        assert stats(a)['muted']==1
        for p in [a,c,d]:p.wait_for_selector('#ritual',state='hidden',timeout=24000)
        a.wait_for_timeout(1360)
        snap(c,'voicePhone')
        a.keyboard.down('v');assert stats(a)['muted']==0
        a.keyboard.up('v');assert stats(a)['muted']==1
        a.keyboard.down('v');a.evaluate("window.dispatchEvent(new Event('blur'))");assert stats(a)['muted']==1
        a.keyboard.up('v')
        x,y=center_el(c,'#push')
        dispatch=touch(c)
        dispatch('touchStart',x,y);c.wait_for_timeout(160)
        assert stats(c)['muted']==0
        snap(c,'talkActive')
        dispatch('touchEnd');c.wait_for_timeout(80)
        assert stats(c)['muted']==1
        dispatch('touchStart',x,y);assert stats(c)['muted']==0
        dispatch('touchCancel')
        c.wait_for_timeout(80);assert stats(c)['muted']==1
        hit(c,'voice');c.locator('#transmit').select_option('open');assert stats(c)['muted']==1
        hit(c,'mute');assert stats(c)['muted']==0;hit(c,'hang');assert stats(c)['live']==0;hit(c,'close')
        hit(a,'voice');hit(a,'hang');assert stats(a)['live']==0;hit(a,'close')
        for p in [a,c,d]:assert not p.errors,p.errors
        print('PUSH TO TALK, denial, switch, focus loss, key and touch release, cancel, synchronized roll OK')
    except:
        for i,p in enumerate((a,c,d)):
            try:
                snap(p,'voiceProblem'+str(i))
                print(i,stats(p),p.locator('body').inner_text()[:180])
            except:pass
        raise
if __name__=='__main__':two(sys.argv[1] if len(sys.argv)>1 else '.')
