import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const data=fs.mkdtempSync(path.join(os.tmpdir(),'crow-reg-'));
process.env.CROW_DATA_DIR=data;
const {beginRegistration,handleRegistrationInteraction}=await import('../src/registration.js');
test.after(()=>fs.rmSync(data,{recursive:true,force:true}));
function fake(id,customId='',fields=null){
  return {guildId:'g',user:{id,username:id},customId,fields,
    isButton:()=>!fields,isModalSubmit:()=>Boolean(fields),
    async showModal(modal){this.modal=modal.toJSON();},
    async reply(reply){this.response=reply;},
    async update(reply){this.response=reply;}};
}
function profileFields(riot='까마귀#KR1',tier='GOLD'){
  return {getTextInputValue:()=>riot,getStringSelectValues:k=>k==='v3_lanes'?['MID']:[tier]};
}
function detailsFields(){return {getStringSelectValues:()=>['2'],getTextInputValue:()=>null};}
test('등록 제한은 최초 시작부터 10분, 중복 클릭으로 연장하지 않는다',async t=>{
  let now=1000000;
  t.mock.method(Date,'now',()=>now);
  const first=fake('u1');await beginRegistration(first,'s');
  now+=9*60*1000;
  const again=fake('u1');await beginRegistration(again,'s');
  assert.equal(first.modal.custom_id,again.modal.custom_id);
  now+=60*1000;
  await assert.rejects(handleRegistrationInteraction(fake('u1',first.modal.custom_id,profileFields())),/10분.*만료/);
  const next=fake('u1');await beginRegistration(next,'s');
  assert.notEqual(first.modal.custom_id,next.modal.custom_id);
});
test('중복 클릭은 세부 정보 및 최종 확인 단계와 기존 토큰을 유지한다',async()=>{
  const first=fake('u2');await beginRegistration(first,'s');
  const token=first.modal.custom_id.split(':')[2];
  await handleRegistrationInteraction(fake('u2',first.modal.custom_id,profileFields()));
  const again=fake('u2');await beginRegistration(again,'s');
  assert.equal(again.modal.custom_id,'crowv3:details:'+token);
  await handleRegistrationInteraction(fake('u2',again.modal.custom_id,detailsFields()));
  const confirm=fake('u2');await beginRegistration(confirm,'s');
  assert.match(confirm.response.content,/최종 등록 정보/);
  assert.equal(confirm.response.components[0].toJSON().components[0].custom_id,'crowv3:save:'+token);
  await assert.rejects(handleRegistrationInteraction(fake('u2',first.modal.custom_id,profileFields())),/이전 등록 단계/);
});
test('롤 ID 형식 오류 후 기존 등록 세션으로 다시 입력한다',async()=>{
  const first=fake('u3');await beginRegistration(first,'s');
  await assert.rejects(handleRegistrationInteraction(fake('u3',first.modal.custom_id,profileFields('까마귀'))),/형식 오류.*다시 입력/);
  const again=fake('u3');await beginRegistration(again,'s');
  assert.equal(again.modal.custom_id,first.modal.custom_id);
});
test('다른 모집판 중복 클릭은 등록 대상을 바꾸지 않으며 타인은 세션을 지울 수 없다',async()=>{
  const first=fake('u4');await beginRegistration(first,'s');
  const other=fake('u4');await beginRegistration(other,'f',false,{mode:'flex'});
  assert.match(other.response.content,/내전 등록이 이미 진행 중/);
  const token=first.modal.custom_id.split(':')[2];
  assert.equal(other.response.components[0].toJSON().components[0].custom_id,'crowv3:resume:'+token);
  await assert.rejects(handleRegistrationInteraction(fake('intruder',first.modal.custom_id,profileFields())),/다른 사용자/);
  const again=fake('u4');await beginRegistration(again,'s');
  assert.equal(again.modal.custom_id,first.modal.custom_id);
});
