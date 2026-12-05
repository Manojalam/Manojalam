import { writeFile } from 'node:fs/promises';
const source = 'https://raw.githubusercontent.com/ashtadhyayi-com/data/master/sutraani/sutrartha.txt';
const response = await fetch(source);
if (!response.ok) throw new Error(`Meaning source returned ${response.status}`);
const payload = await response.json();
const data = {};
for (const [id, entry] of Object.entries(payload)) {
  if (!/^\d{5}$/.test(id) || typeof entry.sa !== 'string' || !entry.sa.trim()) continue;
  const number = `${Number(id[0])}.${Number(id[1])}.${Number(id.slice(2))}`;
  data[number] = entry.sa.replace(/<<([^>]+)>>/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/\\n/g, '\n')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}
if (Object.keys(data).length < 1500) throw new Error('Meaning dataset appears incomplete');
await writeFile(new URL('../public/sanskrit/sutra-meanings.json', import.meta.url), JSON.stringify({ source, retrieved: new Date().toISOString().slice(0, 10), data }));
console.log(`Updated ${Object.keys(data).length} Sanskrit meanings`);
