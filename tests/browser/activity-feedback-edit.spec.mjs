import {test,expect} from '@playwright/test';
import {openComponentPage} from './component-page.mjs';
test('existing activity feedback is filled back into the editor and updates with its version',async({page})=>{
 await openComponentPage(page);let payload;
 await page.route('**/api/public/feedback/mine/FDB-own',async route=>{payload=route.request().postDataJSON();expect(route.request().method()).toBe('PATCH');await route.fulfill({json:{ok:true,feedback:{content:payload.content}}});});
 await page.evaluate(async()=>{
  const {personalActivityCard}=await import('/app/portal/activity-personal-card.js');
  document.getElementById('main').append(personalActivityCard([{status:'已确认'}],{ended:true,feedbacks:[{id:'FDB-own',category:'活动',content:'已填写的现场体验',activityId:'workflow:synthetic',version:'version-one'}],onRefresh:async()=>{window.feedbackRefreshed=true;}}));
 });
 await expect(page.getByText('已填写反馈，可修改',{exact:true})).toBeVisible();await page.getByRole('button',{name:'修改反馈',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'修改活动反馈',exact:true});await expect(dialog.getByLabel('反馈意见',{exact:false})).toHaveValue('已填写的现场体验');
 await dialog.getByLabel('反馈意见',{exact:false}).fill('修改后的现场体验');await dialog.getByRole('button',{name:'提交反馈',exact:true}).click();
 await expect.poll(()=>payload).toEqual({content:'修改后的现场体验',expectedVersion:'version-one'});await expect.poll(()=>page.evaluate(()=>window.feedbackRefreshed)).toBe(true);
});
