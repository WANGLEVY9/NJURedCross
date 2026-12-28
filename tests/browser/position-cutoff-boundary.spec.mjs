import {test,expect} from '@playwright/test';
test('cutoff at activity end is invalid in the form and never sends a save request',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});await page.goto('/console/events');await page.waitForLoadState('networkidle');
 let requests=0;await page.route('**/events/boundary/configure-positions',route=>{requests++;return route.fulfill({json:{ok:true,result:{draft:true}}});});
 await page.evaluate(async()=>{
  const {configureProjectPositions}=await import('/app/console/pages/activity-positions.js');
  configureProjectPositions({_id:'boundary',活动名称:'合成边界',容量:2,状态:'待审核',报名页配置:JSON.stringify({bookingMode:'grouped',window:{start:'2030-10-30T08:00:00+08:00',end:'2030-10-30T18:00:00+08:00'},positionDraft:{deadline:'2030-10-30T15:00:00+08:00',positions:[{name:'引导',capacity:2,location:'合成地点',campus:'鼓楼',start:'2030-10-30T09:00:00+08:00',end:'2030-10-30T12:00:00+08:00'}]}})},async()=>{});
 });
 const input=page.locator('input[name="deadline"]');await expect(input).toHaveAttribute('max','2030-10-30T17:59:59');
 await input.evaluate(node=>{node.value='2030-10-30T18:00:00';node.dispatchEvent(new Event('input',{bubbles:true}));});expect(await input.evaluate(node=>node.checkValidity())).toBe(false);
 await page.getByRole('button',{name:'保存岗位安排',exact:true}).click();expect(requests).toBe(0);
});
