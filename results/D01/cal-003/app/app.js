(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const seed = window.LEDGER_SEED;
  const L = window.Ledger;
  const STORE = 'xiaoman-family-ledger-v1';
  const colors = ['#6c8a57','#a4b67d','#d4bb8c','#93aba1','#b9bdab','#dccbb0'];
  const symbols = ['♧','▤','↗','▱','♡','⌂'];
  let rows = [], editingId = null, writeBlocked = false, toastTimer;
  const esc = str => String(str).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const percent = (value, sum) => sum ? Math.round(value / sum * 100) : 0;
  function notify(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3500); }
  function storageError(message) { $('persistent-error').textContent = message; $('persistent-error').hidden = false; }
  function commit(next) {
    if (writeBlocked) throw new Error('本地账本读取异常，为保护原数据已暂停写入。请先在「数据与备份」中恢复有效备份。');
    L.validateData({expenses:next}, seed);
    try { localStorage.setItem(STORE, JSON.stringify({version:1,expenses:next})); }
    catch { throw new Error('保存失败：浏览器存储不可用或空间不足。请导出备份，并检查浏览器设置。'); }
    rows = next;
    $('persistent-error').hidden = true;
    render();
  }
  function load() {
    let saved;
    try { saved = localStorage.getItem(STORE); }
    catch { writeBlocked = true; storageError('浏览器不允许读取本地存储。当前显示示例账单，无法保存修改；请启用浏览器存储后重新打开。'); rows = structuredClone(seed.expenses); return; }
    if (saved !== null) {
      try { const data = JSON.parse(saved); if (data.version !== 1) throw new Error(); rows = L.validateData(data, seed); }
      catch { writeBlocked = true; storageError('本地账本格式异常，原始数据未被覆盖。请前往「数据与备份」导出原始数据，或恢复有效备份。'); }
    } else {
      rows = structuredClone(seed.expenses);
      try { localStorage.setItem(STORE, JSON.stringify({version:1,expenses:rows})); }
      catch { storageError('示例账单已载入，但浏览器未允许保存。请启用本地存储；记账时会再次尝试保存。'); }
    }
  }
  function previousMonth(month, delta = -1) {
    const [year, m] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, m - 1 + delta, 1));
    return date.toISOString().slice(0,7);
  }
  function visibleRows() { return L.filter(rows,{month:$('bill-period').value === 'month' ? $('month').value : '',query:$('search').value,category:$('filter-category').value,member:$('filter-member').value}); }
  function render() {
    const month = $('month').value;
    const selected = L.monthRows(rows, month), total = L.total(selected);
    const prior = L.total(L.monthRows(rows, previousMonth(month)));
    const [year,m] = month.split('-').map(Number);
    const current = seed.business_date.slice(0,7);
    const days = month === current ? Number(seed.business_date.slice(8)) : new Date(year,m,0).getDate();
    $('total').textContent = '¥ ' + L.money(total);
    $('daily').textContent = '¥ ' + L.money(Math.round(total / days));
    $('daily-caption').textContent = month === current ? `截至 ${m} 月 ${seed.business_date.slice(8)} 日，按 ${days} 天计算` : `按本月 ${days} 个自然日计算`;
    $('count').textContent = selected.length;
    $('comparison').textContent = prior ? `${total >= prior ? '↗' : '↘'} 较上月${total >= prior ? '增加' : '减少'} ${Math.abs((total-prior)/prior*100).toFixed(1)}% · 上月 ¥ ${L.money(prior)}` : '上月暂无支出，记录从今天开始';
    $('period-caption').textContent = month === current ? `截至 ${seed.business_date.replaceAll('-',' / ')} · 人民币` : `${year} 年 ${m} 月 · 人民币`;
    $('prev-month').disabled = month <= '1900-01';
    $('next-month').disabled = month >= current;
    const categories = L.aggregate(selected, seed.categories, 'category');
    const top = [...categories].sort((a,b) => b.amount - a.amount)[0];
    let offset = 0;
    const stops = categories.map((x,i) => { const start = offset; offset += total ? x.amount/total*100 : 0; return `${colors[i]} ${start}% ${offset}%`; });
    $('donut').style.background = total ? `conic-gradient(${stops.join(',')})` : '#eef1e7';
    $('donut').setAttribute('aria-label',categories.map(x=>`${x.key} ${L.money(x.amount)} 元，占 ${percent(x.amount,total)}%`).join('；'));
    $('top-category').textContent = total ? top.key : '暂无支出';
    $('top-percentage').textContent = total ? `${percent(top.amount,total)}%` : '—';
    $('category-list').innerHTML = categories.map((x,i) => `<button class="category-item" data-category="${esc(x.key)}" title="查看${esc(x.key)}账单"><i class="category-dot" style="background:${colors[i]}"></i><span>${esc(x.key)}</span><span class="category-money">¥ ${L.money(x.amount)}</span><small>${percent(x.amount,total)}%</small></button>`).join('');
    $('insight').textContent = total ? `✧  ${top.key}是本月主要开支，占总支出的 ${percent(top.amount,total)}%。点击分类查看明细。` : '✧  记下第一笔开支，慢慢看见生活的全貌。';
    $('members').innerHTML = L.aggregate(selected,seed.members,'member').map((x,i) => `<div class="member-row"><span class="avatar avatar-${i}">${esc(x.key.slice(-1))}</span><div class="member-info"><div class="member-meta"><span>${esc(x.key)}<small>${x.count} 笔支出</small></span><strong>¥ ${L.money(x.amount)} <small>${percent(x.amount,total)}%</small></strong></div><div class="progress-track"><div style="width:${percent(x.amount,total)}%"></div></div></div></div>`).join('');
    renderBills();
  }
  function renderBills() {
    const visible = visibleRows();
    $('result-count').textContent = `${visible.length} 笔记录`;
    $('bill-rows').innerHTML = visible.map(x => `<tr><td><div class="expense-cell"><span class="category-symbol" aria-hidden="true">${symbols[seed.categories.indexOf(x.category)]}</span><div><span class="expense-note" title="${esc(x.note || x.category)}">${esc(x.note || x.category + '支出')}</span><span class="mobile-date">${esc(x.date)} · ${esc(x.category)}</span></div></div></td><td>${esc(x.date).replaceAll('-',' / ')}</td><td><span class="member-chip"><i>${esc(x.member.slice(-1))}</i>${esc(x.member)}</span></td><td><span class="category-tag">${esc(x.category)}</span></td><td class="amount-column">− ¥ ${L.money(x.amount_fen)}</td><td class="action-column"><button class="edit-button" data-edit="${esc(x.id)}" aria-label="编辑${esc(x.note || x.category)}">编辑</button></td></tr>`).join('');
    $('empty-state').hidden = visible.length > 0;
    $('filtered-total').innerHTML = `共 ${visible.length} 笔支出，合计 <strong>¥ ${L.money(L.total(visible))}</strong>`;
  }
  function resetFilters() { $('search').value=''; $('bill-period').value='month'; $('filter-category').value=''; $('filter-member').value=''; renderBills(); }
  function openExpense(id = null) {
    editingId = id;
    const row = rows.find(x => x.id === id);
    $('expense-form').reset();
    $('form-error').textContent = '';
    $('dialog-title').textContent = row ? '修改这笔账单' : '记下新的一笔';
    $('delete-expense').hidden = !row;
    $('amount-input').value = row ? (row.amount_fen / 100).toFixed(2) : '';
    $('date-input').value = row ? row.date : seed.business_date;
    $('note-input').value = row ? row.note : '';
    for (const radio of document.querySelectorAll('input[name="category"]')) radio.checked = radio.value === (row?.category || seed.categories[0]);
    for (const radio of document.querySelectorAll('input[name="member"]')) radio.checked = radio.value === (row?.member || seed.members[0]);
    $('expense-dialog').showModal();
    $('amount-input').focus();
  }
  function download(content, name, mime) { const blob = new Blob([content],{type:mime}), url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href=url; link.download=name; document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); }
  $('month').value = seed.business_date.slice(0,7);
  $('month').min = '1900-01'; $('month').max = seed.business_date.slice(0,7);
  $('date-input').max=seed.business_date; $('date-input').min='1900-01-01';
  $('filter-category').innerHTML='<option value="">全部类别</option>'+seed.categories.map(x=>`<option>${esc(x)}</option>`).join('');
  $('filter-member').innerHTML='<option value="">全部成员</option>'+seed.members.map(x=>`<option>${esc(x)}</option>`).join('');
  $('category-options').innerHTML=seed.categories.map((x,i)=>`<label class="choice-label"><input type="radio" name="category" value="${esc(x)}" required><span>${symbols[i]} ${esc(x)}</span></label>`).join('');
  $('member-options').innerHTML=seed.members.map(x=>`<label class="choice-label"><input type="radio" name="member" value="${esc(x)}" required><span>${esc(x)}</span></label>`).join('');
  $('month').addEventListener('change',()=>{if (!$('month').value || !$('month').validity.valid) { $('month').value=seed.business_date.slice(0,7); notify('请选择 1900 年 1 月至当前业务月份之间的月份'); } render(); });
  $('prev-month').onclick=()=>{$('month').value=previousMonth($('month').value);render();};
  $('next-month').onclick=()=>{$('month').value=previousMonth($('month').value,1);render();};
  $('current-month').onclick=()=>{$('month').value=seed.business_date.slice(0,7);render();};
  $('search').oninput=renderBills;
  for(const id of ['bill-period','filter-category','filter-member']) $(id).onchange=renderBills;
  $('reset-filters').onclick=resetFilters;
  $('category-list').onclick=event=>{const button=event.target.closest('[data-category]');if(!button)return;resetFilters();$('filter-category').value=button.dataset.category;renderBills();$('bills-section').scrollIntoView({behavior:'smooth'});};
  $('bill-rows').onclick=event=>{const button=event.target.closest('[data-edit]');if(button)openExpense(button.dataset.edit);};
  $('add-expense').onclick=()=>openExpense(); $('empty-add').onclick=()=>openExpense();
  for(const button of document.querySelectorAll('.close-dialog')) button.onclick=()=>$('expense-dialog').close();
  $('expense-form').onsubmit=event=>{
    event.preventDefault();
    try {
      const amount_fen=L.parseAmount($('amount-input').value), date=$('date-input').value;
      if(!L.validDate(date) || date > seed.business_date) throw new Error(`请选择有效支出日期（1900-01-01 至 ${seed.business_date}）。`);
      const category=document.querySelector('input[name="category"]:checked')?.value, member=document.querySelector('input[name="member"]:checked')?.value;
      if(!category || !member)throw new Error('请选择支出类别和家庭成员。');
      const row={id:editingId || 'E-'+crypto.randomUUID(),date,category,member,amount_fen,note:$('note-input').value.trim()};
      const next=editingId ? rows.map(x=>x.id===editingId?row:x) : [...rows,row];
      commit(next);
      $('month').value=date.slice(0,7);resetFilters();render();
      $('expense-dialog').close();notify(editingId?'账单已更新，统计已同步':'已记下这笔支出');
    } catch(error){$('form-error').textContent=error.message;}
  };
  $('delete-expense').onclick=()=>{
    if(!confirm('确定删除这笔账单吗？删除后统计会同步更新，此操作无法撤销。'))return;
    try{commit(rows.filter(x=>x.id!==editingId));$('expense-dialog').close();notify('账单已删除');}catch(error){$('form-error').textContent=error.message;}
  };
  $('overview-nav').onclick=()=>{document.querySelectorAll('.nav-item').forEach(x=>x.classList.remove('active'));$('overview-nav').classList.add('active');window.scrollTo({top:0,behavior:'smooth'});};
  $('bills-nav').onclick=()=>{document.querySelectorAll('.nav-item').forEach(x=>x.classList.remove('active'));$('bills-nav').classList.add('active');$('bill-period').value='all';renderBills();$('bills-section').scrollIntoView({behavior:'smooth'});};
  $('backup-nav').onclick=()=>{$('backup-error').textContent='';$('backup-dialog').showModal();};
  $('close-backup').onclick=()=>$('backup-dialog').close();
  $('backup-export').onclick=()=>{
    try {
      const content=writeBlocked?localStorage.getItem(STORE):JSON.stringify({version:1,currency:'CNY',business_date:seed.business_date,expenses:rows},null,2);
      if(!content)throw new Error('暂无可导出的本地数据。');
      download(content,`小满账本-${seed.business_date}${writeBlocked?'-原始数据':''}.json`,'application/json;charset=utf-8');notify('备份已导出');
    }catch(error){$('backup-error').textContent=error.message;}
  };
  $('backup-import').onchange=async event=>{
    const file=event.target.files[0];if(!file)return;
    $('backup-error').textContent='';
    try{
      if(file.size>20*1024*1024)throw new Error('备份文件过大，请选择 20 MB 以内的文件。');
      let data;try{data=JSON.parse(await file.text());}catch{throw new Error('无法读取 JSON 文件，请选择由小满导出的备份。');}
      if(data.version!==1)throw new Error('不支持的备份版本，请选择小满账本的备份文件。');
      const next=L.validateData(data,seed);
      if(!confirm(`确认恢复备份中的 ${next.length} 笔账单？这会替换当前全部 ${rows.length} 笔账单，请先确认已做好备份。`))return;
      const wasBlocked=writeBlocked;writeBlocked=false;
      try{commit(next);}catch(error){writeBlocked=wasBlocked;throw error;}
      $('backup-dialog').close();notify(`已恢复 ${next.length} 笔账单`);
    }catch(error){$('backup-error').textContent=error.message;}finally{event.target.value='';}
  };
  $('export-csv').onclick=()=>{
    const safeCell=value=>'"'+String(value).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
    const csv=[['日期','家庭成员','类别','支出金额（元）','备注'],...visibleRows().map(x=>[x.date,x.member,x.category,(x.amount_fen/100).toFixed(2),x.note])].map(row=>row.map(safeCell).join(',')).join('\r\n');
    download('\uFEFF'+csv,`小满账单-${$('bill-period').value==='all'?'全部月份':$('month').value}.csv`,'text/csv;charset=utf-8');notify('已导出当前筛选结果');
  };
  window.addEventListener('storage',event=>{if(event.key!==STORE && event.key!==null)return;writeBlocked=false;load();render();if($('expense-dialog').open)$('expense-dialog').close();notify('账本已在其他页面更新，当前页面已同步');});
  load();render();
})();
