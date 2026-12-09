// Explicit user requests only; ignore quoted excerpts, code fences and attachments.
function directLines(prompt:string):string[]{
 const direct=prompt.replace(/\[context\][\s\S]*?\[\/context\]/gi,"");
 const out:string[]=[];
 let fence:string|undefined;
 for(const line of direct.split(/\r?\n/)){
  const delimiter=line.trim().match(/^(\x60{3,}|~{3,})/);
  if(delimiter){if(!fence)fence=delimiter[1][0];else if(fence===delimiter[1][0])fence=undefined;continue;}
  if(fence||/^\s*(?:>|["'\x60]|[-*]\s*["'\x60])/.test(line))continue;
  out.push(line);
 }
 return out;
}
const prefix=/^\s*(?:[-*]\s+)?(?:(?:also|please|and)[,\s]+)*/i;
export function extractStandingInstructions(prompt:string):string[]{
 const results=new Set<string>();
 for(const line of directLines(prompt)){
  const direct=line.replace(prefix,"");
  const always=direct.match(/^remember\s+to\s+always\b[\s,:-]*(.+)$/i);
  if(always){results.add("Always "+always[1].trim());continue;}
  const never=direct.match(/^remember\s+to\s+never\b[\s,:-]*(.+)$/i);
  if(never){results.add("Never "+never[1].trim());continue;}
  const rule=direct.match(/^(?:remember\s+to\s+|from\s+now\s+on[\s,:-]+|(?:in|across)\s+all\s+(?:future\s+)?projects[\s,:-]+)(.+)$/i);
  if(rule&&rule[1].trim())results.add(rule[1].trim());
 }
 return [...results];
}
export function extractPermanentFacts(prompt:string):string[]{
 const results=new Set<string>();
 for(const line of directLines(prompt)){
  const direct=line.replace(prefix,"");
  const fact=direct.match(/^remember\s+(?:that\s+|this[\s,:-]+|(?:my\s+)?(?:preference|fact)[\s,:-]+)(.+)$/i);
  if(fact&&fact[1].trim()){results.add(fact[1].trim());continue;}
  const personal=direct.match(/^remember\s+((?:I|my|we|our)\s+.+)$/i);
  if(personal)results.add(personal[1].trim());
 }
 return [...results];
}
