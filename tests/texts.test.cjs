// Review 0.37 P0 #11: one story about encryption. New accounts are encrypted and the recovery code reopens them.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const files=['accounts.js','app.js','access.js','vault.js','voices.js'].map(f=>[f,fs.readFileSync('dist/'+f,'utf8')]);
test('no account-path text claims local recordings are unencrypted or that the code cannot open an encrypted account',()=>{for(const [f,s] of files)for(const bad of ['التسجيلات المحلية غير مشفرة','سجلات التطبيق المحلية غير مشفرة','الرمز لا يفتح حسابًا','ملف الاستعادة محفوظ لدى مسؤول الحساب','تشفير محلي اختياري','لا تدخل في ملفات التعلم'])assert.ok(!s.includes(bad),f+': '+bad);});
