const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  await U.adult(page);
  console.log('childView', await page.evaluate(() => [isChildView(), state.role, state.students.map(s => s.name + ':' + s.age)]));
  if (await page.$('#setupForm')) {
    await page.click('#setupMore');
    const rows = [['زياد', 6, 'boy', 0], ['مريم', 8, 'girl', 0], ['يوسف', 10, 'boy', 0], ['هدى', 10, 'girl', 78]];
    const names = await page.$$('[name=childName]'), ages = await page.$$('[name=childAge]'), g = await page.$$('[name=childGender]'), k = await page.$$('[name=childKnown]');
    for (let i = 0; i < rows.length; i++) { await names[i].fill(rows[i][0]); await ages[i].fill(String(rows[i][1])); await g[i].selectOption(rows[i][2]); await k[i].selectOption(String(rows[i][3])); }
    await page.click('#setupForm button:not([type=button])');
    await page.waitForTimeout(2500);
  }
  console.log(await page.evaluate(() => JSON.stringify(state.students.map(s => ({ n: s.name, age: s.age, d: (s.declared || []).length })))));
  await L.dump(page, 'main', 2500);
  await page.screenshot({ path: 'ui_adult_home.png', fullPage: true });
  for (const h of ['plan', 'students', 'settings', 'about', 'verify', 'follow', 'live']) {
    await page.evaluate(h => { location.hash = h; }, h); await page.waitForTimeout(1500);
    console.log('\n########', h); await L.dump(page, 'main', h === 'plan' ? 6000 : 3500);
    await page.screenshot({ path: 'ui_adult_' + h + '.png', fullPage: true });
  }
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
