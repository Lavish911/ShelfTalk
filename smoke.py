"""Cart and checkout smoke test with simulated browser speech events."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as p:
    b=p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'))
    page=b.new_page(viewport={'width':1280,'height':900})
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""window.SpeechRecognition=class{
      start(){window.rec=this;this.onstart()} abort(){window.rec=null}
    };Object.defineProperty(window,'speechSynthesis',{value:{cancel(){},speak(u){setTimeout(()=>u.onend(),5)}}})""")
    page.goto(os.getenv('DEMO_URL', Path('index.html').resolve().as_uri()))
    def say(phrase):
        page.wait_for_function("window.rec && document.querySelector('.voice').dataset.state==='listen'")
        page.evaluate("""words=>{window.previous=rec;const r=[{transcript:words,confidence:.95}];r.isFinal=true;rec.onresult({results:[r],resultIndex:0})}""",phrase)
        page.wait_for_function('window.previous!==window.rec')
    def type_order(s):
        page.fill('input',s)
        page.press('input','Enter')
    def view(width):
        page.set_viewport_size({'width':width,'height':850})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    def picture(name):
        if os.getenv('SCREENSHOTS'):
            page.screenshot(path='../'+name+'.png',full_page=True)
    def milk():
        return page.locator('#rows output').first.inner_text()
    page.click('#talk')
    say('add 2 eggs one sugar')
    assert page.locator('#rows output').all_inner_texts()==['0','0','2','1','0','0']
    say('2 breads')
    assert page.inner_text('#amount')=='₹152'
    say('hil ford')
    page.wait_for_function("window.rec && document.querySelector('.voice').dataset.state==='listen'")
    assert 'hil ford' in page.inner_text('#tip')
    assert 'milk' not in page.inner_text('#prompt').lower()
    assert page.locator('#chips button').count()==6
    assert page.inner_text('#amount')=='₹152'
    say('undo')
    assert page.inner_text('#amount')=='₹62'
    say('undo')
    assert page.inner_text('#amount')=='₹0'
    say('give me milk four')
    assert milk()=='4'
    assert page.inner_text('#amount')=='₹128'
    say('checkout')
    assert '4 × Milk' in page.inner_text('pre')
    assert '₹128' in page.inner_text('#bill')
    with page.expect_download() as d:page.click('#csv')
    assert 'Milk,500 ml,4,32,128' in d.value.path().read_text(encoding='utf-8')
    say('edit cart')
    say('add two more')
    assert milk()=='6'
    say('make that four')
    assert milk()=='4'
    say('milk flour')
    assert milk()=='4'
    say('no')
    say('add two bread and six eggs')
    assert page.inner_text('#amount')=='₹260'
    page.wait_for_function('window.rec!==null')
    page.evaluate("rec.onerror({error:'not-allowed'})")
    assert 'not-allowed' in page.inner_text('#tip')
    page.click('#rows .minus')
    assert milk()=='3'
    page.click('#rows .plus')
    assert milk()=='4'
    picture('cart')
    for width in [320,360,390,768,801,820,1024,1280]:
        view(width)
        if width==360:picture('phone')
    page.click('#talk')
    say('checkout')
    say('confirm order')
    assert page.inner_text('#reviewTitle')=='Order confirmed'
    assert page.inner_text('#bill')=='₹260'
    picture('receipt')
    for width in [320,390,768,1280]:
        view(width)
        assert page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth")
    page.click('#edit')
    assert milk()=='0'
    type_order('give me milk for')
    page.click('#chips button:first-child')
    assert milk()=='4'
    page.click('#hi')
    assert 'दूध' in page.inner_text('#rows') and milk()=='4'
    page.click('#talk')
    page.wait_for_function("window.rec && window.rec.lang==='hi-IN'")
    say('ब्रेड दो')
    say('ऑर्डर दिखाओ')
    assert '4 × दूध' in page.inner_text('pre') and '2 × ब्रेड' in page.inner_text('pre')
    page.click('#confirm')
    assert 'पक्का' in page.inner_text('#reviewTitle')
    page.click('#edit')
    type_order('मुझे दूध के चार पैकेट दो')
    assert milk()=='4'
    for width in [320,360,768,820,1280]:view(width)
    assert not errors,errors
    print('Browser order, receipt, CSV, voice and Hindi checks passed')
    b.close()
