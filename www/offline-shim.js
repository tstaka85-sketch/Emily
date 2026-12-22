// Emily subscription paywall (native iOS only; web preview unblocked)
// ---- Subscription paywall (native iOS only; never blocks the web/Space preview) ----
// Product: com.tony.emily.monthly — GBP 4.99/month auto-renewing.
// Model (v1.1): everyone plays free for the first 3 days from the app's
// first launch (tracked on-device, no server); after that a subscription
// is required. The free 3 days happen in-app before the paywall is ever
// shown, so the paywall never promises a further free trial, even if
// StoreKit still reports an introductory offer. Price/title shown from
// StoreKit data.
// Plugin: @capgo/native-purchases v8 (StoreKit 2), called via the Capacitor
// bridge so no bundler/import is needed in this plain script.
(function(){
  var PRODUCT_ID="com.tony.emily.monthly";
  var CACHE_KEY="emily-sub-expiry-v1";
  var FIRST_LAUNCH_KEY="emily-games-first-launch-v1";
  var FREE_MS=72*60*60*1000; // 3 days of free play from first launch
  // Privacy Policy is shown INSIDE the app (see showPrivacy below) — no
  // browser, no website, no external URL.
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
  // First-ever launch, recorded on-device the first time this runs and kept
  // in the same localStorage as the entitlement cache, so it survives
  // restarts. If storage is unavailable we return "now", which errs on the
  // side of free play rather than locking anyone out.
  function firstLaunchAt(){
    try{
      var v=localStorage.getItem(FIRST_LAUNCH_KEY);
      var t=v?Date.parse(v):0;
      if(!t||isNaN(t)){
        t=Date.now();
        try{localStorage.setItem(FIRST_LAUNCH_KEY,new Date(t).toISOString());}catch(e){}
      }
      return t;
    }catch(e){return Date.now();}
  }
  function inFreePeriod(){return Date.now()-firstLaunchAt()<FREE_MS;}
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

  var overlay=null,privacyOverlay=null,els={};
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
    // No trial promise: the free 3 days happen in-app before this paywall
    // is ever shown, so never promise a further free trial here, even if
    // StoreKit still reports an introductory offer.
    els.headline.textContent="Your free 3 days are finished — keep playing for "+price+"/"+per;
    els.subscribe.textContent="Subscribe — "+price+"/"+per;
    els.termsLine.textContent="Subscription auto-renews at "+price+" per "+per+" unless cancelled at least 24 hours before the end of the current period. Cancel anytime in iPhone Settings > Apple ID > Subscriptions. Payment is charged to your Apple ID account.";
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
  function hidePrivacy(){
    if(privacyOverlay&&privacyOverlay.parentNode)privacyOverlay.parentNode.removeChild(privacyOverlay);
    privacyOverlay=null;
  }
  function showPrivacy(){
    if(privacyOverlay){privacyOverlay.style.display="block";return;}
    privacyOverlay=el("div","position:fixed;inset:0;z-index:2147483647;background:linear-gradient(180deg,#ff4f8b,#8b5cf6);color:#fff;display:block;font-family:-apple-system,system-ui,sans-serif;padding:20px;box-sizing:border-box;overflow-y:auto;-webkit-overflow-scrolling:touch;");
    var card=el("div","max-width:420px;width:100%;margin:0 auto;text-align:left;box-sizing:border-box;");
    var close=el("button","display:block;width:100%;padding:16px;margin:0 0 18px;border:0;border-radius:16px;background:#fff;color:#1a1a1a;font-size:20px;font-weight:800;","✕ Close");
    close.type="button";
    close.addEventListener("click",hidePrivacy);
    card.appendChild(close);
    card.appendChild(el("h1","font-size:30px;margin:6px 0 14px;text-align:center;","Privacy Policy"));
    var lines=[
      "Emily does not collect any personal data.",
      "We do not collect, store, or share your information.",
      "No account or sign-in is needed.",
      "No adverts and no tracking.",
      "Game progress and settings are saved only on your device.",
      "Subscriptions and payments are handled by Apple; we never see your payment details.",
      "Questions about privacy? Email tstaka85@gmail.com"
    ];
    for(var i=0;i<lines.length;i++){
      card.appendChild(el("p","font-size:17px;line-height:1.5;margin:0 0 14px;",lines[i]));
    }
    var closeBottom=el("button","display:block;width:100%;padding:16px;margin:8px 0 24px;border:0;border-radius:16px;background:#ffb703;color:#1a1a1a;font-size:20px;font-weight:800;","Close");
    closeBottom.type="button";
    closeBottom.addEventListener("click",hidePrivacy);
    card.appendChild(closeBottom);
    privacyOverlay.appendChild(card);
    document.body.appendChild(privacyOverlay);
  }
  function buildOverlay(){
    overlay=el("div","position:fixed;inset:0;z-index:2147483647;background:linear-gradient(180deg,#ff4f8b,#8b5cf6);color:#fff;display:flex;align-items:center;justify-content:center;font-family:-apple-system,system-ui,sans-serif;padding:20px;box-sizing:border-box;overflow:auto;");
    var card=el("div","max-width:420px;width:100%;text-align:center;");
    card.appendChild(el("div","font-size:54px;line-height:1;","🎮"));
    els.title=el("h1","font-size:28px;margin:14px 0 6px;","Emily");
    card.appendChild(els.title);
    els.headline=el("div","font-size:30px;font-weight:800;margin:10px 0;","Your free 3 days are finished — keep playing for £4.99/month");
    card.appendChild(els.headline);
    card.appendChild(el("p","font-size:17px;line-height:1.45;margin:8px 0;","Play all 4 games: Cooking, Tag, Hide and Seek and Styling, plus Play Together with family and friends."));
    els.subscribe=el("button","display:block;width:100%;padding:17px;margin:18px 0 10px;border:0;border-radius:16px;background:#ffb703;color:#1a1a1a;font-size:20px;font-weight:800;","Subscribe — £4.99/month");
    els.subscribe.addEventListener("click",onSubscribe);
    card.appendChild(els.subscribe);
    els.retry=el("button","display:none;width:100%;padding:17px;margin:18px 0 10px;border:0;border-radius:16px;background:#ffb703;color:#1a1a1a;font-size:20px;font-weight:800;","Retry");
    els.retry.addEventListener("click",function(){loadProduct();checkEntitlement().then(function(a){if(a)unlock();}).catch(function(){});});
    card.appendChild(els.retry);
    els.restore=el("button","display:block;width:100%;padding:14px;margin:0 0 12px;border:2px solid rgba(255,255,255,.7);border-radius:16px;background:transparent;color:#fff;font-size:17px;font-weight:700;","Restore Purchases");
    els.restore.addEventListener("click",onRestore);
    card.appendChild(els.restore);
    els.status=el("p","min-height:22px;font-size:15px;color:#ffd166;margin:6px 0;","");
    card.appendChild(els.status);
    els.termsLine=el("p","font-size:12.5px;line-height:1.5;color:rgba(255,255,255,.85);margin:10px 0;","Subscription auto-renews at £4.99 per month unless cancelled at least 24 hours before the end of the current period. Cancel anytime in iPhone Settings > Apple ID > Subscriptions. Payment is charged to your Apple ID account.");
    card.appendChild(els.termsLine);
    var links=el("p","font-size:13px;margin:8px 0 0;");
    var t=el("a","color:#9fd8ff;","Terms of Use");t.href=TERMS_URL;t.target="_blank";t.rel="noopener";
    var p=el("button","background:none;border:0;padding:0;color:#9fd8ff;font:inherit;text-decoration:underline;cursor:pointer;","Privacy Policy");p.type="button";p.addEventListener("click",function(ev){if(ev&&ev.preventDefault)ev.preventDefault();showPrivacy();});
    links.appendChild(t);links.appendChild(document.createTextNode("  ·  "));links.appendChild(p);
    card.appendChild(links);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }
  function start(){
    // Entitlement first: a previously verified subscription that has not
    // expired unlocks immediately, even with no connection. Existing
    // subscribers are never shown the paywall.
    if(cachedExpiry()>Date.now()){checkEntitlement().catch(function(){});return;}
    // Free play: the first 3 days from the app's first-ever launch are free
    // for everyone — no paywall, no subscription screen. The entitlement
    // check still runs quietly so a subscriber's offline cache stays fresh.
    if(inFreePeriod()){checkEntitlement().catch(function(){});return;}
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
