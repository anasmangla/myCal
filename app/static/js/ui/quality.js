import { el, esc, panel, close } from './planner.js';
import { shortDate, makeSchedule } from '../features/schedule.js';
import { visibilityReport, openIssues } from '../features/workflow.js';
import { measureProof } from './community.js';

const set = (id, fn) => (el(id).onclick = fn);
const button = (id, text, main = false) =>
  `<button id="${id}" class="${main ? 'primary' : ''}">${text}</button>`;
const groups = ['Print errors', 'Conflicts', 'Decisions', 'Private reminders'];
export function visibilityPopup(doc, filter, back) {
  const lists = visibilityReport(doc, filter);
  const reason = {
    Included: 'Included in this audience',
    Private: 'Only visible to the editor',
    Hidden: 'Hidden or replaced on this date',
    Filtered: 'Outside the selected audience',
  };
  panel(
    'Who sees what?',
    `<p>Dates for ${esc(filter)}. Private sessions hide their details. The shared event banner stays visible.</p>
 <div class="audits">${Object.entries(lists)
   .map(
     ([key, rows]) =>
       `<details><summary>${key} · ${rows.length}</summary><small>${reason[key]}</small>${rows.map((it) => `<div>${shortDate(it.occurrenceDate)} · ${esc(it.session?.title||it.event.title)} · ${esc(it.when)}</div>`).join('')}</details>`,
   )
   .join('')}</div>${back ? button('auditBack', 'Back to proof') : ''}`,
    true,
  );
  if (back) set('auditBack', back);
}
export function bindChecks(state, api, focusDay) {
  const box = el('checkDesk'),
    { config, personalize, eventInfo } = api.desk;
  let current,
    category = 'All',
    lastMonth;
  api.checkActive = () => !box.hidden;
  api.leaveChecks = () => {
    box.hidden = true;
    document.body.classList.remove('checkingMonth');
    el('flowCheck').ariaPressed = 'false';
    el('flowEdit').ariaPressed = 'true';
    focusDay(null);
  };
  api.checkMonth = (resume) => {
    api.leave14?.();
    close();
    if (!el('proofDock').hidden) el('closeProof').click();
    if (state.mode !== 'grid') el('gridBtn').click();
    if (lastMonth !== state.doc.month) {
      lastMonth = state.doc.month;
      current = null;
    }
    box.hidden = false;
    document.body.classList.add('checkingMonth');
    el('flowCheck').ariaPressed = 'true';
    el('flowEdit').ariaPressed = 'false';
    category=resume?.category||'All';if(resume?.current)current=resume.current;
    api.renderChecks();
  };
  const rowName = (issue) =>
    [issue.day ? shortDate(issue.day) : '', issue.it?.event.title || issue.parked?.title || 'Calendar text']
      .filter(Boolean)
      .join(' · ');
  function listErrors() {
    const clean = api.publicCopy(state.doc, false, false);
    const rows = makeSchedule(clean, state.filter),
      out = [];
    for (const day of measureProof(api.snapshot(clean)).clipped) {
      if (!day || !day.startsWith(clean.month)) continue;
      const it = rows[day]?.slice().sort((a, b) => b.gridText.length - a.gridText.length)[0];
      out.push({ reason: 'Crowded or clipped text', day, it, key: 'fit:' + day, group: groups[0] });
    }
    return out;
  }
  function accept(issue) {
    if (!api.editable()) return;
    const accepted = (state.doc.settings.acceptedChecks ??= {});
    accepted[issue.key] = {
      stamp: issue.stamp,
      day: issue.day,
      note:
        issue.reason === 'Missing venue'
          ? 'Venue intentionally omitted'
          : issue.other
            ? 'Reviewed separately'
            : 'Confirmed',
    };
    current = null;
    api.save('review-exception');
  }
  function mergePair(issue) {
    if (!api.editable()) return;
    const { it, other } = issue,
      pair = [it, other],
      fields = ['title', 'location', 'startTime', 'endTime', 'audience', 'notes'];
    panel(
      'Resolve duplicate · ' + shortDate(issue.day),
      `<p>Choose the information to keep. The combined event uses the first schedule. Both source records stay private. The other schedule will be hidden for this month.</p>
   <div class="compareRow"><b>Field</b>${pair.map((x) => `<strong>${esc(x.event.title)}<small>${esc(x.kind)} · ${shortDate(x.event.startDate)} – ${shortDate(x.event.endDate)} · ${esc(x.event.visibility || 'public')}</small></strong>`).join('')}</div>
   ${fields.map((k, i) => `<div class="compareRow"><b>${['Title', 'Venue', 'Start', 'End', 'Audience', 'Notes'][i]}</b>${pair.map((x, j) => `<label><input type="radio" name="take${k}" value="${j}" ${j ? '' : 'checked'}> ${esc(x.event[k] || 'Blank')}</label>`).join('')}</div>`).join('')}
   <div class="panelActions">${button('firstOne', 'Keep first')}${button('secondOne', 'Keep second')}${button('distinct', 'Keep both as distinct')}${button('combine', 'Combine selected fields', true)}</div><p role="alert" id="dupError"></p>`,
      true,
    );
    function resolve(which) {
      const main = pair[which === 1 ? 1 : 0],
        extra = pair[which === 1 ? 0 : 1],
        patch = {};
      if (which === 2) {
        for (const k of fields)
          patch[k] = pair[+document.querySelector('input[name=take' + k + ']:checked').value].event[k] || '';
        if (patch.endTime && (!patch.startTime || patch.endTime <= patch.startTime)) {
          el('dupError').textContent = 'Choose an end time later than the start.';
          return;
        }
        patch.allDay = !patch.startTime;
        if (pair.some((i) => i.event.visibility === 'private')) patch.visibility = 'private';
      }
      if (
        !confirm(
          'Keep ' + (patch.title || main.event.title) + ' and hide all dates of the other entry this month?',
        )
      )
        return;
      const ref = (e) => ({
        title: e.title,
        day: e.startDate,
        source: e.info?.source || e.source || 'Local entry',
        log: e.info?.log || [],
        national: e.info?.national || '',
      });
      const history = [
        ...(main.event.info?.combined || []),
        ref(main.event),
        ref(extra.event),
        ...(extra.event.info?.combined || []),
      ];
      if (which === 2) {
        const e = personalize(main);
        Object.assign(e, patch);
        e.info = { ...e.info, combined: history };
      } else eventInfo(main, { combined: history });
      api.markHidden(extra.isUsaJamaat ? 'usaJamaatSeries' : 'personal', extra.seriesKey);
      close();
      current = null;
      api.save('event-combine');
    }
    set('firstOne', () => resolve(0));
    set('secondOne', () => resolve(1));
    set('combine', () => resolve(2));
    set('distinct', () => {
      close();
      accept(issue);
    });
  }
  api.renderChecks = () => {
    if (box.hidden) return;
    const all = [...listErrors(), ...openIssues(state.doc, config)].sort(
      (a, b) => groups.indexOf(a.group) - groups.indexOf(b.group) || (a.day || '').localeCompare(b.day || ''),
    );
    const list = all.filter((r) => category === 'All' || r.group === category),
      idx = Math.max(
        0,
        list.findIndex((x) => x.key === current),
      ),
      issue = list[idx];
    current = issue?.key;if(current)api.checkpoint14?.({category,current});
    el('checkBadge').textContent = el('preflightCount').textContent = all.length;
    const venue = issue?.reason === 'Missing venue',
      time = issue?.reason === 'Missing time',
      fit = issue?.group === groups[0],
      dupe = issue?.reason === 'Possible duplicate';
    const accepted = Object.keys(state.doc.settings.acceptedChecks || {}).length;
    const t = issue?.it?.event;
    box.innerHTML = `<div class="deskHeading"><div><small>${esc(state.doc.month)} · ${all.length} open</small><h2>Preflight</h2></div>${button('leaveChecks', 'Back to Edit')}</div>
     <div class="checkButtons">${button('auditViews', 'Who sees what?')}${button('checkOptions', 'Room & travel')}${button('checkNational', 'Revisions')}</div>
     <select id="severity" aria-label="Filter checks">${['All', ...groups].map((name) => `<option value="${name}" ${category === name ? 'selected' : ''}>${name} · ${name === 'All' ? all.length : all.filter((x) => x.group === name).length}</option>`).join('')}</select>
     ${
       issue
         ? `<section class="fixCard"><small>${issue.group} · ${idx + 1} of ${list.length}</small>
       <h3>${esc(issue.reason)}</h3><strong>${esc(rowName(issue))}</strong>
       ${issue.other ? '<p>Also · ' + esc(issue.other.event.title) + '</p>' : ''}
       ${
         venue || time || (fit && t)
           ? `<label>${venue ? 'Venue' : time ? 'Start time · Eastern' : 'Short grid title'}<input id="fixValue" type="${time ? 'time' : 'text'}" value="${fit ? esc(t.info?.short || '') : ''}" maxlength="${fit ? 110 : 200}"></label>
       ${
         venue
           ? '<div class="checkButtons">' +
             config.venues
               .slice(0, 4)
               .map((v, i) => `<button data-venue="${i}">${esc(v.name)}</button>`)
               .join('') +
             '</div>'
           : ''
       }
       <small>${issue.it.isUsaJamaat || t.league ? 'Timing and venue edits create a local override. ' : ''}Applies to all dates of this entry.</small>${button('applyFix', 'Save &amp; next', true)}`
           : ''
       }
       <div class="checkButtons">${dupe ? button('resolvePair', 'Compare entries', true) : ''}${button('fixMore', issue.parked ? 'Schedule' : t ? 'Edit event' : 'Day notes')}${issue.other ? button('fixSecond', 'Edit second') : ''}
       ${!fit && !issue.parked ? button('allowFix', dupe ? 'Distinct events' : venue ? 'Omit venue intentionally' : 'Accept exception') : ''}
       ${list.length > 1 ? button('nextFix', 'Skip') : ''}</div><div id="fixError" role="alert"></div></section>`
         : '<p class="notice">No open checks in this group.</p>'
     }
     <div class="checkQueue">${list.map((r, i) => `<button data-fix="${i}" class="${i === idx ? 'chosen' : ''}"><b>${esc(r.reason)}</b><small>${esc(rowName(r))}</small></button>`).join('')}</div>
     ${accepted ? button('resetAllowed', 'Reopen accepted checks (' + accepted + ')') : ''}
     ${button('passExport', 'Community copy', true)}`;
    set('leaveChecks', api.leaveChecks);
    set('passExport', () => el('communityBtn').click());
    set('auditViews', () => visibilityPopup(state.doc, state.filter));
    set('checkOptions', api.tools.limits);
    set('checkNational', () => api.tools.revisions());
    el('severity').onchange = (e) => {
      category = e.target.value;
      current = null;
      api.renderChecks();
    };
    if (accepted)
      set('resetAllowed', () => {
        if (api.editable()) {
          state.doc.settings.acceptedChecks = {};
          api.save('reopen-checks');
        }
      });
    focusDay(issue?.day);
    if (!issue) return;
    const go = (i) => {
      current = list[i].key;
      api.renderChecks();
      box.scrollTop = 0;
    };
    box.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => go(+b.dataset.fix)));
    if (el('nextFix')) set('nextFix', () => go((idx + 1) % list.length));
    if (el('allowFix')) set('allowFix', () => accept(issue));
    if (dupe) set('resolvePair', () => mergePair(issue));
    if (issue.other) set('fixSecond', () => api.run('edit', issue.other));
    set('fixMore', () =>
      issue.parked ? api.tools.park() : t ? api.run('edit', issue.it) : api.note(issue.day),
    );
    if (el('applyFix')) {
      box
        .querySelectorAll('[data-venue]')
        .forEach((b) => (b.onclick = () => (el('fixValue').value = config.venues[+b.dataset.venue].name)));
      set('applyFix', () => {
        const value = el('fixValue').value.trim();
        if (!api.editable()) return;
        if (!value || (time && t.endTime && value >= t.endTime)) {
          el('fixError').textContent = 'Enter a value and check the end time.';
          return;
        }
        if (fit) eventInfo(issue.it, { short: value });
        else {
          const e = personalize(issue.it);
          if (venue) e.location = value;
          else {
            api.shiftLinked(e, { ...e, startTime: value });
            Object.assign(e, { startTime: value, allDay: false, timePending: false });
          }
        }
        current = list[(idx + 1) % list.length]?.key;
        state.actionDate = issue.day;
        api.save('event-fix');
        box.scrollTop = 0;
      });
      el('fixValue').onkeydown = (e) => {
        if (e.key === 'Enter') el('applyFix').click();
      };
    }
  };
}
