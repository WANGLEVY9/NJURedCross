import {test,expect} from '@playwright/test';
test('role list expands by person and region switching preserves existing grants',async({page},info)=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});let submitted;
 const assignments=[{accountId:'synthetic-director',roles:['R01','R05'],finalCategories:['综事中心'],initialCategories:['排班专项']}];
 await page.route('**/workspace-drafts/role-settings',route=>{if(route.request().method()==='PUT'){submitted=route.request().postDataJSON();return route.fulfill({json:{ok:true,result:{version:2}}});}return route.fulfill({json:{ok:true,result:{version:1,assignments,accounts:[{id:'synthetic-director',name:'合成主任'}]}}});});
 await page.goto('/console/admin');await page.getByRole('button',{name:'活动权限与负责人配置',exact:true}).click();const dialog=page.getByRole('dialog',{name:'活动权限与负责人配置',exact:true});const rows=dialog.locator('.role-person');const editor=dialog.locator('.role-editor');await expect(rows).toHaveCount(4);const row=rows.first();await expect(row).toContainText('合成主任');await expect(editor).toContainText('合成主任');await row.click();const initialRegion=editor.getByRole('combobox',{name:'配置地区',exact:true});await expect(initialRegion).toContainText('待选择');await initialRegion.click();await page.getByRole('option',{name:'南京主任团／主席团',exact:true}).click();await expect(editor.getByRole('checkbox',{name:'角色 南京综事活动发起与负责',exact:true})).toBeChecked();await expect(editor.getByRole('checkbox',{name:'角色 南京综事活动发起与负责',exact:true})).toHaveAccessibleDescription(/本人被指定为负责人/);await expect(editor.getByRole('checkbox',{name:'角色 南京终审',exact:true})).toHaveAccessibleDescription(/时长终审/);
 const region=editor.getByRole('combobox',{name:'配置地区',exact:true});await region.click();await page.getByRole('option',{name:'苏州主任团／主席团',exact:true}).click();await expect(editor.getByRole('checkbox',{name:'角色 苏州活动发起与负责',exact:true})).toBeVisible();await expect(editor).toContainText('不会删除另一地区的权限');
 await page.screenshot({path:info.outputPath('role-list.png'),animations:'disabled'});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await dialog.getByRole('button',{name:'保存活动权限',exact:true}).click();await expect(dialog).toHaveCount(0);expect(submitted.assignments).toEqual(assignments);
});


test('role account choices exclude assigned people, release removed choices and preserve existing grants',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});let submitted;
 const original={accountId:'configured-a',roles:['R01','R05'],finalCategories:['综事中心'],initialCategories:['排班专项']};
 const accounts=[{id:'configured-a',name:'合成甲'},{id:'available-b',name:'合成乙'},{id:'available-c',name:'合成丙'}];
 await page.route('**/workspace-drafts/role-settings',route=>route.request().method()==='PUT'?(submitted=route.request().postDataJSON(),route.fulfill({json:{ok:true,result:{version:2}}})):route.fulfill({json:{ok:true,result:{version:1,assignments:[original],accounts}}}));
 await page.goto('/console/admin');await page.getByRole('button',{name:'活动权限与负责人配置',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'活动权限与负责人配置',exact:true}),rows=dialog.locator('.role-person'),editor=dialog.locator('.role-editor'),add=dialog.locator('.role-workspace__summary').getByRole('button',{name:'添加负责人',exact:true});
 await add.click();await expect(editor.getByRole('combobox',{name:'平台账号',exact:true})).toBeVisible();await add.click();await expect(editor.getByRole('combobox',{name:'平台账号',exact:true})).toBeVisible();
 await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();await expect(page.getByRole('option',{name:'合成甲（configured-a）',exact:true})).toHaveCount(0);
 await page.getByRole('option',{name:'合成乙（available-b）',exact:true}).click();
 await editor.getByRole('combobox',{name:'配置地区',exact:true}).click();await page.getByRole('option',{name:'苏州主任团／主席团',exact:true}).click();await editor.getByRole('checkbox',{name:'角色 苏州活动发起与负责',exact:true}).check();
 await add.click();await expect(editor.getByRole('combobox',{name:'平台账号',exact:true})).toBeVisible();await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();await expect(page.getByRole('option',{name:'合成乙（available-b）',exact:true})).toHaveCount(0);await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();
await rows.filter({hasText:'合成乙'}).first().click();await editor.getByRole('button',{name:'移除该负责人',exact:true}).click();await page.getByRole('dialog',{name:'移除该负责人的活动权限？'}).getByRole('button',{name:'移除权限',exact:true}).click();await expect(editor).toContainText('合成甲');
 await add.click();await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();await expect(page.getByRole('option',{name:'合成乙（available-b）',exact:true})).toBeVisible();await page.getByRole('option',{name:'合成乙（available-b）',exact:true}).click();
 await editor.getByRole('combobox',{name:'配置地区',exact:true}).click();await page.getByRole('option',{name:'苏州主任团／主席团',exact:true}).click();await editor.getByRole('checkbox',{name:'角色 苏州活动发起与负责',exact:true}).check();
 await add.click();await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();await page.getByRole('option',{name:'合成丙（available-c）',exact:true}).click();await expect(add).toBeDisabled();
 await editor.getByRole('combobox',{name:'配置地区',exact:true}).click();await page.getByRole('option',{name:'苏州主任团／主席团',exact:true}).click();await editor.getByRole('checkbox',{name:'角色 苏州活动发起与负责',exact:true}).check();
 await rows.first().click();await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();await expect(page.getByRole('option',{name:'合成甲（configured-a）',exact:true})).toBeVisible();await expect(page.getByRole('option',{name:'合成乙（available-b）',exact:true})).toHaveCount(0);await editor.getByRole('combobox',{name:'平台账号',exact:true}).click();
 await dialog.getByRole('button',{name:'保存活动权限',exact:true}).click();await expect(dialog).toHaveCount(0);
 expect(submitted.assignments).toEqual([original,...['available-b','available-c'].map(accountId=>({accountId,roles:['R04'],finalCategories:[],initialCategories:[]}))]);
});
