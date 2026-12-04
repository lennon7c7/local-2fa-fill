import {normalizeEntry, selectEntries, matches, totp, derive, newSalt, seal, open} from './core.js';
import {pageAction} from './page.js';
import {pagePolicy} from './policy.js';
const TTL = 5 * 60 * 1000;
// Register listeners synchronously: awaiting extension APIs at module startup can
// prevent Chrome from completing the service worker's initial evaluation.
chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
let queue = Promise.resolve();
async function unlocked() {
  const {session} = await chrome.storage.session.get('session');
  if (!session || session.until <= Date.now()) { await chrome.storage.session.clear(); throw Error('保险库已锁定，请输入主密码'); }
  const {vault} = await chrome.storage.local.get('vault');
  return {raw:new Uint8Array(session.raw), vault, entries:await open(vault,new Uint8Array(session.raw))};
}
function inputPolicy(url,entry){return {...pagePolicy(url),otpMode:entry?.otpMode||'auto',otpSelector:entry?.otpSelector||''};}
async function inspect(tabId, url, entry) {
  const [result] = await chrome.scripting.executeScript({target:{tabId},func:pageAction,args:[url,null,null,inputPolicy(url,entry)]});
  if (!result?.result || result.result.error) throw Error(result?.result?.error || '无法读取当前页面'); return result.result;
}
async function handle(m) {
  if (m.type==='status') { const {vault}=await chrome.storage.local.get('vault'); const {session}=await chrome.storage.session.get('session'); return {exists:!!vault, unlocked:!!session && session.until>Date.now()}; }
  if (m.type==='lock') { await chrome.storage.session.clear(); return {}; }
  if (m.type==='unlock' || m.type==='create') {
    let {vault}=await chrome.storage.local.get('vault');
    if (m.type==='create' && vault) throw Error('保险库已存在');
    if (m.type==='unlock' && !vault) throw Error('请先创建保险库');
    const salt=vault?.salt || newSalt(); const raw=await derive(m.password,salt);
    if (vault) await open(vault,raw); else { vault=await seal([],raw,salt); await chrome.storage.local.set({vault}); }
    await chrome.storage.session.set({session:{raw:[...raw],until:Date.now()+TTL}}); return {};
  }
  const u=await unlocked();
  if (m.type==='list') return {entries:u.entries.map(({secret,...e})=>e)};
  if (m.type==='save') {
    const e=normalizeEntry(m.entry);
    if (u.entries.some(x=>x.id!==e.id && x.site===e.site && x.path===e.path && x.account===e.account && (x.merchantId||'')===e.merchantId && (x.userId||'')===e.userId)) throw Error('相同站点、路径、账号及商户配置已存在');
    const existing=u.entries.findIndex(x=>x.id===e.id);
    if(existing>=0)u.entries[existing]=e;else u.entries.push(e);
    await chrome.storage.local.set({vault:await seal(u.entries,u.raw,u.vault.salt)}); return {};
  }
  if(m.type==='edit') {const e=u.entries.find(e=>e.id===m.id);if(!e)throw Error('账号不存在');return {entry:e};}
  if (m.type==='delete') { await chrome.storage.local.set({vault:await seal(u.entries.filter(e=>e.id!==m.id),u.raw,u.vault.salt)}); return {}; }
  if (m.type==='export') return {vault:u.vault};
  if (m.type==='restore') {
    if (u.entries.length) throw Error('仅可恢复到空保险库，避免覆盖现有账号');
    const v=m.vault;
    if (!v || typeof v.salt!=='string' || typeof v.data!=='string' || v.data.length>2000000) throw Error('备份格式无效');
    const raw=await derive(m.password,v.salt); const entries=await open(v,raw);
    if (!Array.isArray(entries) || entries.length>1000) throw Error('备份账号列表无效');
    const validated=entries.map(normalizeEntry);
    await chrome.storage.local.set({vault:await seal(validated,raw,v.salt)});
    await chrome.storage.session.set({session:{raw:[...raw],until:Date.now()+TTL}}); return {};
  }
  if (m.type==='scan' || m.type==='fill') {
    const tab=await chrome.tabs.get(m.tabId);
    if (!tab.url || !pagePolicy(tab.url)) throw Error('页面不在授权范围：仅支持 HTTP/HTTPS 网页，请重新点击工具栏扩展');
    let page=await inspect(tab.id,tab.url);
    const selected=selectEntries(u.entries,tab.url,page.accounts);
    if (m.type==='scan') {
      if(selected.entries.length===1)page=await inspect(tab.id,tab.url,selected.entries[0]);
      return {...page, recognized:selected.recognized, ambiguous:selected.ambiguous, entries:selected.entries.map(({secret,...e})=>e)};
    }
    const e=selected.entries.find(e=>e.id===m.id);
    if (!e || !matches(e,tab.url)) throw Error('站点或账号不匹配，未填入');
    page=await inspect(tab.id,tab.url,e);
    if(!selectEntries([e],tab.url,page.accounts).entries.length)throw Error('页面账号已变化，请重新识别');
    if (!page.supported) throw Error('验证码输入框不唯一或不受支持，未填入');
    if (Math.floor(Date.now()/1000)%e.period>=e.period-3) throw Error('验证码即将过期，请 3 秒后重试');
    const code=await totp(e);
    const {session}=await chrome.storage.session.get('session');
    if (!session || session.until<=Date.now()) throw Error('保险库已锁定，请重新解锁');
    const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:pageAction,args:[tab.url,code,page.accounts,inputPolicy(tab.url,e)]});
    if (r?.result?.error) throw Error(r.result.error);
    if (!r?.result?.filled) throw Error('填码未完成'); return {filled:true};
  }
  throw Error('不支持的操作');
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if (sender.id!==chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('popup.html'))) return;
  queue=queue.then(()=>handle(m)).then(value=>reply({ok:true,...value}),error=>reply({ok:false,error:error.message})); return true;
});
