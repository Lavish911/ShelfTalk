const {Cart,order,total,itemCount,products}=require('./engine')
const test=require('node:test'), assert=require('node:assert/strict')
function run(...steps){
  const c=new Cart()
  for(const s of steps)c.turn(s)
  return c
}
for(const s of ['give me milk four','milk four','Milk 4.','give me 4 packets of milk','can you give me four milk packets please','i would like to order four milk packets','add four milk packets to my cart','मुझे दूध के चार पैकेट दो','मुझे चार दूध के पैकेट चाहिए','दूध ४']){
  test('direct quantity for '+s,()=>{
    const c=run(s)
    assert.equal(c.pending,null)
    assert.deepEqual(order(c.q),[['Milk','500 ml',4,32,128]])
    assert.equal(total(c.q),128)
  })
}
for(const s of ['give me milk for','milk flour','milk floor','miulhk four','milk flower']){
  test('verify '+s,()=>{
    const c=run(s)
    assert.equal(c.pending.q[0],4)
    assert.equal(itemCount(c.q),0)
    c.turn('yes')
    assert.equal(c.q[0],4)
  })
}
for(const s of ['give me flour four','milk for tea','milk for my friend','no milk four','milk flour 5','milk for bread four','how are you','I need a taxi','milk and flour','rice -2','milk 4.5','milk 100','milk 1/2','milk four or five','two hundred','milk 3,5','milk four and coffee two','do not add milk four','milk 2 and milk 3','four','flour','2 eggs one','add two eggs one coffee','2 eggs 1 egg','two breads one sugar three','do not add 2 eggs 1 sugar']){
  test('unchanged for '+s,()=>{
    const c=run(s)
    assert.equal(itemCount(c.q),0)
    assert.equal(c.pending,null)
  })
}
for(const [command,n] of [['add two more',6],['give me two more milk',6],['milk two',6],['make that two',2],['change milk to two',2],['set milk to 2',2],['remove milk',0],['remove one milk',3],['remove 2',2],['remove it',0],['milk zero',0],['remove five milk',4],['undo',0],['दूध 1 हटाओ',3],['दूध 1 जोड़ो',5],['दूध दो कर दो',2]]){
  test('after four, '+command,()=>assert.equal(run('milk four',command).q[0],n))
}
test('multiple lines and prices',()=>{
  const c=run('give me four milk packets and two loaves of bread','add 6 eggs')
  assert.deepEqual(c.q,[4,2,6,0,0,0])
  assert.equal(total(c.q),260)
  assert.equal(itemCount(c.q),12)
  assert.deepEqual(products.map(p=>p[2]),[32,45,7,48,65,110])
})
test('one undo reverses the whole utterance',()=>assert.equal(itemCount(run('milk 4 and bread 2','undo').q),0))
test('uncertain bundle waits for confirmation',()=>{
  const c=run('milk flour and bread 2')
  assert.equal(itemCount(c.q),0)
  c.turn('yes')
  assert.equal(itemCount(c.q),6)
})
test('uncertain voice and uncertain yes',()=>{
  const c=new Cart()
  c.turn('milk 4',true)
  c.turn('yes',true)
  assert.equal(c.q[0],0)
  c.turn('yes')
  assert.equal(c.q[0],4)
})
test('no keeps a previous amount',()=>assert.equal(run('milk 3','milk for','no').q[0],3))
test('same item alternative',()=>{
  const c=new Cart()
  c.turn('milk ford',false,['milk four'])
  assert.equal(c.pending.q[0],4)
})
test('alternative disagreement',()=>{
  const c=new Cart()
  c.turn('milk ford',false,['milk four','milk five'])
  assert.equal(c.pending,null)
})
test('product first, quantity next',()=>assert.equal(run('milk','four').q[0],4))
test('product then homophone',()=>assert.equal(run('milk','for','yes').q[0],4))
test('checkout needs an item',()=>assert.equal(run('checkout').reviewing,false))
test('checkout after removal stays empty',()=>assert.equal(run('milk 4','remove milk','checkout').reviewing,false))
test('checkout is separate from confirmation',()=>{
  const c=run('milk four','confirm order')
  assert.ok(c.reviewing&&!c.done)
  c.turn('confirm order',true)
  assert.ok(!c.done)
  c.turn('confirm order')
  assert.ok(c.done)
  c.turn('milk five')
  assert.equal(c.q[0],4)
})
test('edit cart and confirm',()=>assert.equal(run('milk four','checkout','edit cart','add two more','finish','confirm order').q[0],6))
test('Hindi order',()=>{
  const c=new Cart(true)
  for(const s of ['मुझे दूध चार और ब्रेड दो','ऑर्डर दिखाओ','ऑर्डर पक्का करें'])c.turn(s)
  assert.ok(c.done)
  assert.equal(order(c.q,true)[0][0],'दूध')
  assert.equal(total(c.q),218)
})
test('cap total per item',()=>assert.equal(run('milk 99','yes','add two more').q[0],99))
for(const s of ['add 2 eggs one sugar','add two eggs one sugar','2 eggs 1 sugar','give me two eggs one bag of sugar','add 2 eggs. One sugar.','2 eggs, 1 sugar','दो अंडे एक चीनी','eggs two sugar one']){
  test('list without and — '+s,()=>{
    const c=run(s)
    assert.deepEqual(c.q,[0,0,2,1,0,0])
    assert.equal(total(c.q),62)
    c.turn('undo')
    assert.equal(itemCount(c.q),0)
  })
}
test('item-first pairs',()=>assert.deepEqual(run('egg 2 tea 3').q,[0,0,2,0,0,3]))
for(const s of ['2 breads','two breads','two bread','two loaves of bread','two packs of bread','add two breads please']){
  test('bread plural — '+s,()=>assert.deepEqual(run(s).q,[0,2,0,0,0,0]))
}
test('mixed list and explicit separator',()=>assert.equal(total(run('add two eggs one sugar and 2 breads').q),152))
test('ambiguous bread sound needs confirmation',()=>assert.equal(run('two brads','yes').q[1],2))
test('no product guess when words are unintelligible',()=>{
  const c=run('2 eggs one sugar')
  assert.doesNotMatch(c.turn('hil ford'),/milk/i)
  assert.equal(c.pending,null)
  assert.ok(c.missed)
  assert.equal(total(c.q),62)
})
test('use a plausible alternate only after confirmation',()=>{
  const c=new Cart()
  c.turn('hil ford',false,['two breads','2 bread'])
  assert.equal(itemCount(c.q),0)
  assert.equal(c.pending.q[1],2)
  c.turn('yes')
  assert.equal(c.q[1],2)
})
test('conflicting alternative products are not proposed',()=>{
  const c=new Cart()
  c.turn('hil ford',false,['two breads','4 milk'])
  assert.equal(c.pending,null)
})
test('friend trial: "add too milk" needs confirmation and unrelated words leave the cart alone',()=>{
  const c=new Cart()
  assert.match(c.turn('add too milk'),/2 milk packets/)
  assert.equal(c.q[0],0)
  c.turn('yes')
  c.turn('how are you')
  assert.deepEqual(c.q,[2,0,0,0,0,0])
  assert.deepEqual(run('add two milk').q,c.q)
})
test('Hindi order distinguishes two packets from the final request verb',()=>{
  const c=new Cart(true)
  assert.match(c.turn('मुझे दूध के दो पैकेट दो'),/2 दूध के पैकेट/)
  assert.deepEqual(c.q,[2,0,0,0,0,0])
})
