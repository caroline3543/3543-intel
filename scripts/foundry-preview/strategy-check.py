import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        page=await (await b.new_context(viewport={'width':1280,'height':900})).new_page(); errs=[]; page.on('pageerror',lambda e:errs.append(str(e)))
        page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await page.goto('http://127.0.0.1:8765/?scenario=planned',wait_until='networkidle')
        await page.get_by_role('button',name='Strategy',exact=True).click()
        await page.get_by_role('radio',name='Advanced').click()
        await page.get_by_label('Role for Blue').select_option('looting')
        await page.wait_for_timeout(200)
        role=await page.get_by_label('Role for Blue').input_value()
        await page.get_by_label('Strategy name').fill('Weekend plan')
        await page.get_by_role('button',name='Save strategy').click()
        await page.get_by_role('button',name='Saved strategies and previous battles').click()
        saved=await page.get_by_text('Weekend plan').count()
        await page.get_by_role('button',name='Plan',exact=True).click()
        await page.get_by_label('Team that gathers').select_option('')
        await page.wait_for_timeout(100)
        toast=await page.locator('[data-toast]').first.text_content()
        await page.locator('[data-toast] button').first.click()  # Undo
        await page.wait_for_timeout(150)
        gather=await page.get_by_label('Team that gathers').input_value()
        await page.get_by_role('button',name='Review',exact=True).click()
        fullplan=await page.get_by_text('Preview entire plan').count()
        print(json.dumps({'role':role,'strategySaved':saved,'toast':toast,'gatherAfterUndo':gather,'review':fullplan,'errors':errs}))
        await b.close()
asyncio.run(main())
