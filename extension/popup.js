const $=id=>document.getElementById(id);
let tabId, creating=false, busy=false;
function notice(text,error=false){$('notice').textContent=text;$('notice').className=error?'error':'';}
async function send(type,data={}) { const r=await chrome.runtime.sendMessage({type,...data}); if(!r?.ok) throw Error(r?.error || '扩展未响应，请重新打开');return r; }
async function action(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn();}catch(e){notice(e.message,true);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
function entryNode(e,label,handler){const div=document.createElement('div');div.className='entry';const name=document.createElement('strong');name.textContent=e.account;const site=document.createElement('small');site.textContent=(e.site.startsWith('http://')?'HTTP 未加密 · ':'')+e.site+e.path+(e.merchantId?' · 商户 '+e.merchantId:'')+(e.userId?' · userId '+e.userId:'');const button=document.createElement('button');button.textContent=label;button.onclick=()=>action(handler);div.append(name,site,button);return div;}
async function scan(){
  $('matches').replaceChildren();
  try{
    const s=await send('scan',{tabId});$('host').textContent=new URL(s.url).host;
    $('site').value=new URL(s.url).origin;httpWarn();
    $('pageInfo').textContent=s.recognized?'识别到账号：'+s.recognized:s.ambiguous?'页面出现多个账号，请核对后选择。':'页面未提供明确账号，请核对后选择。';
    if(!s.entries.length){$('matches').textContent='没有匹配的账号。请添加，或核对站点、路径与页面账号。';return;}
    for(const e of s.entries){const n=entryNode(e,'确认账号并填入',async()=>{await send('fill',{tabId,id:e.id});notice(e.site.startsWith('http://')?'验证码已填入（HTTP 未加密），请在网页核对后自行提交。':'验证码已填入，请在网页核对后自行提交。');});if(!s.supported && !e.otpSelector && e.otpMode!=='split'){n.querySelector('button').remove();}$('matches').append(n);}
    if(!s.supported)notice('未找到唯一、受支持的验证码输入框，暂不填码。',true);
  }catch(e){$('host').textContent='请先打开支持的验证页面';$('pageInfo').textContent=e.message;}
}
const configFields=['site','path','account','merchantId','userId','secret','otpMode','otpSelector','algorithm','digits','period'];
function httpWarn(){let on=false;try{on=new URL($('site').value.trim()).protocol==='http:';}catch{}$('httpWarning').hidden=!on;}
$('site').oninput=httpWarn;
async function editEntry(id){const {entry}=await send('edit',{id});$('entryId').value=entry.id;for(const k of configFields)$(k).value=entry[k]??({otpMode:'auto',otpSelector:'',merchantId:'',userId:''}[k]??'');$('addPanel').open=true;$('addPanel').scrollIntoView();httpWarn();notice('正在编辑账号配置，修改后点加密保存。');}
async function list(){const {entries}=await send('list');$('allEntries').replaceChildren();for(const e of entries){const n=entryNode(e,'删除此账号',async()=>{
  const b=n.querySelector('button');if(b.dataset.confirm!=='yes'){b.dataset.confirm='yes';b.textContent='再次点击确认删除（请先备份）';return;}
  await send('delete',{id:e.id});await list();await scan();notice('账号已删除。');
});n.querySelector('button').className='delete';const edit=document.createElement('button');edit.textContent='编辑配置';edit.onclick=()=>action(()=>editEntry(e.id));n.append(edit);$('allEntries').append(n);}if(!entries.length)$('allEntries').textContent='尚未添加账号。';}
async function boot(){const s=await send('status');creating=!s.exists;$('gate').hidden=s.unlocked;$('main').hidden=!s.unlocked;$('lock').hidden=!s.unlocked;$('confirmLabel').hidden=!creating;$('confirmPassword').required=creating;$('gateTitle').textContent=creating?'创建本地保险库':'解锁保险库';$('unlockButton').textContent=creating?'创建保险库':'解锁';notice(s.unlocked?'已解锁，五分钟后锁定。':'主密码至少 12 个字符；密钥仅本地保存。');if(s.unlocked){await list();await scan();}}
$('unlockForm').onsubmit=e=>{e.preventDefault();action(async()=>{if(creating&&$('password').value!==$('confirmPassword').value)throw Error('两次主密码不一致');try{await send(creating?'create':'unlock',{password:$('password').value});}finally{$('password').value='';$('confirmPassword').value='';}await boot();});};
$('lock').onclick=()=>action(async()=>{await send('lock');$('secret').value='';$('restorePassword').value='';await boot();});
$('refresh').onclick=()=>action(scan);
$('newEntry').onclick=()=>{$('addForm').reset();$('entryId').value='';httpWarn();notice('可添加新的站点与账号。');};
$('addForm').onsubmit=e=>{e.preventDefault();action(async()=>{const entry=Object.fromEntries(configFields.map(k=>[k,$(k).value]));if($('entryId').value)entry.id=$('entryId').value;try{await send('save',{entry});}finally{$('secret').value='';}await list();await scan();notice('账号已加密保存。');$('addPanel').open=false;$('entryId').value='';});};
$('backup').onclick=()=>action(async()=>{const {vault}=await send('export');const link=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(vault)],{type:'application/json'}));link.href=url;link.download='local-2fa-encrypted-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);notice('已下载加密备份，请与主密码分开保管。');});
$('restore').onclick=()=>action(async()=>{const file=$('restoreFile').files[0];if(!file || file.size>2000000)throw Error('请选择不超过 2 MB 的备份文件');try{await send('restore',{vault:JSON.parse(await file.text()),password:$('restorePassword').value});}finally{$('restorePassword').value='';}await list();await scan();notice('备份已恢复，解锁密码现为备份原密码。');});
const [tab]=await chrome.tabs.query({active:true,currentWindow:true});tabId=tab?.id;
await action(boot);
setInterval(async()=>{if(busy)return;const s=await send('status');if(!s.unlocked&&!$('main').hidden){$('secret').value='';$('restorePassword').value='';await action(boot);}},5000);
