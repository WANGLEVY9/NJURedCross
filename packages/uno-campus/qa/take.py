from run import *
def hit(p,k):
    p.locator('[data-action="'+k+'"]:visible').last.click(timeout=3900)
def pick(p,mode):
    hit(p,'menu');hit(p,'practice');p.locator('[data-preset="'+mode+'"]').click()
def move(p,img):
    f=p.locator('#hand button').filter(has=p.locator('[src*="'+img+'"]'))
    f.first.click()
def target(p,w,h):
    p.set_viewport_size({'width':w,'height':h})
    p.wait_for_timeout(180)
def end(p):print('warnings:',p.warnings[:3],'errors:',p.errors)
