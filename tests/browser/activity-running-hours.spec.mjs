import {test,expect} from '@playwright/test';

async function mount(page,access={},supplements=[],reviewOverrides={}){
  await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
  await page.goto('/console/events');await expect(page.locator('.activity-v2-card').first()).toBeVisible();await page.waitForLoadState('networkidle');
  await page.evaluate(async({access,supplements,reviewOverrides})=>{
    const event={_id:'hours-one',活动ID:'hours-one',活动名称:'合成时长活动',岗位:'鼓楼服务岗',负责人账号ID:'synthetic-super',状态:'进行中',报名日期:'2030-01-01',报名时段:'09:00-12:00',容量:10,服务时长:'4',培训时长:'1',交通时长:'0.5',报名页配置:'{}',approvalAccess:{canManageRegistration:true,canReopenRegistration:access.canReopenRegistration===true,...access}};
    const registrations=[{_id:'hours-row',活动ID:'hours-one',姓名:'合成时长同学',学号:'999990001',报名日期:'2030-01-01',报名时段:'09:00-12:00',报名状态:'已确认'}];
    const data={events:[event],registrations,ledger:[],checkins:[]},review={entries:[],canRecord:true,token:'synthetic-token',supplements,...reviewOverrides};
    const {h}=await import('/app/core/dom.js');
    const actionsNode=h('div',{class:'activity-v2-more__host'},h('details',{class:'activity-v2-more'},h('summary',{text:'更多操作'}),h('div',{class:'activity-v2-more__menu'})));
    const options={event,data,actionsNode,reviewState:review,reload:async()=>structuredClone(data),loadReview:async()=>structuredClone(review),loadInformation:async()=>({}),
      revokeSupplement:async({rowId})=>{review.supplements=review.supplements.filter(row=>row.id!==rowId);},
      saveReview:async()=>({saved:true}),importFile:async()=>({items:[]}),previewReview:async()=>({items:[],rows:[],token:'synthetic-preview'}),submitReview:async()=>({submitted:true}),
      loadAttendance:async()=>({name:'合成时长同学'}),decideLeave:async()=>{},reopen:async()=>{}};
    const ui=(await import('/app/console/pages/activity-running-workspace.js')).activityRunningWorkspace(options);
    document.getElementById('main').replaceChildren(h('div',{class:'view wspad activity-v2',data:{actions:'true'}},ui.node,actionsNode));
  },{access,supplements,reviewOverrides});
}

test('running registration export stays independent of hours review and requires roster access',async({page})=>{
 const methods=[];
 await page.route('**/api/volunteer/workflow/events/hours-one/registration-export',route=>{
  methods.push(route.request().method());
  return route.fulfill({contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:'synthetic workbook'});
 });
 await mount(page,{},[],{canRecord:false,canRecordReason:'项目内班次状态不一致'});
 const button=page.getByRole('button',{name:'下载报名信息表',exact:true});
 await expect(page.getByRole('button',{name:'上传及预览时长表'})).toBeDisabled();
 await expect(button).toBeEnabled();
 const file=page.waitForEvent('download');
 await button.click();
 expect((await file).suggestedFilename()).toBe('合成时长活动-报名信息表.xlsx');
 await mount(page,{canManageRegistration:false});
 await expect(button).toHaveCount(0);
 expect(methods).toEqual(['GET']);
});

test('the withdrawal prompt identifies the selected shift and the other shift remains',async({page})=>{
  const person={name:'合成志愿者',studentId:'00112233',position:'签到台',approval:'pending',canRevoke:true};
  await mount(page,{},[
    {...person,id:'morning',positionLabel:'签到台 · 2030-01-01 09:00—11:00',serviceHours:2},
    {...person,id:'afternoon',positionLabel:'签到台 · 2030-01-01 14:00—17:00',serviceHours:3},
  ]);
  await expect(page.getByRole('heading',{name:'已补录 2 条'})).toBeVisible();
  await page.locator('.row-between').filter({hasText:'服务 3 · 培训'}).getByRole('button',{name:'撤回',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'撤回这条补录？'});
  await expect(dialog).toContainText('签到台 · 2030-01-01 14:00—17:00 · 服务 3 小时');
  await dialog.getByRole('button',{name:'撤回补录'}).click();
  await expect(page.getByRole('heading',{name:'已补录 1 条'})).toBeVisible();
  await expect(page.getByRole('heading',{name:/签到台 · .*09:00—11:00/})).toBeVisible();
  await expect(page.getByRole('heading',{name:/签到台 · .*14:00—17:00/})).toHaveCount(0);
});

test('running page shows configured travel, training and service hours and prefills the first review',async({page},info)=>{
  await mount(page);
  const row=page.getByRole('row').filter({hasText:'合成时长同学'});
  await expect(row).toContainText('服务 4 · 培训 1 · 交通 0.5');
  await page.getByRole('button',{name:'上传及预览时长表',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'上传与预览时长表'});
  const nameCell=dialog.locator('tbody tr').first().locator('td').first();
  expect(await nameCell.evaluate(node=>getComputedStyle(node).whiteSpace)).toBe('nowrap');
  const cellBox=await nameCell.boundingBox();expect(cellBox.height).toBeLessThan(90);
  await dialog.screenshot({path:info.outputPath('compact-running-review.png')});
  await expect(dialog.getByRole('spinbutton',{name:'合成时长同学 服务时长'})).toHaveValue('4');
  await expect(dialog.getByRole('spinbutton',{name:'合成时长同学 培训时长'})).toHaveValue('1');
  await expect(dialog.getByRole('spinbutton',{name:'合成时长同学 交通时长'})).toHaveValue('0.5');
});

test('disabled edit button states the blocking reason instead of staying a silent grey control',async({page})=>{
  await mount(page,{canEditInformation:false,canEditReason:'活动已开始，日期、时段与岗位不再开放修改'});
  const edit=page.getByRole('button',{name:'活动信息修改',exact:true});
  await expect(edit).toBeDisabled();
  await expect(edit).toHaveAttribute('title','活动已开始，日期、时段与岗位不再开放修改');
});

test('reopen to registration follows final-review authority instead of project owner role',async({page})=>{
 for(const allowed of [false,true]){
  await mount(page,{canReopenRegistration:allowed});
   await page.getByText('更多操作',{exact:true}).click();
  const reopen=page.getByRole('button',{name:'回退报名中',exact:true});
  await expect(reopen).toHaveCount(allowed?1:0);
 }
});
