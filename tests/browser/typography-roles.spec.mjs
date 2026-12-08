import {test,expect} from '@playwright/test';

test('Chinese roles use installed system stacks without packaged web fonts',async({page},info)=>{
 await page.goto('/design/typography.html');
 await page.evaluate(()=>document.fonts.ready);
 await expect(page.locator('h1').first()).toHaveCSS('font-family',/Times New Roman.*Songti SC/);
 await expect(page.locator('#information-sample')).toHaveCSS('font-family',/Times New Roman.*Songti SC/);
 await expect(page.locator('#annotation-sample')).toHaveCSS('font-family',/Times New Roman.*Kaiti SC/);
 const loaded=await page.evaluate(()=>Array.from(document.fonts).filter(f=>f.status==='loaded').map(f=>f.family));
 for(const family of ['NJU Heading','NJU Information','NJU Annotation'])expect(loaded.map(x=>x.replaceAll('"',''))).not.toContain(family);
 expect(await page.evaluate(()=>performance.getEntriesByType('resource').filter(entry=>/\.woff2(?:$|\?)/.test(entry.name)).length)).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('typography-roles.png'),fullPage:true});
});

test('unavailable activity images do not erase category symbols or block navigation',async({page})=>{
 await page.route('**/*.woff2',route=>route.abort());
 await page.route('**/assets/activity-icons/**',route=>route.abort());
 await page.goto('/events');
 await expect(page.locator('svg.activity-emblem').first()).toBeVisible();
 expect(await page.locator('svg.activity-emblem').first().evaluate(el=>el.getBBox().width)).toBeGreaterThan(40);
 await expect(page.locator('.event-row__action').first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('console and public plazas share the editorial typography roles', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-super' } });
  await page.route('**/api/reimbursements/config', route => route.fulfill({ json: { available: true, workflow: {
    version: 3, permissions: ['final', 'view', 'payment'], financeWorkspace: true, ledger: true,
    activityReview: true, paymentRegistration: true,
  } } }));
  await page.route('**/api/reimbursements/finance', route => route.fulfill({ json: {
    items: [], activities: [], batches: [], operator: { name: '合成财务' }, permissions: { edit: true, pay: true, view: true },
  } }));
  await page.goto('/console/reimbursements');
  await expect(page.getByRole('heading', { name: '终审财务工作台', exact: true })).toBeVisible();
  const consoleFonts = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.console'));
    return { heading: style.getPropertyValue('--font-heading'), ui: style.getPropertyValue('--font-ui') };
  });
  expect(consoleFonts.heading).toContain('Songti SC');
  expect(consoleFonts.ui).toContain('PingFang SC');
  for (const path of ['/console/overview', '/console/materials', '/console/gallery']) {
    await page.goto(path);
    await expect(page.locator('#boot-screen')).toHaveCount(0);
    await expect(page.locator('.console')).toBeVisible();
    const role = await page.evaluate(() => {
      const consoleNode = document.querySelector('.console');
      const style = getComputedStyle(consoleNode);
      const pageHead = consoleNode.querySelector('h1');
      return {
        heading: style.getPropertyValue('--font-heading'),
        ui: style.getPropertyValue('--font-ui'),
        pageHead: pageHead ? getComputedStyle(pageHead).fontFamily : '',
      };
    });
    expect(role.heading).toContain('Songti SC');
    expect(role.ui).toContain('PingFang SC');
    if (role.pageHead) expect(role.pageHead).toContain('Songti SC');
  }

  for (const path of ['/outreach', '/materials', '/community', '/showcase', '/morning']) {
    await page.goto(path);
    await expect(page.locator('#boot-screen')).toHaveCount(0);
    const role = await page.evaluate(() => {
      const target = document.querySelector('.outreach-page,.materials-page,.community-view,.showcase-page,.morning-view');
      const ui = getComputedStyle(document.querySelector('.portal'));
      return {
        sans: ui.getPropertyValue('--font-ui'),
        serif: ui.getPropertyValue('--font-heading'),
        body: target ? getComputedStyle(target).fontFamily : '',
        heading: target && target.querySelector('h1') ? getComputedStyle(target.querySelector('h1')).fontFamily : '',
      };
    });
    expect(role.sans).toContain('PingFang SC');
    expect(role.serif).toContain('Songti SC');
    if (role.body) expect(role.body).toContain('Times New Roman');
    if (role.heading) expect(role.heading).toContain('Songti SC');
  }
  await page.goto('/events');
  await expect(page.locator('.events-hero h1')).toHaveCSS('font-family', /Events Serif/);
});
