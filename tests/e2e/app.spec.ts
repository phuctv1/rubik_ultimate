import { test, expect } from '@playwright/test';

test.describe('Rubik Ultimate 2.0 E2E', () => {
  test('shows all Megaminx stickers in the speed timer 2D scramble net', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('puzzle-select-megaminx').click();
    await page.getByTestId('nav-timer').click();
    await expect(page.getByTestId('timer-display')).toBeVisible();
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await expect(page.getByTestId('scramble-net')).toHaveAttribute(
      'aria-label',
      '2D unfolded megaminx scramble'
    );
    await expect(page.getByTestId('scramble-net-sticker')).toHaveCount(132);
    await expect(page.getByTestId('scramble-net').locator('[aria-label$=" face"]')).toHaveCount(12);
  });

  test('navigates all views, Ctrl+K command palette, scrambles, solves & compares 2x2/3x3, records timer & persists across reload', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('RUBIK ULTIMATE', { exact: true })).toBeVisible();

    // 1. Ctrl+K Command Palette works
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Command Palette' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 2. Simulator: switch to 2x2, scramble
    await page.getByTestId('puzzle-select-2x2').click();
    await page.getByTestId('btn-new-scramble').click();
    await expect(page.getByTestId('scramble-display')).not.toHaveText(/Click "New"/);

    // 3. Open Solver, Solve 2x2, and Compare Methods
    await page.getByTestId('btn-open-solver').click();
    await page.getByTestId('btn-solve').click();
    await expect(page.getByText('Verified Solved')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('btn-compare').click();
    await expect(page.getByText(/Method Comparison/)).toBeVisible({ timeout: 15000 });

    // 4. Switch to 3x3 and Solve
    await page.getByTestId('puzzle-select-3x3').click();
    await page.getByRole('button', { name: 'Random Scramble' }).click();
    await page.getByTestId('btn-solve').click();
    await expect(page.getByText('Verified Solved')).toBeVisible({ timeout: 15000 });

    // 4b. Switch to 5x5 and Megaminx, Scramble & Solve
    await page.getByTestId('puzzle-select-5x5').click();
    await page.getByRole('button', { name: 'Random Scramble' }).click();
    await page.getByTestId('btn-solve').click();
    await expect(page.getByText('Verified Solved')).toBeVisible({ timeout: 25000 });

    await page.getByTestId('puzzle-select-megaminx').click();
    await page.getByRole('button', { name: 'Random Scramble' }).click();
    await page.getByTestId('btn-solve').click();
    await expect(page.getByText('Verified Solved')).toBeVisible({ timeout: 25000 });
    await page.getByTestId('puzzle-select-3x3').click();

    // 5. Speed Timer 2.0: inspect & time a solve via pointer hold + stop, then reload to verify persistence
    await page.getByTestId('nav-timer').click();
    await expect(page.getByTestId('timer-display')).toBeVisible();
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await expect(page.getByTestId('scramble-net')).toBeVisible();
    await expect(page.getByTestId('scramble-net-sticker')).toHaveCount(54);
    await page.getByRole('button', { name: '2D', exact: true }).click();

    const pad = page.getByTestId('timer-pad');
    await pad.dispatchEvent('pointerdown');
    await page.waitForTimeout(350);
    await pad.dispatchEvent('pointerup');
    await page.waitForTimeout(250);
    await pad.dispatchEvent('pointerdown');
    await expect(page.getByText(/Solves: 1|Solves: [1-9]/)).toBeVisible({ timeout: 5000 });

    // 6. Training 2.0, Algorithm Library 2.0, Statistics, Dashboard, Settings
    await page.getByTestId('nav-training').click();
    await expect(page.getByText('Training System 2.0 (3x3)')).toBeVisible();

    await page.getByTestId('nav-algorithms').click();
    await expect(page.getByText('Algorithm Library 2.0 (3x3)')).toBeVisible();

    await page.getByTestId('nav-statistics').click();
    await expect(page.getByText('Advanced Statistics (3x3)')).toBeVisible();

    await page.getByTestId('nav-dashboard').click();
    await expect(page.getByText('Speedcubing Dashboard')).toBeVisible();

    await page.getByTestId('nav-settings').click();
    await expect(page.getByText('Settings, Theme & Data Backup')).toBeVisible();

    // 7. Reload page and verify active page + server persistence
    await page.reload();
    await expect(page.getByText('Settings, Theme & Data Backup')).toBeVisible();
  });
});
