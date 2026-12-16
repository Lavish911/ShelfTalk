// Simulate recognition events without opening the system microphone.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const test=require('node:test')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function setup(){
  const state={calls:[],status:'',hint:'',sessions:[]}
  const ctx=vm.createContext({setTimeout,clearTimeout,cancelAnimationFrame(){},
    $:()=>({}),tip:s=>state.hint=s,status:s=>state.status=s,locale:()=>'hi-IN',tr:en=>en,
    submit:(...args)=>{state.calls.push(args);state.stop()},
    window:{SpeechRecognition:class{start(){state.sessions.push(this);this.onstart()}abort(){}}}})
  vm.runInContext(fs.readFileSync('voice.js','utf8')+'\nlive=true; listen(epoch)',ctx)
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
