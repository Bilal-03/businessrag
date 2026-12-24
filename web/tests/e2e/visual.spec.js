import { expect, test } from '@playwright/test';
import { openAuthenticatedApp, openAuthenticatedChat } from './fixtures';

test('public landing visual baseline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/Less document confusion/})).toBeVisible();
  await expect(page).toHaveScreenshot('public-landing.png',{fullPage:true});
});

test('public evidence and action review visual baseline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/#demo');
  await page.getByRole('checkbox',{name:/Client onboarding brief/}).check();
  await page.getByRole('button',{name:'Analyze selected document'}).click();
  await page.getByText('Evidence 2 · page 2',{exact:true}).click();
  await page.getByRole('button',{name:'Review & save',exact:true}).first().click();
  await expect(page).toHaveScreenshot('public-action-review.png',{fullPage:true});
});

test('authenticated dashboard workspace visual baseline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAuthenticatedApp(page);
  await expect(page.locator('main#main-content')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  const sidebarLogo = page.locator('.sidebar-logo img[alt="BizGuide AI"]');
  if (await sidebarLogo.count()) {
    await expect(sidebarLogo).toHaveAttribute('src', '/brand/bizguide-ai-logo-light-compact.svg');
    await expect(sidebarLogo).toBeVisible();
  }
  await expect(page).toHaveScreenshot('dashboard-workspace.png', { fullPage: true });
});

test('authenticated chat workspace visual baseline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAuthenticatedChat(page);
  await expect(page.getByRole('heading', { name: 'From a document to a clear next step' })).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page).toHaveScreenshot('chat-workspace.png', { fullPage: true });
});

test('about page uses only the approved primary brand lockup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAuthenticatedApp(page);

  const openNavigation = page.getByRole('button', { name: 'Open navigation' });
  if (await openNavigation.isVisible()) {
    await openNavigation.click();
    await page.getByRole('complementary', { name: 'Workspace navigation' })
      .getByRole('button', { name: 'Settings' })
      .click();
  } else {
    await page.getByRole('button', { name: 'Settings' }).click();
  }

  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  const aboutTab = page.getByRole('tab', { name: 'About' });
  const aboutAccordion = page.getByRole('button', { name: 'About' });
  if (await aboutTab.count()) {
    await aboutTab.click();
  } else {
    await aboutAccordion.click();
  }

  const primaryLockup = page.locator('.brand-primary-preview');
  await expect(primaryLockup).toBeVisible();
  await expect(primaryLockup.locator('img[src="/brand/bizguide-ai-logo-light.svg"]')).toBeVisible();
  await expect(page.locator('img[src="/brand/bizguide-ai-brand-board.png"]')).toHaveCount(0);
  await expect(primaryLockup).toHaveScreenshot('about-primary-logo.png');
});
