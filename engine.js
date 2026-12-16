// Name, size, sample price in rupees, accepted aliases, spoken English unit.
const products = [
  ['Milk','500 ml',32,'milks?|doodh|dudh|दूध|मिल्क','milk packets'],
  ['Bread','400 g',45,"breads?|bread's|ब्रेड|ब्रैड|ब्रेड्स",'loaves of bread'],
  ['Eggs','single',7,'eggs?|अंडे|ande|anda|अंडा|अंडों|एग्स','eggs'],
  ['Sugar','1 kg',48,'sugars?|cheeni|chini|चीनी|शुगर','bags of sugar'],
  ['Rice','1 kg',65,'rice|chawal|चावल|राइस','bags of rice'],
  ['Tea','250 g',110,'teas?|chai|चाय|टी','packs of tea']
]
const hindiNames=['दूध','ब्रेड','अंडे','चीनी','चावल','चाय']
const hindiSizes=['500 मिली','400 ग्राम','प्रति अंडा','1 किलो','1 किलो','250 ग्राम']
const numbers = new Map()
for (const words of [
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty',
  'zero ek do teen chaar paanch chhe saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees',
  'शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस'
]) words.split(' ').forEach((w,i)=>numbers.set(w,i))
for(const [w,n] of Object.entries({char:4,panch:5,che:6,छे:6,पाँच:5,छः:6,जीरो:0,ज़ीरो:0,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90}))numbers.set(w,n)
const productId=word=>products.findIndex(p=>new RegExp('^('+p[3]+')$').test(word))
// Keep speech repairs local to a single quantity slot. Never rewrite arbitrary sentences.
const soundsLike=new Map(Object.entries({
  won:1,to:2,too:2,tree:3,for:4,fore:4,flour:4,floor:4,flower:4,ate:8
}))
const unit=/^(packets?|packs?|bags?|units?|loaves|bottles?|of|loaf|box|boxes|the|please|पैकेट|के|की|का|बैग|चाहिए)$/
const isNumber=w=>numbers.has(w)||/^\d+$/.test(w)
const breadSound=/^(?:br[eai]ds?|breeds?|braids?|breaths?)$/
// Only split a whole list of quantity/product pairs. If one pair is incomplete,
// leave the input intact so a valid prefix cannot be added by itself.
function splitList(phrase){
  const words=stripRequest(phrase).replace(/^(?:add|order|put|जोड़ो) /,'')
    .replace(/ (?:to (?:my |the )?cart|जोड़ो|जोड़ दो|डालो)$/,'')
    .split(' ').filter(w=>!unit.test(w))
  if(words.length<4||words.length%2)return [phrase]
  const pairs=[]
  for(let i=0;i<words.length;i+=2){
    const a=words[i],b=words[i+1]
    const product=w=>productId(w)>=0||breadSound.test(w)
    const quantity=w=>isNumber(w)||soundsLike.has(w)
    if(!(product(a)&&isNumber(b)||quantity(a)&&product(b)))return [phrase]
    pairs.push(a+' '+b)
  }
  return pairs
}
// An alternative reading may suggest a single addition, never commit it.
// Reject conflicting candidates, changed numbers and changed known products.
function alternateItem(s,alternatives){
  const heard=stripRequest(s).replace(/^add /,'').split(' ').filter(w=>!unit.test(w))
  if(heard.length!==2||heard.some(w=>/^(?:no|not|remove|delete|cancel|undo|minus|negative)$/.test(w)))return null
  const known=heard.find(w=>productId(w)>=0)
  const amount=heard.find(isNumber)
  const candidates=new Map()
  for(const alt of alternatives){
    const pair=stripRequest(normalize(alt)).replace(/^add /,'').split(' ').filter(w=>!unit.test(w))
    const name=pair.find(w=>productId(w)>=0),number=pair.find(isNumber)
    if(pair.length!==2||!name||!number)continue
    const i=productId(name),n=numbers.get(number)??Number(number)
    if(n<1||n>99||known&&productId(known)!==i||amount&&(numbers.get(amount)??Number(amount))!==n)continue
    candidates.set(i+'-'+n,{i,n})
  }
  return candidates.size===1?[...candidates.values()][0]:null
}
// An ASR revision can drop the number but retain "packets". Recover only
// a single consistent count for the stated product, always as a proposal.
function missingCount(i,alternatives){
  const counts=new Set()
  for(const alt of alternatives){
    const text=stripRequest(normalize(alt)).replace(/^(?:add|put|ki|कि|जोड़ो) /,'')
    const core=text.split(' ').filter(w=>!unit.test(w))
    if(core.some(w=>productId(w)>=0&&productId(w)!==i))return null
    const digits=core.filter(isNumber)
    if(digits.length!==1||core.length>2||core.some(w=>!isNumber(w)&&productId(w)!==i))continue
    const n=numbers.get(digits[0])??Number(digits[0])
    if(n>0&&n<=99)counts.add(n)
  }
  return counts.size===1?[...counts][0]:null
}
function quantityPhrase(s,focus,alternatives=[]){
  // Whisper can split "packets" into "pack its". Repair this only inside
  // a quantity phrase for a known item, and read it back before committing.
  const splitPacket=s.match(/^(\S+) pack (?:its|it's)(?: of)?(?: (\S+))?$/)
  let check=false
  if(splitPacket&&(isNumber(splitPacket[1])||soundsLike.has(splitPacket[1]))&&
     (splitPacket[2]?productId(splitPacket[2])>=0:focus>=0)){
    s=s.replace(/pack (?:its|it's)/,'packets')
    check=true
  }
  const tokens=s.split(' ')
  if(tokens.some(w=>isNumber(w)||soundsLike.has(w))){
    const k=tokens.findIndex(w=>breadSound.test(w))
    if(k>=0){tokens[k]='bread';check=true}
  }
  if(tokens.includes('miulhk')){
    tokens[tokens.indexOf('miulhk')]='milk'
    check=true
  }
  const core=tokens.filter(w=>!unit.test(w))
  const named=core.filter(w=>productId(w)>=0)
  const rest=core.filter(w=>productId(w)<0)
  if(named.length===1&&rest.length===1){
    const word=rest[0]
    let guess=soundsLike.get(word)
    // If Chrome supplies another transcript, use it only for the same named
    // product and a single quantity. Never override a clear or negative count.
    if(guess===undefined&&!numbers.has(word)&&/^[a-z]+$/.test(word)&&
       !/^(no|not|minus|negative|half|point|hundred|more|less|zero|none|cancel|undo|skip|finish)$/.test(word)){
      const candidates=new Set()
      for(const transcript of alternatives){
        const words=stripRequest(transcript.toLowerCase().trim()).replace(/[.!?]+$/,'').split(/\s+/).filter(w=>!unit.test(w))
        if(words.length!==2||!words.includes(named[0]))continue
        const other=words.find(w=>w!==named[0])
        if(numbers.has(other))candidates.add(numbers.get(other))
        else if(/^\d{1,2}$/.test(other))candidates.add(Number(other))
      }
      if(candidates.size===1)guess=[...candidates][0]
    }
    if(guess!==undefined)return {tokens:[named[0],String(guess)],check:true}
  }
  // A short reply to the active question may have no product name.
  if(focus>=0&&core.length===1&&soundsLike.has(core[0])&&!['flour','flower'].includes(core[0]))
    return {tokens:[String(soundsLike.get(core[0]))],check:true}
  return {tokens,check}
}

const stripRequest=s=>s.replace(/^(?:please )?(?:(?:can|could|would) you (?:please )?)?(?:give me|give us|i would like to order|i want to order|i wan|i want|i need|can i have|can i get|i would like|i'd like|मुझे) /,'').replace(/^please | please$/g,'')
function order(q,hi=false){
  return products.flatMap(([name,size,price],i)=>q[i]>0?
    [[hi?hindiNames[i]:name,hi?hindiSizes[i]:size,q[i],price,q[i]*price]]:[])
}
const total=q=>q.reduce((sum,n,i)=>sum+n*products[i][2],0)
const itemCount=q=>q.reduce((sum,n)=>sum+n,0)
const normalize=s=>s.toLowerCase().trim().replace(/[०-९]/g,d=>d.charCodeAt(0)-2406)
  .replace(/[.!?।]+$/,'').replace(/’/g,"'").replace(/\s+/g,' ').trim()
const yes=/^(yes|yeah|yep|yes correct|yes that's right|that's right|right|haan|हाँ|हां|जी|जी हाँ|जी हां|सही है|confirm|correct|yes please)$/
const no=/^(cancel|no|नहीं|नही|ना|nahi|nahin|nope)$/
class Cart {
  constructor(hi=false){
    this.hi=hi
    this.q=products.map(()=>0)
    this.history=[]
    this.focus=-1
    this.last=-1
    this.pending=null
    this.missed=false
    this.reviewing=false
    this.done=false
  }
  t(en,hi){return this.hi?hi:en}
  name(i){return this.hi?hindiNames[i]:products[i][0]}
  line(i,n){
    const singular=['milk packet','loaf of bread','egg','bag of sugar','bag of rice','pack of tea']
    const units=['दूध के पैकेट','ब्रेड के पैकेट','अंडे','चीनी के पैकेट','चावल के बैग','चाय के पैकेट']
    return n+' '+this.t(n===1?singular[i]:products[i][4],units[i])
  }
  summary(){
    if(!itemCount(this.q))return this.t('Your cart is empty.','कार्ट खाली है।')
    const items=this.q.flatMap((n,i)=>n?[this.line(i,n)]:[]).join(', ')
    return items+this.t('. Total ','। कुल ')+total(this.q)+this.t(' rupees.',' रुपये।')
  }
  prompt(){
    if(this.done)return this.t('Demo order confirmed.','डेमो ऑर्डर पक्का हो गया।')
    if(this.reviewing)return this.summary()+this.t(' Say confirm order or edit cart.',' ऑर्डर पक्का करें या कार्ट बदलें बोलें।')
    if(this.pending){
      const {q,ids}=this.pending
      const change=ids.map(i=>q[i]?this.line(i,q[i]):this.t('remove ','हटाएँ ')+this.name(i)).join(', ')
      return this.t('Is this right for your cart? '+change+'. Say yes or no.','कार्ट में यह बदलाव करें? '+change+'। हाँ या नहीं बोलें।')
    }
    if(this.focus>=0)return this.t('How many '+products[this.focus][4]+' would you like?',this.name(this.focus)+' की कितनी मात्रा चाहिए?')
    return itemCount(this.q)?this.t('Anything else, or say checkout.','और कुछ चाहिए? या ऑर्डर दिखाओ बोलें।'):
      this.t('What would you like to order?','आप क्या मँगाना चाहते हैं?')
  }
  commit({q,ids}){
    this.history.push({q:this.q,last:this.last})
    this.q=q
    this.last=ids.at(-1)
    this.focus=-1
    this.pending=null
    const update=ids.every(i=>q[i])?
      ids.map(i=>this.line(i,q[i])).join(this.t(' and ',' और '))+this.t(' in your cart',' कार्ट में'):
      ids.map(i=>q[i]?this.line(i,q[i]):this.t(this.name(i)+' removed',this.name(i)+' हटा दिया')).join(', ')
    return update+this.t('. ','। ')+this.prompt()
  }
  // Parse one product phrase. A proposal always contains the resulting quantity.
  parse(part,alternatives,allowContext){
    let body=stripRequest(part)
    if(allowContext&&this.focus>=0)body=body.replace(/^(?:ki|कि) /,'')
    // Final दो can mean “give” when a quantity is already present.
    if(body.endsWith(' दो')&&!/ (?:कर|हटा|जोड़) दो$/.test(body)&&body.slice(0,-3).split(' ').some(w=>numbers.has(w)||/^\d+$/.test(w)))body=body.slice(0,-3)
    const set=/^(?:actually |sorry |no )?(?:make|set|change|update|correct|i meant|actually|बदलो|बदलें)\b/.test(body)||/^(?:actually|sorry|बदलो|बदलें|इसे|उसको) | (?:कर दो|करो|कर दें)$/.test(body)
    const remove=/^(?:remove|delete|take out|subtract|take off|drop|हटाओ|हटाएँ|निकालो) /.test(body)||/ (?:हटाओ|हटा दो|हटाएँ|निकालो|कम करो)$/.test(body)
    const more=/\b(?:more|another|extra|add)\b|जोड़ो|और डालो/.test(body)
    body=body.replace(/^(?:actually |sorry |no )?(?:make|set|change|update|correct|i meant|actually|remove|delete|take out|subtract|take off|drop|order|add|put|बदलो|बदलें|हटाओ|हटाएँ|निकालो|जोड़ो) /,'')
      .replace(/ (?:to (?:my |the )?cart|from (?:my |the )?cart|in (?:my |the )?cart|हटाओ|हटा दो|हटाएँ|निकालो|कम करो|कर दो|करो|कर दें|जोड़ो|जोड़ दो|डालो|देना|दीजिए|चाहिए)$/,'')
      .replace(/^(?:it|that|इसे|उसको) /,'').replace(/\b(?:more|extra)\b/g,' ').replace(/\s+/g,' ').trim()
    if(set)body=body.replace(/(^| )to /,' ').trim()
    if(body==='it'||body==='that')body=''
    if(body==='another'||body.startsWith('another '))body=body.replace(/^another/,'one')
    const {tokens,check}=body?quantityPhrase(body,allowContext?this.focus:-1,alternatives):{tokens:[],check:false}
    const ids=[],values=[]
    for(const w of tokens){
      const id=productId(w)
      if(id>=0)ids.push(id)
      else if(numbers.has(w)||/^\d+$/.test(w))values.push(numbers.get(w)??Number(w))
      else if(!unit.test(w)&&!/^(?:a|an|पैकेट्स|मुझे|कुल|बस)$/.test(w))return null
    }
    if(ids.length>1||values.length>1)return null
    const i=ids[0]??(allowContext?(this.focus>=0?this.focus:(set||more||remove?this.last:-1)):-1)
    if(i<0)return null
    if(!values.length&&tokens.some(w=>w==='a'||w==='an'))values.push(1)
    if(!values.length&&!remove){
      const justUnits=tokens.length&&tokens.every(w=>/^(?:packets?|packs?|bags?|units?|bottles?|loaves|पैकेट|पैकेट्स|बैग)$/.test(w))
      if(!ids.length&&!justUnits)return null
      const guessed=missingCount(i,alternatives)
      if(guessed&&this.q[i]+guessed<=99)return {i,next:this.q[i]+guessed,check:true}
      return {ask:i,missing:!!justUnits}
    }
    const n=values[0]
    if(n>99)return {limit:true}
    if(remove&&n!==undefined&&n>this.q[i])return {excess:i}
    const next=remove?(n===undefined?0:this.q[i]-n):set||n===0?n:this.q[i]+n
    if(next>99)return {limit:true}
    return {i,next,check:check||n>30}
  }
  turn(raw,low=false,alternatives=[]){
    const s=normalize(raw)
    const t=this.t.bind(this)
    this.missed=false
    if(this.done)return this.prompt()
    if(this.reviewing){
      if(/^(?:confirm order|confirm my order|place order|place my order|ऑर्डर पक्का करें|पक्का करो|ऑर्डर पक्का करो)$/.test(s)&&!low){
        this.done=true
        this.reviewing=false
        return this.prompt()+t(' Total ',' कुल ')+total(this.q)+t(' rupees.',' रुपये।')
      }
      if(no.test(s)||/^(?:edit|edit cart|go back|back|edit order|कार्ट बदलें|वापस)$/.test(s)){
        this.reviewing=false
        return this.prompt()
      }
      return this.prompt()
    }
    if(no.test(s)){
      this.pending=null
      this.focus=-1
      return t('No change. ','कोई बदलाव नहीं। ')+this.prompt()
    }
    if(this.pending)return yes.test(s)&&!low?this.commit(this.pending):this.prompt()
    if(/^(undo|undo last|undo that|go back|वापस|वापस करो|पिछला हटाओ)$/.test(s)){
      if(!this.history.length)return t('Nothing to undo.','अभी कोई बदलाव नहीं है।')
      const prev=this.history.pop()
      this.q=prev.q
      this.last=prev.last
      this.focus=-1
      return t('Undone. ','बदलाव हटा दिया। ')+this.summary()
    }
    if(/^(checkout|check out|place order|place my order|confirm order|finish|done|that'?s all|review|review order|show order|show my cart|complete|order|बस|हो गया|ऑर्डर|ऑर्डर दिखाओ|चेकआउट|बस हो गया)$/.test(s)){
      if(!itemCount(this.q))return this.summary()+' '+this.prompt()
      this.focus=-1
      this.reviewing=true
      return this.prompt()
    }
    if(/^(?:total|cart|my cart|how much|how much is it|what'?s in my cart|read my cart|कार्ट|कुल|कितना हुआ)$/.test(s))return this.summary()
    if(/^(help|मदद)$/.test(s))return t('Try four milk packets, add two more, remove milk, or checkout.','चार दूध के पैकेट, दूध हटाओ या ऑर्डर दिखाओ बोलें।')
    if(/^(repeat|again|दोहराओ|फिर से)$/.test(s))return this.prompt()
    const range=t('Please use whole quantities from 0 to 99.','कृपया 0 से 99 तक पूरी संख्या बोलें।')
    if(/[-+]|\d[.,]\d|minus|negative|half|point|hundred|सौ/.test(s))return range
    const parts=s.replace(/[.।]\s+/g,', ').replace(/,\s*(?:and|और)\s+/g,' and ')
      .split(/\s+(?:and|और)\s+|\s*,\s*/).flatMap(splitList)
    const q=this.q.slice(),ids=[]
    let check=low
    for(const part of parts){
      const x=this.parse(part,parts.length===1?alternatives:[],parts.length===1)
      if(x?.limit)return range
      if(x?.excess!==undefined)return t('Only '+this.q[x.excess]+' in your cart.','कार्ट में सिर्फ '+this.q[x.excess]+' हैं।')
      if(x?.ask!==undefined&&parts.length===1){
        this.focus=x.ask
        if(x.missing)return t('I missed the number for '+this.name(x.ask)+'. Say just the number or tap it below.',
          this.name(x.ask)+' की मात्रा सुनाई नहीं दी। सिर्फ़ संख्या बोलें या नीचे चुनें।')
        return this.prompt()
      }
      if(!x||x.ask!==undefined||ids.includes(x.i)){
        const alt=parts.length===1&&alternateItem(s,alternatives)
        if(alt&&this.q[alt.i]+alt.n<=99){
          q[alt.i]+=alt.n
          this.pending={q,ids:[alt.i]}
          return this.prompt()
        }
        this.missed=true
        return t('I couldn’t match that. Say or tap the product, then give the quantity.','समझ नहीं आया। सामान का नाम बोलें या चुनें, फिर मात्रा बताएँ।')
      }
      ids.push(x.i)
      q[x.i]=x.next
      check ||= x.check
    }
    if(ids.every(i=>q[i]===this.q[i]))return t('No change. ','कोई बदलाव नहीं। ')+this.summary()
    const proposal={q,ids}
    if(check){this.pending=proposal;return this.prompt()}
    return this.commit(proposal)
  }
}
if(typeof module!=='undefined')module.exports={Cart,order,total,itemCount,products}
