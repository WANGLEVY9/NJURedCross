import {test,expect} from '@playwright/test';

test('activity directory keeps unfinished shortcut and category/region dropdowns',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const catalog=(await (await page.request.get('/api/volunteer/workflow/catalog')).json()).events;
 const ended=catalog.find(event=>event['状态']==='已结束'&&!(JSON.parse(event['报名页配置']||'{}').special?.dates));
 await page.goto('/console/events');
 await expect(page.locator('#boot-screen')).toHaveCount(0);
 const stages=page.getByRole('radiogroup',{name:'活动阶段筛选'});
 await expect(stages.getByRole('radio',{name:'未结束',exact:true})).toHaveAttribute('aria-checked','true');
 expect(await stages.locator('button').allTextContents()).toEqual(['未结束','进行中','草稿','待审批','报名中','时长审核','已结束','全部']);
 const stageGrid=await stages.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').filter(Boolean).length);
 expect(stageGrid).toBe(2);
 expect(await stages.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
 const filters=page.locator('.activity-v2-filters');
 await expect(filters.getByRole('combobox',{name:'地区',exact:true})).toBeVisible();
 await expect(filters.getByRole('combobox',{name:'类别',exact:true})).toBeVisible();
 if(ended)await expect(page.locator(`.activity-v2-card[data-record="${ended._id}"]`)).toHaveCount(0);
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('all-stages-default.png'),animations:'disabled'});
 if(ended){
  await stages.getByRole('radio',{name:'已结束',exact:true}).click();
  await expect(page.locator(`.activity-v2-card[data-record="${ended._id}"]`)).toBeVisible();
 }
 await stages.getByRole('radio',{name:'草稿',exact:true}).click();
 await expect(stages.getByRole('radio',{name:'草稿',exact:true})).toHaveAttribute('aria-checked','true');
 await page.screenshot({path:info.outputPath('draft-stage.png'),animations:'disabled'});
});
