import {test,expect} from '@playwright/test';
for(const [url,scene]of[['/','home'],['/outreach','editorial'],['/community','letter'],['/me','workspace'],['/workflow-events?type=blood','calendar']])test(scene==='home'?'homepage photographs remain interactive and bounded':`page art ${scene} stays local and inert`,async({page},info)=>{
 test.skip(info.project.name!=='desktop-chromium');
 await page.request.post('/api/auth/login',{data:{username:'synthetic-reviewer'}});
 await page.route('**/api/public/warmth/capabilities',r=>r.fulfill({json:{birthday:{enabled:true,ready:true}}}));
 await page.route('**/api/portal/me',r=>r.fulfill({json:{registrations:[],submissions:[],enrollments:[]}}));
 await page.goto(url);
 const art=page.locator(scene==='home'?'.home-banner':'.page-art');await expect(art).toHaveCount(1);
 if(scene==='home'){await expect(art).toHaveAttribute('aria-roledescription','轮播图');await expect(art.locator('.home-banner__frame[data-offset="0"] a')).toHaveCount(1);}
 else{await expect(art).toHaveAttribute('aria-hidden','true');await expect(art).toHaveCSS('pointer-events','none');await expect(page.locator(`[data-art-scene="${scene}"]`)).toHaveCount(1);}
 for(const theme of['dawn','sail','garden','iris','amber']){
  await page.evaluate(async t=>{const{selectTheme}=await import('/app/core/themes.js');selectTheme('portal',t);},theme);
  for(const [width,height]of[[1280,800],[1440,900],[1920,1080],[2048,988]]){
   await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  // 广场主视觉的照片占据右侧，插画层挂载在那里就会把平面、纹样和轴线画在照片上，
  // 正是「影像顶部被遮蔽」的来源，因此两种场景的插画保持隐藏。
  if(['editorial','letter'].includes(scene))await expect(art).toBeHidden();
  else if(!['home','workspace','calendar'].includes(scene))await expect(art.locator('svg:visible')).toHaveCount(1);
 }
 await page.emulateMedia({reducedMotion:'reduce'});await expect(art).toHaveCSS('animation-name','none');
 await page.emulateMedia({forcedColors:'active'});if(scene==='home')await expect(art).toBeVisible();else await expect(art).toBeHidden();
});


test('activity plaza keeps editorial photographs clear across themes and wide layouts', async ({page}, info) => {
 test.skip(info.project.name!=='desktop-chromium');
 await page.goto('/events');
 const hero=page.locator('.events-hero--editorial');
 await expect(hero).toBeVisible();
 await expect(hero.locator('.page-art')).toHaveCount(0);
 await expect(hero.locator('.events-hero__art img').first()).toBeVisible();
 for(const theme of ['dawn','sail','garden','iris','amber']){
  await page.evaluate(async id=>{const {selectTheme}=await import('/app/core/themes.js');selectTheme('portal',id);},theme);
  for(const width of [1280,1440,1920,2048]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
 }
});
