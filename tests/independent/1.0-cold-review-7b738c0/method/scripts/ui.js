// helper for real-UI runs (real storage, no stubs). OFFSET_DAYS shifts the clock forward before the app loads.
const L = require('./lib.js');
exports.open = async (offsetDays = 0, profile = 'prof1') => {
  const { browser, page, ctx } = await L.start(profile);
  if (offsetDays) await ctx.addInitScript(off => { const R = Date; class D extends R { constructor(...a) { if (a.length === 0) super(R.now() + off); else super(...a); } static now() { return R.now() + off; } } window.Date = D; }, offsetDays * 864e5);
  await page.goto('http://127.0.0.1:8772/index.html');
  await page.waitForTimeout(2000);
  if (await page.$('#accountEntry .account-card:not(.account-new)') && await page.isVisible('#accountEntry .account-card:not(.account-new)')) { await page.click('#accountEntry .account-card:not(.account-new)'); await page.waitForTimeout(600); }
  if (await page.$('#accountEntry input[name=password]') && await page.isVisible('#accountEntry input[name=password]')) { await page.fill('#accountEntry input[name=password]', 'review-pass-2026'); await page.click('#accountEntry button[type=submit]'); }
  await page.waitForFunction(() => typeof mushaf !== 'undefined' && mushaf && mushaf.words && typeof runtimeAccount !== 'undefined' && runtimeAccount, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  return { browser, page, ctx, L };
};
exports.adult = async page => {
  if (await page.evaluate(() => isChildView())) {
    await page.click('#adultSpace'); await page.waitForTimeout(500);
    if (await page.$('#unlockAdultAccess input[name=password]')) { await page.fill('#unlockAdultAccess input[name=password]', 'review-pass-2026'); await page.click('#unlockAdultAccess button[type=submit]'); await page.waitForTimeout(2500); }
  }
};
