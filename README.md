# Local 2FA Fill (本地 2FA 填码)

[简体中文](README.zh-CN.md)

A Chrome extension for personal use. It picks the right TOTP entry by exact site, optional path and login account, and fills the code after one confirmation click. Secrets are encrypted on your device and the vault locks five minutes after unlocking. Current version 1.4.0: supports HTTPS and HTTP sites, with no runtime dependencies, no network access and no cloud sync.

The extension interface is currently Chinese only. This document quotes every button and field name in its original Chinese, so you can follow along without reading Chinese.

## First Time

You need the TOTP secret or `otpauth://` link that the website showed when you set up an authenticator app. Your website password and an existing six-digit code cannot replace the secret. Keep your old authenticator app and the site's recovery codes until the new entry is confirmed working.

1. Download `local-2fa-fill-1.4.0-extension.zip` from [Releases](https://github.com/lennon7c7/local-2fa-fill/releases) and unzip it to a permanent folder. Open `chrome://extensions`, turn on **Developer mode** (开发者模式), click **Load unpacked** (加载已解压的扩展程序) and select the unzipped `extension` folder. Click the puzzle-piece icon in the toolbar and pin **本地 2FA 填码**.
2. Open the website you want to use, click the extension icon, and create a master password of at least 12 characters. The master password cannot be recovered.
3. Expand **添加 / 编辑账号配置** (Add / edit account). For a page at `https://login.example.com:8443/login`, enter `https://login.example.com:8443` as the site and `/login` as the path. Enter your login account for that website, paste the TOTP secret or `otpauth://` link into the secret field, leave the other fields at their defaults, and click **加密保存** (Encrypt and save).
4. Sign in to the website and go to the authenticator-code step. Click the extension, unlock, check the account shown, click **确认账号并填入** (Confirm account and fill), then submit the form yourself. If six separate input boxes are not detected, edit the entry and choose **分格验证码** (Split code boxes).
5. Expand **管理与加密备份** (Manage and encrypted backup) and click **下载加密备份** (Download encrypted backup). Store the backup and the master password separately. Back up again after every change.

To add more websites later, use the same **添加 / 编辑账号配置** panel. To change an existing entry, click **编辑配置** (Edit) next to it under **管理与加密备份**. Website passwords are entered by you or your browser.

## Where Do I Add a New Link?

Open the target page, click the extension in the toolbar, unlock, and expand **添加 / 编辑账号配置**. Fill in the site origin (protocol, host, port), the path, the login account or email, and the TOTP secret or `otpauth://` link, then click **加密保存**. Add as many entries as you like. Existing entries are changed with **编辑配置**; you do not need to delete and recreate them.

Two optional fields are supported: merchant ID and userId. The merchant ID tells apart entries that share the same site and email and is shown in the candidate list for you to check. The userId can be matched when the page displays it as the username. Neither field is typed into login forms, and website passwords are never stored here. This extension only manages TOTP.

Code input type: choose **自动识别标准验证码框** (auto-detect) for a standard marked input. For six or eight single-character boxes with no standard attributes, choose **分格验证码（确认是 TOTP）**. If the page has several groups or a non-standard single box, enter an exact CSS selector such as `input.otp-digit`. Selectors may only target visible, editable, ordinary input boxes, never password fields. Filling is refused, with no fallback guessing, when a selector matches more than one group, matches nothing, is invalid, or the target already has a value.

This is a configuration-driven approach and does not promise zero-configuration support for every page. Cross-origin iframes, Shadow DOM, canvas inputs, SMS and push codes are not supported. When the MFA step no longer shows the account, the extension does not guess who signed in on the previous step. You must check the merchant ID, email and userId yourself before confirming. Entries with the same site and email but different merchants are never picked for you.

## Common Sites

The table separates a completed live login, automated checks against page structure, and cases still to be confirmed. A structure check is not a completed login with a real account.

| Site                     | Site field                                                                                             | Path         | Code input                   | Status                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ------------ | ---------------------------- | ------------------------------------------------------------- |
| Google Account           | `https://accounts.google.com`                                                                          | `/`          | Single box, `totpPin`        | Structure check passed; real login not tested                 |
| Meta / Facebook sign-in  | `https://www.facebook.com`                                                                             | `/`          | Single box, `approvals_code` | Structure check passed; real login not tested                 |
| AWS console (root / IAM) | The regional subdomain in your address bar, for example `https://ap-southeast-2.signin.aws.amazon.com` | `/`          | Single box, `mfaCode`        | Structure check passed; real login not tested                 |
| Airwallex                | `https://www.airwallex.com`                                                                            | `/app/login` | To be confirmed              | Origin confirmed; the code step only appears after signing in |
| First Fintech cardholder | `https://cards.firstfintech.co.uk` | `/` | Six unmarked single-character boxes; choose **分格验证码** | Real fill and login passed on the live site |

Notes: enter the sign-in email or user name in the account field. These sites no longer show an account input at the code step, so the extension lists the entries saved for that origin and you pick the right one. AWS uses a different sign-in subdomain per region, so copy the origin actually shown in the address bar; the IAM Identity Center entry point on `awsapps.com` has not been checked. Meta's Accounts Center redirects to `www.facebook.com` when signed out; Instagram and other entry points are outside this table.

The First Fintech cardholder login link is `https://cards.firstfintech.co.uk/#/login`. The `#/login` part is a browser route; leave it out of the site and path fields. Enter the login email and the TOTP secret supplied by the site, and select **分格验证码** (split code boxes). Using a separate Chrome profile and the provided test account, the extension filled the real MFA page, the site accepted the code, and the browser reached My cards. Test credentials and screenshots are kept outside this public repository.

If nothing is detected, choose **分格验证码** (split boxes) in the entry or provide an exact CSS selector. Push approvals, SMS codes, passkeys and security keys are not TOTP and are not handled. Field-name detection covers common names (`otp`, `totp`, `2fa`, `otpCode`, `verificationCode`, `authCode` and similar) without hard-coding any single site, and deliberately leaves out names such as `security_code` that may be a card CVV. Results for these sites do not mean every website works; try a new site once yourself before relying on it.

## Using HTTP Sites

Test projects without HTTPS can be configured in the same way. Under **添加 / 编辑账号配置**, enter the full `http://` origin in the site field, for example `http://192.0.2.10:8060`, then fill in the path, account and secret as usual. After saving, it works like any HTTPS entry.

HTTP and HTTPS are two different sites: the scheme and the port are both part of the origin. An HTTPS entry never shows up on an HTTP page, and the same hostname with a different scheme or port needs its own entry. When nothing has been saved for an `http://` origin, that page gets no candidates at all. Typing an `http://` origin into the site field shows a warning in the form, and the candidate list marks such entries as "HTTP 未加密" (HTTP, not encrypted).

Risk: HTTP is not encrypted. The code and the login details can be intercepted or altered on the network. The extension's local encryption only protects the secrets stored in your browser and does nothing for the page's transport. Use HTTP only for test projects or a trusted intranet, and use HTTPS for real accounts.

## Installation (about a minute)

1. Unzip the package to a permanent location, for example `D:\Tools\local-2fa`. The extension runs from this folder, so do not move it afterwards.
2. Open `chrome://extensions` in the Chrome address bar and turn on **开发者模式** (Developer mode) at the top right.
3. Click **加载已解压的扩展程序** (Load unpacked) and select the **extension** folder inside the unzipped directory (the one that directly contains `manifest.json`).
4. Click the puzzle-piece icon in the toolbar and pin **本地 2FA 填码**. You can also try `Alt+Shift+Y`; if that shortcut is taken, change it at `chrome://extensions/shortcuts`.

This is a developer-mode package, not a store-signed CRX. Do not drag the ZIP into Chrome, and no npm or scripts are needed. It requires the APIs available from Chrome 120. The version tested here is Google Chrome 158.0.8127.108; other versions have not been tested individually. Chrome managed by an organization may block developer-mode extensions, in which case the organization's administrator has to allow it.

## Initial Setup

1. Open an HTTP or HTTPS page, then click the extension in the toolbar. Set a master password of at least 12 characters, twice. It cannot be recovered. Keep it to yourself.
2. Expand **添加 / 编辑账号配置** and enter the exact site, for example `https://accounts.example.com`. A different subdomain or port is a different site and needs its own entry.
3. The path `/` matches the whole origin. `/login` matches `/login` and `/login/...` but not `/login-other`. Do not paste a full link with query parameters into the site field.
4. Enter the login account shown on the page (exact match, case-sensitive). Paste the TOTP Base32 secret the site gave you, or the raw `otpauth://totp/...` link. That link contains the secret and must be kept just as private. For a bare secret the defaults are SHA-1, 6 digits, 30 seconds; adjust them to what the site requires. Parameters inside an `otpauth://` link take priority.
5. Click **加密保存**, then download a backup right away under **管理与加密备份** and keep it apart from the master password.

The TOTP secret comes from the site's original authenticator setup. An existing six-digit code cannot be turned back into a secret. If the site no longer shows the secret, sign in with your old authenticator, go through the site's flow to set up two-factor authentication again, and save the recovery codes first. Keep the old authenticator until the first successful check.

## Daily Use

Open the page that asks for a code, click the extension, enter the master password (skip if already unlocked), check the site, path and account shown, click **确认账号并填入**, then check the page and submit it yourself.

The extension reads visible username/email input boxes to help identify the account. When exactly one account is shown, only entries that match it exactly are listed. When the page shows no account or several, all entries for that site are listed and you pick. It never reads passwords or scans the page text to guess who you are, and it relies on the page account only when it matches a stored entry exactly.

Supported inputs: standard `autocomplete="one-time-code"` boxes, the common code field names used by sign-in pages such as Google, Meta and AWS, plus six or eight single-character boxes that share one parent element. The account, the URL and the input boxes are checked again right before every fill. Look-alike domains, HTTP or HTTPS origins without an entry, and subdomains or ports without an entry never match. A box that already has a value is not overwritten; clear it and retry. Codes are not filled during the last three seconds of a period; wait and retry.

Every fill is triggered by your click. The extension does not watch sites in the background and never submits a login form. The unlock lasts a fixed five minutes and is not extended by clicks. You can click **锁定** (Lock) at any time. The unlock is cleared when the browser session ends. Closing one window while Chrome keeps running in the background is not the end of the session.

## Backup, Restore, Delete and Update

**下载加密备份** exports an AES-GCM encrypted JSON file holding the encrypted accounts and secrets. The original master password is still required to restore it. Back up after each addition.

Restore: install the extension in the new browser and create an empty vault first. Select the encrypted backup, enter the **original master password of that backup**, and click **恢复备份** (Restore backup). After a successful restore the current vault uses the backup's original master password. To avoid accidental overwrites, restoring into a non-empty vault is refused. Deleting an entry from the management list takes two confirmations; back up first. Without the master password the backup cannot be read.

Update: back up, replace the files in the `extension` folder at the same location, then click **重新加载** (Reload) for the extension at `chrome://extensions`. Keep the same path so the extension ID stays the same. If something goes wrong, disable the extension and keep using your old authenticator. Uninstalling the extension deletes the vault from the browser, so have a restorable backup first.

## Limits and Troubleshooting

- SMS and email codes, HOTP, push approvals, cross-origin iframes, Shadow DOM, canvas inputs and other non-standard controls are not supported. This version has no entry point for copying a code manually.
- "No unique input box": switch to the actual code step and open the extension again. The extension never guesses between several code boxes.
- No matching account: check the protocol (`http://` and `https://` are different sites), subdomain, port and path, and whether the account on the page matches the stored one exactly. Hidden or read-only account boxes are not used as identity evidence; check the candidate list.
- "Cannot read the page": switch back to the page and click the **extension in the toolbar** again to get a temporary activeTab grant. Opening `popup.html` directly is not a supported way to use the extension.
- The website rejects the code: check the secret and the SHA algorithm, digit count and period, and confirm your computer's clock is set automatically. Do not retry repeatedly and trigger the site's lockout.
- Forgotten master password: there is no back door to unlock an old vault. Use your old authenticator or the site's recovery codes.

## Development and Tests

Node.js 22 or later. From the project root run `npm ci` and `npm test`. The browser acceptance suite is `npm run test:browser`. It uses `C:/Program Files/Google/Chrome/Application/chrome.exe` by default; set the `CHROME_PATH` environment variable for another path. The browser script uses the Extensions CDP test interface of Google Chrome 158 with a separate temporary profile. It loads the extension, triggers a real toolbar action to obtain activeTab, and drives the same popup UI in a separate tab. Your everyday Chrome data is not touched. `--enable-unsafe-extension-debugging` is used only for that isolated test process and is not needed for a normal install.

Installing needs only the `extension` folder. Playwright in the repository is for development tests only and is not part of the extension. The project is published at <https://github.com/lennon7c7/local-2fa-fill> and is not on the Chrome Web Store.

## Scope and License

Both HTTP and HTTPS pages are supported. Whether an HTTP site is allowed depends only on whether you saved an entry for it. Never upload browser profiles, backups, real accounts, TOTP secrets or codes. No license has been chosen for this project yet; publishing the code does not by itself grant an open-source license.
