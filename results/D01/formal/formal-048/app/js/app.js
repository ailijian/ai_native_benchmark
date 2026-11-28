(function(){
'use strict';

/* ================= 基础工具 ================= */
var $=function(s,r){return (r||document).querySelector(s)};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function pad2(n){return (n<10?'0':'')+n}
function todayStr(){var d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())}
function monthKey(d){return d.slice(0,7)}
function monthLabel(k){var p=k.split('-');return Number(p[0])+'年'+Number(p[1])+'月'}
function addMonths(k,n){var p=k.split('-');var y=Number(p[0]),m=Number(p[1])+n;while(m<1){m+=12;y--}while(m>12){m-=12;y++}return y+'-'+pad2(m)}
var WEEK=['日','一','二','三','四','五','六'];
function dayLabel(d){var p=d.split('-');var dt=new Date(Number(p[0]),Number(p[1])-1,Number(p[2]));return Number(p[1])+'月'+Number(p[2])+'日 周'+WEEK[dt.getDay()]}
function fmtFen(fen){var neg=fen<0;fen=Math.abs(fen);var y=Math.floor(fen/100),c=fen%100;var ys=String(y).replace(/\B(?=(\d{3})+(?!\d))/g,',');return (neg?'-':'')+ys+'.'+pad2(c)}
function money(fen){return '¥'+fmtFen(fen)}
function parseAmount(raw){
  var FW='０１２３４５６７８９．';
  var s=String(raw||'').split('').map(function(ch){var i=FW.indexOf(ch);return i>=0?(i===10?'.':String(i)):ch}).join('');
  s=s.replace(/[,\s￥¥]/g,'');
  if(!s)return {err:'请输入金额'};
  if(!/^\d+(\.\d{1,2})?$/.test(s))return {err:'金额最多保留两位小数，例如 12.50'};
  var fen=Math.round(parseFloat(s)*100);
  if(fen<=0)return {err:'金额需大于 0'};
  if(fen>9999999900)return {err:'金额过大，请分笔记录'};
  return {fen:fen};
}
var PALETTE=['#e8a13c','#3f8f6f','#5b7fbf','#c76a5e','#8b6fc0','#3fa3a8','#b98b4f','#7a8f3f','#b06194','#5e7d99'];
function hashStr(s){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return h}
function catColor(c){var i=state.categories.indexOf(c);return PALETTE[(i>=0?i:hashStr(c))%PALETTE.length]}

/* ================= 数据与存储 ================= */
var LS_KEY='family-ledger-v1';
function load(){
  try{
    var raw=localStorage.getItem(LS_KEY);
    if(raw){var s=JSON.parse(raw);if(s&&Array.isArray(s.expenses)&&Array.isArray(s.members)&&Array.isArray(s.categories))return s;}
  }catch(e){}
  var seed=window.ANB_SEED;
  return {
    members:seed.members.slice(),
    categories:seed.categories.slice(),
    nextId:seed.expenses.length+1,
    expenses:seed.expenses.map(function(e){return {id:e.id,date:e.date,member:e.member,category:e.category,amount_fen:e.amount_fen,note:e.note||''}})
  };
}
function save(){try{localStorage.setItem(LS_KEY,JSON.stringify(state))}catch(e){}}
var state=load();
save();
(function(){
  var max=0;
  state.expenses.forEach(function(e){var n=parseInt(String(e.id).replace(/^\D+/,''),10);if(n>max)max=n});
  if(!state.nextId||state.nextId<=max)state.nextId=max+1;
})();
function genId(){
  var n=state.nextId;
  function mk(i){return 'E'+String(i).padStart(3,'0')}
  while(state.expenses.some(function(e){return e.id===mk(n)}))n++;
  state.nextId=n+1;return mk(n);
}

/* ================= 界面状态 ================= */
var ui={
  view:'add',
  ledgerMonth:monthKey(todayStr()),
  statsMonth:monthKey(todayStr()),
  search:'',
  catFilter:'全部',
  memberFilter:'全部'
};
var SUBS={add:'随手记一笔，月底不迷路',ledger:'全部账单，随时查找和修改',stats:'这个月的钱花去了哪里'};

function monthsPresent(){
  var set={};
  state.expenses.forEach(function(e){set[monthKey(e.date)]=1});
  set[monthKey(todayStr())]=1;
  return Object.keys(set).sort().reverse();
}
function countInMonth(m){return state.expenses.filter(function(e){return monthKey(e.date)===m}).length}
function sumInMonth(m){return state.expenses.filter(function(e){return monthKey(e.date)===m}).reduce(function(a,e){return a+e.amount_fen},0)}

/* ================= Toast ================= */
var toastTimer=null;
function toast(msg){
  var el=$('#toast');el.textContent=msg;el.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.classList.remove('show')},1900);
}

/* ================= 弹层 ================= */
function openSheet(html){
  var root=$('#modal-root');
  root.innerHTML='<div class="overlay"><div class="sheet">'+html+'</div></div>';
  var overlay=root.querySelector('.overlay');
  overlay.addEventListener('click',function(ev){if(ev.target===overlay)closeSheet()});
  document.body.classList.add('no-scroll');
  return root.querySelector('.sheet');
}
function closeSheet(){$('#modal-root').innerHTML='';document.body.classList.remove('no-scroll')}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeSheet()});

/* ================= 表单 ================= */
function formMarkup(v){
  return ''+
  '<div class="field">'+
    '<label class="field-label" for="f-amount">金额</label>'+
    '<div class="amount-box"><span class="cny">¥</span><input id="f-amount" class="f-amount" inputmode="decimal" autocomplete="off" placeholder="0.00" value="'+esc(v.amount_text)+'"></div>'+
    '<p class="err" id="e-amount"></p>'+
  '</div>'+
  '<div class="field">'+
    '<label class="field-label" for="f-date">日期</label>'+
    '<input type="date" id="f-date" class="f-date" value="'+esc(v.date)+'" max="'+todayStr()+'">'+
    '<p class="err" id="e-date"></p>'+
  '</div>'+
  '<div class="field">'+
    '<span class="field-label">家庭成员</span>'+
    '<div class="chips" id="f-members"></div>'+
    '<p class="err" id="e-member"></p>'+
  '</div>'+
  '<div class="field">'+
    '<span class="field-label">类别</span>'+
    '<div class="cat-grid" id="f-cats"></div>'+
    '<p class="err" id="e-cat"></p>'+
  '</div>'+
  '<div class="field">'+
    '<label class="field-label" for="f-note">备注（选填）</label>'+
    '<input id="f-note" class="f-note" maxlength="30" placeholder="例如：买菜、加油" value="'+esc(v.note)+'">'+
  '</div>';
}
function commitName(raw,arr){
  var v=String(raw||'').trim();
  if(!v)return null;
  if(v.length>6){toast('名称最多 6 个字');return null}
  if(arr.indexOf(v)>=0){toast('「'+v+'」已存在');return null}
  arr.push(v);save();return v;
}
function bindInlineAdd(host,addBtn,inputCls,placeholder,arr,onDone){
  addBtn.style.display='none';
  var inp=document.createElement('input');
  inp.className=inputCls;inp.maxLength=6;inp.placeholder=placeholder;inp.setAttribute('enterkeyhint','done');
  host.appendChild(inp);inp.focus();
  var closed=false;
  function finish(commit){
    if(closed)return;closed=true;
    var v=inp.value;inp.remove();addBtn.style.display='';
    if(commit){var name=commitName(v,arr);if(name)onDone(name);}
  }
  inp.addEventListener('keydown',function(e){
    if(e.key==='Enter'){e.preventDefault();finish(true)}
    else if(e.key==='Escape'){finish(false)}
  });
  inp.addEventListener('blur',function(){finish(true)});
}
function bindForm(root,v,onSave){
  var sel={member:v.member,category:v.category};
  var amountI=$('#f-amount',root),dateI=$('#f-date',root),noteI=$('#f-note',root);
  var eAmt=$('#e-amount',root),eDate=$('#e-date',root),eM=$('#e-member',root),eC=$('#e-cat',root);
  function paintMembers(){
    var el=$('#f-members',root);
    el.innerHTML=state.members.map(function(m){
      return '<button type="button" class="chip'+(m===sel.member?' on':'')+'" data-v="'+esc(m)+'">'+esc(m)+'</button>';
    }).join('')+'<button type="button" class="chip add" title="添加成员">＋</button>';
    Array.prototype.forEach.call(el.querySelectorAll('.chip[data-v]'),function(b){
      b.addEventListener('click',function(){sel.member=b.getAttribute('data-v');eM.textContent='';paintMembers()});
    });
    el.querySelector('.chip.add').addEventListener('click',function(){bindInlineAdd(el,this,'chip-input','新成员',state.members,function(name){sel.member=name;paintMembers()})});
  }
  function paintCats(){
    var el=$('#f-cats',root);
    el.innerHTML=state.categories.map(function(c){
      return '<button type="button" class="cat'+(c===sel.category?' on':'')+'" data-v="'+esc(c)+'"'+
        (c===sel.category?' style="border-color:'+catColor(c)+'"':'')+'>'+
        '<span class="cat-ico" style="background:'+catColor(c)+'">'+esc(c.charAt(0))+'</span>'+
        '<span class="cat-name">'+esc(c)+'</span></button>';
    }).join('')+'<button type="button" class="cat add" title="添加类别"><span class="cat-ico">＋</span><span class="cat-name">新增</span></button>';
    Array.prototype.forEach.call(el.querySelectorAll('.cat[data-v]'),function(b){
      b.addEventListener('click',function(){sel.category=b.getAttribute('data-v');eC.textContent='';paintCats()});
    });
    el.querySelector('.cat.add').addEventListener('click',function(){bindInlineAdd(el,this,'chip-input','新类别',state.categories,function(name){sel.category=name;paintCats()})});
  }
  paintMembers();paintCats();
  amountI.addEventListener('input',function(){eAmt.textContent=''});
  dateI.addEventListener('change',function(){eDate.textContent=''});
  var btn=$('#f-save',root);
  btn.addEventListener('click',function(){
    var ok=true;
    var a=parseAmount(amountI.value);
    eAmt.textContent=a.err||'';if(a.err)ok=false;
    var dv=dateI.value,de='';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dv))de='请选择日期';
    else if(dv>todayStr())de='不能记录未来的日期';
    eDate.textContent=de;if(de)ok=false;
    if(!sel.member){eM.textContent='请选择成员';ok=false}
    if(!sel.category){eC.textContent='请选择类别';ok=false}
    if(!ok){root.classList.remove('shake');void root.offsetWidth;root.classList.add('shake');return}
    onSave({date:dv,member:sel.member,category:sel.category,amount_fen:a.fen,note:noteI.value.trim().slice(0,30)});
  });
}

/* ================= 记一笔 ================= */
function mountAddView(){
  var host=$('#add-form');
  host.innerHTML=formMarkup({amount_text:'',date:todayStr(),member:state.members[0]||'',category:state.categories[0]||'',note:''})+
    '<button type="button" class="btn-primary" id="f-save">保 存</button>';
  bindForm(host,{amount_text:'',date:todayStr(),member:state.members[0]||'',category:state.categories[0]||'',note:''},function(p){
    var e=addExpense(p);
    toast('已记 '+money(e.amount_fen)+' · '+e.category);
    $('#f-amount',host).value='';$('#f-note',host).value='';
    refreshViews();
  });
}

/* ================= 月份导航 ================= */
function renderMonthNav(el,month,onStep){
  var cur=monthKey(todayStr());
  el.innerHTML=
    '<button type="button" class="mnav" data-d="-1" aria-label="上个月">‹</button>'+
    '<button type="button" class="mtitle">'+monthLabel(month)+'</button>'+
    '<button type="button" class="mnav" data-d="1" aria-label="下个月"'+(month>=cur?' disabled':'')+'>›</button>';
  Array.prototype.forEach.call(el.querySelectorAll('.mnav'),function(b){
    b.addEventListener('click',function(){if(!b.disabled)onStep(addMonths(month,Number(b.getAttribute('data-d'))))});
  });
  el.querySelector('.mtitle').addEventListener('click',function(){
    var ms=monthsPresent();
    var sheet=openSheet(
      '<div class="sheet-title">选择月份</div><div class="month-list">'+
      ms.map(function(m){
        var c=countInMonth(m);
        return '<button type="button" class="month-row'+(m===month?' on':'')+'" data-m="'+m+'"><span>'+monthLabel(m)+'</span><span class="cnt">'+(c?c+' 笔':'无记录')+'</span></button>';
      }).join('')+
      '</div><button type="button" class="btn-ghost" style="width:100%" id="m-cancel">取消</button>'
    );
    Array.prototype.forEach.call(sheet.querySelectorAll('.month-row'),function(b){
      b.addEventListener('click',function(){closeSheet();onStep(b.getAttribute('data-m'))});
    });
    $('#m-cancel',sheet).addEventListener('click',closeSheet);
  });
}

/* ================= 账单 ================= */
function ledgerItems(){
  var q=ui.search.trim().toLowerCase();
  return state.expenses.filter(function(e){return monthKey(e.date)===ui.ledgerMonth})
    .filter(function(e){return ui.catFilter==='全部'||e.category===ui.catFilter})
    .filter(function(e){return ui.memberFilter==='全部'||e.member===ui.memberFilter})
    .filter(function(e){return !q||(e.note+' '+e.member+' '+e.category).toLowerCase().indexOf(q)>=0})
    .sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:(a.id<b.id?1:-1)});
}
function renderLedger(){
  renderMonthNav($('#ledger-month'),ui.ledgerMonth,function(m){ui.ledgerMonth=m;renderLedger()});
  var cats=['全部'].concat(state.categories);
  var catEl=$('#ledger-cats');
  catEl.innerHTML=cats.map(function(c){
    return '<button type="button" class="chip'+(c===ui.catFilter?' on':'')+'" data-v="'+esc(c)+'">'+esc(c)+'</button>';
  }).join('');
  Array.prototype.forEach.call(catEl.querySelectorAll('.chip'),function(b){
    b.addEventListener('click',function(){ui.catFilter=b.getAttribute('data-v');renderLedger()});
  });
  var memEl=$('#ledger-member');
  var opts=['全部成员'].concat(state.members).map(function(m){
    var val=m==='全部成员'?'全部':m;
    return '<option value="'+esc(val)+'"'+(val===ui.memberFilter?' selected':'')+'>'+(m==='全部成员'?'全部成员':'支出人：'+esc(m))+'</option>';
  }).join('');
  memEl.innerHTML=opts;
  memEl.onchange=function(){ui.memberFilter=memEl.value;paintLedger()};
  var searchEl=$('#ledger-search');
  searchEl.oninput=function(){ui.search=searchEl.value;paintLedger()};
  paintLedger();
}
function paintLedger(){
  var items=ledgerItems();
  var total=items.reduce(function(a,e){return a+e.amount_fen},0);
  var monthCount=countInMonth(ui.ledgerMonth);
  var monthTotal=sumInMonth(ui.ledgerMonth);
  $('#ledger-total').innerHTML='共 <b>'+monthCount+'</b> 笔 · <b>'+money(monthTotal)+'</b>';
  var host=$('#ledger-list');
  if(!monthCount){
    host.innerHTML='<div class="empty"><div class="big">账</div>'+monthLabel(ui.ledgerMonth)+'还没有任何账单<br>去「记一笔」开始吧</div>';
    return;
  }
  if(!items.length){
    host.innerHTML='<div class="empty"><div class="big">筛</div>没有符合筛选条件的账单<br>试试更换类别、成员或关键词</div>';
    return;
  }
  var html='';
  var groups=[];var map={};
  items.forEach(function(e){
    if(!map[e.date]){map[e.date]={date:e.date,list:[]};groups.push(map[e.date])}
    map[e.date].list.push(e);
  });
  groups.forEach(function(g){
    var s=g.list.reduce(function(a,e){return a+e.amount_fen},0);
    html+='<div class="day-head"><span>'+dayLabel(g.date)+'</span><span>'+money(s)+'</span></div>';
    g.list.forEach(function(e){
      var col=catColor(e.category);
      html+='<button type="button" class="item" data-id="'+esc(e.id)+'">'+
        '<span class="item-ico" style="background:'+col+'22;color:'+col+'">'+esc(e.category.charAt(0))+'</span>'+
        '<span class="item-main"><span class="item-note">'+esc(e.note||e.category)+'</span>'+
        '<span class="item-meta">'+esc(e.member)+' · '+esc(e.category)+'</span></span>'+
        '<span class="item-amount">'+money(e.amount_fen)+'</span></button>';
    });
  });
  host.innerHTML=html;
  Array.prototype.forEach.call(host.querySelectorAll('.item'),function(b){
    b.addEventListener('click',function(){openDetail(b.getAttribute('data-id'))});
  });
}

/* ================= 详情 / 编辑 / 删除 ================= */
function findExpense(id){for(var i=0;i<state.expenses.length;i++)if(state.expenses[i].id===id)return state.expenses[i];return null}
function addExpense(p){var e={id:genId(),date:p.date,member:p.member,category:p.category,amount_fen:p.amount_fen,note:p.note};state.expenses.push(e);save();return e}
function updateExpense(id,patch){var e=findExpense(id);if(!e)return false;Object.keys(patch).forEach(function(k){e[k]=patch[k]});save();return true}
function deleteExpense(id){state.expenses=state.expenses.filter(function(x){return x.id!==id});save()}
function refreshViews(){renderLedger();renderStats()}
function openDetail(id){
  var e=findExpense(id);if(!e)return;
  var col=catColor(e.category);
  var sheet=openSheet(
    '<div class="detail">'+
      '<div class="detail-ico" style="background:'+col+'">'+esc(e.category.charAt(0))+'</div>'+
      '<div class="detail-amount">'+money(e.amount_fen)+'</div>'+
      '<div class="detail-rows">'+
        '<div class="detail-row"><span class="k">日期</span><span>'+dayLabel(e.date)+'</span></div>'+
        '<div class="detail-row"><span class="k">成员</span><span>'+esc(e.member)+'</span></div>'+
        '<div class="detail-row"><span class="k">类别</span><span>'+esc(e.category)+'</span></div>'+
        '<div class="detail-row"><span class="k">备注</span><span>'+(esc(e.note)||'—')+'</span></div>'+
      '</div>'+
      '<div class="sheet-actions">'+
        '<button type="button" class="btn-danger" id="d-del">删除</button>'+
        '<button type="button" class="btn-primary" id="d-edit">修改</button>'+
      '</div>'+
    '</div>'
  );
  var del=$('#d-del',sheet);
  var armed=false;
  del.addEventListener('click',function(){
    if(!armed){armed=true;del.textContent='再次点击确认删除';del.classList.add('armed');return}
    deleteExpense(id);
    closeSheet();toast('已删除 '+money(e.amount_fen)+' 的账单');
    refreshViews();
  });
  $('#d-edit',sheet).addEventListener('click',function(){openEdit(id)});
}
function openEdit(id){
  var e=findExpense(id);if(!e)return;
  var sheet=openSheet(
    '<div class="sheet-title">修改账单</div>'+formMarkup({amount_text:fmtFen(e.amount_fen),date:e.date,member:e.member,category:e.category,note:e.note})+
    '<div class="sheet-actions"><button type="button" class="btn-ghost" id="f-cancel">取消</button>'+
    '<button type="button" class="btn-primary" id="f-save">保存修改</button></div>'
  );
  $('#f-cancel',sheet).addEventListener('click',closeSheet);
  bindForm(sheet,{amount_text:fmtFen(e.amount_fen),date:e.date,member:e.member,category:e.category,note:e.note},function(p){
    updateExpense(id,{date:p.date,member:p.member,category:p.category,amount_fen:p.amount_fen,note:p.note});
    closeSheet();toast('账单已修改');
    refreshViews();
  });
}

/* ================= 统计 ================= */
function donutSvg(segs,total){
  var R=62,C=2*Math.PI*R,off=0;
  var circles=segs.map(function(s){
    var len=s.value/total*C;
    var c='<circle r="'+R+'" cx="80" cy="80" fill="none" stroke="'+s.color+'" stroke-width="22" stroke-dasharray="'+len+' '+(C-len)+'" stroke-dashoffset="'+(-off)+'" transform="rotate(-90 80 80)"></circle>';
    off+=len;return c;
  }).join('');
  return '<svg viewBox="0 0 160 160" width="160" height="160">'+circles+'</svg>';
}
function renderStats(){
  renderMonthNav($('#stats-month'),ui.statsMonth,function(m){ui.statsMonth=m;renderStats()});
  paintStats();
}
function paintStats(){
  var k=ui.statsMonth;
  var list=state.expenses.filter(function(e){return monthKey(e.date)===k});
  var host=$('#stats-body');
  var total=list.reduce(function(a,e){return a+e.amount_fen},0);
  if(!list.length){
    host.innerHTML='<div class="card"><div class="empty"><div class="big">图</div>'+monthLabel(k)+'还没有支出记录<br>记几笔账单，这里就会自动生成分析</div></div>';
    return;
  }
  var prevKey=addMonths(k,-1);
  var prevTotal=sumInMonth(prevKey);
  var cmpHtml;
  if(prevTotal>0){
    var pct=Math.round((total-prevTotal)/prevTotal*100);
    if(pct>0)cmpHtml='<span class="up">比上月多花 '+pct+'%</span>';
    else if(pct<0)cmpHtml='<span class="down">比上月节省 '+(-pct)+'%</span>';
    else cmpHtml='<span>与上月持平</span>';
  }else cmpHtml='<span>上月无记录</span>';
  var daysNum=Number(k.split('-')[1]);
  var avg=Math.round(total/new Date(Number(k.split('-')[0]),daysNum,0).getDate());

  var byCat={},byMem={};
  list.forEach(function(e){
    byCat[e.category]=(byCat[e.category]||0)+e.amount_fen;
    byMem[e.member]=(byMem[e.member]||0)+e.amount_fen;
  });
  var segs=Object.keys(byCat).map(function(c){return {name:c,value:byCat[c],color:catColor(c)}}).sort(function(a,b){return b.value-a.value});
  var maxSeg=segs[0].value;

  var legend=segs.map(function(s){
    var p=Math.round(s.value/total*100);
    return '<div class="legend-row"><span class="legend-dot" style="background:'+s.color+'"></span>'+
      '<span class="legend-name">'+esc(s.name)+'</span>'+
      '<span class="legend-bar"><i style="width:'+Math.max(2,Math.round(s.value/maxSeg*100))+'%;background:'+s.color+'"></i></span>'+
      '<span class="legend-val">'+money(s.value)+'</span>'+
      '<span class="legend-pct">'+p+'%</span></div>';
  }).join('');

  var memRows=Object.keys(byMem).map(function(m){return {name:m,value:byMem[m]}}).sort(function(a,b){return b.value-a.value});
  var maxMem=memRows[0].value;
  var memHtml=memRows.map(function(r){
    var col=PALETTE[hashStr(r.name)%PALETTE.length];
    return '<div class="mrow"><span class="avatar" style="background:'+col+'22;color:'+col+'">'+esc(r.name.charAt(0))+'</span>'+
      '<span class="minfo"><span class="mname">'+esc(r.name)+'<span>'+money(r.value)+' · '+Math.round(r.value/total*100)+'%</span></span>'+
      '<span class="mbar"><i style="width:'+Math.max(2,Math.round(r.value/maxMem*100))+'%"></i></span></span></div>';
  }).join('');

  var kp=k.split('-').map(Number);
  var dim=new Date(kp[0],kp[1],0).getDate();
  var daily={};var maxD=0;
  list.forEach(function(e){var d=Number(e.date.slice(8));daily[d]=(daily[d]||0)+e.amount_fen});
  for(var d=1;d<=dim;d++)if(daily[d]>maxD)maxD=daily[d];
  var bars='';
  for(var d2=1;d2<=dim;d2++){
    var v=daily[d2]||0;
    var h=v>0?Math.max(3,Math.round(v/maxD*100)):0;
    bars+='<div class="dcol'+(v?'':' zero')+'" title="'+kp[1]+'月'+d2+'日 '+(v?money(v):'无支出')+'"><i style="height:'+h+'%"></i></div>';
  }
  var axis=[1,5,10,15,20,25,dim].filter(function(v,i,a){return a.indexOf(v)===i});
  var axisHtml=axis.map(function(v){return '<span>'+v+'</span>'}).join('');

  var top5=list.slice().sort(function(a,b){return b.amount_fen-a.amount_fen}).slice(0,5);
  var topHtml=top5.map(function(e,i){
    return '<div class="top-item"><span class="top-rank">'+(i+1)+'</span>'+
      '<span class="t-note">'+esc(e.note||e.category)+'</span>'+
      '<span class="t-meta">'+esc(e.member)+' · '+Number(e.date.slice(8))+'日</span>'+
      '<b>'+money(e.amount_fen)+'</b></div>';
  }).join('');

  host.innerHTML=''+
    '<div class="stat-hero">'+
      '<div class="lbl">'+monthLabel(k)+'总支出</div>'+
      '<div class="val">'+money(total)+'</div>'+
      '<div class="sub"><span>共 <b>'+list.length+'</b> 笔</span><span>日均 <b>'+money(avg)+'</b></span><span>'+cmpHtml+'</span></div>'+
    '</div>'+
    '<div class="card"><div class="sec-title">类别分布</div>'+
      '<div class="donut-wrap"><div class="donut-box">'+donutSvg(segs,total)+
      '<div class="donut-center"><span class="t">本月支出</span><span class="v">'+money(total)+'</span></div></div>'+
      '<div class="legend">'+legend+'</div></div>'+
    '</div>'+
    '<div class="card"><div class="sec-title">成员支出</div>'+memHtml+'</div>'+
    '<div class="card"><div class="sec-title">每日支出</div><div class="daily">'+bars+'</div><div class="dxaxis">'+axisHtml+'</div></div>'+
    '<div class="card"><div class="sec-title">金额最高的几笔</div>'+topHtml+'</div>';
}

/* ================= 视图切换 ================= */
function switchView(v){
  ui.view=v;
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'),function(b){
    b.classList.toggle('active',b.getAttribute('data-view')===v);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.view'),function(s){
    s.classList.toggle('active',s.id==='view-'+v);
  });
  $('#subtitle').textContent=SUBS[v];
  if(v==='ledger')renderLedger();
  if(v==='stats')renderStats();
  window.scrollTo(0,0);
}

/* ================= 启动 ================= */
function init(){
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'),function(b){
    b.addEventListener('click',function(){switchView(b.getAttribute('data-view'))});
  });
  mountAddView();
  renderLedger();
  renderStats();
}
init();

/* 供离线自动化测试使用的内部接口（不影响正常功能） */
window.__LEDGER_TEST__={
  parseAmount:parseAmount,fmtFen:fmtFen,money:money,addMonths:addMonths,monthLabel:monthLabel,
  monthKey:monthKey,todayStr:todayStr,genId:genId,esc:esc,
  state:state,ui:ui,
  addExpense:addExpense,updateExpense:updateExpense,deleteExpense:deleteExpense,
  findExpense:findExpense,ledgerItems:ledgerItems,sumInMonth:sumInMonth,countInMonth:countInMonth,
  monthsPresent:monthsPresent,renderStats:renderStats,renderLedger:renderLedger,
  openDetail:openDetail,openEdit:openEdit,LS_KEY:LS_KEY
};
})();
