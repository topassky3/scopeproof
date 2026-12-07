// D3.5D.1: static source observation, not installation inventory or compliance.
// No application import, Forge call, environment-variable dump or data read.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync,lstatSync } from 'node:fs';
import { resolve,relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const rules=Object.freeze({
  storage: /\b(?:kvs|entity|transact|legacyGet|legacyIndex|createIfAbsent|replaceIfRevision|readAux|localStorage|sessionStorage|indexedDB)\b/,
  mutation: /\.(?:set|delete|execute|save|create|get_or_create|update|bulk_create|bulk_update|removeItem|setItem)\s*\(|\b(?:createReceipt|deleteLegacy|createCes|replaceIfRevision|createIfAbsent)\b/,
  external: /\b(?:requestJira|reportPersonalData|fetch|request|asUser|asApp|XMLHttpRequest|WebSocket|sendBeacon|invoke)\s*\(|@forge\/(?:api|bridge)/,
  logs: /\b(?:console|logger|logging)\s*\.|\b(?:print|traceback\.print_exc)\s*\(/,
  browser: /\b(?:localStorage|sessionStorage|indexedDB|document\.cookie|credentials|csrfToken|cache|createObjectURL|download)\b/,
  identity: /\b(?:accountId|actor|username|displayName|installationId|issueId|projectId|owner|email)\b/,
  exports: /\b(?:buildPdfDefinition|buildJsonReport|downloadReportPdf|projectMinimizedJson|createPdf|createObjectURL|download)\b/,
  dynamic: /\bimport\s*\(|\brequire\s*\(|\beval\s*\(|\bnew\s+Function\b/
});
export function selected(path){
  return path==='manifest.yml'||path==='package.json'||
    /^(?:src|backend|scripts|\.github\/workflows)\/.+\.(?:js|mjs|cjs|ts|tsx|mts|py|ya?ml|ps1)$/.test(path);
}
export function observeSource(path,source){
  const lines=source.split(/\r?\n/),hits={};
  for(const [category,pattern] of Object.entries(rules)){
    const matching=[];for(let i=0;i<lines.length;i++)if(pattern.test(lines[i]))matching.push(i+1);
    if(matching.length)hits[category]=matching;
  }
  return {path,sha256:createHash('sha256').update(source).digest('hex'),lines:lines.length,hits};
}
const git=(args,cwd)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:8*1024*1024});
export function inventorySources(cwd=root){
  const paths=git(['ls-files','-z'],cwd).split('\0').filter(selected).sort();
  if(new Set(paths).size!==paths.length||paths.length>1000)throw Error('D35_SOURCE_INVENTORY_SCOPE');
  const files=[];let bytes=0;
  for(const path of paths){
    const absolute=resolve(cwd,path),rel=relative(cwd,absolute);
    if(rel.startsWith('..')||!rel)throw Error('D35_SOURCE_INVENTORY_PATH');
    const st=lstatSync(absolute);
    if(!st.isFile()||st.isSymbolicLink()||st.size>1024*1024||(bytes+=st.size)>32*1024*1024)throw Error('D35_SOURCE_INVENTORY_BUDGET');
    files.push(observeSource(path,readFileSync(absolute,'utf8')));
  }
  const byCategory=Object.fromEntries(Object.keys(rules).map(k=>[k,{
    files:files.filter(f=>f.hits[k]).length,lines:files.reduce((n,f)=>n+(f.hits[k]?.length??0),0)
  }]));
  return {head:git(['rev-parse','HEAD'],cwd).trim(),trackedChanges:git(['status','--porcelain','--untracked-files=no'],cwd).trim()!=='',
    sourceFiles:files.length,bytes,byCategory,files,
    limitations:{lexicalCandidatesOnly:true,reachableWritersProven:false,installationCompleteness:false,releaseReady:false}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=inventorySources();
  if(!process.argv.includes('--details'))delete result.files;
  console.log(JSON.stringify(result,null,2));
}
