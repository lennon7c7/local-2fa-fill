import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEntry,matches,selectEntries,totp,derive,newSalt,seal,open} from '../extension/core.js';
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const entry=(o={})=>normalizeEntry({site:'https://login.example.com',account:'lennon@example.com',secret,...o});
test('通用账号配置保留商户、userId 与输入框模式',()=>{const e=entry({merchantId:'M1',userId:'U1',otpMode:'split',otpSelector:'input.digit'});assert.equal(e.merchantId,'M1');assert.equal(e.otpMode,'split');assert.equal(selectEntries([e],'https://login.example.com/',['U1']).entries.length,1);assert.throws(()=>entry({otpMode:'script'}));assert.throws(()=>entry({otpSelector:'a'.repeat(301)}));});
test('HTTP 配置按精确来源、协议与端口匹配',()=>{
 const e=entry({site:'http://test.example.com:8060',path:'/login'});
 assert.equal(e.site,'http://test.example.com:8060');
 assert.equal(matches(e,'http://test.example.com:8060/login'),true);
 assert.equal(matches(e,'http://test.example.com:8060/login/step'),true);
 for(const url of ['https://test.example.com:8060/login','http://test.example.com/login','http://test.example.com:8061/login','http://test.example.com:8060/other','http://test.example.com:8060.evil.example.test/login','http://user@test.example.com:8060/login']) assert.equal(matches(e,url),false,url);
 const s=entry();assert.equal(matches(s,'http://login.example.com/otp'),false);
 for(const site of ['file:///C:/login.html','chrome://extensions','ftp://test.example.com','javascript:alert(1)','http://user:pw@test.example.com']) assert.throws(()=>entry({site}),site);
});
function b32(s){let bits=0,acc=0,out='';for(const c of new TextEncoder().encode(s)){acc=(acc<<8)|c;bits+=8;while(bits>=5){bits-=5;out+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(acc>>>bits)&31];}}if(bits)out+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(acc<<(5-bits))&31];return out;}
const times=[59,1111111109,1111111111,1234567890,2000000000,20000000000];
const vectors={
 'SHA-1':['94287082','07081804','14050471','89005924','69279037','65353130'],
 'SHA-256':['46119246','68084774','67062674','91819424','90698825','77737706'],
 'SHA-512':['90693936','25091201','99943326','93441116','38618901','47863826']
};
for(const [algorithm,expected] of Object.entries(vectors))for(let i=0;i<times.length;i++)test(`RFC6238 ${algorithm} t=${times[i]}`,async()=>{
 const len={'SHA-1':20,'SHA-256':32,'SHA-512':64}[algorithm];const key='1234567890'.repeat(7).slice(0,len);
 assert.equal(await totp(entry({algorithm,digits:8,secret:b32(key)}),times[i]*1000),expected[i]);
});
test('六位、周期滚动和前导零',async()=>{assert.equal(await totp(entry(),59000),'287082');assert.notEqual(await totp(entry(),59000),await totp(entry(),60000));assert.equal(await totp(entry({digits:8}),1111111109000),'07081804');});
test('精确来源与路径段边界',()=>{
 const e=entry({path:'/login'});
 for(const url of ['https://login.example.com/login','https://login.example.com/login/otp?x=1'])assert.equal(matches(e,url),true,url);
 for(const url of ['http://login.example.com/login','https://login.example.com.evil.org/login','https://sub.login.example.com/login','https://login.example.com:444/login','https://login.example.com@evil.org/login','https://evil@login.example.com/login','https://login.example.com/loginfoo','https://login.example.com/LOGIN','https://login.example.com/a/../other','https://login.example.com/%6cogin'])assert.equal(matches(e,url),false,url);
});
test('页面账号不匹配不回退到其他账号；无账号或歧义需用户选择',()=>{
 const a=entry(),b=entry({account:'other@example.com'});const url='https://login.example.com/otp';
 assert.deepEqual(selectEntries([a,b],url,['wrong@example.com']).entries,[]);
 assert.deepEqual(selectEntries([a,b],url,['lennon@example.com']).entries,[a]);
 assert.equal(selectEntries([a,b],url,[]).entries.length,2);
 assert.equal(selectEntries([a,b],url,['a','b']).ambiguous,true);
 assert.equal(selectEntries([a],url,['LENNON@example.com']).entries.length,0);
});
test('otpauth 参数和密钥归一化',()=>{const e=entry({secret:`otpauth://totp/Test:a?secret=${secret}&algorithm=SHA256&digits=8&period=60`});assert.equal(e.algorithm,'SHA-256');assert.equal(e.digits,8);assert.equal(e.period,60);});
test('拒绝无效站点、密钥及参数',()=>{
 for(const o of [{site:'https://x@y.com'},{site:'https://example.com/login'},{secret:'bad!'}, {secret:'AAAA'}, {secret:`otpauth://hotp/x?secret=${secret}`},{digits:7},{period:0.5},{path:'/a%2fb'},{algorithm:'MD5'}])assert.throws(()=>entry(o));
});
test('加密库不泄漏明文、随机加密、错密钥/篡改拒绝',async()=>{
 const salt=newSalt(),raw=await derive('test-password-123',salt),e=entry();
 const a=await seal([e],raw,salt),b=await seal([e],raw,salt);
 assert.notEqual(a.iv,b.iv);assert.notEqual(a.data,b.data);assert.ok(!JSON.stringify(a).includes(secret));assert.ok(!JSON.stringify(a).includes(e.account));
 assert.deepEqual(await open(a,raw),[e]);
 await assert.rejects(open(a,new Uint8Array(32)));const changed={...a,data:(a.data[0]==='A'?'B':'A')+a.data.slice(1)};await assert.rejects(open(changed,raw));
 await assert.rejects(derive('short',salt));
});
