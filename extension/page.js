// Injected only after a toolbar gesture; top frame only. Never read passwords or page text.
export function pageAction(expectedUrl, code = null, expectedAccounts = null, policy = {}) {
  if (location.href !== expectedUrl || !['http:','https:'].includes(location.protocol)) return {error:'页面已跳转或不在授权范围，请重新打开扩展'};
  const visible = el => { const s = getComputedStyle(el); return !el.disabled && !el.readOnly && s.visibility === 'visible' && s.display !== 'none' && el.getClientRects().length > 0 && Number(s.opacity) !== 0; };
  const accounts = [...new Set([...document.querySelectorAll('input[autocomplete="username"], input[type="email"], input[name="username"], input[name="email"]')].filter(el => el.type !== 'password' && visible(el)).map(el => el.value.trim()).filter(Boolean))].sort();
  const all = [...document.querySelectorAll('input')].filter(el => ['text','tel','number',''].includes(el.type) && visible(el));
  let targets = all.filter(el => el.autocomplete === 'one-time-code');
  if (policy?.otpSelector) {
    try { const chosen=new Set(document.querySelectorAll(policy.otpSelector));targets=all.filter(el=>chosen.has(el)); }
    catch { return {error:'验证码选择器无效，请在账号配置中修改'}; }
    if(!targets.length)return {error:'配置的验证码输入框未找到，未填入'};
  }
  else if(policy?.otpMode==='split') targets=all.filter(el=>el.maxLength===1);
  // Field names used by common sign-in pages (Google totpPin, Meta approvals_code, AWS mfaCode).
  // Names that may mean a card CVV or a password-like second factor are left out on purpose.
  const codeName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const codeNames = new Set(['otp','totp','2fa','twofa','twofactor','twofactorcode','2facode','totpcode','totppin','otpcode','mfacode','otccode','onetimecode','verificationcode','authcode','approvalscode']);
  if (!targets.length && !policy?.otpSelector && policy?.otpMode!=='split') targets = all.filter(el => codeNames.has(codeName(el.name)) || codeNames.has(codeName(el.id)));
  const split = targets.length >= 6 && targets.every(el => el.maxLength === 1) && targets.every(el => el.parentElement === targets[0].parentElement);
  if (code !== null) {
    if (JSON.stringify(accounts) !== JSON.stringify(expectedAccounts)) return {error:'页面账号已变化，请重新识别'};
    if (!(targets.length === 1 || (split && targets.length === code.length))) return {error:'验证码输入框不唯一或不受支持，未填入'};
    if (targets.some(el => el.value !== '')) return {error:'输入框已有内容，未覆盖；请清空后重试'};
    if (!split && targets[0].maxLength > 0 && targets[0].maxLength < code.length) return {error:'验证码位数与输入框不符'};
    targets.forEach((el,i) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, split ? code[i] : code); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); });
    return {filled:targets.length};
  }
  return {url:location.href, accounts, fields:targets.length, supported:targets.length===1 || split};
}
