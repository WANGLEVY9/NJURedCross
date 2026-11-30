import {test,expect} from '@playwright/test';
import {openComponentPage} from './component-page.mjs';
test('registration download issues GET and produces a workbook download',async({page})=>{
 const methods=[];await page.route('**/api/volunteer/workflow/events/download-method/registration-export',route=>{
  methods.push(route.request().method());return route.fulfill({contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:Buffer.from('synthetic workbook')});
 });
 await openComponentPage(page);await page.evaluate(async()=>{
  const {registrationDownloadButton}=await import('/app/console/pages/registration-download.js');
  document.getElementById('main').append(registrationDownloadButton({_id:'download-method',活动名称:'合成活动'}));
 });
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载报名信息表',exact:true}).click();
 expect((await download).suggestedFilename()).toBe('合成活动-报名信息表.xlsx');expect(methods).toEqual(['GET']);
});
