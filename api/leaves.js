import postgres from 'postgres';
const sql=process.env.DATABASE_URL?postgres(process.env.DATABASE_URL,{max:1,prepare:false,ssl:'require'}):null;
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Método inválido'});
 if(!sql)return res.status(503).json({error:'Banco de dados não configurado'});
 const {action,token,name,password}=req.body||{};
 if(typeof token!=='string'||!/^[a-f0-9-]{36}$/i.test(token))return res.status(400).json({error:'Identificação inválida'});
 try{
 const out=await sql.begin(async tx=>{
 await tx`select pg_advisory_xact_lock(20261213)`;
 await tx`create table if not exists ibf_unidade (token text primary key, name text not null, leaf integer not null check(leaf between 0 and 18), slot integer not null check(slot between 1 and 2), unique(leaf,slot))`;
 const rows=await tx`select * from ibf_unidade`;
 const mine=rows.find(r=>r.token===token);
 if(action==='status')return {leaves:rows.map(r=>r.leaf),mine:mine?.leaf??null};
 if(action==='admin'||action==='reset'){
 if(!process.env.ADMIN_PASSWORD||password!==process.env.ADMIN_PASSWORD)throw Error('Senha incorreta');
 if(action==='reset'){await tx`delete from ibf_unidade`;return {ok:true}}
 return {rows:rows.map(({name,leaf})=>({name,leaf}))};}
 if(action!=='assign')throw Error('Ação inválida');
 if(mine)return {leaf:mine.leaf};
 if(typeof name!=='string'||!name.trim()||name.length>120)throw Error('Informe um nome válido');
 if(rows.some(r=>r.name.trim().toLocaleLowerCase('pt-BR')===name.trim().toLocaleLowerCase('pt-BR')))throw Error('Este nome já participou. Use seu aparelho original ou fale com a organização.');
 const counts=Array.from({length:19},(_,i)=>rows.filter(r=>r.leaf===i).length);
 const pool=counts.flatMap((n,i)=>Array.from({length:2-n},()=>i));
 if(!pool.length)throw Error('Todas as folhas já foram distribuídas.');
 const leaf=pool[Math.floor(Math.random()*pool.length)];
 await tx`insert into ibf_unidade (token,name,leaf,slot) values (${token},${name.trim()},${leaf},${counts[leaf]+1})`;
 return {leaf};});return res.status(200).json(out);
 }catch(e){return res.status(400).json({error:e.message.startsWith('Senha')||e.message.startsWith('Este nome')||e.message.startsWith('Todas')||e.message.startsWith('Informe')?e.message:'Não foi possível concluir. Tente novamente.'})}
}
