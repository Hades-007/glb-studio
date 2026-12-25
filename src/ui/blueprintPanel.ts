// @ts-nocheck
// seccion planos v4: reemplaza en main.ts todo el bloque bp* viejo
import {buildBlueprint,bpPrepare,BP_PAPER} from '../blueprint/engine';
import {bpToPDF} from '../blueprint/pdf';
import {bpToDXF} from '../blueprint/dxf';
import {bpToPNG} from '../blueprint/png';
import {bpOBJ} from '../blueprint/obj';
import {bpOffline,bpOnline} from '../blueprint/reference';
const $=(id)=>document.getElementById(id);
export function initBlueprintPanel(ctx){
 let pages=[],tab='sheet',last=null,ref=null,timer=null,prepared=null,fsel='';
 const cur=()=>pages.find(g=>g.id===tab)||pages[0];
 function save(blob,id,ext){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(ctx.getBaseName().replace(/[^\w\- ]+/g,'').trim()||'modelo')+'_plano_'+id+'.'+ext;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
 function show(id){tab=id;const g=cur();if(!g)return;$('bpsvg').innerHTML=g.svg;document.querySelectorAll('#bptabs .b').forEach(b=>b.classList.toggle('on',b.dataset.t===g.id));}
 async function ensurePrepared(){const front=$('bpfront').value;if(!prepared||fsel!==front){prepared=bpPrepare(ctx.getViewer().getSource(),front);fsel=front;}return prepared;}
 async function generate(silent=false){
  if(!ctx.getViewer()||!ctx.getConfig())return;
  if(!silent){ctx.setBusy('Generando planos… (puede tardar unos segundos)');await new Promise(r=>setTimeout(r,60));}
  try{
   const views=['top','bottom','left','right','front','rear'].filter(n=>$('bpv_'+n).checked);
   last=buildBlueprint(ctx.getViewer().getSource(),{front:$('bpfront').value,scale:+$('bpscale').value||0,unit:$('bpunit').value,realLenMM:parseFloat($('bpref').value)||0,detail:+$('bpdet').value,name:ctx.getConfig().title||ctx.getBaseName(),views,dimUnit:$('bpcu').value,style:$('bpstyle').value,ref,cats:{gen:$('bpc_gen').checked,wheel:$('bpc_wheel').checked,lights:$('bpc_lights').checked,glass:$('bpc_glass').checked,mirror:$('bpc_mirror').checked}});
   prepared=last.prepared;fsel=$('bpfront').value;pages=last.pages;
   $('bptabs').innerHTML=pages.map(g=>'<button class="b" data-t="'+g.id+'">'+g.label+'</button>').join('');
   show(pages.some(g=>g.id===tab)?tab:pages[0].id);
   $('bpmodal').classList.add('on');$('bpinfo').textContent=last.info;
  }catch(e){console.error(e);alert('No se pudieron generar los planos: '+(e&&e.message?e.message:e));}
  if(!silent)ctx.setBusy('');
 }
 function detail(v){$('bpdet').value=v;$('bpdetm').value=v;$('bpdetv').textContent=v;$('bpdetmv').textContent=v;clearTimeout(timer);if($('bpmodal').classList.contains('on'))timer=setTimeout(()=>generate(true),350);}
 $('bpgo').onclick=()=>generate(false);
 $('bptabs').onclick=(e)=>{const b=e.target.closest('button');if(b)show(b.dataset.t);};
 $('bpclose').onclick=()=>$('bpmodal').classList.remove('on');
 $('bpdlsvg').onclick=()=>{const g=cur();if(g)save(new Blob([g.svg],{type:'image/svg+xml'}),g.id,'svg');};
 $('bpdlpdf').onclick=()=>{const g=cur();if(g)save(new Blob([bpToPDF(g.draw,null)],{type:'application/pdf'}),g.id,'pdf');};
 $('bpdldxf').onclick=()=>{const g=cur();if(g)save(new Blob([bpToDXF(g.draw)],{type:'application/dxf'}),g.id,'dxf');};
 $('bpdlpng').onclick=()=>{const g=cur();if(g)bpToPNG(g.svg,b=>save(b,g.id,'png'));};
 $('bpdlpap').onclick=()=>{const g=cur();if(!g||!last)return;const d=BP_PAPER[$('bppsize').value],paper=$('bporient').value==='l'?[d[1],d[0]]:d.slice();save(new Blob([last.paperPdf(g.id,paper,+$('bppscale').value||0)],{type:'application/pdf'}),g.id+'_'+$('bppsize').value,'pdf');};
 $('bppap').onchange=(e)=>{$('bppapbox').hidden=!e.target.checked;$('bpdlpap').style.display=e.target.checked?'':'none';};
 $('bpdlpap').style.display='none';
 $('bpdet').oninput=(e)=>detail(e.target.value);$('bpdetm').oninput=(e)=>detail(e.target.value);
 ['bpcu','bpstyle','bpscale'].forEach(id=>{$(id).onchange=()=>{if($('bpmodal').classList.contains('on'))generate(true);};});
 $('bpoff').onclick=async()=>{if(!ctx.getViewer())return;ctx.setBusy('Analizando modelo…');await new Promise(r=>setTimeout(r,40));try{const p=await ensurePrepared();const r=bpOffline(ctx.getConfig().title||ctx.getBaseName(),p);if(!r){$('bprefinfo').textContent='No hay datos offline: indica el largo real a mano.';}else{ref=r;$('bpref').value=Math.round(r.L);$('bprefinfo').textContent=r.src+(r.W?' · '+r.L+' x '+r.W+' x '+r.H+' mm':'');}}catch(e){alert(e.message);}ctx.setBusy('');};
 $('bpon').onclick=async()=>{if(!ctx.getConfig())return;const q=String(ctx.getConfig().title||ctx.getBaseName()).replace(/\b(19|20)\d{2}\b/g,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();$('bpon').disabled=true;try{const r=await bpOnline(q,s=>{$('bprefinfo').textContent=s;});if(!r)$('bprefinfo').textContent='No se encontraron medidas en línea para "'+q+'". Prueba "Auto offline" o escribe el largo.';else{ref=r;$('bpref').value=Math.round(r.L);$('bprefinfo').textContent=r.src+' · '+Math.round(r.L)+' x '+Math.round(r.W||0)+' x '+Math.round(r.H||0)+' mm'+(r.wb?' · ejes '+Math.round(r.wb)+' mm':'');}}catch(e){$('bprefinfo').textContent='Error en la búsqueda: '+e.message;}$('bpon').disabled=false;};
 $('bpobj').onclick=async()=>{if(!ctx.getViewer())return;ctx.setBusy('Simplificando modelo…');await new Promise(r=>setTimeout(r,60));try{const p=await ensurePrepared();const refMM=parseFloat($('bpref').value)||0;const kmm=refMM>0?refMM/p.L:1000/p.sc;const r=bpOBJ(p,Math.max(50,+$('bpobjn').value||1500),kmm,ctx.getConfig().title||ctx.getBaseName());save(new Blob([r.text],{type:'text/plain'}),'pepakura','obj');$('bpobjinfo').textContent=r.faces+' caras · '+r.verts+' vértices · en metros reales. Impórtalo en Pepakura Designer y guarda el .pdo.';}catch(e){console.error(e);alert('No se pudo simplificar: '+e.message);}ctx.setBusy('');};
 return {invalidate(){prepared=null;fsel='';ref=null;}};
}
