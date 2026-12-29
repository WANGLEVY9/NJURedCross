import {test,expect} from '@playwright/test';

for(const kind of ['blood','final'])test(`${kind} hours manual addition preserves the draft and request identity on an uncertain response`,async({page},info)=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const event={_id:'manual-event',活动ID:'manual-code',活动名称:'合成补录活动',状态:'进行中',地点:'合成场地',报名日期:'2026-10-12',报名时段:'上午',岗位:'服务岗',工作内容:'合成服务',服务时长:2,培训时长:1,交通时长:0,报名页配置:JSON.stringify({blood:{week:46}})};
 let committed=false;const submitted=[];
 await page.route('**/workflow/events/manual-event/hours-review*',route=>route.fulfill({json:{events:[event],registrations:committed?[{_id:'manual-reg',报名日期:'2026-10-12',报名时段:'上午'}]:[],entries:committed?[{_id:'manual-ledger',报名行ID:'manual-reg',活动ID:'manual-code',状态:'待批准',核对人:'manual-admin',姓名:'合成补录',学号:'00123456',服务时长:2}]:[],rows:committed?[{姓名:'合成补录',学号:'00123456',院系:'合成学院',服务时长:2}]:[],groups:committed?[{ids:['manual-ledger']}]:[]}}));
 await page.route(`**/workflow/events/manual-event/${kind==='blood'?'hours-participants':'final-hours-participants'}`,async route=>{
  submitted.push(route.request().postDataJSON());committed=true;
  await route.fulfill(submitted.length===1?{status:503,json:{ok:false,message:'合成响应丢失'}}:{json:{ok:true,result:{id:'manual-reg'}}});
 });
 await page.goto('/console/events');
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();await page.waitForLoadState('networkidle');
 await page.evaluate(async({event,kind})=>{
  const main=document.getElementById('main');
  if(kind==='blood'){
   const {hoursWorkspace}=await import('/app/console/pages/hours-workspace.js');
   main.replaceChildren(hoursWorkspace({event,actor:'synthetic-super',superAdmin:true,state:{},onSaved:async()=>{}}));
  }else{
   const {activityFinalHoursWorkspace}=await import('/app/console/pages/activity-final-hours-workspace.js');
   const {request}=await import('/app/core/api.js');
   const state={name:'合成补录活动',token:'first-token',status:'review',canEdit:true,rows:[],positions:[{id:event._id,name:'合成场地 · 上午',event}]};
   const editor=activityFinalHoursWorkspace({initial:state,downloadUrl:'/synthetic-manual-final.xlsx',load:async()=>({...state,rows:[{id:'manual-reg',name:'合成补录',studentId:'00123456',department:'合成学院',decision:'pass',serviceHours:2,trainingHours:1,travelHours:0}]}),addParticipant:body=>request('/api/volunteer/workflow/events/manual-event/final-hours-participants',{method:'POST',body})});main.replaceChildren(editor.node);
  }
 },{event,kind});
 await page.getByRole('button',{name:'手动添加人员',exact:true}).click();
 const dialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'手动添加时长人员',exact:true})});
 await dialog.getByLabel(/^姓名/).fill('合成补录');await dialog.getByLabel(/^学号/).fill('00123456');await dialog.getByLabel(/^院系/).fill('合成学院');await dialog.getByLabel(/^补录依据/).fill('合成现场核验名单');
 await dialog.getByLabel('已核对实际服务及补录依据',{exact:true}).check();
 await page.screenshot({path:info.outputPath(`${kind}-manual-hours.png`),animations:'disabled'});
 await dialog.getByRole('button',{name:'添加人员',exact:true}).click();await expect(dialog).toContainText('填写内容已保留');
 await expect(dialog.getByLabel(/^姓名/)).toBeDisabled();
 await dialog.getByRole('button',{name:'核对并重试',exact:true}).click();await expect(dialog).toHaveCount(0);
 expect(submitted).toHaveLength(2);expect(submitted[1]).toEqual(submitted[0]);expect(submitted[0].studentId).toBe('00123456');expect(submitted[0].evidenceChecked).toBe(true);
 if(kind==='final')expect(submitted[0].token).toBe('first-token');
 await expect(page.locator(':is(td,strong):visible').filter({hasText:/^合成补录$/}).first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

/**
 * 生产事故：同学当天另有一场普通报名，补录被服务端 409 拒绝后窗口锁死——改不了内容，
 * 也加不了别人。4xx 是业务拒绝（服务端在写入前就抛出了），必须放开表单并换新的
 * requestId；只有写入可能已发生的失败才需要「核对并重试」。
 */
test('a definitive business rejection keeps the form editable so another person can be added',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const event={_id:'reject-event',活动ID:'reject-code',活动名称:'合成补录拒绝',状态:'进行中',地点:'合成场地',报名日期:'2026-11-22',
  报名时段:'14:00:00-16:00:00',岗位:'服务岗',工作内容:'合成服务',服务时长:2,培训时长:1,交通时长:0,报名页配置:JSON.stringify({})};
 const submitted=[];
 await page.route('**/workflow/events/reject-event/final-hours-participants',async route=>{
  const body=route.request().postDataJSON();submitted.push(body);
  await route.fulfill(body.studentId==='00123456'
   ?{status:409,json:{ok:false,message:'该同学在本班次已有报名记录，请修改原记录，不要重复添加'}}
   :{json:{ok:true,result:{id:'reject-reg'}}});
 });
 await page.goto('/console/events');
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();await page.waitForLoadState('networkidle');
 await page.evaluate(async({event})=>{
  const main=document.getElementById('main');
  const {activityFinalHoursWorkspace}=await import('/app/console/pages/activity-final-hours-workspace.js');
  const {request}=await import('/app/core/api.js');
  const state={name:'合成补录拒绝',token:'reject-token',status:'review',canEdit:true,rows:[],positions:[{id:event._id,name:'服务岗 · 2026-11-22 14:00:00-16:00:00 · 合成场地',event}]};
  const editor=activityFinalHoursWorkspace({initial:state,downloadUrl:'/synthetic-reject-final.xlsx',load:async()=>({...state}),
   addParticipant:body=>request('/api/volunteer/workflow/events/reject-event/final-hours-participants',{method:'POST',body})});
  main.replaceChildren(editor.node);
 },{event});
 await page.getByRole('button',{name:'手动添加人员',exact:true}).click();
 const dialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'手动添加时长人员',exact:true})});
 await dialog.getByLabel(/^姓名/).fill('合成补录');await dialog.getByLabel(/^学号/).fill('00123456');await dialog.getByLabel(/^院系/).fill('合成学院');
 await dialog.getByLabel(/^补录依据/).fill('合成现场核验名单');await dialog.getByLabel('已核对实际服务及补录依据',{exact:true}).check();
 await dialog.getByRole('button',{name:'添加人员',exact:true}).click();
 await expect(dialog).toContainText('请修改原记录');
 // 表单必须仍可编辑，主按钮也必须回到「添加人员」而不是「核对并重试」。
 await expect(dialog.getByLabel(/^姓名/)).toBeEnabled();
 await expect(dialog.getByLabel(/^补录依据/)).toBeEnabled();
 await expect(dialog.getByRole('button',{name:'添加人员',exact:true})).toBeEnabled();
 await dialog.getByLabel(/^姓名/).fill('另一位合成同学');await dialog.getByLabel(/^学号/).fill('00654321');
 await dialog.getByRole('button',{name:'添加人员',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 expect(submitted).toHaveLength(2);
 // 被拒那次必须换掉 requestId：复用同一个会被服务端判成「补录请求内容冲突」。
 expect(submitted[0].requestId).not.toBe(submitted[1].requestId);
 expect(submitted[1]).toMatchObject({studentId:'00654321',name:'另一位合成同学'});
});

/**
 * 分岗位活动：所有岗位行共用同一个「地点」，补录下拉曾经以地点打头，多个选项显示成
 * 同一串文字，操作人只能顺着默认值提交，整批补录就全记在第一岗位。
 * 这里验证：默认不选、未选拦截、选中后按所选岗位提交。
 */
test('a multi-position project asks for the position instead of defaulting to the first one',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const shared={活动名称:'合成分岗位活动',状态:'进行中',地点:'南京大学仙林校区',报名日期:'2026-11-22',
  报名时段:'14:00:00-16:00:00',工作内容:'合成服务',服务时长:2,培训时长:1,交通时长:0,报名页配置:JSON.stringify({})};
 const first={...shared,_id:'pos-1',活动ID:'multi-code-1',岗位:'第一打卡点'};
 const second={...shared,_id:'pos-2',活动ID:'multi-code-2',岗位:'第二打卡点',服务时长:3,
  报名时段:'2026-11-22 14:00:00 — 2026-11-22 17:00:00'};
 const submitted=[];
 await page.route('**/workflow/events/multi-event/final-hours-participants',async route=>{
  submitted.push(route.request().postDataJSON());await route.fulfill({json:{ok:true,result:{id:'multi-reg'}}});
 });
 await page.goto('/console/events');
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();await page.waitForLoadState('networkidle');
 await page.evaluate(async({first,second})=>{
  const main=document.getElementById('main');
  const {activityFinalHoursWorkspace}=await import('/app/console/pages/activity-final-hours-workspace.js');
  const {request}=await import('/app/core/api.js');
  const {positionOptionLabel}=await import('/app/shared/activity-running.js');
  const state={name:'合成分岗位活动',token:'multi-token',status:'review',canEdit:true,rows:[],
   positions:[first,second].map(event=>({id:event._id,name:positionOptionLabel(event),event}))};
  const editor=activityFinalHoursWorkspace({initial:state,downloadUrl:'/synthetic-multi-final.xlsx',
   load:async()=>({...state}),addParticipant:body=>request('/api/volunteer/workflow/events/multi-event/final-hours-participants',{method:'POST',body})});
  main.replaceChildren(editor.node);
 },{first,second});
 await page.getByRole('button',{name:'手动添加人员',exact:true}).click();
 const dialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'手动添加时长人员',exact:true})});
 // 默认必须是空选择：不能悄悄落在第一岗位。
 const trigger=dialog.getByRole('combobox',{name:'实际服务岗位'});
 await expect(trigger).toContainText('请选择实际岗位');
 // 未选岗位时不给提交，也不渲染一份没有岗位依据的时长明细。
 await dialog.getByLabel(/^姓名/).fill('合成补录');await dialog.getByLabel(/^学号/).fill('00123456');
 await dialog.getByLabel(/^院系/).fill('合成学院');await dialog.getByLabel(/^补录依据/).fill('合成现场核验名单');
 await dialog.getByLabel('已核对实际服务及补录依据',{exact:true}).check();
 await dialog.getByRole('button',{name:'添加人员',exact:true}).click();
 await expect(dialog).toContainText('请选择实际服务岗位后再提交');
 expect(submitted).toHaveLength(0);
 // 点选岗位前也可能先填写成员和依据。再次打开仍需显式选岗并重新核验。
 await page.keyboard.press('Escape');
 const prompt=page.getByRole('dialog').filter({hasText:'关闭人员补录窗口？'});
 await expect(prompt).toContainText('本次填写保留在当前浏览器会话中');
 await prompt.getByRole('button',{name:'关闭窗口',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await page.getByRole('button',{name:'手动添加人员',exact:true}).click();
 await expect(dialog.getByLabel(/^姓名/)).toHaveValue('合成补录');
 await expect(dialog.getByLabel(/^学号/)).toHaveValue('00123456');
 await expect(dialog.getByLabel(/^院系/)).toHaveValue('合成学院');
 await expect(dialog.getByLabel(/^补录依据/)).toHaveValue('合成现场核验名单');
 await expect(trigger).toContainText('请选择实际岗位');
 await expect(dialog.getByLabel(/^志愿者具体工作内容/)).toHaveCount(0);
 await expect(dialog.getByLabel('已核对实际服务及补录依据',{exact:true})).not.toBeChecked();
 // 选第二岗位后提交，payload 必须带所选岗位而不是第一岗位。
 await trigger.click();
 await page.getByRole('option',{name:/第二打卡点/}).click();
 await expect(trigger).toContainText('第二打卡点 · 2026-11-22 14:00—17:00');
 await expect(dialog.getByLabel(/^志愿者具体工作内容/)).toHaveValue('合成服务');
 await dialog.getByLabel('已核对实际服务及补录依据',{exact:true}).check();
 await dialog.getByRole('button',{name:'添加人员',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 expect(submitted).toHaveLength(1);
 expect(submitted[0].eventId).toBe('pos-2');
 expect(submitted[0].details.serviceHours).toBe('3');
 expect(submitted[0].details.dates).toBe('2026-11-22 14:00—17:00');
});

test('wrapped positions keep their opening side when the list scrolls',async({page})=>{
 await page.setViewportSize({width:412,height:800});
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.goto('/console/events');
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();
 const sides=await page.evaluate(async()=>{
  const {selectMenu}=await import('/app/ui/select.js');
  const control=document.createElement('select');
  control.id='wrapped-position';
  control.add(new Option('请选择实际岗位',''));
  for(const id of ['第一','第二'])control.add(new Option(`${id}打卡点 · 2026-11-22 14:00—17:00 · 南京大学仙林校区`,id));
  const {node}=selectMenu(control,'合成补录岗位');
  // 窄控件使岗位文字换行，底部仅能放下未换行时的列表。
  Object.assign(node.style,{position:'fixed',left:'16px',bottom:'170px',width:'230px'});
  document.body.append(node);
  node.querySelector('[role=combobox]').click();
  const popup=node.querySelector('[popover]');
  const before=popup.dataset.side;
  document.dispatchEvent(new Event('scroll'));
  return [before,popup.dataset.side];
 });
 expect(sides).toEqual(['top','top']);
 await page.getByRole('option',{name:/第二打卡点/}).click();
 await expect(page.getByRole('combobox',{name:'合成补录岗位'})).toContainText('第二打卡点');
});

test('searchable positions keep the keyboard choice visible across reopening, filtering and zoom',async({page})=>{
 await page.setViewportSize({width:412,height:400});
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.goto('/console/events');
 await expect(page.locator('.activity-v2-card').first()).toBeVisible();
 await page.evaluate(async()=>{
  const {selectMenu}=await import('/app/ui/select.js');
  const control=document.createElement('select');
  control.id='searchable-position';
  for(let i=1;i<=32;i++)control.add(new Option(`第${i}打卡点 · 2026-11-22 14:00—17:00 · 南京大学仙林校区`,String(i)));
  control.selectedIndex=28;
  const {node}=selectMenu(control,'长列表岗位');
  Object.assign(node.style,{position:'fixed',left:'16px',top:'150px',width:'230px'});
  document.body.append(node);
 });
 const trigger=page.getByRole('combobox',{name:'长列表岗位'});
 const search=page.getByRole('searchbox',{name:'搜索长列表岗位'});
 const popup=page.locator('.select-menu__popup').filter({has:search});
 const selected=page.getByRole('option',{name:/第29打卡点/});
 await trigger.press('Enter');
 await expect(search).toBeFocused();
 await expect(selected).toBeInViewport({ratio:0.95});
 await search.press('Escape');
 await expect(trigger).toBeFocused();
 // 下方放得下上次的受限高度，但完整的长列表应向上展开。
 await page.setViewportSize({width:412,height:800});
 await trigger.evaluate(button=>{button.parentElement.style.top='520px';});
 await trigger.press('Enter');
 await expect(popup).toHaveAttribute('data-side','top');
 await expect(selected).toBeInViewport({ratio:0.95});
 await search.fill('第12打卡点');
 await expect(popup.getByRole('option')).toHaveCount(1);
 await expect(popup).toHaveAttribute('data-side','bottom');
 await search.fill('');
 await expect(popup).toHaveAttribute('data-side','top');
 await trigger.evaluate(button=>{
  Object.assign(button.parentElement.style,{top:'310px',zoom:'1.25'});
  window.dispatchEvent(new Event('resize'));
 });
 const bounds=await popup.evaluate(menu=>{
  const rect=menu.getBoundingClientRect(),anchor=menu.parentElement.querySelector('[role=combobox]').getBoundingClientRect();
  return {leftOffset:Math.abs(rect.left-anchor.left),widthDiff:Math.abs(rect.width-anchor.width),inside:rect.top>=0&&rect.bottom<=innerHeight};
 });
 expect(bounds.leftOffset).toBeLessThan(1);
 expect(bounds.widthDiff).toBeLessThan(1);
 expect(bounds.inside).toBe(true);
 await search.press('ArrowDown');
 await expect(page.getByRole('option',{name:/第30打卡点/})).toBeInViewport({ratio:0.95});
 await search.press('Enter');
 await expect(trigger).toContainText('第30打卡点');
 await expect(trigger).toBeFocused();
});
