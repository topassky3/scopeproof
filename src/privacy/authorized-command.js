// Trust only the server-provided resolver context; payload never selects actor/mode.
export function createAuthorizedCommand({jiraIssue, hasEditPermission, store}) {
  return async ({payload, context}) => {
    if (typeof context?.accountId !== 'string' || !context.accountId.trim()) throw Error('AUTH_REQUIRED');
    const issue = await jiraIssue(payload.issueKey);
    if (!await hasEditPermission(issue)) throw Error('EDIT_PERMISSION_REQUIRED');
    return store.command(issue, payload.command, context.accountId);
  };
}
