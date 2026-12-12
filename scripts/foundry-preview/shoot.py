import sys, json, asyncio
from playwright.async_api import async_playwright
BASE = sys.argv[1]; OUT = sys.argv[2]; plan = json.loads(sys.argv[3])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        results = []
        for item in plan:
            w = item['w']; ctx = await b.new_context(viewport={'width': w, 'height': item.get('h', 900)}, device_scale_factor=1)
            page = await ctx.new_page(); errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            await page.goto(BASE + item.get('q', ''), wait_until='networkidle')
            for step in item.get('steps', []):
                if step[0] == 'click': await page.get_by_role(step[1], name=step[2], exact=step[3] if len(step) > 3 else False).first.click()
                elif step[0] == 'wait': await page.wait_for_timeout(step[1])
                elif step[0] == 'select': await page.get_by_label(step[1]).first.select_option(step[2])
                elif step[0] == 'scroll': await page.mouse.wheel(0, step[1]); await page.wait_for_timeout(200)
            await page.wait_for_timeout(300)
            overflow = await page.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth + 1')
            small = await page.evaluate('''[...document.querySelectorAll('button,select,input:not([type=checkbox]),a')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&(r.height<36)}).length''')
            name = f"{OUT}/{item['name']}-{w}.jpg"
            await page.screenshot(path=name, full_page=item.get('full', False), type='jpeg', quality=78)
            results.append({'shot': name, 'overflow': overflow, 'errors': errors[:5], 'controlsUnder36px': small})
            await ctx.close()
        await b.close(); print(json.dumps(results, indent=1))
asyncio.run(main())
