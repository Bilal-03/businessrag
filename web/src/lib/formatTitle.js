export function formatConversationTitle(title, fallback = 'Untitled conversation') {
  const cleaned = String(title || '')
    .replace(/^#{1,6}\s+/g, '')
    .replace(/[*_`~]+/g, '')
    .replace(/^\s*>\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}
