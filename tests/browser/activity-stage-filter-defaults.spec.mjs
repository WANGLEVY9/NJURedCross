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

test('directory groups interleaved activities by category, keeps their order, and clears filters',async({page},info)=>{
 const mobile=info.project.name.includes('mobile');
 await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:900});
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const drafts=[
  ['life-1','生命中心','社区健康讲座','nanjing'],
  ['support-1','一加助残专项','手语活动','suzhou'],
  ['life-2','生命中心','急救培训与社区志愿服务演练','nanjing'],
  ['general-1','综事中心','社区走访','nanjing'],
  ['misc-1','','尚未分类的活动','nanjing'],
 ].map(([id,category,name,region])=>({id,stage:'草稿',version:1,content:{category,name,region,positions:[],date:'2030-04-21'}}));
 await page.route('**/api/volunteer/workflow/catalog',route=>route.fulfill({json:{ok:true,events:[]}}));
 await page.route('**/api/volunteer/workflow/workspace-drafts',route=>route.fulfill({json:{ok:true,drafts}}));
 await page.goto('/console/events');
 const groups=page.locator('.activity-v2-group');
 await expect(groups).toHaveCount(4);
 await expect(groups.getByRole('heading')).toHaveText(['生命中心','综事中心','一加助残专项','未分类']);
 await expect(page.locator('.activity-v2-directory-count')).toHaveText('5 项');
 const life=page.getByRole('list',{name:'生命中心',exact:true});
 await expect(life.locator('.activity-v2-card strong')).toHaveText(['社区健康讲座','急救培训与社区志愿服务演练']);
 const fills=await groups.locator('.activity-v2-card').evaluateAll(cards=>cards.map(card=>getComputedStyle(card).backgroundColor));
 expect(fills[0]).toBe(fills[1]);
 expect(new Set(fills).size).toBe(4);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 if(!mobile){
  const selected=life.getByRole('button',{name:/急救培训/});
  await selected.focus();
  await selected.press('Enter');
  await expect(page.locator('[data-record="life-2"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-record="life-2"]')).toBeFocused();
 }
 await page.screenshot({path:info.outputPath('grouped-activity-directory.png'),animations:'disabled'});
 const region=page.getByRole('combobox',{name:'地区',exact:true});
 await region.click();
 await page.getByRole('option',{name:'苏州地区',exact:true}).click();
 await expect(groups.getByRole('heading')).toHaveText(['一加助残专项']);
 await page.getByRole('button',{name:'清除筛选',exact:true}).click();
 await expect(groups).toHaveCount(4);
 await expect(page.getByRole('searchbox',{name:'搜索活动'})).toBeFocused();
});
