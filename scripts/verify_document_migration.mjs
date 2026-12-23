// Local PostgreSQL-compatible check using PGlite. Pass its package entry path;
// no production database or credentials are used. pgcrypto is the only shim:
// these migrations use the built-in gen_random_uuid(), not extension functions.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
await db.exec(`
create role authenticated; create role anon; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
`);
const directory = path.resolve('supabase/migrations');
for (const file of (await fs.readdir(directory)).filter(file => file.endsWith('.sql')).sort()) {
  const sql = (await fs.readFile(path.join(directory, file), 'utf8')).replace('create extension if not exists pgcrypto;', '');
  await db.exec(sql);
}
await db.exec(`
grant usage on schema public,auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
insert into auth.users values('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into businesses(id,owner_id,legal_name,entity_type) values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Synthetic Studio','Other');
insert into conversations(id,owner_id,title) values('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Synthetic question');
insert into messages(id,owner_id,conversation_id,role,content,turn_index) values('70000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','assistant','Synthetic answer',1);
set role authenticated; set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into messages(owner_id,conversation_id,role,content,client_message_id) values('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','user','Legacy client message','legacy:8:user');
insert into tasks(owner_id,business_id,title,source_message_id,source_action_id) values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Confirm scope','70000000-0000-4000-8000-000000000001','scope');
`);
if ((await db.query("select turn_index from messages where client_message_id='legacy:8:user'")).rows[0]?.turn_index !== 8) throw new Error('Legacy client insert compatibility failed');
let rejected = false;
try {
  await db.exec(`insert into tasks(owner_id,business_id,title,source_message_id,source_action_id) values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Duplicate','70000000-0000-4000-8000-000000000001','scope')`);
} catch (error) { if (error.code === '23505') rejected = true; else throw error; }
if (!rejected) throw new Error('Duplicate action was not rejected');
await db.exec(`set request.jwt.claim.sub='10000000-0000-4000-8000-000000000002'`);
if ((await db.query('select * from tasks')).rows.length) throw new Error('Cross-owner task access');
if ((await db.query('select * from messages')).rows.length) throw new Error('Cross-owner message access');
await db.exec(`set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001'; delete from conversations where id='60000000-0000-4000-8000-000000000001'`);
const task = (await db.query('select source_message_id from tasks')).rows[0];
if (!task || task.source_message_id !== null) throw new Error('Conversation deletion lost the task or retained an invalid foreign key');
console.log('PASS: full migration chain, owner RLS, unique action confirmation, and conversation deletion preserve tasks.');
await db.close();
