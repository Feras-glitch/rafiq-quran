# Creates a fresh 0.38 family account through the real UI (encrypted by default) as the base profile for all flows.
import asyncio,shutil
from playwright.async_api import async_playwright
SP='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/'
async def m():
  shutil.rmtree(SP+'flows/base2',ignore_errors=True)
  async with async_playwright() as p:
    ctx=await p.chromium.launch_persistent_context(SP+'flows/base2',viewport={'width':390,'height':844},locale='ar-EG')
    pg=ctx.pages[0] if ctx.pages else await ctx.new_page()
    await pg.goto('http://127.0.0.1:8820/index.html');await pg.wait_for_timeout(2000)
    await pg.get_by_text('مستخدم جديد').first.click();await pg.wait_for_timeout(500)
    await pg.locator('input[name=name]').fill('أسرة ثانية')
    await pg.locator('input[name=password]').fill('test-pass-5678');await pg.locator('input[name=confirm]').fill('test-pass-5678')
    await pg.locator('input[name=understood]').check()
    await pg.get_by_text('إنشاء الحساب',exact=True).first.click();await pg.wait_for_timeout(6000)
    txt=await pg.evaluate('document.body.innerText');print(txt[:500].replace('\n',' | '))
    if await pg.locator('#codeSaved').count():
      await pg.locator('#codeSaved').check();await pg.locator('#codeDone').click();await pg.wait_for_timeout(1500)
    print('after code:',(await pg.evaluate('document.body.innerText'))[:300].replace('\n',' | '))
    if await pg.locator('input[name=password]').count():
      await pg.locator('input[name=password]').first.fill('test-pass-5678');await pg.get_by_text('دخول',exact=True).first.click()
    await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000)
    print('ready; vault:',await pg.evaluate("!!(db&&db.vault&&db.vault.header)"),'students:',await pg.evaluate("state.students.map(s=>s.name+':'+s.age)"))
    await ctx.close()
asyncio.run(m())
