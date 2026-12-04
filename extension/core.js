import {pagePolicy} from './policy.js';
const enc = new TextEncoder();
export function base32(value) {
  const s = value.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  if (!/^[A-Z2-7]+$/.test(s)) throw Error('密钥须为 Base32 字符，或粘贴 otpauth:// 链接');
  let bits = 0, acc = 0; const bytes = [];
  for (const c of s) { acc = (acc << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c); bits += 5; if (bits >= 8) { bits -= 8; bytes.push((acc >>> bits) & 255); } }
  if ((acc & ((1 << bits) - 1)) !== 0 || bytes.length < 10) throw Error('密钥长度或末尾编码无效');
  return new Uint8Array(bytes);
}
export function normalizeEntry(input) {
  const e = { id: input.id || crypto.randomUUID(), account: String(input.account || '').trim(), site: String(input.site || '').trim(), path: String(input.path || '/').trim(), secret: String(input.secret || '').trim(), algorithm: input.algorithm || 'SHA-1', digits: Number(input.digits || 6), period: Number(input.period || 30) };
  e.merchantId=String(input.merchantId||'').trim();e.userId=String(input.userId||'').trim();
  e.otpMode=input.otpMode||'auto';e.otpSelector=String(input.otpSelector||'').trim();
  if(e.merchantId.length>100||e.userId.length>200||e.otpSelector.length>300||!['auto','split'].includes(e.otpMode))throw Error('商户号、userId 或输入框配置无效');
  if (e.secret.startsWith('otpauth://')) {
    const u = new URL(e.secret);
    if (u.hostname !== 'totp') throw Error('只支持 TOTP，不支持 HOTP');
    e.secret = u.searchParams.get('secret') || '';
    const alg = (u.searchParams.get('algorithm') || 'SHA1').toUpperCase();
    e.algorithm = {SHA1:'SHA-1',SHA256:'SHA-256',SHA512:'SHA-512'}[alg];
    e.digits = Number(u.searchParams.get('digits') || 6); e.period = Number(u.searchParams.get('period') || 30);
  }
  const u = new URL(e.site);
  if (!['https:','http:'].includes(u.protocol) || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) throw Error('站点须为 HTTP 或 HTTPS 来源；路径另填');
  e.site = u.origin;
  if (!e.account || e.account.length > 200) throw Error('请填写账号（最多 200 字）');
  if (!e.path.startsWith('/') || /[?#\\%]/.test(e.path) || e.path.includes('..') || e.path.length > 500) throw Error('路径须以 / 开头，不含查询参数、转义或 ..');
  e.path = e.path.replace(/\/+$/, '') || '/';
  if (!['SHA-1','SHA-256','SHA-512'].includes(e.algorithm) || ![6,8].includes(e.digits) || !Number.isInteger(e.period) || e.period < 15 || e.period > 120) throw Error('不支持的 TOTP 参数');
  base32(e.secret); e.secret = e.secret.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  return e;
}
export function matches(e, href) {
  try { const u = new URL(href); return !!pagePolicy(href) && u.origin === e.site && (e.path === '/' || u.pathname === e.path || u.pathname.startsWith(e.path + '/')); } catch { return false; }
}
export function selectEntries(entries, href, accounts) {
  const list = entries.filter(e => matches(e, href));
  const hints = [...new Set(accounts.map(s => s.trim()).filter(Boolean))];
  if (hints.length === 1) return { entries: list.filter(e => e.account === hints[0] || (e.userId && e.userId === hints[0])), recognized: hints[0] };
  return { entries: list, recognized: '', ambiguous: hints.length > 1 };
}
export async function totp(e, now = Date.now()) {
  const counter = BigInt(Math.floor(now / 1000 / e.period)); const data = new Uint8Array(8); new DataView(data.buffer).setBigUint64(0, counter);
  const key = await crypto.subtle.importKey('raw', base32(e.secret), {name:'HMAC', hash:e.algorithm}, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, data)); const o = h[h.length-1] & 15;
  const n = ((h[o]&127)*16777216 + h[o+1]*65536 + h[o+2]*256 + h[o+3]) % (10 ** e.digits);
  return String(n).padStart(e.digits, '0');
}
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function derive(password, salt) {
  if (password.length < 12 || password.length > 1024) throw Error('主密码须为 12–1024 个字符');
  const k = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2', salt:un64(salt), iterations:600000, hash:'SHA-256'}, k, 256));
}
export function newSalt() { return b64(crypto.getRandomValues(new Uint8Array(16))); }
export async function seal(entries, raw, salt) {
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']); const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('local-2fa-v1')}, key, enc.encode(JSON.stringify(entries)));
  return {version:1, salt, iv:b64(iv), data:b64(data)};
}
export async function open(vault, raw) {
  if (vault.version !== 1) throw Error('不支持的备份版本');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(vault.iv),additionalData:enc.encode('local-2fa-v1')}, key, un64(vault.data)))); } catch { throw Error('主密码错误或保险库已损坏'); }
}
