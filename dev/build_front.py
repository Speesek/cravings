# Builds public/index.html (real site) and preview.html (phone preview with two built-in areas)
# from the polished "What am I craving?" app.  Usage: python3 dev/build_front.py
import re, json, subprocess, sys
SRC = '/home/claude/craving/modern_pub.html'
s = open(SRC).read()
client = open('/home/claude/cravings/dev/client.js').read()

def rep(old, new, count=1, regex=False):
    global s
    if regex:
        n = len(re.findall(old, s, flags=re.S))
        assert n == count, (n, count, old[:80])
        s = re.sub(old, lambda m: new, s, flags=re.S)
    else:
        n = s.count(old)
        assert n == count, (n, count, old[:90])
        s = s.replace(old, new)

# ---- brand ----
rep('<title>What Am I Craving?</title>', '<title>Cravings</title><meta name="description" content="Hungry but can’t decide? Answer a few fun questions and Cravings finds the exact dish you’re craving from everything nearby."><meta name="theme-color" content="#7b52cf"><link rel="manifest" href="/manifest.webmanifest">')
rep('<h1 class="logo">What am I craving?</h1>', '<h1 class="logo">Cravings</h1>')
rep('<p>Hungry but can’t decide? Answer a few quick, fun questions and I’ll find the dish you’re craving. Just you, or with your favorite person.</p>',
    '<p>Hungry but can’t decide? Answer a few fun questions and I’ll find the exact dish you’re craving from everything nearby. Just you, or with your favorite person.</p>')
rep(r'<p class="foot">.*?</p>', '<p class="foot">Cravings looks at every restaurant and coffee shop near you. Dish lists come from each place’s own online menu, and player ratings are about the food, not the restaurant. Hours, addresses and Google ratings come from Google Maps when you pick. Confirm hours before you go. <a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a></p>', regex=True)

# ---- data: keep only the make-at-home and store snack rows; everything else loads per area ----
a = s.index('const R={\n'); b = s.index('\n};\n', a)
keep = [l.rstrip(',') for l in s[a+10:b].split('\n') if l.startswith('home:') or l.startswith('store:')]
assert len(keep) == 2
s = s[:a] + 'const R={\n' + ',\n'.join(keep) + s[b:]
a = s.index('const I=[\n'); b = s.index('\n];', a)
rows = [l.rstrip(',') for l in s[a+10:b].split('\n') if l.startswith('["home"') or l.startswith('["store"')]
assert len(rows) == 34, len(rows)
s = s[:a] + 'const I=[\n' + ',\n'.join(rows) + s[b:]

# ---- dishes rebuild whenever a new area loads ----
m = re.search(r'const ITEMS=(I\.map\(.*?\}\);)\n', s, flags=re.S); assert m
mapexpr = m.group(1)
s = s.replace(m.group(0), 'let ITEMS=' + mapexpr + '\n', 1)
rep('const IBY={};ITEMS.forEach(it=>{IBY[it.id]=it;});', 'let IBY={};ITEMS.forEach(it=>{IBY[it.id]=it;});')
rep('ITEMS.forEach(it=>{it.key="B:"+it.r+":"+slug(it.n);META[it.key]={n:it.n,rest:R[it.r].n,tags:[...it.T].filter(t=>LEARN.has(t)),f:it.f,loc:"Dunn, NC"};});',
    'function metaItems(){ITEMS.forEach(it=>{it.key="B:"+it.r+":"+slug(it.n);META[it.key]={n:it.n,rest:R[it.r].gnOnly?"":R[it.r].n,tags:[...it.T].filter(t=>LEARN.has(t)),f:it.f,loc:META_LOC};});}let META_LOC="";metaItems();\n'
    'function rebuildItems(){ITEMS=' + mapexpr[:-1] + ';IBY={};ITEMS.forEach(it=>{IBY[it.id]=it;});metaItems();}')

# ---- hours are unknown until the final pick ----
rep('function openStatus(r){if(r.kind)', 'function openStatus(r){if(!r.kind&&!r.h)return {open:true,txt:r.hyd?"Hours not listed":"Hours checked when you pick"};if(r.kind)')
rep('const r=R[it.r];let ex=false', 'const r=R[it.r];let ex=!!r.closedPerm')

# ---- where you are ----
rep(r'function setLoc\(v,then\)\{.*?\(then\|\|\(who\(\)==="duo"\?startDuo:startQuiz\)\)\(\);\}',
    'function setLoc(v,then){v=String(v||"").trim().slice(0,120);const fn=then||CRV.pendingFn||(who()==="duo"?startDuo:startQuiz);if(!v){if(CRV.area){CRV.pendingFn=null;fn();}else renderLocation(\'<p class="status">Type your town, or tap Use my location.</p>\');return;}CRV.pendingFn=null;CRV.goTo(v,fn);}', regex=True)
rep('{l:"Dine in, close by",d:"5 minutes or less",w:{},x:{mode:"dine",maxMi:2.2}},{l:"Takeout, up to 10 minutes",w:{},x:{mode:"take",maxMi:4.5}},{l:"I\'ll drive up to 20 minutes",w:{},x:{maxMi:11}}',
    '{l:"Dine in, close by",d:"About 10 minutes or less",w:{},x:{mode:"dine",maxMi:3.5}},{l:"Takeout, up to 20 minutes",w:{},x:{mode:"take",maxMi:8}},{l:"I\'ll drive up to 30 minutes",w:{},x:{maxMi:14}}')
rep('lv=[2.2,4.5,11],m=gx.maxMi||11,', 'lv=[3.5,8,14],m=gx.maxMi||14,')
rep('if(x.mode==="deliv"&&!kd)adj+=r.del?.02:-.08;', 'if(x.mode==="deliv"&&!kd)adj+=r.del?.02:0;')
rep('"Distances from downtown Dunn."', '"Distances from "+(CRV.area&&CRV.area.label!=="you"?CRV.area.label:"you")+"."')

# ---- food kinds and quick searches for anywhere ----
rep('{l:"Mexican & Latin",d:"Tacos, burritos, pupusas",', '{l:"Mexican & Latin",d:"Tacos, burritos, arepas",')
rep('{l:"Southern home cooking",d:"Pork chops, chicken & pastry",f:["southern"],w:{}}', '{l:"Southern & soul food",d:"Fried chicken, gumbo, mac & cheese",f:["southern"],w:{}}')
rep('{l:"Asian & hibachi",f:["asian"],w:{}}', '{l:"Asian, sushi & Thai",f:["asian"],w:{}},{l:"Italian & European",d:"Pasta, parm, schnitzel, pierogi",f:["italian","european"],w:{}}')
rep('const ICON={snack:"pack",pot:"pot",', 'const ICON={italian:"pot",european:"pot",snack:"pack",pot:"pot",')
rep('const FAMNAME={', 'const FAMNAME={italian:"Italian food",european:"European comfort food",')
rep('const QUICK=["Tacos","Burgers","Pizza","Wings","BBQ","Seafood","Hibachi","Dessert"];', 'const QUICK=["Coffee","Pizza","Tacos","Burgers","Wings","Sushi","Breakfast","Dessert"];')

# ---- result cards: live Google details, trending, new, wait times ----
rep('const r=R[x.it.r],min=Math.round(x.it.mi/30*60+2),q=encodeURIComponent(r.n+", "+r.a+", NC");', 'const r=R[x.it.r],min=Math.round(x.it.mi/30*60+2),q=encodeURIComponent((r.gn||r.n)+(r.a?", "+r.a:""));')
rep('const chips=["$".repeat(r.p)+" "+["inexpensive","moderate","pricey"][r.p-1],x.it.mi+" mi · ~"+min+" min drive",{t:x.st.txt,on:x.st.open}];',
    'const chips=[r.p?"$".repeat(r.p)+" "+["inexpensive","moderate","pricey"][r.p-1]:"Price level not listed",(r.hyd&&r.lat?"":"~")+x.it.mi+" mi · ~"+min+" min drive",{t:x.st.txt,on:x.st.open},...CRV.cardChips(x,r)];')
rep('if(r.ord)links.push({l:"Order online",u:r.ord});', 'if(r.ord)links.push({l:"Order online",u:r.ord});if(r.web)links.push({l:"Menu & website",u:r.web});')
rep('return {key:x.it.key,buzz:x.it.say,bl:"Google reviewers say",name:x.it.n,rest:r.n,', 'return {key:x.it.key,buzz:x.it.say,bl:"Google reviewers say",name:x.it.n,rest:(r.gn&&!r.gnOnly&&r.gn!==r.n?r.n+" ("+r.gn+")":r.n),')
rep('"item price isn\'t posted online; "+"$".repeat(r.p)+" is Google\'s price level"', '"check the menu link for prices"+(r.p?"; "+"$".repeat(r.p)+" is Google Maps\' price level":"")')
rep('MEM.taste.pending={k:w.key,n:w.name,rest:w.rest,', 'MEM.taste.pending={k:w.key,n:w.name,rest:(m.rest!==undefined?m.rest:w.rest),')

# ---- final picks: check live hours first (counts as one free pick) ----
rep('function showThinking(){RES="dunn";showResults();}', 'async function showThinking(){RES="dunn";if(!(await CRV.hydrateSolo()))return;showResults();}')
rep('function duoFinish(){const C=COUPLE;ANS=C.SH;ORDER=[];DUELS=[];TXT={};\n if(MODE==="dunn"||goHome()||snackSrc()==="store")duoSpots();',
    'function duoFinish(){const C=COUPLE;ANS=C.SH;ORDER=[];DUELS=[];TXT={};\n if(MODE==="dunn"||goHome()||snackSrc()==="store")CRV.hydrateDuo(duoSpots);')
rep('function startQuiz(){if(!MEM.ready){whenReady(startQuiz);return;}', 'function startQuiz(){if(!MEM.ready){whenReady(startQuiz);return;}if(CRV.blockStart(startQuiz))return;')
rep('function startDuo(){if(!MEM.ready){whenReady(startDuo);return;}', 'function startDuo(){if(!MEM.ready){whenReady(startDuo);return;}if(CRV.blockStart(startDuo))return;')
rep('function surprise(){if(!MEM.ready){whenReady(surprise);return;}', 'function surprise(){if(!MEM.ready){whenReady(surprise);return;}if(CRV.blockStart(surprise))return;')

# ---- ratings: add "How long was the wait?" and a timestamp for trending ----
rep('{t:"Was it worth it?",o:["Big portion, great value","Fair for the price","Small for the price","Not worth the money"],p:["big portion, great value","fair for the price","small for the price","not worth the money"],learn:[{filling:.3},{},{},{}]}];',
    '{t:"Was it worth it?",o:["Big portion, great value","Fair for the price","Small for the price","Not worth the money"],p:["big portion, great value","fair for the price","small for the price","not worth the money"],learn:[{filling:.3},{},{},{}]},\n {t:"How long was the wait?",o:["No wait","About 5 minutes","10 to 15 minutes","20 minutes or more"],p:["no wait","about a 5 minute wait","a 10 to 15 minute wait","a 20+ minute wait"],learn:[{},{},{},{}]}];')
rep("[0,1,2,3,4].map(i=>'<i class=\"'+(i<st?'on':i===st?'cur':'')+'\"></i>')", "[0,1,2,3,4,5].map(i=>'<i class=\"'+(i<st?'on':i===st?'cur':'')+'\"></i>')")
rep('else if(st<=3){const q=WHY[st-1],cur=RF.w[st-1];body=host(st===1?"Nice! Now tell me why, in three quick taps.":st===2?"Got it. Next one.":"Last one!")',
    'else if(st<=WHY.length){const q=WHY[st-1],cur=RF.w[st-1];body=host(st===1?"Nice! Now tell me why, in four quick taps.":st===2?"Got it. Next one.":st===3?"Almost done.":"Last one! This helps people plan.")')
rep('else if(st>=1&&st<=3&&/^[a-e]$/.test(k))', 'else if(st>=1&&st<=WHY.length&&/^[a-e]$/.test(k))')
rep('[-1,-1,-1]', '[-1,-1,-1,-1]', count=4)
rep('pe.w.slice(0,3)', 'pe.w.slice(0,4)')
rep('extra.w.slice(0,3)', 'extra.w.slice(0,4)')
rep('x.w.slice(0,3)', 'x.w.slice(0,4)')
rep('MEM.votes[k]={r,n:String(m.n).slice(0,80),rest:String(m.rest).slice(0,80),f:m.f||"",loc:String(m.loc||"").slice(0,60),w};', 'MEM.votes[k]={r,n:String(m.n).slice(0,80),rest:String(m.rest).slice(0,80),f:m.f||"",loc:String(m.loc||"").slice(0,60),w,at:Date.now()};')
rep('why:[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0]]};c[k].sum+=n;c[k].n++;\n    if(Array.isArray(v.w))v.w.slice(0,3)', 'why:[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0],[0,0,0,0]]};c[k].sum+=n;c[k].n++;\n    if(Array.isArray(v.w))v.w.slice(0,4)')
rep(' if(db){try{db.collection("votes")', ' if(db&&db.communityAgg){db.communityAgg(c=>{MEM.comm=c;refreshComm();});}\n else if(db){try{db.collection("votes")')
rep(' if(db){try{db.collection("photos")', ' if(db&&!db.noPhotos){try{db.collection("photos")')

# ---- search and home screen ----
rep('if(MODE==="dunn"){const rows=dunnBoard(q).map(boardRowDunn);renderBoard(rows,"Best "+q+" in Dunn","Ranked by players\' ratings of each dish, what Google reviewers say about that dish, and your taste. We rate the food, not the restaurant.");}',
    'if(!CRV.area){CRV.pendingFn=()=>doSearch(q);renderLocation(\'<p class="status">First, tell me where you are.</p>\');return;}\n if(MODE==="dunn"){const rows=dunnBoard(q).map(boardRowDunn);renderBoard(rows,"Best "+q+" near "+(CRV.area.label==="you"?"you":CRV.area.label),"Ranked by players\' ratings of each dish and your taste. We rate the food, not the restaurant.");}')
rep('required maxlength="120" autocomplete="off" placeholder="e.g. Raleigh, NC or 27601"', 'maxlength="120" autocomplete="off" placeholder="e.g. Dunn, NC or 28334"')
rep("""'<div class="pills"><button class="pill" type="button" data-loc="Dunn, NC">Dunn, NC</button>'+(last&&!/^dunn, nc$/i.test(last)?'<button class="pill" type="button" data-loc="'+esc(last)+'">'+esc(last)+'</button>':'')+'</div>'""",
    """'<div class="pills"><button class="pill" type="button" id="useme">📍 Use my location</button>'+(last?'<button class="pill" type="button" data-loc="'+esc(last)+'">'+esc(last)+'</button>':'')+'</div>'""")
rep(r'<p class="hint">Search a food\..*?</p>', '<p class="hint">Search a food. I’ll rank every matching dish nearby using player ratings and your taste.</p>', regex=True)
rep(r'<p class="note">How it works:.*?</p>', '<p class="note">How it works: a few gut questions and dish picks (about a minute), then I reveal your craving from every restaurant and coffee shop near you. Flip to “Me + my person” and you both answer, then I find one spot with a dish for each of you.</p>\'+CRV.homeExtras()+\'', regex=True)
rep('function renderLocation(msg){', 'function renderLocation(msg){if(CRV.needSignIn()){CRV.signInScreen();return;}renderLocation0(msg);CRV.afterHome();}\nfunction renderLocation0(msg){')
i0 = s.index('function statusText(){'); j0 = s.index('\nfunction ', i0 + 5)
s = s[:i0] + 'function statusText(){return CRV.statusLine();}' + s[j0:]
rep("Checking '+ITEMS.length+' real dishes in and around Dunn against your answers.", "Checking '+ITEMS.length+' real dishes nearby against your answers.")

# ---- client module + boot ----
rep('/* ---------- boot ---------- */', client + '\n/* ---------- boot ---------- */')
rep(r'\(async\(\)=>\{\n try\{if\(window\.claude&&typeof window\.claude\.use==="function"\)\{const r=await Promise\.all\(\[window\.claude\.use\("sample"\).*?\}\)\(\);\nrenderLocation\(\);\ninitMemory\(\);',
    'READY=true;\nCRV.boot().then(()=>{renderLocation();initMemory();}).catch(()=>{});', regex=True)
# small styles for the new bits
rep('</style>', '.trend{margin:14px 0;padding:12px 14px;border-radius:16px;background:var(--clay-t)}.trend ol{margin:6px 0 0;padding-left:20px}.trend li{margin:4px 0}.trend small{color:var(--mute)}.note.who{margin-top:10px}.foot a{color:inherit}</style>')

rep("Search Dunn dishes, or add any dish from anywhere in the US.", "Search dishes near you, or add any dish you’ve had.")
rep(':"In Dunn, NC")', ':"Near "+(CRV.area&&CRV.area.label!=="you"?CRV.area.label:"you"))')
left = [m.start() for m in re.finditer(r'Dunn', s)]
print('remaining Dunn mentions:', len(left))
for i in left[:12]: print('   ', s[max(0, i-60):i+40].replace('\n', ' '))
open('/home/claude/cravings/public/index.html', 'w').write(s)

# ---- preview: add the two built-in areas from the earlier apps ----
def extract(path):
    h = open(path).read()
    js = h[h.index('const R={'):h.index('\n];', h.index('const I=['))+3]
    code = js + '\nconsole.log(JSON.stringify({R,I}));'
    out = subprocess.run(['node', '-e', code], capture_output=True, text=True, check=True).stdout
    return json.loads(out)
areas = []
for path, label, lat, lng, match in [('/home/claude/craving/longneck_pub.html', 'Long Neck, DE', 38.6207, -75.1514, 'long ?neck|millsboro|rehoboth|lewes|dewey|georgetown|milton|bethany|ocean view|dagsboro|delaware|\\bde\\b|199[0-9][0-9]'),
                                       ('/home/claude/craving/modern_pub.html', 'Dunn, NC', 35.3069, -78.6089, 'dunn|erwin|coats|angier|lillington|benson|\\bnc\\b|north carolina|283[0-9][0-9]|275[0-9][0-9]')]:
    d = extract(path); places = {}; details = {}
    for rid, r in d['R'].items():
        if r.get('kind'): continue
        places[rid] = {'n': r['n'], 'lat': r['lat'], 'lng': r['lng'], 'p': r.get('p', 0), 'f': '', 'gp': r.get('pid', '')}
        details[rid] = {'gn': r['n'], 'a': r['a'] + (', DE' if 'DE' in label else ', NC'), 'h': r['h'], 'p': r.get('p', 0), 'rt': r.get('rt', 0), 'ph': r.get('ph', ''), 'web': r.get('ord', ''), 'lat': r['lat'], 'lng': r['lng']}
    dishes = [x for x in d['I'] if x[0] in places]
    areas.append({'label': label, 'lat': lat, 'lng': lng, 'match': match, 'places': places, 'dishes': dishes, 'det': details})
demo = {'areas': [{k: v for k, v in a.items() if k != 'det'} for a in areas], 'details': {k: v for a in areas for k, v in a['det'].items()}}
pv = s.replace('<script>\n{', '<script>window.CRAVINGS_DEMO=' + json.dumps(demo, separators=(',', ':')) + ';</script>\n<script>\n{', 1)
pv = pv.replace('<a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a>', 'Preview: Dunn, NC and Long Neck, DE are built in; the real app works in any town.')
open('/home/claude/cravings/dev/preview.html', 'w').write(pv)
print('built', len(s), 'preview', len(pv), 'areas', [(a['label'], len(a['places']), len(a['dishes'])) for a in areas])
