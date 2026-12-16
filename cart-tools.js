// The model suggests an operation. Only the cart engine owns prices and state.
;(function(engine){
  const {products,order,itemCount,total}=engine
  const ids=products.map(([name])=>name.toLowerCase())
  function object(properties){
    return {type:'object',properties,required:Object.keys(properties),additionalProperties:false}
  }
  function tool(name,description,properties={}){
    return {type:'function',function:{name,description,parameters:object(properties)}}
  }
  const tools=[
    tool('get_catalog','List available grocery items, sizes and unit prices in INR.'),
    tool('get_cart','Read the actual cart, line subtotals and total in INR.'),
    tool('edit_cart','Apply all requested changes in one call, once per product. Ask first if the item or quantity is unclear.',{
      changes:{type:'array',minItems:1,maxItems:ids.length,items:object({
        product:{type:'string',enum:ids},
        operation:{type:'string',enum:['add','set','subtract','remove'],
          description:'add more units, set the final quantity, subtract some units, or remove the entire line.'},
        quantity:{type:'integer',minimum:0,maximum:99,
          description:'Whole units. Use 0 for remove, 0–99 for set and 1–99 for add or subtract.'}
      })}
    }),
    tool('undo','Reverse the last cart change, only when requested.'),
    tool('review_cart','Open the order review only when asked to check out. The user must confirm separately.')
  ]
  // Recheck the raw arguments even if the provider supports schema validation.
  function exact(value,keys){
    return value!==null && typeof value==='object' && !Array.isArray(value)
      && Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k))
  }
  function snapshot(cart){
    const items=cart.q.flatMap((quantity,i)=>{
      const price=products[i][2]
      return quantity?[{product:ids[i],quantity,price,subtotal:quantity*price}]:[]
    })
    return {items,count:itemCount(cart.q),total:total(cart.q)}
  }
  function run(cart,name,args,{low=false,allowCheckout=true}={}){
    const t=(en,hi)=>cart.t(en,hi)
    const result=(ok,message)=>({ok,message,cart:snapshot(cart),
      pending:!!cart.pending,reviewing:cart.reviewing,done:cart.done})
    const invalid=()=>result(false,t('Please check the items and quantities.','सामान और मात्रा फिर से जाँचें।'))
    if(!tools.some(tool=>tool.function.name===name))return invalid()
    if(!exact(args,name==='edit_cart'?['changes']:[]))return invalid()
    if(name==='get_cart')return result(true,cart.summary())
    if(name==='get_catalog'){
      const catalog=order(ids.map(()=>1),cart.hi).map(([name,size,,price],i)=>({product:ids[i],name,size,price}))
      return {...result(true,catalog.map(p=>p.name+' ₹'+p.price).join(', ')),catalog}
    }
    // A model call cannot accept a proposal, override a review or confirm a sale.
    if(cart.done||cart.pending||cart.reviewing)return result(false,cart.prompt())
    if(name==='undo'){
      if(low)return result(false,t('Please repeat the undo request.','वापस करने के लिए फिर से बोलें।'))
      const canUndo=cart.history.length>0
      return result(canUndo,cart.turn('undo'))
    }
    if(name==='review_cart'){
      if(!allowCheckout||low)return result(false,t('Say checkout to review your cart.','ऑर्डर दिखाओ बोलें।'))
      if(!itemCount(cart.q))return result(false,cart.summary())
      return result(true,cart.turn('checkout'))
    }
    // Apply to a copy so an invalid second item never leaves the first one behind.
    const changes=args.changes
    if(!Array.isArray(changes)||!changes.length||changes.length>ids.length)return invalid()
    const proposal={q:cart.q.slice(),ids:[]}
    let check=low
    for(const change of changes){
      if(!exact(change,['product','operation','quantity']))return invalid()
      const {product,operation,quantity:n}=change
      const i=ids.indexOf(product)
      if(i<0||proposal.ids.includes(i)||!Number.isInteger(n)||n<0||n>99)return invalid()
      const old=cart.q[i]
      let next
      if(operation==='add'&&n>0)next=old+n
      else if(operation==='set')next=n
      else if(operation==='subtract'&&n>0)next=old-n
      else if(operation==='remove'&&n===0)next=0
      else return invalid()
      if(next<0||next>99)return invalid()
      proposal.q[i]=next
      proposal.ids.push(i)
      check ||= n>30
    }
    if(proposal.ids.every(i=>proposal.q[i]===cart.q[i]))return result(true,cart.summary())
    cart.missed=false
    if(check){
      cart.pending=proposal
      return result(true,cart.prompt())
    }
    return result(true,cart.commit(proposal))
  }
  const api={tools,run}
  if(typeof module!=='undefined'&&module.exports)module.exports=api
  else globalThis.CartTools=api
})(typeof module!=='undefined'&&module.exports?require('./engine'):{products,order,itemCount,total})
