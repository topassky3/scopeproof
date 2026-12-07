// D3.5C.1B: prospective JSON and replay checks, offline only.
// Consistency is not authenticated provenance, authorization or anonymity.
import { blankReview, applyCommand } from '../domain.js';
import { sameRecordValue } from '../shared/record-equality.js';

const fail = () => { throw Error('MINIMAL_PERSISTENT_SCHEMA_INVALID'); };
const uuid = s => typeof s === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const iso = s => typeof s === 'string' && Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString() === s;

// Require a detached JSON tree before serialization: no implicit coercion,
// getters, custom toJSON, prototypes, hidden properties, aliases or holes.
// Bounds limit traversal even before the serialized-byte check.
export function assertPlainMinimalJson(value, maxNodes) {
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1) fail();
  const seen = new WeakSet();
  let nodes = 0;
  function visit(x, depth) {
    if (++nodes > maxNodes || depth > 12) fail();
    if (x === null || typeof x === 'string' || typeof x === 'boolean') return;
    if (typeof x === 'number' && Number.isFinite(x) && !Object.is(x,-0)) return;
    if (!x || typeof x !== 'object' || seen.has(x) || Object.getOwnPropertySymbols(x).length) fail();
    seen.add(x);
    const array = Array.isArray(x);
    if (Object.getPrototypeOf(x) !== (array ? Array.prototype : Object.prototype)) fail();
    const keys = Object.getOwnPropertyNames(x);
    if (array) {
      if (x.length > maxNodes || keys.length !== x.length + 1) fail();
      for (let i=0; i<x.length; i++) descend(String(i));
    } else {
      for (const key of keys) descend(key);
    }
    function descend(key) {
      const d = Object.getOwnPropertyDescriptor(x,key);
      if (!d || !d.enumerable || !Object.hasOwn(d,'value')) fail();
      visit(d.value,depth+1);
    }
  }
  visit(value,0);
}

// Caller already checked closed schema, operation links, identity and bounds.
// Reconstruct only the ordinary domain transitions. The recorded marker is
// passed to the domain engine, never resolved to a person. Transient generated
// event/decision IDs and timestamps are replaced with the observed metadata;
// exact final equality then checks all remaining fields and array ordering.
// This does not prove that a self-consistent history came from authorized calls.
export function assertStrictMinimalHistory(review) {
  if (!/^[A-Z][A-Z0-9_]*$/.test(review.projectKey) ||
      !review.issueKey.startsWith(review.projectKey+'-')) fail();
  const ids = new Set();
  for (const item of [...review.events,...review.approvals]) {
    if (!uuid(item.id) || ids.has(item.id)) fail();
    ids.add(item.id);
  }
  const byMarker = new Map();
  function put(item,kind,requirement) {
    if (!iso(item.createdAt) || byMarker.has(item.actor)) fail();
    byMarker.set(item.actor,{item,kind,requirement});
  }
  for (const r of review.requirements) for (const v of r.versions) put(v,'requirement',r);
  for (const e of review.evidence) put(e,'evidence');
  for (const d of review.approvals) put(d,'decision');

  let state = blankReview({id:review.issueId,key:review.issueKey,summary:review.summary,
    projectId:review.projectId,projectKey:review.projectKey});
  const used = new Set();
  for (let i=0; i<review.events.length;) {
    const event = review.events[i];
    const marker = event.actor;
    const group = [event];
    if (!iso(event.createdAt) || used.has(marker)) fail();
    used.add(marker);
    if (review.events[i+1]?.actor === marker) group.push(review.events[i+1]);
    if (group.some(e => !iso(e.createdAt) || e.createdAt !== event.createdAt)) fail();
    const link = byMarker.get(marker);
    if (!link) fail();
    const {item,kind,requirement} = link;
    let cmd;
    switch (event.type) {
      case 'requirement-created':
        if (kind !== 'requirement' || item.version !== 1) fail();
        cmd = {type:'addRequirement', title:item.title, mandatory:requirement.mandatory};
        break;
      case 'requirement-updated':
        if (kind !== 'requirement' || item.version <= 1) fail();
        cmd = {type:'publishVersion', requirementId:requirement.id, title:item.title};
        break;
      case 'evidence-added':
        if (kind !== 'evidence' || typeof item.url !== 'string') fail();
        cmd = {type:'addEvidence', requirementId:item.requirementId, title:item.title, result:item.result, url:item.url};
        break;
      case 'review-approved':
      case 'review-rejected':
        if (kind !== 'decision' || item.type !== (event.type==='review-approved'?'approved':'rejected') ||
            typeof item.note !== 'string') fail();
        cmd = {type:item.type==='approved'?'approve':'reject', note:item.note};
        break;
      default: fail();
    }
    const priorEvents = state.events.length;
    state = applyCommand(state,{...cmd,expectedRevision:state.revision},marker);
    const generated = state.events.slice(priorEvents);
    if (generated.length !== group.length) fail();
    for (let j=0; j<generated.length; j++) {
      generated[j].id = group[j].id;
      generated[j].createdAt = group[j].createdAt;
      if (!sameRecordValue(generated[j],group[j])) fail();
    }
    let actual;
    if (cmd.type==='addRequirement') actual=state.requirements.at(-1).versions.at(-1);
    else if (cmd.type==='publishVersion') actual=state.requirements.find(r=>r.id===cmd.requirementId).versions.at(-1);
    else if (cmd.type==='addEvidence') actual=state.evidence.at(-1);
    else {actual=state.approvals.at(-1);actual.id=item.id;}
    actual.createdAt=event.createdAt;
    if (!sameRecordValue(actual,item)) fail();
    i+=group.length;
  }
  if (used.size !== byMarker.size || !sameRecordValue(state,review)) fail();
}
