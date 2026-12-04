import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import {pageAction} from '../extension/page.js';
import {totp,normalizeEntry} from '../extension/core.js';
const dir=path.resolve('artifacts');await fs.mkdir(dir,{recursive:true});
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'local2fa-acceptance-'));
const executablePath=process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const launch=()=>chromium.launchPersistentContext(profile,{executablePath,headless:false,ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging','--no-first-run'],viewport:{width:1080,height:800}});
let context,cdp,worker,popup,page,extensionId,tabId;
const results=[],errors=[],network=[];
const check=async(name,fn)=>{try{await fn();results.push({name,result:'通过'});console.log('通过：'+name);}catch(e){results.push({name,result:'失败',error:e.message});throw e;}};
const password='acceptance-test-123';
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const fixture=(fields='<input id="otp" autocomplete="one-time-code" inputmode="numeric" maxlength="6">',account='lennon@example.com')=>`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>2FA 验收测试站</title><style>body{font:16px system-ui;background:#eef5f1;padding:50px;color:#20333c}main{background:white;padding:30px;border-radius:18px;max-width:650px}input{font:22px monospace;padding:12px;margin:10px 0;border:1px solid #aac4b8;border-radius:8px}input[maxlength="1"]{width:45px;margin-right:5px}button{padding:12px;background:#195c50;color:white;border:0;border-radius:8px}</style><main><h1>验证你的身份</h1><p>这是本地拦截的测试页面，不连接真实网站。</p><form><label>账号<br><input autocomplete="username" value="${account}"></label><br><label>身份验证码<br>${fields}</label><br><button>验证并继续</button></form><p id="events"></p></main><script>window.submissions=0;window.inputs=0;document.querySelector('form').onsubmit=e=>{e.preventDefault();window.submissions++};document.addEventListener('input',()=>{window.inputs++;document.querySelector('#events').textContent='已收到输入事件：'+window.inputs})</script></html>`;
async function route(){context.setDefaultTimeout(10000);await context.route(/^https?:\/\//,r=>{const url=new URL(r.request().url());if(url.hostname.endsWith('.example.test'))return r.fulfill({contentType:'text/html',body:fixture()});network.push(url.origin);return r.abort();});}
async function grant(){await page.bringToFront();const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{}]});const target=targetInfos.find(t=>t.type==='tab'&&t.url===page.url());assert.ok(target,'Chrome tab target');await cdp.send('Extensions.triggerAction',{id:extensionId,targetId:target.targetId});}
async function view(){if(!popup || popup.isClosed())popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);await page.bringToFront();await popup.reload();await popup.locator('#notice').filter({hasNotText:'正在检查'}).waitFor();tabId=await worker.evaluate(async(url)=>(await chrome.tabs.query({})).find(t=>t.url===url).id,page.url());}
const send=(type,data={})=>popup.evaluate(m=>chrome.runtime.sendMessage(m),{type,...data});
const waitNotice=text=>popup.locator('#notice').filter({hasText:text}).waitFor();
async function readyCode(){const s=Math.floor(Date.now()/1000)%30;if(s>=26)await new Promise(r=>setTimeout(r,(31-s)*1000));}
const fill=async id=>{await readyCode();return send('fill',{tabId,id});};
try{
 context=await launch();const version=context.browser().version();await route();cdp=await context.browser().newBrowserCDPSession();
 ({id:extensionId}=await cdp.send('Extensions.loadUnpacked',{path:path.resolve('extension')}));console.log('扩展已加载');
 worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 assert.equal(await worker.evaluate(()=>chrome.runtime.onMessage.hasListeners()),true);
 context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 page=context.pages()[0];await page.goto('https://login.example.test/otp');await grant();console.log('已触发工具栏授权');await view();console.log('扩展界面已打开');
 await check('Google Chrome 加载原始 MV3 扩展',async()=>{assert.ok(version.startsWith('158.'));const manifest=await worker.evaluate(()=>chrome.runtime.getManifest());assert.deepEqual(manifest.permissions,['storage','activeTab','scripting']);assert.equal(manifest.host_permissions,undefined);});
 await check('创建保险库并拒绝不一致主密码',async()=>{await popup.locator('#password').fill(password);await popup.locator('#confirmPassword').fill('different-password');await popup.locator('#unlockButton').click();await waitNotice('两次主密码不一致');await popup.locator('#confirmPassword').fill(password);await popup.locator('#unlockButton').click();await popup.locator('#main').waitFor({state:'visible'});});
 await check('从真实扩展 UI 加密保存账号',async()=>{await popup.locator('#addPanel').evaluate(el=>el.open=true);await popup.locator('#site').fill('https://login.example.test');await popup.locator('#account').fill('lennon@example.com');await popup.locator('#secret').fill(secret);await popup.getByRole('button',{name:'加密保存'}).click();await waitNotice('账号已加密保存');assert.equal(await popup.locator('#secret').inputValue(),'');assert.equal(await popup.locator('#matches .entry').count(),1);});
 let entries=(await send('list')).entries;const id=entries[0].id;
 await check('真实 activeTab 授权后由 UI 填码且不提交',async()=>{await readyCode();await popup.locator('#matches button').click();await waitNotice('验证码已填入');const value=await page.locator('#otp').inputValue();const e=normalizeEntry({site:'https://login.example.test',account:'lennon@example.com',secret});const now=Date.now();assert.ok([await totp(e,now),await totp(e,now-1000)].includes(value));assert.equal(await page.evaluate(()=>window.submissions),0);assert.equal(await page.evaluate(()=>window.inputs),1);await page.screenshot({path:path.join(dir,'02-filled-site.png')});await popup.locator('body').screenshot({path:path.join(dir,'01-extension.png')});});
 await check('拒绝覆盖已有验证码',async()=>{const r=await fill(id);assert.equal(r.ok,false);assert.match(r.error,/已有内容/);});
 await check('磁盘库和 UI 列表无明文密钥',async()=>{const local=await worker.evaluate(()=>chrome.storage.local.get(null));assert.deepEqual(Object.keys(local),['vault']);assert.ok(!JSON.stringify(local).includes(secret));assert.ok(!JSON.stringify(local).includes('lennon@example.com'));assert.ok(!JSON.stringify(await send('list')).includes(secret));});
 await check('同站多账号只匹配页面明确账号',async()=>{assert.equal((await send('save',{entry:{site:'https://login.example.test',account:'other@example.com',secret}})).ok,true);const s=await send('scan',{tabId});assert.equal(s.entries.length,1);assert.equal(s.entries[0].account,'lennon@example.com');});
 await check('页面错误账号时零匹配且不填',async()=>{await page.locator('[autocomplete="username"]').fill('wrong@example.com');assert.equal((await send('scan',{tabId})).entries.length,0);const r=await fill(id);assert.equal(r.ok,false);assert.match(r.error,/账号不匹配/);});
 await check('无页面账号时明确列出多账号供本人选择',async()=>{await page.locator('[autocomplete="username"]').fill('');const s=await send('scan',{tabId});assert.equal(s.entries.length,2);assert.equal(s.recognized,'');});
 await check('多账号提示歧义',async()=>{await page.setContent(fixture()+'<input type="email" value="other@example.com">');const s=await send('scan',{tabId});assert.equal(s.ambiguous,true);assert.equal(s.entries.length,2);});
 await check('六格验证码自动分发并触发事件',async()=>{await page.setContent(fixture('<div>'+Array.from({length:6},(_,i)=>`<input id="digit${i}" autocomplete="one-time-code" maxlength="1">`).join('')+'</div>'));assert.equal((await fill(id)).ok,true);assert.match((await page.locator('[maxlength="1"]').evaluateAll(xs=>xs.map(x=>x.value).join(''))),/^\d{6}$/);assert.equal(await page.evaluate(()=>window.inputs),6);});
 await check('多个独立 OTP 框拒绝填入',async()=>{await page.setContent(fixture('<input id="a" autocomplete="one-time-code"><input id="b" autocomplete="one-time-code">'));const r=await fill(id);assert.equal(r.ok,false);assert.match(r.error,/不唯一/);assert.equal(await page.locator('#a').inputValue(),'');assert.equal(await page.locator('#b').inputValue(),'');});
 await check('隐藏、禁用、只读、密码框不填',async()=>{await page.setContent(fixture('<input type="password" autocomplete="one-time-code"><input disabled autocomplete="one-time-code"><input readonly autocomplete="one-time-code"><input style="display:none" autocomplete="one-time-code">'));assert.equal((await fill(id)).ok,false);});
 await check('八位、八格验证码可填，短输入框拒绝',async()=>{const r=await send('save',{entry:{site:'https://login.example.test',account:'eight@example.com',secret,digits:8}});assert.equal(r.ok,true);const eight=(await send('list')).entries.find(e=>e.account==='eight@example.com');await page.setContent(fixture('<div>'+Array.from({length:8},()=>'<input autocomplete="one-time-code" maxlength="1">').join('')+'</div>','eight@example.com'));assert.equal((await fill(eight.id)).ok,true);assert.match(await page.locator('[maxlength="1"]').evaluateAll(xs=>xs.map(x=>x.value).join('')),/^\d{8}$/);await page.setContent(fixture('<input autocomplete="one-time-code" maxlength="6">','eight@example.com'));assert.match((await fill(eight.id)).error,/位数/);await send('delete',{id:eight.id});});
 await check('扫描后 URL 或账号变化会在页面写入前拦截',async()=>{await page.setContent(fixture());const oldUrl=page.url();const hints=['lennon@example.com'];await page.locator('[autocomplete="username"]').fill('other@example.com');const a=await page.evaluate(({source,args})=>(0,eval)('('+source+')')(...args),{source:pageAction.toString(),args:[oldUrl,'123456',hints]});assert.match(a.error,/账号已变化/);await page.evaluate(()=>history.pushState({},'','/other'));const b=await page.evaluate(({source,args})=>(0,eval)('('+source+')')(...args),{source:pageAction.toString(),args:[oldUrl,'123456',hints]});assert.match(b.error,/跳转/);assert.equal(await page.locator('#otp').inputValue(),'');});
 await check('钓鱼域名无匹配，不泄漏验证码',async()=>{await page.goto('https://login.example.test.evil.example.test/otp');await grant();const r=await send('scan',{tabId});assert.equal(r.entries.length,0);assert.equal((await fill(id)).ok,false);assert.equal(await page.locator('#otp').inputValue(),'');await page.screenshot({path:path.join(dir,'03-phishing-blocked.png')});});
 await page.goto('https://login.example.test/otp');await grant();
 await check('备份文件仅含密文且非空库拒绝覆盖',async()=>{const downloadEvent=popup.waitForEvent('download');await popup.locator('details').last().evaluate(el=>el.open=true);await popup.locator('#backup').click();const download=await downloadEvent;await download.saveAs(path.join(dir,'test-encrypted-backup.json'));const v=JSON.parse(await fs.readFile(path.join(dir,'test-encrypted-backup.json'),'utf8'));assert.equal(v.version,1);assert.ok(!JSON.stringify(v).includes(secret));const r=await send('restore',{vault:v,password});assert.equal(r.ok,false);assert.match(r.error,/空保险库/);});
 const backup=(await send('export')).vault;
 await check('手动锁定后密钥移出会话，错密码失败',async()=>{await popup.locator('#lock').click();await popup.locator('#gate').waitFor({state:'visible'});assert.deepEqual(await worker.evaluate(()=>chrome.storage.session.get(null)),{});assert.equal((await send('list')).ok,false);await popup.locator('#password').fill('wrong-password-123');await popup.locator('#unlockButton').click();await waitNotice('主密码错误');await popup.locator('#password').fill(password);await popup.locator('#unlockButton').click();await popup.locator('#main').waitFor({state:'visible'});});
 await check('五分钟到期后禁止扫描、填码及导出',async()=>{await worker.evaluate(async()=>{const {session}=await chrome.storage.session.get('session');session.until=Date.now()-1;await chrome.storage.session.set({session});});for(const type of ['scan','fill','export'])assert.equal((await send(type,{tabId,id})).ok,false);assert.deepEqual(await worker.evaluate(()=>chrome.storage.session.get(null)),{});assert.equal((await send('unlock',{password})).ok,true);});
 await check('空库恢复加密备份，错误密码拒绝且不改库',async()=>{const all=(await send('list')).entries;for(const e of all)assert.equal((await send('delete',{id:e.id})).ok,true);const wrong=await send('restore',{vault:backup,password:'wrong-password-123'});assert.equal(wrong.ok,false);assert.equal((await send('list')).entries.length,0);assert.equal((await send('restore',{vault:backup,password})).ok,true);assert.equal((await send('list')).entries.length,2);});
 await check('浏览器重启仍保留加密库，但必须重新解锁',async()=>{await context.close();context=await launch();await route();cdp=await context.browser().newBrowserCDPSession();({id:extensionId}=await cdp.send('Extensions.loadUnpacked',{path:path.resolve('extension')}));worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');page=context.pages()[0];await page.goto('https://login.example.test/otp');await grant();popup=null;await view();const s=await send('status');assert.equal(s.exists,true);assert.equal(s.unlocked,false);assert.equal((await send('list')).ok,false);await popup.locator('#password').fill(password);await popup.locator('#unlockButton').click();await popup.locator('#main').waitFor({state:'visible'});assert.equal((await send('list')).entries.length,2);});
 await check('无网页表单提交、无扩展页面异常',async()=>{assert.equal(errors.length,0,errors.join('\n'));assert.equal(await page.evaluate(()=>window.submissions),0);});
 await check('未配置的 HTTP 站点不借用同域 HTTPS 配置',async()=>{
   await context.route('http://login.example.test/**',r=>r.fulfill({contentType:'text/html',body:fixture()}));
   await page.goto('http://login.example.test/otp');await grant();
   const s=await send('scan',{tabId});assert.equal(s.ok,true);assert.equal(s.entries.length,0);
 });
 await check('HTTP 站点按配置填码，路径、协议或端口不符时拒绝',async()=>{
   assert.equal((await send('save',{entry:{site:'http://test.example.com:8060',path:'/login',account:'tester@example.com',secret}})).ok,true);
   for(const origin of ['http://test.example.com:8060','http://test.example.com:8061','https://test.example.com:8060']) await context.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:fixture(undefined,'tester@example.com')}));
   await page.goto('http://test.example.com:8060/login');await grant();
   const s=await send('scan',{tabId});assert.equal(s.entries.length,1);assert.equal(s.supported,true);
   const id=s.entries[0].id;assert.equal((await fill(id)).ok,true);
   assert.match(await page.locator('#otp').inputValue(),/^\d{6}$/);
   for(const url of ['http://test.example.com:8060/other','http://test.example.com:8061/login','https://test.example.com:8060/login']){
     await page.goto(url);await grant();
     assert.equal((await send('scan',{tabId})).entries.length,0,url);
     assert.equal((await fill(id)).ok,false,url);
     assert.equal(await page.locator('#otp').inputValue(),'',url);
   }
   assert.equal(await page.evaluate(()=>window.submissions),0);
 });
 await check('界面在站点为 HTTP 时提示未加密',async()=>{
   await popup.locator('#addPanel').evaluate(el=>el.open=true);
   await popup.locator('#site').fill('http://test.example.com:8060');await popup.locator('#httpWarning').waitFor({state:'visible'});
   await popup.locator('#site').fill('https://test.example.com');await popup.locator('#httpWarning').waitFor({state:'hidden'});
 });
 await check('主流站点字段名：Google totpPin、Meta approvals_code、AWS mfaCode 可填',async()=>{
   const cases=[
     {origin:'https://accounts.google.com',account:'person@example.com',fields:'<input id="totpPin" name="Pin" type="tel" maxlength="6">'},
     {origin:'https://www.facebook.com',account:'person@example.com',fields:'<input name="approvals_code" type="text" maxlength="6">'},
     {origin:'https://ap-southeast-2.signin.aws.amazon.com',account:'root-account',fields:'<input id="mfaCode" name="mfaCode" type="tel" maxlength="6">'},
   ];
   for(const c of cases){
     assert.equal((await send('save',{entry:{site:c.origin,account:c.account,secret}})).ok,true,c.origin);
     await context.route(c.origin+'/**',r=>r.fulfill({contentType:'text/html',body:fixture(c.fields,'')}));
     await page.goto(c.origin+'/step');await grant();
     const s=await send('scan',{tabId});assert.equal(s.fields,1,c.origin);assert.equal(s.supported,true,c.origin);
     const e=s.entries.find(x=>x.site===c.origin);assert.ok(e,c.origin);
     assert.equal((await fill(e.id)).ok,true,c.origin);
     assert.match(await page.locator('input[maxlength="6"]').inputValue(),/^\d{6}$/);
   }
   assert.equal(await page.evaluate(()=>window.submissions),0);
 });
 await check('AWS 区域子域不匹配其他来源；通用 code 与 security_code 不识别',async()=>{
   await context.route('https://signin.aws.amazon.com/**',r=>r.fulfill({contentType:'text/html',body:fixture('<input id="mfaCode" name="mfaCode" maxlength="6">')}));
   await page.goto('https://signin.aws.amazon.com/step');await grant();
   assert.equal((await send('scan',{tabId})).entries.length,0);
   for(const f of ['<input name="code" maxlength="6">','<input name="security_code" maxlength="6">','<input name="Pin" maxlength="6">']){
     await page.setContent(fixture(f));
     const r=await send('scan',{tabId});assert.equal(r.fields,0,f);assert.equal(r.supported,false,f);
   }
 });
 await check('专用六格选择器不影响其他 HTTPS 网站',async()=>{
   await page.goto('https://login.example.test/otp');await grant();await page.setContent(fixture('<div>'+Array.from({length:6},()=>'<input class="two-factor-verify-input" maxlength="1">').join('')+'</div>'));
   const r=await send('scan',{tabId});assert.equal(r.ok,true);assert.equal(r.fields,0);assert.equal(r.supported,false);
 });
 await check('用户配置分格模式支持新HTTPS站点且不影响其他账号',async()=>{
   const e=(await send('list')).entries.find(e=>e.site==='https://login.example.test'&&e.account==='lennon@example.com');
   const count=(await send('list')).entries.length;
   assert.equal((await send('save',{entry:{...e,secret,merchantId:'M1',userId:'U1',otpMode:'split'}})).ok,true);
   assert.equal((await send('list')).entries.length,count);
   const s=await send('scan',{tabId});assert.equal(s.supported,true);assert.equal(s.fields,6);assert.equal((await fill(e.id)).ok,true);
   assert.match(await page.locator('input[maxlength="1"]').evaluateAll(xs=>xs.map(x=>x.value).join('')),/^\d{6}$/);
 });
 await check('正式持卡人后台结构：六个无标记输入格按配置填码',async()=>{
   const origin='https://cards.firstfintech.co.uk';
   const cells='<div>'+Array.from({length:6},()=>'<input type="text" maxlength="1">').join('')+'</div>';
   await context.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:fixture(cells,'')}));
   await page.goto(origin+'/#/login');await grant();
   assert.equal((await send('save',{entry:{site:origin,path:'/',account:'cardholder@example.test',secret,otpMode:'split'}})).ok,true);
   const s=await send('scan',{tabId});assert.equal(s.fields,6);assert.equal(s.supported,true);
   const e=s.entries.find(e=>e.site===origin);assert.ok(e);
   assert.equal((await fill(e.id)).ok,true);
   assert.match(await page.locator('input[maxlength="1"]').evaluateAll(xs=>xs.map(x=>x.value).join('')),/^\d{6}$/);
   assert.equal(await page.evaluate(()=>window.submissions),0);
 });
 await check('配置选择器只填目标，错误或密码选择器拒绝',async()=>{
   await page.goto('https://login.example.test/otp');await grant();
   const e=(await send('list')).entries.find(e=>e.merchantId==='M1');
   await page.setContent(fixture('<input class="my-otp"><input class="other"><input type="password" class="password-field">'));
   await send('save',{entry:{...e,secret,otpSelector:'input.my-otp'}});assert.equal((await fill(e.id)).ok,true);assert.match(await page.locator('.my-otp').inputValue(),/^\d{6}$/);assert.equal(await page.locator('.other').inputValue(),'');
   for(const selector of ['[','input.missing','input.password-field','input.my-otp, input.other']){await send('save',{entry:{...e,secret,otpSelector:selector}});assert.equal((await fill(e.id)).ok,false);}
   await send('save',{entry:{...e,secret,otpSelector:'input.my-otp'}});
 });
 await check('扩展UI可编辑旧配置且不会创建重复账号',async()=>{
   await page.bringToFront();await popup.reload();await popup.locator('#main').waitFor({state:'visible'});
   await popup.locator('details').last().evaluate(el=>el.open=true);
   await popup.getByRole('button',{name:'编辑配置'}).first().click();assert.notEqual(await popup.locator('#entryId').inputValue(),'');
   await popup.locator('#merchantId').fill('M-EDIT');await popup.getByRole('button',{name:'加密保存'}).click();await waitNotice('账号已加密保存');
   const all=(await send('list')).entries;assert.equal(all.filter(e=>e.merchantId==='M-EDIT').length,1);
 });
 await check('同邮箱不同商户分别保存，重复商户配置拒绝',async()=>{
   const e=(await send('list')).entries.find(e=>e.merchantId==='M-EDIT');
   const next={...e,secret,merchantId:'M-SECOND'};delete next.id;
   assert.equal((await send('save',{entry:next})).ok,true);
   assert.equal((await send('save',{entry:next})).ok,false);
   const s=await send('scan',{tabId});assert.equal(s.entries.filter(x=>x.account===e.account).length,2);
   assert.deepEqual(s.entries.map(x=>x.merchantId).sort(),['M-EDIT','M-SECOND']);
 });
 console.log(JSON.stringify({browser:version,passed:results.length,profile}));
}catch(e){console.error(e);if(popup&&!popup.isClosed())await popup.screenshot({path:path.join(dir,'failure.png'),fullPage:true}).catch(()=>{});process.exitCode=1;
}finally{await fs.writeFile(path.join(dir,'browser-results.json'),JSON.stringify({date:new Date().toISOString(),browser:context?.browser()?.version(),results,errors,blockedNetwork:network,profile},null,2));if(context)await context.close();}
