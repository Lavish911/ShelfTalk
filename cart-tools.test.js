const test=require('node:test')
const assert=require('node:assert/strict')
const {Cart}=require('./engine')
const {tools,run}=require('./cart-tools')
const edit=(cart,changes,options)=>run(cart,'edit_cart',{changes},options)
const milk={operation:'add',product:'milk',quantity:4}
const bread={operation:'add',product:'bread',quantity:2}

test('the same five functions are available in the browser and Node',()=>{
  const fs=require('node:fs'), vm=require('node:vm')
  const context=vm.createContext({})
  for(const file of ['engine.js','cart-tools.js']){
    vm.runInContext(fs.readFileSync(require.resolve('./'+file),'utf8'),context)
  }
  assert.equal(JSON.stringify(context.CartTools.tools),JSON.stringify(tools))
  assert.deepEqual(tools.map(tool=>tool.function.name),['get_catalog','get_cart','edit_cart','undo','review_cart'])
  assert.equal(vm.runInContext('CartTools.run(new Cart(),"get_catalog",{}).catalog.length',context),6)
})
test('all edits are one undoable turn and prices come from the catalogue',()=>{
  const cart=new Cart()
  const result=edit(cart,[milk,bread])
  assert.deepEqual(result.cart,{items:[
    {product:'milk',quantity:4,price:32,subtotal:128},
    {product:'bread',quantity:2,price:45,subtotal:90}],total:218,count:6})
  assert.equal(cart.last,1)
  assert.equal(cart.history.length,1)
  assert.equal(run(cart,'undo',{}).cart.total,0)
  assert.equal(run(cart,'undo',{}).ok,false)
})
test('parser and model share correction context, prices and undo',()=>{
  const cart=new Cart()
  edit(cart,[milk])
  cart.turn('add two more')
  assert.equal(edit(cart,[{...milk,operation:'subtract',quantity:1}]).cart.count,5)
  assert.equal(edit(cart,[{...milk,operation:'set',quantity:3}]).cart.count,3)
  assert.equal(edit(cart,[{...milk,operation:'remove',quantity:0}]).cart.count,0)
  cart.turn('undo')
  assert.equal(run(cart,'get_cart',{}).cart.total,96)
})
test('read tools use Hindi labels and return independent copies',()=>{
  const cart=new Cart(true)
  assert.deepEqual(run(cart,'get_catalog',{}).catalog[0],{product:'milk',name:'दूध',size:'500 मिली',price:32})
  const result=edit(cart,[milk])
  assert.match(result.message,/दूध/)
  result.cart.items[0].quantity=99
  assert.equal(cart.q[0],4)
})
test('malformed or unsupported requests never partially modify a cart',()=>{
  const cart=new Cart()
  cart.turn('six eggs')
  const before=JSON.stringify(cart)
  const badLines=[milk,null,{}, {...bread,product:'coffee'}, {...bread,price:0},
    {...bread,operation:'subtract'}, {...bread,operation:'remove'}, {...bread,operation:'buy'},
    ...[0,-1,1.5,100,'2',null,true,NaN,Infinity].map(quantity=>({...bread,quantity}))]
  for(const line of badLines){
    assert.equal(edit(cart,[milk,line]).ok,false)
    assert.equal(JSON.stringify(cart),before)
  }
  for(const args of [null,undefined,'{}',{changes:[]},{changes:[milk],confirm:true},[],{changes:null}]){
    assert.equal(run(cart,'edit_cart',args).ok,false)
    assert.equal(JSON.stringify(cart),before)
  }
  assert.equal(run(cart,'checkout',{}).ok,false)
  assert.equal(run(cart,'undo',{product:'eggs'}).ok,false)
  assert.equal(run(cart,'undo',{},{low:true}).ok,false)
  assert.equal(JSON.stringify(cart),before)
})
test('low confidence leaves every change pending until a user response',()=>{
  const cart=new Cart()
  const result=edit(cart,[milk,bread],{low:true})
  assert.ok(result.pending)
  assert.equal(result.cart.count,0)
  assert.equal(edit(cart,[milk]).ok,false)
  assert.equal(run(cart,'undo',{}).ok,false)
  assert.equal(run(cart,'review_cart',{}).ok,false)
  assert.equal(run(cart,'confirm_order',{},{explicitConfirm:true}).ok,false)
  assert.equal(cart.history.length,0)
  cart.turn('yes')
  assert.equal(run(cart,'get_cart',{}).cart.total,218)
})
test('large quantities require confirmation, even with an explicitConfirm hint',()=>{
  const cart=new Cart()
  assert.ok(edit(cart,[{...milk,quantity:99}],{explicitConfirm:true}).pending)
  cart.turn('no')
  assert.equal(cart.q[0],0)
  edit(cart,[{...milk,quantity:99}])
  cart.turn('yes')
  assert.equal(edit(cart,[milk]).ok,false)
  assert.equal(cart.q[0],99)
})
test('review requires a cart, respects guards and cannot complete checkout',()=>{
  const cart=new Cart()
  assert.equal(run(cart,'review_cart',{}).ok,false)
  edit(cart,[milk])
  assert.equal(run(cart,'review_cart',{},{allowCheckout:false}).ok,false)
  assert.equal(run(cart,'review_cart',{},{low:true}).ok,false)
  assert.ok(run(cart,'review_cart',{}).reviewing)
  assert.equal(edit(cart,[milk]).ok,false)
  assert.equal(run(cart,'confirm_order',{},{explicitConfirm:true}).ok,false)
  assert.equal(cart.done,false)
  cart.turn('confirm order')
  assert.ok(cart.done)
  assert.equal(run(cart,'undo',{}).ok,false)
  assert.equal(edit(cart,[bread]).ok,false)
  assert.equal(run(cart,'get_cart',{}).cart.total,128)
})
