import { writeFile } from 'node:fs/promises';
const source = 'https://raw.githubusercontent.com/ashtadhyayi-com/data/master/sutraani/sutrartha.txt';
const response = await fetch(source);
if (!response.ok) throw new Error(`Meaning source returned ${response.status}`);
const payload = await response.json();
const data = {};
const sources = {};
for (const id of Object.keys(payload)) {
  if (!/^\d{5}$/.test(id)) continue;
  const concise = payload[id]?.sa?.trim();
  const explanation = concise;
  if (!explanation) continue;
  const number = `${Number(id[0])}.${Number(id[1])}.${Number(id.slice(2))}`;
  const text = explanation.replace(/<<([^>]+)>>/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/\\n/g, '\n')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  data[number] = text.replace(/\s+/g, ' ');
  sources[number] = 'sutrartha';
}
if (Object.keys(data).length < 1500) throw new Error('Meaning dataset appears incomplete');
await writeFile(new URL('../public/sanskrit/sutra-meanings.json', import.meta.url), JSON.stringify({ source, retrieved: new Date().toISOString().slice(0, 10), sources, data }));
console.log(`Updated ${Object.keys(data).length} Sanskrit meanings`);
