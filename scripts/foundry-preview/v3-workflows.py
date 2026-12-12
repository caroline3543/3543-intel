# Foundry Experience V3 — simulated organiser workflows (automation in headless Chrome, NOT human usability results).
import sys, json, time, asyncio
from playwright.async_api import async_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
async def maybe(page, role, name, timeout=600):
    loc = page.get_by_role(role, name=name)
    try:
        await loc.first.wait_for(state='visible', timeout=timeout); await loc.first.click(); return True
    except Exception: return False
async def run(b, label, width, fn):
    ctx = await b.new_context(viewport={'width': width, 'height': 900 if width > 500 else 844}, reduced_motion='reduce')
    await ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    page = await ctx.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    t0 = time.time(); marks = []
    def mark(s): marks.append([round(time.time() - t0, 2), s])
    result = {}
    try: result = await fn(page, mark) or {}
    except Exception as e: result = {'failed': str(e)[:300]}
    await page.screenshot(path=f'{OUT}/workflow-{label}-{width}.jpg', type='jpeg', quality=70)
    await ctx.close()
    return {'workflow': label, 'width': width, 'marks': marks, 'errors': errors, **result}

async def first_time(page, mark):
    await page.goto(BASE + '?scenario=fresh', wait_until='networkidle'); mark('opened Players')
    await page.get_by_role('button', name='Continue to strategy').click(); mark('Strategy')
    await page.get_by_role('button', name='Generate teams').click(); mark('Teams')
    for n in ['Create teams', 'Preview teams', 'Generate teams']:
        if await maybe(page, 'button', n, 400): break
    await page.get_by_role('button', name='Apply teams').first.click(); mark('first allocation applied')
    await maybe(page, 'button', 'Use suggested leaders', 800); mark('leaders')
    await page.get_by_role('button', name='Continue to battle plan').first.click(); mark('Plan')
    await page.get_by_role('button', name='Review plan').click(); mark('Review')
    await page.get_by_role('button', name='Copy battle instructions').click(); mark('instructions copied')
    clip = await page.evaluate('navigator.clipboard.readText()')
    status = await page.locator('.fv-ready [role=status]').first.text_content()
    return {'readiness': status, 'copiedLines': len(clip.splitlines()), 'copiedStartsWith': clip.splitlines()[0][:60] if clip else ''}

async def gathering_phone(page, mark):
    await page.goto(BASE + '?scenario=fresh', wait_until='networkidle'); mark('opened')
    await page.get_by_role('button', name='Strategy', exact=True).click()
    await page.get_by_role('switch', name='Boiler team gathers after 30 min').check(); mark('Boiler gathers on')
    await page.get_by_text('Customise strategy').click()
    await page.get_by_role('switch', name='Dedicated gathering team').check(); mark('gathering team added')
    await page.wait_for_timeout(150)
    summary = await page.locator('.fv-summary').text_content()
    await page.get_by_role('button', name='Generate teams').click()
    for n in ['Create teams', 'Preview teams']:
        if await maybe(page, 'button', n, 400): break
    await page.get_by_role('button', name='Apply teams').first.click(); mark('first allocation applied')
    await maybe(page, 'button', 'Use suggested leaders', 800)
    await page.get_by_role('button', name='Continue to battle plan').first.click()
    lanes = await page.locator('.fb-timeline .fb-group').count()
    await page.get_by_role('button', name='Review plan').click()
    await page.get_by_role('button', name='Copy battle instructions').click(); mark('copied')
    clip = await page.evaluate('navigator.clipboard.readText()')
    return {'summary': summary, 'timelineGroups': lanes, 'gatherLines': [l for l in clip.splitlines() if 'Weapon Workshops' in l][:4]}

async def conflict_desktop(page, mark):
    await page.goto(BASE + '?scenario=conflict', wait_until='networkidle'); mark('opened')
    await page.get_by_role('button', name='Teams', exact=True).click()
    alert = await page.locator('.tw-alert').first.text_content()
    await page.get_by_role('button', name='Review', exact=True).click()
    needs = await page.locator('.fv-ready').text_content()
    mark('conflict identified in Review')
    return {'teamsAlert': alert, 'reviewShowsNeedsAttention': 'Needs attention' in needs, 'reviewStatus': await page.locator('.fv-ready [role=status]').first.text_content()}

async def edit_undo_ipad(page, mark):
    await page.goto(BASE + '?scenario=planned', wait_until='networkidle')
    await page.get_by_role('button', name='Plan', exact=True).click(); mark('Plan')
    sel = page.get_by_label('Boiler Room after 30 minutes')
    before = await sel.input_value()
    await sel.select_option('team:Pink'); mark('handover changed')
    conn = await page.locator('.fv-conn').all_text_contents()
    await page.locator('[data-toast] button', has_text='Undo').first.click(); mark('undone')
    after = await page.get_by_label('Boiler Room after 30 minutes').input_value()
    # Direct timeline editing with the keyboard: focus a block and press Enter.
    block = page.locator('.fb-event', has_text='Repair II').first
    await block.focus(); await page.keyboard.press('Enter'); mark('keyboard opened editor')
    editor = await page.locator('.fb-editor').count()
    return {'before': before, 'connectorsAfterChange': conn, 'afterUndo': after, 'undoRestored': before == after, 'keyboardEditor': editor > 0}

async def replacement(page, mark):
    await page.goto(BASE + '?scenario=planned', wait_until='networkidle')
    await page.get_by_role('button', name='Review', exact=True).click(); mark('Review')
    await page.get_by_text('Replace a player').click()
    await page.get_by_label('Player who can’t attend').select_option(label='Lumen'); mark('chosen')
    await page.get_by_role('button', name='Replace', exact=True).first.click(); mark('replaced')
    await page.wait_for_timeout(200)
    toast = await page.locator('[data-toast]').first.text_content()
    return {'toast': toast}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        out = [await run(b, 'first-time-standard', 1024, first_time), await run(b, 'gathering-phone', 390, gathering_phone),
               await run(b, 'relationship-conflict', 1440, conflict_desktop), await run(b, 'edit-undo-keyboard', 768, edit_undo_ipad),
               await run(b, 'replacement', 430, replacement), await run(b, 'first-time-phone', 390, first_time)]
        await b.close(); print(json.dumps(out, indent=1, ensure_ascii=False))
asyncio.run(main())
