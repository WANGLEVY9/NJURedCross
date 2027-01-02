import {test,expect} from '@playwright/test';
import sharp from 'sharp';
import {randomBytes} from 'node:crypto';

test.skip(process.env.PREVIEW_SPECIAL_ACTIVITIES!=='1','Run against the opt-in synthetic special activities fixture.');

test('completed-service registration uploads proof and preserves time and position in the admin table and export',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 await page.goto('/events/workflow:'+manifest.provinceId);
 await expect(page.getByRole('heading',{name:'省血液献血车 · 服务登记',exact:true})).toBeVisible();
 const serviceDate=test.info().project.name==='mobile-chromium'?'2026-11-08':'2026-11-10';
 await page.getByLabel('服务日期').fill(serviceDate);
 await page.getByLabel('服务开始时间').fill('09:30');
 await page.getByLabel('服务结束时间').fill('13:30');
 await page.getByRole('combobox',{name:'服务岗位',exact:true}).click();
 await page.getByRole('option',{name:'大行宫献血车',exact:true}).click();
 const buffer=await sharp(randomBytes(1024*768*3),{raw:{width:1024,height:768,channels:3}}).png().toBuffer();
 await page.getByLabel('签到凭证',{exact:true}).setInputFiles({name:'synthetic-proof.png',mimeType:'image/png',buffer});
 await page.getByText('本人确认填写信息真实，并同意用于志愿服务登记与核验。',{exact:true}).click();
 const submitted=page.waitForResponse(r=>r.url().includes('/registry-certificate?')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'提交登记',exact:true}).click();
 const response=await submitted,payload=await response.json();expect(response.status()).toBe(201);expect(payload.ok).toBe(true);
 const proof=await page.request.get('/api/portal/workflow/registrations/'+encodeURIComponent(payload.result.code)+'/registry-certificate');expect(proof.ok()).toBe(true);expect(proof.headers()['content-type']).toMatch(/^image\//);expect((await proof.body()).length).toBeGreaterThan(300*1024);
 await expect(page.getByRole('cell',{name:'09:30–13:30',exact:true}).first()).toBeVisible();
 await expect(page.getByRole('cell',{name:'大行宫献血车',exact:true}).first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:test.info().outputPath('registry-form.png'),fullPage:true});
 await page.goto('/console/events?event='+manifest.provinceId);
 await expect(page.getByRole('button',{name:'登记记录',exact:true})).toBeVisible();
 await expect(page.locator('.registry-workspace-summary')).toContainText('登记记录');
 await expect(page.getByRole('searchbox',{name:'搜索登记记录'})).toBeVisible();
 await expect(page.getByRole('cell',{name:'09:30–13:30',exact:true}).first()).toBeVisible();
 await page.getByRole('searchbox',{name:'搜索登记记录'}).fill('大行宫');
 // A pending row carries its own decision controls; batch mode is no longer the only way to verify.
 const pendingRow=page.locator('.registry-table tbody tr').filter({hasText:'大行宫'}).filter({hasText:serviceDate});
 await expect(pendingRow).toHaveCount(1);
 await expect(pendingRow.getByRole('button',{name:'核验',exact:true})).toBeVisible();
 await expect(pendingRow.getByRole('button',{name:'退回',exact:true})).toBeVisible();
 await expect(pendingRow.getByRole('button',{name:'查看凭证',exact:true})).toBeVisible();
 await page.locator('.registry-table').evaluate(el=>{el.scrollLeft=el.scrollWidth;});
 await page.screenshot({path:test.info().outputPath('registry-row-actions.png'),fullPage:true});
 await pendingRow.getByRole('button',{name:'核验',exact:true}).click();
 const decision=page.locator('.drawer, .sheet');
 await expect(decision.getByLabel('处理说明')).toHaveValue('服务登记与签到凭证一致，核验通过');
 await decision.getByRole('button',{name:'确认',exact:true}).click();
 await expect(pendingRow).toContainText('已核验');
 await page.getByRole('button',{name:'批量操作',exact:true}).click();
 await expect(page.getByRole('button',{name:'核验通过所选',exact:true})).toBeVisible();
 await page.screenshot({path:test.info().outputPath('registry-admin.png'),fullPage:true});
 const exportPath='/api/volunteer/workflow/events/'+manifest.provinceId+'/registry-export.xlsx';
 const preflight=await page.request.head(exportPath);
 expect(preflight.status()).toBe(200);
 expect(preflight.headers()['content-type']).toContain('spreadsheetml.sheet');
 expect((await preflight.body()).length).toBe(0);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'导出当前项目',exact:true}).click()]);
 expect(await download.failure()).toBeNull();
 expect(download.suggestedFilename()).toMatch(/登记记录\.xlsx$/);
 const exported=await page.request.get(exportPath);
 expect(exported.ok()).toBe(true);
 const {default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(await exported.body());
 const values=book.worksheets[0].getSheetValues();expect(JSON.stringify(values)).toContain('09:30–13:30');expect(JSON.stringify(values)).toContain('大行宫献血车');
});

test('component donation has proof upload and recurring duty is controlled in the administrator centre',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 await page.goto('/events/workflow:'+manifest.componentId);
 await expect(page.getByLabel('献血证截图或照片',{exact:true})).toBeVisible();
 await expect(page.getByLabel(/当天实际献血时长/)).toHaveCount(0);
 await expect(page.getByRole('spinbutton',{name:/献血量/})).toBeVisible();
 await expect(page.getByText('本页不办理献血预约。',{exact:false})).toBeVisible();
 expect(await page.locator('.registry-introduction a').count()).toBe(0);
 await page.goto('/console/admin');
 await expect(page.locator('.admin-card--special .admin-action')).toHaveCount(3);
 await page.locator('.admin-card--special').screenshot({path:test.info().outputPath('special-tools.png')});
 await page.getByRole('button',{name:'省红会组宣部值班',exact:true}).click();
 await expect(page.getByRole('button',{name:'暂停新报名',exact:true})).toBeVisible();
 await expect(page.getByText('周一至周五，09:00–12:00、14:00–17:00，每班2人。',{exact:false})).toBeVisible();
 await page.screenshot({path:test.info().outputPath('recurring-duty.png'),fullPage:true});
 await page.getByRole('button',{name:'暂停新报名',exact:true}).click();
 await page.goto('/console/admin');
 await page.getByRole('button',{name:'省红会组宣部值班',exact:true}).click();
 await expect(page.getByRole('button',{name:'启用常态排班',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'启用常态排班',exact:true}).click();
 const catalog=await (await page.request.get('/api/volunteer/workflow/catalog')).json();
 const duty=catalog.events.find(e=>e['活动名称']==='省红会组宣部值班');expect(duty).toBeTruthy();expect(duty['容量']).toBe('2');
 await page.goto('/console/events?event='+duty._id+'&rosterView=board');
 await expect(page.locator('.special-schedule-grid')).toBeVisible();
 await expect(page.locator('.special-schedule-grid')).toContainText('组宣部');
 for(const weekday of ['周一','周二','周三','周四','周五'])await expect(page.locator('.special-schedule-grid')).toContainText(weekday);
 await page.screenshot({path:test.info().outputPath('recurring-duty-board.png'),fullPage:true});
});


test('recurring duty appears once in the square and uses the blood-style five-day weekly calendar',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const catalogue=await (await page.request.get('/api/public/events')).json();
 const duties=catalogue.events.filter(e=>e.recurringDuty);expect(duties).toHaveLength(1);
 expect(duties[0].longTerm).toBe(true);
 await page.goto('/events/'+duties[0].eventId);
 const calendar=page.getByRole('region',{name:'组宣部值班周日历'});
 // A labelled section has region semantics and shares the same booking component as blood shifts.
 await expect(calendar).toBeVisible();
 await expect(calendar.locator('[aria-label="岗位筛选"]')).toHaveCount(0);
 await expect(calendar.getByText('服务岗位',{exact:true})).toHaveCount(0);
 await expect(calendar.locator('.blood-calendar__date')).toHaveCount(5);
 await expect(calendar.locator('.blood-calendar__slot')).toHaveCount(10);
 await expect(calendar.locator('[data-state="closed"]')).not.toHaveCount(0);
 const next=calendar.getByRole('button',{name:'下周',exact:true});await next.click();
 await expect(calendar.locator('.blood-calendar__slot')).toHaveCount(10);
 await expect(calendar.locator('[data-state="closed"]')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 const upcoming=calendar.locator('.blood-calendar__slot').filter({hasText:'09:00'}).first();await upcoming.click();
 await expect(page.locator('.booking-appointment__copy')).toContainText('2026-11-16');
 await expect(page.getByRole('heading',{name:'我的心愿清单',exact:true})).toBeVisible();
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:test.info().outputPath('duty-public-calendar.png'),fullPage:true});
});


test('all scheduling types use public weekly calendars and keep only useful position filters',async({page})=>{
 test.setTimeout(90_000);
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 expect(new Set(manifest.scheduleExamples.map(e=>e.type)).size).toBe(3);
 for(const example of manifest.scheduleExamples){
  await page.goto('/events/workflow:'+example.id);
  const calendar=page.getByRole('region',{name:'排班活动周日历'});
  await expect(calendar).toBeVisible();
  await expect(page.locator('.ordinary-sessions')).toHaveCount(0);
  await expect(calendar.locator('.blood-calendar__date')).toHaveCount(7);
  if(example.positions===1)await expect(calendar.locator('[aria-label="岗位筛选"]')).toHaveCount(0);
  else{
   await expect(calendar.locator('[aria-label="岗位筛选"]')).toBeVisible();
   await calendar.getByRole('radio',{name:'仙林校医院',exact:true}).click();
   for(const location of await calendar.locator('.blood-slot-location').allTextContents())expect(location).toBe('仙林校医院');
  }
  await calendar.locator('.blood-calendar__slot[data-state="available"]').first().click();
  await page.getByText('我已阅读参与须知',{exact:true}).click();
  await expect(page.getByRole('button',{name:'确认报名此班次',exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:test.info().outputPath('public-'+example.type+'-'+example.positions+'.png'),fullPage:true});
 }
});

test('all schedules open in list view and support boards for signup, attendance and final hours',async({page})=>{
 test.setTimeout(90_000);
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 for(const example of [...manifest.scheduleExamples,...manifest.scheduleReadOnlyExamples]){
  await page.goto('/console/events?event='+example.id+(example.status==='已结束'?'&history=1':''));
  // Registration and attendance share the compact list preference. Hours
  // for scheduled sessions still default to their own weekly board.
  const toggle=page.getByRole('button',{name:'切换为排班看板',exact:true});
  await expect(toggle).toBeVisible();
  await expect(page.locator('.special-schedule-grid')).toHaveCount(0);
  await toggle.click();
  await expect(page.locator('.special-schedule-grid')).toBeVisible();
  await expect(page.locator('.special-schedule-grid .blood-card-grid__heading')).toHaveCount(7);
  await page.getByRole('button',{name:'签到与初审',exact:true}).click();
  await expect(page.getByRole('region',{name:'签到审核排班看板'}).locator('.special-schedule-grid')).toBeVisible();
  await page.getByRole('button',{name:'终审与导出',exact:true}).click();
  await expect(page.getByRole('region',{name:'时长审核排班看板'}).locator('.special-schedule-grid')).toBeVisible();
  await expect(page.getByRole('button',{name:'切换为列表',exact:true})).toBeVisible();
  await page.screenshot({path:test.info().outputPath('admin-hours-'+example.type+'-'+example.positions+'.png'),fullPage:true});
 }
});


test('running and finished schedule details retain a read-only weekly calendar',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 for(const example of manifest.scheduleReadOnlyExamples){
  await page.goto('/events/workflow:'+example.id);
  const calendar=page.getByRole('region',{name:'排班活动周日历'});
  await expect(calendar).toBeVisible();
  await expect(calendar.locator('.blood-calendar__date')).toHaveCount(7);
  await expect(calendar.locator('.blood-calendar__slot')).toHaveCount(2);
  await expect(calendar.locator('.blood-calendar__slot[data-state="available"]')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'确认报名此班次',exact:true})).toHaveCount(0);
 }
});


test('registry projects use signup phase while keeping direct registration and the end action',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 const catalogue=await (await page.request.get('/api/public/events')).json();
 expect(catalogue.events.filter(e=>e.registryType).every(e=>e.status==='报名中')).toBe(true);
 for(const id of [manifest.provinceId,manifest.componentId]){
  await page.goto('/console/events?event='+id);
  await expect(page.locator('.activity-v2-heading [aria-current="step"]')).toHaveText('报名中');
  await expect(page.getByRole('button',{name:'归档项目',exact:true})).toBeVisible();
  // Conditional stage actions must disappear without leaving a text "null" in the toolbar.
  const toolbar=page.locator('.registry-stage-nav');
  await expect(toolbar).not.toContainText('null');
  await expect(toolbar.getByRole('button',{name:'修改活动信息',exact:true})).toBeVisible();
  await expect(toolbar.getByRole('button',{name:'查看活动信息',exact:true})).toBeVisible();
  await page.goto('/events/workflow:'+id);
  await expect(page.getByRole('button',{name:'提交登记',exact:true})).toBeEnabled();
 }
});

test('registry toolbar hides conditional actions for ended projects',async({page})=>{
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 const toolbar=page.locator('.registry-stage-nav');
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const url='/console/events?event='+manifest.componentId;
 await page.goto(url);
 await expect(page.getByRole('button',{name:'登记记录',exact:true})).toBeVisible();
 await expect(toolbar).toBeVisible();
 await expect(toolbar).not.toContainText('null');
 // Component donation never uses the historical check-in stage.
 await expect(toolbar.getByRole('button',{name:'历史签到与初审',exact:true})).toHaveCount(0);
 // Projections only: ending the shared synthetic registry would break later tests.
 const markEnded=async route=>{
  const response=await route.fetch(),payload=await response.json();
  for(const event of payload.events||[])if(event._id===manifest.componentId)event['状态']='已结束';
  await route.fulfill({response,json:payload});
 };
 await page.route('**/api/volunteer/workflow/catalog',markEnded);
 await page.route(`**/events/${manifest.componentId}/detail`,markEnded);
 await page.goto(url);
 await expect(page.getByRole('button',{name:'登记记录',exact:true})).toBeVisible();
 await expect(toolbar).not.toContainText('null');
 // An ended registry project is surfaced as archived, and the workbook stays downloadable.
 await expect(page.locator('.registry-workspace-head__state')).toHaveText('已归档');
 await expect(page.getByText('本项目已归档：登记记录、时长与 Excel 导出长期保留，可随时下载。',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'导出当前项目',exact:true})).toBeVisible();
 await expect(toolbar.getByRole('button',{name:'归档项目',exact:true})).toHaveCount(0);
});

test('registry final hours keep approved rows visible after opening the stage',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 const manifest=await (await page.request.get('/preview/special-manifest')).json();
 const event={_id:manifest.provinceId,'活动ID':'E','活动名称':'省血液献血车',状态:'进行中','报名页配置':JSON.stringify({special:{v:1,type:'province-service'}})};
 const registration={_id:'registry-r','报名日期':'2026-11-10','报名时段':'09:00–12:00',姓名:'合成已通过同学',学号:'999990123',院系:'合成院系'};
 const entry={_id:'registry-l','报名行ID':registration._id,'活动ID':'E',姓名:registration.姓名,学号:registration.学号,状态:'已批准',服务时长:4,培训时长:1,交通时长:1,工作内容:'合成登记服务',正式工作日期:'2026-11-10'};
 await page.route('**/events/'+manifest.provinceId+'/hours-review*',route=>route.fulfill({json:{events:[event],registrations:[registration],entries:[entry],rows:[{...registration,院系:'合成院系',具体工作地点:'鼓楼广场献血车',正式工作日期:entry.正式工作日期,服务时长:4,培训时长:1,交通时长:1,志愿者具体工作内容:'合成登记服务'}],groups:[{ids:[entry._id]}],columns:''}}));
 await page.goto('/console/events?event='+manifest.provinceId);
 await expect(page.getByRole('button',{name:'登记记录',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'终审与导出',exact:true}).click();
 const workspace=page.getByRole('region',{name:'时长审核与导出',exact:true});
 await expect(workspace.getByRole('combobox',{name:'状态筛选',exact:true})).toContainText('全部名单');
 await expect(workspace.getByRole('row',{name:/合成已通过同学/})).toBeVisible();
 await expect(workspace.getByRole('button',{name:'导出 Excel',exact:true})).toBeVisible();
});

test('unused duty draft never appears as an activity and manual creation directs to administrator centre',async({page})=>{
 await page.request.post('/api/auth/login',{data:{username:'synthetic-super'}});
 await page.route('**/api/volunteer/workflow/catalog',async route=>{
  const response=await route.fetch(),payload=await response.json();payload.events=payload.events.filter(e=>!JSON.parse(e['报名页配置']||'{}').recurringDuty);
  await route.fulfill({response,json:payload});
 });
 await page.route('**/api/volunteer/workflow/workspace-drafts',async route=>{
  if(route.request().method()!=='GET')return route.continue();
  const response=await route.fetch(),payload=await response.json();payload.drafts.push({id:'synthetic-unused-duty-placeholder',stage:'草稿',content:{name:'省红会组宣部值班',category:'排班专项',region:'nanjing'}});
  await route.fulfill({response,json:payload});
 });
 await page.goto('/console/events');
 await expect(page.locator('.activity-v2-list')).toBeVisible();
 await expect(page.locator('.activity-v2-list .activity-v2-card').filter({hasText:'省红会组宣部值班'})).toHaveCount(0);
 const session=await (await page.request.get('/api/auth/session')).json();
 const rejected=await page.request.post('/api/volunteer/workflow/workspace-drafts',{headers:{'X-CSRF-Token':session.csrfToken},data:{requestId:crypto.randomUUID(),content:{name:'省红会组宣部值班',category:'排班专项',region:'nanjing'}}});
 expect(rejected.status()).toBe(400);expect((await rejected.json()).message).toContain('管理员中心');
});


test('homepage remaining seats exclude the long-term registry placeholder capacity',async({page})=>{
 const catalogue=await (await page.request.get('/api/public/events')).json();
 expect(catalogue.events.some(e=>e.longTerm&&e.remaining>=100000)).toBe(true);
 const overview=await (await page.request.get('/api/public/overview')).json();
 expect(overview.stats.openSeats).toBeLessThan(100000);
 await page.goto('/');
 const remaining=page.locator('.home-impact__item').filter({hasText:'剩余名额'});
 await expect(remaining.locator('b')).toHaveText(String(overview.stats.openSeats));
 await remaining.screenshot({path:test.info().outputPath('remaining-seats.png')});
});
