import {test,expect} from '@playwright/test';
import {HOME_CONTENT} from '../../public/app/portal/home-content.js';
const links=HOME_CONTENT.slides.map(slide=>slide.link);

test('article carousel preserves selection, focus and secure article destinations',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 const root=page.locator('.home-banner');await expect(root).toBeVisible();
 const centre=root.locator('.home-banner__frame[data-offset="0"] a');
 const next=root.getByRole('button',{name:'下一张图片',exact:true});
 for(let i=1;i<links.length;i++){
  await next.click();
  await expect(next).toBeFocused();
  await expect(centre).toHaveAttribute('href',links[i]);
  await expect(centre).toHaveAttribute('target','_blank');
  await expect(centre).toHaveAttribute('rel','noopener noreferrer');
  await expect(root.locator('.home-banner__counter')).toHaveText(`0${i+1} / 03`);
 }
 await next.click();
 await expect(centre).toHaveAttribute('href',links[0]);
});

test('article autoplay pauses for hover, focus, visibility and disposal',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});await page.clock.install();await page.goto('/');
 const root=page.locator('.home-banner');await expect(root).toBeVisible();await page.mouse.move(0,0);
 const current=root.locator('.home-banner__counter');
 await page.clock.fastForward(6600);await expect(current).toHaveText('02 / 03');
 await root.hover();await page.clock.fastForward(14000);await expect(current).toHaveText('02 / 03');
 await page.mouse.move(0,0);await root.getByRole('button',{name:'下一张图片',exact:true}).focus();
 await page.clock.fastForward(14000);await expect(current).toHaveText('02 / 03');
 await page.locator('.phead .plogo').focus();
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 await page.clock.fastForward(14000);await expect(current).toHaveText('02 / 03');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await page.clock.fastForward(6600);await expect(current).toHaveText('03 / 03');
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect.poll(()=>page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
 await page.clock.fastForward(14000);await expect(current).toHaveText('03 / 03');
 await page.evaluate(async()=>{const {homeCarousel}=await import('/app/portal/home-carousel.js');const c=homeCarousel();c.update([{image:'/assets/nju-red-cross-emblem.jpg',title:'one'},{image:'/assets/nju-red-cross-emblem.jpg',title:'two'}]);document.body.append(c.node);c.dispose();window.disposedCarousel=c.node;});
 await page.clock.fastForward(14000);expect(await page.evaluate(()=>window.disposedCarousel.querySelector('.home-banner__counter').textContent)).toBe('01 / 02');
});

test('a queued autoplay tick respects hidden state before its change event is delivered',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});await page.clock.install();await page.goto('/');
 const current=page.locator('.home-banner__counter');
 await expect(current).toHaveText('01 / 03');await page.mouse.move(0,0);
 await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}));
 await page.clock.fastForward(14000);await expect(current).toHaveText('01 / 03');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await page.clock.fastForward(6600);await expect(current).toHaveText('02 / 03');
});

test('five themes retain bounded homepage composition and readable article controls',async({page},info)=>{
 test.skip(info.project.name!=='desktop-chromium');test.setTimeout(120000);
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 for(const width of [1280,1440,1920])for(const theme of ['dawn','sail','garden','iris','amber']){
  await page.setViewportSize({width,height:1080});
  await page.evaluate(async t=>{const {selectTheme}=await import('/app/core/themes.js');selectTheme('portal',t);await document.fonts.ready;},theme);
  const next=page.getByRole('button',{name:'下一张图片',exact:true});
  for(let index=0;index<3;index++){
   await next.click();await expect(next).toBeFocused();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await expect(page.locator('.home-cranes h2')).toBeVisible();
 }
 await page.emulateMedia({forcedColors:'active'});await expect(page.locator('.home-banner')).toBeVisible();
});

test('homepage stories and shared service navigation remain available',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.home-stories>section h2')).toHaveText(['志愿者风采','红会足迹']);
 await expect(page.locator('.home-impact__item')).toHaveCount(4);
 const nav=page.locator('#portal-navigation');
 for(const path of ['/events','/outreach','/community','/materials','/me'])await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(1);
});
