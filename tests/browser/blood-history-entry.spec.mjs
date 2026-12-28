import {test,expect} from '@playwright/test';

test('blood directory exposes a direct history check-in entry and archived weeks are marked',async({page},info)=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/console/events');
 await expect(page.locator('#boot-screen')).toHaveCount(0);
 await expect.poll(async()=>page.locator('.activity-blood-directory').count()).toBeGreaterThan(0);
 const card=page.locator('.activity-blood-directory');
 await expect(card.getByRole('button',{name:'历史签到',exact:true})).toBeVisible();
 await page.screenshot({path:info.outputPath('blood-history-shortcuts.png'),animations:'disabled',fullPage:true});
 await card.getByRole('button',{name:'历史签到',exact:true}).click();
 await expect(page).toHaveURL(/history=1/);
 await expect(page).toHaveURL(/scheduleTask=checkins/);
 const pane=page.getByRole('region',{name:'活动操作工作区'});
 await expect(pane.getByRole('region',{name:'签到核验与时长录入'})).toBeVisible();
 await expect(pane.locator('.blood-week-picker')).toHaveCount(0);
 await page.screenshot({path:info.outputPath('blood-history-checkins-list.png'),animations:'disabled',fullPage:true});
});

test('blood group heading, card title and shortcuts align in a narrow directory',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.goto('/console/events');
 const card=page.locator('.activity-blood-directory');
 await expect(card).toBeVisible();
 await card.evaluate(el=>{el.style.width='260px';el.style.boxSizing='border-box';});
 const group=page.getByRole('region',{name:'献血车专项',exact:true});
 await expect(group.locator('.activity-blood-directory')).toHaveCount(1);
 const layout=await card.evaluate(el=>{
  const box=el.getBoundingClientRect();
  const title=el.querySelector('.activity-v2-card__head strong').getBoundingClientRect();
  const action=el.querySelector('.activity-v2-card__entry').getBoundingClientRect();
  const shortcuts=[...el.querySelectorAll('.activity-blood-directory__shortcut')].map(node=>node.getBoundingClientRect());
  return {titleLeft:title.left-box.left,clearance:action.left-title.right,overflow:el.scrollWidth-el.clientWidth,
   shortcutsFit:shortcuts.every(item=>item.left>=box.left&&item.right<=box.right)};
 });
 expect(layout.titleLeft).toBeGreaterThan(0);
 expect(layout.clearance).toBeGreaterThanOrEqual(4);
 expect(layout.overflow).toBeLessThanOrEqual(1);
 expect(layout.shortcutsFit).toBe(true);
});
