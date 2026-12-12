/* ---------- Cravings: sign-in, everything-nearby areas, live details, limits ---------- */
const BASE_I=I.slice();
const CRV={mode:"server",cfg:null,sess:null,tok:null,user:null,area:null,lastArea:null,remaining:null,game:"",trend:[],trendKeys:new Set(),pendingFn:null,demo:null};
const LS={get:k=>{try{return localStorage.getItem(k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem(k,v);}catch(e){}},del:k=>{try{localStorage.removeItem(k);}catch(e){}}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const today=()=>new Date().toISOString().slice(0,10);
function waitScreen(title,sub,extra){app.innerHTML='<div class="wait print"><div class="orbwait" aria-hidden="true"></div><p class="qt sm">'+esc(title)+'</p>'+(sub?'<p class="note" id="wsub">'+esc(sub)+'</p>':'')+(extra||'')+'</div>';}

CRV.boot=async function(){
 try{const a=JSON.parse(LS.get("cravings-area")||"null");if(a&&a.label&&Number.isFinite(a.lat))CRV.lastArea=a;}catch(e){}
 if(window.CRAVINGS_DEMO){CRV.mode="demo";CRV.demo=window.CRAVINGS_DEMO;CRV.cfg={free:5,demo:true};CRV.user=LS.get("cravings-demo-user")?{email:LS.get("cravings-demo-user")}:null;CRV.remaining=CRV.demoLeft();if(CRV.user&&CRV.lastArea)CRV.warm();return;}
 try{const r=await fetch("/api/config");CRV.cfg=await r.json();}catch(e){CRV.cfg=null;}
 if(!CRV.cfg||!("free" in CRV.cfg)){app.innerHTML='<div class="print"><p class="qt">Cravings can’t reach its kitchen right now.</p><p class="note">Check your connection and try again in a minute.</p></div>';throw new Error("no server");}
 CRV.readSession();
 if(CRV.tok)await CRV.loadMe();
 if(CRV.user)CRV.installBridge();
 if(CRV.user&&CRV.lastArea)CRV.warm();
};
CRV.readSession=function(){
 const h=new URLSearchParams(location.hash.slice(1));
 if(h.get("access_token")){CRV.saveSession({access_token:h.get("access_token"),refresh_token:h.get("refresh_token")||"",expires_at:Math.floor(Date.now()/1000)+(+h.get("expires_in")||3600)});history.replaceState(null,"",location.pathname+location.search);}
 if(h.get("error_description")){CRV.authMsg=h.get("error_description");history.replaceState(null,"",location.pathname+location.search);}
 try{const s=JSON.parse(LS.get("cravings-session")||"null");if(s&&s.access_token){CRV.sess=s;CRV.tok=s.access_token;}}catch(e){}
};
CRV.saveSession=function(s){CRV.sess=s;CRV.tok=s.access_token;LS.set("cravings-session",JSON.stringify(s));};
CRV.refresh=async function(){
 if(!CRV.sess||!CRV.sess.refresh_token||CRV.cfg.mock)return false;
 try{const r=await fetch(CRV.cfg.supabaseUrl+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:CRV.cfg.supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:CRV.sess.refresh_token})});
  if(!r.ok)return false;const j=await r.json();CRV.saveSession({access_token:j.access_token,refresh_token:j.refresh_token,expires_at:j.expires_at||Math.floor(Date.now()/1000)+(j.expires_in||3600)});return true;}catch(e){return false;}
};
CRV.api=async function(path,opt){opt=opt||{};
 if(CRV.sess&&CRV.sess.expires_at&&CRV.sess.expires_at*1000<Date.now()+60e3)await CRV.refresh();
 const go=()=>fetch(path,{method:opt.method||"GET",headers:{"Content-Type":"application/json",Authorization:"Bearer "+CRV.tok},body:opt.body?JSON.stringify(opt.body):undefined});
 let r;try{r=await go();if(r.status===401&&await CRV.refresh())r=await go();}catch(e){return {ok:false,status:0,j:{error:"No connection. Check your internet and try again."}};}
 let j=null;try{j=await r.json();}catch(e){}
 if(r.status===401){CRV.signOut(true);}
 return {ok:r.ok,status:r.status,j:j||{}};
};
CRV.loadMe=async function(){const r=await CRV.api("/api/me");if(r.ok){CRV.user=r.j;CRV.remaining=r.j.remaining;}else CRV.user=null;};
CRV.signOut=function(silent){
 if(CRV.mode==="demo"){LS.del("cravings-demo-user");location.reload();return;}
 if(!silent&&CRV.tok&&!CRV.cfg.mock)fetch(CRV.cfg.supabaseUrl+"/auth/v1/logout",{method:"POST",headers:{apikey:CRV.cfg.supabaseAnonKey,Authorization:"Bearer "+CRV.tok}}).catch(()=>{});
 LS.del("cravings-session");CRV.sess=null;CRV.tok=null;CRV.user=null;if(!silent)location.reload();
};
CRV.needSignIn=()=>!CRV.user;
function fakeUid(s){let h=[0x811c9dc5,0x1000193,0x2545f491,0x9e3779b9];for(const ch of s)for(let i=0;i<4;i++)h[i]=Math.imul(h[i]^ch.charCodeAt(0),16777619+i*2)>>>0;const x=h.map(v=>v.toString(16).padStart(8,"0")).join("");return x.slice(0,8)+"-"+x.slice(8,12)+"-4"+x.slice(13,16)+"-8"+x.slice(17,20)+"-"+x.slice(20,32);}
CRV.signInScreen=function(msg){document.onkeydown=null;SCREEN="signin";const free=CRV.cfg.free;
 app.innerHTML='<div class="print">'+host("Hi! I’m your craving guesser. Sign in so I can learn your taste and give you "+free+" free picks a day.")+
 '<p class="qt">Welcome to Cravings</p><p class="hint">No password needed.</p>'+
 '<form class="field" id="signf"><input id="em" type="email" required maxlength="120" autocomplete="email" placeholder="you@email.com" aria-label="Your email"><button class="btn" type="submit">Email me a sign-in link</button></form>'+
 '<div class="or">or</div><button class="btn ghost" id="gsign" type="button">Continue with Google</button>'+
 (msg?'<p class="status">'+esc(msg)+'</p>':'')+(CRV.authMsg?'<p class="status">'+esc(CRV.authMsg)+'</p>':'')+
 '<p class="note">By continuing you agree to the <a href="/terms.html" target="_blank" rel="noopener">Terms</a>, including Google’s Terms of Service, and the <a href="/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.'+(CRV.mode==="demo"?' Preview: sign-in is simulated here.':'')+'</p></div>';
 document.getElementById("signf").addEventListener("submit",async e=>{e.preventDefault();const em=document.getElementById("em").value.trim().slice(0,120);if(!/^\S+@\S+\.\S+$/.test(em))return;
  if(CRV.mode==="demo"){LS.set("cravings-demo-user",em);location.reload();return;}
  if(CRV.cfg.mock){CRV.saveSession({access_token:"test-"+fakeUid(em.toLowerCase()),refresh_token:"",expires_at:Math.floor(Date.now()/1000)+86400*30});location.reload();return;}
  const b=e.target.querySelector("button");b.disabled=true;b.textContent="Sending…";
  try{const r=await fetch(CRV.cfg.supabaseUrl+"/auth/v1/otp?redirect_to="+encodeURIComponent(location.origin+"/"),{method:"POST",headers:{apikey:CRV.cfg.supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify({email:em,create_user:true})});
   if(!r.ok)throw new Error();CRV.signInScreen("Check your email. Tap the link from Cravings to sign in. You can close this tab.");}
  catch(err){CRV.signInScreen("That didn’t send. Check the address and try again.");}});
 document.getElementById("gsign").addEventListener("click",()=>{
  if(CRV.mode==="demo"){LS.set("cravings-demo-user","google-preview");location.reload();return;}
  if(CRV.cfg.mock){CRV.saveSession({access_token:"test-"+fakeUid("google"),refresh_token:"",expires_at:Math.floor(Date.now()/1000)+86400*30});location.reload();return;}
  location.href=CRV.cfg.supabaseUrl+"/auth/v1/authorize?provider=google&redirect_to="+encodeURIComponent(location.origin+"/");});
 window.scrollTo({top:0});};

/* the game saves taste profiles and ratings through window.claude.use("db"); this backs it with the Cravings server */
CRV.installBridge=function(){
 const db={doc:path=>({
   get:async()=>{if(!/^(data\/users\/|votes\/)/.test(path))return {exists:false,data:()=>null};const r=await CRV.api("/api/doc?path="+encodeURIComponent(path));if(!r.ok)throw {code:"unavailable"};return {exists:!!r.j.exists,data:()=>r.j.data};},
   set:async d=>{const r=await CRV.api("/api/doc",{method:"PUT",body:{path,data:d}});if(!r.ok)throw {code:"unavailable"};}}),
  collection:()=>({limit(){return this;},onSnapshot(){return ()=>{};}}),
  communityAgg:cb=>{const f=async()=>{const r=await CRV.api("/api/community");if(r.ok)cb(r.j);};f();setInterval(f,90000);},noPhotos:true};
 const user={id:async()=>CRV.user.id,can:async()=>true};
 window.claude={use:async n=>n==="db"?db:n==="user"?user:null};
};

/* ---------- areas: everything nearby ---------- */
CRV.warm=async function(){const a=CRV.lastArea;if(a.label==="you")LOC="near you";const r=await CRV.nearby(a,true);if(r&&!r.error&&r.status==="ready"&&!CRV.area){CRV.apply(r,a);LOC=a.label==="you"?"near you":a.label;MODE="dunn";}};
CRV.newGame=()=>{CRV.game=Math.random().toString(36).slice(2,12);};
CRV.geocode=async function(v){
 if(CRV.lastArea&&v.toLowerCase()===CRV.lastArea.label.toLowerCase())return CRV.lastArea;
 if(CRV.mode==="demo")return CRV.demoArea(v);
 const r=await CRV.api("/api/geocode?q="+encodeURIComponent(v));return r.ok?r.j:{error:r.j.error||"I couldn’t find that place."};};
CRV.myLocation=()=>new Promise(res=>{if(!navigator.geolocation)return res({error:"This browser can’t share your location. Type your town instead."});
 navigator.geolocation.getCurrentPosition(p=>{const a={lat:p.coords.latitude,lng:p.coords.longitude,label:"you"};res(CRV.mode==="demo"?CRV.demoNear(a):a);},()=>res({error:"Location is turned off. Type your town or ZIP code instead."}),{timeout:10000,maximumAge:300000});});
CRV.nearby=async function(a,fast){
 if(CRV.mode==="demo")return CRV.demoNearby(a);
 const r=await CRV.api("/api/nearby?lat="+a.lat.toFixed(5)+"&lng="+a.lng.toFixed(5)+(fast?"&fast=1":""));return r.ok?r.j:{error:r.j.error||"Something went wrong. Try again."};};
CRV.loadArea=async function(a){CRV.goNow=false;let r;
 waitScreen("Finding everything near "+(a.label==="you"?"you":a.label)+"…","Looking up every restaurant and coffee shop around you.");
 for(let i=0;i<120;i++){
  r=await CRV.nearby(a,i===0);
  if(r.error){renderLocation('<p class="status">'+esc(r.error)+'</p>');return false;}
  if(r.remaining!=null)CRV.remaining=r.remaining;
  const n=Object.keys(r.places).length,p=r.progress||{};
  if(r.status==="ready"||(CRV.goNow&&n>=8))break;
  const msg=r.status==="scanning"?"Found "+(p.places||0)+" places so far ("+p.scanned+" of "+p.boxes+" map squares)…":"Reading menus: "+p.menus+" ready, "+p.pending+" to go. First visit to this area takes a minute or two.";
  if(!document.getElementById("gonow")){waitScreen("Getting to know "+(a.label==="you"?"your area":a.label)+"…",msg,'<div class="row"><button class="btn ghost" id="gonow" type="button" disabled>Start with what’s ready</button></div>');document.getElementById("gonow").addEventListener("click",()=>{CRV.goNow=true;});}
  else{document.getElementById("wsub").textContent=msg;}
  const g=document.getElementById("gonow");if(g)g.disabled=n<8;
  await sleep(900);
 }
 if(!Object.keys(r.places).length){renderLocation('<p class="status">I couldn’t find restaurants with menus online near there yet. Try a bigger town nearby.</p>');return false;}
 CRV.apply(r,a);return true;};
CRV.apply=function(r,a){
 for(const k of Object.keys(R))if(!R[k].kind)delete R[k];
 for(const [id,p] of Object.entries(r.places))R[id]={n:p.n||("A local "+String(FAMNAME[p.f]||"food").replace(/ spots?$/,"")+" spot"),gnOnly:!p.n,a:"",lat:p.lat,lng:p.lng,p:p.p||0,rt:0,ph:"",pid:p.gp||id,h:null,f:p.f,chain:p.chain||null,demo:p.demo||null};
 I.length=0;I.push(...BASE_I,...r.dishes.filter(d=>R[d[0]]));
 ORIGIN[0]=a.lat;ORIGIN[1]=a.lng;
 CRV.area={label:a.label==="you"?"you":a.label,lat:a.lat,lng:a.lng,at:Date.now(),n:Object.keys(r.places).length};
 CRV.lastArea={label:a.label,lat:a.lat,lng:a.lng};LS.set("cravings-area",JSON.stringify(CRV.lastArea));
 META_LOC=CRV.area.label==="you"?"":CRV.area.label;rebuildItems();CRV.loadTrending();};
CRV.goTo=async function(v,fn){
 waitScreen(v==="__me"?"Finding you…":"Finding "+v+"…","");
 const a=v==="__me"?await CRV.myLocation():await CRV.geocode(v);
 if(!a||a.error){renderLocation('<p class="status">'+esc((a&&a.error)||"I couldn’t find that place.")+'</p>');return;}
 LOC=a.label==="you"?"near you":a.label;if(v!=="__me")store.set("craving-loc",a.label);MODE="dunn";
 const same=CRV.area&&miles(CRV.area.lat,CRV.area.lng,a.lat,a.lng)<0.6&&Date.now()-CRV.area.at<20*60e3;
 if(!same&&!(await CRV.loadArea(a)))return;
 fn();};
function miles(a,b,c,d){return hav(a,b,c,d);}
CRV.blockStart=function(fn){
 if(!CRV.area){CRV.pendingFn=fn;renderLocation('<p class="status">First, tell me where you are.</p>');return true;}
 if(CRV.remaining===0){CRV.limitScreen();return true;}
 CRV.newGame();return false;};
CRV.limitScreen=function(msg){document.onkeydown=null;SCREEN="limit";
 app.innerHTML='<div class="print">'+host("That’s all for today!")+'<p class="qt">You’ve used your '+CRV.cfg.free+' free picks today</p><p class="note">'+esc(msg||"Come back tomorrow for "+CRV.cfg.free+" more.")+' Meanwhile, rate dishes you’ve tried. It makes tomorrow’s picks even better.</p><div class="row"><button class="btn" id="lrate" type="button">Rate a dish</button><button class="btn ghost" id="lhome" type="button">Home</button></div>'+(CRV.mode==="demo"?'<p class="note"><button class="link" id="lreset" type="button">Preview only: reset today’s picks</button></p>':'')+'</div>';
 document.getElementById("lhome").addEventListener("click",()=>renderLocation());
 document.getElementById("lrate").addEventListener("click",()=>{const b=document.getElementById("rated");renderLocation();const r=document.getElementById("rated");if(r)r.click();});
 const lr=document.getElementById("lreset");if(lr)lr.addEventListener("click",()=>{LS.del("cravings-demo-picks-"+today());CRV.remaining=CRV.demoLeft();renderLocation();});};

/* ---------- live details for the final picks ---------- */
CRV.details=async function(ids){
 if(CRV.mode==="demo")return CRV.demoDetails(ids);
 const r=await CRV.api("/api/details",{method:"POST",body:{ids,game:CRV.game}});
 if(!r.ok)return {error:r.j.error||"Couldn’t check hours right now.",status:r.status};
 CRV.remaining=r.j.remaining;return r.j;};
CRV.hydrate=async function(ids){
 ids=[...new Set(ids)].filter(id=>R[id]&&!R[id].kind&&!R[id].hyd).slice(0,8);if(!ids.length)return {};
 const r=await CRV.details(ids);if(r.error)return r;
 for(const id of ids){const d=r.places[id],x=R[id];x.hyd=1;if(!d)continue;
  x.gn=d.gn||"";if(x.gnOnly&&d.gn)x.n=d.gn;x.a=d.a||"";x.ph=d.ph||"";if(d.h)x.h=d.h;x.p=d.p||x.p;x.rt=d.rt||0;x.rn=d.rn||0;x.web=d.web||"";x.maps=d.maps||"";x.isNew=!!d.isNew;if(d.closed)x.closedPerm=1;
  if(d.lat!=null){x.lat=d.lat;x.lng=d.lng;for(const it of ITEMS)if(it.r===id)it.mi=Math.round(hav(ORIGIN[0],ORIGIN[1],x.lat,x.lng)*1.25*10)/10;}}
 return r;};
CRV.topIds=(rk,n)=>{const out=[];for(const x of rk){const id=x.it.r;if(R[id].kind||out.includes(id))continue;out.push(id);if(out.length>=n)break;}return out;};
CRV.hydrateSolo=async function(){
 if(!CRV.area)return true;
 waitScreen("Ooh, I’ve got it narrowed down…","Checking hours for your top spots.");
 let r=await CRV.hydrate(CRV.topIds(rank(),6));
 if(r&&r.error){if(r.status===429){CRV.limitScreen(r.error);return false;}toast(r.error);return true;}
 for(let k=0;k<2;k++){NOW=new Date();const more=CRV.topIds(rank(),5).filter(id=>!R[id].hyd);if(!more.length)break;r=await CRV.hydrate(more);if(r&&r.error)break;}
 return true;};
CRV.hydrateDuo=async function(next){
 if(CRV.area){waitScreen("Finding your overlap…","Checking hours for your top spots.");
  const ids=rankSpots().slice(0,6).map(x=>x.r).filter(id=>R[id]&&!R[id].kind);const r=await CRV.hydrate(ids);
  if(r&&r.error&&r.status===429){CRV.limitScreen(r.error);return;}}
 next();};
CRV.waitFor=function(pid){const t=[0,0,0,0];for(const k in MEM.comm){if(!k.startsWith("B:"+pid+":"))continue;const w=MEM.comm[k].why&&MEM.comm[k].why[3];if(w)w.forEach((c,i)=>{t[i]+=c;});}
 const n=t.reduce((a,b)=>a+b,0);if(!n)return "";const i=t.indexOf(Math.max(...t));return "Wait: "+WHY[3].o[i].toLowerCase()+" (players)";};
CRV.cardChips=function(x,r){const c=[];if(CRV.trendKeys.has(x.it.key))c.push({t:"🔥 Trending nearby",on:true});if(r.isNew)c.push({t:"New spot",on:true});
 const w=CRV.waitFor(x.it.r);if(w)c.push(w);if(r.rt)c.push("★ "+r.rt.toFixed(1)+" on Google Maps");return c;};

/* ---------- trending + home extras ---------- */
CRV.loadTrending=async function(){const a=CRV.area&&CRV.area.label!=="you"?CRV.area:(CRV.area||CRV.lastArea);if(!a||CRV.mode==="demo"||!CRV.user)return;
 const r=await CRV.api("/api/trending?lat="+a.lat.toFixed(4)+"&lng="+a.lng.toFixed(4));
 if(r.ok){CRV.trend=r.j.items||[];CRV.trendKeys=new Set(CRV.trend.map(x=>x.k));const el=document.getElementById("trend");if(el)el.outerHTML=CRV.trendHtml();}};
CRV.trendHtml=function(){const a=CRV.area||CRV.lastArea;if(!CRV.trend.length||!a)return '<div id="trend"></div>';
 return '<div id="trend" class="trend"><p class="qt sm">🔥 Trending near '+esc(a.label==="you"?"you":a.label)+'</p><ol>'+CRV.trend.slice(0,5).map(x=>'<li><b>'+esc(x.name)+'</b>'+(x.rest?' · '+esc(x.rest):'')+' <small>'+x.count+' player'+(x.count>1?'s':'')+' loved it lately</small></li>').join('')+'</ol></div>';};
CRV.homeExtras=function(){const left=CRV.remaining;
 return CRV.trendHtml()+'<p class="note who">'+(CRV.user?'Signed in'+(CRV.user.email&&CRV.user.email!=="google-preview"?' as '+esc(CRV.user.email):'')+' · ':'')+(left!=null?'<b>'+left+'</b> free pick'+(left===1?'':'s')+' left today · ':'')+'<button class="link" id="sout" type="button">Sign out</button></p>';};
CRV.afterHome=function(){const u=document.getElementById("useme");if(u)u.addEventListener("click",()=>setLoc("__me"));
 const s=document.getElementById("sout");if(s)s.addEventListener("click",()=>CRV.signOut());if(!CRV.trend.length)CRV.loadTrending();};
CRV.statusLine=()=>CRV.area?"Ready: "+CRV.area.n+" places near "+(CRV.area.label==="you"?"you":CRV.area.label)+" with menus online.":"";

/* ---------- preview mode (no server): two real areas built in ---------- */
CRV.demoLeft=()=>Math.max(0,5-(+LS.get("cravings-demo-picks-"+today())||0));
CRV.demoArea=function(v){const s=v.toLowerCase();for(const a of CRV.demo.areas)if(new RegExp(a.match,"i").test(s))return {label:a.label,lat:a.lat,lng:a.lng};
 return {error:"This preview has "+CRV.demo.areas.map(a=>a.label).join(" and ")+" built in. The real app works in any town."};};
CRV.demoNear=function(p){let best=null,bd=1e9;for(const a of CRV.demo.areas){const d=hav(p.lat,p.lng,a.lat,a.lng);if(d<bd){bd=d;best=a;}}
 return bd<30?{label:best.label,lat:best.lat,lng:best.lng}:{error:"You’re outside this preview’s areas ("+CRV.demo.areas.map(a=>a.label).join(" and ")+"). Type one of them to try it."};};
CRV.demoNearby=function(a){const d=CRV.demo.areas.find(x=>x.label===a.label)||CRV.demo.areas[0];return {status:"ready",progress:{},places:d.places,dishes:d.dishes,remaining:CRV.demoLeft()};};
CRV.demoDetails=function(ids){const k="cravings-demo-game",g=LS.get(k);
 if(g!==CRV.game){if(CRV.demoLeft()<=0)return {error:"You’ve used your 5 free picks today. Come back tomorrow!",status:429};LS.set(k,CRV.game);LS.set("cravings-demo-picks-"+today(),String((+LS.get("cravings-demo-picks-"+today())||0)+1));}
 const out={};for(const id of ids){const d=CRV.demo.details[id];if(d)out[id]=d;}CRV.remaining=CRV.demoLeft();return {places:out,remaining:CRV.remaining};};
