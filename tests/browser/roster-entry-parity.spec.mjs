import {test,expect} from '@playwright/test';
import {openComponentPage} from './component-page.mjs';
for(const enabled of [true,false])test(`management entry honors unified flag ${enabled}`,async({page})=>{
 await openComponentPage(page);
 await page.route('**/app/shared/registration-capabilities.js',route=>route.fulfill({contentType:'text/javascript',body:`export const REGISTRATION_ENTRY_FLAGS={unifiedWorkspace:${enabled}};`}));
 for(const [file,value] of [['activity-center','legacy'],['activity-workspace-page','workspace']])await page.route(`**/app/console/pages/${file}.js`,route=>route.fulfill({contentType:'text/javascript',body:`export default async()=>({title:'${value}'});`}));
 const result=await page.evaluate(async()=>(await (await import('/app/console/pages/activity-management-entry.js')).default({},{})).title);
 expect(result).toBe(enabled?'workspace':'legacy');
});
test('legacy list exposes shared tools, bulk rejection and repeat notification',async({page})=>{
 await openComponentPage(page);await page.evaluate(async()=>{
  const {legacyRosterPanel}=await import('/app/console/pages/activity-legacy-roster.js');
  const event={_id:'synthetic',活动ID:'synthetic',报名页配置:'{}'},rows=[{_id:'one',活动ID:'synthetic',姓名:'合成甲',学号:'9991',报名状态:'待筛选'},{_id:'two',活动ID:'synthetic',姓名:'合成乙',学号:'9992',报名状态:'已确认'}];
  document.getElementById('main').append(legacyRosterPanel({event,events:[event],registrations:rows,state:{selected:new Set()},context:()=>({session:'synthetic',date:'2030-01-01'}),matches:()=>true,onProcess:async(rows,decision)=>{window.bulkResult={ids:rows.map(r=>r._id),decision};},onRenotify:async rows=>{window.notified=rows.map(r=>r._id);}}));
 });
 await expect(page.getByRole('button',{name:'下载报名信息表',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'全选当前可处理报名',exact:true}).click();
 await page.getByRole('button',{name:'批量拒绝报名并通知',exact:true}).click();
 await page.getByLabel('拒绝原因',{exact:false}).fill('合成未入选原因');await page.getByRole('button',{name:'确认拒绝并通知',exact:true}).click();
 expect(await page.evaluate(()=>window.bulkResult)).toEqual({ids:['one'],decision:'reject'});
 await page.getByRole('button',{name:'再次通知当前报名结果',exact:true}).click();expect(await page.evaluate(()=>window.notified)).toEqual(['two']);
 await page.getByRole('button',{name:'批量请假审批',exact:true}).click();
});
