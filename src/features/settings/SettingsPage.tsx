import { Panel } from '../../shared/components/ui';
import './settings.css';

type Policy = readonly [label: string, value: string];

function PolicyRows({ rows }: { rows: readonly Policy[] }) {
  return <dl className="settings-policies">{rows.map(([label, value]) =>
    <div className="setting-line settings-policy" key={label}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}
  </dl>;
}

export function SettingsPage({ preview, catalog = false, judgeRelease = false }: { preview: boolean; catalog?: boolean; judgeRelease?: boolean }) {
  return <div className="settings-page">
    {judgeRelease && <Panel title="Judge evaluation policy"><p>Structured synthetic catalog entries only. No nominal attribution or arbitrary notes or URLs. Server-checked Jira permissions and persistent storage. Closing freezes records; it does not erase them. Not an anonymity or compliance guarantee.</p></Panel>}
    {catalog && !judgeRelease && <Panel title={preview?"Catalog preview policy":"Catalog staging QA policy"}><p>Structured requirements, evidence categories and decisions only. No nominal attribution, copied Jira summary, arbitrary notes or evidence URLs. {preview?'Synthetic local data; Jira authorization and Forge storage are not active.':'Single synthetic issue in Staging; server-gated Jira authorization and Forge storage. Not a public release.'} This is not an anonymization or compliance guarantee.</p></Panel>}
    <Panel title="Review policy" aside={<span>Read-only</span>}>
      <p className="muted">These are current application rules, not editable preferences.</p>
      <PolicyRows rows={[
        ['Mandatory evidence coverage', '100%'],
        ['Minimum mandatory requirements for approval', '1'],
        ['Explicit approval', 'Required'],
        ['Rejection reason', catalog ? 'Select a catalog reason' : 'At least 5 characters'],
      ]}/>
      <p className="muted">Coverage and approval are separate. Passing evidence alone does not create an approval.</p>
    </Panel>
    <Panel title="Evidence policy">
      <PolicyRows rows={[
        ['Evidence scope', 'Current requirement version'],
        ['Coverage source', 'Latest evidence for that version'],
        ['Evidence URL', catalog ? 'Disabled in catalog candidate' : 'Optional; HTTPS prefix if supplied'],
        ['Historical records', 'Retained'],
      ]}/>
      <p className="muted">A recorded result is not an independently verified test. Earlier evidence remains historical when a new version is published.</p>
    </Panel>
    <Panel title="Change and revalidation">
      <PolicyRows rows={[
        ['Approval snapshot validation', 'Active'],
        ['Approval after invalidation', 'Fresh explicit decision required'],
        ['Revision checking', 'Optimistic revision check'],
      ]}/>
      <p>Approval validity is evaluated against requirement versions and their latest evidence in the stored approval snapshot, with mandatory coverage required for approval.</p>
      <p className="muted">Historical revalidation events do not necessarily mean an active blocker. {preview ? 'Atomic concurrent updates are not guaranteed in local preview.' : 'Forge review writes use conditional storage operations; deployment validation is pending.'}</p>
    </Panel>
    <Panel title="Security and permissions">
      {preview ? <>
        <p>Local preview uses sample review data. Jira permission checks are not active in this preview.</p>
        <p className="muted">The standalone Reviews tab may use a separate Django session; this panel describes the preview review data only.</p>
      </> : <>
        <PolicyRows rows={[
          ['Read access', 'Jira issue access as the acting user'],
          ['Write access', 'EDIT_ISSUES permission required'],
          ['Approval and rejection', 'Same issue edit permission as other review commands'],
        ]}/>
        <p className="muted">There is no separate approver role in this version.</p>
      </>}
      <h3>Declared Forge permissions</h3>
      <p className="muted">App manifest scopes; these are not a live check of your personal permissions.</p>
      <ul className="settings-scopes">
        <li><code>read:jira-work</code> - Read Jira work data</li>
        <li><code>read:jira-user</code> - Read Jira user data</li>
        <li><code>storage:app</code> - App storage</li>
        <li><code>report:personal-data</code> - Personal data reporting scope (operational reporting is not enabled in this candidate)</li>
      </ul>
    </Panel>
    <Panel title="Data management">
      <PolicyRows rows={[
        ['Data source', judgeRelease ? 'Forge CES + Jira (no legacy fallback)' : preview ? 'Local preview' : 'Forge CES + legacy KVS + Jira'],
        ['Review storage', judgeRelease ? 'Separate evaluation namespace in Forge CES' : preview ? 'Browser local storage' : 'Forge CES (legacy KVS read-only)'],
        ['Export formats', 'JSON / PDF'],
      ]}/>
      <p>Exports reflect the loaded review. Minimized JSON uses report-local references and omits recorded identities, free text and evidence URLs; it is not anonymous. PDF includes the issue key and dates, omits structured actor identifiers and evidence URLs, but free text may contain sensitive information.</p>
      <p className="muted">Share exports only with authorized recipients.</p>
      <p className="muted">Automatic retention and deletion are not implemented. Downloaded copies remain under the recipient's control.</p>
      {!preview && <p className="muted">The selected issue is not saved in browser storage. After reload, open a review again in the project view. Historical profile names may be resolved as the acting Jira user and held in memory.</p>}
    </Panel>
    <Panel title="Current limitations">
      <p>Separate role management and notifications are not implemented. This page does not change policies, permissions or stored reviews.</p>
      <p className="muted">The project list is limited to 40 candidate issues and may lag behind direct reads. An ambiguous write outcome requires reload before retrying.</p>
    </Panel>
  </div>;
}
