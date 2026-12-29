import { test, expect } from '@playwright/test';

const dismiss = page => page.getByRole('dialog', { name: '首次登录请注册', exact: true })
  .getByRole('button', { name: '继续登录', exact: true });
const afterFocus = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

test.beforeEach(async ({ page }) => {
  await page.request.post('/api/auth/logout');
  await page.goto('/login');
});

test('student ID gets desktop autofocus after dismissal and on repeat visits, without opening a mobile keyboard', async ({ page, isMobile }) => {
  const username = page.getByPlaceholder('请输入本人学号');
  await dismiss(page).click();
  for (const repeat of [false, true]) {
    if (repeat) await page.reload();
    await expect(username).toBeVisible();
    await afterFocus(page);
    if (isMobile) await expect(username).not.toBeFocused();
    else await expect(username).toBeFocused();
  }
});

test('selecting the password before the next frame keeps typed text out of the student ID', async ({ page }) => {
  // A fast selection can happen before the deferred focus request from the dialog runs.
  await dismiss(page).evaluate(button => {
    button.click();
    document.querySelector('input[name="password"]').focus();
  });
  await afterFocus(page);
  const password = page.locator('input[name="password"]');
  await expect(password).toBeFocused();
  await page.keyboard.insertText('synthetic-only');
  await expect(password).toHaveValue('synthetic-only');
  await expect(page.getByPlaceholder('请输入本人学号')).toHaveValue('');
});

test('a manually focused link takes priority over delayed login autofocus', async ({ page }) => {
  await dismiss(page).evaluate(button => {
    button.click();
    document.querySelector('a[href="/reset-password"]').focus();
  });
  await afterFocus(page);
  await expect(page.getByRole('link', { name: '忘记密码' })).toBeFocused();
});

test('a login view that has already left the page receives no delayed focus request', async ({ page }) => {
  const attempts = await dismiss(page).evaluate(async button => {
    const input = document.querySelector('input[name="username"]');
    let calls = 0;
    input.focus = () => { calls++; };
    button.click();
    document.getElementById('main').replaceChildren();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return calls;
  });
  expect(attempts).toBe(0);
});
