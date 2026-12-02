/* PDF.js renderer and automatic translation pop-up, touch-friendly for iPad. */
if(!window.pdfjsLib){alert("PDF.js tidak berhasil dimuat. Periksa koneksi internet lalu muat ulang halaman.");}
else pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const $=id=>document.getElementById(id);
const defaults={source:"en",target:"id",provider:"mymemory",readerMode:"hybrid",ocrLanguages:"eng+ind"};
let ocrWorkerPromise=null;
let pdfDoc=null,currentPage=1,scale=1.2,fileKey="",selectedText="",translatedText="",requestId=0,translateTimer=null,lastSelection="";
const loadObj=(key,def)=>{try{return JSON.parse(localStorage.getItem(key)||"null")??def}catch{return def}};
const saveObj=(key,val)=>localStorage.setItem(key,JSON.stringify(val));
function settings(){return {...defaults,...loadObj("pdftr-settings",{})};}
function status(t){$("status").textContent=t||"";}
function updatePager(){ $("pageStatus").textContent=pdfDoc?`${currentPage} / ${pdfDoc.numPages}`:"0 / 0";$("prevPage").disabled=!pdfDoc||currentPage<=1;$("nextPage").disabled=!pdfDoc||currentPage>=pdfDoc.numPages;}
async function openFile(file){
 if(!file)return;if(!file.name.toLowerCase().endsWith(".pdf")){alert("Pilih file PDF.");return;}
 try{
 $("fileLabel").textContent=file.name;$("welcome").hidden=true;$("documentArea").hidden=false;$("pages").innerHTML='<div class="page-loading">Membuka PDF…</div>';
 const buffer=await file.arrayBuffer();pdfDoc=await pdfjsLib.getDocument({data:buffer}).promise;fileKey=`${file.name}:${file.size}:${file.lastModified}`;
 const last=loadObj("pdftr-lastpages",{});currentPage=Math.min(Math.max(1,last[fileKey]||1),pdfDoc.numPages);await renderPage(currentPage);
 }catch(e){console.error(e);alert("PDF tidak dapat dibuka. Coba file PDF lain.");}
}

async function getOcrWorker(language){
 const lang=language||settings().ocrLanguages||"eng+ind";
 if(!window.Tesseract)throw new Error("Mesin OCR belum dimuat. Periksa koneksi internet.");
 if(!ocrWorkerPromise){
   ocrWorkerPromise=Tesseract.createWorker(lang,1,{logger:m=>{
     if(m.status==="recognizing text"){
       const p=$("ocrProgress");if(p){p.hidden=false;p.value=m.progress||0;}
     }
   }});
 }
 return ocrWorkerPromise;
}
async function renderPage(n,forceOcr=false){
 if(!pdfDoc)return;currentPage=n;
 const page=await pdfDoc.getPage(n),viewport=page.getViewport({scale});
 const wrap=document.createElement("div");wrap.className="page-wrap";wrap.style.width=viewport.width+"px";
 const canvas=document.createElement("canvas");canvas.className="page-canvas";canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=viewport.width+"px";canvas.style.height=viewport.height+"px";wrap.appendChild(canvas);
 const layer=document.createElement("div");layer.className="textLayer compatibility-layer";layer.style.width=viewport.width+"px";layer.style.height=viewport.height+"px";wrap.appendChild(layer);
 $("pages").replaceChildren(wrap);await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
 const content=await page.getTextContent();
 const chars=(content.items||[]).reduce((a,x)=>a+(x.str||"").trim().length,0);
 const mode=settings().readerMode||"hybrid";
 const useOcr=forceOcr||mode==="ocr"||(mode==="hybrid"&&chars<25);
 if(useOcr){
   status("Mengenali teks halaman dengan OCR…");
   try{
     const ocrScale=Math.max(2,scale*1.7),ov=page.getViewport({scale:ocrScale});
     const oc=document.createElement("canvas");oc.width=Math.ceil(ov.width);oc.height=Math.ceil(ov.height);
     await page.render({canvasContext:oc.getContext("2d"),viewport:ov}).promise;
     const worker=await getOcrWorker();
     const result=await worker.recognize(oc);
     const ratio=viewport.width/oc.width;
     for(const w of (result.data.words||[])){
       const txt=(w.text||"").trim(),b=w.bbox;if(!txt||!b||!/[\p{L}\p{N}]/u.test(txt))continue;
       const span=document.createElement("span");span.className="ocr-word";span.textContent=txt;
       span.style.left=(b.x0*ratio)+"px";span.style.top=(b.y0*ratio)+"px";
       span.style.width=Math.max(2,(b.x1-b.x0)*ratio)+"px";span.style.height=Math.max(8,(b.y1-b.y0)*ratio)+"px";
       span.style.fontSize=Math.max(8,(b.y1-b.y0)*ratio*.8)+"px";layer.appendChild(span);
     }
     status(`OCR halaman ${n} selesai.`);
   }catch(e){console.error(e);status("OCR gagal: "+e.message);}
 }else{
   if(typeof pdfjsLib.renderTextLayer==="function"){
     const task=pdfjsLib.renderTextLayer({textContent:content,container:layer,viewport,textDivs:[]});await task.promise;
   }else{
     for(const item of content.items){if(!item.str)continue;const tx=pdfjsLib.Util.transform(viewport.transform,item.transform);const span=document.createElement("span");span.textContent=item.str;span.style.left=tx[4]+"px";span.style.top=(tx[5]-Math.abs(tx[3]||tx[0])*.8)+"px";span.style.fontSize=Math.max(1,Math.hypot(tx[2],tx[3]))+"px";layer.appendChild(span);}
   }
   status(`Halaman dibaca dengan teks PDF (${chars} karakter).`);
 }
 updatePager();const last=loadObj("pdftr-lastpages",{});last[fileKey]=currentPage;saveObj("pdftr-lastpages",last);
}
$("fileInput").addEventListener("change",e=>openFile(e.target.files[0]));$("welcomeFile").addEventListener("change",e=>openFile(e.target.files[0]));
$("prevPage").addEventListener("click",()=>{if(currentPage>1)renderPage(currentPage-1)});$("nextPage").addEventListener("click",()=>{if(pdfDoc&&currentPage<pdfDoc.numPages)renderPage(currentPage+1)});
$("zoomIn").addEventListener("click",()=>{if(pdfDoc){scale=Math.min(2.5,scale+.15);renderPage(currentPage)}});$("zoomOut").addEventListener("click",()=>{if(pdfDoc){scale=Math.max(.65,scale-.15);renderPage(currentPage)}});

function selectedRange(){
 const sel=window.getSelection();
 if(!sel||!sel.toString().trim()||!sel.rangeCount)return null;
 try{return sel.getRangeAt(0).cloneRange()}catch{return null}
}
function rangeIsInPdf(range){
 if(!range)return false;
 const node=range.commonAncestorContainer;
 const el=node?.nodeType===1?node:node?.parentElement;
 return !!el?.closest?.(".textLayer");
}
function placePopup(range){
 const rect=range?.getBoundingClientRect();if(!rect)return;
 const pop=$("selectionPopup");pop.hidden=false;
 const width=Math.min(310,window.innerWidth-16);
 const left=Math.max(8,Math.min(rect.left+(rect.width/2)-(width/2),window.innerWidth-width-8));
 let top=rect.top-160;if(top<8)top=Math.min(rect.bottom+12,window.innerHeight-180);
 pop.style.left=left+"px";pop.style.top=Math.max(8,top)+"px";
}
function commitSelection(range,text){
 text=(text||"").replace(/\s+/g," ").trim();
 if(!range||!rangeIsInPdf(range)||!text)return;
 // Abaikan seleksi yang hanya berupa nomor halaman/tanda baca.
 if(!/[\p{L}]/u.test(text)){
   invalidateSelection("Pilih kata atau kalimat, bukan angka atau simbol.");
   return;
 }
 if(text.length>450){
   invalidateSelection("Pilihan terlalu panjang. Pilih bagian yang lebih pendek.");
   $("popupSelection").textContent="Pilihan terlalu panjang";
   $("popupTranslation").textContent="Pilih satu kalimat atau bagian teks (maksimal 450 karakter).";
   placePopup(range);return;
 }
 selectedText=text;lastSelection=text;translatedText="";requestId++;
 $("selectedText").textContent=text;$("translationText").textContent="Terjemahan akan muncul di sini.";
 $("popupSelection").textContent=text;$("popupTranslation").textContent="Menerjemahkan…";
 $("speakBtn").disabled=true;$("copyBtn").disabled=true;$("favoriteBtn").disabled=true;
 placePopup(range);clearTimeout(translateTimer);
 const requestedText=text, requestAtCommit=requestId;
 translateTimer=setTimeout(()=>{if(requestAtCommit===requestId&&selectedText===requestedText)translateText(requestedText);},450);
}
function invalidateSelection(message){
 clearTimeout(translateTimer);requestId++;selectedText="";translatedText="";
 $("selectedText").textContent=message;$("translationText").textContent="Terjemahan akan muncul di sini.";
 $("popupTranslation").textContent=message;
 $("speakBtn").disabled=true;$("copyBtn").disabled=true;$("favoriteBtn").disabled=true;
}
function readCurrentSelection(){
 const range=selectedRange();const text=window.getSelection()?.toString()||"";
 if(range&&rangeIsInPdf(range)&&text.trim())commitSelection(range,text);
}
let selectionDebounce=null;
let activeTouch=null;
let suppressSelectionChangeUntil=0;
// Mac/desktop: use the browser's final native text selection.
document.addEventListener("selectionchange",()=>{
 if(activeTouch||Date.now()<suppressSelectionChangeUntil)return;
 clearTimeout(selectionDebounce);
 selectionDebounce=setTimeout(readCurrentSelection,180);
});
let mouseDownPoint=null;
document.addEventListener("mousedown",e=>{
 mouseDownPoint={x:e.clientX,y:e.clientY,time:Date.now()};
});
document.addEventListener("mouseup",e=>{
 if(activeTouch)return;
 const start=mouseDownPoint;mouseDownPoint=null;
 const moved=start?Math.hypot(e.clientX-start.x,e.clientY-start.y):999;
 const target=document.elementFromPoint(e.clientX,e.clientY);
 const ocrWord=target?.closest?.(".ocr-word");
 // On OCR pages, a simple click must select only the word under the pointer.
 // Do not reuse a previous browser selection or allow a whole-line selection.
 if(ocrWord && moved<6 && start && Date.now()-start.time<700){
   const exact=document.createRange();exact.selectNodeContents(ocrWord);
   const sel=window.getSelection();sel?.removeAllRanges();sel?.addRange(exact);
   commitSelection(exact,ocrWord.textContent||"");
   suppressSelectionChangeUntil=Date.now()+500;
   return;
 }
 setTimeout(readCurrentSelection,80);
});
function caretRangeAtPoint(x,y){
 let range=null;
 if(document.caretPositionFromPoint){
   const pos=document.caretPositionFromPoint(x,y);
   if(pos){range=document.createRange();range.setStart(pos.offsetNode,pos.offset);range.collapse(true);}
 }else if(document.caretRangeFromPoint){range=document.caretRangeFromPoint(x,y);}
 return range&&rangeIsInPdf(range)?range:null;
}
function wordRangeAtPoint(x,y){
 // OCR compatibility layer provides one positioned span per recognized word.
 // Hit-test that exact box first; caret APIs can otherwise return a neighboring
 // word or a stale offset on iPad Safari.
 const hit=document.elementFromPoint(x,y);
 const ocrWord=hit?.closest?.(".ocr-word");
 if(ocrWord){
   const exact=document.createRange();exact.selectNodeContents(ocrWord);
   return exact;
 }
 const caret=caretRangeAtPoint(x,y);if(!caret)return null;
 const node=caret.startContainer;
 if(node.nodeType!==Node.TEXT_NODE)return null;
 const value=node.textContent||"";if(!value.length)return null;
 let offset=Math.min(caret.startOffset,value.length-1);
 const isWord=ch=>/[\p{L}\p{N}_'-]/u.test(ch);
 if(!isWord(value[offset])&&offset>0&&isWord(value[offset-1]))offset--;
 if(!isWord(value[offset]))return null;
 let a=offset,b=offset+1;
 while(a>0&&isWord(value[a-1]))a--;
 while(b<value.length&&isWord(value[b]))b++;
 const word=document.createRange();word.setStart(node,a);word.setEnd(node,b);
 return word.toString().trim()?word:null;
}
function pointInsidePdf(target){
 return !!target?.closest?.(".textLayer");
}
document.addEventListener("touchstart",e=>{
 const t=e.changedTouches?.[0];
 activeTouch=t?{x:t.clientX,y:t.clientY,start:Date.now(),target:e.target}:null;
 if(!$("selectionPopup").contains(e.target)&&!pointInsidePdf(e.target))$("selectionPopup").hidden=true;
},{passive:true});
document.addEventListener("touchend",e=>{
 const touch=e.changedTouches?.[0], gesture=activeTouch;activeTouch=null;
 if(!touch||!gesture)return;
 const dx=touch.clientX-gesture.x,dy=touch.clientY-gesture.y;
 const moved=Math.hypot(dx,dy);
 const duration=Date.now()-gesture.start;
 // Suppress late iPadOS selectionchange events from the same gesture.
 suppressSelectionChangeUntil=Date.now()+900;
 if(moved<14&&duration<500){
   // Short tap: deliberately choose exactly one word under the finger,
   // rather than reusing a stale native selection from a previous gesture.
   const wordRange=wordRangeAtPoint(touch.clientX,touch.clientY);
   if(wordRange){
     const sel=window.getSelection();sel?.removeAllRanges();sel?.addRange(wordRange);
     commitSelection(wordRange,wordRange.toString());
   }
   return;
 }
 // Long press / drag: wait for iPadOS to finish adjusting selection handles.
 setTimeout(()=>{
   const range=selectedRange(),text=window.getSelection()?.toString()||"";
   if(range&&rangeIsInPdf(range)&&text.trim())commitSelection(range,text);
 },420);
},{passive:true});
document.addEventListener("touchcancel",()=>{activeTouch=null;},{passive:true});
document.addEventListener("mousedown",e=>{
 if(!$("selectionPopup").contains(e.target)&&!pointInsidePdf(e.target))$("selectionPopup").hidden=true;
});
$("popupOpenPanel").addEventListener("click",()=>{document.querySelector('[data-tab="translate"]').click();$("selectionPopup").hidden=true;});
async function myMemory(text,s){
 if(s.source==="auto")throw new Error("Pilih bahasa sumber di Pengaturan (contoh: Inggris).");
 const url=new URL("https://api.mymemory.translated.net/get");url.searchParams.set("q",text.slice(0,450));url.searchParams.set("langpair",`${s.source}|${s.target}`);
 const res=await fetch(url);if(!res.ok)throw new Error("Layanan MyMemory tidak tersedia ("+res.status+").");
 const data=await res.json();if(data.responseStatus!==200||!data.responseData?.translatedText)throw new Error(data.responseDetails||"Tidak ada hasil. Coba sorot bagian teks yang lebih pendek.");
 return data.responseData.translatedText;
}
async function libre(text,s){
 let err;for(const endpoint of ["https://translate.terraprint.co/translate","https://trans.zillyhuhn.com/translate"]){try{
 const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({q:text,source:s.source,target:s.target,format:"text"})});
 if(!res.ok)throw new Error("HTTP "+res.status);const data=await res.json();if(data.translatedText)return data.translatedText;throw new Error("Respons tanpa terjemahan");
 }catch(e){err=e;}}
 throw new Error("Server LibreTranslate publik tidak tersedia. "+(err?.message||""));
}
async function translateText(text){
 const id=++requestId;status("Menerjemahkan…");
 try{
 const s=settings();const result=s.provider==="libretranslate"?await libre(text,s):await myMemory(text,s);
 if(id!==requestId)return;translatedText=result;$("translationText").textContent=result;
 if(selectedText===text&&!$("selectionPopup").hidden)$("popupTranslation").textContent=result;
 $("speakBtn").disabled=false;$("copyBtn").disabled=false;$("favoriteBtn").disabled=false;status("Terjemahan selesai.");
 const history=loadObj("pdftr-history",[]);history.unshift({source:text,target:result,createdAt:Date.now(),file:$("fileLabel").textContent,page:currentPage});saveObj("pdftr-history",history.slice(0,200));renderHistory();
 }catch(e){if(id!==requestId)return;status("Terjemahan gagal: "+e.message);if(selectedText===text&&!$("selectionPopup").hidden)$("popupTranslation").textContent="Terjemahan gagal. "+e.message;}
}
function speak(text,lang){if(!text)return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=lang==="zh-CN"?"zh-CN":lang;speechSynthesis.speak(u);}
$("speakBtn").addEventListener("click",()=>speak(selectedText,settings().source));$("copyBtn").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(translatedText);status("Terjemahan disalin.");}catch{status("Silakan pilih dan salin teks terjemahan secara manual.");}});
$("favoriteBtn").addEventListener("click",()=>{if(!selectedText||!translatedText)return;const items=loadObj("pdftr-favorites",[]);if(!items.some(x=>x.source===selectedText&&x.target===translatedText)){items.unshift({source:selectedText,target:translatedText,createdAt:Date.now(),file:$("fileLabel").textContent,page:currentPage});saveObj("pdftr-favorites",items);}renderFavorites();$("favoriteBtn").textContent="★ Tersimpan";});
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".tab-panel").forEach(x=>x.hidden=x.id!==`tab-${b.dataset.tab}`);if(b.dataset.tab==="favorites")renderFavorites();if(b.dataset.tab==="history")renderHistory();}));
function card(item,isFav){const d=document.createElement("div");d.className="saved-item";const a=document.createElement("div");a.className="source";a.textContent=item.source;const b=document.createElement("div");b.className="target";b.textContent=item.target;const m=document.createElement("div");m.className="meta";m.textContent=`${item.file||""} · halaman ${item.page||"-"} · ${new Date(item.createdAt).toLocaleString()}`;const actions=document.createElement("div");actions.className="item-actions";const copy=document.createElement("button");copy.className="secondary";copy.textContent="Salin";copy.onclick=()=>navigator.clipboard.writeText(item.target||"");const say=document.createElement("button");say.className="secondary";say.textContent="🔊 Ucapkan";say.onclick=()=>speak(item.source,settings().source);actions.append(copy,say);if(isFav){const del=document.createElement("button");del.className="secondary";del.textContent="Hapus";del.onclick=()=>{saveObj("pdftr-favorites",loadObj("pdftr-favorites",[]).filter(x=>!(x.source===item.source&&x.target===item.target)));renderFavorites()};actions.append(del);}d.append(a,b,m,actions);return d;}
function renderFavorites(){const root=$("favoritesList");root.replaceChildren();const items=loadObj("pdftr-favorites",[]);if(!items.length){root.textContent="Belum ada kosakata favorit.";return;}items.forEach(x=>root.appendChild(card(x,true)));}
function renderHistory(){const root=$("historyList");root.replaceChildren();const items=loadObj("pdftr-history",[]);if(!items.length){root.textContent="Belum ada riwayat terjemahan.";return;}items.forEach(x=>root.appendChild(card(x,false)));}
$("clearHistory").addEventListener("click",()=>{if(confirm("Hapus seluruh riwayat?")){saveObj("pdftr-history",[]);renderHistory();}});
$("saveSettings").addEventListener("click",()=>{
 const old=settings();
 const next={source:$("source").value,target:$("target").value,provider:$("provider").value,readerMode:$("readerMode")?.value||"hybrid",ocrLanguages:$("ocrLanguages")?.value||"eng+ind"};
 saveObj("pdftr-settings",next);
 if(old.ocrLanguages!==next.ocrLanguages)ocrWorkerPromise=null;
 status("Pengaturan tersimpan.");
 if(pdfDoc)renderPage(currentPage);
});
$("ocrCurrentPage").addEventListener("click",()=>{
 if(!pdfDoc){status("Buka PDF terlebih dahulu.");return;}
 renderPage(currentPage,true);
});

let cloneWorker=null,cloneWorkerLanguage="",cloneCancelled=false,cloneResultBytes=null,cloneObjectUrl=null;
$("cloneFile").addEventListener("change",e=>{$("startClone").disabled=!e.target.files?.[0];$("cloneDownload").hidden=true;$("openClone").hidden=true;$("cloneStatus").textContent=e.target.files?.[0]?.name||"Pilih PDF untuk memulai.";});
$("cancelClone").addEventListener("click",()=>{cloneCancelled=true;$("cloneStatus").textContent="Pembatalan diminta. Menyelesaikan halaman yang sedang diproses…";});
function canvasJpegBytes(canvas,quality){
 return new Promise((resolve,reject)=>canvas.toBlob(async blob=>{
   if(!blob){reject(new Error("Gagal membuat gambar halaman."));return;}
   try{resolve(new Uint8Array(await blob.arrayBuffer()));}catch(e){reject(e);}
 },"image/jpeg",quality));
}
async function startPdfClone(){
 const file=$("cloneFile").files?.[0];if(!file)return;
 if(!window.PDFLib||!window.Tesseract){alert("Mesin PDF/OCR belum dimuat. Periksa internet lalu muat ulang.");return;}
 const {PDFDocument,StandardFonts}=PDFLib;
 const language=$("cloneLang").value,quality=$("cloneQuality").value;
 const rasterScale=quality==="high"?2.0:1.5,jpegQuality=quality==="high"?.92:.86;
 $("startClone").disabled=true;$("cancelClone").hidden=false;$("cloneProgress").hidden=false;$("cloneProgress").value=0;
 $("cloneDownload").hidden=true;$("openClone").hidden=true;cloneCancelled=false;cloneResultBytes=null;
 if(cloneObjectUrl){URL.revokeObjectURL(cloneObjectUrl);cloneObjectUrl=null;}
 let sourceDoc=null,outDoc=null;
 try{
   const sourceBytes=await file.arrayBuffer();
   sourceDoc=await pdfjsLib.getDocument({data:sourceBytes.slice(0)}).promise;
   outDoc=await PDFDocument.create();
   outDoc.setTitle(file.name.replace(/\.pdf$/i,"")+" — PDF Digital OCR");
   outDoc.setSubject("Searchable PDF generated with OCR; original page appearance preserved.");
   const font=await outDoc.embedFont(StandardFonts.Helvetica);
   const total=sourceDoc.numPages;
   if(cloneWorker && cloneWorkerLanguage!==language){await cloneWorker.terminate();cloneWorker=null;}
   if(!cloneWorker){cloneWorker=await Tesseract.createWorker(language,1,{logger:m=>{
     if(m.status==="recognizing text"){
       const p=$("cloneProgress");if(p&&total){const fraction=(clonePageIndex+(m.progress||0))/total;p.value=fraction;}
     }
   }});cloneWorkerLanguage=language;}
   clonePageIndex=0;
   for(let n=1;n<=total;n++){
     if(cloneCancelled)break;
     clonePageIndex=n-1;
     $("cloneStatus").textContent=`Merender dan mengenali halaman ${n} dari ${total}…`;
     const page=await sourceDoc.getPage(n),baseViewport=page.getViewport({scale:1}),vp=page.getViewport({scale:rasterScale});
     const canvas=document.createElement("canvas");canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
     const ctx=canvas.getContext("2d",{willReadFrequently:true});
     await page.render({canvasContext:ctx,viewport:vp}).promise;
     const jpeg=await canvasJpegBytes(canvas,jpegQuality);
     const result=await cloneWorker.recognize(canvas);
     const words=result?.data?.words||[];
     const outPage=outDoc.addPage([baseViewport.width,baseViewport.height]);
     const image=await outDoc.embedJpg(jpeg);
     outPage.drawImage(image,{x:0,y:0,width:baseViewport.width,height:baseViewport.height});
     const ratio=baseViewport.width/canvas.width;
     let accepted=0;
     for(const w of words){
       const text=(w.text||"").trim(),b=w.bbox;
       if(!text||!b||!/[\p{L}\p{N}]/u.test(text))continue;
       const h=Math.max(3,(b.y1-b.y0)*ratio);
       const x=b.x0*ratio;
       const y=baseViewport.height-b.y1*ratio+Math.max(0,h*.08);
       const size=Math.max(3,h*.78);
       try{outPage.drawText(text,{x,y,size,font,opacity:0});accepted++;}catch(err){console.warn("Skip OCR word",text,err);}
     }
     canvas.width=0;canvas.height=0;
     $("cloneProgress").value=n/total;
     $("cloneStatus").textContent=`Halaman ${n}/${total} selesai · ${accepted} kata dikenali.`;
     await new Promise(resolve=>setTimeout(resolve,0));
   }
   if(cloneCancelled){
     $("cloneStatus").textContent="Proses dibatalkan. PDF belum dibuat.";
     return;
   }
   $("cloneStatus").textContent="Menyusun PDF digital baru…";
   cloneResultBytes=await outDoc.save({useObjectStreams:true});
   const outName=file.name.replace(/\.pdf$/i,"")+"_digital.pdf";
   const blob=new Blob([cloneResultBytes],{type:"application/pdf"});
   cloneObjectUrl=URL.createObjectURL(blob);
   const link=$("cloneDownload");link.href=cloneObjectUrl;link.download=outName;link.textContent="Unduh "+outName;link.hidden=false;
   $("openClone").hidden=false;
   $("cloneStatus").textContent=`Selesai. PDF digital baru berisi ${total} halaman. Tampilan halaman dipertahankan sebagai gambar dan teks OCR ditambahkan sebagai lapisan transparan.`;
 }catch(e){
   console.error("PDF Clone error",e);
   $("cloneStatus").textContent="Gagal membuat PDF: "+(e?.message||e);
   alert("PDF Clone gagal: "+(e?.message||e));
 }finally{
   try{if(sourceDoc)await sourceDoc.destroy();}catch(e){}
   $("startClone").disabled=!$("cloneFile").files?.[0];
   $("cancelClone").hidden=true;$("cloneProgress").hidden=true;
 }
}
let clonePageIndex=0;
$("startClone").addEventListener("click",startPdfClone);
$("openClone").addEventListener("click",()=>{
 if(!cloneResultBytes)return;
 const f=new File([cloneResultBytes],$("cloneDownload").download,{type:"application/pdf"});
 openFile(f);
 document.querySelector('[data-tab="translate"]').click();
});
function loadSettingsUI(){
 const s=settings();
 $("source").value=s.source;$("target").value=s.target;$("provider").value=s.provider;
 if($("readerMode"))$("readerMode").value=s.readerMode||"hybrid";if($("ocrLanguages"))$("ocrLanguages").value=s.ocrLanguages||"eng+ind";
}
loadSettingsUI();renderFavorites();renderHistory();
if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
