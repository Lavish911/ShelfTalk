// Each tab owns its conversation. Only unparsed requests go to the model.
;(function(tools){
  const keys=['milk','bread','eggs','sugar','rice','tea']
  const labels=[/\b(?:milks?|doodh|dudh)\b|दूध|मिल्क/i,/\b(?:breads?|loaf|loaves)\b|ब्रेड/i,
    /\b(?:eggs?|ande|anda)\b|अंड/i,/\b(?:sugar|cheeni|chini)\b|चीनी/i,/\b(?:rice|chawal)\b|चावल/i,/\b(?:tea|chai)\b|चाय/i]
  const named=s=>keys.filter((_,i)=>labels[i].test(s))
  const unknown=/\b(coffee|juice|water|butter|cheese|flour|yogh?urt|salt|chocolate|apples?|bananas?|biscuits?|cookies?|curd|paneer|onions?|tomatoes?|potatoes?)\b|कॉफी|कॉफ़ी|आटा/i
  const advice=/\b(?:suggest\w*|recommend\w*|ideas?|breakfast|lunch|dinner|snacks?|meal|under|budget|cheap\w*|instead|something|omelet\w*|recipe|cook|afford|options?|pair\w*)\b|नाश्त|सुझा|बजट|सस्त/i
  const pricing=/\b(price|cost|available|sell|stock|carry|how much|do you have|do you offer|do you keep|what products|how expensive)\b|दाम|कीमत|कितने का|मिलता/i
  // Chrome sometimes returns several final fragments as one reply, e.g.
  // "Yes. Add it, add both." Consume the entire reply before applying one edit.
  const affirmative=/^(?:yes|yep|yeah|yup|ok(?:ay)?|sure|go ahead|sounds good|please do|do it|absolutely|correct|haan|han|हाँ|हां|जी)(?= |$)/
  const addReply=/^(?:(?:can you |could you |would you |you can )?(?:please )?(?:add|take|include|give me|i'll take|go with|let's do|i want|put) (?:them both|both(?: of (?:them|these|those|the items)|(?: the)? (?:items|things|products))?|them|all(?: of them)?|it|that|those|these|the pair|everything|(?:the )?(?:first|second)(?: one)?)(?: (?:in|into|to) (?:my |the )?(?:basket|cart|order))?|both(?: of them)?|दोनों(?: जोड़ दो| डाल दो)?|जोड़ दो|इसे जोड़ दो|dono(?: add kar do)?)(?= |$)/
  function confirmation(text){
    let rest=clearText(text).replace(/[,.!?।…]+/g,' ').replace(/\s+/g,' ').trim()
    if(/^(?:no|nope|no thanks|no thank you|cancel|never mind|(?:no |please )?(?:don't|do not)(?: add (?:it|them|both))?|नहीं|नही|नहि|nahi)$/.test(rest))return 'no'
    let decision=null
    while(rest){
      if(decision&&rest.startsWith('and ')&&addReply.test(rest.slice(4)))rest=rest.slice(4)
      const part=rest.match(addReply)?.[0]
      const phrase=part||rest.match(affirmative)?.[0]||rest.match(/^(?:please|thank you|thanks|um|uh)(?= |$)/)?.[0]
      if(!phrase)return null
      if(part){
        const which=/first/.test(part)?'first':/second/.test(part)?'second':'add'
        if(decision&&decision!=='yes'&&decision!==which)return null
        decision=which
      }else if(affirmative.test(phrase))decision||='yes'
      rest=rest.slice(phrase.length).trim()
    }
    return decision
  }
  const unsureReply=/^(?:yes|ok(?:ay)?|yeah|yep|sure|please add|add|both|हाँ|हां|जी)(?:[,.! ]|$)/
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
      this.checking=null
      this.justAdded=false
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
      const budget=s.match(/(?:under|within|(?:बजट|budget)(?: is| of| to)?|up to|less than|only have|below|spend|max|₹|rs\.?)\s*(?:₹|rs\.?|inr)?\s*(\d{1,5})\b/i)||s.match(/(\d{1,5})\s*(?:rupees|रुपये|रुपए)/)
      if(budget)this.budget=Number(budget[1])
      if(/^(?:no restrictions|reset preferences|forget my preferences)$/.test(s))this.excluded.clear()
      if(/\b(?:vegan|dairy.free)\b/.test(s))this.excluded.add('milk')
      if(/\b(?:vegan|vegetarian|eggless)\b/.test(s))this.excluded.add('eggs')
      const avoid=s.match(/(?:\b(?:without|avoid|no|skip|exclude|don't (?:eat|want|like)|allergic to)\s+)(.+)/)
      if(avoid)for(const p of named(avoid[1]))this.excluded.add(p)
      if(/\b(?:breakfast|lunch|dinner|drink|snack)\b|नाश्त/.test(s))this.topic=s.match(/\b(?:breakfast|lunch|dinner|drink|snack)\b|नाश्त/)[0]
    }
    // Prices and quantities come from the same cart tools used for checkout.
    // The model never estimates what fits into a budget.
    budgetTurn(cart,s,run,enabled){
      const t=cart.t.bind(cart)
      const product=named(s)
      const clear=/^(?:clear (?:my )?budget|no budget|forget (?:my )?budget|no limit|बजट हटाओ)$/.test(s)
      const set=/^(?:(?:set |change )?(?:my |the )?budget(?: is| of| to)?|मेरा बजट|बजट)\s*(?:₹|rs\.?|inr)?\s*(?:[\d०-९]{1,5}|(?:one |a )?hundred|fifty)(?: rupees| रुपये| है)?$/.test(s)
      const left=/\b(?:how much|what|how many rupees).*(?:left|remaining|still spend|budget remains)|कितन.*(?:बच|बाकी)/.test(s)
      const capacity=product.length===1&&(/\bhow many\b.*(?:afford|can i (?:still )?(?:get|buy|add|fit)|fit)|कितन.*(?:ले|खरीद|आए|जोड़)/.test(s))
      if(!clear&&!set&&!left&&!capacity)return null
      const spent=run('get_cart').cart.total
      if(clear||set){
        this.offer=[]
        cart.focus=-1
        this.budget=null
        if(clear)return t('Budget cleared. Your basket is unchanged.','बजट हट गया। कार्ट में बदलाव नहीं हुआ।')
        this.preferences(s)
      }else if(capacity&&/₹|\d+ (?:rupees|रुपये)|under|within/.test(s))this.preferences(s)
      if(this.budget===null)return t('What’s your budget? Say “set my budget to 100”.','आपका बजट कितना है? बोलें “बजट 100”।')
      const room=this.budget-spent
      if(room<0)return t('You’re ₹'+(-room)+' over budget. Say undo to reverse the last change.','बजट से ₹'+(-room)+' ज़्यादा है। बदलाव हटाने के लिए वापस बोलें।')
      if(!capacity)return t('₹'+room+' left of ₹'+this.budget+'.','₹'+this.budget+' में से ₹'+room+' बचे हैं।')
      this.offer=[]
      cart.focus=-1
      const p=product[0],i=keys.indexOf(p)
      const price=run('get_catalog').catalog[i].price
      const n=Math.min(99-cart.q[i],Math.floor(room/price))
      if(!n)return cart.q[i]===99?t('That item is at the 99 unit limit.','इस सामान की सीमा 99 है।'):
        t('You have ₹'+room+' left. One more would cost ₹'+price+'.','₹'+room+' बचे हैं। एक की कीमत ₹'+price+' है।')
      this.subject=p
      if(enabled){this.offer=[p];this.offerQty=n}
      const amount=price*n
      return t('You can add '+cart.line(i,n)+' for ₹'+amount+' and have ₹'+(room-amount)+' left.',
        cart.line(i,n)+' ₹'+amount+' में ले सकते हैं। ₹'+(room-amount)+' बचेंगे।')+
        (enabled?t(' Shall I add '+n+'?',' जोड़ूँ?'):'')
    }
    // A swap revises the displayed pair, never an already accepted order.
    swap(cart,s,run){
      if(this.offer.length!==2)return null
      const match=s.match(/^(?:please )?(?:swap|replace|change|switch) (.+?) (?:for|with|to) (.+)$/)||s.match(/^(.+?) की जगह (.+?)(?: कर दो| दो)?$/)
      if(!match)return null
      const t=cart.t.bind(cart)
      const [old,next]=match.slice(1).map(part=>named(part))
      const index=this.offer.indexOf(old[0]),p=next[0]
      if(old.length!==1||next.length!==1||index<0||this.offer.includes(p)||this.excluded.has(p)||unknown.test(s))
        return t('I can’t make that swap. The original suggestion is still here.','यह बदलाव नहीं हो सका। पिछला सुझाव अभी भी है।')
      const pair=this.offer.slice()
      pair[index]=p
      const catalog=run('get_catalog').catalog
      const cost=pair.reduce((sum,key)=>sum+catalog[keys.indexOf(key)].price,0)
      if(this.budget!==null&&cost+run('get_cart').cart.total>this.budget)
        return t('That pair costs ₹'+cost+' and would go over budget. I kept the previous suggestion.','इस जोड़ी की कीमत ₹'+cost+' है। बजट से ज़्यादा होने पर पिछला सुझाव रखा है।')
      this.offer=pair
      const list=pair.map(key=>cart.line(keys.indexOf(key),1)).join(t(' and ',' और '))
      return t(list+' for ₹'+cost+'. Shall I add both?',list+' कुल ₹'+cost+' में। दोनों जोड़ूँ?')
    }
    suggest(cart,s,items,catalog){
      const t=cart.t.bind(cart)
      const beverage=/drink|beverage|पीने/.test(s)
      const meal=/breakfast|omelet|snack|नाश्त/.test(s+' '+this.topic)
      const defaults=beverage?['milk','tea']:meal?['bread','eggs','milk','tea']:['bread','milk','eggs','rice','tea','sugar']
      const choices=[...new Set([...items,...defaults])].filter(p=>validId(p)&&!this.excluded.has(p)
        &&(!beverage||['milk','tea'].includes(p))&&(!meal||!['sugar','rice'].includes(p)))
      const price=p=>catalog[keys.indexOf(p)].price
      const limit=(this.budget??Infinity)-tools.run(cart,'get_cart',{}).cart.total
      let best=[]
      for(const a of choices){
        if(price(a)>limit)continue
        if(!best.length)best=[a]
        const b=choices.find(p=>p!==a&&price(a)+price(p)<=limit)
        if(b){best=[a,b];break}
      }
      this.offerQty=1
      this.offer=best
      if(!best.length)return t('Nothing else fits this budget and your preferences. Try changing the budget or removing an item.','इस बजट और पसंद में कुछ नहीं मिला। क्या आप बजट बदलना चाहेंगे?')
      const list=best.map(p=>cart.line(keys.indexOf(p),1)).join(t(' and ',' और '))
      const sum=best.reduce((n,p)=>n+price(p),0)
      const question=best.length===2?t('Shall I add both?','दोनों जोड़ूँ?'):t('Shall I add it?','इसे जोड़ूँ?')
      return t('How about '+list+' for ₹'+sum+'? ',list+' कुल ₹'+sum+' में मिलेंगे। ')+question
    }
    async turn(cart,text,{low=false,alternatives=[],enabled=true,signal,ask=request,onWait=()=>{}}={}){
      const s=clearText(text),t=cart.t.bind(cart)
      const before=cart.q
      const finish=(reply,via='local')=>{
        if(before!==cart.q){
          this.subject=keys[cart.last]||''
          if(this.budget!==null){
            const excess=tools.run(cart,'get_cart',{}).cart.total-this.budget
            if(excess>0)reply=t('₹'+excess+' over budget. ','बजट से ₹'+excess+' ज़्यादा। ')+reply
          }
        }
        if(before!==cart.q||cart.pending||cart.reviewing||cart.done)this.offer=[]
        if(enabled)this.remember(text,reply)
        return {reply,via}
      }
      const local=()=>cart.turn(text.replace(/^(?:please )?(?:can|could|would) you (?:please )?(?=add |put |remove |set |change |make )/i,''),low,alternatives)
      // Checkout always requires the separate, explicit checkout command.
      const repeat=this.justAdded
      this.justAdded=false
      if(cart.done||cart.reviewing)return finish(local())
      const run=(name,args={},sensitive=low)=>tools.run(cart,name,args,{low:sensitive})
      if(!cart.pending){
        const budgetReply=this.budgetTurn(cart,s,run,enabled)
        if(budgetReply){cart.missed=false;return finish(budgetReply,'budget · get_cart')}
      }
      if(!enabled)return finish(local())
      if(!cart.pending){
        const swapReply=this.swap(cart,s,run)
        if(swapReply)return finish(swapReply,'memory · get_catalog')
      }
      const answer=confirmation(s)
      const conflict=low&&alternatives.some(a=>confirmation(a)==='no'||/\b(?:don't|not|cancel|stop|no)\b|नहीं/i.test(a))
      if(cart.pending){
        if(answer==='no')return finish(cart.turn('no'))
        const adding=cart.pending.ids.every(i=>cart.pending.q[i]>cart.q[i])
        if(answer==='yes'||answer==='add'&&adding){
          if(low)return finish(t('I’m not sure I heard that. Tap Yes to apply the change or No to cancel.','सही से सुनाई नहीं दिया। बदलाव के लिए हाँ या रद्द करने के लिए नहीं दबाएँ।'))
          return finish(cart.turn('yes'))
        }
        return finish(local())
      }
      if(repeat&&!this.offer.length&&(answer==='yes'||answer==='add')){
        this.justAdded=true
        return finish(t('Already added. ','पहले ही जोड़ दिया है। ')+cart.summary(),'memory')
      }
      const edit=(changes,guard=low)=>run('edit_cart',{changes},guard).message
      if(this.offer.length===1&&this.offerQty>1&&/^(?:add (?:them|those) all|all of them|add all of them)$/.test(s))
        return finish(edit([{product:this.offer[0],operation:'add',quantity:this.offerQty}]),'memory · edit_cart')
      if(this.offer.length===1&&/^(?:(?:yes[, ]+)?(?:i'll take |give me |add |make it )?)(?:[0-9]{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(?: of (?:them|those))?(?: please)?$/.test(s)){
        const quantity=s.match(/\d+|one|two|three|four|five|six|seven|eight|nine|ten/)[0]
        const action=/make it/.test(s)?'set':'add'
        return finish(cart.turn(action+' '+quantity+' '+this.offer[0],low),'memory')
      }
      if(this.offer.length&&answer==='no'){
        this.offer=[]
        return finish(t('Okay, I left your cart as it was. What else do you need?','ठीक है, कार्ट में बदलाव नहीं हुआ। और क्या चाहिए?'))
      }
      if(this.offer.length&&answer){
        const selected=answer==='first'?this.offer.slice(0,1):answer==='second'?this.offer.slice(1,2):this.offer
        if(!selected.length)return finish(t('There was only one suggestion.','एक ही सुझाव था।'))
        // The items and price have already been read out. A weak bare "yes"
        // gets one clarification, without replacing the offer with a new edit.
        const repeated=this.checking?.offer===this.offer&&this.checking.answer===answer
        if(conflict||low&&answer!=='add'&&!repeated){
          this.checking=conflict?null:{offer:this.offer,answer}
          const label=answer==='first'||answer==='second'?'Add the '+answer:this.offer.length===2?'Add both':'Add it'
          return finish(t('I’m not sure I heard you. Say or tap “'+label+'” to add the suggestion, or “No thanks” to skip it.','सही से सुनाई नहीं दिया। जोड़ने के लिए हाँ या छोड़ने के लिए नहीं बोलें या दबाएँ।'),'memory')
        }
        const changes=selected.map(product=>({product,operation:'add',quantity:this.offerQty}))
        const result=run('edit_cart',{changes},false)
        if(!result.ok||result.pending)return finish(result.message,'memory · edit_cart')
        this.justAdded=true
        this.checking=null
        const list=selected.map(p=>cart.line(keys.indexOf(p),this.offerQty)).join(t(' and ',' और '))
        return finish(t('Added '+list+'. Your total is ₹'+result.cart.total+'. Say checkout or keep shopping.',
          list+' जोड़ दिए। कुल ₹'+result.cart.total+'। और सामान बोलें या ऑर्डर दिखाओ कहें।'),'memory · edit_cart')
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
      // Keep a recognisably incomplete reply attached to the current offer.
      // A new product request or unrelated topic still takes the normal path.
      if(this.offer.length&&!found.length&&!refine&&!unknown.test(s)&&!advice.test(s)&&!pricing.test(s)&&
         (unsureReply.test(s)||alternatives.some(a=>confirmation(a)==='add'))&&!/\b(?:checkout|undo|total)\b/.test(s)){
        cart.missed=false
        return finish(t('Your cart is unchanged. Say or tap “'+(this.offer.length===2?'Add both':'Add it')+'” or “No thanks”.',
          'कार्ट में बदलाव नहीं हुआ। हाँ या नहीं बोलें या दबाएँ।'),'memory')
      }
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
