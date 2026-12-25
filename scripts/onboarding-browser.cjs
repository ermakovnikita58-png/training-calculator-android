const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const assets = path.resolve(process.env.FORGE_UX_ASSETS || 'app/src/main/assets');
const origin = 'https://appassets.androidplatform.net';

async function test(browser, updated, exercise) {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, locale: 'ru-RU' });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(4500);
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const file = path.resolve(assets, url.pathname.slice('/assets/'.length));
      return url.origin === origin && file.startsWith(assets + path.sep) && fs.existsSync(file)
        ? route.fulfill({ path: file }) : route.abort();
    });
    if (updated) await page.addInitScript(() => { window.forgeUpdatedInstall = true; });
    await context.setOffline(true);
    await page.goto(origin + '/assets/index.html');
    const wizard = action => page.locator('[data-program-wizard=' + action + ']:visible').first().click();
    const back = () => page.evaluate(() => f6HandleAndroidBack());
    const empty = async () => assert.deepEqual(await page.evaluate(() => [
      state.programs.length, state.workouts.length, state.plans.flatMap(d => d.exercises).length
    ]), [0, 0, 0]);
    await empty();
    await exercise(page, wizard, back, empty);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.FORGE_CHROMIUM });
  try {
    await test(browser, false, async (page, wizard, back, empty) => {
      await page.reload();
      await wizard('beginner');
      await page.getByLabel('Стать сильнее').check();
      await wizard('days');
      assert.deepEqual(await page.locator('#forgeWizardCount option').allTextContents(), ['2','3']);
      await page.selectOption('#forgeWizardCount', '3');
      await page.reload();
      assert.equal(await page.inputValue('#forgeWizardCount'), '3');
      await wizard('exercises');
      await page.fill('#forgeWizardName', 'Три дня');
      const draft = await page.evaluate(() => localStorage.getItem('forge_intro_v1'));
      await back();
      assert.equal(await page.inputValue('#forgeWizardCount'), '3');
      await wizard('exercises');
      assert.equal(await page.inputValue('#forgeWizardName'), 'Три дня');
      await empty();
      await page.locator('#forgeProgramWizard [data-program-wizard=save]').evaluate(button => {
        button.click();
        button.click();
      });
      // Simulate process death after the diary commit but before dismissing the wizard.
      await page.evaluate(value => localStorage.setItem('forge_intro_v1', value), draft);
      await page.reload();
      assert.equal(await page.locator('#forgeProgramWizard:visible').count(), 0);
      assert.deepEqual(await page.evaluate(() => state.programs.map(p => [p.name,p.days.length,p.wizardGoal])), [['Три дня',3,'strength']]);
    });
    await test(browser, true, async (page, wizard, back, empty) => {
      assert.equal(await page.locator('#home .forge-onboarding').count(), 0);
      await page.evaluate(() => forgeCommitDiary({ ...state, programs: [], workouts: [] }));
      await page.reload();
      await empty();
      assert.equal(await page.locator('#home .forge-onboarding').count(), 0);
      await page.click('#fp-settings');
      await wizard('training');
      await wizard('beginner');
      await page.getByLabel('Набрать мышцы').check();
      await page.reload();
      assert.ok(await page.getByLabel('Набрать мышцы').isChecked());
      await back();
      await wizard('skip');
      await page.reload();
      await empty();
      assert.equal(await page.locator('#forgeProgramWizard:visible').count(), 0);
    });
    await test(browser, false, async (page, wizard, back, empty) => {
      await wizard('experienced');
      await wizard('templates');
      await page.reload();
      assert.ok(await page.locator('[data-program-wizard=use]').count());
      await empty();
      await back();
      await back();
      await wizard('skip');
      await page.reload();
      assert.equal(await page.locator('#home .forge-onboarding').count(), 0);
      await page.locator('#home').getByRole('button', { name:'Начать тренировку', exact:true }).click();
      assert.deepEqual(await page.evaluate(() => [state.active.name, state.active.exercises.length]), ['Свободная тренировка',0]);
      await page.locator('#workout .n8-log').click();
      await page.evaluate(() => x7OpenGroup(encodeURIComponent('Плечи')));
      await page.locator('.x7row').filter({ hasText: 'Жим штанги стоя' }).first().click();
      await page.reload();
      assert.equal(await page.evaluate(() => state.active.exercises[0].name), 'Жим штанги стоя');
    });
    console.log('PASS offline intro and skip, restore goal and count, no duplicate save, empty upgrade, settings, templates, free workout');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
