const $=q=>document.querySelector(q)
const dialog=$('dialog')
let agent=new Cart(), download
let session=new ShelfSession(), ai=location.protocol!=='file:'&&!new URLSearchParams(location.search).has('local'), waiting=null
function cancelTurn(){
  if(!waiting)return
  waiting.abort()
  waiting=null
  $('#prompt').textContent=agent.prompt()
}
const tr=(en,hi)=>agent.hi?hi:en
const locale=()=>tr('en-IN','hi-IN')
const tip=s=>$('#tip').textContent=s
const icons=['🥛','🍞','🥚','🍚','🌾','🍵']
const tiles=['#dceeff','#fff0cb','#ffe4d4','#ece4ff','#fdf1ca','#d7f5e7']
function log(text){
  const p=document.createElement('p')
  p.textContent=text
  $('#log').prepend(p)
}
function render(text){
  $('#prompt').textContent=text
  log('ShelfTalk · '+text)
  const count=itemCount(agent.q)
  $('#progress').textContent=tr(count+(count===1?' item':' items'),count+' इकाई')
  $('#amount').textContent='₹'+total(agent.q)
  $('#rows').replaceChildren()
  products.forEach(([name,size,price],i)=>{
    const n=agent.q[i],row=document.createElement('div')
    row.className='row'+(n?' selected':'')
    row.style.setProperty('--tile',tiles[i])
    row.innerHTML='<button class="product"><b>'+icons[i]+'</b>'+agent.name(i)+'<em>'+tr(size,hindiSizes[i])+'</em></button><span class="price">₹'+price+'</span>'+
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
  $('#undo').disabled=!agent.history.length||!!agent.pending||agent.done
  $('#finish').disabled=!count||!!agent.pending
  $('#qty').textContent=count
  $('#chips').replaceChildren()
  const choices=agent.pending?[['Yes','हाँ'],['No','नहीं']]:agent.missed?products.map(([name],i)=>[name,hindiNames[i]]):
    ai&&session.offer.length?[[session.offer.length===1?'Add it':'Add both','हाँ'],['No thanks','नहीं'],['Total','कुल']]:
    agent.focus>=0?[['1','1'],['2','2'],['4','4'],['Cancel','नहीं']]:
    count?[['Total','कुल'],['Undo','वापस'],['Checkout','ऑर्डर दिखाओ']]:
      ai?[['Breakfast under ₹100','₹100 में नाश्ता'],['2 bread','2 ब्रेड'],['6 eggs','6 अंडे']]:
        [['4 milk','4 दूध'],['2 bread','2 ब्रेड'],['6 eggs','6 अंडे']]
  for(const labels of choices){
    const b=document.createElement('button')
    b.textContent=tr(...labels)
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
  $('#mode').textContent=backup?tr('On-device mode · Switch to browser','डिवाइस मोड · ब्राउज़र चुनें'):tr('Mic trouble? Try on-device voice','दिक्कत है? डिवाइस मोड आज़माएँ')
  $('#mode').hidden=!Recognition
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
  document.title=tr('ShelfTalk · Voice ordering','ShelfTalk · बोलकर ऑर्डर करें')
  for(const el of document.querySelectorAll('[data-en]'))el.textContent=tr(el.dataset.en,el.dataset.hi)
  $('#en').setAttribute('aria-pressed',String(!hi))
  $('#hi').setAttribute('aria-pressed',String(hi))
  $('input').placeholder=tr('Or type your order…','या अपना ऑर्डर लिखें…')
  $('input').setAttribute('aria-label',$('input').placeholder)
  $('form button').setAttribute('aria-label',tr('Send','भेजें'))
  status('idle')
  tip(ai?tr('Try “What can I get for breakfast under ₹100?”','पूछें “₹100 में नाश्ते के लिए क्या मिलेगा?”'):tr('Try “Add two eggs one sugar” or “two breads”.','बोलें, जैसे “दो अंडे एक चीनी”।'))
  render(agent.prompt())
  if(resume){live=true;speak(agent.prompt())}
}
async function submit(text,low=false,alternatives=[]){
  if(!text.trim())return
  testing=false
  interrupt()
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
        $('#prompt').textContent=tr('Let me check…','एक पल…')
      }})
  }catch{
    result={reply:tr('Please check the cart and try again.','कार्ट जाँचें और फिर से बोलें।'),via:'local fallback'}
  }finally{clearTimeout(slow)}
  if(!result||epoch!==id||controller.signal.aborted)return
  waiting=null
  const {reply,via}=result
  tip(heard)
  if(via!=='local')log('↳ '+via)
  $('#context').textContent=[via==='local fallback'?tr('Using local rules','स्थानीय नियम'):via.startsWith('LFM')?'LFM2.5':null,
    ai&&session.budget!==null?tr('Budget ₹','बजट ₹')+session.budget:null].filter(Boolean).join(' · ')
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
  ai=!ai
  session=new ShelfSession()
  $('#context').textContent=''
  localize(agent.hi)
  tip(ai?tr('AI can use recent chat and your cart for suggestions.','AI सुझावों के लिए बातचीत और कार्ट इस्तेमाल करेगा।'):tr('AI off. Direct orders still work.','AI बंद है। आप सीधे ऑर्डर कर सकते हैं।'))
}
$('form').onsubmit=e=>{e.preventDefault();submit($('input').value);$('input').value=''}
$('#undo').onclick=()=>submit(tr('undo','वापस'))
$('#finish').onclick=()=>agent.done?review():submit(tr('checkout','ऑर्डर दिखाओ'))
$('#reset').onclick=()=>{
  if(!agent.done&&agent.history.length&&!confirm(tr('Clear the cart and conversation?','कार्ट और बातचीत मिटाएँ?')))return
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
  stop(tr('Start a new order.','नया ऑर्डर शुरू करें।'))
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(live||testing||waiting))stop()})
window.addEventListener('pagehide',()=>stop())
localize(false)

// A decorative ribbon. The separate meter in Test mic shows actual input levels.
const curves=Array.from({length:20},()=>{
  const path=document.createElementNS('http://www.w3.org/2000/svg','path')
  $('#waves').append(path)
  return path
})
let last=-100
function draw(time){
  const moving=!matchMedia('(prefers-reduced-motion: reduce)').matches
  if(time-last>65){
    last=time
    const phase=time*((live||testing) ? .003 : .00045)
    curves.forEach((p,j)=>{
      let d=''
      for(let x=0;x<=520;x+=5){
        const y=70+(24+16*Math.sin(x*.027+j*.075)+loudness*18)*Math.sin(x*.032+phase+j*.123)+(j-10)*1.2
        d+=(x?'L':'M')+x+' '+y.toFixed(1)
      }
      p.setAttribute('d',d)
      p.setAttribute('opacity',.24+.5*Math.sin(j*.17)**2)
    })
  }
  if(moving)requestAnimationFrame(draw)
}
draw(0)
