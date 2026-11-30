import {test,expect} from '@playwright/test';

test('blood attendance evidence states replace the redundant lower reminder and report server outcomes',async({page},info)=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.setViewportSize({width:1440,height:1000});
 let refreshes=0;await page.route('**/api/volunteer/workflow/events/*/detail',async route=>{refreshes++;return route.continue();});
 await page.goto('/console/events');
 await page.locator('.activity-blood-directory').getByRole('button',{name:'历史签到',exact:true}).click();
 const table=page.locator('.blood-attendance-workspace .service-desktop-records');
 const row=table.locator('tbody tr').filter({has:page.getByRole('button',{name:'核实到场与初审',exact:true})}).first();
 const evidence=row.locator('[data-label="签到依据"]');
 const reminder=evidence.locator('.service-reminder-button');
 await reminder.scrollIntoViewIfNeeded();
 await expect(reminder).toBeVisible();
 await expect(reminder).toHaveAttribute('title','向该同学发送签到提醒邮件');
 await expect(reminder).toHaveAccessibleName('提醒签到');
 await expect(evidence.getByText('未签到（可核对原表）',{exact:true})).toBeVisible();
 await expect(evidence.getByRole('button',{name:'查看签到记录',exact:true})).toBeVisible();
 await expect(row.locator('.service-attendance-actions').getByRole('button',{name:'提醒签到',exact:true})).toHaveCount(0);
 const layout=await row.evaluate(el=>{const cell=el.querySelector('[data-label="签到依据"]'),actions=cell.querySelector('.service-evidence-actions'),reminder=actions.querySelector('.service-reminder-button');return {cellWidth:cell.getBoundingClientRect().width,actionsWidth:actions.getBoundingClientRect().width,buttonHeight:reminder.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(reminder).lineHeight),reminderWhiteSpace:getComputedStyle(reminder).whiteSpace};});
 expect(layout.cellWidth).toBeGreaterThanOrEqual(144);expect(layout.actionsWidth).toBeLessThanOrEqual(layout.cellWidth+2);expect(layout.buttonHeight).toBeLessThanOrEqual(layout.lineHeight*2);expect(layout.reminderWhiteSpace).toBe('nowrap');
 let sends=0,release;
 await page.route('**/api/volunteer/workflow/events/*/attendance-reminder',async route=>{
  sends++;
  expect(route.request().postDataJSON()).toEqual({registrationId:await row.getAttribute('data-registration-id')});
  if(sends===1){await new Promise(resolve=>{release=resolve;});return route.fulfill({json:{ok:true,status:'checked_in',message:'该同学已签到'}});}
  if(sends===2)return route.fulfill({json:{ok:true,status:'sent',message:'签到提醒邮件已发送'}});
  return route.fulfill({status:503,json:{ok:false,message:'邮件暂未发送成功，请稍后重试'}});
 });
 await reminder.click();await expect(reminder).toBeDisabled();await expect(reminder.locator('span')).toHaveText('正在提醒…');await expect.poll(()=>Boolean(release)).toBe(true);release();
 await expect(page.getByText('该同学已签到',{exact:true})).toBeVisible();await expect(reminder).toBeEnabled();
 await expect.poll(()=>refreshes).toBeGreaterThan(0);
 await reminder.click();await expect(page.getByText('签到提醒邮件已发送',{exact:true})).toBeVisible();
 await reminder.click();await expect(page.getByText('邮件暂未发送成功，请稍后重试',{exact:true})).toBeVisible();await expect(reminder).toBeEnabled();
 await expect(reminder.locator('span')).toHaveText('提醒签到');
 expect(sends).toBe(3);
 await page.screenshot({path:info.outputPath('attendance-reminder.png')});
});
