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
    if (window.top !== window) return;
    if (!localStorage.getItem('aeriva:profile:v1')) localStorage.setItem('aeriva:profile:v1', JSON.stringify(value));
  }, { email: 'rani@aeriva.app', profiles: { 'rani@aeriva.app': profile } });
});

test('Home matches the supplied 390×844 layout and floating navigation', async ({ page }) => {
  await page.goto('/?screen=I4T1y');
  const bar = page.getByTestId('pen-vFSEW');
  await expect(bar).toBeVisible();
  const bounds = await bar.boundingBox();
  expect(bounds).toMatchObject({ x: 21, width: 350, height: 78 });
  expect(Math.abs(bounds!.y - 753)).toBeLessThanOrEqual(1);
  expect(await page.getByTestId('pen-nujty').boundingBox()).toMatchObject({ width: 36, height: 36 });
  await expect(page.getByTestId('pen-nujty')).toHaveCSS('background-color', 'rgb(245, 245, 247)');
  expect(await page.getByTestId('pen-ma2Vz').boundingBox()).toMatchObject({ x: 17, y: 72.5, width: 308, height: 37 });
  expect(await page.getByTestId('pen-u2kM1').boundingBox()).toMatchObject({ x: 17, y: 356, width: 356, height: 172 });
  for (const label of ['Home', 'Activities', 'Facilities', 'Discover', 'Profile']) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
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
  await expect(page.locator('input[aria-label="Actual end"]:visible')).toHaveValue('10:50');
  await page.locator('input[aria-label="Actual end"]:visible').fill('11:32');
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

test('facility details follow the selected facility', async ({ page }) => {
  await page.goto('/?screen=YHaku');
  await page.getByRole('button', { name: /Puskesmas Taman Selatan/ }).click();
  await expect(page.getByText('Puskesmas Taman Selatan', { exact: true }).last()).toBeVisible();
  await expect(page.getByText('Jl. Melati Selatan 8, Kebayoran Baru, Jakarta Selatan')).toBeVisible();
  await expect(page.getByText('+62 21 555 0182')).toHaveCount(0);
});

test('articles without supplied content do not show the PM2.5 article', async ({ page }) => {
  await page.goto('/?screen=BIrEz');
  await page.getByRole('button', { name: /Sun protection for a lunch walk/ }).click();
  await expect(page.getByText('This article is coming soon.')).toBeVisible();
  await expect(page.getByText('PM2.5 refers to fine airborne particles', { exact: false })).not.toBeVisible();
});

test('selected dates show their own plans and sessions', async ({ page }) => {
  await page.goto('/?screen=I4T1y');
  await page.getByTestId('pen-sq6ow').click();
  await expect(page.getByText('No planned activities for this date.')).toBeVisible();
  await page.getByRole('button', { name: 'Plan activity', exact: true }).click();
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await expect(page.getByText('No planned activities for this date.')).toHaveCount(0);
  await expect(page.getByTestId('pen-qcf22').getByText('Running')).toBeVisible();
  await page.getByTestId('pen-R2x1uN').click();
  await expect(page.getByTestId('pen-qcf22').getByText('No planned activities for this date.')).toBeVisible();
  await page.getByRole('button', { name: 'Logged', exact: true }).click();
  await page.getByTestId('pen-HGLI9').click();
  await page.getByTestId('pen-N4mauH').click();
  await expect(page.locator('[data-testid="pen-KUcwf"]:visible')).toContainText('25 Sep 2026');
  await expect(page.locator('[data-testid="pen-o93Knc"]:visible').getByText('No sessions for this date.')).toBeVisible();
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  await page.getByLabel('Actual start', { exact: true }).fill('12:00');
  await page.getByLabel('Actual end', { exact: true }).fill('12:30');
  await page.getByRole('button', { name: 'Save session', exact: true }).click();
  await expect(page.locator('[data-testid="pen-o93Knc"]:visible').getByText('12:00–12:30 · Jakarta')).toBeVisible();
  await page.getByRole('button', { name: /Running 12:00–12:30/ }).click();
  await expect(page.getByText('Conditions unavailable for this time and area.')).toBeVisible();
  await expect(page.getByText(/25 Sep 2026 · 12:00–12:30/)).toBeVisible();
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

test('all imported AERIVA screen states render without runtime errors', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const id of Object.keys(screens)) {
    await page.goto(`/?screen=${id}`);
    await page.getByTestId('pen-screen').waitFor();
    if (['I4T1y', 'W0LVzV', 'YHaku', 'BIrEz', 'KQ0mI', 'u4Bn5U'].includes(id)) {
      await page.screenshot({ path: info.outputPath(`${id}.png`) });
    }
  }
  expect(errors).toEqual([]);
});
