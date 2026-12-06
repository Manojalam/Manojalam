/** Return only the first sentence or explicit line of Kaumudī commentary. */
export function siddhantaKaumudiOpening(value) {
  if (typeof value !== 'string') return '';
  let text = value.replace(/\\n/g, '\n')
    .replace(/<br\s*\/?\s*>|<\/p>/gi, '\n').trim();

  // A few entries begin with a marked dhātupāṭha introduction on its own line.
  // The next line starts the sūtra commentary (e.g. 2.4.72: "लुक्स्यात् ।").
  text = text.replace(/^\{\$[^\r\n]*\$\}[^\r\n]*(?:\r\n?|\n)\s*/, '');
  text = text
    .replace(/<<([^>]+)>>/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<!([\s\S]*?)!>/g, '$1')
    .replace(/<\{[^}]*\}>/g, '')
    .replace(/\{!\s*(?:[0-9०-९]+\s+)?([\s\S]*?)!\}/g, '$1')
    .replace(/\{\$([\s\S]*?)\$\}/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/^[\s।॥!?]+/, '').trim();
  const boundary = text.search(/[।॥!?\n\r]/);
  if (boundary < 0) return ''; // Never substitute an undelimited full commentary.
  const opening = text.slice(0, boundary + (/\s/.test(text[boundary]) ? 0 : 1))
    .replace(/\s+/g, ' ').trim();
  return /\p{L}/u.test(opening) ? opening : '';
}
