import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const raw=path.join(repo,'artifacts','portfolio-demo-raw');
async function find(directory) {
  const result=[];
  for(const entry of await readdir(directory,{withFileTypes:true})) {
    const name=path.join(directory,entry.name);
    if(entry.isDirectory()) result.push(...await find(name));
    else if(entry.name.endsWith('.webm')) result.push(name);
  }
  return result;
}
const files=await find(raw);
if(files.length!==1) throw new Error(`Expected one recording, found ${files.length}`);
const output=path.join(repo,'artifacts','bizguide-ai-portfolio-demo.webm');
await mkdir(path.dirname(output),{recursive:true});
await copyFile(files[0],output);
console.log(`Exported native WebM walkthrough: ${output}`);
