/* Daily rhythm reminders (Android shell only): three local notifications, text only, stored in app preferences. The web build shows why they are unavailable. */
const REMINDER_SLOTS = [
  { key: 'morning', label: 'تلقين الصباح', hint: 'خمس دقائق مع الشيخ' },
  { key: 'afternoon', label: 'ترديد بعد العصر', hint: 'ثلاث دقائق' },
  { key: 'evening', label: 'تسميع قبل النوم', hint: 'درس اليوم مرة ثانية من الحفظ' }
];
function reminderBridge() {
  const n = window.RQNative;
  return n && typeof n.setReminders === 'function' && typeof n.getReminders === 'function' ? n : null;
}
function reminderState() {
  const n = reminderBridge();
  if (!n) return null;
  try {
    return JSON.parse(n.getReminders() || '{}');
  } catch {
    return {};
  }
}
function remindersPanel() {
  const n = reminderBridge();
  if (!n)
    return `<section class="card"><h2>تذكير إيقاع اليوم</h2><p class="muted">التذكير بإشعارات الهاتف متاح في تطبيق أندرويد فقط. في المتصفح يبقى «إيقاع اليوم» ظاهرًا في بيت الطفل دون إشعارات.</p></section>`;
  const st = reminderState() || {},
    slots = st.slots || {},
    two = n => String(n).padStart(2, '0');
  return `<section class="card" id="remindersPanel"><h2>تذكير إيقاع اليوم</h2><p class="muted">ثلاث لمسات قصيرة أفضل من جلسة طويلة. إشعار نصي محلي يفتح التطبيق؛ لا يغادر الهاتف شيء.</p>${st.permission === false ? '<p class="note notice">الهاتف لم يسمح بالإشعارات بعد. <button type="button" class="btn outline" id="reminderPermission">السماح بالإشعارات</button></p>' : ''}${REMINDER_SLOTS.map(
    s => {
      const v = slots[s.key] || {};
      return `<label class="check reminder-row"><input type="checkbox" data-reminder-on="${s.key}" ${v.on ? 'checked' : ''}> ${s.label} <small class="muted">${s.hint}</small> <input type="time" data-reminder-time="${s.key}" value="${two(v.hour ?? 7)}:${two(v.minute ?? 0)}"></label>`;
    }
  ).join(
    ''
  )}<div class="actions"><button type="button" class="btn" id="saveReminders">حفظ التذكير</button></div><p id="remindersMessage" role="status" class="muted"></p></section>`;
}
function bindReminders() {
  const n = reminderBridge();
  if (!n || !$('#remindersPanel')) return;
  $('#reminderPermission')?.addEventListener('click', () => n.requestReminderPermission());
  window.RQNativeReminderPermission = ok => {
    toast(ok ? 'سمح الهاتف بالإشعارات.' : 'لم يسمح الهاتف بالإشعارات؛ يمكن تفعيلها من إعدادات التطبيق.');
    render();
  };
  $('#saveReminders').onclick = () => {
    const slots = {};
    for (const s of REMINDER_SLOTS) {
      const on = $(`[data-reminder-on="${s.key}"]`).checked,
        raw = $(`[data-reminder-time="${s.key}"]`).value;
      if (on && !/^\d{2}:\d{2}$/.test(raw || '')) {
        $('#remindersMessage').textContent = 'اختر وقتًا لتذكير «' + s.label + '» قبل الحفظ.';
        return;
      }
      const [h, m] = (raw || '07:00').split(':').map(Number);
      slots[s.key] = { on, hour: h, minute: m };
    }
    const any = Object.values(slots).some(s => s.on);
    if (any && n.reminderPermission && !n.reminderPermission()) {
      n.requestReminderPermission();
    }
    let r = {};
    try {
      r = JSON.parse(n.setReminders(JSON.stringify({ child: student().name, slots })) || '{}');
    } catch {}
    const allowed = !n.reminderPermission || n.reminderPermission();
    $('#remindersMessage').textContent = r.ok
      ? any
        ? allowed
          ? 'حُفظ التذكير. يعمل حتى لو كان التطبيق مغلقًا.'
          : 'حُفظ التذكير، لكن الإشعارات غير مسموحة بعد؛ اسمح بها من نافذة الهاتف أو من إعدادات التطبيق، وإلا لن يظهر شيء.'
        : 'أُلغيت التذكيرات.'
      : 'تعذر حفظ التذكير.';
  };
}
