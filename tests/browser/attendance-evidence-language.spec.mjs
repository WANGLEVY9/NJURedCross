import {test,expect} from '@playwright/test';

const event={_id:'evidence-event',活动ID:'evidence-event',活动名称:'合成献血车',状态:'已结束',报名日期:'2026-10-12',报名时段:'上午 11~15点',地点:'新街口中央',服务时长:4,培训时长:1,交通时长:1,工作内容:'献血车志愿服务',报名页配置:JSON.stringify({source:{kind:'generated_blood'},blood:{start:'2026-10-12T11:00:00+08:00',end:'2026-10-12T15:00:00+08:00'}})};
const registrations=[
 {_id:'photo',姓名:'模拟已签到同学',学号:'999990001',报名状态:'已确认',签到照片ID:'synthetic-photo'},
 {_id:'missing',姓名:'模拟未签到同学',学号:'999990002',报名状态:'已确认'},
].map(row=>({...row,活动ID:event.活动ID,报名日期:event.报名日期,报名时段:event.报名时段,创建时间:'2026-10-01T00:00:00Z'}));

async function mount(page,bloodBoard){
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.goto('/console/events');
 await expect(page.getByRole('heading',{name:'活动管理',exact:true})).toBeVisible();
 await page.route('**/events/evidence-event/members',route=>route.fulfill({json:{people:[]}}));
 await page.evaluate(async({event,registrations,bloodBoard})=>{
  const {serviceWorkspace}=await import('/app/console/pages/activity-service.js');
  document.getElementById('main').replaceChildren(serviceWorkspace({event,events:[event],registrations,ledger:[],kind:'checkins',actor:'synthetic-super',superAdmin:true,state:{},bloodBoard:bloodBoard?{view:'list',events:[event]}:null,onSaved:async()=>{}}));
 },{event,registrations,bloodBoard});
 await expect(page.locator('.service-workspace')).toBeVisible();
 return page.locator('.service-workspace');
}

test('blood evidence column names online status without implying the original table was checked',async({page},info)=>{
 test.skip(info.project.name.includes('mobile'),'Desktop evidence column');
 const workspace=await mount(page,true);
 const rows=workspace.locator('.service-desktop-records tbody tr');
 await expect(rows).toHaveCount(2);
 await expect(rows.nth(0).locator('[data-label="签到依据"]')).toContainText('图片签到');
 await expect(rows.nth(1).locator('[data-label="签到依据"]')).toContainText('未签到（可核对原表）');
 await expect(rows.nth(1).locator('[data-label="签到依据"]').getByRole('button',{name:'提醒签到',exact:true})).toBeVisible();
 await expect(rows.nth(1).locator('[data-label="签到依据"]').getByRole('button',{name:'查看签到记录',exact:true})).toBeVisible();
 await expect(workspace.locator('.service-attendance-actions').getByRole('button',{name:'提醒签到',exact:true})).toHaveCount(0);
 await expect(workspace.locator('.service-mobile-records').getByRole('button',{name:'提醒签到',exact:true})).toHaveCount(0);
});

test('ordinary attendance keeps an explicit record-check action and no reminder',async({page},info)=>{
 test.skip(info.project.name.includes('mobile'),'Desktop evidence column');
 const workspace=await mount(page,false);
 await expect(workspace.locator('.service-desktop-records [data-label="签到依据"]').nth(1)).toContainText('待核对签到记录');
 await expect(workspace.getByRole('button',{name:'提醒签到',exact:true})).toHaveCount(0);
 await expect(workspace.locator('.service-desktop-records [data-label="签到依据"]').nth(1).getByRole('button',{name:'查看签到记录',exact:true})).toBeVisible();
});
