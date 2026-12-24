import fs from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
const home='https://www5201158-lab.github.io/rainsworkshop/'
const api='https://rains-workshop-gallery.www5201158.chatgpt.site/'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
async function get(url){
 for(let i=0;i<3;i++){
 try{
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(45000)})
 if(r.ok)return r
 }catch{}
 await new Promise(resolve=>setTimeout(resolve,1000*(i+1)))
 }
 throw Error('Unable to fetch '+url)
}
const rows=[]
const seen=new Set()
for(let p=0;p<1000;p++){
 const page=await (await get(api+'works?p='+p)).json()
 if(!Array.isArray(page))throw Error('Invalid gallery response')
 for(const {title,id,rev} of page){
 if(!uuid.test(id)||!uuid.test(rev)||typeof title!=='string'||title.length>80)throw Error('Invalid gallery record')
 if(!seen.has(id)){rows.push({title,id,rev});seen.add(id)}
 }
 if(page.length<50)break
}
const previous=await (await get(home+'gallery.json?sync='+Date.now())).json()
if(!rows.length&&previous.length)throw Error('Empty gallery; retain current deployment')
if(process.env.GITHUB_EVENT_NAME==='schedule'&&isDeepStrictEqual(rows,previous)){
 console.log('Gallery unchanged')
 process.exit(0)
}
const dir='public-site/'
await fs.mkdir(dir,{recursive:true})
for(const file of ['index.html','content.json','tools','covers','CNAME','404.html','assets','favicon.ico']){
 try{await fs.cp(file,dir+file,{recursive:true})}
 catch(e){if(e.code!=='ENOENT'||['index.html','content.json'].includes(file))throw e}
}
let total=0
for(const {rev} of rows){
 const [source,photo]=await Promise.all([get(api+'html/'+rev),get(api+'photo/'+rev)])
 const {html}=await source.json()
 const image=Buffer.from(await photo.arrayBuffer())
 if(typeof html!=='string'||Buffer.byteLength(html)>10485760||image.length>1000000||image[0]!==255||image[1]!==216)throw Error('Invalid asset')
 const payload=JSON.stringify({html})
 total+=Buffer.byteLength(payload)+image.length
 if(total>850000000)throw Error('Gallery exceeds publishing budget')
 await fs.writeFile(dir+rev+'.json',payload)
 await fs.writeFile(dir+rev+'.jpg',image)
}
await fs.writeFile(dir+'gallery.json',JSON.stringify(rows))
if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'publish=true\n')
console.log('Prepared '+rows.length+' gallery entries')
