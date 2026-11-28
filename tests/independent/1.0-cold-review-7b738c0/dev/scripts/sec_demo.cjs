// Small demonstrations against the repo's own modules (Node, no browser). Usage: node sec_demo.cjs <repo>
const path=require('path'),repo=path.resolve(process.argv[2]);
const A=require(repo+'/dist/access-core.js'),V=require(repo+'/dist/vault-core.js'),AC=require(repo+'/dist/accounts-core.js'),C=require(repo+'/dist/crypto.js');
(async()=>{
  // 1. Adults' PIN: the growing delay is a wall-clock timestamp stored in the record.
  let rec=await A.createPin('4831');const t0=Date.now();
  for(let i=0;i<9;i++)rec=A.failed(rec,t0);
  console.log('1) after 9 wrong PINs: wait now =',A.wait(rec,t0)/1000,'s; wait if the device clock is moved +6 min =',A.wait(rec,t0+6*60e3)/1000,'s; attempts kept =',rec.attempts);
  console.log('   max delay ever =',Math.max(...Array.from({length:100},(_,i)=>{let r={...rec,attempts:i};return A.failed(r,0).blockedUntil}))/1000,'s');
  // cost of one PIN guess (PBKDF2 600k)
  let t=Date.now();await A.verifyPin(rec,'0000');const one=Date.now()-t;
  console.log('   one PIN check on this machine:',one,'ms; whole 4-digit space ≈',(one*1e4/3600e3).toFixed(1),'h single-thread (needs the unlocked record)');
  // 2. Recovery code normalisation: O is turned into 0, then 0 is removed (alphabet has neither).
  console.log('2) normalizeCode("ABCD-EFGH-JKLM-NPQO") =',JSON.stringify(AC.normalizeCode('ABCD-EFGH-JKLM-NPQO')),'(length',AC.normalizeCode('ABCD-EFGH-JKLM-NPQO').length+')');
  // 3. KDF strength: files that leave the device vs the local vault.
  console.log('3) iterations: vault',V.ITERATIONS,'adult lock',A.ITERATIONS,'| exchange/backup files:',require(repo+'/dist/backup-stream-core.js').ITERATIONS,'(crypto.js: 210000)');
  t=Date.now();const env=await C.encrypt({a:1},'correct horse battery');console.log('   exchange envelope:',env.kdf,env.iterations,'derive+encrypt',Date.now()-t,'ms; min pass-phrase length 12; a file with another iteration count is refused:',await C.decrypt({...env,iterations:600000},'correct horse battery').then(()=>'accepted',e=>'refused'));
  // 4. Vault rows are bound to (store,key) but not to a row version: an older ciphertext of the same row still opens.
  const id='a'.repeat(32);const {header,key}=await V.create(id,'a long account password');
  const v1=await V.seal(header,key,'data','state',{n:1}),v2=await V.seal(header,key,'data','state',{n:2});
  console.log('4) older sealed row of the same key opens:',JSON.stringify(await V.open(header,key,'data','state',v1)),'; moved to another key:',await V.open(header,key,'data','other',{...v1,key:'other'}).then(()=>'opens',()=>'refused'));
  // 5. Which rows of an account database stay in clear
  console.log('5) rows kept in clear by design:',['vault-key-v1','adult-access-v1','local-accounts-v1','account-recovery-v1'].filter(k=>!V.isPrivate('data',k)).join(', '),'| adult-pin-v1 private:',V.isPrivate('data','adult-pin-v1'));
})();
