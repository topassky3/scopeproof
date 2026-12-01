// The evaluation candidate keeps selection only in the mounted App state.
// Retire legacy ScopeProof session preferences without reading their values,
// recording their account identifiers or touching unrelated storage.
const LEGACY_PREFIX='scopeproof:selected-review:v1:';
export function clearLegacySelections(storage){
 let removed=0,complete=true;
 try{
  const target=storage();
  const length=target.length;
  if(!Number.isSafeInteger(length)||length<0)return {removed,complete:false};
  const keys=[];
  for(let i=0;i<length;i++){
   const key=target.key(i);
   if(typeof key==='string'&&key.startsWith(LEGACY_PREFIX))keys.push(key);
  }
  // Enumerate first, since deletion changes browser Storage indices.
  for(const key of keys){
   try{target.removeItem(key);removed++;}catch{complete=false;}
  }
 }catch{complete=false;}
 return {removed,complete};
}
