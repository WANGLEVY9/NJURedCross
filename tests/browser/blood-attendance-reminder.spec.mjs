import {test,expect} from '@playwright/test';

test('blood attendance actions show a single-line reminder and report server outcomes',async({page},info)=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.setViewportSize({width:1440,height:1000});
 await page.goto('/console/events');
 await page.locator('.activity-blood-directory').getByRole('button',{name:'历史签到',exact:true}).click();
 const table=page.locator('.blood-attendance-workspace .service-desktop-records');
 const row=table.locator('tbody tr').filter({has:page.getByRole('button',{name:'核实到场与初审',exact:true})}).first();
 const reminder=row.getByRole('button',{name:'提醒签到',exact:true});
 await reminder.scrollIntoViewIfNeeded();
 await expect(reminder).toBeVisible();
 const layout=await row.evaluate(el=>{const action=el.querySelector('.service-attendance-actions'),primary=action.querySelector('.btn'),reminder=action.querySelector('.service-reminder-button');return {cellWidth:action.closest('td').getBoundingClientRect().width,primaryHeight:primary.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(primary).lineHeight),reminderWhiteSpace:getComputedStyle(reminder).whiteSpace};});
 expect(layout.cellWidth).toBeGreaterThanOrEqual(152);expect(layout.primaryHeight).toBeGreaterThan(layout.lineHeight*2);expect(layout.reminderWhiteSpace).toBe('nowrap');
 let sends=0,release;
 await page.route('**/api/volunteer/workflow/events/*/attendance-reminder',async route=>{
  sends++;
  expect(route.request().postDataJSON()).toEqual({registrationId:await row.getAttribute('data-registration-id')});
  if(sends===1){await new Promise(resolve=>{release=resolve;});return route.fulfill({json:{ok:true,status:'checked_in',message:'该同学已签到'}});}
  if(sends===2)return route.fulfill({json:{ok:true,status:'sent',message:'签到提醒邮件已发送'}});
  return route.fulfill({status:503,json:{ok:false,message:'邮件暂未发送成功，请稍后重试'}});
 });
 await reminder.click();await expect(reminder).toBeDisabled();await expect.poll(()=>Boolean(release)).toBe(true);release();
 await expect(page.getByText('该同学已签到',{exact:true})).toBeVisible();await expect(reminder).toBeEnabled();
 await reminder.click();await expect(page.getByText('签到提醒邮件已发送',{exact:true})).toBeVisible();
 await reminder.click();await expect(page.getByText('邮件暂未发送成功，请稍后重试',{exact:true})).toBeVisible();await expect(reminder).toBeEnabled();
 expect(sends).toBe(3);
 await page.screenshot({path:info.outputPath('attendance-reminder.png')});
});
