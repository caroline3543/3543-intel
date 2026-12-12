# Simulated first-time journey (automation, not a human usability measurement).
import sys, json, time, asyncio
from playwright.async_api import async_playwright
BASE=sys.argv[1]; W=int(sys.argv[2]) if len(sys.argv)>2 else 1024
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':W,'height':900}); await ctx.grant_permissions(['clipboard-read','clipboard-write'])
        page=await ctx.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        log=[]; t0=time.time()
        def mark(s): log.append((round(time.time()-t0,2),s))
        await page.goto(BASE+'?scenario=fresh',wait_until='networkidle'); mark('opened')
        await page.get_by_role('button',name='Set up strategy').click(); mark('strategy')
        await page.get_by_role('radio',name='Balanced control').click(); mark('preset applied')
        await page.get_by_role('button',name='Teams',exact=True).click()
        await page.get_by_role('button',name='Create teams').first.click(); mark('create teams')
        await page.wait_for_timeout(150)
        if await page.get_by_role('button',name='Preview teams').count(): await page.get_by_role('button',name='Preview teams').first.click()
        await page.get_by_role('button',name='Apply teams').first.click(); mark('first allocation applied')
        await page.get_by_role('button',name='Use suggested leaders').click(); mark('leaders')
        await page.get_by_role('button',name='Review',exact=True).click()
        await page.get_by_role('button',name='Copy entire plan').click(); mark('copied')
        status=await page.locator('[data-toast]').first.text_content()
        nxt=await page.locator('.fb-next').first.text_content()
        tl=await page.locator('.fb-event').count()
        print(json.dumps({'width':W,'log':log,'toast':status,'next':nxt,'timelineBlocks':tl,'errors':errors},indent=1))
        await page.screenshot(path=f'/tmp/shots/journey-{W}.png')
        await b.close()
asyncio.run(main())
