// Only applied to explicitly labelled evaluation controls. Originals receive no script.
exports.installControl=async function(context,control) {
  if(control==='original') return;
  if(control==='lost_save') {
    return context.addInitScript(()=>{Storage.prototype.setItem=function(){};});
  }
  if(control!=='extra_steps') throw Error('Unknown calibration condition');
  await context.addInitScript(()=>{
    document.addEventListener('click',function(e){
      const button=e.target.closest('button,a,[role="button"]');
      if(!e.isTrusted||!button||button.dataset.d01Gate) return;
      if(!/记一笔|记账|新增|添加|编辑|修改/.test([button.innerText,button.title,button.getAttribute('aria-label')].join(' '))) return;
      e.preventDefault();e.stopImmediatePropagation();
      const dialog=document.createElement('dialog');
      const next=document.createElement('button');
      next.dataset.d01Gate='1';next.textContent='继续进入';
      const title=document.createElement('p');let step=1;
      title.textContent='操作确认 1 / 3';dialog.append(title,next);document.body.append(dialog);dialog.showModal();
      next.onclick=()=>{step++;if(step<=3){title.textContent='操作确认 '+step+' / 3';return;}dialog.remove();button.click();};
    },true);
  });
};
