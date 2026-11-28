'use strict';
// Unsaved teacher forms and selected audio stay in memory; no automatic submission.
const teacherDrafts = new Map();
function teacherFormKey(form) {
  const sid = form.dataset.draftStudent;
  if (!sid) throw Error('ملف الطالب غير محدد لمسودة النموذج.');
  return sid + ':' + (form.id === 'assign' ? 'assignment' : 'review:' + form.dataset.review);
}
function captureTeacherDraft(form) {
  const key = teacherFormKey(form),
    old = teacherDrafts.get(key),
    fields = [],
    files = new Map(old?.files || []);
  for (const control of form.elements) {
    const name = control.name || control.id;
    if (!name || ['submit', 'button'].includes(control.type)) continue;
    if (control.type === 'file') {
      const file = control.files?.[0];
      if (file) {
        if (!file.type.startsWith('audio/') || !file.size || file.size > AUDIO_LIMIT) throw Error('اختر صوتًا غير فارغ وحتى ١٢ ميغابايت.');
        files.set(name, file);
      }
    } else fields.push({ name, value: control.value, checked: control.checked });
  }
  const draft = { studentId: form.dataset.draftStudent, fields, files };
  teacherDrafts.set(key, draft);
  return draft;
}
function restoreTeacherDraft(form) {
  const draft = teacherDrafts.get(teacherFormKey(form));
  if (!draft) return;
  for (const saved of draft.fields) {
    const control = form.elements.namedItem(saved.name);
    if (control && control.type !== 'file') {
      control.value = saved.value;
      if (['checkbox', 'radio'].includes(control.type)) control.checked = saved.checked;
    }
  }
  /* build 18: a judged recording is a closed row in the log; its saved draft opens the row as well as the form */
  if (form.dataset.review) for (let d = form.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  if (form.elements.scheduleMode && form.elements.nextDate) form.elements.nextDate.disabled = form.elements.scheduleMode.value !== 'manual';
  for (const control of form.elements) if (control.type === 'file') teacherAttachmentMarkup(form, control);
}
function teacherDraftFile(form, name) {
  const selected = form.elements.namedItem(name)?.files?.[0];
  return selected || teacherDrafts.get(teacherFormKey(form))?.files.get(name);
}
function clearTeacherDraft(form) {
  teacherDrafts.delete(teacherFormKey(form));
}
function teacherAttachmentMarkup(form, control) {
  const name = control.name || control.id,
    file = teacherDrafts.get(teacherFormKey(form))?.files.get(name);
  let note = control.parentElement.querySelector('[data-teacher-file-note]');
  if (!file) {
    if (note) note.remove();
    return;
  }
  if (!note) {
    note = document.createElement('div');
    note.dataset.teacherFileNote = '1';
    note.className = 'note';
    control.insertAdjacentElement('afterend', note);
  }
  note.textContent = 'مرفق في المسودة: ' + file.name + ' — لم يُحفظ في السجل بعد. ';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn outline';
  remove.textContent = 'إزالة المرفق من المسودة';
  remove.onclick = () => {
    if (isChildView()) return;
    teacherDrafts.get(teacherFormKey(form))?.files.delete(name);
    control.value = '';
    note.remove();
  };
  note.append(remove);
}
function bindTeacherDrafts() {
  if (page !== 'follow' || !['teacher', 'family'].includes(state.role) || isChildView()) return;
  document.querySelectorAll('#assign,form[data-review]').forEach(form => {
    form.dataset.draftStudent = state.activeStudentId;
    if (form.dataset.draftBound) return;
    form.dataset.draftBound = '1';
    restoreTeacherDraft(form);
    const remember = e => {
      if (e.target.type === 'file') return;
      try {
        captureTeacherDraft(form);
      } catch (error) {
        toast(error.message);
      }
    };
    form.addEventListener('input', remember);
    form.addEventListener('change', remember);
    form.addEventListener('click', e => {
      if (e.target.closest?.('[data-days]')) remember(e);
    });
    for (const control of form.elements)
      if (control.type === 'file') {
        control.addEventListener('click', () => {
          try {
            captureTeacherDraft(form);
          } catch (error) {
            toast(error.message);
          }
        });
        control.addEventListener('change', async () => {
          const file = control.files?.[0];
          if (!file) return;
          const sid = form.dataset.draftStudent;
          try {
            captureTeacherDraft(form);
            await withAdultFiles([file], 'follow', async () => {
              const ticket = requireAdult();
              await updateSettings(s => ({ ...s, activeStudentId: sid, role: 'teacher' }), ticket);
              checkAdultTicket(ticket);
              render();
              toast('المرفق ومسودة النموذج جاهزان. راجعهما ثم اضغط الحفظ؛ لم يُرسل شيء تلقائيًا.');
            });
          } catch (error) {
            toast(error.message);
          }
        });
      }
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent =
      'التعديلات والمرفق تبقى مسودة مؤقتة عند القفل أو التنقل، وتُفقد عند إعادة تشغيل التطبيق. اضغط الحفظ لإضافتها إلى السجل.';
    form.append(note);
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'btn outline';
    reset.textContent = 'مسح تعديلات النموذج غير المحفوظة';
    reset.onclick = () => {
      if (isChildView()) return;
      clearTeacherDraft(form);
      render();
    };
    form.append(reset);
  });
}
async function teacherSubmit(form, run) {
  if (form.dataset.saving) return;
  const ticket = requireAdult();
  form.dataset.saving = '1';
  const buttons = [...form.querySelectorAll('button[type="submit"],button:not([type])')];
  buttons.forEach(b => (b.disabled = true));
  try {
    await run(ticket);
  } finally {
    delete form.dataset.saving;
    buttons.forEach(b => {
      if (b.isConnected) b.disabled = false;
    });
  }
}
