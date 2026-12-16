const $=q=>document.querySelector(q)
const dialog=$('dialog')
let agent=new Cart(), download
let session=new ShelfSession(), ai=location.protocol!=='file:'&&!new URLSearchParams(location.search).has('local'), waiting=null
function cancelTurn(){
  if(!waiting)return
  waiting.abort()
  waiting=null
  $('#chips').inert=false
  promptText(agent.prompt())
  proposal()
}
const tr=(en,hi)=>agent.hi?hi:en
const locale=()=>tr('en-IN','hi-IN')
const tip=s=>$('#tip').textContent=s
const symbols=['dairy','loaf','pair','sweet','grain','chai']
const illustration=i=>'<svg class="grocery" aria-hidden="true" viewBox="0 0 64 64"><use href="#'+symbols[i]+'"/></svg>'
const trial=new URLSearchParams(location.search).has('trial')
$('#trial').hidden=!trial
let lastQ=agent.q.slice()
function money(){
  const cost=total(agent.q),limit=session.budget,room=limit-cost
  $('#budgetButton span').textContent=limit===null?tr('Set budget','बजट चुनें'):tr('Budget ₹','बजट ₹')+limit
  $('#budgetButton').disabled=!!agent.pending||agent.done
  $('#balance').textContent=limit===null?'':room>=0?tr('₹'+room+' left','₹'+room+' बचे'):tr('₹'+(-room)+' over','₹'+(-room)+' ज़्यादा')
  $('.tally').classList.toggle('over',limit!==null&&room<0)
  $('#track').hidden=limit===null
  $('#track div').style.width=Math.min(100,cost/Math.max(1,limit)*100)+'%'
  $('#jump span').textContent=tr('View basket','कार्ट देखें')+' · ₹'+cost+(limit!==null?' · '+$('#balance').textContent:'')
}
function proposal(){
  const box=$('#proposal')
  box.replaceChildren()
  const ids=session.offer.map(p=>products.findIndex(row=>row[0].toLowerCase()===p))
  box.hidden=!ids.length
  for(const i of ids){
    const chip=document.createElement('span')
    chip.innerHTML=illustration(i)
    chip.append(session.offerQty+' × '+(i===2&&session.offerQty===1?tr('Egg','अंडा'):agent.name(i))+' · ₹'+session.offerQty*products[i][2])
    box.append(chip)
  }
}
function promptText(text){
  const initial=!agent.pending&&!agent.reviewing&&!agent.done&&agent.focus<0&&
    !session.offer.length&&agent.q.every(n=>!n)&&text===agent.prompt()
  $('#prompt').textContent=initial?tr('What’s on your list?','आज क्या चाहिए?'):text
  $('#prompt').className=initial?'greeting':text.length>80?'long':''
}
function log(text){
  const p=document.createElement('p')
  p.className=text.startsWith('↳')?'tool':text.startsWith('ShelfTalk')?'reply':'heard'
  p.textContent=text
  $('#log').prepend(p)
}
function render(text){
  promptText(text)
  money()
  proposal()
  log('ShelfTalk · '+text)
  const count=itemCount(agent.q)
  $('#progress').textContent=tr(count+(count===1?' item':' items'),count+' इकाई')
  $('#amount').textContent='₹'+total(agent.q)
  $('#rows').replaceChildren()
  products.forEach(([name,size,price],i)=>{
    const n=agent.q[i],row=document.createElement('div')
    row.className='row'+(n?' selected':'')
    if(n!==lastQ[i])row.classList.add('changed')
    row.innerHTML='<button class="product">'+illustration(i)+'<span>'+agent.name(i)+'<em>'+tr(size,hindiSizes[i])+'</em></span></button><span class="price">₹'+price+'</span>'+
      '<div class="stepper"><button class="minus">−</button><output>'+n+'</output><button class="plus">+</button></div><span class="itemTotal">'+(n?'₹'+price*n:'–')+'</span>'
    const pick=row.querySelector('.product'),minus=row.querySelector('.minus'),plus=row.querySelector('.plus')
    const locked=!!agent.pending||agent.done
    pick.disabled=locked
    minus.disabled=locked||!n
    plus.disabled=locked||n>=99
    minus.setAttribute('aria-label',tr('Remove one '+name,agent.name(i)+' एक कम करें'))
    plus.setAttribute('aria-label',tr('Add one '+name,agent.name(i)+' एक जोड़ें'))
    pick.onclick=()=>{submit(agent.name(i));if(!live)$('input').focus({preventScroll:true})}
    minus.onclick=()=>submit(tr('remove 1 '+name,agent.name(i)+' 1 हटाओ'))
    plus.onclick=()=>submit(tr('add 1 '+name,agent.name(i)+' 1 जोड़ो'))
    $('#rows').append(row)
  })
  lastQ=agent.q.slice()
  $('#undo').disabled=!agent.history.length||!!agent.pending||agent.done
  $('#finish').disabled=!count||!!agent.pending
  $('#qty').textContent=count
  $('#chips').replaceChildren()
  const room=session.budget===null?0:session.budget-total(agent.q)
  const affordable=[2,0,1,3,4,5].find(i=>products[i][2]<=room&&agent.q[i]<99&&!session.excluded.has(products[i][0].toLowerCase()))
  const unitNames=['milk packets','loaves of bread','eggs','bags of sugar','bags of rice','packs of tea']
  const choices=agent.pending?[['Yes','हाँ'],['No','नहीं']]:agent.missed?products.map(([name],i)=>[name,hindiNames[i]]):
    ai&&session.offer.length?[[session.offer.length===1?'Add it':'Add both','हाँ'],['No thanks','नहीं']]:
    agent.focus>=0?[['1','1'],['2','2'],['3','3'],['4','4'],['6','6'],['Cancel','नहीं']]:
    ai&&count&&affordable!==undefined?[['How many more '+unitNames[affordable]+' can I afford?','कितने '+hindiNames[affordable]+' ले सकता हूँ?'],['Checkout','ऑर्डर दिखाओ']]:
    count?[['Total','कुल'],['Undo','वापस'],['Checkout','ऑर्डर दिखाओ']]:
      ai?[['Breakfast under ₹100','₹100 में नाश्ता'],['2 milk','2 दूध'],['6 eggs','6 अंडे']]:
        [['4 milk','4 दूध'],['2 bread','2 ब्रेड'],['6 eggs','6 अंडे']]
  if(ai&&session.offer.length===2&&!agent.pending){
    const ids=session.offer.map(p=>products.findIndex(row=>row[0].toLowerCase()===p))
    const next=[0,2,1].find(i=>!ids.includes(i)&&!session.excluded.has(products[i][0].toLowerCase())&&
      (session.budget===null||products[ids[0]][2]+products[i][2]<=room))
    if(next!==undefined)choices.push(['Swap '+products[ids[1]][0].toLowerCase()+' for '+products[next][0].toLowerCase(),
      hindiNames[ids[1]]+' की जगह '+hindiNames[next]])
  }
  for(const labels of choices){
    const b=document.createElement('button')
    b.textContent=tr(...labels)
    if(ai&&session.offer.length&&labels===choices[0])b.className='accept'
    b.onclick=()=>submit(b.textContent==='Breakfast under ₹100'?'Can you suggest two things for breakfast under ₹100?':b.textContent)
    $('#chips').append(b)
  }
}
function status(state){
  $('.voice').dataset.state=state
  const labels={idle:['Ready','तैयार'],thinking:['Thinking…','सोच रहे हैं…'],opening:['Connecting','जुड़ रहे हैं'],listen:['Listening','सुन रहे हैं'],speak:['Speaking','बोल रहे हैं'],loading:['Processing','प्रोसेस हो रहा है']}
  $('#aiToggle').textContent=ai?tr('AI on','AI चालू'):tr('AI off','AI बंद')
  $('#aiToggle').setAttribute('aria-pressed',String(ai))
  $('#status').textContent=tr(...labels[state])
  if(agent.reviewing&&dialog.open)$('#reviewHint').textContent=live?$('#status').textContent+tr(' · Say “confirm order” or “edit cart”.',' · “ऑर्डर पक्का करें” या “कार्ट बदलें” बोलें।'):tr('Check the quantities before confirming.','पक्का करने से पहले मात्रा जाँच लें।')
  $('#action').textContent=live?tr('Pause voice','रोकें'):tr('Start voice order','बोलकर ऑर्डर करें')
  $('#orb').setAttribute('aria-label',$('#action').textContent)
  $('#testMic').textContent=testing?tr('End test','जाँच रोकें'):tr('Test mic','माइक जाँचें')
  $('#mode').textContent=backup?tr('Use browser voice','ब्राउज़र मोड चुनें'):tr('Use on-device voice','डिवाइस मोड चुनें')
  $('#mode').hidden=!Recognition
  $('#voiceHelp').hidden=!(agent.focus>=0&&!agent.pending&&!backup&&Recognition&&['idle','listen'].includes(state))
  if(!$('#voiceHelp').hidden)$('#voiceHelp').textContent=tr('Missing numbers? Try on-device voice (60 MB)','संख्या नहीं सुनी? डिवाइस मोड आज़माएँ (60 MB)')
  $('#orb').setAttribute('aria-pressed',String(live))
  $('#talk').setAttribute('aria-pressed',String(live))
  $('#backupInfo').hidden=!backup
  $('#backupInfo').textContent=tr('On-device recognition downloads Whisper once (about 60 MB). Audio stays in this tab.','डिवाइस पर आवाज़ पहचानने के लिए Whisper का लगभग 60 MB डाउनलोड होगा। ऑडियो इसी टैब में रहेगा।')
  $('#sound span').textContent=muted?tr('Sound off','आवाज़ बंद'):tr('Sound on','आवाज़ चालू')
  $('#sound').setAttribute('aria-pressed',String(!muted))
}
function localize(hi){
  const resume=live
  stop()
  agent.hi=hi
  document.documentElement.lang=hi?'hi':'en'
  $('.prefs summary').setAttribute('aria-label',tr('Voice settings','आवाज़ की सेटिंग'))
  document.title=tr('ShelfTalk · Voice ordering','ShelfTalk · बोलकर ऑर्डर करें')
  for(const el of document.querySelectorAll('[data-en]'))el.textContent=tr(el.dataset.en,el.dataset.hi)
  $('#en').setAttribute('aria-pressed',String(!hi))
  $('#hi').setAttribute('aria-pressed',String(hi))
  $('input').placeholder=tr('Or type your order…','या अपना ऑर्डर लिखें…')
  $('input').setAttribute('aria-label',$('input').placeholder)
  $('form button').setAttribute('aria-label',tr('Send','भेजें'))
  status('idle')
  tip(ai?tr('Tell me what you need, or ask for ideas within a budget.','अपनी सूची बोलें या बजट के हिसाब से सुझाव माँगें।'):tr('Try “Add two eggs one sugar” or “two breads”.','बोलें, जैसे “दो अंडे एक चीनी”।'))
  const prompt=session.offer.length?tr('Would you like to add the suggestion?','सुझाव कार्ट में जोड़ूँ?'):agent.prompt()
  render(prompt)
  if(resume){live=true;speak(prompt)}
}
async function submit(text,low=false,alternatives=[]){
  if(!text.trim())return
  testing=false
  $('#budgetOptions').hidden=true
  $('#budgetButton').setAttribute('aria-expanded','false')
  interrupt()
  $('#chips').inert=false
  const heard=tr('Heard · ','सुना · ')+text+(low?tr(' (uncertain)',' (अस्पष्ट)'):'')
  agent.heard=heard
  log(heard)
  tip(heard)
  const id=epoch, controller=new AbortController()
  waiting=controller
  const slow=setTimeout(()=>{
    if(waiting===controller)tip(tr('The model is warming up. You can still use the cart.','मॉडल लोड हो रहा है। आप कार्ट इस्तेमाल कर सकते हैं।'))
  },4500)
  let result
  try{
    result=await session.turn(agent,text,{enabled:ai,low,alternatives,signal:controller.signal,
      onWait:()=>{
        status('thinking')
        $('#chips').inert=true
        promptText(tr('Let me check…','एक पल…'))
        $('#proposal').hidden=true
      }})
  }catch{
    result={reply:tr('Please check the cart and try again.','कार्ट जाँचें और फिर से बोलें।'),via:'local fallback'}
  }finally{clearTimeout(slow)}
  if(!result||epoch!==id||controller.signal.aborted)return
  waiting=null
  $('#chips').inert=false
  const {reply,via}=result
  tip(heard)
  if(via!=='local')log('↳ '+via)
  $('#context').textContent=via==='local fallback'?tr('Using local rules','स्थानीय नियम'):via.startsWith('LFM')?'LFM2.5':''
  render(reply)
  if(agent.reviewing||agent.done)review()
  else if(dialog.open)dialog.close()
  if(live)speak(reply)
  else status('idle')
}
function review(){
  const lines=order(agent.q,agent.hi)
  $('#stage').textContent=agent.done?tr('DEMO RECEIPT','डेमो रसीद'):tr('CHECKOUT','चेकआउट')
  $('#reviewTitle').textContent=agent.done?tr('Order confirmed','ऑर्डर पक्का हुआ'):tr('Review your order','ऑर्डर जाँचें')
  $('#summary').textContent=tr('Demo only. No payment or delivery.','सिर्फ़ डेमो। कोई भुगतान या डिलीवरी नहीं होगी।')
  $('pre').textContent=lines.map(([name,size,q,price,sum])=>q+' × '+name+' ('+size+')  ·  ₹'+sum).join('\n')
  $('#bill').textContent='₹'+total(agent.q)
  if(session.budget!==null)$('#summary').textContent=$('#balance').textContent+' · '+$('#summary').textContent
  $('#trialEnd').hidden=!trial||!agent.done
  $('#trialEnd').textContent=tr('Did the receipt match what you meant? Tell the person who shared this link what you had to repeat or correct.','क्या रसीद सही है? जिसने लिंक भेजा उसे बताएँ कि क्या दोहराना या ठीक करना पड़ा।')
  $('#edit').textContent=agent.done?tr('New order','नया ऑर्डर'):tr('Edit cart','कार्ट बदलें')
  $('#confirm').hidden=agent.done
  $('#reviewHint').textContent=agent.done?tr('Copy your receipt or save it as a CSV.','रसीद कॉपी करें या CSV में सेव करें।'):
    live?tr('Wait for Listening, then say “confirm order” or “edit cart”.','सुन रहे हैं दिखने पर “ऑर्डर पक्का करें” या “कार्ट बदलें” कहें।'):tr('Check the quantities before confirming.','पक्का करने से पहले मात्रा जाँच लें।')
  if(download)URL.revokeObjectURL(download)
  const head=tr('Item,Size,Quantity,Unit price INR,Line total INR','\ufeffसामान,माप,मात्रा,कीमत,कुल')
  $('#csv').href=download=URL.createObjectURL(new Blob([[head,...lines.map(l=>l.join(',')),tr('Total','कुल')+',,,,'+total(agent.q)].join('\r\n')],{type:'text/csv;charset=utf-8'}))
  $('#copy').textContent=tr('Copy order','कॉपी करें')
  $('#copy').disabled=!lines.length
  if(!dialog.open)dialog.showModal()
}
$('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('pre').textContent+'\n'+tr('Total','कुल')+' ₹'+total(agent.q));$('#copy').textContent=tr('Copied ✓','कॉपी हो गया ✓')}
  catch{$('#summary').textContent=tr('Select the order text to copy it.','कॉपी करने के लिए ऑर्डर का टेक्स्ट चुनें।')}
}
$('#edit').onclick=()=>{
  if(agent.done){dialog.close();resetOrder()}
  else submit(tr('edit cart','कार्ट बदलें'))
}
$('#confirm').onclick=()=>submit(tr('confirm order','ऑर्डर पक्का करें'))
dialog.oncancel=e=>{e.preventDefault();if(agent.done){stop();dialog.close()}else submit('edit cart')}
$('#orb').onclick=$('#talk').onclick=()=>{
  if(agent.done)return review()
  if(live)return stop()
  interrupt()
  testing=false
  live=true
  listen(epoch)
}
$('#testMic').onclick=()=>{
  if(testing)return stop()
  stop()
  testing=true
  capture(epoch,true)
}
$('#mode').onclick=()=>{
  $('.prefs').open=false
  backup=!backup
  stop(backup?tr('Press Start to load the voice model.','मॉडल लोड करने के लिए शुरू करें।'):tr('Browser voice selected.','ब्राउज़र मोड चुना गया।'))
}
$('#sound').onclick=()=>{
  muted=!muted
  status($('.voice').dataset.state)
  if(muted&&$('.voice').dataset.state==='speak')synth?.cancel()
}
$('#hi').onclick=()=>localize(true)
$('#en').onclick=()=>localize(false)
$('#aiToggle').onclick=()=>{
  stop()
  $('.prefs').open=false
  ai=!ai
  const limit=session.budget
  session=new ShelfSession()
  session.budget=limit
  $('#context').textContent=''
  localize(agent.hi)
  tip(ai?tr('AI can use recent chat and your cart for suggestions.','AI सुझावों के लिए बातचीत और कार्ट इस्तेमाल करेगा।'):tr('AI off. Direct orders still work.','AI बंद है। आप सीधे ऑर्डर कर सकते हैं।'))
}
$('form').onsubmit=e=>{e.preventDefault();submit($('input').value);$('input').value=''}
$('#undo').onclick=()=>submit(tr('undo','वापस'))
$('#finish').onclick=()=>agent.done?review():submit(tr('checkout','ऑर्डर दिखाओ'))
$('#reset').onclick=()=>{
  if(!agent.done&&(agent.history.length||session.budget!==null||session.offer.length)&&!confirm(tr('Clear the cart and conversation?','कार्ट और बातचीत मिटाएँ?')))return
  resetOrder()
}
function resetOrder(){
  stop()
  agent=new Cart(agent.hi)
  session=new ShelfSession()
  $('#context').textContent=''
  $('#log').replaceChildren()
  $('input').value=''
  localize(agent.hi)
  closeMenu()
}
$('#voiceHelp').onclick=()=>{
  const resume=live
  $('#mode').click()
  if(resume)$('#talk').click()
}
$('#budgetButton').onclick=()=>{
  const options=$('#budgetOptions')
  options.hidden=!options.hidden
  $('#budgetButton').setAttribute('aria-expanded',String(!options.hidden))
}
for(const button of document.querySelectorAll('[data-limit]')){
  button.onclick=()=>{
    const limit=button.dataset.limit
    submit(limit?tr('Set my budget to ','बजट ')+limit:tr('Clear budget','बजट हटाओ'))
  }
}
function closeMenu(){
  $('.prefs').open=false
  $('#budgetOptions').hidden=true
  $('#budgetButton').setAttribute('aria-expanded','false')
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()})
document.addEventListener('click',e=>{
  if(!e.target.closest('.prefs'))$('.prefs').open=false
  if(!e.target.closest('.tally')){
    $('#budgetOptions').hidden=true
    $('#budgetButton').setAttribute('aria-expanded','false')
  }
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(live||testing||waiting))stop()})
window.addEventListener('pagehide',()=>stop())
localize(false)
