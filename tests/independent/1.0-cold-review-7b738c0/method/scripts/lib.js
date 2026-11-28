const { chromium } = require('playwright');
exports.start = async (profile = 'prof1', opts = {}) => {
  const ctx = await chromium.launchPersistentContext(__dirname + '/' + profile, { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], viewport: { width: 390, height: 844 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', permissions: ['microphone'], bypassCSP: true, ...opts });
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 300)); });
  page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 400)));
  return { browser: ctx, ctx, page };
};
exports.dump = async (page, sel = 'body', n = 3000) => console.log(await page.evaluate(([s, n]) => (document.querySelector(s)?.innerText || '(none)').slice(0, n), [sel, n]));
exports.forms = async (page, sel = 'body') => console.log(await page.evaluate(s => [...document.querySelector(s).querySelectorAll('input,select,button,textarea,a.btn,a[href^="#"]')].filter(e => e.offsetParent !== null).map(e => `${e.tagName} id=${e.id} name=${e.name || ''} type=${e.type || ''} href=${e.getAttribute('href')||''} data=${JSON.stringify(e.dataset)} text=${(e.innerText || e.value || '').slice(0, 50).replace(/\n/g, ' ')}`).join('\n'), sel));
