import {Hono} from 'hono';
import {declareDiscoveryExtension} from '@x402/extensions/bazaar';
import {HTTPFacilitatorClient} from '@x402/core/server';
import {paymentMiddleware,x402ResourceServer} from '@x402/hono';
import {ExactEvmScheme} from '@x402/evm/exact/server';
import {build,to64,validateBatch} from './core.mjs';
const wallet='0x8CDcbCAC0453b1e94aFf0DDB552d409fea6b7F9F';
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store'}});
const str={type:'string'},obj=(properties,required=[])=>({type:'object',properties,required});
const image=obj({name:str,png:str,alt:str},['name','png']);
const spec=obj({images:{type:'array',items:image,maxItems:8},widths:{type:'array',items:{type:'integer'},maxItems:6},sizes:str},['images']);
const tools=[
 ['preview_images','Build responsive PNG variants and markup for one image.',spec],
 ['inspect_images','Inspect responsive image dimensions and output sizes for one image.',spec],
 ['payment_options','Describe paid batch and payment options.',obj({})]
].map(([name,description,inputSchema])=>({name,description,inputSchema}));
const discovery=declareDiscoveryExtension({method:'POST',bodyType:'json',input:{images:[{name:'sample',png:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4XmMQmbblPwAEfgJeJCHCIQAAAABJRU5ErkJggg==',alt:'Color swatch'}],widths:[1],sizes:'100vw'},inputSchema:spec,output:{example:{reports:[],zipBase64:''}}});
const server=new x402ResourceServer(new HTTPFacilitatorClient({url:'https://facilitator.payai.network'})).register('eip155:8453',new ExactEvmScheme());
const paid=new Hono();paid.onError(()=>json({error:'Payment service unavailable'},503));
paid.use('/v1/pack',paymentMiddleware({'POST /v1/pack':{accepts:{scheme:'exact',network:'eip155:8453',price:'$25.00',payTo:wallet},description:'Responsive image delivery batch',mimeType:'application/json',serviceName:'Web Image Delivery Studio',tags:['images','web','media'],extensions:discovery}},server));
function result(input,limit){const p=build(input.images,{...input,limit});return {reports:p.reports,zipBase64:to64(p.zip)}}
paid.post('/v1/pack',c=>c.json(result(c.env.input,8)));
function options(origin){return {priceUsd:25,endpoint:origin+'/v1/pack',asset:'USDC',network:'eip155:8453',manual:{evm:wallet,bitcoin:'bc1q7x4n86m5u8lkekzlqjwqnx2fdjdzm0elgwuud5',interac:'jeremy@jeremycarter.ca',paypal:'jeremy@jeremycarter.ca'},terms:'Manual payments require delivery arrangement.'}}
function mcp(m,origin){
 if(!m||m.jsonrpc!=='2.0'||typeof m.method!=='string')return json({jsonrpc:'2.0',id:m?.id??null,error:{code:-32600,message:'Invalid request'}});
 if(m.id===undefined)return new Response(null,{status:202});
 const reply=result=>json({jsonrpc:'2.0',id:m.id,result});
 if(m.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'web-image-delivery-studio',version:'1.0.0'}});
 if(m.method==='ping')return reply({});
 if(m.method==='tools/list')return reply({tools});
 if(m.method==='tools/call')try{const n=m.params?.name,a=m.params?.arguments??{};let v;if(n==='payment_options')v=options(origin);else if(n==='preview_images')v=result(a,1);else if(n==='inspect_images'){const p=build(a.images,{...a,limit:1});v=p.reports}else throw Error('Unknown tool');return reply({content:[{type:'text',text:JSON.stringify(v)}]})}catch(e){return reply({isError:true,content:[{type:'text',text:e.message}]})}
 return json({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});
}
async function body(req){const reader=req.body?.getReader();if(!reader)throw Error('Body required');let n=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>4194304){await reader.cancel();throw Error('Body exceeds 4 MiB')}parts.push(value)}const b=new Uint8Array(n);let i=0;for(const p of parts){b.set(p,i);i+=p.length}return JSON.parse(new TextDecoder().decode(b))}
async function hash(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('')}
function quote(u){const q={x402Version:2,error:'Payment required',resource:{url:u.origin+u.pathname,description:'Responsive image delivery batch',mimeType:'application/json',serviceName:'Web Image Delivery Studio',tags:['images','web']},accepts:[{scheme:'exact',network:'eip155:8453',amount:'25000000',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',payTo:wallet,maxTimeoutSeconds:300,extra:{name:'USD Coin',version:'2'}}],extensions:discovery};return Response.json(q,{status:402,headers:{'payment-required':btoa(JSON.stringify(q)),'cache-control':'no-store'}})}
async function stripe(path,input,req,env,origin){
 if(!env.STUDIO_STRIPE_SECRET_KEY)return json({error:'Stripe checkout not configured'},503);
 validateBatch(input.images,{...input,limit:8});const fingerprint=await hash(input),headers={authorization:'Bearer '+env.STUDIO_STRIPE_SECRET_KEY};
 if(path==='/v1/checkout'){const body=new URLSearchParams({mode:'payment',success_url:origin+'/',cancel_url:origin+'/','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'2500','line_items[0][price_data][product_data][name]':'Responsive image batch','line_items[0][quantity]':'1','metadata[product]':'web-image-delivery-studio','metadata[request_hash]':fingerprint});const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers,body});const s=await r.json();return r.ok&&s.url?json({checkoutUrl:s.url,sessionId:s.id}):json({error:'Checkout failed'},502)}
 const id=req.headers.get('stripe-checkout-session');if(!/^cs_[A-Za-z0-9_]+$/.test(id||''))return json({error:'Session required'},400);
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{headers}),s=await r.json();
 if(!r.ok||s.payment_status!=='paid'||s.amount_total!==2500||s.currency!=='usd'||s.metadata?.product!=='web-image-delivery-studio'||s.metadata?.request_hash!==fingerprint)return json({error:'Payment does not match request'},402);
 return json(result(input,8));
}
export default {async fetch(req,env={}){const u=new URL(req.url),p=u.pathname;
 if(p==='/payments'&&req.method==='GET')return json(options(u.origin));
 if(req.method!=='POST'||!['/mcp','/v1/preview','/v1/pack','/v1/checkout','/v1/stripe-report'].includes(p))return json({error:'Not found'},404);
 const signed=p==='/v1/pack'&&req.headers.has('payment-signature')?req.clone():null;
 let input;try{input=await body(req)}catch(e){return json({error:e.message},400)}
 try{if(p==='/mcp')return mcp(input,u.origin);if(p==='/v1/preview')return json(result(input,1));
 if(p==='/v1/checkout'||p==='/v1/stripe-report')return await stripe(p,input,req,env,u.origin);
 validateBatch(input.images,{...input,limit:8});
 if(!signed)return quote(u);const r=await paid.fetch(signed,{input});if(r.status===402&&r.headers.has('payment-required')){const h=new Headers(r.headers);h.set('content-type','application/json');return new Response(atob(h.get('payment-required')),{status:402,headers:h})}return r;
 }catch(e){return json({error:e.message},400)}
}};
