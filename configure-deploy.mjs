import {writeFileSync} from 'node:fs';
const id = process.env.CHALK_DB_ID;
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')) throw new Error('Set CHALK_DB_ID in the deployment environment');
writeFileSync('wrangler.generated.json',JSON.stringify({name:'chalk-workspace',main:'worker.mjs',compatibility_date:'2026-12-26',workers_dev:true,preview_urls:false,keep_vars:true,assets:{directory:'./dist',binding:'ASSETS',run_worker_first:true,html_handling:'none'},ai:{binding:'AI'},vars:{MODEL:'@cf/meta/llama-3.3-70b-instruct-fp8-fast'},d1_databases:[{binding:'DB',database_name:'chalk-chat',database_id:id}],observability:{enabled:false}},null,2));
