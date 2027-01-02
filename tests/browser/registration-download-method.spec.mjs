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

test('a stalled registration export can be cancelled and started again', async ({ page }) => {
  const release = Promise.withResolvers();
  let requests = 0;
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await page.route('**/api/volunteer/workflow/events/download-retry/registration-export', async route => {
    if (++requests === 1) {
      await release.promise;
      await route.abort().catch(() => {});
    } else {
      await route.fulfill({ contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: 'workbook' });
    }
  });
  await openComponentPage(page);
  await page.evaluate(async () => {
    const { registrationDownloadButton } = await import('/app/console/pages/registration-download.js');
    const main = document.getElementById('main');
    main.append(registrationDownloadButton({ _id: 'download-retry', 活动名称: '合成导出' }, {
      onBusy: value => { main.dataset.pending = String(value); },
    }));
  });
  const main = page.locator('#main');
  const open = page.getByRole('button', { name: '下载报名信息表' });
  try {
    await Promise.all([page.waitForRequest('**/download-retry/registration-export'), open.click()]);
    await expect(main).toHaveAttribute('data-pending', 'true');
    await page.getByRole('button', { name: '取消下载' }).click();
    await expect(main).toHaveAttribute('data-pending', 'false');
    expect(downloads).toBe(0);
  } finally {
    release.resolve();
  }
  const [file] = await Promise.all([page.waitForEvent('download'), open.click()]);
  expect(file.suggestedFilename()).toBe('合成导出-报名信息表.xlsx');
  expect(requests).toBe(2);
  expect(downloads).toBe(1);
});
