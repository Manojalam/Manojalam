import { writeFile } from 'node:fs/promises';
const source = 'https://raw.githubusercontent.com/ashtadhyayi-com/data/master/sutraani/sutrartha.txt';
const response = await fetch(source);
if (!response.ok) throw new Error(`Meaning source returned ${response.status}`);
const payload = await response.json();
const fallbackSource = 'https://raw.githubusercontent.com/ashtadhyayi-com/data/master/sutraani/kashika.txt';
const fallbackResponse = await fetch(fallbackSource);
if (!fallbackResponse.ok) throw new Error(`Kāśikā source returned ${fallbackResponse.status}`);
const fallback = await fallbackResponse.json();
const data = {};
const sources = {};
for (const id of new Set([...Object.keys(payload), ...Object.keys(fallback)])) {
  if (!/^\d{5}$/.test(id)) continue;
  const concise = payload[id]?.sa?.trim();
  const explanation = concise || fallback[id]?.trim();
  if (!explanation) continue;
  const number = `${Number(id[0])}.${Number(id[1])}.${Number(id.slice(2))}`;
  const text = explanation.replace(/<<([^>]+)>>/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/\\n/g, '\n')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  data[number] = concise ? text : `काशिका — ${text}`;
  sources[number] = concise ? 'sutrartha' : 'kashika';
}
if (Object.keys(data).length < 3900 || !data['1.2.13']) throw new Error('Meaning dataset appears incomplete');
await writeFile(new URL('../public/sanskrit/sutra-meanings.json', import.meta.url), JSON.stringify({ source, fallbackSource, retrieved: new Date().toISOString().slice(0, 10), sources, data }));
console.log(`Updated ${Object.keys(data).length} Sanskrit meanings`);
