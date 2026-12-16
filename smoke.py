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
    def say(phrase,confidence=.95):
        page.wait_for_function("window.rec && document.querySelector('.voice').dataset.state==='listen'")
        page.evaluate("""([parts,confidence])=>{
          window.previous=rec
          const results=[]
          for(const transcript of parts){
            results.push(Object.assign([{transcript,confidence}],{isFinal:true}))
            rec.onresult({results,resultIndex:results.length-1})
          }
        }""",[phrase if isinstance(phrase,list) else [phrase],confidence])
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
    # Chrome can finalize "add" well before the number or drop a number
    # while revising the transcript. Exercise the real UI and basket.
    page.wait_for_function("window.rec && document.querySelector('.voice').dataset.state==='listen'")
    page.evaluate("""()=>{window.firstMic=rec
      const fragment=Object.assign([{transcript:'add',confidence:.96}],{isFinal:true})
      rec.onresult({results:[fragment],resultIndex:0})}""")
    page.wait_for_timeout(1150)
    assert page.evaluate("window.rec===window.firstMic")
    assert milk()=='0'
    say(['add','two packets of milk'])
    assert milk()=='2' and page.inner_text('#amount')=='₹64'
    say('undo')
    say('milk')
    say('packets')
    assert 'missed the number' in page.inner_text('#prompt')
    assert '2' in page.locator('#chips button').all_inner_texts()
    assert milk()=='0'
    say('two packets')
    assert milk()=='2'
    say('undo')
    say('I want two packets of milk')
    assert milk()=='2'
    say('undo')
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
    assert '4 milk packets' in page.inner_text('#prompt')
    assert 'yes or no' in page.inner_text('#prompt').lower()
    assert milk()=='0'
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
    if os.getenv('TEST_MODEL'):
        # Keep this opt-in. A real model request can cold start the hosted function.
        assert os.getenv('DEMO_URL'), 'Set DEMO_URL to the running Node or Vercel app'
        page.reload()
        page.set_default_timeout(45000)
        page.click('#talk')
        with page.expect_response('**/api/chat') as model:
            say('Can you suggest two things for breakfast under ₹100?')
        assert model.value.ok,model.value.status
        assert model.value.json()['call']['name']=='suggest'
        page.wait_for_function("document.querySelector('#chips').textContent.includes('Add both')")
        assert page.inner_text('#amount')=='₹0'
        say('yes',.42)
        assert page.inner_text('#amount')=='₹0'
        assert 'Add both' in page.inner_text('#chips')
        say(['Yes.', 'Add it,', 'add both.'],.48)
        assert page.inner_text('#progress')=='2 items'
        assert 'Added' in page.inner_text('#prompt')
        pair_price=page.inner_text('#amount')
        say('add both')
        assert 'Already added' in page.inner_text('#prompt')
        assert page.inner_text('#amount')==pair_price
        assert 0<int(page.inner_text('#amount')[1:])<=100
        say('what was my budget')
        assert '100' in page.inner_text('#prompt')
        assert page.inner_text('#balance')=='₹'+str(100-int(pair_price[1:]))+' left'
        if pair_price=='₹52':
            say('How many more eggs can I afford?')
            assert '₹42' in page.inner_text('#proposal')
            say('yes')
            assert page.inner_text('#balance')=='₹6 left'
            assert page.inner_text('#amount')=='₹94'
        say('checkout')
        say('confirm order')
        assert page.inner_text('#reviewTitle')=='Order confirmed'
        page.click('#edit')
        assert not page.inner_text('#context')
        with page.expect_response('**/api/chat') as proposal:
            type_order('Can I get a couple of loaves of bread?')
        assert proposal.value.ok and proposal.value.json()['call']['name']=='edit_cart'
        page.wait_for_function("document.querySelector('#prompt').textContent.includes('2 loaves')")
        assert page.inner_text('#amount')=='₹0'
        type_order('yes')
        assert page.inner_text('#amount')=='₹90'
        with page.expect_response('**/api/chat') as lookup:
            type_order('Do you have coffee?')
        assert lookup.value.ok and lookup.value.json()['call']['name']=='get_catalog'
        assert len(lookup.value.request.post_data_json['history'])==2
        page.wait_for_function("document.querySelector('#prompt').textContent.includes('coffee')")
        assert page.inner_text('#amount')=='₹90'
        page.click('.prefs summary')
        page.click('#aiToggle')
        assert page.text_content('#aiToggle')=='AI off'
        type_order('add two eggs one sugar')
        assert page.inner_text('#amount')=='₹152'
        print('Live suggestions, memory, cart proposal, catalogue lookup and AI off passed')
    assert not errors,errors
    print('Browser order, receipt, CSV, voice and Hindi checks passed')
    b.close()
