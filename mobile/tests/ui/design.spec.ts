import { test, expect } from '@playwright/test';
import screens from '../../src/design/screens.json';

const preferences = { city: 'Jakarta', activity: 'Lari', sensitivity: ['air', 'heat'], activeStart: '', activeEnd: '', departStart: '06:30', departEnd: '08:00', returnStart: '16:30', returnEnd: '18:00' };
const profile = {
  name: 'Rani Prameswari', preferences, sessions: [], plans: [], exposure: false, adapt: false, hidePattern: false,
  notifications: [], briefAt: '06:00', quietStart: '22:00', quietEnd: '07:00', widgetCity: true, widgetActivity: null,
  hiddenGear: [], checkedGear: { day: '', ids: [] }, timer: null,
};
test.beforeEach(async ({ context }) => {
  await context.addInitScript(value => {
    if (!localStorage.getItem('aeriva:profile:v1')) localStorage.setItem('aeriva:profile:v1', JSON.stringify(value));
  }, { email: 'rani@aeriva.app', profiles: { 'rani@aeriva.app': profile } });
});

test('Home matches the supplied 390×844 layout and floating navigation', async ({ page }) => {
  await page.goto('/?screen=I4T1y');
  const bar = page.getByTestId('pen-vFSEW');
  await expect(bar).toBeVisible();
  const bounds = await bar.boundingBox();
  expect(bounds).toMatchObject({ x: 20, width: 350, height: 78 });
  expect(Math.abs(bounds!.y - 753)).toBeLessThanOrEqual(1);
  expect(await page.getByTestId('pen-nujty').boundingBox()).toMatchObject({ width: 36, height: 36 });
  await expect(page.getByTestId('pen-nujty')).toHaveCSS('background-color', 'rgb(245, 245, 247)');
  expect(await page.getByTestId('pen-ma2Vz').boundingBox()).toMatchObject({ x: 17, y: 72.5, width: 308, height: 37 });
  expect(await page.getByTestId('pen-u2kM1').boundingBox()).toMatchObject({ x: 17, y: 356, width: 356, height: 172 });
  for (const label of ['Home', 'Activities', 'Facilities', 'Discover', 'Profile']) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
});

test('all Pen panels fit a short viewport and keep their actions reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [screen, panelId, actionId, centered] of [
    ['CMm5S', 'ZNt2N', 'gXGhl'],
    ['xXRNA', 'HnSn9', 'L4wqMv'],
    ['T7Ejq', 'SXOu0'],
    ['ua08u', 'KSMge', 'GvPkX'],
    ['LFKZH', 'FumIB', 'zueOw'],
    ['MtzwC', 'SqdEw'],
    ['g1lxA', 'gwWsb', 'I1oc1V'],
    ['eps0R', 'NsIjW', 'WEn67'],
    ['u4Bn5U', 'WSOd6', 'dc0ih'],
    ['N7AAx', 'T5O8B', 'BBXAT'],
    ['G2saI', 'uvMMD', 'V000nc', true],
    ['LcYdB', 'r17KnW', 'XWjtR', true],
  ] as const) {
    await page.goto(`/?screen=${screen}`);
    const panel = page.getByTestId(`pen-${panelId}`);
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect.soft(box.x + box.width, `${screen} clips on the right`).toBeLessThanOrEqual(320);
    expect.soft(box.y, `${screen} clips at the top`).toBeGreaterThanOrEqual(0);
    expect.soft(box.y + box.height, `${screen} clips at the bottom`).toBeLessThanOrEqual(568);
    if (centered) expect.soft(Math.abs(box.y + box.height / 2 - 284), `${screen} is not centered`).toBeLessThanOrEqual(2);
    else expect.soft(Math.abs(box.y + box.height - 568), `${screen} is not bottom-aligned`).toBeLessThanOrEqual(2);
    if (actionId) {
      const action = panel.getByTestId(`pen-${actionId}`);
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport();
    }
  }
});

test('opened panels isolate focus, dismiss, and keep invalid time feedback in the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/?screen=W0LVzV');
  const activityButton = page.getByRole('button', { name: 'Activity Running', exact: true });
  await activityButton.focus();
  await page.keyboard.press('Enter');
  const activity = page.getByRole('dialog', { name: 'Choose an activity' });
  await expect(activity).toBeFocused();
  await expect(page.getByRole('button', { name: 'Save plan', exact: true })).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(activity.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(activity.getByRole('button', { name: 'Commute', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(activity).toHaveCount(0);
  await expect(activityButton).toBeFocused();

  await page.getByRole('button', { name: 'Duration 30 min' }).click();
  const durations = page.getByRole('dialog', { name: 'Duration', exact: true });
  await durations.getByRole('button', { name: '45 min', exact: true }).click();
  await expect(page.getByText('45 min', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Check another time' }).click();
  const custom = page.getByRole('dialog', { name: 'Check another time' });
  await custom.getByLabel('Hour', { exact: true }).fill('25');
  await custom.getByTestId('pen-L4wqMv').click();
  await expect(custom.getByRole('alert')).toHaveText('Use a valid 24-hour time.');
  await page.getByTestId('pen-PbpP4').click({ position: { x: 100, y: 5 } });
  await expect(custom).toHaveCount(0);
});

test('choose an activity and custom time, then persist the plan', async ({ page }) => {
  await page.goto('/?screen=I4T1y');
  await page.getByRole('button', { name: 'Plan activity', exact: true }).click();
  await page.getByTestId('pen-ToBPn').click();
  await page.getByTestId('pen-gXGhl').click();
  await expect(page.locator('[data-testid="pen-G6xXN"]:visible')).toHaveText('Cycling');
  await page.locator('[data-testid="pen-OVoFr"]:visible').click();
  await page.getByLabel('Hour', { exact: true }).fill('15');
  await page.getByLabel('Minute', { exact: true }).fill('30');
  await page.getByTestId('pen-L4wqMv').click();
  await expect(page.getByTestId('pen-dwplG')).toHaveText('15:30');
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Logged', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles['rani@aeriva.app'].plans.length)).toBe(1);
});

test('invalid session time can be corrected and its check-in saved', async ({ page }) => {
  await page.goto('/?screen=Iclfq');
  await page.getByLabel('Actual end', { exact: true }).fill('10:50');
  await page.getByRole('button', { name: 'Save session', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(/waktu selesai setelah waktu mulai/i);
  await expect(page.locator('input[aria-label="Actual end"]:visible')).toHaveValue('10:50');
  await page.locator('input[aria-label="Actual end"]:visible').fill('11:32');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save session', exact: true }).click();
  await page.getByTestId('pen-KygeA').click();
  await page.getByTestId('pen-smZVd').click();
  await page.getByTestId('pen-dc0ih').click();
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aeriva:profile:v1')!).profiles['rani@aeriva.app'].sessions[0]?.checkIn?.rating)).toBe('Nyaman');
});

test('facility search and filters are usable', async ({ page }) => {
  await page.goto('/?screen=YHaku');
  await page.getByRole('button', { name: 'Hospital', exact: true }).click();
  await expect(page.getByTestId('pen-AC41k')).toBeVisible();
  await expect(page.getByTestId('pen-Fwzq6')).toHaveCount(0);
  await page.getByLabel('Search name or area', { exact: true }).fill('no matching facility');
  await expect(page.getByTestId('pen-AC41k')).toHaveCount(0);
});

test('Discover opens the selected article with its own sources', async ({ page }) => {
  await page.goto('/?screen=BIrEz');
  await page.getByRole('button', { name: 'Sun & UV', exact: true }).click();
  await expect(page.getByRole('button', { name: 'What PM2.5 actually measures', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sun protection for a lunch walk', exact: true }).click();
  await expect(page.getByTestId('pen-YAlTh')).toHaveText('Sun protection for a lunch walk');
  await expect(page.getByRole('button', { name: /WHO · The ultraviolet/ })).toBeAttached();
});

test('design images load and fill their intended frames', async ({ page }) => {
  for (const [screen, node] of [
    ['UT7O6', 'qGAQx'], ['eLIx7', 'LboAW'], ['Lesqj', 'Wewy4'],
    ['YHaku', 'UjZ93'], ['BIrEz', 'B6nTs'], ['ElOZr', 'CDKTh'],
  ]) {
    await page.goto(`/?screen=${screen}`);
    const frame = page.getByTestId(`pen-${node}`);
    const image = frame.locator('img');
    await expect(image).toHaveCount(1);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    const sizes = await image.evaluate(element => {
      const imageBox = element.parentElement!.getBoundingClientRect();
      const frameBox = element.parentElement!.parentElement!.getBoundingClientRect();
      return { imageWidth: imageBox.width, imageHeight: imageBox.height, frameWidth: frameBox.width, frameHeight: frameBox.height };
    });
    expect(sizes.frameWidth).toBeGreaterThan(0);
    expect(sizes.frameHeight).toBeGreaterThan(0);
    // A frame's border occupies space around its image on the web.
    expect(Math.abs(sizes.imageWidth - sizes.frameWidth)).toBeLessThanOrEqual(4);
    expect(Math.abs(sizes.imageHeight - sizes.frameHeight)).toBeLessThanOrEqual(4);
  }
});

test('all 81 screen states render and keep controls inside a narrow viewport', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 320, height: 568 });
  for (const id of Object.keys(screens)) {
    await page.goto(`/?screen=${id}`);
    const screen = page.getByTestId('pen-screen');
    await screen.waitFor();
    const clipped = await screen.evaluate(root => {
      const { left, right } = root.getBoundingClientRect();
      return Array.from(root.querySelectorAll<HTMLElement>('input, button, [role="button"]'))
        .filter(node => !node.closest('[inert], [aria-hidden="true"]') && node.getClientRects().length)
        .flatMap(node => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && (box.left < left - 1 || box.right > right + 1)
            ? [node.dataset.testid ?? node.getAttribute('aria-label') ?? node.textContent] : [];
        });
    });
    expect.soft(clipped, `${id} has controls outside the visible width`).toEqual([]);
    if (['I4T1y', 'W0LVzV', 'YHaku', 'BIrEz', 'KQ0mI', 'u4Bn5U'].includes(id)) {
      await page.screenshot({ path: info.outputPath(`${id}.png`) });
    }
  }
  expect(errors).toEqual([]);
});
