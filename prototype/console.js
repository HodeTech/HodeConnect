'use strict'
const get=id=>document.getElementById(id)
const number=n=>n.toLocaleString('tr-TR')
const usd=n=>n.toLocaleString('tr-TR',{style:'currency',currency:'USD',minimumFractionDigits:3,maximumFractionDigits:3})
const pct=(n,d)=>d?'%'+(100*n/d).toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1}):'—'
const projects=[
  {name:'Relavium',domain:'notify.relavium.example',source:'Amazon SES',unit:0.00016,profile:'Hesap ve abonelik',cap:1200},
  {name:'UptimeFinch',domain:'notify.uptimefinch.example',source:'Amazon SES',unit:0.00016,profile:'Kesinti bildirimi',cap:600},
  {name:'HodeTech',domain:'notify.hodetech.example',source:'Zoho CPaaS',unit:0.00025,profile:'İletişim formu',cap:250},
  {name:'Demo Store',domain:'notify.store.example',source:'Zoho CPaaS',unit:0.00025,profile:'Sipariş durumu',cap:300}
]
const titles={summary:'Gönderim özeti',apps:'Bağlı uygulamalar',routes:'Sağlayıcı kullanımı',review:'İnceleme bekleyenler'}
const date=i=>new Date(Date.UTC(2026,11,21-i)).toLocaleDateString('tr-TR',{day:'numeric',month:'short',timeZone:'UTC'})
const dataset=projects.flatMap((p,index)=>Array.from({length:30},(_,day)=>{
  const submitted=Math.round([570,164,82,128][index]*(0.6+((day*17+index*9+3)%13)/18))
  const bounced=(day+index)%3
  const pending=[4+index,1][day]??0
  const unknown=(day===0&&index===0)||(day===4&&index===2)?1:0
  const suppressed=(day*3+index)%4
  const complaint=day===2&&index===0?1:0
  const delivered=submitted-bounced-pending
  return {day,index,submitted,delivered,bounced,pending,complaint,unknown,suppressed,
          admitted:submitted+unknown+suppressed,price:submitted*p.unit}
}))
for (const [i,p] of projects.entries()) get('app').add(new Option(p.name,String(i)))
let page='summary'
const sum=(rows,k)=>rows.reduce((v,r)=>v+r[k],0)
const metric=(name,val,note)=>'<section class="box"><p>'+name+'</p><div class="value">'+val+'</div><small>'+note+'</small></section>'
const badge=(s,c='')=>'<span class="badge '+c+'">'+s+'</span>'
const table=(headers,rows)=>'<table role="table" class="data"><thead role="rowgroup"><tr role="row">'+headers.map(s=>'<th role="columnheader" scope="col">'+s+'</th>').join('')+'</tr></thead><tbody role="rowgroup">'+rows.map(row=>'<tr role="row">'+row.map((s,i)=>'<td role="cell" data-label="'+headers[i]+'">'+s+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const appLink=i=>'<button class="link" data-app="'+i+'">'+projects[i].name+'</button>'
function draw(){
  const days=Number(get('days').value)
  const list=dataset.filter(r=>r.day<days&&(get('app').value==='all'||Number(get('app').value)===r.index))
  const ids=[...new Set(list.map(r=>r.index))]
  const total=k=>sum(list,k)
  const host=get('view')
  get('title').textContent=titles[page]
  get('period').textContent=(days===1?'':date(days-1)+' – ')+date(0)+' 2026 · UTC'
  for(const b of document.querySelectorAll('[data-page]')) page===b.dataset.page ? b.setAttribute('aria-current','page') : b.removeAttribute('aria-current')
  const byApp=ids.map(i=>list.filter(r=>r.index===i))
  if(page==='summary'){
    const buckets=Array.from({length:days},(_,i)=>list.filter(r=>r.day===days-1-i))
    const max=Math.max(1,...buckets.map(r=>sum(r,'submitted')))
    const describe=r=>date(r[0].day)+' · '+number(sum(r,'submitted'))+' kabul · '+number(sum(r,'delivered'))+' teslim · '+number(sum(r,'bounced'))+' geri dönen · '+number(sum(r,'pending'))+' bekleyen'
    const bars=buckets.map((r,i)=>'<button class="day" data-day="'+i+'" aria-label="'+describe(r)+'" aria-pressed="false"><span class="miss"></span><span class="bar"></span></button>').join('')
    host.innerHTML='<div class="grid">'+metric('Kayda alınan',number(total('admitted')),number(total('suppressed'))+' engellenen · '+number(total('unknown'))+' belirsiz')+
      metric('Sağlayıcı kabulü',number(total('submitted')),number(total('unknown'))+' belirsiz gönderim')+
      metric('Teslim oranı',pct(total('delivered'),total('submitted')),number(total('delivered'))+' alıcı sunucusuna teslim')+
      metric('Tahmini tutar',usd(total('price')),'Gönderim tarifesi')+'</div>'+
      '<section class="box space"><div class="line"><h2>Günlük gönderimler</h2><div class="legend"><span>Teslim</span><span>Bekleyen veya dönen</span></div></div><div class="plot" role="group" aria-label="Günlük gönderimler. Ok tuşlarıyla gün seçin.">'+bars+'</div><div class="line"><small>'+date(days-1)+'</small><small>Tepe '+number(max)+'</small><small>'+date(0)+'</small></div><div class="hint" role="status" id="dayDetail"></div></section>'+
      '<section class="box space"><div class="line"><h2>Uygulama dağılımı</h2><button class="link" data-go="review">İnceleme kuyruğu →</button></div>'+
      table(['Uygulama','Kabul','Teslim','Dönen','Şikâyet','Tutar'],byApp.map(a=>[appLink(a[0].index),number(sum(a,'submitted')),number(sum(a,'delivered')),number(sum(a,'bounced')),number(sum(a,'complaint')),usd(sum(a,'price'))]))+'</section>'
    host.querySelectorAll('[data-day]').forEach((button,i)=>{
      const delivered=sum(buckets[i],'delivered')
      button.querySelector('.miss').style.height=(sum(buckets[i],'submitted')-delivered)/max*100+'%'
      button.querySelector('.bar').style.height=delivered/max*100+'%'
    })
    const buttons=[...host.querySelectorAll('[data-day]')]
    function select(i,focus=false){
      get('dayDetail').textContent=describe(buckets[i])
      buttons.forEach((b,index)=>{
        b.setAttribute('aria-pressed',String(index===i))
        b.tabIndex=index===i?0:-1
      })
      if(focus)buttons[i].focus()
    }
    buttons.forEach((b,i)=>{
      b.onclick=()=>select(i,true)
      b.onkeydown=e=>{
        const next={ArrowRight:Math.min(days-1,i+1),ArrowLeft:Math.max(0,i-1),Home:0,End:days-1}
        if(!Object.hasOwn(next,e.key))return
        e.preventDefault()
        select(next[e.key],true)
      }
    })
    select(days-1)
    const plot=host.querySelector('.plot')
    plot.scrollLeft=plot.scrollWidth
  } else if(page==='apps'){
    host.innerHTML='<div class="split">'+byApp.map(a=>{
      const i=a[0].index,p=projects[i]
      return '<section class="box"><div class="line"><h2>'+p.name+'</h2>'+badge('DNS doğrulandı')+'</div><p>'+p.domain+'</p><hr><div class="line"><span>'+p.profile+'</span><strong>'+p.source+'</strong></div><div class="line"><span>Dönem kabulü</span>'+number(sum(a,'submitted'))+'</div><div class="line"><span>Son gün / günlük limit</span>'+number(a[0].admitted)+' / '+number(p.cap)+'</div><div class="line"><span>Tahmini tutar</span>'+usd(sum(a,'price'))+'</div><hr><button class="link" data-app="'+i+'">Gönderim ayrıntıları →</button></section>'
    }).join('')+'</div>'
  } else if(page==='routes'){
    const sources=[...new Set(ids.map(i=>projects[i].source))]
    host.innerHTML='<section class="box"><h2>Sağlayıcıya göre trafik</h2>'+
      table(['Bağlantı','Uygulama','Kabul','Teslim oranı','Tahmini tutar'],sources.map(s=>{
        const a=list.filter(r=>projects[r.index].source===s)
        return [s+'<small>'+usd(projects[a[0].index].unit*1000)+' / 1.000 gönderim</small>',new Set(a.map(r=>r.index)).size,number(sum(a,'submitted')),pct(sum(a,'delivered'),sum(a,'submitted')),usd(sum(a,'price'))]
      }))+'<div class="hint">Hesap, sağlayıcının kabul ettiği tekil alıcıları kapsar. Belirsiz gönderimler, ek hizmetler ve kredi alımları hariçtir.</div></section>'+
      '<section class="box space"><h2>Etkin gönderim kuralları</h2>'+table(['Uygulama','Rota sürümü','Sağlayıcı','Otomatik geçiş'],ids.map(i=>[appLink(i),'v'+(i+2),projects[i].source,badge('Kapalı','info')]))+'</section>'
  } else {
    const cases=list.filter(r=>r.unknown||r.complaint).sort((a,b)=>a.day-b.day)
    host.innerHTML='<div class="grid">'+metric('Belirsiz',number(total('unknown')),'Yeniden gönderim durdu')+
      metric('Şikâyet',number(total('complaint')),'Gönderim engellendi')+metric('Geri dönen',number(total('bounced')),'Kesinleşen sonuçlar')+metric('Teslim bekliyor',number(total('pending')),'Sağlayıcıda')+'</div>'+
      '<section class="box space"><h2>Operatör incelemesi</h2>'+(cases.length?table(['Uygulama','Tarih','Olay','İşlem'],cases.map(r=>[appLink(r.index),date(r.day),r.unknown?badge('Yanıt alınamadı','warn'):badge('Şikâyet','info'),r.unknown?'Sağlayıcı kaydını doğrula':'Engelleme kapsamını denetle'])):'<p class="hint">Bu seçimde açık inceleme yok.</p>')+'</section>'
  }
  host.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>{get('app').value=b.dataset.app;page='summary';draw();get('title').focus()})
  host.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{page=b.dataset.go;draw();get('title').focus()})
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{page=b.dataset.page;draw()})
get('app').onchange=get('days').onchange=draw
draw()
