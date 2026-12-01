const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'public','assistant-contract.js'),'utf8');
const schema=vm.runInNewContext(code+';StudioAgentContract.schema');
// The portable contract accepts historic create envelopes. The cloud tool edits its open project.
schema.properties.mode.enum=['extend'];
const content=JSON.stringify(schema,null,2)+'\n';
const dest=path.join(root,'assets','context','specification.json');
if(process.argv.includes('--check')){
 if(fs.readFileSync(dest,'utf8')!==content)throw Error('Обновите схему: node scripts/sync-contract.cjs');
}else fs.writeFileSync(dest,content);
