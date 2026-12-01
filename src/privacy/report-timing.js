// Forge guide: default seven days; historical Atlassian clarification: days.
// A visible override and an absent header are different trust decisions.
const DAY_MS=86_400_000;
export const DEFAULT_CYCLE_MS=7*DAY_MS;

export function interpretCycleHeader(header,{trustAbsentCycle=false,trustPresentCycleDays=false}={}){
  if(header?.kind==='absent')return trustAbsentCycle===true
    ?{cycleMs:DEFAULT_CYCLE_MS,cycleSource:'documented-default'}
    :{cycleMs:null,cycleSource:'absence-unverified'};
  if(header?.kind==='present'){
    const raw=header.value;
    if(trustPresentCycleDays===true&&typeof raw==='string'&&/^[1-9]\d{0,15}$/.test(raw)){
      const days=Number(raw),ms=days*DAY_MS;
      if(Number.isSafeInteger(days)&&Number.isSafeInteger(ms)&&ms>0)
        return {cycleMs:ms,cycleSource:'documented-override-days'};
    }
    return {cycleMs:null,cycleSource:'override-unverified'};
  }
  return {cycleMs:null,cycleSource:header?.kind==='unrecognized'?'unrecognized':'unreadable'};
}
