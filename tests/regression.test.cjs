const {test}=require('node:test');
const assert=require('node:assert/strict');
require('tsx/cjs');
const utils=require('../lib/utils.ts');
const {normalizeDashboardData}=require('../lib/normalize.ts');
const {transactionsToCsv}=require('../lib/finance-export.ts');
test('Brazilian and decimal amounts do not silently accept trailing junk',()=>{
 for(const [input,expected] of [['1.234,56',1234.56],['R$ 20,50',20.5],['12.50',12.5],['1.000',1000],['20abc',0],['1,2,3',0],['Infinity',0],['',0]]) assert.equal(utils.parseAmount(input),expected,input);
});
test('calendar validation handles leap years and nonexistent dates',()=>{
 for(const date of ['2024-02-29','2026-10-25'])assert.ok(utils.isISODate(date));
 for(const date of ['2026-02-29','2026-02-30','2026-13-01','2026-10-00','<img>'])assert.equal(utils.isISODate(date),false);
});
test('backup normalization repairs invalid dates and rejects unsafe links',()=>{
 const data=normalizeDashboardData({tasks:[{title:'test',due:'2026-02-30'}],media:[{title:'unsafe',url:'javascript:alert(1)'},{title:'valid',url:'https://example.com/video'}]});
 assert.ok(utils.isISODate(data.tasks[0].due));assert.equal(data.media.length,1);assert.equal(data.media[0].title,'valid');
});
test('YouTube previews require a real YouTube domain',()=>{
 assert.equal(utils.getYouTubeId('https://notyoutube.com/watch?v=abc'),null);
 assert.equal(utils.getYouTubeId('https://www.youtube.com/watch?v=abc'),'abc');
 assert.equal(utils.getYouTubeId('https://youtu.be/abc'),'abc');
});
test('daily completed tasks use the local calendar, not the UTC date',()=>{
 const original=process.env.TZ;process.env.TZ='America/Sao_Paulo';
 try {
  const date=new Date();date.setHours(23,30,0,0);
  assert.equal(utils.isDoneToday({done:true,completedAt:date.toISOString()}),true);
  assert.equal(utils.isDoneToday({done:true,completedAt:'invalid'}),false);
 } finally {if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
});
test('CSV preserves quotes, semicolons, line breaks, accents and neutralizes formulas',()=>{
 const csv=transactionsToCsv([{date:'2026-10-25',description:'=SUM(A1)\n"ação";',type:'despesa',category:'@formula',amount:12.5}]);
 assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"\'=SUM(A1)\n""ação"";"'));assert.ok(csv.includes('"\'@formula"'));assert.ok(csv.includes('"12,50"'));
 assert.equal(transactionsToCsv([]).split('\r\n').length,2);
});
test('unknown backup versions are rejected without rejecting legacy v1',()=>{
 const base={tasks:[],shopping:[],transactions:[],media:[],goals:[],notes:[]};
 assert.ok(normalizeDashboardData(base,{requireArrays:true}));
 assert.ok(normalizeDashboardData({...base,version:1},{requireArrays:true}));
 for(const version of [2,0,'1',null]) assert.equal(normalizeDashboardData({...base,version},{requireArrays:true}),null);
});
const {fetchUserRows}=require('../lib/supabase/paginated-query.ts');
function paginatedClient(records,failAfter=Infinity,stuck=false){
 const calls=[];
 return {calls,from(table){let cursor=null;const query={select(){return query;},eq(key,value){calls.push({table,key,value});return query;},order(key,options){assert.equal(key,'id');assert.equal(options.ascending,true);return query;},limit(){return query;},gt(key,value){assert.equal(key,'id');cursor=value;return query;},then(resolve){
  const data=(stuck ? records : records.filter(row=>!cursor||row.id>cursor)).slice(0,2);
  return Promise.resolve(calls.length>failAfter?{data:null,error:new Error('offline')}:{data,error:null}).then(resolve);
 }};return query;}};
}
test('cloud pagination loads beyond server limits, preserving user scope',async()=>{
 const rows=Array.from({length:7},(_,i)=>({id:String(i),user_id:'owner'}));const client=paginatedClient(rows);
 assert.deepEqual(await fetchUserRows(client,'notes','owner'),rows);
 assert.equal(client.calls.length,5);assert.ok(client.calls.every(call=>call.key==='user_id'&&call.value==='owner'));
});
test('cloud pagination fails on later-page errors instead of returning partial data',async()=>{
 const client=paginatedClient([{id:'1'},{id:'2'},{id:'3'}],1);
 await assert.rejects(fetchUserRows(client,'notes','owner'),/offline/);
});
test('cloud pagination fails on a stuck cursor instead of looping forever',async()=>{
 const client=paginatedClient([{id:'1'},{id:'2'}],Infinity,true);
 await assert.rejects(fetchUserRows(client,'notes','owner'),/não avançou/);
});

const {categoryForFile}=require('../lib/library/client.ts');
test('library classifies documents, images, code and common file types',()=>{
 assert.equal(categoryForFile({name:'proposta.pdf',type:'application/pdf'}),'Documento');
 assert.equal(categoryForFile({name:'foto.jpg',type:'image/jpeg'}),'Imagem');
 assert.equal(categoryForFile({name:'main.tsx',type:'text/plain'}),'Código');
 assert.equal(categoryForFile({name:'dados.xlsx',type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'Planilha');
 assert.equal(categoryForFile({name:'slides.pptx',type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}),'Apresentação');
 assert.equal(categoryForFile({name:'backup.zip',type:'application/zip'}),'Compactado');
 assert.equal(categoryForFile({name:'clip.mp4',type:'video/mp4'}),'Áudio e vídeo');
 assert.equal(categoryForFile({name:'arquivo.bin',type:'application/octet-stream'}),'Outros');
});

const {extractSearchableFileText}=require('../lib/library/extraction.ts');
const {File: NodeFile}=require('node:buffer');
test('library indexes text, HTML and RTF without uploading file content elsewhere',async()=>{
 const text=await extractSearchableFileText(new NodeFile(['Título\nConteúdo privado'], 'nota.txt', {type:'text/plain'}));
 assert.match(text,/Conteúdo privado/);
 const html=await extractSearchableFileText(new NodeFile(['<html><head><title>Projeto</title></head><body><script>secret()</script><h1>State</h1><p>Marcenaria</p></body></html>'],'pagina.html',{type:'text/html'}));
 assert.match(html,/Marcenaria/);assert.doesNotMatch(html,/secret/);
 const rtf=await extractSearchableFileText(new NodeFile(['{\\rtf1\\ansi Texto \\b importante\\b0\\par Segunda linha}'],'nota.rtf',{type:'application/rtf'}));
 assert.match(rtf,/Texto/);assert.match(rtf,/Segunda linha/);
});
test('library safely ignores unsupported legacy binary office files',async()=>{
 const text=await extractSearchableFileText(new NodeFile([new Uint8Array([0xD0,0xCF,0x11,0xE0])],'legado.doc',{type:'application/msword'}));
 assert.equal(text,'');
});

test('financial status preserves existing transactions and pending accounts',()=>{const row={id:'legacy',description:'Conta',amount:200,type:'receita',category:'Outros',date:'2026-12-31'};const result=normalizeDashboardData({transactions:[row,{...row,id:'pending',done:false}]});assert.equal(result.transactions[0].done,true);assert.equal(result.transactions[1].done,false);assert.ok(transactionsToCsv(result.transactions).includes('Pendente'));assert.ok(transactionsToCsv(result.transactions).includes('Concluído'));});

const {createEmptyData,withoutGuestDemo}=require('../lib/seed.ts');
test('new dashboard starts empty and has no demo budget',()=>{const d=createEmptyData();for(const key of ['tasks','shopping','transactions','media','goals','notes'])assert.deepEqual(d[key],[]);assert.equal(d.settings.monthlyBudget,0);assert.equal(d.settings.demoBannerDismissed,true);});
test('legacy demo records are filtered only from guest storage without removing real local records',()=>{const d=normalizeDashboardData({tasks:[{id:'seed-task-1',title:'example'},{id:'real-task',title:'real'}],settings:{name:'Personal',monthlyBudget:200}});const clean=withoutGuestDemo(d);assert.equal(clean.tasks.length,1);assert.equal(clean.tasks[0].title,'real');assert.equal(clean.settings.monthlyBudget,200);assert.equal(d.tasks.length,2);});

const {pullDistance,shouldRefresh}=require('../lib/pull-refresh.ts');
test('pull refresh ignores upward and sideways gestures and requires a deliberate pull',()=>{assert.equal(pullDistance(100,30),0);assert.equal(pullDistance(0,-100),0);assert.equal(shouldRefresh(pullDistance(0,80)),false);assert.equal(shouldRefresh(pullDistance(10,150)),true);assert.equal(pullDistance(0,1000),108);});
