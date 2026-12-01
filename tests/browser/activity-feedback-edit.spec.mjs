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


test('activity selection switches the actual feedback form and sends the selected template answers', async ({page}) => {
 await openComponentPage(page);
 await page.route('**/api/public/feedback/activities',route=>route.fulfill({json:{ok:true,activities:[
  {id:'workflow:youth',name:'合成青年参与活动',feedbackTemplate:'ihl'},
  {id:'workflow:rating',name:'合成评分活动',feedbackTemplate:'simple-rating'},
  {id:'workflow:summary',name:'合成总结活动',feedbackTemplate:'short-summary'},
 ]}}));
 let payload;
 await page.route('**/api/public/feedback',async route=>{payload=route.request().postDataJSON();await route.fulfill({json:{ok:true}});});
 await page.evaluate(async()=>{
  const {openFeedbackDrawer}=await import('/app/portal/feedback-drawer.js');
  openFeedbackDrawer({category:'活动',activityId:'workflow:youth'});
 });
 const dialog=page.getByRole('dialog',{name:'告诉我们哪里可以做得更好'});
 const select=async(name,option)=>{
  await dialog.getByRole('combobox',{name,exact:true}).click();
  await page.getByRole('option',{name:option,exact:true}).click();
 };
 await expect(dialog.getByRole('heading',{name:'IHL 专用表'})).toBeVisible();
 await expect(dialog.locator('textarea:visible')).toHaveCount(5);
 await dialog.getByLabel(/印象最深/).fill('讨论案例');
 await select('关联活动','合成总结活动');
 await expect(dialog.getByRole('heading',{name:'简短总结'})).toBeVisible();
 await expect(dialog.locator('textarea:visible')).toHaveCount(4);
 await select('关联活动','合成青年参与活动');
 await expect(dialog.getByLabel(/印象最深/)).toHaveValue('讨论案例');
 await select('关联活动','合成评分活动');
 await expect(dialog.getByRole('heading',{name:'简单评价'})).toBeVisible();
 await expect(dialog.locator('textarea:visible')).toHaveCount(1);
 await select('评分','5 星');
 await dialog.getByLabel('意见建议').fill('活动清楚易懂');
 const email=dialog.getByLabel('处理结果接收邮箱');
 if(await email.count())await email.fill('synthetic@example.test');
 await dialog.getByRole('button',{name:'提交反馈',exact:true}).click();
 await expect.poll(()=>payload).toMatchObject({category:'活动',activityId:'workflow:rating',template:'simple-rating',answers:{rating:5,suggestions:'活动清楚易懂'}});
 await expect(dialog).toBeHidden();
});
