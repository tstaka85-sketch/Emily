// Emily subscription paywall (native iOS only; web preview unblocked)
// ---- Subscription paywall (native iOS only; never blocks the web/Space preview) ----
// Product: com.tony.emily.monthly — 3 days free (Apple introductory offer),
// then GBP 4.99/month auto-renewing. Price/title shown from StoreKit data.
// Plugin: @capgo/native-purchases v8 (StoreKit 2), called via the Capacitor
// bridge so no bundler/import is needed in this plain script.
(function(){
  var PRODUCT_ID="com.tony.emily.monthly";
  var CACHE_KEY="emily-sub-expiry-v1";
  // Emily privacy page, in the public elsons-games-privacy repo (emily.md).
  var PRIVACY_URL="https://github.com/tstaka85-sketch/elsons-games-privacy/blob/main/emily.md";
  var TERMS_URL="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"; // Apple standard EULA

  var Cap=window.Capacitor;
  function isNativeIOS(){
    try{
      if(!Cap) return false;
      var native=typeof Cap.isNativePlatform==="function"?Cap.isNativePlatform():!!(Cap.Plugins||Cap.nativePromise);
      var platform=typeof Cap.getPlatform==="function"?Cap.getPlatform():"";
      return !!native&&platform==="ios";
    }catch(e){return false;}
  }
  if(!isNativeIOS()) return; // web / Space preview: play freely, no paywall

  function call(method,opts){
    var plugin=Cap.Plugins&&Cap.Plugins.NativePurchases;
    if(plugin&&typeof plugin[method]==="function") return plugin[method](opts||{});
    if(typeof Cap.nativePromise==="function") return Cap.nativePromise("NativePurchases",method,opts||{});
    return Promise.reject(new Error("Purchases plugin not available"));
  }
  function cachedExpiry(){try{var v=localStorage.getItem(CACHE_KEY);return v?Date.parse(v):0;}catch(e){return 0;}}
  function cacheExpiry(iso){try{if(iso)localStorage.setItem(CACHE_KEY,iso);}catch(e){}}
  function clearCache(){try{localStorage.removeItem(CACHE_KEY);}catch(e){}}
  function isActivePurchase(p){
    if(!p||p.productIdentifier!==PRODUCT_ID) return false;
    if(p.revocationDate) return false;
    if(p.isActive===false) return false;
    if(p.expirationDate&&Date.parse(p.expirationDate)<=Date.now()) return false;
    return true;
  }
  function checkEntitlement(){
    return call("getPurchases",{productType:"subs",onlyCurrentEntitlements:true}).then(function(res){
      var list=(res&&res.purchases)||[];
      var active=null;
      for(var i=0;i<list.length;i++){if(isActivePurchase(list[i])){active=list[i];break;}}
      if(active){cacheExpiry(active.expirationDate);}else{clearCache();}
      return active;
    });
  }

  var overlay=null,els={};
  // Parental gate (Apple Kids rules 1.3 / 5.1.4): a grown-up must answer
  // before a purchase starts or a web link opens.
  var WORDS=["","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve"];
  function parentGate(onPass){
    var a=3+Math.floor(Math.random()*9), b=3+Math.floor(Math.random()*9), ans=a*b;
    var g=el("div","position:fixed;inset:0;z-index:2147483647;background:rgba(20,0,30,.85);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;");
    var box=el("div","background:#fff;color:#222;border-radius:20px;padding:22px;max-width:360px;width:100%;text-align:center;font-family:-apple-system,system-ui,sans-serif;");
    box.appendChild(el("div","font-size:22px;font-weight:800;margin-bottom:6px;","Ask a grown-up"));
    box.appendChild(el("div","font-size:17px;margin-bottom:14px;","What is "+WORDS[a]+" times "+WORDS[b]+"?"));
    var opts=[ans];[ans+a,ans-b,ans+7,ans+1,ans-2].forEach(function(v){if(opts.length<4&&opts.indexOf(v)<0)opts.push(v);});opts.sort(function(){return Math.random()-.5});
    opts.forEach(function(v){
      var btn=el("button","display:block;width:100%;padding:14px;margin:6px 0;border:0;border-radius:14px;background:#8b5cf6;color:#fff;font-size:20px;font-weight:800;",String(v));
      btn.addEventListener("click",function(){g.parentNode&&g.parentNode.removeChild(g);if(v===ans)onPass();});
      box.appendChild(btn);
    });
    var c=el("button","display:block;width:100%;padding:12px;margin-top:8px;border:0;background:transparent;color:#666;font-size:16px;","Cancel");
    c.addEventListener("click",function(){g.parentNode&&g.parentNode.removeChild(g);});
    box.appendChild(c); g.appendChild(box); document.body.appendChild(g);
  }

  function el(tag,css,text){var e=document.createElement(tag);if(css)e.style.cssText=css;if(text)e.textContent=text;return e;}
  function setStatus(msg){if(els.status)els.status.textContent=msg||"";}
  function setBusy(busy){
    [els.subscribe,els.restore,els.retry].forEach(function(b){if(b)b.disabled=!!busy;});
    if(els.subscribe)els.subscribe.style.opacity=busy?"0.6":"1";
  }
  function unlock(){if(overlay&&overlay.parentNode)overlay.parentNode.removeChild(overlay);overlay=null;}

  function periodText(period){
    if(!period) return "month";
    var n=period.numberOfUnits||1,u=period.unitString||"month";
    return n>1?(n+" "+u+"s"):u;
  }
  function applyProduct(product){
    if(!product) return;
    var price=product.priceString||"£4.99";
    var per=periodText(product.subscriptionPeriod);
    if(product.title) els.title.textContent=product.title;
    var intro=product.introductoryPrice;
    // Plugin enum: 0=unknown (no intro offer), 1=ineligible, 2=eligible.
    var eligible=product.introEligibility!==1;
    // Free trial: paymentMode 0 = freeTrial; price may arrive as number or
    // string depending on bridge serialisation, so coerce before comparing.
    var isFreeTrial=!!intro&&(intro.paymentMode===0||Number(intro.price)===0);
    var trial=null;
    if(isFreeTrial&&eligible){
      trial=periodText(intro.subscriptionPeriod);
      els.headline.textContent=trial+" FREE, then "+price+"/"+per;
      els.subscribe.textContent="Start "+trial+" free trial";
    }else{
      els.headline.textContent=price+"/"+per;
      els.subscribe.textContent="Subscribe — "+price+"/"+per;
    }
    els.termsLine.textContent=(trial?("Free for "+trial+", then "+price+" per "+per+". "):"")+"Subscription auto-renews at "+price+" per "+per+" unless cancelled at least 24 hours before the end of the current period. Cancel anytime in Settings > your name > Subscriptions. Payment is charged to your Apple ID account.";
  }
  function loadProduct(){
    setStatus("Loading subscription…");
    return call("getProducts",{productIdentifiers:[PRODUCT_ID],productType:"subs"}).then(function(res){
      var products=(res&&res.products)||[];
      var product=null;
      for(var i=0;i<products.length;i++){if(products[i].identifier===PRODUCT_ID){product=products[i];break;}}
      if(!product) throw new Error("Product not found");
      applyProduct(product);
      els.subscribe.style.display="block";
      els.retry.style.display="none";
      setStatus("");
    }).catch(function(){
      els.subscribe.style.display="none";
      els.retry.style.display="block";
      setStatus("Could not load the subscription. Check your internet connection and tap Retry.");
    });
  }
  function onSubscribe(){
    setBusy(true);setStatus("");
    call("purchaseProduct",{productIdentifier:PRODUCT_ID,productType:"subs"}).then(function(tx){
      if(tx&&tx.expirationDate)cacheExpiry(tx.expirationDate);
      return checkEntitlement().catch(function(){return tx;});
    }).then(function(active){
      setBusy(false);
      if(active){unlock();}
      else setStatus("Purchase finished but subscription not active yet. Tap Restore Purchases.");
    }).catch(function(err){
      setBusy(false);
      var msg=String((err&&(err.message||err.code))||err||"");
      if(/cancel/i.test(msg)) setStatus("Purchase cancelled. You have not been charged.");
      else setStatus("Purchase could not be completed. Please try again.");
    });
  }
  function onRestore(){
    setBusy(true);setStatus("Restoring…");
    call("restorePurchases",{}).then(checkEntitlement).then(function(active){
      setBusy(false);
      if(active){unlock();}
      else setStatus("No active subscription found for this Apple ID.");
    }).catch(function(){
      setBusy(false);
      setStatus("Restore failed. Check your internet connection and try again.");
    });
  }
  function buildOverlay(){
    overlay=el("div","position:fixed;inset:0;z-index:2147483647;background:linear-gradient(180deg,#ff4f8b,#8b5cf6);color:#fff;display:flex;align-items:center;justify-content:center;font-family:-apple-system,system-ui,sans-serif;padding:20px;box-sizing:border-box;overflow:auto;");
    var card=el("div","max-width:420px;width:100%;text-align:center;");
    card.appendChild(el("div","font-size:54px;line-height:1;","🎮"));
    els.title=el("h1","font-size:28px;margin:14px 0 6px;","Emily");
    card.appendChild(els.title);
    els.headline=el("div","font-size:30px;font-weight:800;margin:10px 0;","3 days FREE, then £4.99/month");
    card.appendChild(els.headline);
    card.appendChild(el("p","font-size:17px;line-height:1.45;margin:8px 0;","Play all 4 games: Cooking, Tag, Hide and Seek and Styling, plus Play Together with family and friends."));
    els.subscribe=el("button","display:block;width:100%;padding:17px;margin:18px 0 10px;border:0;border-radius:16px;background:#ffb703;color:#1a1a1a;font-size:20px;font-weight:800;","Start 3 days free trial");
    els.subscribe.addEventListener("click",function(){parentGate(onSubscribe);});
    card.appendChild(els.subscribe);
    els.retry=el("button","display:none;width:100%;padding:17px;margin:18px 0 10px;border:0;border-radius:16px;background:#ffb703;color:#1a1a1a;font-size:20px;font-weight:800;","Retry");
    els.retry.addEventListener("click",function(){loadProduct();checkEntitlement().then(function(a){if(a)unlock();}).catch(function(){});});
    card.appendChild(els.retry);
    els.restore=el("button","display:block;width:100%;padding:14px;margin:0 0 12px;border:2px solid rgba(255,255,255,.7);border-radius:16px;background:transparent;color:#fff;font-size:17px;font-weight:700;","Restore Purchases");
    els.restore.addEventListener("click",onRestore);
    card.appendChild(els.restore);
    els.status=el("p","min-height:22px;font-size:15px;color:#ffd166;margin:6px 0;","");
    card.appendChild(els.status);
    els.termsLine=el("p","font-size:12.5px;line-height:1.5;color:rgba(255,255,255,.85);margin:10px 0;","Subscription auto-renews at £4.99 per month unless cancelled at least 24 hours before the end of the current period. Cancel anytime in Settings > your name > Subscriptions. Payment is charged to your Apple ID account.");
    card.appendChild(els.termsLine);
    var links=el("p","font-size:13px;margin:8px 0 0;");
    function gatedLink(text,url){
      var a=el("a","color:#9fd8ff;",text);a.href=url;a.target="_blank";a.rel="noopener";
      a.addEventListener("click",function(e){e.preventDefault();parentGate(function(){window.open(url,"_blank");});});
      return a;
    }
    var t=gatedLink("Terms of Use",TERMS_URL);
    var p=gatedLink("Privacy Policy",PRIVACY_URL);
    links.appendChild(t);links.appendChild(document.createTextNode("  ·  "));links.appendChild(p);
    card.appendChild(links);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }
  function start(){
    // Offline grace: a previously verified subscription that has not expired
    // unlocks immediately, even with no connection.
    if(cachedExpiry()>Date.now()){checkEntitlement().catch(function(){});return;}
    buildOverlay();
    loadProduct();
    checkEntitlement().then(function(active){if(active)unlock();}).catch(function(){
      setStatus("Could not check your subscription. Check your internet connection and tap Retry.");
      els.retry.style.display="block";
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);
  else start();
})();
