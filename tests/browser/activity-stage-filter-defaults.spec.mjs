import {test,expect} from '@playwright/test';

test('activity directory defaults to all stages with three dropdown filters',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const catalog=(await (await page.request.get('/api/volunteer/workflow/catalog')).json()).events;
 const ended=catalog.find(event=>event['状态']==='已结束'&&!(JSON.parse(event['报名页配置']||'{}').special?.dates));
 await page.goto('/console/events');
 await expect(page.locator('#boot-screen')).toHaveCount(0);
 const filters=page.locator('.activity-v2-filters');
 await expect(filters).toHaveCount(1);
 const stage=filters.getByRole('combobox',{name:'阶段',exact:true});
 const nativeStage=filters.locator('.select-menu__native').first();
 await expect(filters.getByRole('combobox',{name:'地区',exact:true})).toBeVisible();
 await expect(filters.getByRole('combobox',{name:'类别',exact:true})).toBeVisible();
 await expect(stage).toBeVisible();
 await expect(stage).toContainText('全部');
 await expect(nativeStage).toHaveValue('all');
 expect(await nativeStage.locator('option').allTextContents()).toEqual(['全部','草稿','待审批','报名中','进行中','时长审核','已结束']);
 if(ended)await expect(page.locator(`.activity-v2-card[data-record="${ended._id}"]`)).toBeVisible();
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('all-stages-default.png'),animations:'disabled'});
 if(ended){
  await stage.click();
  await page.getByRole('option',{name:'已结束',exact:true}).click();
  await expect(page.locator(`.activity-v2-card[data-record="${ended._id}"]`)).toBeVisible();
 }
 await stage.click();
 await page.getByRole('option',{name:'草稿',exact:true}).click();
 await expect(nativeStage).toHaveValue('草稿');
 await page.screenshot({path:info.outputPath('draft-stage.png'),animations:'disabled'});
});
