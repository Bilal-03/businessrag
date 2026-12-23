// Fictional, synthetic content. Prepared responses are not live model output.
export const demoBusiness = { id: 'demo-studio', name: 'Northstar Studio' };
export const demoDocument = {
  title: 'Client onboarding brief', fileName: 'northstar-client-onboarding.pdf',
  pages: [
    { number: 1, heading: 'Project & responsibilities', text: 'Northstar Studio is preparing a website refresh for the fictional client Cedar & Co. The engagement includes five website pages and two rounds of design revisions. The client supplies approved copy, brand assets, and one decision maker. The kickoff meeting can be scheduled after these materials are received. The client has not yet named the decision maker.' },
    { number: 2, heading: 'Approval & open questions', text: 'Northstar Studio will send a written scope for client approval before design work starts. The project budget and launch date are not confirmed. The studio should ask the client to confirm the budget, target launch date, and approval contact. Additional revision rounds require a separate written agreement. This is a fictional operational brief, not legal or tax guidance.' },
  ],
};
export const demoCitations = demoDocument.pages.map(page => ({ evidence_id: `document:${page.number}`, source_kind: 'user_document', document_id: 'demo-document', file_name: demoDocument.fileName, page_number: page.number, snippet: page.text }));
export const demoActions = [
  { id: 'confirm-inputs', title: 'Request the missing onboarding details', rationale: 'The brief leaves the budget, launch date, and approval contact unconfirmed. Ask the client to confirm these before planning kickoff.', citation_refs: ['document:2'] },
  { id: 'approve-scope', title: 'Send the scope for written approval', rationale: 'The brief calls for written scope approval before design begins. Include the five pages and two revision rounds.', citation_refs: ['document:1', 'document:2'] },
];
export const demoFindings = [
  { text: 'The planned scope is five website pages and two rounds of design revisions.', reference: 1 },
  { text: 'The client supplies approved copy, brand assets, and a decision maker before kickoff.', reference: 1 },
  { text: 'Budget, launch date, and approval contact still need confirmation.', reference: 2 },
];
