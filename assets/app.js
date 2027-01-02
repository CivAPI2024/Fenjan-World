/* Fenjan World — preview build, shared behaviour.
   Reads the same published CSV as the live site, with the same parser. */

const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQBgluOmVFwE7Qlfn6FsM8Ztusuifr41fRccscoH0CFmyDtU899A--DfH8SiNsStsA-fC2Mss-QEiwV/pub?output=csv";

const SECTION_OF = {
  "coffee":"coffee","tea":"tea","matcha":"tea","machines":"machines","brewers":"machines",
  "brewing gear":"machines","drinkware":"cups","accessories":"cups","syrups & flavors":"coffee"
};

const SECTIONS = {
  coffee:   {label:"Coffee",        blurb:"Beans, ground coffee, capsules and syrups from roasters around the world."},
  tea:      {label:"Tea & matcha",  blurb:"Loose leaf, bags, matcha and hojicha, chosen for the cup rather than the shelf."},
  machines: {label:"Machines",      blurb:"Espresso machines, brewers, grinders and kettles, from stovetop to bean-to-cup."},
  cups:     {label:"Cups & tools",  blurb:"Cups, mugs, glasses, teapots, scales and the small tools that make a difference."},
  brewers:  {label:"Brewers",       blurb:"Pour-over gear, kettles, French presses, moka pots and the filters that go with them."},
  gifts:    {label:"Gifts",         blurb:"Presents for someone who cares how their coffee and tea tastes."}
};

/* ---------- data ---------- */
function parseCsv(text){
  const rows=[];let row=[],field="",inQ=false;
  const t=text.replace(/\r\n/g,"\n").replace(/\r/g,"\n");
  for(let i=0;i<t.length;i++){
    const c=t[i];
    if(inQ){
      if(c==='"'){ if(t[i+1]==='"'){field+='"';i++;} else inQ=false; }
      else field+=c;
    }else{
      if(c==='"')inQ=true;
      else if(c===','){row.push(field);field="";}
      else if(c==='\n'){row.push(field);rows.push(row);row=[];field="";}
      else field+=c;
    }
  }
  if(field.length||row.length){row.push(field);rows.push(row);}
  return rows.filter(r=>r.some(v=>v.trim()!==""));
}

const SELLER_NAMES = {
  "madeinliban.com":"Made in Liban","najjareshop.com":"Najjar Shop","coffeesouks.com":"Coffee Souks",
  "abedtahan.com":"Abed Tahan","zarahome.com":"Zara Home","hermes.com":"Hermès","www2.hm.com":"H&M",
  "hm.com":"H&M","arabica.ae":"Arabica","illy.com":"Illy","lavazza.com":"Lavazza","instagram.com":"Instagram",
  "google.com":"Google listing","amazon.com":"Amazon","amazon.ae":"Amazon","noon.com":"Noon",
  "lamarzocco.com":"La Marzocco","home.lamarzoccousa.com":"La Marzocco","bialetti.com":"Bialetti",
  "bodum.com":"Bodum","loveramics.com":"Loveramics","fellowproducts.com":"Fellow","stagg.com":"Fellow",
  "delonghi.com":"De'Longhi","breville.com":"Breville","sageappliances.com":"Sage","jura.com":"Jura",
  "gaggia.com":"Gaggia","profitec.com":"Profitec","nuovasimonelli.it":"Nuova Simonelli","hario.com":"Hario",
  "kitchenaid.com":"KitchenAid","twinings.com":"Twinings","lipton.com":"Lipton","tazo.com":"Tazo",
  "yogitea.com":"Yogi Tea","teapigs.com":"Teapigs","fortnumandmason.com":"Fortnum & Mason",
  "villeroy-boch.com":"Villeroy & Boch","gucci.com":"Gucci","kinto.co.jp":"Kinto","baratza.com":"Baratza"
};

function sellerOf(url,brand){
  try{
    const h=new URL(url).hostname.replace(/^www\d?\./,"").toLowerCase();
    if(SELLER_NAMES[h])return {name:SELLER_NAMES[h],host:h};
    // brand first: if the brand name appears in the host, the seller is the brand
    const key=String(brand||"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const hostKey=h.replace(/[^a-z0-9]/g,"");
    if(key.length>3&&hostKey.includes(key))return {name:brand,host:h};
    // otherwise the label before the TLD, never a "by." / "shop." style prefix
    const labels=h.split(".");
    const core=labels.length>2?labels[labels.length-2]:labels[0];
    const name=core.replace(/-/g," ").replace(/\b\w/g,c=>c.toUpperCase());
    return {name,host:h};
  }catch(e){return {name:"the seller",host:""};}
}

const SIGNUP_ENDPOINT="https://formspree.io/f/mjyrzndw";

const CURRENCY = [
  [/HKD/i,"HKD"],[/\bUSD\b/i,"USD"],[/\bEUR\b/i,"EUR"],[/\bGBP\b/i,"GBP"],[/\bAED\b/i,"AED"],
  [/kr\b/i,"kr"],[/£/,"£"],[/€/,"€"],[/\$/,"$"]
];

function parsePrice(raw){
  const t=(raw||"").trim();
  if(!t||/^(check source|reference only|—|-|n\/a)$/i.test(t))return null;
  let cur="";
  for(const [re,code] of CURRENCY){ if(re.test(t)){cur=code;break;} }
  const nums=(t.match(/\d[\d.,]*/g)||[]).map(s=>parseFloat(s.replace(/,/g,""))).filter(n=>!isNaN(n));
  if(!nums.length)return {raw:t,cur,value:null,low:null,high:null};
  const value=nums.length===1?nums[0]:null;
  return {raw:t,cur,value,low:Math.min(...nums),high:Math.max(...nums)};
}

function parseMoney(v,cur){
  const t=(v||"").trim();
  if(!t)return null;
  const nums=(t.match(/\d[\d.,]*/g)||[]).map(s=>parseFloat(s.replace(/,/g,""))).filter(n=>!isNaN(n));
  if(!nums.length)return null;
  const value=nums[0];
  const code=((cur||"").trim().toUpperCase()||(t.match(/[A-Z]{3}/)||[""])[0]);
  const fmt=Number.isInteger(value)?String(value):value.toFixed(2);
  return {value,cur:code,raw:code?`${code} ${fmt}`:fmt,low:value,high:value};
}

function parseSize(name){
  const m=(name||"").match(/(\d+(?:[.,]\d+)?)\s?(kg|g|ml|l|cl|oz|lb)\b/i);
  if(!m)return null;
  const n=parseFloat(m[1].replace(",","."));
  const unit=m[2].toLowerCase();
  let grams=null;
  if(unit==="g")grams=n;
  else if(unit==="kg")grams=n*1000;
  else if(unit==="oz")grams=n*28.3495;
  else if(unit==="lb")grams=n*453.592;
  return {text:m[0].replace(/\s+/," "),grams};
}

function slug(s){
  return (s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,80);
}

function fromJson(r){
  /* products.json carries one short-key object per row; map it back to the
     column names toItem already reads, so there is one item shape in the app. */
  return {
    "Item Name":r.n||"", "Brand":r.b||"", "Category":r.c||"", "Subcategory":r.s||"",
    "Image URL":r.i||"", "Seller Link":r.l||"", "Original Website URL":r.u||"",
    "Seller Name":r.sn||"", "Seller Price":r.p||"", "Currency":r.pc||"",
    "Stock Status":r.st||"", "Date Checked":r.ch||"", "Last Updated":r.ch||"",
    "Brew Compatibility":r.br||"", "Brand Logo":r.bl||"", "Published":"yes"
  };
}

function subLabel(sub, cat){
  /* a row whose subcategory repeats its own section reads badly as a heading */
  if(!sub) return "";
  if(sub.toLowerCase()===cat.toLowerCase()) return "Other " + cat.toLowerCase();
  return sub;
}

function toItem(r){
  const col=k=>(r[k]||"").trim();
  const name=(r["Item Name"]||"").trim();
  const brand=(r["Brand"]||"").trim();
  const cat=(r["Category"]||"").trim();
  const sec=SECTION_OF[cat.toLowerCase()]||"cups";
  const url=col("Original Website URL");
  const refPrice=parsePrice(r["Reference Price"]);
  // new sheet columns: read them when present, fall back exactly as before when not
  const money=parseMoney(col("Seller Price"),col("Currency"));
  // a zero is not a price: treat it as unpublished rather than showing "GBP 0"
  const okP=v=>v&&v.value!=null&&v.value>0?v:null;
  const price=okP(money)||okP(refPrice);
  const sellerLink=col("Seller Link");
  const link=/^https?:\/\//i.test(sellerLink)?sellerLink:url;
  const seller=sellerOf(link||url,brand);
  const sellerNameCol=col("Seller Name");
  const size=parseSize(name);
  const stock=(r["Stock Status"]||"").trim();
  const checked=col("Date Checked");
  const updated=/^\d{4}-\d{2}-\d{2}$/.test(checked)?checked:col("Last Updated");
  const pub=col("Published").toLowerCase();
  return {
    id:slug(brand+"-"+name),
    name, brand, cat,
    sub:subLabel((r["Subcategory"]||"").trim(), (r["Category"]||"").trim()),
    desc:(r["Suitable Description"]||"").trim(),
    img:(r["Image URL"]||"").trim(),
    brandLogo:(r["Brand Logo"]||"").trim(),
    url, link, seller:sellerNameCol||seller.name, host:seller.host,
    hidden:/^(no|n|false|0|draft|hide|hidden)$/.test(pub),
    price, size,
    out:/out of stock/i.test(stock),
    inStock:/^in stock$/i.test(stock),
    updated,
    brew:(r["Brew Compatibility"]||"").split("/").map(s=>s.trim()).filter(Boolean),
    sec
  };
}

function fmtDate(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return "";
  const d=new Date(iso+"T12:00:00");
  return d.toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"});
}

const FW = {
  items:[], byId:new Map(), brands:new Map(), ready:null,
  async load(){
    if(this.ready)return this.ready;
    this.ready=(async()=>{
      /* The catalogue is served from the site's own products.json, written by the
         same Action that writes the pages. The sheet stays as a fallback only. */
      let items=[];
      this.source="sheet";
      try{
        const jr=await fetch("/products.json",{cache:"no-store"});
        if(jr.ok){
          const jd=await jr.json();
          if(jd&&jd.rows&&jd.rows.length){
            items=jd.rows.map(function(r){return toItem(fromJson(r));});
            this.source="static";
            this.generated=jd.generated||null;
          }
        }
      }catch(e){}
      if(!items.length){
        const res=await fetch(CSV_URL,{cache:"no-store"});
        if(!res.ok)throw new Error("sheet "+res.status);
        const rows=parseCsv(await res.text());
        if(!rows.length)throw new Error("empty sheet");
        const head=rows[0].map(h=>h.trim());
        for(let i=1;i<rows.length;i++){
          const o={};head.forEach((h,j)=>o[h]=rows[i][j]||"");
          if(!o["Item Name"])continue;
          items.push(toItem(o));
        }
      }
      this.items=items.filter(i=>!i.hidden);
      const tally={};
      this.items.forEach(i=>{if(i.updated)tally[i.updated]=(tally[i.updated]||0)+1;});
      let bulk=null,best=0;
      Object.entries(tally).forEach(([d,n])=>{if(n>best){best=n;bulk=d;}});
      this.bulkDate=(bulk&&best>this.items.length*0.6)?bulk:null;
      /* rates: EUR-based, refreshed daily from the ECB by a GitHub Action.
         A currency with no rate stays null, so nothing is compared by accident. */
      try{
        const rr=await fetch("/rates.json",{cache:"no-store"});
        if(rr.ok){
          const rd=await rr.json();
          this.rates=rd.rates||{};
          this.ratesDate=rd.date||null;
          this.ratesBase=rd.base||"EUR";
        }
      }catch(e){ this.rates=null; }
      const rateOf=cur=>{
        if(!this.rates)return null;
        if(cur===this.ratesBase)return 1;
        const r=this.rates[cur];
        return (typeof r==="number"&&r>0)?r:null;
      };
      this.items.forEach(i=>{
        const p=i.price;
        const r=p&&p.value!=null?rateOf(p.cur):null;
        i.eur=(r!=null)?p.value/r:null;
      });
      this.byId=new Map(this.items.map(i=>[i.id,i]));
      const bm=new Map(), bl=new Map();
      this.items.forEach(i=>{ if(!i.brand)return; if(!bm.has(i.brand))bm.set(i.brand,[]); bm.get(i.brand).push(i);
        if(i.brandLogo&&!bl.has(i.brand))bl.set(i.brand,i.brandLogo); });
      this.brands=bm; this.brandLogo=bl;
      return this.items;
    })();
    return this.ready;
  }
};

/* ---------- saved ---------- */
const SAVED_KEY="fenjan:saved";
function savedIds(){
  try{return JSON.parse(localStorage.getItem(SAVED_KEY)||"[]");}catch(e){return [];}
}
function isSaved(id){return savedIds().includes(id);}
function toggleSaved(id){
  const s=savedIds();
  const i=s.indexOf(id);
  if(i>=0)s.splice(i,1); else s.push(id);
  try{localStorage.setItem(SAVED_KEY,JSON.stringify(s));}catch(e){}
  paintSavedCount();
  return i<0;
}
function paintSavedCount(){
  const n=savedIds().length;
  document.querySelectorAll("[data-saved-count]").forEach(el=>{el.textContent=n?`(${n})`:"";});
}

/* ---------- markup helpers ---------- */
function esc(s){
  return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}


/* price display: one currency on the site, the euro. A row the rates file
   cannot convert shows "Price at the seller" rather than a foreign figure.
   Sorting and bands run on the same converted value (i.eur). */
function eurText(v){
  if(v==null||isNaN(v))return "";
  return "€"+Number(v).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
}
function priceBlock(i){
  const p=i.price;
  if(!p||p.value==null||i.eur==null)return `<span class="price price--none">Price at the seller</span>`;
  return `<span class="price">${eurText(i.eur)}</span>`;
}

function countLabel(n){
  // Catalogue totals only: the catalogue moves every day, so a rounded total stays
  // true where an exact one goes stale. A count of filtered results is about what is
  // in front of the reader, so that one is always exact.
  return n>=1000 ? (Math.floor(n/1000)*1000).toLocaleString("en-US")+"+" : String(n);
}

function cardHTML(i){
  const saved=isSaved(i.id);
  const priceLine=priceBlock(i);
  const ph=`<span class="ph">${esc(i.brand||"Fenjan")}</span>`;
  const img=i.img
    ? `<img src="${esc(i.img)}" alt="${esc(i.name)}" loading="lazy" decoding="async" width="600" height="600" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:this.dataset.brand||this.alt}))" data-brand="${esc(i.brand||"Fenjan")}">`
    : ph;
  return `<article class="card">
  <a class="hit" href="/${i.sec}/${i.id}/" aria-label="${esc(i.name)}${i.brand?" by "+esc(i.brand):""}"></a>
  <div class="media">${img}${i.out?'<span class="flag flag--mute">Sold out</span>':(!i.link?'<span class="flag flag--soft">No seller link</span>':"")}
    <button class="save" type="button" data-save="${esc(i.id)}" aria-pressed="${saved}" aria-label="Save ${esc(i.name)}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.35-7-9.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7 3.7C19 15.65 12 20 12 20z"/></svg>
    </button>
  </div>
  <div class="body">
    <div class="brow"><span class="brand">${esc(i.brand)}</span><span class="sub">${esc(i.sub)}</span></div>
    <h3>${esc(i.name)}</h3>
    ${i.size?`<span class="size">${esc(i.size.text)}</span>`:""}
    <div class="foot">${priceLine}<span class="go">View</span></div>
  </div>
</article>`;
}

function skeletonGrid(n){
  let out="";
  for(let k=0;k<n;k++)out+=`<div class="skel"><div class="b m"></div><div class="b l s"></div><div class="b l m2"></div><div class="b l s"></div></div>`;
  return out;
}

function emptyState({title,body,links=[],cta=null}){
  return `<div class="state">
    <h2>${esc(title)}</h2>
    <p>${esc(body)}</p>
    ${cta?`<a class="btn btn--solid" href="${cta.href}">${esc(cta.label)}</a>`:""}
    ${links.length?`<ul>${links.map(l=>`<li><a href="${l.href}">${esc(l.label)}</a></li>`).join("")}</ul>`:""}
  </div>`;
}

function bindSaves(root=document){
  root.querySelectorAll("[data-save]").forEach(b=>{
    b.addEventListener("click",e=>{
      e.preventDefault();e.stopPropagation();
      const on=toggleSaved(b.dataset.save);
      b.setAttribute("aria-pressed",on?"true":"false");
    });
  });
}

/* ---------- header behaviour ---------- */
function initHeader(){
  paintSavedCount();
  const st=document.querySelector("[data-search-toggle]");
  const hdr=document.querySelector(".hdr");
  const si=document.querySelector("[data-search-input]");
  if(st&&hdr&&si){
    st.addEventListener("click",()=>{
      const open=hdr.dataset.s!=="1";
      hdr.dataset.s=open?"1":"0";
      st.setAttribute("aria-expanded",open?"true":"false");
      if(open)si.focus();
    });
  }
  const menu=document.querySelector("[data-menu]");
  const drawer=document.querySelector("[data-drawer]");
  if(menu&&drawer){
    const open=v=>{drawer.dataset.open=v?"1":"0";document.body.style.overflow=v?"hidden":"";};
    menu.addEventListener("click",()=>open(true));
    drawer.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>open(false)));
    document.addEventListener("keydown",e=>{if(e.key==="Escape")open(false);});
  }
  const input=document.querySelector("[data-search-input]");
  const box=document.querySelector("[data-suggest]");
  if(input&&box){
    let timer=null;
    const close=()=>{box.dataset.open="0";};
    input.addEventListener("input",()=>{
      clearTimeout(timer);
      const q=input.value.trim();
      if(q.length<2){close();return;}
      timer=setTimeout(async()=>{
        await FW.load();
        const hits=FW.search(q,6);
        if(!hits.length){
          box.innerHTML=`<div class="s-none">No products match “${esc(q)}”. <a href="category.html">Browse the categories</a>.</div>`;
        }else{
          box.innerHTML=hits.map(i=>`<a href="/${i.sec}/${i.id}/"><span class="s-brand">${esc(i.brand)}</span><span class="s-name">${esc(i.name)}</span></a>`).join("");
        }
        box.dataset.open="1";
      },140);
    });
    input.addEventListener("keydown",e=>{
      if(e.key==="Enter"){e.preventDefault();location.href="category.html?q="+encodeURIComponent(input.value.trim());}
      if(e.key==="Escape")close();
    });
    document.addEventListener("click",e=>{ if(!box.contains(e.target)&&e.target!==input)close(); });
  }
}

/* tolerant search: substring, then word-prefix, then edit distance <=2 on tokens */
function lev(a,b){
  if(Math.abs(a.length-b.length)>2)return 3;
  const m=a.length,n=b.length,d=Array.from({length:m+1},(_,i)=>[i]);
  for(let j=1;j<=n;j++)d[0][j]=j;
  for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  return d[m][n];
}
FW.search=function(q,limit=40){
  const t=q.toLowerCase().trim();
  if(!t)return [];
  const scored=[];
  for(const i of this.items){
    const hay=(i.name+" "+i.brand+" "+i.sub+" "+i.cat).toLowerCase();
    let score=0;
    if(hay.includes(t))score=100-Math.min(40,hay.indexOf(t));
    else{
      const toks=t.split(/\s+/).filter(Boolean);
      const words=(i.name+" "+i.brand).toLowerCase().split(/\s+/);
      const hit=toks.every(tk=>words.some(w=>w.startsWith(tk)||lev(w,tk)<=2));
      if(hit)score=40;
    }
    if(score)scored.push([score,i]);
  }
  return scored.sort((a,b)=>b[0]-a[0]).map(x=>x[1]).slice(0,limit);
};


/* mark the section you are in, in the menu and in the phone drawer */
function markNav(){
  const p=new URLSearchParams(location.search), page=document.body.dataset.page;
  let target=null;
  if(page==="category"){const c=p.get("c"); if(c&&SECTIONS[c])target="category.html?c="+c;}
  else if(page==="gifts")target="gifts.html";
  else if(page==="brands"||page==="brand")target="brands.html";
  else if(page==="guides")target="guides.html";
  if(!target)return;
  document.querySelectorAll(".nav a, [data-drawer] a").forEach(a=>{
    if(a.getAttribute("href")===target)a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  });
}

/* ---------- page: home ---------- */
async function pageHome(){
  const grid=document.querySelector("[data-new]");
  const strip=document.querySelector("[data-brands]");
  const tiles=document.querySelector("[data-tiles]");
  if(grid)grid.innerHTML=skeletonGrid(4);
  try{
    await FW.load();
  }catch(e){
    if(grid)grid.innerHTML=emptyState({title:"The catalogue did not load",body:"The product list is a live file and it did not answer just now. Reload the page, or browse the categories.",cta:{href:"category.html?c=coffee",label:"Try a category"}});
    return;
  }
  document.querySelectorAll("[data-count-all]").forEach(el=>el.textContent=countLabel(FW.items.length));
  document.querySelectorAll("[data-count-brands]").forEach(el=>el.textContent=FW.brands.size);

  if(tiles){
    tiles.innerHTML=["coffee","tea","machines","cups"].map(k=>{
      const n=FW.items.filter(i=>i.sec===k).length;
      return `<a class="tile" href="category.html?c=${k}">${glyph(k)}<div><b>${SECTIONS[k].label}</b><span>${countLabel(n)} products</span></div></a>`;
    }).join("");
  }
  if(grid){
    const rank=i=>(i.img?2:0)+(i.eur!=null?1:0);
    const ordered=FW.items.slice().sort((a,b)=>rank(b)-rank(a));
    const four=ordered.slice(0,4);
    grid.innerHTML=four.map(cardHTML).join("");
    bindSaves(grid);
  }
  if(strip){
    const withLogos=[...FW.brands.keys()].filter(b=>LOGO_BRANDS.includes(b)).slice(0,12);
    const rest=[...FW.brands.keys()].filter(b=>!LOGO_BRANDS.includes(b)).slice(0,12-withLogos.length);
    strip.innerHTML=withLogos.concat(rest).map(b=>{
      const logo=typeof LOGOS!=="undefined"?LOGOS[b]:null;
      return `<a href="brand.html?b=${encodeURIComponent(b)}">${logo?`<img src="${logo.icon}" alt="${esc(b)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:this.alt}))">`:`<span>${esc(b)}</span>`}</a>`;
    }).join("");
  }
}

function glyph(k){
  const p={
    coffee:'<path d="M4 8h11v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M15 9h2.5a2.5 2.5 0 0 1 0 5H15"/><path d="M7 4.5c.8-.8.8-1.6 0-2.4"/><path d="M11 4.5c.8-.8.8-1.6 0-2.4"/>',
    tea:'<path d="M6 9h12v4a6 6 0 0 1-6 6 6 6 0 0 1-6-6z"/><path d="M18 10h2a2 2 0 0 1 0 4h-2"/><path d="M9 6c1.2-.8 1.2-1.8 0-2.6"/><path d="M13 6c1.2-.8 1.2-1.8 0-2.6"/>',
    machines:'<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 6V4h8v2"/><path d="M8 13h8"/><circle cx="12" cy="10" r="1.4"/>',
    cups:'<path d="M5 7h10l-1 12H6z"/><path d="M15 9h3a3 3 0 0 1 0 6h-3"/><path d="M7 4h6"/>'
  }[k];
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
}

/* ---------- page: category ---------- */
const PAGE_SIZE=24;

function readState(){
  const p=new URLSearchParams(location.search);
  const multi=k=>p.getAll(k).filter(Boolean);
  return {
    c:p.get("c")||"",
    q:p.get("q")||"",
    types:multi("type"),
    brands:multi("brand"),
    price:p.get("price")||"",
    sort:p.get("sort")||"featured",
    shown:parseInt(p.get("shown")||"",10)||PAGE_SIZE
  };
}
function writeState(s,replace){
  const p=new URLSearchParams();
  if(s.c)p.set("c",s.c);
  if(s.q)p.set("q",s.q);
  s.types.forEach(t=>p.append("type",t));
  s.brands.forEach(b=>p.append("brand",b));
  if(s.price)p.set("price",s.price);
  if(s.sort&&s.sort!=="featured")p.set("sort",s.sort);
  if(s.shown&&s.shown!==PAGE_SIZE)p.set("shown",String(s.shown));
  const url=location.pathname+(p.toString()?"?"+p.toString():"");
  history[replace?"replaceState":"pushState"]({}, "", url);
}

/* Price bands are in EUR, from the converted value. A product whose currency
   has no rate gets no band at all: it is never compared by its raw number. */
function priceBand(i){
  const v=i.eur;
  if(v==null)return "";
  if(v<25)return "under25";
  if(v<=75)return "25to75";
  return "over75";
}
const BAND_LABEL={under25:"Under €25", "25to75":"€25–€75", over75:"Over €75"};

var LUX_HOUSES=["Dior","Hermes","Louis Vuitton","Versace Home","Gucci Decor","Dolce & Gabbana Casa","Missoni Home","Ralph Lauren Home","Roberto Cavalli Home","Armani/Casa","Fendi Casa","Etro Home","Baccarat","Christofle","Saint-Louis","Haviland","Raynaud","Gien","Fornasetti","Mariage Frères","TWG Tea"];
var LUX_SHELF=["/cups/mariage-freres-lucky-porcelain-cup-pink/",
  "/cups/twg-tea-tea-for-two-teacup-and-saucer-in-yellow/",
  "/cups/gien-tasse-and-soucoupe-a-dejeuner-jumbo-filet-bleu/",
  "/cups/haviland-tasse-et-soucoupe-the-souffle-d-or/",
  "/cups/fornasetti-sugar-bowl-solitario/",
  "/cups/christofle-sucrier-en-metal-argente/",
  "/cups/baccarat-coffret-a-cafe-harcourt/",
  "/cups/saint-louis-theiere-charmante/"];

function luxBand(){
  var strip=document.querySelector("[data-lux-strip]");
  var shelf=document.querySelector("[data-lux-shelf]");
  if(!strip||!shelf) return;
  var houses=LUX_HOUSES.filter(function(h){ return FW.brands && FW.brands.has(h); });
  strip.innerHTML=houses.map(function(h){
    return '<a href="brand.html?b='+encodeURIComponent(h)+'">'+esc(h)+'</a>';
  }).join("");
  var byUrl={};
  FW.items.forEach(function(i){ byUrl["/"+i.sec+"/"+i.id+"/"]=i; });
  var picks=LUX_SHELF.map(function(u){ return byUrl[u]; }).filter(Boolean).slice(0,8);
  try{
    shelf.innerHTML=picks.map(function(i){
      var media=i.img?'<img src="'+esc(i.img)+'" alt="'+esc(i.name)+'" loading="lazy">':'<span class="ph">'+esc(i.brand||"Fenjan")+'</span>';
      var price=(i.eur!=null)?eurText(i.eur):"Price at the seller";
      return '<a class="card" href="/'+i.sec+'/'+i.id+'/"><div class="media">'+media+'</div><div class="body">'+
        '<span class="brand">'+esc(i.brand||"")+'</span><h3>'+esc(i.name)+'</h3>'+
        '<div class="foot"><span class="price">'+price+'</span><span class="go">View</span></div></div></a>';
    }).join("");
  }catch(e){ shelf.innerHTML=""; }
}

function ensureBrewersNav(){
  const HREF="category.html?c=brewers";
  document.querySelectorAll(".nav, .drawer nav").forEach(function(nav){
    if(nav.querySelector('a[href="'+HREF+'"]')) return;
    const anchors=[].slice.call(nav.querySelectorAll("a"));
    const machines=anchors.filter(function(a){return /c=machines/.test(a.getAttribute("href")||"");})[0];
    if(!machines) return;
    const a=document.createElement("a");
    a.href=HREF; a.textContent="Brewers";
    if(machines.parentElement&&machines.parentElement.tagName==="LI"){
      const li=document.createElement("li"); li.appendChild(a);
      machines.parentElement.parentNode.insertBefore(li, machines.parentElement.nextSibling);
    } else {
      machines.parentNode.insertBefore(a, machines.nextSibling);
    }
  });
}

async function pageCategory(){
  const grid=document.querySelector("[data-grid]");
  const countEl=document.querySelector("[data-count]");
  const facets=document.querySelector("[data-facets]");
  const sortEl=document.querySelector("[data-sort]");
  const chipsEl=document.querySelector("[data-chips]");
  const moreEl=document.querySelector("[data-more]");
  const titleEl=document.querySelector("[data-title]");
  const blurbEl=document.querySelector("[data-blurb]");
  const crumbEl=document.querySelector("[data-crumb]");
  const head=document.querySelector("[data-head]");
  let s=readState();

  if(grid)grid.innerHTML=skeletonGrid(8);
  try{ await FW.load(); }
  catch(e){
    if(grid)grid.innerHTML=emptyState({title:"The catalogue did not load",body:"The product list is a live file and it did not answer just now. Please reload, or browse the categories.",links:[{href:"index.html",label:"Home"}]});
    return;
  }

  if(sortEl)sortEl.value=s.sort;

  function pool(){
    let base=FW.items.slice();
    if(s.q){ base=FW.search(s.q,400); }
    else if(s.c==="brewers"){ base=base.filter(i=>i.cat==="Brewers"); }
    else if(s.c&&s.c!=="gifts"){ base=base.filter(i=>i.sec===s.c); }
    else if(s.c==="gifts"){ base=base.filter(i=>priceBand(i)!==""||/gift/i.test(i.name+" "+i.sub)); }
    return base;
  }

  function renderHead(){
    const label=s.q?`Results for “${s.q}”`:s.c?SECTIONS[s.c].label:"All products";
    if(titleEl)titleEl.textContent=label;
    if(blurbEl)blurbEl.textContent=s.q?"Matches across every category, brands and product names.":(s.c?SECTIONS[s.c].blurb:"Every product in the catalogue.");
    if(crumbEl)crumbEl.innerHTML=`<a href="index.html">Home</a><span>/</span><span>${esc(label)}</span>`;
    document.title=`${label} — Fenjan World`;
    if(head&&s.c&&SECTIONS[s.c]){document.querySelectorAll(".nav a").forEach(a=>{ if(a.getAttribute("href")==="category.html?c="+s.c)a.setAttribute("aria-current","page"); });}
  }

  function apply(){
    const base=pool();
    let rows=base.filter(i=>{
      if(s.types.length&&!s.types.includes(i.sub))return false;
      if(s.brands.length&&!s.brands.includes(i.brand))return false;
      if(s.price&&priceBand(i)!==s.price)return false;
      return true;
    });
    /* default order: complete rows first - photo and price, then one of the two,
       then neither - keeping today's order inside each group. Nothing is hidden. */
    const complete=i=>(i.img?2:0)+(i.eur!=null?1:0);
    const by={
      featured:(a,b)=>(complete(b)-complete(a))||(base.indexOf(a)-base.indexOf(b)),
      "price-asc":(a,b)=>(a.eur==null?Infinity:a.eur)-(b.eur==null?Infinity:b.eur),
      "price-desc":(a,b)=>(a.eur==null?-Infinity:a.eur)-(b.eur==null?-Infinity:b.eur),
      az:(a,b)=>a.name.localeCompare(b.name),
      brand:(a,b)=>a.brand.localeCompare(b.brand)||a.name.localeCompare(b.name)
    };
    if(by[s.sort])rows=rows.slice().sort(by[s.sort]);
    // in-stock first, in every sort order: a stable second pass, nothing hidden
    rows=rows.slice().sort((x,y)=>(x.out?1:0)-(y.out?1:0));

    if(countEl){
      const skipped=(s.price&&!s.q)?base.filter(i=>i.eur==null).length:0;
      countEl.innerHTML=`<b>${rows.length.toLocaleString("en-US")}</b> ${rows.length===1?"product":"products"}`
        +(skipped?`<span class="countnote">${skipped} with no comparable price left out</span>`:"");
    }
    if(grid){
      if(!rows.length){
        grid.innerHTML=emptyState({
          title:s.q?"Nothing matches that search":"No products match these filters",
          body:s.q?"Try a brand, a drink or a shorter word. Or start from a category.":"Clear a filter or two, or start again from a category.",
          cta:{href:s.q?"category.html":"category.html?c="+(s.c||"coffee"),label:s.q?"Browse the catalogue":"See all products"},
          links:[{href:"category.html?c=coffee",label:"Coffee"},{href:"category.html?c=tea",label:"Tea & matcha"},{href:"category.html?c=machines",label:"Machines"},{href:"category.html?c=cups",label:"Cups & tools"}]
        });
      }else{
        grid.innerHTML=rows.slice(0,s.shown).map(cardHTML).join("");
        bindSaves(grid);
      }
    }
    if(moreEl){
      if(rows.length>s.shown){
        moreEl.innerHTML=`<button class="btn btn--ghost" type="button">Load more <span style="color:var(--mute)">(${rows.length-s.shown})</span></button>`;
        moreEl.querySelector("button").addEventListener("click",()=>{s.shown+=PAGE_SIZE;writeState(s,true);apply();});
      }else moreEl.innerHTML="";
    }
    if(chipsEl){
      const chips=[];
      s.types.forEach(t=>chips.push({k:"type",v:t,label:t}));
      s.brands.forEach(b=>chips.push({k:"brand",v:b,label:b}));
      if(s.price)chips.push({k:"price",v:s.price,label:BAND_LABEL[s.price]||s.price});
      if(s.q)chips.push({k:"q",v:s.q,label:"“"+s.q+"”"});
      chipsEl.innerHTML=chips.length
        ? chips.map(c=>`<button class="chip" type="button" aria-pressed="true" data-chip="${c.k}" data-v="${esc(c.v)}">${esc(c.label)} <span class="x">✕</span></button>`).join("")
          + `<button class="chip" type="button" data-clear="1">Clear all</button>`
        : "";
      chipsEl.querySelectorAll("[data-chip]").forEach(b=>b.addEventListener("click",()=>{
        const k=b.dataset.chip,v=b.dataset.v;
        if(k==="type")s.types=s.types.filter(x=>x!==v);
        if(k==="brand")s.brands=s.brands.filter(x=>x!==v);
        if(k==="price")s.price="";
        if(k==="q")s.q="";
        s.shown=PAGE_SIZE;writeState(s,true);renderAll();
      }));
      const cl=chipsEl.querySelector("[data-clear]");
      if(cl)cl.addEventListener("click",()=>{s={c:s.c,q:"",types:[],brands:[],price:"",sort:s.sort,shown:PAGE_SIZE};writeState(s,true);renderAll();});
    }
    if(facets)renderFacets();
    const apBtn=document.querySelector("[data-apply]");
    if(apBtn)apBtn.textContent=`Show ${rows.length} ${rows.length===1?"product":"products"}`;
  }

  function renderFacets(){
    if(!facets)return;
    const base=pool();
    const tally=(key)=>base.reduce((m,i)=>{const v=i[key];if(v)m.set(v,(m.get(v)||0)+1);return m;},new Map());
    const types=[...tally("sub").entries()].sort((a,b)=>b[1]-a[1]);
    const brands=[...tally("brand").entries()].sort((a,b)=>b[1]-a[1]);
    const bands=new Map();
    base.forEach(i=>{const b=priceBand(i);if(b)bands.set(b,(bands.get(b)||0)+1);});
    const hasPrice=[...bands.values()].reduce((a,b)=>a+b,0)>0;
    const originCount=0, shipsCount=0; /* no columns yet */
    facets.innerHTML=`
      <h2>Filters <button class="clear" type="button" data-clear="1">Clear all</button></h2>
      <div class="fgroup">
        <h3>Type</h3>
        <div class="flist" data-typelist>${types.slice(0,12).map(([t,n])=>`<label class="fopt"><input type="checkbox" data-f="type" value="${esc(t)}" ${s.types.includes(t)?"checked":""}><span>${esc(t)}</span><span class="n">${n}</span></label>`).join("")}</div>
        ${types.length>12?`<button class="fmore" type="button" data-typeall>Show all ${types.length} types</button>`:""}
      </div>
      <div class="fgroup">
        <h3>Brand <span class="fcount">${brands.length}</span></h3>
        <input class="fsearch" type="search" data-brand-q placeholder="Find a brand" aria-label="Find a brand" autocomplete="off">
        <div class="flist" data-brandlist></div>
        <button class="fmore" type="button" data-brandall hidden></button>
      </div>
      ${hasPrice?`<div class="fgroup"><h3>Price</h3>
        ${[["under25","Under €25"],["25to75","€25–€75"],["over75","Over €75"]].map(([k,l])=>
          `<label class="fopt"><input type="radio" name="price" data-f="price" value="${k}" ${s.price===k?"checked":""}><span>${l}</span><span class="n">${bands.get(k)||0}</span></label>`).join("")}
      </div>`:""}
      ${originCount?`<div class="fgroup"><h3>Origin</h3></div>`:""}
      ${shipsCount?`<div class="fgroup"><h3>Ships to</h3></div>`:""}
      <div class="fgroup apply"><button class="btn btn--solid" type="button" data-apply>Show products</button></div>`;
    const bq=facets.querySelector("[data-brand-q]");
    const blist=facets.querySelector("[data-brandlist]");
    const ball=facets.querySelector("[data-brandall]");
    let showAllBrands=false;
    function drawBrands(){
      if(!blist)return;
      const q=(bq&&bq.value||"").trim().toLowerCase();
      const pool=brands.filter(([b])=>s.brands.includes(b)||!q||b.toLowerCase().includes(q));
      const capped=q?pool.slice(0,40):(showAllBrands?pool:pool.slice(0,14));
      blist.innerHTML=capped.length
        ? capped.map(([b,n])=>`<label class="fopt"><input type="checkbox" data-f="brand" value="${esc(b)}" ${s.brands.includes(b)?"checked":""}><span>${esc(b)}</span><span class="n">${n}</span></label>`).join("")
        : `<div class="fempty">No brand matches that.</div>`;
      if(ball){
        ball.hidden=!!q||pool.length<=14;
        ball.textContent=showAllBrands?"Show fewer":`Show all ${pool.length} brands`;
      }
    }
    drawBrands();
    if(bq)bq.addEventListener("input",drawBrands);
    if(ball)ball.addEventListener("click",()=>{showAllBrands=!showAllBrands;drawBrands();});
    const tall=facets.querySelector("[data-typeall]");
    if(tall)tall.addEventListener("click",()=>{
      const tl=facets.querySelector("[data-typelist]");
      if(!tl)return;
      const open=tl.dataset.all==="1";
      tl.dataset.all=open?"0":"1";
      tl.innerHTML=(open?types.slice(0,12):types).map(([t,n])=>`<label class="fopt"><input type="checkbox" data-f="type" value="${esc(t)}" ${s.types.includes(t)?"checked":""}><span>${esc(t)}</span><span class="n">${n}</span></label>`).join("");
      tall.textContent=open?`Show all ${types.length} types`:"Show fewer";
    });
    facets.addEventListener("change",e=>{
      const el=e.target.closest("[data-f]"); if(!el)return;
      const k=el.dataset.f,v=el.value;
      if(k==="type"||k==="brand"){
        const arr=k==="type"?s.types:s.brands;
        const i=arr.indexOf(v);
        if(el.checked){if(i<0)arr.push(v);}else if(i>=0)arr.splice(i,1);
      }
      if(k==="price")s.price=el.checked?v:"";
      s.shown=PAGE_SIZE;writeState(s,true);apply();
      if(k==="brand")drawBrands();
    });
    const ap=facets.querySelector("[data-apply]");
    if(ap)ap.addEventListener("click",()=>{facets.dataset.open="0";});
    const cl=facets.querySelector("[data-clear]");
    if(cl)cl.addEventListener("click",()=>{s={c:s.c,q:"",types:[],brands:[],price:"",sort:s.sort,shown:PAGE_SIZE};writeState(s,true);renderAll();});
  }

  function renderAll(){ renderHead(); apply(); }
  renderAll();

  if(sortEl)sortEl.addEventListener("change",()=>{s.sort=sortEl.value;s.shown=PAGE_SIZE;writeState(s,true);apply();});

  const openBtn=document.querySelector("[data-open-filters]");
  const closeBtn=document.querySelector("[data-close-filters]");
  if(openBtn&&facets)openBtn.addEventListener("click",()=>facets.dataset.open="1");
  if(closeBtn&&facets)closeBtn.addEventListener("click",()=>facets.dataset.open="0");
  window.addEventListener("popstate",()=>{s=readState();if(sortEl)sortEl.value=s.sort;renderAll();});
}



/* ---------- new year strip: only until 15 January 2027 ---------- */
const NY_KEY="fenjan:newyear-2027";
const NY_UNTIL=new Date("2027-01-15T00:00:00");
function newYear(){
  if(Date.now()>=NY_UNTIL.getTime())return;          // expired: nothing is added at all
  try{ if(localStorage.getItem(NY_KEY)==="off")return; }catch(e){}
  const home=document.body.dataset.page==="home";
  if(!home)return;
  const strip=document.createElement("div");
  strip.className="nystrip";
  strip.innerHTML='<span class="ny-cup" aria-hidden="true">'
    +'<svg viewBox="0 0 24 24"><path class="ny-steam" d="M9 7c1.6-1.2 1.6-2.6 0-3.8"/><path class="ny-steam ny-steam--2" d="M13 7c1.6-1.2 1.6-2.6 0-3.8"/>'
    +'<path d="M4 11h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 12h2a2.5 2.5 0 0 1 0 5h-2"/></svg></span>'
    +'<span class="ny-text">Happy 2027. Here&rsquo;s to better coffee this year.</span>'
    +'<button class="ny-close" type="button" aria-label="Dismiss">&times;</button>';
  document.body.insertBefore(strip, document.body.firstChild);
  strip.querySelector(".ny-close").addEventListener("click",()=>{
    strip.remove();
    try{ localStorage.setItem(NY_KEY,"off"); }catch(e){}
  });
  // the shelf is worth pointing at while the catalogue is new
  const h=[...document.querySelectorAll("h2")].find(el=>/^Added this week$/i.test(el.textContent.trim()));
  if(h)h.textContent="New for 2027";
}

/* ---------- search engines: titles, canonicals, structured data ---------- */
const SITE="https://fenjan.world/";
function setMeta(o){
  const head=document.head;
  if(o.title)document.title=o.title;
  const put=(sel,tag,key,val)=>{
    if(!val)return;
    let el=head.querySelector(sel);
    if(!el){el=document.createElement(tag);if(tag==="link")el.rel="canonical";else el.name=key;head.appendChild(el);}
    el.setAttribute(key,val);
  };
  put('meta[name="description"]',"meta","content",o.desc);
  put('link[rel="canonical"]',"link","href",o.canonical);
  if(o.canonical){const og=head.querySelector('meta[property="og:url"]');if(og)og.setAttribute("content",o.canonical);}
  if(o.title){const og=head.querySelector('meta[property="og:title"]');if(og)og.setAttribute("content",o.title);}
}
function setLd(id,obj){
  let el=document.getElementById(id);
  if(!el){el=document.createElement("script");el.type="application/ld+json";el.id=id;document.head.appendChild(el);}
  el.textContent=JSON.stringify(obj);
}
function crumbs(list){
  return {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":
    list.map((x,n)=>({"@type":"ListItem","position":n+1,"name":x.name,"item":x.url}))};
}
function itemList(items,base){
  return {"@context":"https://schema.org","@type":"ItemList","itemListElement":
    items.map((i,n)=>({"@type":"ListItem","position":n+1,"name":i.name+" — "+i.brand,
      "url":SITE+i.sec+"/"+i.id+"/"}))};
}
function productLd(i){
  const priceOk=i.price&&i.price.value!=null;
  const o={
    "@context":"https://schema.org","@type":"Product",
    name:i.name, sku:i.id,
    brand:{"@type":"Brand","name":i.brand},
    category:i.cat,
    description:i.desc||undefined,
    image:i.img?[i.img]:undefined,
    url:SITE+i.sec+"/"+i.id+"/"
  };
  if(priceOk){
    o.offers={"@type":"Offer","price":i.price.value,"priceCurrency":i.price.cur,
      "availability":i.out?"https://schema.org/OutOfStock":"https://schema.org/InStock",
      "url":i.link||o.url,
      "seller":{"@type":"Organization","name":i.seller||i.brand}};
    if(/^\d{4}-\d{2}-\d{2}$/.test(i.updated||"")){
      o.offers.priceValidUntil=undefined;
      o.additionalProperty=[{"@type":"PropertyValue","name":"Price checked","value":i.updated}];
    }
  }
  return o;
}
async function seo(){
  const page=document.body.dataset.page;
  const p=new URLSearchParams(location.search);
  if(page==="home"){
    setMeta({canonical:SITE,desc:"A guide to coffee, tea, matcha, machines and cups. Every product links straight to the seller. We do not sell."});
    setLd("ld-org",{"@context":"https://schema.org","@type":"Organization",
      name:"Fenjan World",url:SITE,
      parentOrganization:{"@type":"Organization",name:"Ceratonia Siliqua Group EOOD",identifier:"204337419"},
      email:"civapi2024@gmail.com"});
    setLd("ld-site",{"@context":"https://schema.org","@type":"WebSite",name:"Fenjan World",url:SITE,
      potentialAction:{"@type":"SearchAction",
        target:{ "@type":"EntryPoint", urlTemplate:SITE+"category.html?q={search_term_string}"},
        "query-input":"required name=search_term_string"}});
    return;
  }
  try{ await FW.load(); }catch(e){ return; }
  if(page==="product"){
    const i=FW.byId.get(p.get("id")||"");
    if(!i)return;
    setMeta({title:i.name+" — "+i.brand+" — Fenjan World",
      desc:(i.desc||(i.name+" by "+i.brand+".")).slice(0,158),
      canonical:SITE+i.sec+"/"+i.id+"/"});
    setLd("ld-product",productLd(i));
    setLd("ld-crumb",crumbs([{name:"Home",url:SITE},{name:SECTIONS[i.sec].label,url:SITE+"category.html?c="+i.sec},
      {name:i.name,url:SITE+i.sec+"/"+i.id+"/"}]));
  }
  if(page==="category"){
    const sec=p.get("c")||"";
    const label=sec&&SECTIONS[sec]?SECTIONS[sec].label:"All products";
    setMeta({title:label+" — Fenjan World",
      desc:(sec&&SECTIONS[sec]?SECTIONS[sec].blurb:"Every product in the catalogue, with the seller's price and a direct link.").slice(0,158),
      canonical:SITE+"category.html"+(sec?"?c="+encodeURIComponent(sec):"")});
    const list=FW.items.filter(i=>!sec||i.sec===sec).slice(0,24);
    setLd("ld-list",itemList(list));
    setLd("ld-crumb",crumbs([{name:"Home",url:SITE},{name:label,url:SITE+"category.html"+(sec?"?c="+sec:"")}]));
  }
  if(page==="brand"){
    const b=p.get("b")||"";
    const items=FW.brands.get(b)||[];
    if(!items.length)return;
    setMeta({title:b+" — Fenjan World",
      desc:("Every "+b+" product we list, with prices and links to the seller.").slice(0,158),
      canonical:SITE+"brand.html?b="+encodeURIComponent(b)});
    setLd("ld-list",itemList(items.slice(0,24)));
    setLd("ld-crumb",crumbs([{name:"Home",url:SITE},{name:"Brands",url:SITE+"brands.html"},
      {name:b,url:SITE+"brand.html?b="+encodeURIComponent(b)}]));
  }
  if(page==="brands"){
    setMeta({title:"Brands A to Z — Fenjan World",
      desc:"Every brand in the Fenjan World catalogue, A to Z, with a page for each.",
      canonical:SITE+"brands.html"});
    setLd("ld-crumb",crumbs([{name:"Home",url:SITE},{name:"Brands",url:SITE+"brands.html"}]));
  }
}

/* ---------- page: product ---------- */
async function pageProduct(){
  const root=document.querySelector("[data-pdp]");
  const id=new URLSearchParams(location.search).get("id")||"";
  if(root)root.innerHTML=`<div class="gallery"><div class="skel"><div class="b m"></div></div></div><div class="pinfo"><div class="b l s"></div><h1 style="margin-top:14px">Loading the product…</h1></div>`;
  try{ await FW.load(); }
  catch(e){
    if(root)root.innerHTML=emptyState({title:"The catalogue did not load",body:"The product list is a live file and it did not answer just now. Reload the page and try again.",cta:{href:"index.html",label:"Back to the home page"}});
    return;
  }
  const i=FW.byId.get(id);
  if(!i){
    document.title="Product not found — Fenjan World";
    const wrap=document.querySelector("[data-pdp-wrap]")||root;
    if(wrap)wrap.innerHTML=emptyState({
      title:"That product is not here",
      body:"The link may be old, or the product may have been removed from the catalogue. Everything else is still in place.",
      cta:{href:"category.html",label:"Browse the catalogue"},
      links:[{href:"index.html",label:"Home"},{href:"brands.html",label:"Brands"},{href:"category.html?c=coffee",label:"Coffee"}]
    });
    return;
  }
  document.title=`${i.name} — ${i.brand} — Fenjan World`;
  document.querySelectorAll("[data-crumb]").forEach(el=>el.innerHTML=`<a href="index.html">Home</a><span>/</span><a href="category.html?c=${i.sec}">${esc(SECTIONS[i.sec].label)}</a><span>/</span><span>${esc(i.name)}</span>`);
  const per100=(i.price&&i.price.value!=null&&i.size&&i.size.grams&&i.price.cur)
    ? `About ${(i.price.value/(i.size.grams/100)).toFixed(2).replace(/\.00$/,"")} ${i.price.cur} per 100 g`
    : "";
  const media=i.img
    ? `<div class="main"><img src="${esc(i.img)}" alt="${esc(i.name)}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:'${esc(i.brand).replace(/'/g,"")}'}))"></div>`
    : `<div class="main logoonly">${(typeof LOGOS!=="undefined"&&LOGOS[i.brand])?`<img class="blogo" src="${LOGOS[i.brand].icon}" alt="${esc(i.brand)}">`:`<span class="ph">${esc(i.brand||"Fenjan")}</span>`}</div>`;
  const details=[
    i.size?["Size",i.size.text]:null,
    i.sub?["Type",i.sub]:null,
    i.brew.length?["Brew method",i.brew.join(", ")]:null,
    i.cat?["Category",i.cat]:null,
    i.out?["Availability","Out of stock at the seller"]:null
  ].filter(Boolean);
  const sellers=i.link?`<div class="sellers">
    <h2>Sellers</h2>
    <table>
      <thead><tr><th>Seller</th><th>Price</th><th>Link</th></tr></thead>
      <tbody><tr>
        <td>${esc(i.seller)}</td>
        <td>${i.price?esc(i.price.raw):`<span style="color:var(--mute)">Not published</span>`}</td>
        <td><a class="sellerlink" href="${esc(i.link)}" target="_blank" rel="noopener">Open <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a></td>
      </tr></tbody>
    </table>
  </div>`:"";
  const similar=FW.items.filter(x=>x.sec===i.sec&&x.id!==i.id&&(x.sub===i.sub||x.brand===i.brand)).slice(0,4);
  root.innerHTML=`
  <div class="gallery">
    ${media}
    <div class="thumbs">${i.img?`<button type="button" aria-pressed="true"><img src="${esc(i.img)}" alt=""></button>`:""}</div>
  </div>
  <div class="pinfo">
    <span class="brandline"><a href="brand.html?b=${encodeURIComponent(i.brand)}">${esc(i.brand)}</a></span>
    <h1>${esc(i.name)}</h1>
    ${i.size?`<p class="size">${esc(i.size.text)}</p>`:""}
    <div class="pricebox">
      ${i.price&&i.eur!=null?`<div class="price">${eurText(i.eur)}</div><div class="price-alt price-alt--lg">Checked ${esc(i.updated||"")}${i.seller?" at "+esc(i.seller):""}${i.price.cur!=="EUR"?` \u00b7 converted at today's rate; the seller charges in ${esc(i.price.cur)}`:""}</div>`:`<div class="price" style="font-size:16px;color:var(--mute);font-weight:500">The seller lists the price on its own page</div>`}
      ${per100?`<div class="per">${esc(per100)} · approximate, from the reference price</div>`:""}
      ${(i.updated&&i.updated!==FW.bulkDate)?`<div class="checked"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg> Price checked ${esc(fmtDate(i.updated))}</div>`:""}
    </div>
    <div class="actions">
      ${(i.link&&!i.out)?`<a class="btn btn--solid" href="${esc(i.link)}" target="_blank" rel="noopener">Buy at ${esc(i.seller)}</a>`
        :`<div class="oosbox"><strong>${i.out?"Out of stock at the seller":"No seller link yet"}</strong><span>${i.out?"We keep it listed so it is easy to find again. The seller's own page is the one that knows when it is back.":"We have not got a working link for this one. Ask us and we will find it."}</span></div>`}
      <button class="btn btn--ghost" type="button" data-save="${esc(i.id)}" aria-pressed="${isSaved(i.id)}">${isSaved(i.id)?"Saved":"Save"}</button>
    </div>
    ${details.length?`<div class="details"><h2>Details</h2><dl>${details.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>`:""}
    ${i.desc?`<p class="desc">${esc(i.desc)}</p>`:""}
    ${sellers}
  </div>`;
  bindSaves(root);
  const saveBtn=root.querySelector("[data-save]");
  if(saveBtn)saveBtn.addEventListener("click",()=>{saveBtn.textContent=saveBtn.getAttribute("aria-pressed")==="true"?"Saved":"Save";});
  const sim=document.querySelector("[data-similar]");
  if(sim)sim.innerHTML=similar.map(cardHTML).join("");
  bindSaves(document);
}

/* ---------- page: brands ---------- */
async function pageBrands(){
  const list=document.querySelector("[data-bloglist]");
  if(list)list.innerHTML=skeletonGrid(4);
  try{ await FW.load(); }catch(e){ if(list)list.innerHTML=emptyState({title:"The catalogue did not load",body:"The product list did not answer just now. Reload the page."}); return; }
  const names=[...FW.brands.keys()].sort((a,b)=>a.localeCompare(b));
  const initial=n=>{const c=n[0].toUpperCase();return /[A-Z]/.test(c)?c:"#";};
  const letters=[...new Set(names.map(initial))];
  const az=document.querySelector("[data-az]");
  const order=["#"].concat("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""));
  if(az)az.innerHTML=order.map(L=>letters.includes(L)?`<a href="#l-${L==="#"?"num":L}">${L}</a>`:`<a aria-disabled="true">${L}</a>`).join("");
  if(list){
    let html="",cur="";
    names.forEach(n=>{
      const L=initial(n);
      if(L!==cur){cur=L;html+=`<div id="l-${L==="#"?"num":L}" style="padding-top:22px"><span class="eyebrow">${L}</span></div>`;}
      const n2=FW.brands.get(n).length;
      const sl=FW.brandLogo&&FW.brandLogo.get(n);
      const bl=sl?{icon:sl}:(typeof LOGOS!=="undefined"?LOGOS[n]:null);
      const mark=bl
        ? `<img class="blogo-sm" src="${esc(bl.icon)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'bword',textContent:this.dataset.b||''}))" data-b="${esc(n)}">`
        : `<span class="bword">${esc(n)}</span>`;
      html+=`<a class="brow2" href="brand.html?b=${encodeURIComponent(n)}"><span class="l">${esc(L)}</span><span class="bl">${mark}</span><span class="n">${esc(n)}<span>${n2} ${n2===1?"product":"products"}</span></span><span class="c">View →</span></a>`;
    });
    list.innerHTML=html;
  }
  document.querySelectorAll("[data-brandcount]").forEach(el=>el.textContent=names.length);
}

/* ---------- page: brand ---------- */
async function pageBrand(){
  const name=new URLSearchParams(location.search).get("b")||"";
  const grid=document.querySelector("[data-grid]");
  const hero=document.querySelector("[data-brand-hero]");
  if(grid)grid.innerHTML=skeletonGrid(4);
  try{ await FW.load(); }catch(e){ if(grid)grid.innerHTML=emptyState({title:"The catalogue did not load",body:"Reload the page and try again."}); return; }
  const items=FW.brands.get(name)||[];
  if(!items.length){
    document.title="Brand not found — Fenjan World";
    if(hero)hero.innerHTML=`<div></div><div><h1>We do not list that brand</h1><p>It may be spelled differently, or it may not be in the catalogue yet.</p><p style="margin-top:14px"><a class="btn btn--solid" href="brands.html">All brands</a></p></div>`;
    if(grid)grid.innerHTML="";
    return;
  }
  document.title=`${name} — Fenjan World`;
  document.querySelectorAll("[data-crumb]").forEach(el=>el.innerHTML=`<a href="index.html">Home</a><span>/</span><a href="brands.html">Brands</a><span>/</span><span>${esc(name)}</span>`);
  const sheetLogo=FW.brandLogo&&FW.brandLogo.get(name);
  const logo=sheetLogo?{icon:sheetLogo}:(typeof LOGOS!=="undefined"?LOGOS[name]:null);
  const secs=[...new Set(items.map(i=>i.sec))].map(k=>SECTIONS[k].label);
  if(hero)hero.innerHTML=`
    <div class="logo">${logo?`<img src="${logo.icon}" alt="${esc(name)}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:this.alt}))">`:`<span>${esc(name)}</span>`}</div>
    <div>
      <span class="eyebrow">${countLabel(items.length)} ${items.length===1?"product":"products"}</span>
      <h1>${esc(name)}</h1>
      <p>Everything we list from ${esc(name)}, in ${secs.join(" and ")}. Prices and links come from the seller.</p>
    </div>`;
  if(grid){grid.innerHTML=items.map(cardHTML).join("");bindSaves(grid);}
}

/* ---------- page: saved ---------- */
async function pageSaved(){
  const grid=document.querySelector("[data-grid]");
  const empty=document.querySelector("[data-empty]");
  try{ await FW.load(); }catch(e){ if(grid)grid.innerHTML=emptyState({title:"The catalogue did not load",body:"Reload the page and try again."}); return; }
  const ids=savedIds();
  const items=ids.map(id=>FW.byId.get(id)).filter(Boolean);
  if(!items.length){
    if(grid)grid.innerHTML="";
    if(empty)empty.innerHTML=emptyState({title:"Nothing saved yet",body:"Tap the heart on any product to keep it here. Saved items stay on this device, with no account needed.",cta:{href:"category.html?c=coffee",label:"Start with coffee"}});
    return;
  }
  if(empty)empty.innerHTML="";
  if(grid){grid.innerHTML=items.map(cardHTML).join("");bindSaves(grid);}
  document.querySelectorAll("[data-savedn]").forEach(el=>el.textContent=items.length);
}

/* ---------- page: quiz ---------- */
const QUIZ=[
  {k:"drink",q:"What is in your cup?",opts:[["Coffee","Espresso, filter, or something milky"],["Tea or matcha","Loose leaf, bags, matcha, hojicha"],["Either","I move between them"]]},
  {k:"taste",q:"How do you like it?",opts:[["Bright and fruity","Light roasts, floral teas"],["Deep and chocolatey","Dark roasts, strong brews"],["Soft and easy","Milky, mellow, low bitterness"]]},
  {k:"budget",q:"What are you spending?",opts:[["Under $25","A bag, a cup, a small tool"],["$25–$75","A grinder, a brewer, a gift"],["No limit","The machine that ends the search"]]}
];
async function pageQuiz(){
  const card=document.querySelector("[data-quiz]");
  const res=document.querySelector("[data-quiz-results]");
  try{ await FW.load(); }catch(e){ if(card)card.innerHTML=emptyState({title:"The catalogue did not load",body:"Reload the page and try again."}); return; }
  let step=0; const ans={};
  function draw(){
    if(step>=QUIZ.length){finish();return;}
    const q=QUIZ[step];
    card.innerHTML=`<span class="q-step">Question ${step+1} of ${QUIZ.length}</span>
      <h1>${esc(q.q)}</h1>
      <div class="q-opts">${q.opts.map(([label,sub])=>`<button class="q-opt" type="button" data-v="${esc(label)}">${esc(label)}<small>${esc(sub)}</small></button>`).join("")}</div>
      <div class="q-nav"><button class="btn btn--ghost" type="button" data-back ${step?"":"disabled"}>Back</button><span style="font-size:12px;color:var(--mute);align-self:center">No wrong answers</span></div>`;
    card.querySelectorAll("[data-v]").forEach(b=>b.addEventListener("click",()=>{ans[q.k]=b.dataset.v;step++;draw();}));
    const back=card.querySelector("[data-back]");
    if(back)back.addEventListener("click",()=>{if(step>0){step--;draw();}});
  }
  function finish(){
    const wantTea=ans.drink==="Tea or matcha";
    const sec=ans.drink==="Either"?null:(wantTea?"tea":"coffee");
    const TASTE={
      "Bright and fruity":["light","bright","fruity","floral","citrus","berry","natural","washed","kenya","ethiopia","jasmine","bergamot"],
      "Deep and chocolatey":["dark","chocolate","cocoa","espresso","intense","bold","mocha","roast","crema","syrup"],
      "Soft and easy":["milk","smooth","mellow","creamy","decaf","latte","instant","capsule","soft"]
    };
    const words=TASTE[ans.taste]||[];
    const inBand=v=>{
      if(ans.budget==="Under €25")return v<25;
      if(ans.budget==="€25–€75")return v>=25&&v<=75;
      return true;
    };
    let picks=FW.items.filter(i=>!sec||i.sec===sec);
    picks=picks.filter(i=>i.eur!=null?inBand(i.eur):(ans.budget?false:true));
    picks=picks.map(i=>{
      const hay=(i.name+" "+i.desc+" "+i.sub+" "+(i.brew||[]).join(" ")).toLowerCase();
      let s=0;
      words.forEach(w=>{ if(hay.indexOf(w)>=0)s+=3; });
      if(i.img)s+=1;
      if(i.inStock)s+=2;
      if(i.price&&i.price.value!=null)s+=1;
      return {i,s};
    }).sort((x,y)=>y.s-x.s).slice(0,8).map(x=>x.i);
    card.innerHTML=`<span class="q-step">Your result</span>
      <h1>${wantTea?"Start with these teas":"Start with these"}</h1>
      <p style="color:var(--mute);margin-bottom:18px">Picked from ${esc(ans.drink||"the catalogue")}, ${esc((ans.taste||"").toLowerCase())}, ${esc((ans.budget||"").toLowerCase())}.</p>
      <div class="q-nav"><button class="btn btn--ghost" type="button" data-again>Start again</button><a class="btn btn--solid" href="category.html?c=${sec||"coffee"}">See the category</a></div>`;
    card.querySelector("[data-again]").addEventListener("click",()=>{step=0;for(const k in ans)delete ans[k];draw();});
    if(res){res.innerHTML=picks.map(cardHTML).join("");bindSaves(res);}
  }
  draw();
}

/* ---------- page: gifts ---------- */
async function pageGifts(){
  const root=document.querySelector("[data-gifts]");
  if(!root)return;
  try{ await FW.load(); }catch(e){ root.innerHTML=emptyState({title:"The catalogue did not load",body:"Reload the page and try again."}); return; }
  const cur=FW.bandCurrency||"";
  const code="EUR";
  const sym=/^[$£€]$/.test(code);
  const n=v=>sym?code+v:code+" "+v;
  const BANDS=[
    ["under25","Under "+n(25),"A bag of beans, a cup, a small tool. The gift that does not need an occasion."],
    ["25to75","Between "+n(25)+" and "+n(75),"A brewer, a grinder, a good teapot. The usual ground for a present."],
    ["over75","Over "+n(75),"The machine they would not buy themselves."]
  ];
  const rank=i=>(i.inStock?1:0)+(i.img?2:0)+(i.eur!=null?2:0);
  let html="";
  BANDS.forEach(([key,title,blurb])=>{
    const rows=FW.items.filter(i=>priceBand(i)===key).sort((x,y)=>rank(y)-rank(x)).slice(0,8);
    if(!rows.length)return;
    html+=`<section class="shelf">
      <div class="shelf-head"><div><span class="eyebrow">GIFTS</span><h2>${esc(title)}</h2><p>${esc(blurb)}</p></div>
      <a class="more" href="category.html?c=gifts&price=${key}">See all <span aria-hidden="true">→</span></a></div>
      <div class="grid">${rows.map(cardHTML).join("")}</div>
    </section>`;
  });
  if(!html)html=emptyState({title:"No priced products yet",body:"The gift shelves are built from prices. As soon as the sheet carries a price and a currency, they fill in.",cta:{href:"category.html?c=gifts",label:"Browse the catalogue"}});
  root.innerHTML=html;
  bindSaves(root);
}

/* ---------- sign up ---------- */
function initSignup(){
  const form=document.querySelector("[data-signup]");
  if(!form)return;
  const mail=form.querySelector('input[name="email"]');
  const consent=form.querySelector("[data-consent]");
  const submit=form.querySelector("[data-submit]");
  const eMail=form.querySelector("[data-err-email]");
  const eConsent=form.querySelector("[data-err-consent]");
  const done=document.querySelector("[data-done]");
  const gate=()=>{ submit.disabled=!(consent.checked && mail.value.trim()); };
  mail.addEventListener("input",gate);
  consent.addEventListener("change",gate);
  gate();
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    eMail.textContent=""; eConsent.textContent="";
    const email=mail.value.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ eMail.textContent="That address does not look complete."; mail.focus(); return; }
    if(!consent.checked){ eConsent.textContent="Tick the box so we know it is alright to write to you."; return; }
    submit.disabled=true; submit.textContent="Signing you up…";
    try{
      const res=await fetch(SIGNUP_ENDPOINT,{method:"POST",headers:{Accept:"application/json"},body:new FormData(form)});
      if(!res.ok)throw new Error("status "+res.status);
      form.hidden=true; done.hidden=false; done.scrollIntoView({block:"center"});
    }catch(err){
      submit.disabled=false; submit.textContent="Sign up";
      eConsent.textContent="That did not go through. Try again in a moment.";
    }
  });
}

/* ---------- boot ---------- */
document.addEventListener("DOMContentLoaded",()=>{
  initHeader();
  const page=document.body.dataset.page;
  if(page==="home")pageHome();
  ensureBrewersNav();
  if(document.querySelector("[data-lux]")){ FW.load().then(luxBand).catch(function(){}); }
  if(page==="category")pageCategory();
  if(page==="product")pageProduct();
  if(page==="brands")pageBrands();
  if(typeof newYear==="function")newYear();
  if(typeof markNav==="function")markNav();
  if(typeof seo==="function")seo();
  if(page==="brand")pageBrand();
  if(page==="saved")pageSaved();
  if(page==="quiz")pageQuiz();
  if(page==="signup")initSignup();
  if(page==="gifts")pageGifts();
});
