// R6.5 local source-freeze check. No Forge SDK, network, signing, keys,
// environment-value reads, installs, deployments or data modifications.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const BASE='650d7dc537d2ec4b950564cd859461ebb74dcd58';
const allowed=['A\tdocs/D3.5E4C-R6.5-OPERATIONAL-READINESS.md','A\tscripts/d35-r65-preflight.mjs'].sort();
const git=(...args)=>{
 const p=spawnSync('git',['--no-optional-locks',...args],{encoding:'utf8',maxBuffer:8*1024*1024,timeout:15000,windowsHide:true});
 if(p.error||p.status!==0||typeof p.stdout!=='string')throw Error('GIT_QUERY_FAILED');
 return p.stdout;
};
const requireCheck=(ok,code)=>{if(!ok)throw Error(code);};
try{
 requireCheck(git('rev-parse','--show-prefix').trim()==='','RUN_FROM_REPO_ROOT');
 const head=git('rev-parse','HEAD').trim();
 requireCheck(/^[a-f0-9]{40}$/.test(head),'INVALID_HEAD');
 requireCheck(git('status','--porcelain=v1','--untracked-files=normal').trim()==='','WORKTREE_NOT_CLEAN');
 git('merge-base','--is-ancestor',BASE,head);
 const delta=git('diff','--name-status','--no-renames',BASE,head).trim().split(/\r?\n/).sort();
 requireCheck(JSON.stringify(delta)===JSON.stringify(allowed),'FROZEN_TREE_CHANGED');
 const provider=git('show','HEAD:src/privacy/d35-hosted-dispatch.js');
 requireCheck(provider.includes('export function hostedD35Authority(){return null;}'),'DEFAULT_PROVIDER_NOT_HELD');
 const admin=git('show','HEAD:src/index.js');
 requireCheck(admin.includes("if(Object.hasOwn(process.env,NATIVE_SELECTOR))register('nativeAdmin',()=>{throw Error('D35_STAGING_ACTIVATION_HELD');});"),'ADMIN_BOUNDARY_CHANGED');
 const tree=git('ls-tree','-r','--full-tree','-z',BASE);
 const digest=createHash('sha256').update(tree,'utf8').digest('hex');
 requireCheck(git('rev-parse','HEAD').trim()===head&&git('status','--porcelain=v1','--untracked-files=normal').trim()==='','WORKTREE_CHANGED_DURING_CHECK');
 console.log('D35_R65_PREFLIGHT='+JSON.stringify({schema:1,head,frozenBase:BASE,frozenTreeListingSha256:digest,changedFiles:delta.length,sourceFreeze:'PASS',defaultProvider:'HELD',activation:'NO_GO',cloudEvidence:'NOT_COLLECTED',testsExecutedByThisScript:0,releaseReady:false}));
}catch(e){
 const codes=['GIT_QUERY_FAILED','RUN_FROM_REPO_ROOT','INVALID_HEAD','WORKTREE_NOT_CLEAN','FROZEN_TREE_CHANGED','DEFAULT_PROVIDER_NOT_HELD','ADMIN_BOUNDARY_CHANGED','WORKTREE_CHANGED_DURING_CHECK'];
 console.log('D35_R65_PREFLIGHT='+JSON.stringify({schema:1,sourceFreeze:'HELD',reason:codes.includes(e?.message)?e.message:'UNEXPECTED_ERROR',activation:'NO_GO',releaseReady:false}));
 process.exitCode=1;
}
