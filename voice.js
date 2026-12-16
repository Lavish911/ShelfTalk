// Native recognition is the default. A separate mic test reads only signal levels.
// Backup mode decodes a short utterance in memory and runs Whisper in this browser.
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
const synth=window.speechSynthesis
let live=false, testing=false, backup=!Recognition, muted=false, epoch=0
let recognition, timer, deadline, audio, stream, frame, model, loudness=0
function interrupt(){
  epoch++
  if(typeof cancelTurn==='function')cancelTurn()
  clearTimeout(timer)
  clearTimeout(deadline)
  const prior=recognition
  recognition=null
  prior?.abort()
  synth?.cancel()
  releaseMic()
}
function releaseMic(){
  cancelAnimationFrame(frame)
  stream?.getTracks().forEach(track=>track.stop())
  stream=null
  audio?.close().catch(()=>{})
  audio=null
  loudness=0
  $('#meter').hidden=true
}
function stop(message){
  live=false
  testing=false
  interrupt()
  status('idle')
  tip(message||tr('Voice paused. Tap Start to continue.','आवाज़ रुकी है। जारी रखने के लिए शुरू करें।'))
}
function micError(code){
  const hint={
    'not-allowed':tr('Allow the microphone in Chrome’s site controls and Windows Settings → Privacy & security → Microphone.','Chrome की साइट सेटिंग और Windows की माइक सेटिंग में अनुमति दें।'),
    'service-not-allowed':tr('Chrome speech is blocked. Try on-device voice below.','Chrome की आवाज़ सेवा बंद है। डिवाइस मोड आज़माएँ।'),
    'network':tr('Chrome speech could not connect. Try on-device voice below.','Chrome की आवाज़ सेवा नहीं जुड़ सकी। डिवाइस मोड आज़माएँ।'),
    'audio-capture':tr('Check the default input under Windows Settings → System → Sound. Then try Test mic.','Windows में साउंड सेटिंग खोलकर सही माइक चुनें और माइक जाँचें।'),
    'no-speech':tr('No words heard. Test your mic, or try on-device voice below.','आवाज़ नहीं मिली। माइक जाँचें या डिवाइस मोड चुनें।'),
    'language-not-supported':tr('Try on-device voice for this language.','इस भाषा के लिए डिवाइस मोड चुनें।')
  }
  stop((hint[code]||tr('Check your microphone or switch voice mode.','माइक जाँचें या आवाज़ का मोड बदलें।'))+' ('+code+')')
  const help=$('#voiceHelp')
  if(help&&Recognition){
    help.hidden=false
    help.textContent=backup?tr('Try browser voice','ब्राउज़र मोड आज़माएँ'):tr('Try on-device voice','डिवाइस मोड आज़माएँ')
  }
}
function showTranscript(){
  return typeof agent!=='undefined'&&agent.heard&&(agent.missed||agent.pending||agent.focus>=0||
    typeof session!=='undefined'&&(session.offer.length||session.justAdded))
}
// A recognizer's "final" applies to a fragment, not always a whole order.
// Use the same number words as the cart, including Hindi and homophones.
function speechPrefix(text){
  const words=normalize(text).replace(/[,।.!?]+$/,'').replace(/^(?:please )?(?:(?:can|could|would) you (?:please )?)?/,'')
  const command=words.match(/^(add|put|give me|i need|i wan|i want|i would like|can i get|जोड़ो|मुझे)(?: |$)/)
  const rest=words.slice(command?.[0].length||0)
  if(command&&!rest)return 'action'
  // A short number is a complete answer to "How many?" or a one-item offer.
  if(typeof agent!=='undefined'&&agent.focus>=0)return ''
  if(!command&&typeof session!=='undefined'&&session.offer.length===1)return ''
  const [qty,...tail]=rest.split(' ')
  if((isNumber(qty)||soundsLike.has(qty))&&tail.every(w=>unit.test(w)))return 'quantity'
  return ''
}
function joinSpeech(previous,next){
  const a=previous.trim(),b=next.trim()
  if(!a||!b)return a||b
  if(!speechPrefix(a))return a+' '+b
  // A repeated full request supersedes the short fragment. Don't attach a
  // stale count to another command, a cancellation, or a different number.
  if(/^(?:(?:please )?(?:add|put|give me|i want|i need|can i get|remove|cancel|undo|no|stop|checkout|जोड़ो|मुझे|नहीं|वापस))(?:\s|[,.!?।]|$)/i.test(b))return b
  const leading=normalize(b.split(/\s+/)[0])
  if(speechPrefix(a)==='quantity'&&(isNumber(leading)||soundsLike.has(leading)))return b
  return a.replace(/[,।.!?]+$/,'')+' '+b
}
function speechText(text){
  // Some engines include punctuation between "Add." and "Two milk."
  return text.trim().replace(/^(add|put|give me|i want|i need|मुझे|जोड़ो)[,.!?।]+\s*/i,'$1 ')
    .replace(/^(add|put|give me|i want|i need|मुझे|जोड़ो)\s+([^\s,.!?।]+)[,.!?।]+\s+(?=[^\d])/i,
      (full,action,qty)=>isNumber(normalize(qty))||soundsLike.has(qty.toLowerCase())?action+' '+qty+' ':full)
}
function progressHint(words){
  const needsProduct=speechPrefix(words)==='quantity'
  return '“'+words+'” · '+(needsProduct?tr('Listening for the item…','सामान का नाम बोलें…'):
    tr('Listening for the quantity and item…','मात्रा और सामान बोलें…'))
}
function incompleteOrder(words){
  stop(tr('I only heard “'+words+'”. Start again and say the quantity and item together, like “two milk”.',
    'सिर्फ़ “'+words+'” सुनाई दिया। फिर शुरू करें और “दो दूध” जैसा बोलें।'))
  const help=$('#voiceHelp')
  if(help&&Recognition&&!backup){
    help.hidden=false
    help.textContent=tr('Try on-device voice','डिवाइस मोड आज़माएँ')
  }
}
function listen(id,attempt=0,carry=null){
  if(!live||id!==epoch)return
  if(backup)return localListen(id)
  status('opening')
  tip(carry?progressHint(carry.words):tr('Opening microphone…','माइक चालू हो रहा है…'))
  let rec
  try{rec=recognition=new Recognition()}catch{return micError('service-not-allowed')}
  rec.lang=locale()
  rec.interimResults=true
  rec.continuous=true
  rec.maxAlternatives=5
  const current=()=>id===epoch&&recognition===rec
  let words='',uncertain=false,final=false,alternatives=[]
  const heardCounts=new Set()
  let previousFragment=null
  function finish(ended=false){
    if(!current())return
    if(words&&final&&!speechPrefix(words)){
      // Only final words can be submitted. Prior counts are evidence for
      // missingCount, and cannot independently change any quantity.
      const possible=words.split(/\s+/).some(w=>isNumber(normalize(w)))?[]:[...heardCounts]
      return submit(words,uncertain,[...alternatives,...possible])
    }
    // Only carry finalized prefixes. Interim quantities never reach the cart.
    const prefix=words&&final&&speechPrefix(words)?{words,uncertain}:carry
    recognition=null
    clearTimeout(timer)
    clearTimeout(deadline)
    rec.abort()
    if(prefix){
      if(!ended||attempt>=2)return incompleteOrder(prefix.words)
      // Resume immediately when Chrome closes a recognition session mid-order.
      return listen(id,attempt+1,prefix)
    }
    if(attempt>=2)return micError('no-speech')
    status('opening')
    tip(tr('No complete answer yet. Listening again…','पूरा जवाब नहीं मिला। फिर से सुन रहे हैं…'))
    timer=setTimeout(()=>listen(id,attempt+1),350)
  }
  function ready(){
    if(!current())return
    status('listen')
    tip(carry?progressHint(carry.words):showTranscript()?agent.heard:
      attempt?tr('Try again. Say an item and quantity.','फिर बोलें। सामान और मात्रा बताएँ।'):tr('Speak now. Your words will appear here.','अब बोलें। आपके शब्द यहाँ दिखेंगे।'))
    clearTimeout(deadline)
    deadline=setTimeout(finish,carry?6000:12000)
  }
  // Chrome can report start before the audio input is actually available.
  if('onaudiostart' in rec)rec.onaudiostart=ready
  else rec.onstart=ready
  rec.onspeechstart=()=>{
    if(!current())return
    clearTimeout(timer)
    clearTimeout(deadline)
    deadline=setTimeout(finish,12000)
  }
  rec.onresult=e=>{
    if(!current())return
    const parts=Array.from(e.results)
    // Some speech providers emit only the new segment instead of a running
    // list. Retain a preceding incomplete final fragment in that case.
    const single=parts.length===1&&final&&speechPrefix(words)
    if(single)previousFragment={words,uncertain}
    if(parts.length>1)previousFragment=null
    const prior=previousFragment?.words||carry?.words||''
    const combine=segments=>speechText(segments.reduce(joinSpeech,prior))
    words=combine(parts.map(p=>p[0].transcript))
    alternatives=parts.flatMap((part,i)=>Array.from(part).slice(1,5).map(alt=>
      combine(parts.map((p,j)=>(j===i?alt:p[0]).transcript))))
    uncertain=!!carry?.uncertain||!!previousFragment?.uncertain||parts.some(p=>p[0].confidence>0&&p[0].confidence<.65)
    final=parts.length>0&&parts.every(p=>p.isFinal)
    if(words.split(/\s+/).some(w=>isNumber(normalize(w)))&&heardCounts.size<12)
      heardCounts.add(words)
    const waitingForMore=final&&speechPrefix(words)
    tip(waitingForMore?progressHint(words):'“'+words+'”')
    clearTimeout(timer)
    clearTimeout(deadline)
    // Keep listening on incomplete requests. The inactivity deadline moves
    // when the speaker adds a fragment, even near the old 12-second limit.
    deadline=setTimeout(finish,waitingForMore?6000:12000)
    if(final&&words&&!waitingForMore)timer=setTimeout(finish,850)
  }
  rec.onend=()=>finish(true)
  rec.onerror=e=>{
    if(!current())return
    if(e.error==='no-speech'||e.error==='aborted')return finish(true)
    if(e.error==='network'&&attempt===0){
      recognition=null
      clearTimeout(deadline)
      clearTimeout(timer)
      tip(tr('Reconnecting to speech recognition…','फिर से जुड़ रहे हैं…'))
      const prefix=final&&speechPrefix(words)?{words,uncertain}:null
      timer=setTimeout(()=>listen(id,1,prefix),600)
    }else micError(e.error)
  }
  deadline=setTimeout(finish,15000)
  try{rec.start()}catch{micError('audio-capture')}
}
function speak(text){
  const id=epoch
  function next(){
    if(id!==epoch)return
    clearTimeout(timer)
    if(agent.done)return stop(tr('Demo order confirmed.','डेमो ऑर्डर पक्का हो गया।'))
    // Quantity answers are often a single syllable. Reopen immediately.
    if(agent.focus>=0)return listen(id)
    timer=setTimeout(()=>listen(id),180)
  }
  if(muted||!synth||typeof SpeechSynthesisUtterance==='undefined'){
    status('opening')
    return next()
  }
  status('speak')
  const u=new SpeechSynthesisUtterance(text)
  u.lang=locale()
  const voices=synth.getVoices?.()||[]
  const voice=voices.find(v=>v.lang.replace('_','-')===u.lang)||voices.find(v=>v.lang.startsWith(u.lang.slice(0,2)))
  if(voice)u.voice=voice
  if(agent.hi&&voices.length&&!voice){
    tip('हिन्दी आवाज़ उपलब्ध नहीं है। सवाल पढ़ें और बोलकर जवाब दें।')
    return next()
  }
  u.onend=next
  u.onerror=next
  timer=setTimeout(()=>{
    if(id!==epoch)return
    u.onend=u.onerror=null
    synth.cancel()
    next()
  },14000)
  try{synth.speak(u)}catch{next()}
}
async function capture(id,diagnostic){
  status('opening')
  tip(tr('Allow microphone access when Chrome asks.','Chrome में माइक की अनुमति दें।'))
  if(!navigator.mediaDevices?.getUserMedia)return micError('audio-capture')
  try{
    const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
    if(id!==epoch){mic.getTracks().forEach(t=>t.stop());return}
    stream=mic
    const ctx=audio=new AudioContext()
    await ctx.resume()
    if(id!==epoch)return
    const analyser=ctx.createAnalyser()
    ctx.createMediaStreamSource(mic).connect(analyser)
    analyser.fftSize=1024
    const samples=new Float32Array(analyser.fftSize)
    const device=mic.getAudioTracks()[0]
    device.onended=()=>{if(id===epoch&&stream===mic)micError('audio-capture')}
    status('listen')
    $('#meter').hidden=false
    tip(diagnostic?tr('Speak for a few seconds. ','कुछ सेकंड बोलें। ')+device.label:
      showTranscript()?agent.heard:tr('Speak now. Pause when done.','अब बोलें। बोलने के बाद रुकें।'))
    let peak=0,lastSound=0,voiced=0
    const started=performance.now()
    let recorder
    if(!diagnostic){
      recorder=new MediaRecorder(mic)
      const chunks=[]
      recorder.ondataavailable=e=>chunks.push(e.data)
      recorder.onstop=()=>{if(epoch===id)transcribe(id,new Blob(chunks,{type:recorder.mimeType}))}
      recorder.start()
    }
    function sample(now){
      if(id!==epoch||mic!==stream)return
      analyser.getFloatTimeDomainData(samples)
      let power=0
      for(const x of samples)power+=x*x
      const rms=Math.sqrt(power/samples.length)
      peak=Math.max(peak,rms)
      loudness=Math.min(1,rms*15)
      $('#level').style.width=(loudness*100)+'%'
      if(rms>.009){lastSound=now;voiced++}
      if(diagnostic&&now-started>5500){
        return stop(peak>.006?tr('✓ Mic signal detected. Start voice or try on-device mode.','✓ माइक काम कर रहा है। ऑर्डर शुरू करें।'):tr('Very little sound. Check mute and Windows → Sound → Input.','बहुत कम आवाज़ मिली। Windows की साउंड सेटिंग में माइक जाँचें।'))
      }
      if(!diagnostic&&(now-started>9000||(voiced>=4&&now-lastSound>1750))){
        if(peak<=.006)return micError('no-speech')
        recorder.stop()
        releaseMic()
        return
      }
      frame=requestAnimationFrame(sample)
    }
    frame=requestAnimationFrame(sample)
  }catch(e){
    if(id===epoch)micError(e.name==='NotAllowedError'?'not-allowed':'audio-capture')
  }
}
async function localListen(id){
  if(!model){
    status('loading')
    tip(tr('Loading the voice model. The first download can take a minute…','आवाज़ का मॉडल डाउनलोड हो रहा है। पहली बार थोड़ा समय लगेगा…'))
    try{
      const t=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1')
      t.env.allowLocalModels=false
      t.env.backends.onnx.wasm.numThreads=1
      model=await t.pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{dtype:'q8'})
    }catch{
      if(epoch===id)stop(tr('Voice model download failed. Check your connection or use browser voice.','मॉडल डाउनलोड नहीं हुआ। इंटरनेट जाँचें या ब्राउज़र मोड चुनें।'))
      return
    }
  }
  if(epoch===id)capture(id,false)
}
async function transcribe(id,blob){
  status('loading')
  tip(tr('Recognizing on this device…','डिवाइस पर आवाज़ समझ रहे हैं…'))
  try{
    const ctx=new OfflineAudioContext(1,16000,16000)
    const buf=await ctx.decodeAudioData(await blob.arrayBuffer())
    if(epoch!==id)return
    const result=await model(buf.getChannelData(0),{language:agent.hi?'hindi':'english',task:'transcribe',max_new_tokens:32})
    if(epoch!==id)return
    const words=speechText(result.text)
    if(!words)return micError('no-speech')
    if(speechPrefix(words))return incompleteOrder(words)
    submit(words)
  }catch{if(id===epoch)stop(tr('Could not read this recording. Try browser voice.','आवाज़ समझ नहीं आई। ब्राउज़र मोड चुनें।'))}
}
