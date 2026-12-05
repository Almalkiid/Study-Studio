// Plain-text source import: no inferred facts or automatically asserted mastery.
export function parseSource(name,text){
 if(typeof text!=='string'||!text.trim())throw Error('The source is empty.');
 if(text.length>1000000)throw Error('Source exceeds the one-million-character prototype limit.');
 const sections=[];let title=name.replace(/\.[^.]+$/,'')||'Untitled',start=0,parts=[];
 function flush(){const body=parts.join('\n').trim();if(body)sections.push({title,text:body,start});parts=[];}
 const lines=text.replace(/\r\n?/g,'\n').split('\n');let offset=0,fenced=false;
 for(const line of lines){if(/^\s*(```|~~~)/.test(line))fenced=!fenced;
 const h=!fenced&&line.match(/^#{1,6}\s+(.+?)\s*#*$/);
 if(h){flush();title=h[1];start=offset+line.length+1;}else parts.push(line);offset+=line.length+1;}
 flush();if(!sections.length)throw Error('No readable content found.');
 return {title:name.replace(/\.[^.]+$/,''),sections};
}
export function validateModule(value){
 const str=(v)=>typeof v==='string'&&v.trim().length>0&&v.length<=10000;
 const id=(v)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
 if(!value||value.schemaVersion!==1||!str(value.title)||!Array.isArray(value.concepts)||!value.concepts.length||value.concepts.length>100)throw Error('Invalid module header or concept count.');
 const ids=new Set();
 for(const c of value.concepts){
 if(!c||!id(c.id)||ids.has(c.id)||!['title','mission','lesson','alternate','hint'].every(k=>str(c[k]))||!Array.isArray(c.requires)||!c.requires.every(id)||!Array.isArray(c.variants)||c.variants.length<2||c.variants.length>30)throw Error('Invalid concept.');
 ids.add(c.id);const variants=new Set();
 for(const v of c.variants){if(!v||!id(v.id)||variants.has(v.id)||!str(v.prompt)||!str(v.feedback)||!Array.isArray(v.options)||v.options.length<2||v.options.length>6||!v.options.every(str)||new Set(v.options).size!==v.options.length||!Number.isInteger(v.answer)||v.answer<0||v.answer>=v.options.length||typeof v.transfer!=='boolean')throw Error('Invalid activity.');variants.add(v.id)}
 if(!c.variants.some(v=>v.transfer))throw Error('Each concept needs a transfer activity.');
 }
 const byId=new Map(value.concepts.map(c=>[c.id,c]));const visiting=new Set(),done=new Set();
 function walk(k){if(visiting.has(k))throw Error('Prerequisite cycle.');if(done.has(k))return;if(!byId.has(k))throw Error('Unknown prerequisite.');visiting.add(k);for(const r of byId.get(k).requires)walk(r);visiting.delete(k);done.add(k);}
 for(const k of ids)walk(k);
 return {schemaVersion:1,title:value.title,concepts:value.concepts.map((c,i)=>({id:c.id,title:c.title,icon:String(i+1).padStart(2,'0'),mission:c.mission,lesson:c.lesson,alternate:c.alternate,hint:c.hint,requires:c.requires,...(c.source&&['document','section','quote'].every(k=>str(c.source[k]))?{source:{document:c.source.document,section:c.source.section,quote:c.source.quote}}:{}),variants:c.variants.map(v=>({id:v.id,prompt:v.prompt,options:v.options,answer:v.answer,feedback:v.feedback,transfer:v.transfer}))}))};
}
export function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
