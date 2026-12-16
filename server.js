// Optional Node server for the full demo. Python serve.py still runs local rules only.
const http=require('node:http')
const fs=require('node:fs/promises')
const {extname,join}=require('node:path')
const chat=require('./api/chat')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.md':'text/plain','.json':'application/json'}
const publicFile=/^(?:[a-zA-Z0-9._-]+\.(?:html|js|css|py|json|md|bat)|api\/chat\.js)$/
const server=http.createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname
    if(path==='/api/chat'){
      let data=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        data+=chunk
        if(data.length>8500){res.writeHead(413);res.end();return}
      }
      req.body=data?JSON.parse(data):null
      res.status=n=>{res.statusCode=n;return res}
      res.json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))}
      return await chat(req,res)
    }
    const name=path==='/'?'index.html':path.slice(1)
    if(!publicFile.test(name))throw Error()
    const body=await fs.readFile(join(__dirname,name))
    res.writeHead(200,{'Content-Type':(mime[extname(name)]||'text/plain')+'; charset=utf-8'})
    res.end(body)
  }catch{res.writeHead(400);res.end('Bad request')}
})
server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('ShelfTalk http://127.0.0.1:'+server.address().port))
