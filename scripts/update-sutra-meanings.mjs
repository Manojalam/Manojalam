import { writeFile } from 'node:fs/promises';
import { kashikaOpening } from './lib/kashika-opening.mjs';
const source = 'https://raw.githubusercontent.com/ashtadhyayi-com/data/master/sutraani/kashika.txt';
const response = await fetch(source);
if (!response.ok) throw new Error('Meaning source returned ' + response.status);
const payload = await response.json();
const data = {}, sources = {};
for (const id of Object.keys(payload)) {
  if (!/^\d{5}$/.test(id)) continue;
  const text = kashikaOpening(payload[id]);
  if (!text) continue;
  const number = Number(id[0])+'.'+Number(id[1])+'.'+Number(id.slice(2));
  data[number] = text;
  sources[number] = 'kashika-first-sentence';
}
if (Object.keys(data).length < 3500) throw new Error('Meaning dataset appears incomplete');
await writeFile(new URL('../public/sanskrit/kashika-openings.json', import.meta.url), JSON.stringify({ source, retrieved: new Date().toISOString().slice(0,10), sources, data }));
console.log('Updated '+Object.keys(data).length+' Kāśikā opening sentences');
