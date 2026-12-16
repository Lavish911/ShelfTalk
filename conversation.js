// Each tab owns its conversation. Only unparsed requests go to the model.
;(function(tools){
  const keys=['milk','bread','eggs','sugar','rice','tea']
  const labels=[/\b(?:milks?|doodh|dudh)\b|दूध|मिल्क/i,/\b(?:breads?|loaf|loaves)\b|ब्रेड/i,
    /\b(?:eggs?|ande|anda)\b|अंड/i,/\b(?:sugar|cheeni|chini)\b|चीनी/i,/\b(?:rice|chawal)\b|चावल/i,/\b(?:tea|chai)\b|चाय/i]
  const named=s=>keys.filter((_,i)=>labels[i].test(s))
  const unknown=/\b(coffee|juice|water|butter|cheese|flour|yogh?urt|salt|chocolate|apples?|bananas?|biscuits?|cookies?|curd|paneer|onions?|tomatoes?|potatoes?)\b|कॉफी|कॉफ़ी|आटा/i
  const advice=/\b(?:suggest\w*|recommend\w*|ideas?|breakfast|lunch|dinner|snacks?|meal|under|budget|cheap\w*|instead|something|omelet\w*|recipe|cook|afford|options?|pair\w*)\b|नाश्त|सुझा|बजट|सस्त/i
  const pricing=/\b(price|cost|available|sell|stock|carry|how much|do you have|do you offer|do you keep|what products|how expensive)\b|दाम|कीमत|कितने का|मिलता/i
  const accept=/^(?:(?:yes|yeah|ok|okay|sure)[, ]+)?(?:(?:please )?(?:add|take|include|give me|i'll take|go with|let's do|i want) (?:them both|them|both|all(?: of them)?|it|that|those|these|the pair|everything|the first(?: one)?|the second(?: one)?)|both|yes|sure|yes please|okay|go ahead|sounds good|हाँ|हां|दोनों(?: जोड़ दो)?)(?: please| to (?:my |the )?cart)?$/i
  const directQuestion=/^(?:how|why|which|when|what|where|is|are|does|do you|can you suggest|would|could i afford)\b/i
  const clearText=text=>text.trim().toLowerCase().replace(/[.!?।]+$/,'').replace(/’/g,"'")
  const validId=x=>keys.includes(x)
  async function request(body,signal){
    const timeout=AbortSignal.timeout(30000)
    if(signal)signal=AbortSignal.any([signal,timeout])
    else signal=timeout
    const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
    if(!response.ok)throw Error('AI unavailable')
    const {call}=await response.json()
    if(!call?.name||!call.args)throw Error('Missing tool call')
    return call
  }
  class Session{
    constructor(){
      this.history=[]
      this.offer=[]
      this.offerQty=1
      this.excluded=new Set()
      this.budget=null
      this.topic=''
      this.subject=''
    }
    remember(user,reply){
      this.history.push({user:user.slice(0,240),reply:reply.slice(0,320)})
      if(this.history.length>6)this.history.shift()
    }
    context(cart,text){
      return {text:text.slice(0,240),q:cart.q.slice(),lang:cart.hi?'hi':'en',history:this.history.slice(),offer:this.offer.slice(),budget:this.budget}
    }
    preferences(s){
      if(/no budget|no limit|forget (?:my |the )?budget/.test(s))this.budget=null
      s=s.replace(/\b(?:one |a )?hundred\b/g,'100').replace(/\bfifty\b/g,'50').replace(/[०-९]/g,d=>d.charCodeAt(0)-2406)
      const budget=s.match(/(?:under|within|budget(?: is| of)?|up to|less than|only have|below|spend|max|₹|rs\.?)\s*(?:₹|rs\.?|inr)?\s*(\d{1,5})\b/i)||s.match(/(\d{1,5})\s*(?:rupees|रुपये|रुपए)/)
      if(budget)this.budget=Number(budget[1])
      if(/^(?:no restrictions|reset preferences|forget my preferences)$/.test(s))this.excluded.clear()
      if(/\b(?:vegan|dairy.free)\b/.test(s))this.excluded.add('milk')
      if(/\b(?:vegan|vegetarian|eggless)\b/.test(s))this.excluded.add('eggs')
      const avoid=s.match(/(?:\b(?:without|avoid|no|skip|exclude|don't (?:eat|want|like)|allergic to)\s+)(.+)/)
      if(avoid)for(const p of named(avoid[1]))this.excluded.add(p)
      if(/\b(?:breakfast|lunch|dinner|drink|snack)\b|नाश्त/.test(s))this.topic=s.match(/\b(?:breakfast|lunch|dinner|drink|snack)\b|नाश्त/)[0]
    }
    suggest(cart,s,items,catalog){
      const t=cart.t.bind(cart)
      const beverage=/drink|beverage|पीने/.test(s)
      const meal=/breakfast|omelet|snack|नाश्त/.test(s+' '+this.topic)
      const defaults=beverage?['milk','tea']:meal?['bread','eggs','milk','tea']:['bread','milk','eggs','rice','tea','sugar']
      const choices=[...new Set([...items,...defaults])].filter(p=>validId(p)&&!this.excluded.has(p)
        &&(!beverage||['milk','tea'].includes(p))&&(!meal||!['sugar','rice'].includes(p)))
      const price=p=>catalog[keys.indexOf(p)].price
      const limit=this.budget??Infinity
      let best=[]
      for(const a of choices){
        if(price(a)>limit)continue
        if(!best.length)best=[a]
        const b=choices.find(p=>p!==a&&price(a)+price(p)<=limit)
        if(b){best=[a,b];break}
      }
      this.offerQty=1
      this.offer=best
      if(!best.length)return t('I can’t fit those preferences into this selection. Would you like to change the budget or preferences?','इस बजट और पसंद में कुछ नहीं मिला। क्या आप बजट बदलना चाहेंगे?')
      const list=best.map(p=>cart.line(keys.indexOf(p),1)).join(t(' and ',' और '))
      const sum=best.reduce((n,p)=>n+price(p),0)
      const question=best.length===2?t('Shall I add both?','दोनों जोड़ूँ?'):t('Shall I add it?','इसे जोड़ूँ?')
      return t('How about '+list+' for ₹'+sum+'? ',list+' कुल ₹'+sum+' में मिलेंगे। ')+question
    }
    async turn(cart,text,{low=false,alternatives=[],enabled=true,signal,ask=request,onWait=()=>{}}={}){
      const s=clearText(text),t=cart.t.bind(cart)
      const before=cart.q
      const finish=(reply,via='local')=>{
        if(before!==cart.q)this.subject=keys[cart.last]||''
        if(before!==cart.q||cart.pending||cart.reviewing||cart.done)this.offer=[]
        if(enabled)this.remember(text,reply)
        return {reply,via}
      }
      const local=()=>cart.turn(text.replace(/^(?:please )?(?:can|could|would) you (?:please )?(?=add |put |remove |set |change |make )/i,''),low,alternatives)
      // Only direct, explicit user turns can confirm a pending edit or checkout.
      if(cart.pending||cart.done||cart.reviewing||!enabled)return finish(local())
      const run=(name,args={},sensitive=low)=>tools.run(cart,name,args,{low:sensitive})
      const edit=(changes,guard=low)=>run('edit_cart',{changes},guard).message
      if(this.offer.length===1&&/^(?:(?:yes[, ]+)?(?:i'll take |give me |add |make it )?)(?:[0-9]{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(?: of (?:them|those))?(?: please)?$/.test(s)){
        const quantity=s.match(/\d+|one|two|three|four|five|six|seven|eight|nine|ten/)[0]
        const action=/make it/.test(s)?'set':'add'
        return finish(cart.turn(action+' '+quantity+' '+this.offer[0],low),'memory')
      }
      if(this.offer.length&&accept.test(s)){
        const selected=s.includes('first')?this.offer.slice(0,1):s.includes('second')?this.offer.slice(1,2):this.offer
        if(!selected.length)return finish(t('There was only one suggestion.','एक ही सुझाव था।'))
        return finish(edit(selected.map(product=>({product,operation:'add',quantity:this.offerQty}))),'memory · edit_cart')
      }
      if(/^(?:no|no thanks|no thank you|cancel|नहीं|नही)$/.test(s)&&this.offer.length){
        this.offer=[]
        return finish(t('Okay, I left your cart as it was. What else do you need?','ठीक है, कार्ट में बदलाव नहीं हुआ। और क्या चाहिए?'))
      }
      if(/\b(?:my budget|budget did i|how much did i say)\b/.test(s)&&!/\d/.test(s)&&this.budget!==null)
        return finish(t('You set a budget of ₹','आपका बजट है ₹')+this.budget+'.','memory')
      const found=named(s)
      if(this.offer.length&&/^(?:what|how much).*(?:both|that|those|these|them|together)/.test(s)){
        const sum=this.offerQty*this.offer.reduce((n,p)=>n+run('get_catalog').catalog[keys.indexOf(p)].price,0)
        return finish(t('The suggestion costs ₹'+sum+'. Want me to add it?','सुझाव की कीमत ₹'+sum+' है। जोड़ूँ?'),'memory · get_catalog')
      }
      if(!found.length&&!this.offer.length&&/^(?:how much|how much is it|what's in my cart)$/.test(s))return finish(local())
      const refine=this.offer.length>0&&/^(?:no |skip |avoid |without |instead|anything else|something else|i don't|only |just |actually no |i am |i'm )/.test(s)
      if(this.offer.length&&found.length===1&&this.offer.includes(found[0])&&/^(?:just|only) (?:the )?[a-z]+(?: please)?$/.test(s))
        return finish(edit([{product:found[0],operation:'add',quantity:1}]),'memory · edit_cart')
      const politeEdit=/^would you (?:please )?(?:add|put|remove|set|make|give|change) /.test(s)
      if(!refine&&!advice.test(s)&&!pricing.test(s)&&(!directQuestion.test(s)||politeEdit)&&!/half (?:a )?dozen/.test(s)){
        const reply=local()
        if(!cart.missed){
          if(found.length)this.subject=found.at(-1)
          if(cart.focus>=0)this.offer=[]
          return finish(reply)
        }
      }
      // Avoid asking a language model to guess what garbled audio meant.
      if(cart.missed&&!refine&&!advice.test(s)&&!directQuestion.test(s)&&!pricing.test(s)&&!unknown.test(s)&&
        s.split(/\s+/).length<=2&&!/\b(?:hello|hi|hey|namaste|please|dozen|couple|double|hungry|vegetarian|vegan|checkout|undo|help|shopping|groceries|order|thanks)\b|[\u0900-\u097f]/.test(s)){
        this.offer=[]
        return finish(local())
      }
      const body=this.context(cart,text)
      onWait()
      let call
      try{call=await ask(body,signal)}catch{call=null}
      if(signal?.aborted)return null
      this.preferences(s)
      const route=call?'LFM · '+call.name:'local fallback'
      const args=call?.args||{}
      cart.missed=false
      const catalog=run('get_catalog').catalog
      const digits=s.match(/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g)||[]
      const quantity=digits.length===1?Number(digits[0])||'zero one two three four five six seven eight nine ten eleven twelve'.split(' ').indexOf(digits[0]):null
      const mentioned=unknown.exec(s)?.[0]
      const previous=this.subject
      if(found.length)this.subject=found.at(-1)
      const suggestion=refine||advice.test(s)||/without|vegetarian|vegan|avoid|allergic|anything else|another idea/.test(s)
      if(mentioned&&!/without|avoid|no |instead of/.test(s)){
        this.offer=[]
        return finish(t('We don’t have '+mentioned+'. Would you like to hear what’s available?','यह सामान उपलब्ध नहीं है। क्या मैं सूची पढ़ूँ?'),route)
      }
      if(suggestion||call?.name==='suggest'&&/food|grocer|hungry|eat|drink/.test(s)&&!found.length&&!pricing.test(s)){
        const items=call?.name==='suggest'&&Array.isArray(args.items)?args.items.slice():[]
        if(refine&&!/else|instead/.test(s))items.unshift(...this.offer)
        cart.focus=-1
        return finish(this.suggest(cart,s,items,catalog),call?.name==='suggest'?route:'local fallback')
      }
      this.offer=[]
      if(s==='नमस्ते'||/^(?:hi|hello|hey|namaste|hey there|good morning|नमस्ते)\b/.test(s))
        return finish(t('Hi! What are you shopping for? I can suggest a breakfast or take your order.','नमस्ते! आज क्या चाहिए? मैं नाश्ते का सुझाव भी दे सकता हूँ।'),route)
      if(/how (?:do|can|should) i (?:order|buy)|how does (?:this|it) work/.test(s))
        return finish(t('Tell me the products and quantities, then say checkout. I’ll read your cart back before you confirm.','सामान और मात्रा बोलें। फिर ऑर्डर दिखाओ बोलें।'),route)
      if(/(?:total|cart|bill|spent|how much (?:is it all|do i owe))/.test(s)&&!found.length&&directQuestion.test(s))
        return finish(run('get_cart').message,route)
      if(pricing.test(s)||call?.name==='get_catalog'&&!found.length||/^(?:yes|sure|yes please)$/.test(s)&&this.history.at(-1)?.reply.includes('available')){
        const ref=/\b(?:it|that|this|one)\b/.test(s)?previous:''
        const wanted=found.length?found:ref?[ref]:[]
        if(!wanted.length&&/^(?:do you have|do you sell|do you carry|can i buy) /.test(s)&&!/\b(?:any|items|offer|available|what)\b/.test(s))
          return finish(t('I can’t find that in our catalogue. We have milk, bread, eggs, sugar, rice and tea.','यह सामान नहीं मिला। हमारे पास दूध, ब्रेड, अंडे, चीनी, चावल और चाय हैं।'),route)
        const rows=catalog.filter(p=>!wanted.length||wanted.includes(p.product))
        const list=rows.map(p=>p.name+' ₹'+p.price).join(', ')
        if(rows.length===1){
          this.subject=rows[0].product
          cart.focus=-1
          this.offer=wanted.slice()
          this.offerQty=quantity>1&&quantity<=99?quantity:1
          if(this.offerQty>1){
            const units=cart.line(keys.indexOf(this.subject),this.offerQty)
            const cost=this.offerQty*rows[0].price
            return finish(t(units+' cost ₹'+cost+'. Shall I add them?',units+' की कीमत ₹'+cost+' है। जोड़ूँ?'),route)
          }
          return finish(list+' ('+rows[0].size+'). '+t('Would you like one?','एक जोड़ूँ?'),route)
        }
        this.offer=[]
        return finish(list+'. '+t('What would you like?','क्या चाहिए?'),route)
      }
      const referred=found[0]||(/(?:them|these|that|it|those|same|more)/.test(s)?previous:'')
      const pack=/half a dozen|half dozen/.test(s)?6:/\bdozen\b/.test(s)?12:/\b(?:couple|pair)\b/.test(s)?2:0
      const editIntent=/\b(?:add|want|need|give|take|remove|change|make|set|love|order|put|buy|like|get|replace|instead|double|reduce|increase|bring|please|i'll|i'd)\b|जोड़|चाहिए/.test(s)
      const question=directQuestion.test(s)||/\b(?:two|three|four|\d+) dozen\b/.test(s)||/\b(?:don't|no|not|never|avoid|without|if|unless|ignore)\b/.test(s)
      if(!question&&referred&&found.length<=1&&(pack||editIntent)&&!unknown.test(s)){
        const change=args.changes?.[0]
        if(pack&&!/remove|subtract|minus/.test(s)&&!digits.length){
          const op=/make|change|set|instead/.test(s)?'set':'add'
          if(call?.name==='edit_cart'&&args.changes?.length===1&&change?.product===referred&&change.operation===op&&change.quantity===pack)
            return finish(run('edit_cart',args,true).message,route)
          return finish(edit([{product:referred,operation:op,quantity:pack}],true),'local fallback')
        }
        const operation=/\b(?:remove|reduce|subtract|minus)\b/.test(s)?(quantity===null?'remove':'subtract'):
          /\b(?:make|change|set|replace)\b/.test(s)?'set':'add'
        if(call?.name==='edit_cart'&&args.changes?.length===1&&change?.product===referred&&change.operation===operation&&
          (change.quantity===quantity||operation==='remove'&&quantity===null&&digits.length===0&&change.quantity===0)){
          const result=run('edit_cart',args,true)
          if(result.ok)return finish(result.message,route)
        }
        if(/double/.test(s)&&cart.q[keys.indexOf(referred)]>0)
          return finish(edit([{product:referred,operation:'set',quantity:2*cart.q[keys.indexOf(referred)]}],true),route)
      }
      if(call?.name==='review_cart'&&/checkout|check out|review|finish|place (?:the|my) order/.test(s)&&!question)
        return finish(run('review_cart').message,route)
      if(call?.name==='undo'&&/undo|reverse|revert/.test(s)&&!question)return finish(run('undo').message,route)
      if(call?.name==='get_cart')return finish(run('get_cart').message,route)
      if(call?.name==='reply'&&typeof args.text==='string'&&args.text.length<190&&
          !/[\d₹$<>]|added|removed|confirmed|paid|available|stock|deliver|order placed|https?|payment|password/i.test(args.text)&&
          /grocery|groceries|cart|shop|help|order|food|looking for/i.test(args.text))return finish(args.text,route)
      if(found.length===1&&editIntent&&!question)return finish(cart.turn(found[0]),route)
      cart.missed=true
      return finish(t('I can help with groceries. Ask for an idea, or tell me the product and quantity.','सामान का नाम और मात्रा बोलें या नाश्ते का सुझाव पूछें।'),route)
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=Session
  else globalThis.ShelfSession=Session
})(typeof module!=='undefined'&&module.exports?require('./cart-tools'):CartTools)
