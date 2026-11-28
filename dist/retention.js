/* Build 19 (owner, 13 Nov 2026): the adults are told when the sound of old recordings may be removed (RQRetention says which and why), see how many and
   how much, and confirm. Nothing is removed without that confirmation. The record, its judgements, its dates and the digest a teacher signed stay; only
   the sound goes, and only from this device (backups made before keep it). «لاحقًا» hides the notice on this device for a week.
   Build 20 (review of build 19): the sound's own digest is kept, so a teacher's form-2 signature still covers the record (N-R19-01); every signature that
   holds now must still hold afterwards, or that recording keeps its sound; the confirmation says when approved recordings are among those offered (N-R19-02);
   and eligibility is decided again on the record as stored, inside the removal's own guard against changes from another window (N-R19-03).
   Build 21 (review of build 20, N-R20-01): the signature check runs on that same stored record, so a signature arriving during the preparation is seen.
   Build 22 (review of build 21, N-R21-01): the trust settings' revision is fixed before the authority is computed and is the one the removal checks. */
let pruneBusy = false;
function retentionList(now = Date.now()) {
  const data = typeof mushaf !== 'undefined' ? mushaf : null,
    day = localDay(new Date(now)),
    c = retentionList.cache;
  if (c && c.ev === state.events && c.auth === state.reviewAuthority && c.students === state.students && c.day === day && c.data === data)
    return c.list;
  const list = state.students.flatMap(p => RQRetention.candidates(state, p.id, data, now));
  retentionList.cache = { ev: state.events, auth: state.reviewAuthority, students: state.students, day, data, list };
  return list;
}
function pruneLaterUntil() {
  try {
    return Number(localStorage.getItem('rq-prune-later:' + runtimeAccount.id)) || 0;
  } catch {
    return 0;
  }
}
/* «label: number», so the count needs no agreement with its noun (review 0.37: «١ سطور») */
function pruneParts(list) {
  const refused = list.filter(x => x.reason === 'refused').length,
    done = list.length - refused;
  return [refused ? `مرفوضة مضى على الحكم عليها أسبوع: ${fmt(refused)}` : '', done ? `من سور دخلت «مصحفي بصوتي» كاملة: ${fmt(done)}` : '']
    .filter(Boolean)
    .join('. ');
}
function retentionNoticeMarkup(now = Date.now()) {
  if (!runtimeAccount || isChildView() || needsSetup() || pruneLaterUntil() > now || typeof RQRetention === 'undefined') return '';
  const list = retentionList(now);
  if (!list.length) return '';
  return `<div class="note notice" id="pruneNotice">يمكن حذف صوت ${countAr(list.length, 'recording')} (نحو ${size(RQRetention.bytesOf(list))}). ${pruneParts(list)}. يبقى كل تسجيل في السجل بحكمه وتاريخه. <button class="btn" type="button" id="pruneReview">راجعها</button> <button class="btn outline" type="button" id="pruneLater">لاحقًا</button></div>`;
}
function pruneDialogMarkup(list) {
  const rows = state.students
    .map(p => {
      const mine = list.filter(x => x.studentId === p.id);
      if (!mine.length) return '';
      const refused = mine.filter(x => x.reason === 'refused'),
        done = mine.filter(x => x.reason !== 'refused'),
        approved = done.filter(x => x.approved).length,
        names = [...new Set(done.map(x => x.surah))];
      return `<li><strong>${esc(p.name)}</strong>: ${[
        refused.length ? `مرفوضة: ${countAr(refused.length, 'recording')} (${size(RQRetention.bytesOf(refused))})` : '',
        done.length
          ? `من ${names.map(n => 'سورة ' + esc(n)).join('، ')}: ${countAr(done.length, 'recording')}${approved ? `، منها معتمدة: ${fmt(approved)}` : ''} (${size(RQRetention.bytesOf(done))})`
          : ''
      ]
        .filter(Boolean)
        .join('؛ ')}</li>`;
    })
    .join('');
  return `<h2>حذف صوت تسجيلات قديمة</h2><p>يُحذف الصوت وحده، نهائيًا من هذا الجهاز. يبقى كل تسجيل في السجل بحكمه وتاريخه، ويبقى تسجيل السورة كاملة في «مصحفي بصوتي». التسجيلات المعتمدة تبقى مرجعًا، إلا تسجيلات سورة دخل تسجيلها الكامل «مصحفي بصوتي»: يغني عنها تسجيل السورة كاملة، فتُعرض هنا بعد أسبوع من اعتماده، والمعتمد منها معها.</p><ul class="prune-list">${rows}</ul><p class="muted">المرفوض: ما حكم عليه المعلم أو الأسرة بأن فيه أخطاء، أو يُعاد، أو لم يُحفظ بعد، ومضى على الحكم أسبوع. يبقى صوت أي تسجيل عليه توقيع معلم لا يثبت بدونه. النسخ الاحتياطية المحفوظة قبل الحذف تبقى كما هي، واستعادتها لا تعيد الصوت المحذوف.</p><div class="actions"><button class="btn danger" type="button" id="pruneConfirm">احذف صوت ${countAr(list.length, 'recording')}</button> <button class="btn outline" type="button" id="pruneCancel">إلغاء</button></div><p id="pruneProgress" role="status"></p>`;
}
function openPruneDialog() {
  requireAdult();
  const dialog = $('#pruneDialog'),
    list = retentionList();
  if (!dialog || !list.length) return;
  dialog.innerHTML = pruneDialogMarkup(list);
  dialog.showModal();
  $('#pruneCancel').onclick = () => dialog.close();
  $('#pruneConfirm').onclick = () => pruneNow(list);
}
/* build 20 (N-R19-03): the family's own judgement registry as stored now (another window may have added to it); it only grows */
async function refreshFamilyOwn() {
  if (runtimeAccount?.role !== 'family' || typeof familyOwn === 'undefined') return;
  const v = await new Promise(ok => {
    try {
      const tx = db.transaction('data'),
        r = tx.objectStore('data').get(FAMILY_OWN_KEY);
      let value = null;
      r.onsuccess = () => {
        value = r.result;
      };
      tx.oncomplete = () => ok(value);
      tx.onerror = tx.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
  if (v?.format === 'rafiq-family-own' && Array.isArray(v.ids))
    for (const id of v.ids) if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id)) familyOwn.add(id);
}
async function pruneNow(list) {
  if (pruneBusy) return;
  pruneBusy = true;
  const ticket = requireAdult(),
    dialog = $('#pruneDialog'),
    progress = $('#pruneProgress'),
    confirm = $('#pruneConfirm');
  if (confirm) confirm.disabled = true;
  try {
    const byId = new Map(state.events.map(e => [e.id, e])),
      items = [];
    let vouched = 0;
    for (const [i, c] of list.entries()) {
      const event = byId.get(c.id);
      if (!event || event.pruned !== undefined) continue;
      const full = await RQStorage.resolveEvent(db, event);
      checkAdultTicket(ticket);
      if (typeof full.payload.audio !== 'string') continue;
      items.push({ id: c.id, reason: c.reason, chars: full.payload.audio.length, audio: await RQTrust.audioDigest(full.payload.audio) });
      if (progress) progress.textContent = `جارٍ التجهيز: ${fmt(i + 1)} من ${fmt(list.length)}`;
    }
    if (!items.length) throw Error('لم يبق ما يُحذف صوته؛ تغيّر السجل.');
    if (typeof releasePrivateAudio === 'function') releasePrivateAudio();
    const task = writeQueue.then(async () => {
      checkAdultTicket(ticket);
      /* build 20 (N-R19-03): eligibility is decided again on the record, the trust settings and the family's judgement registry as stored now, not on this
         window's copy; the removal's own transaction then checks that no record was added or removed and the trust settings did not change since */
      await loadSecurity();
      /* build 22 (review of build 21, N-R21-01): the trust settings' revision is fixed here, before the authority and the eligibility are computed, and that
         same number goes to the removal's transaction. This window may reload the settings at any await below (another window linked a teacher and said so
         on the trust channel): then everything computed here is stale, so the whole removal stops. */
      const security = securityConfig.revision,
        settled = () => {
          if (securityConfig.revision !== security) throw Error('تغيّرت إعدادات التوثيق منذ التجهيز؛ لم يُحذف شيء. أعد المحاولة.');
        };
      await refreshFamilyOwn();
      settled();
      const keep = { role: state.role, activeStudentId: state.activeStudentId },
        view = await RQStorage.readView(db);
      settled();
      const fresh = await reconcileAuthority({ ...view, ...keep });
      settled();
      const own = typeof familyOwn !== 'undefined' ? familyOwn : new Set(),
        pending = new Set(
          fresh.events
            .filter(
              e =>
                e.type === 'review' &&
                !e.proof &&
                e.payload.by === 'family' &&
                e.payload.familyAccount === runtimeAccount?.id &&
                !own.has(e.id)
            )
            .map(e => e.payload.submissionId)
        ) /* a family judgement saved and not yet registered: wait for it */,
        at = Date.now(),
        data = typeof mushaf !== 'undefined' ? mushaf : null,
        still = new Set(fresh.students.flatMap(p => RQRetention.candidates(fresh, p.id, data, at)).map(x => x.id)),
        eligible = items.filter(x => still.has(x.id) && !pending.has(x.id)),
        now = [];
      /* build 20 (N-R19-01), moved here in build 21 (review of build 20, N-R20-01): every signature that holds on the recording must still hold on it without
         its sound (form 2), or its sound stays. Checked on the record as stored now, so a signature that arrived from another window during the preparation
         counts too, whether or not its teacher is linked on this device; the removal's own transaction then refuses any record added after this read. */
      const signedOn = new Map();
      for (const e of fresh.events)
        if (e.type === 'review' && e.proof) {
          const l = signedOn.get(e.payload.submissionId);
          l ? l.push(e) : signedOn.set(e.payload.submissionId, [e]);
        }
      const stored = new Map(fresh.events.map(e => [e.id, e]));
      for (const item of eligible) {
        const event = stored.get(item.id);
        if (!event || event.pruned !== undefined) continue;
        const full = await RQStorage.resolveEvent(db, event);
        settled();
        const after = {
          ...full,
          payload: { ...full.payload, audio: RQ.PRUNED_AUDIO },
          pruned: { version: 2, at: new Date().toISOString(), audio: item.audio, chars: item.chars, reason: item.reason }
        };
        let holds = true;
        for (const r of signedOn.get(item.id) || []) {
          const review = await RQStorage.resolveEvent(db, r),
            before = (await RQTrust.verifyReview(review, full)).status,
            without = (await RQTrust.verifyReview(review, after)).status;
          settled();
          if (before === 'valid' && without !== 'valid') {
            holds = false;
            break;
          }
        }
        if (holds) now.push(item);
        else vouched++;
      }
      checkAdultTicket(ticket);
      settled();
      if (!now.length)
        throw Error(vouched ? 'يبقى صوت هذه التسجيلات: عليها توقيع معلم لا يثبت بدونه.' : 'لم يبق ما يُحذف صوته؛ تغيّر السجل.');
      const done = await RQStorage.prune(db, now, { expected: { ids: fresh.events.map(e => e.id), security } });
      state = await reconcileAuthority({ ...(await RQStorage.readView(db)), ...keep });
      if (adultLocked()) {
        state.role = 'student';
        adultView = false;
      }
      return done;
    });
    writeQueue = task.catch(() => {});
    const done = await task,
      bytes = Math.round(items.filter(x => done.includes(x.id)).reduce((n, x) => n + x.chars, 0) * 0.75);
    if (typeof manualDescriptions !== 'undefined') manualDescriptions.clear();
    dialog?.close();
    render();
    toast(
      `حُذف صوت ${countAr(done.length, 'recording')}، ووُفّر نحو ${size(bytes)}. بقي كل حكم وتاريخ.${vouched ? ` وبقي صوت ${countAr(vouched, 'recording')}: عليها توقيع معلم لا يثبت بدونه.` : ''}`
    );
  } catch (e) {
    if (progress) progress.textContent = e.message;
    toast(e.message);
  } finally {
    pruneBusy = false;
    if (confirm?.isConnected) confirm.disabled = false;
  }
}
/* the note shown where a recording would play */
function prunedNote(e, child = false) {
  /* build 23 (N-FRESH-03): when the judgement it kept no longer counts (its teacher unlinked), say so; it cannot be judged again without its sound */
  const judged = typeof RQ === 'undefined' || !!RQ.latestReview(state, e.id);
  return `<p class="muted pruned-note">${child ? 'هذه المحاولة بلا صوت الآن؛ حذفه الكبار بعد أن حُكم عليها.' : `حُذف صوت هذا التسجيل في ${esc(new Date(e.pruned.at).toLocaleDateString('ar-EG'))} بعد تأكيد الكبار؛ ${judged ? 'بقي حكمه وتاريخه.' : 'بقي تاريخه، ولا حكم نافذ عليه الآن (لعل معلمه لم يعد مربوطًا). لا يُحكم عليه من جديد بلا صوت، ولا ينتظر سماعًا.'}`}</p>`;
}
function bindRetention() {
  const review = $('#pruneReview'),
    later = $('#pruneLater');
  if (review)
    review.onclick = () => {
      try {
        openPruneDialog();
      } catch (e) {
        toast(e.message);
      }
    };
  if (later)
    later.onclick = () => {
      try {
        localStorage.setItem('rq-prune-later:' + runtimeAccount.id, String(Date.now() + RQRetention.WEEK));
      } catch {}
      render();
    };
}
