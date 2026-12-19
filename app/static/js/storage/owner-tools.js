const get = (id) => document.getElementById(id);
export function ownerTools(request) {
  const account = get('cloudAccount'),
    gate = get('accessGate');
  get('signOut').insertAdjacentHTML(
    'beforebegin',
    `<details id="kitDetails"><summary>Recovery kit</summary>
 <p>Generate eight single-use codes. A replacement set invalidates every earlier code. Save the new set somewhere private.</p>
 <form id="kitForm"><label>Current password<input id="kitPassword" required type="password" autocomplete="current-password"></label><button id="createKit">Generate or replace codes</button></form>
 <div id="codeResult" hidden><p>Save these now. They cannot be displayed again.</p><pre id="kitList"></pre><button id="saveKit">Download recovery kit</button></div><p role="alert" id="kitStatus"></p></details>`,
  );
  get('kitForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!confirm('Generate eight new codes and invalidate all older codes?')) return;
    get('createKit').disabled = true;
    try {
      const { codes } = await request('kit', { password: get('kitPassword').value });
      if (!account.open) return;
      get('kitList').textContent = codes.join('\n');
      get('codeResult').hidden = false;
      get('kitStatus').textContent = '';
    } catch (err) {
      get('kitStatus').textContent = err.message;
    } finally {
      get('kitPassword').value = '';
      get('createKit').disabled = false;
    }
  };
  get('saveKit').onclick = () => {
    const a = document.createElement('a');
    a.download = 'myCal-recovery-codes.txt';
    const u = URL.createObjectURL(
      new Blob(
        [
          'myCal · anasonix.com/myCal\nUse one code per password reset. Keep private.\n\n',
          get('kitList').textContent,
        ],
        { type: 'text/plain' },
      ),
    );
    a.href = u;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 15000);
  };
  account.addEventListener('close', () => {
    get('kitList').textContent = '';
    get('kitPassword').value = '';
    get('codeResult').hidden = true;
    get('kitDetails').open = false;
    get('mergeFields').replaceChildren();
    account.classList.remove('resolving');
  });
  get('ownerForm').insertAdjacentHTML(
    'afterend',
    `<button id="recoverToggle" hidden>Forgot password?</button>
 <form id="resetPass" hidden><label>Username<input id="resetUser" required autocomplete="username"></label>
 <label>Unused recovery code<input id="resetCode" required type="password" autocomplete="one-time-code"></label>
 <label>New password · 15 or more characters<input type="password" minlength="15" id="resetNew" autocomplete="new-password" required></label>
 <label>Confirm password<input type="password" id="resetConfirm" autocomplete="new-password" required></label>
 <button class="primary">Reset password</button><button type="button" id="backLogin">Back to sign in</button></form>`,
  );
  function toggle(open) {
    get('signError').textContent = '';
    get('resetPass').hidden = !open;
    get('ownerForm').hidden = get('recoverToggle').hidden = open;
    get('signTitle').textContent = open ? 'Recover your calendar' : 'Welcome back';
    get('signInfo').textContent = open
      ? 'Use one of the unused codes from your private recovery kit.'
      : 'Sign in with your username and password.';
    if (!open) get('resetPass').reset();
  }
  get('recoverToggle').onclick = () => toggle(true);
  get('backLogin').onclick = () => toggle(false);
  get('resetPass').onsubmit = async (e) => {
    e.preventDefault();
    const msg = get('signError'),
      newPassword = get('resetNew').value;
    if (newPassword !== get('resetConfirm').value) {
      msg.textContent = 'Passwords do not match.';
      return;
    }
    try {
      await request('recover', {
        username: get('resetUser').value,
        code: get('resetCode').value,
        newPassword,
      });
      toggle(false);
      get('signInfo').textContent = 'Password changed. Sign in with your new password.';
    } catch (err) {
      msg.textContent = err.message;
    }
  };
}
