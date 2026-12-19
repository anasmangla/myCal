import { comparison } from './merge.js';
import { ownerTools } from './owner-tools.js';
// The Pages mirror remains standalone. Only the Bluehost build can open the owner's data.
export const hosted = typeof MYCAL_HOSTED !== 'undefined' && MYCAL_HOSTED;
const byId = (id) => document.getElementById(id);
const baselines = new Map();
const months = new Map(),
  known = {},
  dirty = new Map();
let preferences = {},
  prefRev = 0,
  prefDirty = false,
  changes = 0;
let inFlight,
  packet,
  delay,
  problem,
  reason,
  version = 0,
  checking = false,
  locked = false;
let localReader, accountChannel, page, api, flushing;
const unsent = () => dirty.size || prefDirty || packet || inFlight;
const loginError = 'Could not connect to Bluehost. Check your connection and retry.';
export async function request(action, body = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    const r = await fetch('./sync.php', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-MyCal': '1' },
      body: JSON.stringify({ action, ...body }),
      signal: controller.signal,
    });
    const payload = await r.json();
    if (!r.ok || payload.error)
      throw Object.assign(new Error(payload.error || loginError), { status: r.status, month: payload.month });
    return payload;
  } catch (e) {
    if (e.status) throw e;
    throw new Error(loginError);
  } finally {
    clearTimeout(timeout);
  }
}
function mark() {
  const btn = byId('lastSavedText');
  btn.disabled = false;
  btn.classList.toggle('failed', !!problem);
  btn.textContent = problem
    ? problem.status === 409
      ? 'Review sync conflict'
      : 'Unsaved · Retry'
    : unsent()
      ? 'Saving to Bluehost…'
      : 'Saved on Bluehost';
  btn.title = 'Sync details and account';
  const bar = byId('cloudNotice');
  bar.hidden = !problem;
  if (problem)
    byId('cloudMessage').textContent =
      problem.status === 409
        ? 'A newer copy exists' +
          (problem.month ? ' for ' + problem.month : '') +
          '. Your edits are still in this tab.'
        : problem.message + ' Keep this tab open until saved.';
}
function backup() {
  const a = document.createElement('a');
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify({
          format: 'mycal.months.v1',
          active: page.doc?.month,
          documents: [...months.values()],
        }),
      ],
      { type: 'application/json' },
    ),
  );
  a.href = url;
  a.download = 'myCal-unsent-' + (page.doc?.month || 'months') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
let leaving = false;
export function noteCloud() {
  if (hosted && byId('cloudNotice')) mark();
}
export function readPreference(id, def) {
  return hosted ? (preferences[id] ?? def) : (localStorage.getItem('mycal.' + id) ?? def);
}
export function savePreference(id, value) {
  if (!hosted) {
    localStorage.setItem('mycal.' + id, value);
    return;
  }
  preferences = { ...preferences, [id]: value };
  prefDirty = true;
  schedule('view preferences');
}
export const cloudMonths = () => structuredClone(months);
export async function cloudHistory(month) {
  await finish();
  return (await request('history', { month })).rows;
}
export function stageCloud(list, label) {
  for (const item of list) {
    const doc = structuredClone(item);
    months.set(doc.month, doc);
    dirty.set(doc.month, doc);
  }
  schedule(label);
}
function schedule(label) {
  if(label!=='view preferences'||!dirty.size)reason = label;
  version++;
  mark();
  clearTimeout(delay);
  if (!problem) delay = setTimeout(send, 180);
}
function send() {
  if (inFlight) return inFlight;
  if (locked || problem || !unsent()) return;
  if (!packet) {
    packet = {
      id: crypto.randomUUID(),
      reason,
      docs: [...dirty.values()].map((doc) => ({ doc, base: known[doc.month] || '' })),
    };
    dirty.clear();
    if (prefDirty) {
      packet.prefs = preferences;
      packet.prefRev = prefRev;
      prefDirty = false;
    }
  }
  inFlight = request('save', packet)
    .then((result) => {
      if (result.id !== packet.id) throw Error(loginError);
      Object.assign(known, result.revisions);
      for (const { doc } of packet.docs) baselines.set(doc.month, structuredClone(doc));
      if (packet.prefs) prefRev = result.prefRev;
      // Don't skip someone else's concurrent save to another month.
      if (result.changes === changes + 1) changes = result.changes;
      packet = null;
    })
    .catch((e) => {
      problem = e;
      if (e.status === 401) reconnect();
    })
    .finally(() => {
      inFlight = null;
      mark();
      if (!problem && unsent()) send();
    });
  mark();
  return inFlight;
}
async function finish() {
  clearTimeout(delay);
  while (unsent() && !problem && !locked) await send();
  if (problem || unsent()) throw problem || new Error('Please sign in again.');
}
export async function waitForServer() {
  if (hosted) await finish();
}
function showAccount() {
  if (locked) return;
  byId('signedAccount').textContent =
    byId('ownerName').dataset.account +
    ' · ' +
    months.size +
    (months.size === 1 ? ' calendar month' : ' calendar months');
  const dlg = byId('cloudAccount');
  byId('cloudSummary').textContent = problem
    ? byId('cloudMessage').textContent
    : unsent()
      ? 'Saving changes…'
      : 'Saved on Bluehost. Sign in with the same username and password on your other computers.';
  byId('serverReload').hidden = problem?.status !== 409;
  byId('retryCloud').hidden = !problem || problem.status === 409;
  byId('saveUnsent').hidden = !unsent();
  byId('accountStatus').textContent = '';
  byId('changePass').reset();
  const compare = byId('resolveVersions');
  compare.hidden = !(problem?.status === 409 && problem.month);
  dlg.classList.remove('resolving');
  byId('mergeFields').replaceChildren();
  compare.onclick = async () => {
    const k = problem.month;
    const status = byId('accountStatus');
    compare.disabled = true;
    try {
      const data = await request('open');
      const current = data.months[k];
      if (!current)
        throw Error('The remote month is unavailable. Download pending changes before reopening.');
      if (current.doc.settings.approved)
        throw Error('The newer month is approved. Save your pending edits and open the approved copy first.');
      const local = months.get(k);
      dlg.classList.add('resolving');
      status.textContent = 'Review changes to ' + k;
      comparison(dlg, baselines.get(k), local, current.doc, async (merged) => {
        if (local !== months.get(k)) throw Error('Your draft changed. Compare edits again.');
        known[k] = current.revision;
        baselines.set(k, structuredClone(current.doc));
        for (const { doc } of packet.docs) if (!dirty.has(doc.month)) dirty.set(doc.month, doc);
        if (packet.prefs) prefDirty = true;
        packet = null;
        problem = null;
        merged.updatedAt = new Date().toISOString();
        stageCloud([merged], 'resolve');
        try {
          await finish();
        } catch (e) {
          showAccount();
          byId('accountStatus').textContent = e.message;
          return;
        }
        dlg.close();
        await api.go(page.doc.month);
      });
    } catch (e) {
      status.textContent = e.message;
    } finally {
      compare.disabled = false;
    }
  };
  if (!dlg.open) dlg.showModal();
}
function retry() {
  if (problem?.status === 409) return showAccount();
  problem = null;
  mark();
  send();
  checkUpdates();
}
async function readServer(initial = false) {
  const stamp = version;
  const data = await request('open', { known });
  if (!initial && (stamp !== version || unsent() || !idle())) return;
  if (!initial && data.prefRev !== prefRev) {
    location.reload();
    return;
  }
  preferences = data.prefs;
  byId('ownerName').dataset.account = data.username;
  prefRev = data.prefRev;
  changes = data.changes;
  for (const [key, item] of Object.entries(data.months)) {
    known[key] = item.revision;
    months.set(key, item.doc);
    baselines.set(key, structuredClone(item.doc));
  }
  if (!initial && data.months[page.doc.month]) {
    await api.go(page.doc.month);
    api.notice('Updated from Bluehost');
  }
}
const idle = () =>
  page?.doc &&
  !locked &&
  !document.querySelector('dialog[open],.modal.show,.context-menu:not(.d-none),.draggingEvent') &&
  !page.editingCell &&
  byId('sidePanel').classList.contains('d-none') &&
  !document.activeElement?.matches('input,select,textarea,[contenteditable]');
async function checkUpdates() {
  if (checking || locked || document.hidden || !page?.doc) return;
  if (problem && !problem.status) {
    retry();
    return;
  }
  if (problem || unsent() || checking) return;
  checking = true;
  try {
    const server = await request('check');
    if (server.changes !== changes && !unsent() && idle()) await readServer();
  } catch (e) {
    if (e.status === 401) reconnect();
  } finally {
    checking = false;
  }
}
function gate() {
  document.body.insertAdjacentHTML(
    'beforeend',
    `
  <dialog id="accessGate" class="cloudDialog" aria-labelledby="signTitle">
    <div class="cloudBrand"><img src="AMC_logo.png" alt=""> myCal</div>
    <div class="cloudCaption"><i class="bi bi-lock"></i> PRIVATE CALENDAR</div>
    <h1 id="signTitle">Opening your calendar…</h1>
    <p id="signInfo"></p>
    <form id="ownerForm" hidden>
      <label>Username<input id="ownerName" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="48"></label>
      <label id="codeRow">One-time setup code<input name="code" id="ownerCode" type="password" autocomplete="one-time-code"></label>
      <div id="codeFileRow"><input id="codeFile" aria-label="Load setup code" type="file" accept=".txt" hidden><button type="button" id="readCode">Load setup code from file</button></div>
      <label id="passRow">Calendar password<input name="password" id="ownerPass" type="password" autocomplete="current-password"></label>
      <div id="setupRows"><label>Choose a password<input id="ownerNew" type="password" autocomplete="new-password" minlength="4" maxlength="72"></label>
      <small>A unique passphrase of 15 or more characters is recommended.</small>
      <label>Confirm password<input id="ownerConfirm" type="password" autocomplete="new-password"></label>
      <label id="bringRow" class="checkLine" hidden><input type="checkbox" id="bringLocal" checked><span id="bringLabel"></span></label></div>
      <button class="primary" id="signButton" type="submit">Sign in</button>
    </form>
    <p id="signError" role="alert"></p><button id="gateReload" hidden>Try again</button>
  </dialog>
  <dialog id="cloudAccount" class="cloudDialog" aria-labelledby="accountTitle">
    <button id="closeAccount" class="btn-close float-end" aria-label="Close account"></button>
    <h2 id="accountTitle">Your calendar</h2><strong id="signedAccount"></strong><p id="cloudSummary"></p>
    <div class="panelActions"><button id="retryCloud">Retry save</button><button id="saveUnsent">Download my copy</button><button id="serverReload">Open newer copy</button></div>
    <p id="accountStatus" role="status"></p><button id="resolveVersions" hidden>Compare edits</button><div id="mergeFields"></div>
    <button id="oldMonths">Bring in months from this browser</button>
    <details><summary>Change password</summary>
       <form id="changePass"><label>Current password<input id="currentPass" type="password" required autocomplete="current-password"></label>
       <label>New password<input id="newPass" type="password" required minlength="15" maxlength="72" autocomplete="new-password"></label>
       <small>Choose a passphrase of at least 15 characters.</small>
       <label>Confirm new password<input id="confirmPass" type="password" required autocomplete="new-password"></label>
       <small>Changing it signs out your other devices.</small><button class="primary">Update password</button></form>
    </details>
    <button id="signOut"><i class="bi bi-box-arrow-right"></i> Sign out</button>
  </dialog>`,
  );
  document
    .querySelector('.app-shell')
    .insertAdjacentHTML(
      'afterbegin',
      `<div id="cloudNotice" hidden role="alert" class="no-print"><span id="cloudMessage"></span> <button id="solveCloud">Review</button></div>`,
    );
  ownerTools(request);
  byId('lastSavedText').onclick = showAccount;
  byId('readCode').onclick = () => byId('codeFile').click();
  byId('codeFile').onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const value = file.size <= 512 ? (await file.text()).trim() : '';
    event.target.value = '';
    if (!/^[A-Za-z0-9_-]{32}$/.test(value)) {
      byId('signError').textContent = 'Select the original setup code text file.';
      return;
    }
    byId('signError').textContent = '';
    byId('ownerCode').value = value;
    byId('readCode').textContent = 'Setup code loaded';
  };
  byId('solveCloud').onclick = showAccount;
  byId('retryCloud').onclick = () => {
    byId('cloudAccount').close();
    retry();
  };
  byId('closeAccount').onclick = () => byId('cloudAccount').close();
  byId('cloudAccount').onclose = () => byId('changePass').reset();
  byId('saveUnsent').onclick = backup;
  byId('serverReload').onclick = () => {
    if (
      !confirm(
        'Open the newer calendar? Unsaved edits in this tab will be discarded. Download your copy first to keep them.',
      )
    )
      return;
    leaving = true;
    location.reload();
  };
  const error = (e) => {
    byId('accountStatus').textContent = e.message;
  };
  byId('signOut').onclick = async () => {
    try {
      await flushing();
      await finish();
      await request('logout');
      locked = true;
      accountChannel?.postMessage('lock');
      document.body.replaceChildren();
      location.reload();
    } catch (e) {
      error(e);
    }
  };
  byId('oldMonths').onclick = async () => {
    try {
      const local = [...(await localReader()).values()];
      if (!local.length) throw Error('No earlier local calendars were found on this browser.');
      byId('cloudAccount').close();
      await api.reviewArchive({ documents: local, active: page.doc.month });
    } catch (e) {
      showAccount();
      error(e);
    }
  };
  byId('changePass').onsubmit = async (ev) => {
    ev.preventDefault();
    const next = byId('newPass').value;
    if (next !== byId('confirmPass').value) return error(Error('Passwords do not match.'));
    try {
      await request('password', { password: byId('currentPass').value, newPassword: next });
      byId('changePass').reset();
      byId('accountStatus').textContent = 'Password updated.';
    } catch (e) {
      error(e);
    }
  };
  byId('accessGate').oncancel = (e) => e.preventDefault();
  byId('gateReload').onclick = () => location.reload();
}
function reconnect() {
  if (locked) return;
  if (!unsent() && idle()) {
    document.body.replaceChildren();
    location.reload();
    return;
  }
  locked = true;
  login(false, true).then(() => {
    locked = false;
    retry();
  });
}
async function login(setup, expired = false) {
  const box = byId('accessGate'),
    form = byId('ownerForm');
  if (!box.open) box.showModal();
  byId('signTitle').textContent = setup ? 'Set up your calendar' : expired ? 'Sign in again' : 'Welcome back';
  byId('signInfo').textContent = setup
    ? 'Enter your one-time code and choose the username and password for your calendar.'
    : expired
      ? 'Your edits are waiting in this tab. Sign in to finish saving.'
      : 'Sign in to open the calendar saved on Bluehost.';
  byId('setupRows').hidden = byId('codeRow').hidden = byId('codeFileRow').hidden = !setup;
  byId('passRow').hidden = setup;
  for (const id of ['ownerCode', 'ownerNew', 'ownerConfirm']) byId(id).required = setup;
  byId('ownerPass').required = !setup;
  byId('signButton').textContent = setup ? 'Create password & open' : 'Sign in';
  let local = [];
  if (setup) {
    try {
      local = [...(await localReader()).values()];
    } catch {}
    byId('bringRow').hidden = !local.length;
    byId('bringLabel').textContent =
      'Copy ' + local.length + ' saved months from this browser to Bluehost, including private entries.';
  }
  byId('signError').textContent = '';
  form.hidden = false;
  byId('recoverToggle').hidden = setup || expired;
  byId('ownerName').focus();
  return new Promise((resolve) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const username = byId('ownerName').value.trim(),
        password = byId('ownerPass').value,
        newPassword = byId('ownerNew').value;
      const msg = byId('signError');
      if (setup && newPassword !== byId('ownerConfirm').value) {
        msg.textContent = 'Passwords do not match.';
        return;
      }
      byId('signButton').disabled = true;
      msg.textContent = '';
      try {
        await request(
          setup ? 'activate' : 'login',
          setup ? { username, code: byId('ownerCode').value, newPassword } : { username, password },
        );
        const bring = setup && byId('bringLocal').checked ? local : [];
        local = [];
        form.reset();
        form.hidden = true;
        byId('recoverToggle').hidden = true;
        form.onsubmit = null;
        resolve(bring);
        if (expired) box.close();
      } catch (err) {
        msg.textContent = err.message;
        if (err.status === 409) byId('gateReload').hidden = false;
      } finally {
        byId('signButton').disabled = false;
      }
    };
  });
}
export async function startCloud(state, planner, readLocal, flush) {
  page = state;
  api = planner;
  localReader = readLocal;
  flushing = flush;
  gate();
  const box = byId('accessGate');
  box.showModal();
  try {
    const status = await request('status');
    const fromLocal = status.signedIn ? [] : await login(status.setup);
    await readServer(true);
    if (fromLocal.length && !months.size) {
      byId('signTitle').textContent = 'Copying your saved months…';
      byId('signInfo').textContent = 'Leave this page open until the calendar appears.';
      for (const key of ['audience', 'nhl', 'nfl']) {
        const value = localStorage.getItem('mycal.' + key);
        if (value) savePreference(key, value);
      }
      for (const doc of fromLocal) {
        stageCloud([doc], 'original browser calendar');
        await finish();
      }
    }
    box.close();
    document.body.classList.remove('loadingOwner');
    mark();
    const account = document.createElement('button');
    account.id = 'accountButton';
    account.innerHTML = '<i class="bi bi-person-lock"></i> Account';
    account.onclick = showAccount;
    document.querySelector('nav.actions').append(account);
    if ('BroadcastChannel' in window) {
      accountChannel = new BroadcastChannel('myCal-account');
      accountChannel.onmessage = () => reconnect();
    }
    addEventListener('beforeunload', (e) => {
      if (!leaving && unsent()) {
        e.preventDefault();
        e.returnValue = true;
      }
    });
    addEventListener('online', checkUpdates);
    addEventListener('focus', checkUpdates);
    addEventListener('pageshow', (e) => {
      if (e.persisted) checkUpdates();
    });
    document.addEventListener('visibilitychange', () => (document.hidden ? send() : checkUpdates()));
    setInterval(checkUpdates, 20000);
    setInterval(() => {
      if (problem && !problem.status && navigator.onLine && !locked) retry();
    }, 12000);
    return true;
  } catch (e) {
    byId('signTitle').textContent = 'Could not open your calendar';
    byId('signInfo').textContent =
      'Your previous browser copies are unchanged. Use Account to bring in any missing months after sign-in.';
    byId('signError').textContent = e.message;
    byId('gateReload').hidden = false;
    return false;
  }
}
