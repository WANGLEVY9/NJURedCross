import {test,expect} from '@playwright/test';

test('role editor keeps roster nodes and focus while toggling a permission',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const assignments=[{accountId:'synthetic-director',roles:['R01'],finalCategories:[],initialCategories:[]}];
 await page.route('**/workspace-drafts/role-settings',route=>{
  if(route.request().method()==='PUT')return route.fulfill({json:{ok:true,result:{version:2}}});
  return route.fulfill({json:{ok:true,result:{version:1,assignments,accounts:[{id:'synthetic-director',name:'合成主任'}]}}});
 });
 await page.goto('/console/admin');
 await page.getByRole('button',{name:'活动权限与负责人配置',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'活动权限与负责人配置',exact:true});
 const rows=dialog.locator('.role-person');
 await expect(rows).toHaveCount(1);
 await rows.first().click();
 const editor=dialog.locator('.role-editor');
 await editor.getByRole('tab',{name:'南京主任团／主席团',exact:true}).click();
 const checkbox=editor.getByRole('checkbox',{name:'南京终审',exact:true});
 await checkbox.check();
 await expect(checkbox).toBeFocused();
 await page.evaluate(()=>{document.querySelector('.role-person').dataset.probe='kept';});
 await checkbox.uncheck();
 await checkbox.check();
 expect(await page.evaluate(()=>document.querySelector('.role-person')?.dataset.probe)).toBe('kept');
 await expect(rows.first()).toContainText('南京终审');
 await expect(dialog.getByRole('button',{name:'添加负责人',exact:true})).toHaveCount(1);
});

test('empty role settings explain how to start instead of claiming no matches',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.route('**/workspace-drafts/role-settings',route=>route.fulfill({json:{ok:true,result:{version:1,assignments:[],accounts:[{id:'synthetic-director',name:'合成主任'}]}}}));
 await page.goto('/console/admin');
 await page.getByRole('button',{name:'活动权限与负责人配置',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'活动权限与负责人配置',exact:true});
 await expect(dialog.locator('.role-empty')).toContainText('还没有配置负责人');
 await expect(dialog.getByRole('button',{name:'添加负责人',exact:true})).toHaveCount(1);
});
