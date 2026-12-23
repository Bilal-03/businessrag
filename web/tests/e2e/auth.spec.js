import { test, expect } from '@playwright/test';
import { installMocks } from './fixtures';

test('shows the sign-in experience and completes authentication', async ({ page }) => {
  await installMocks(page, { authenticated: false });
  await page.goto('/#workspace');

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByLabel('Email Address').fill('e2e@example.com');
  await page.getByLabel('Password', { exact: true }).fill('safe-test-password');
  await page.getByRole('button', { name: 'Sign In' }).click();

  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sign out e2e@example.com/i })).toBeVisible();
});

test('supports /login and /signup routes, clears stale errors on switch, and shows password toggle', async ({ page }) => {
  await installMocks(page, { authenticated: false });
  await page.goto('/signup');

  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.locator('#auth-password')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(page.locator('#auth-password')).toHaveAttribute('type', 'password');

  await page.route('**/auth/v1/token**', route => route.abort('failed'));
  await page.getByLabel('Email Address').fill('e2e@example.com');
  await page.getByLabel('Password', { exact: true }).fill('safe-test-password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to reach the authentication service');

  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
});

test('supports password reset flow and routes auth callback errors to Auth screen', async ({ page }) => {
  await installMocks(page, { authenticated: false });
  await page.goto('/#error=access_denied&error_description=Email+link+is+invalid+or+has+expired');

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Email link is invalid or has expired');

  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Email Address').fill('e2e@example.com');
  await page.getByRole('button', { name: 'Send Reset Link' }).click();
  await expect(page.getByRole('status')).toContainText('password reset link is on its way');
});

test('mobile auth places the sign-in form above the fold', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMocks(page, { authenticated: false });
  await page.goto('/login');

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  const signInBox = await page.getByRole('button', { name: 'Sign In' }).boundingBox();
  expect(signInBox).not.toBeNull();
  expect(signInBox.y + signInBox.height).toBeLessThanOrEqual(844);
});
