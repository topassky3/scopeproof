// R6.5B.2 — prepared QA provider, dependency-injected only.
// No process.env reads, network, private keys, signing or actual activation.
import {createHash,createPublicKey} from 'node:crypto';
import {nativeDispatchIdentity,nativeConfigOK,verifyNativeCaptureEnvelope} from './d35-native-dispatch.js';
import {createD35HostedDispatch} from './d35-hosted-dispatch.js';
import {NATIVE_SELECTOR} from './d35-staging-authority.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
export const QA_SETTING_KEYS=Object.freeze(['D35_QA_CONFIG','D35_QA_RELEASE_PUBLIC','D35_QA_ORDINARY_PUBLIC','D35_QA_CLOSE_PUBLIC','D35_QA_CAPTURE_A','D35_QA_CAPTURE_B']);
const fail=()=>{throw Error('D35_QA_PROVIDER_HELD');};
const hash=s=>createHash('sha256').update(s).digest('hex');
function snapshot(read){
 const s=read();assertPlainMinimalJson(s,7);
 if(!s||Object.keys(s).length!==QA_SETTING_KEYS.length||!QA_SETTING_KEYS.every(k=>Object.hasOwn(s,k)&&typeof s[k]==='string'&&s[k].length>0&&Buffer.byteLength(s[k],'utf8')<=3072))fail();
 return structuredClone(s);
}
function canonical(s){const v=JSON.parse(s);if(JSON.stringify(v)!==s)fail();return v;}
function publicKey(s){
 if(!s.startsWith('-----BEGIN PUBLIC KEY-----\n')||s.length>1024)fail();
 const k=createPublicKey(s);if(k.asymmetricKeyType!=='ed25519'||k.export({type:'spki',format:'pem'})!==s)fail();return k;
}
export function createD35PreparedQaProvider({isolated,readSettings,getContext,clock}={}){
 try{
  if(isolated!==true||typeof readSettings!=='function'||typeof getContext!=='function'||clock!==undefined&&typeof clock!=='function')fail();
  const source=snapshot(readSettings),config=canonical(source.D35_QA_CONFIG);
  if(!nativeConfigOK(config,true)||config.sites.length!==2)fail();
  const identity=nativeDispatchIdentity(getContext(),true,config);
  if(!config.sites.includes(identity.cloudId))fail();
  const keys=['RELEASE','ORDINARY','CLOSE'].map(k=>publicKey(source['D35_QA_'+k+'_PUBLIC']));
  if(new Set(keys.map(k=>k.export({type:'spki',format:'der'}).toString('hex'))).size!==3)fail();
  const permits=['A','B'].map(k=>{
   const envelope=canonical(source['D35_QA_CAPTURE_'+k]),statement=verifyNativeCaptureEnvelope(envelope,keys[0]);
   if(statement.environmentId!==config.environmentId||statement.configDigest!==hash(source.D35_QA_CONFIG)||!config.sites.includes(statement.cloudId))fail();
   return {envelope,statement};
  });
  if(new Set(permits.map(x=>x.statement.cloudId)).size!==2||new Set(permits.map(x=>x.statement.nonce)).size!==2||
    permits[0].statement.commit!==permits[1].statement.commit||permits[0].statement.buildDigest!==permits[1].statement.buildDigest)fail();
  const chosen=permits.find(x=>x.statement.cloudId===identity.cloudId);
  if(!chosen)fail();
  let held=false;
  function gate(){
   if(held)fail();
   try{if(!equal(snapshot(readSettings),source)||!equal(nativeDispatchIdentity(getContext(),true,config),identity))fail();}
   catch{held=true;fail();}
  }
  gate();
  return Object.freeze({isolated:true,readConfig:()=>{gate();return structuredClone(config);},readPermit:()=>{gate();return structuredClone(chosen.envelope);},
   get releasePublicKey(){gate();return source.D35_QA_RELEASE_PUBLIC;},get ordinaryPublicKey(){gate();return source.D35_QA_ORDINARY_PUBLIC;},
   get closePublicKey(){gate();return source.D35_QA_CLOSE_PUBLIC;},clock:()=>{gate();return (clock??Date.now)();}});
 }catch{fail();}
}
// This composition is for isolated verification; never imported into the live
// entry barrier. A future approved activation must supply trusted settings.
export function createD35PreparedQaDispatch({isolated,readSettings,clock}={}){
 return async(deps,args)=>{
  const dispatch=createD35HostedDispatch(()=>{
   if(isolated!==true||args?.getEnv()?.[NATIVE_SELECTOR]!=='isolated-qa-v1')fail();
   return {native:createD35PreparedQaProvider({isolated,readSettings,getContext:args.getContext,clock})};
  });
  return dispatch(deps,args);
 };
}
