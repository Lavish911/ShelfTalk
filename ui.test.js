// Simulate recognition events without opening the system microphone.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const test=require('node:test')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function setup(focus=-1){
  const state={calls:[],status:'',hint:'',sessions:[]}
  const ctx=vm.createContext({agent:{focus},setTimeout,clearTimeout,cancelAnimationFrame(){},
    $:()=>({}),tip:s=>state.hint=s,status:s=>state.status=s,locale:()=>'hi-IN',tr:en=>en,
    submit:(...args)=>{state.calls.push(args);state.stop()},
    window:{SpeechRecognition:class{start(){state.sessions.push(this);this.onstart()}abort(){}}}})
  vm.runInContext(fs.readFileSync('engine.js','utf8')+'\n'+fs.readFileSync('voice.js','utf8')+'\nlive=true; listen(epoch)',ctx)
  state.stop=()=>vm.runInContext('stop()',ctx)
  return state
}
const result=(...words)=>({results:words.map(transcript=>Object.assign([{transcript,confidence:.9}],{isFinal:true}))})
test('joins split results, ignores stale callbacks',async()=>{
  const s=setup(),r=s.sessions[0]
  assert.equal(r.lang,'hi-IN')
  r.onresult(result('milk'))
  r.onresult(result('milk','four'))
  await wait(950)
  r.onresult(result('bread'))
  r.onend()
  assert.deepEqual(structuredClone(s.calls),[['milk four',false,[]]])
})
test('recovers after silence, permission denial stops retries',async()=>{
  const s=setup()
  s.sessions[0].onerror({error:'no-speech'})
  s.sessions[0].onend()
  await wait(450)
  assert.equal(s.sessions.length,2)
  s.sessions[1].onerror({error:'not-allowed'})
  assert.match(s.hint,/not-allowed/)
  assert.equal(s.status,'idle')
})
test('network failure offers the alternate voice path',async()=>{
  const s=setup()
  s.sessions[0].onerror({error:'network'})
  await wait(700)
  s.sessions[1].onerror({error:'network'})
  assert.match(s.hint,/on-device/)
})
test('interim speech cannot change a quantity',()=>{
  const s=setup(),e=result('5')
  e.results[0].isFinal=false
  s.sessions[0].onresult(e)
  s.stop()
  s.sessions[0].onend()
  assert.deepEqual(s.calls,[])
})
test('alternate results keep their original product segment',()=>{
  const s=setup(),r=s.sessions[0],e=result('milk','ford')
  e.results[1].push({transcript:'four',confidence:.7})
  r.onresult(e)
  r.onend()
  assert.equal(r.maxAlternatives,5)
  assert.equal(s.calls[0][2][0],'milk four')
})

const {Cart,total}=require('./engine')
const Session=require('./conversation')
test('add remains open after 1.1 seconds and accepts the whole order once',async()=>{
  const s=setup(),r=s.sessions[0]
  r.onresult(result('Add.'))
  await wait(1100)
  assert.equal(s.calls.length,0)
  assert.equal(s.status,'listen')
  r.onresult(result('Add.','Two.','Milk.'))
  r.onend()
  assert.equal(s.calls.length,1)
  const cart=new Cart()
  cart.turn(...s.calls[0])
  assert.equal(cart.q[0],2)
  assert.equal(total(cart.q),64)
})
test('a browser end between add, two packets and milk continues the same order',()=>{
  const s=setup()
  s.sessions[0].onresult(result('add'))
  s.sessions[0].onend()
  s.sessions[1].onresult(result('two packets'))
  s.sessions[1].onend()
  s.sessions[2].onresult(result('of milk'))
  s.sessions[2].onend()
  assert.equal(s.calls[0][0],'add two packets of milk')
  assert.equal(s.calls.length,1)
})
test('a long pause after a count does not add to the previous product',async()=>{
  const s=setup(),r=s.sessions[0]
  r.onresult(result('add two'))
  await wait(1050)
  assert.equal(s.calls.length,0)
  r.onresult(result('milk'))
  r.onend()
  assert.equal(s.calls[0][0],'add two milk')
})
test('abandoning a partial order leaves no change behind',()=>{
  const s=setup(),r=s.sessions[0]
  r.onresult(result('add 2'))
  s.stop()
  r.onresult(result('add 2','milk'))
  r.onend()
  assert.equal(s.calls.length,0)
})
test('a repeated request replaces a captured prefix',()=>{
  const s=setup(),r=s.sessions[0]
  r.onresult(result('add'))
  r.onresult(result('add','add 4 milk'))
  r.onend()
  assert.equal(s.calls[0][0],'add 4 milk')
})
test('a complete four packet order and a two-packet reply need no model',async()=>{
  for(const phrase of ['I want two packets of milk','I wan two packets of milk','add 2 packets of milk','Add four milk packets']){
    const cart=new Cart(),session=new Session()
    const reply=await session.turn(cart,phrase)
    assert.equal(reply.via,'local')
    assert.equal(cart.q[0],phrase.includes('four')?4:2,phrase)
  }
  for(const phrase of ['two','two packets','ki two packets','2 packets','I want two packets','दो पैकेट']){
    const cart=new Cart()
    cart.turn('milk')
    const s=setup(0),r=s.sessions[0]
    r.onresult(result(phrase))
    r.onend()
    cart.turn(...s.calls[0])
    assert.equal(cart.q[0],2,phrase)
  }
})
test('missing number in final can use an interim count for confirmation only',()=>{
  const cart=new Cart()
  cart.turn('milk')
  const s=setup(0),r=s.sessions[0],preview=result('two packets')
  preview.results[0].isFinal=false
  r.onresult(preview)
  assert.equal(s.calls.length,0)
  r.onresult(result('packets'))
  r.onend()
  cart.turn(...s.calls[0])
  assert.equal(cart.q[0],0)
  assert.equal(cart.pending.q[0],2)
  cart.turn('yes')
  assert.equal(cart.q[0],2)
})
test('no number, incompatible item or conflicting alternatives keep the quantity prompt',()=>{
  for(const alts of [[],['two packets','3 packets'],['two bread'],['remove 2 milk'],['-2 packets']]){
    const cart=new Cart()
    cart.turn('milk')
    const reply=cart.turn('packets',false,alts)
    assert.match(reply,/missed the number/)
    assert.equal(cart.focus,0)
    assert.equal(cart.pending,null)
    assert.equal(cart.missed,false)
    cart.turn('four')
    assert.equal(cart.q[0],4)
  }
})
test('check alternative numbers, homophones and split packet sounds before ordering',()=>{
  for(const [phrase,alts] of [['I want packets of milk',['I want 2 packets of milk']],['I want to pack its milk.',[]],['I want too packets of milk',[]]]){
    const cart=new Cart()
    cart.turn(phrase,false,alts)
    assert.equal(total(cart.q),0)
    assert.equal(cart.pending?.q[0],2,phrase)
    cart.turn('no')
    assert.equal(total(cart.q),0)
  }
})

test('audio readiness, then a split quantity and a second speech start before the old timeout',async()=>{
  const s=setup(),r=s.sessions[0]
  r.onresult(result('I want. Two packets'))
  await wait(950)
  assert.equal(s.calls.length,0)
  r.onspeechstart()
  r.onresult(result('I want. Two packets','of milk'))
  r.onend()
  assert.equal(s.calls[0][0],'I want Two packets of milk')
  const cart=new Cart()
  cart.turn(...s.calls[0])
  assert.equal(cart.q[0],2)
})
