import { test, expect } from '@playwright/test';
import { BUSINESSES, openAuthenticatedApp } from './fixtures';

test('opens Action Plan in All businesses scope with filters and business badge', async ({ page }) => {
  await openAuthenticatedApp(page);
  await page.getByRole('button', { name: 'Action Plan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Action Plan' })).toBeVisible();

  const businessSelect = page.getByLabel('Filter by business workspace');
  await expect(businessSelect).toHaveValue('');
  await expect(page.getByText('Review GST filing')).toBeVisible();
  await expect(page.locator('.task-badge-business')).toContainText('Acme Courier Services');

  await page.getByLabel('Filter by source').selectOption('document');
  await expect(page.getByText('No actions match the selected filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect(page.getByText('Review GST filing')).toBeVisible();
});

test('switches business context, creates, edits inline, and deletes an action safely', async ({ page }) => {
  await openAuthenticatedApp(page);
  await page.getByRole('button', { name: 'Action Plan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Action Plan' })).toBeVisible();

  const businessSelect = page.getByLabel('Filter by business workspace');
  await expect(businessSelect.locator('option')).toHaveCount(BUSINESSES.length + 1);
  await businessSelect.selectOption(BUSINESSES[1].id);
  await expect(businessSelect).toHaveValue(BUSINESSES[1].id);

  await page.getByLabel('Task title').fill('Confirm courier insurance renewal');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText('Confirm courier insurance renewal')).toBeVisible();

  await page.getByRole('button', { name: 'Edit task Confirm courier insurance renewal' }).click();
  await page.getByLabel('Edit title for Confirm courier insurance renewal').fill('Verify courier policy dates');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Verify courier policy dates')).toBeVisible();

  const deleteButton = page.getByRole('button', { name: 'Delete task Review GST filing' });
  await deleteButton.click();
  await expect(page.getByRole('button', { name: 'Confirm deletion of task Review GST filing' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm deletion of task Review GST filing' }).click();
  await expect(page.getByText('Review GST filing')).not.toBeVisible();
});

test('supports keyboard-accessible Reminders tab with real task titles', async ({ page }) => {
  await openAuthenticatedApp(page);
  await page.getByRole('button', { name: 'Action Plan', exact: true }).click();

  const actionsTab = page.getByRole('tab', { name: /Actions/ });
  const remindersTab = page.getByRole('tab', { name: /Reminders/ });
  await expect(actionsTab).toHaveAttribute('aria-selected', 'true');
  await actionsTab.focus();
  await actionsTab.press('ArrowRight');
  await expect(remindersTab).toHaveAttribute('aria-selected', 'true');

  const taskSelect = page.getByLabel('Link to action');
  await expect(taskSelect.locator('option', { hasText: 'Review GST filing' })).toHaveCount(1);
  await expect(taskSelect.locator('option', { hasText: 'Task 1' })).toHaveCount(0);

  await page.getByLabel('Reminder title').fill('Follow up on GST filing');
  await taskSelect.selectOption('44444444-4444-4444-8444-444444444444');
  await page.getByLabel('Reminder date and time').fill('2026-10-01T10:00');
  await page.getByRole('button', { name: 'Add reminder' }).click();
  await expect(page.getByText('Follow up on GST filing')).toBeVisible();

  await page.getByRole('button', { name: 'Dismiss reminder Follow up on GST filing' }).click();
  await expect(page.getByText('Follow up on GST filing')).not.toBeVisible();
});

test('keeps navigation usable on a mobile viewport with Actions in bottom bar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openAuthenticatedApp(page);

  await expect(page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Action Plan' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const primaryNavigation = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(primaryNavigation).toBeVisible();
  const sidebarLogo = page.locator('.sidebar-logo img[alt="BizGuide AI"]');
  await expect(sidebarLogo).toHaveAttribute('src', '/brand/bizguide-ai-logo-light-compact.svg');
  await expect(sidebarLogo).toBeVisible();
  await primaryNavigation.getByRole('button', { name: 'Businesses', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Businesses' })).toBeVisible();
});

test('exposes settings sections as keyboard-operable tabs', async ({ page }) => {
  await openAuthenticatedApp(page);
  await page.getByRole('button', { name: 'Settings' }).click();

  const profileTab = page.getByRole('tab', { name: 'Profile' });
  const appearanceTab = page.getByRole('tab', { name: 'Appearance' });
  await expect(profileTab).toHaveAttribute('aria-selected', 'true');
  await expect(appearanceTab).toHaveAttribute('aria-selected', 'false');

  await profileTab.press('ArrowRight');
  await expect(appearanceTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toBeVisible();
});

test('switches workspace directly from the header dropdown', async ({ page }) => {
  await openAuthenticatedApp(page);
  const switcher = page.getByRole('button', { name: /Switch workspace/ });
  await expect(switcher).toContainText('Personal workspace');

  await switcher.click();
  const menu = page.getByRole('menu', { name: 'Switch workspace' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitemradio', { name: /Acme Foods Pvt Ltd/ }).click();
  await expect(menu).not.toBeVisible();
  await expect(switcher).toContainText('Acme Foods Pvt Ltd');

  await switcher.click();
  await menu.getByRole('menuitemradio', { name: /Personal workspace/ }).click();
  await expect(switcher).toContainText('Personal workspace');

  await switcher.click();
  await menu.getByRole('menuitem', { name: 'Manage businesses' }).click();
  await expect(page.getByRole('heading', { name: 'My Businesses' })).toBeVisible();
});

test('updates the shared header when the profile name is saved', async ({ page }) => {
  await openAuthenticatedApp(page);
  await page.getByRole('button', { name: 'Settings' }).click();

  await page.getByLabel('Your Name').fill('Updated Name');
  await page.getByRole('button', { name: 'Save Profile' }).click();

  await expect(page.locator('.workspace-header-user-copy strong')).toHaveText('Updated Name');
  await expect(page.locator('.workspace-header-user-copy small')).toHaveText('e2e@example.com');
});
