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

test('the bottom tabs stay reachable on a short viewport while content scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?screen=DmI6a');
  const home = page.getByRole('button', { name: 'Home', exact: true });
  await expect(home).toBeInViewport({ ratio: 1 });
  const before = await home.boundingBox();
  const scrollTop = await page.getByTestId('pen-screen').evaluate(root => {
    const body = [...root.querySelectorAll('div')].find(node =>
      getComputedStyle(node).overflowY === 'auto' && node.scrollHeight > node.clientHeight);
    if (!body) return 0;
    body.scrollTop = 400;
    return body.scrollTop;
  });
  expect(scrollTop).toBeGreaterThan(0);
  await expect(home).toBeInViewport({ ratio: 1 });
  expect(await home.boundingBox()).toEqual(before);
  await home.click();
  await expect(page.getByTestId('pen-vFSEW')).toBeInViewport({ ratio: 1 });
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
    ['g1lxA', 'gwWsb', 'calendar-day:2026-09-01'],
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

test('the custom time preview keeps one selected slot even if it matches an alternative', async ({ page }) => {
  await page.goto('/?screen=oV8Th');
  const selected = page.getByTestId('pen-R6DrS');
  await expect(selected.getByTestId('pen-dwplG')).toHaveText('14:15');
  await expect(selected.getByText('Custom time · Unscored')).toBeVisible();
  await page.getByRole('button', { name: 'Check another time' }).click();
  await page.getByLabel('Hour', { exact: true }).fill('10');
  await page.getByLabel('Minute', { exact: true }).fill('30');
  await page.getByTestId('pen-L4wqMv').click();
  await expect(selected.getByTestId('pen-dwplG')).toHaveText('10:30');
  await expect(page.getByTestId('pen-UV0av')).toHaveCount(0);
  await expect(page.getByTestId('pen-xI0Ix')).toBeVisible();
});

test('the reference map pans and zooms without moving its controls or changing the selected district', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?screen=W0LVzV');
  await page.getByRole('button', { name: 'Change area', exact: true }).click();
  const search = page.getByRole('textbox', { name: 'Search a city or district' });
  const gps = page.getByRole('button', { name: 'Use my current location' });
  const confirm = page.getByRole('button', { name: 'Use this area', exact: true });
  await expect(page.getByText(/Drag to explore the reference map/)).toBeInViewport();
  const controls = [search, gps, confirm];
  const positions = await Promise.all(controls.map(control => control.boundingBox()));
  const image = page.getByTestId('area-map-image');
  const initial = (await image.boundingBox())!;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(initial.width);
  const beforeDrag = (await image.boundingBox())!;
  const pan = (await page.getByTestId('area-map-pan').boundingBox())!;
  await page.mouse.move(pan.x + 100, pan.y + 30);
  await page.mouse.down();
  await page.mouse.move(pan.x + 145, pan.y + 60, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await image.boundingBox())!.x).toBeGreaterThan(beforeDrag.x + 20);
  await expect.poll(async () => (await image.boundingBox())!.y).toBeGreaterThan(beforeDrag.y + 10);
  expect(await Promise.all(controls.map(control => control.boundingBox()))).toEqual(positions);
  await expect(page.getByText('Kebayoran Baru', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(async () => (await image.boundingBox())!.width).toBeLessThan(beforeDrag.width);
  await search.fill('Bandung');
  await page.getByRole('button', { name: 'Bandung, Coblong', exact: true }).click();
  await confirm.click();
  await expect(page.getByText('Bandung, Coblong', { exact: true })).toBeVisible();
});

test('the session area map zooms with a two-finger pinch', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?screen=AjkkL');
  const image = page.getByTestId('area-map-image');
  const width = (await image.boundingBox())!.width;
  const pan = (await page.getByTestId('area-map-pan').boundingBox())!;
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  const touchPoints = (spread: number) => [
    { id: 0, x: pan.x + pan.width / 2 - spread, y: pan.y + 60 },
    { id: 1, x: pan.x + pan.width / 2 + spread, y: pan.y + 60 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(20) });
  for (const spread of [30, 40, 50, 60]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints(spread) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(width);
  await expect(page.getByRole('button', { name: 'Use this area' })).toBeInViewport({ ratio: 1 });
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

test('the facility detail wraps the full sample address on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?screen=ccIJ9');
  const address = page.getByTestId('pen-PnDeL');
  await expect(address).toHaveText('Jl. Taman Raya 12, Kebayoran Baru, Jakarta Selatan');
  expect(await address.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].every(line => line.left >= 0 && line.right <= 320);
  })).toBe(true);
  await expect(page.getByRole('button', { name: /Open in Maps/ })).toBeInViewport({ ratio: 1 });
});

test('Discover opens the selected article with its own sources', async ({ page }) => {
  await page.goto('/?screen=BIrEz');
  await page.getByRole('button', { name: 'Sun & UV', exact: true }).click();
  await expect(page.getByRole('button', { name: 'What PM2.5 actually measures', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sun protection for a lunch walk', exact: true }).click();
  await expect(page.getByTestId('pen-YAlTh')).toHaveText('Sun protection for a lunch walk');
  await expect(page.getByTestId('pen-gDpEm')).toHaveCount(0);
  await expect(page.getByTestId('pen-ei78u')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /WHO · The ultraviolet/ })).toBeAttached();
  await page.goto('/?screen=oybqf');
  await expect(page.getByTestId('pen-gDpEm')).toBeVisible();
});

test('widget examples wrap when needed instead of clipping the medium card', async ({ page }) => {
  await page.goto('/?screen=dCbA4');
  const small = page.getByTestId('pen-D8InUN');
  const medium = page.getByTestId('pen-ngNeG');
  await expect(medium).toBeInViewport({ ratio: 1 });
  expect((await medium.boundingBox())!.y).toBe((await small.boundingBox())!.y);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(medium).toBeInViewport({ ratio: 1 });
  expect((await medium.boundingBox())!.y).toBeGreaterThan((await small.boundingBox())!.y);
  await expect(page.getByText('09:41', { exact: true })).toBeInViewport({ ratio: 1 });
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

for (const [width, height] of [[320, 568], [390, 844]]) {
test(`all 81 screen states render and keep controls in bounds at ${width}×${height}`, async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width, height });
  for (const id of Object.keys(screens)) {
    await page.goto(`/?screen=${id}`);
    const screen = page.getByTestId('pen-screen');
    await screen.waitFor();
    const clipped = await screen.evaluate(root => {
      const { left, right, top, bottom } = root.getBoundingClientRect();
      const tabs = new Set(['Home', 'Activities', 'Facilities', 'Discover', 'Profile']);
      return Array.from(root.querySelectorAll<HTMLElement>('input, select, button, [role="button"]'))
        .filter(node => !node.closest('[inert], [aria-hidden="true"]') && node.getClientRects().length)
        .flatMap(node => {
          const box = node.getBoundingClientRect();
          const isTab = tabs.has(node.getAttribute('aria-label') ?? '');
          return box.width > 0 && (box.left < left - 1 || box.right > right + 1 || isTab && (box.top < top || box.bottom > bottom))
            ? [node.dataset.testid ?? node.getAttribute('aria-label') ?? node.textContent] : [];
        });
    });
    expect.soft(clipped, `${id} has clipped controls or bottom tabs`).toEqual([]);
    if (['I4T1y', 'W0LVzV', 'YHaku', 'BIrEz', 'KQ0mI', 'u4Bn5U'].includes(id)) {
      await page.screenshot({ path: info.outputPath(`${id}.png`) });
    }
  }
  expect(errors).toEqual([]);
});
}
