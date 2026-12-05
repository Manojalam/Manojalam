/** Extract the first sentence/explicit line, never the whole commentary as a fallback. */
export function kashikaOpening(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/<<([^>]+)>>/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<br\s*\/?\s*>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/\\n/g, '\n').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  const boundary = text.search(/[।॥!?\n\r]/);
  if (boundary < 0) return ''; // Do not accidentally import an undelimited paragraph.
  return text.slice(0, boundary + (/\s/.test(text[boundary]) ? 0 : 1)).replace(/\s+/g, ' ').trim();
}
