import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
 p=b.new_page(reduced_motion='reduce')
 p.set_default_timeout(2000)
 p.on("pageerror",lambda e:print('ERR',e))
 p.on("console",lambda e:print(e.text[:180]) if e.type=='error' else None)
 p.goto('file:///tmp/phase/index.html')
 def click(n):p.get_by_role("button",name=n,exact=True).first.click()
 print(p.locator('body').inner_text()[:350])
 for w in [390,430,768,1024,1280,1440]:
  p.set_viewport_size({'width':w,'height':900})
  for n in ['Players','Strategy','Teams','Plan','Review']:
   click(n)
   p.screenshot(path=f'/tmp/{n}{w}.png')
   assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"),(w,n)
   if n=='Teams' and w>=768:
    p.evaluate('window.scrollTo(0,500)')
    print(w,p.locator('[data-tw-balance]').bounding_box())
    assert p.locator('[data-tw-balance]').bounding_box()['y']<=70
   if n=='Plan' and w>=768:
    p.set_viewport_size({'width':w,'height':650})
    p.evaluate('window.scrollTo(0,400)')
    assert p.locator('.bf aside').bounding_box()['y']<=70
    p.set_viewport_size({'width':w,'height':900})
   if n=='Teams' and w<768:
    assert p.locator('[data-tw-balance]').evaluate('el=>getComputedStyle(el).position')!='sticky'
