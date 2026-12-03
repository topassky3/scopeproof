// B3.5: local snapshots only; no server calls, storage or trusted certificate.
import {summarize} from '../domain.js';
import {assertMinimalReviewSchema} from '../privacy/minimal-schema.js';
import {assertMinimalOperationActors} from '../privacy/minimal-operation.js';
import {PORTABLE_MAX_REVISIONS,PORTABLE_MAX_REQUIREMENTS} from './review-session.js';
import {buildReviewIntelligence} from '../shared/review-intelligence.js';
import {buildJsonReport,buildReportDiagnostic} from '../features/reports/report-intelligence.js';
import {buildPdfDefinition} from '../features/reports/pdf-report.mjs';

export const PORTABLE_NOTICE='LOCAL REVIEW ONLY - NOT A JIRA APPROVAL';
const deny=()=>{throw Error('PORTABLE_REPORT_INVALID');};
function checked(snapshot,preview,generatedAt){
 if(typeof preview!=='boolean'||typeof generatedAt!=='string'||!Number.isFinite(Date.parse(generatedAt))||
 new Date(generatedAt).toISOString()!==generatedAt)deny();
 const review=structuredClone(snapshot);
 assertMinimalReviewSchema(review);
 if(!Number.isSafeInteger(review.revision)||review.revision<0||review.revision>PORTABLE_MAX_REVISIONS||
 review.requirements.length>PORTABLE_MAX_REQUIREMENTS||review.summary!=='Local review workspace'||
 review.evidence.some(e=>e.url!=='')||assertMinimalOperationActors(review)!==review.revision)deny();
 const previewIdentity=review.issueId==='42'&&review.issueKey==='PREVIEW-1'&&review.projectId==='3'&&review.projectKey==='PREVIEW';
 if(preview&&!previewIdentity)deny();
 const summary=summarize(review),diagnostic=buildReportDiagnostic(buildReviewIntelligence(review));
 return {review,summary,diagnostic};
}
const source=preview=>preview?'fictional-local-preview':'jira-issue-local-session';
const context=preview=>preview?'FICTIONAL PREVIEW - NO JIRA ACCESS':'LOCAL SESSION - NO JIRA WORKFLOW CHANGE';
export function buildPortableJson(snapshot,preview,generatedAt=new Date().toISOString()){
 const {review,summary,diagnostic}=checked(snapshot,preview,generatedAt);
 return {schemaVersion:1,reportType:'portable-local-review',source:source(preview),
  notice:PORTABLE_NOTICE,notJiraApproval:true,notIndependentVerification:true,notAnonymization:true,
  jiraWrites:false,appOwnedReviewPersistence:false,
  data:buildJsonReport(review,summary,diagnostic,generatedAt,'minimized')};
}
export function buildPortablePdf(snapshot,preview,generatedAt=new Date().toISOString()){
 const {review,summary,diagnostic}=checked(snapshot,preview,generatedAt);
 const base=buildPdfDefinition(review,summary,generatedAt,diagnostic);
 const scope=context(preview);
 // Preserve all shared report nodes; adapt only exact presentation labels.
 const relabel=node=>node.stack?{...node,stack:node.stack.map(relabel)}:node.text==='DELIVERY ASSURANCE REPORT'?{...node,text:'PORTABLE REVIEW REPORT'}:node;
 const empty=review.revision===0;
 const body=base.content.map(relabel);
 return {...base,pageMargins:[44,58,44,58],
  defaultStyle:empty?{...base.defaultStyle,fontSize:9,lineHeight:1}:base.defaultStyle,
  styles:empty?{...base.styles,brand:{...base.styles.brand,fontSize:23},section:{...base.styles.section,fontSize:12,margin:[0,6,0,3]}}:base.styles,
  info:{...base.info,title:'ScopeProof Portable - '+scope+' - revision '+review.revision},
  header:{stack:[{text:PORTABLE_NOTICE,bold:true,color:'#9a3412',fontSize:10},{text:scope,fontSize:9,color:'#526579'}],
   alignment:'center',margin:[24,13,24,0]},
  footer:(page,total)=>({text:'LOCAL SNAPSHOT | '+review.issueKey+' | Revision '+review.revision+' | '+page+' / '+total,
   alignment:'center',fontSize:9,color:'#526579',margin:[0,15,0,0]}),
  content:[{text:'Portable local review snapshot',style:'section'},
   {text:'Every approval or rejection label below describes an unattributed local decision only. No test execution, Jira workflow transition, authenticated approval or continuing access is certified. Free text may be sensitive. Downloads remain under recipient control.',margin:[0,0,0,10]},...body]};
}
export async function downloadPortablePdf(snapshot,preview){
 const definition=buildPortablePdf(snapshot,preview);
 const [engine,fonts]=await Promise.all([import('pdfmake/build/pdfmake.js'),import('pdfmake/build/vfs_fonts.js')]);
 const pdfMake=engine.default;pdfMake.addVirtualFileSystem(fonts.default);
 await pdfMake.createPdf(definition).download('scopeproof-portable-local-r'+snapshot.revision+'.pdf');
}
