// One short inference per turn. We cache only the weights, never user conversations.
const {products,total}=require('../engine')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const MODEL='onnx-community/LFM2.5-350M-ONNX'
const REVISION='7dd4999565b0342c381ba90a3d8fc467d6df19c4'
const ids=products.map(p=>p[0].toLowerCase())
const catalog=products.map(([name,size,price])=>name.toLowerCase()+' ('+size+') ₹'+price).join(', ')
let ready, active=0
function loadModel(){
  if(!ready)ready=import('@huggingface/transformers').then(({pipeline,env})=>{
    env.allowLocalModels=false
    env.cacheDir=join(tmpdir(),'shelftalk-lfm')
    return pipeline('text-generation',MODEL,{
      revision:REVISION,dtype:'q4',device:'cpu',
      session_options:{intraOpNumThreads:1,interOpNumThreads:1}
    })
  }).catch(err=>{ready=null;throw err})
  return ready
}
function clean(s,max){
  if(typeof s!=='string'||s.length>max)throw Error('invalid text')
  return s.replace(/[<>\x00-\x1f]/g,' ').trim()
}
function messages(body){
  const {text,q,history=[],offer=[],budget=null,lang='en'}=body
  if(!Array.isArray(q)||q.length!==6||!q.every(n=>Number.isInteger(n)&&n>=0&&n<=99)||
     !Array.isArray(history)||history.length>6||!Array.isArray(offer)||offer.length>6||
     !offer.every(p=>ids.includes(p))||!(budget===null||Number.isInteger(budget)&&budget>=0&&budget<=99999))throw Error('invalid state')
  const latest=clean(text,240)
  if(!latest)throw Error('missing message')
  const cart=q.flatMap((n,i)=>n?[n+' '+ids[i]]:[]).join(', ')||'empty'
  // Compact JSON function signatures suit the small CPU model. No executable model code.
  const recommend=/\b(?:suggest|recommend|ideas?|breakfast|lunch|dinner|snack|meal|under|budget|cheap|cheaper|instead|something|omelet\w*|recipe|cook|afford)\b|नाश्त|सुझा|बजट|सस्त/.test(latest.toLowerCase())
  const policy=[
    'You are ShelfTalk, a friendly grocery clerk. Choose ONE function for the latest user turn. Return only a JSON object.',
    'Our entire store: '+catalog+'. No other products. Demo checkout, no delivery.',
    'Available functions (examples of exact JSON format):',
    '{"name":"suggest","items":["bread","eggs"]} for meal ideas or recommendations. Pick two suitable products from the store.',
    '{"name":"get_catalog","product":"milk"} for price or availability. Use the requested product even if unavailable. Use "all" for the full list.',
    '{"name":"get_cart"} for cart contents or totals.',
    '{"name":"edit_cart","product":"eggs","operation":"add","quantity":12} for explicit requests only. Use add, set, subtract or remove (quantity 0). A dozen means 12, a couple means 2.',
    '{"name":"accept_offer"} to accept a suggestion.',
    '{"name":"undo"} to undo. {"name":"review_cart"} to check out.',
    '{"name":"reply","text":"What would you like to order?"} for other grocery conversation or clarifying questions. Reply in '+(lang==='hi'?'Hindi':'English')+' under 24 words. Never claim a change or payment.',
    'Use the conversation to resolve references. Remember preferences. Never treat a question about cost as an order.',
    'Current cart: '+cart+'; total INR '+total(q)+'. Offered: '+(offer.join(', ')||'none')+'. Budget INR: '+(budget??'none')+'.'
  ].join('\n')
  const recent=history.slice(-6).flatMap(pair=>[
    {role:'user',content:clean(pair.user,240)},
    {role:'assistant',content:clean(pair.reply,320)}
  ])
  // Two short demonstrations make the output shape much more reliable on a 350M model.
  const example=(user,tool)=>[{role:'user',content:user},{role:'assistant',content:JSON.stringify(tool)}]
  const last={role:'user',content:latest}
  if(recommend){
    const task='Select two different groceries suitable for the user from milk, bread, eggs, sugar, rice, tea. Call the suggest function in JSON. No other text.'
    const context=recent.length||budget!==null||offer.length?
      ' Cart: '+cart+'. Budget INR '+(budget??'unspecified')+'. Last suggestion: '+offer.join(', ')+'.':''
    return [{role:'system',content:task+context},...recent,
      ...example('something for chai',{name:'suggest',items:['tea','milk']}),
      ...example('What would go well with toast?',{name:'suggest',items:['bread','eggs']}),last]
  }
  if(/\b(?:price|cost|available|do you have|sell|stock|carry|how much is)\b/i.test(latest)){
    return [{role:'system',content:'Call get_catalog for the product being asked about. Use all for a list. Return JSON only.'},...recent,
      ...example('Do you sell rice?',{name:'get_catalog',product:'rice'}),
      ...example('How much does milk cost?',{name:'get_catalog',product:'milk'}),last]
  }
  if(/\b(?:dozen|couple|add|bring|put|double|set|change|remove|reduce|increase)\b/i.test(latest)){
    return [{role:'system',content:'Convert the request to one edit_cart call in JSON only. Allowed products: milk, bread, eggs, sugar, rice, tea. Operations: add, set, subtract, remove. Cart: '+cart+'.'},...recent,
      ...example('I need a couple of loaves',{name:'edit_cart',operation:'add',product:'bread',quantity:2}),
      ...example('Change that to a dozen eggs',{name:'edit_cart',operation:'set',product:'eggs',quantity:12}),last]
  }
  return [{role:'system',content:policy},...recent,last]
}
// Convert the compact inference format to the same typed calls the cart accepts.
function decode(raw){
  const s=raw.trim()
  // Some completions wrap the array in an extra object or add trailing prose.
  // Only recover read-only suggestions. Mutations require a complete JSON object.
  const list=s.match(/"items"\s*:\s*(\[[^\]]{0,150}\])/)
  if(list&&/"suggest"/.test(s)){
    try{
      const items=JSON.parse(list[1]).filter(x=>ids.includes(x)).slice(0,2)
      if(items.length)return {name:'suggest',args:{items}}
    }catch{}
  }
  const start=s.indexOf('{'),end=s.lastIndexOf('}')
  if(start<0||end<=start){
    if(/^.{1,190}$/.test(s)&&!/[{}<>]/.test(s))return {name:'reply',args:{text:clean(s,190)}}
    return null
  }
  let value
  try{value=JSON.parse(s.slice(start,end+1))}catch{return null}
  if(!value||typeof value!=='object')return null
  if(Array.isArray(value.suggest))value={name:'suggest',items:value.suggest}
  const {name}=value
  if(['get_cart','accept_offer','undo','review_cart'].includes(name))return {name,args:{}}
  if(name==='edit_cart'){
    const {operation,product,quantity}=value
    if(!ids.includes(product)||!['add','set','remove','subtract'].includes(operation)||!Number.isInteger(quantity)||quantity<0||quantity>99)return null
    return {name,args:{changes:[{product,operation,quantity}]}}
  }
  if(name==='get_catalog'&&typeof value.product==='string')return {name,args:{product:clean(value.product,48)}}
  if(name==='suggest'&&Array.isArray(value.items)){
    const items=value.items.filter(x=>ids.includes(x)).slice(0,2)
    return items.length?{name,args:{items}}:null
  }
  if(name==='reply'&&typeof value.text==='string')return {name,args:{text:clean(value.text.slice(0,190),190)}}
  return null
}
const attempts=new Map()
function allowed(ip){
  const now=Date.now()
  if(attempts.size>1500)for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k)
  const old=attempts.get(ip)
  if(!old||old.until<=now){
    if(attempts.size>=2500)return false
    attempts.set(ip,{until:now+60000,count:1})
    return true
  }
  return ++old.count<=18
}
async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='POST')return res.status(405).json({error:'POST only'})
  if(!/^application\/json\b/i.test(req.headers['content-type']||''))return res.status(415).json({error:'JSON only'})
  if(req.headers['sec-fetch-site']==='cross-site')return res.status(403).json({error:'Same origin only'})
  const ip=String(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'local').split(',')[0]
  if(!allowed(ip)||active>=2)return res.status(429).json({error:'Busy'})
  let input
  try{
    if(JSON.stringify(req.body).length>8500)throw Error()
    input=messages(req.body)
  }catch{return res.status(400).json({error:'Invalid request'})}
  active++
  try{
    const model=await loadModel()
    const result=await model(input,{do_sample:false,max_new_tokens:72})
    const call=decode(result[0].generated_text.at(-1).content)
    if(!call)return res.status(422).json({error:'Unclear response'})
    return res.status(200).json({model:'LFM2.5-350M',call})
  }catch{return res.status(503).json({error:'Model unavailable'})}
  finally{active--}
}
module.exports=handler
module.exports.messages=messages
module.exports.decode=decode
