'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {readConfig,parseCommand,safeMovements,commandHandler,askLocal,formatChat}=require('../src/starter');
const conf={KAEL_PORT:'25565',KAEL_OWNER:'Pedro'};
test('básico local por defecto y variables validadas',()=>{
 const c=readConfig(conf);a.equal(c.mode,'basic');a.equal(c.host,'127.0.0.1');a.equal(c.port,25565);
 for(const cfg of [{...conf,KAEL_PORT:'65536'},{...conf,KAEL_PORT:'1e4'},{...conf,KAEL_OWNER:''},{...conf,KAEL_HOST:'192.168.1.5'},{...conf,KAEL_AUTH:'microsoft'}])a.throws(()=>readConfig(cfg));
 a.equal(readConfig({...conf,KAEL_AUTH:'microsoft',KAEL_BOT_ACCOUNT:'test@example.invalid',KAEL_HOST:'192.168.1.5'}).auth,'microsoft');
});
test('comandos exactos, sin convertir conversación o instrucciones de construcción en acciones',()=>{
 a.deepEqual(parseCommand('!KAEL sígueme'),{type:'sigueme'});
 a.equal(parseCommand('hola Kael, sígueme'),null);
 a.deepEqual(parseCommand('!kael rompe piedra'),{type:'ayuda'});
 a.deepEqual(parseCommand('!kael pregunta ¿hace frío?'),{type:'pregunta',text:'¿hace frío?'});
});
test('configuración de movimiento sin construir, excavar o colocar bloques',()=>a.deepEqual(safeMovements({}),{canDig:false,allow1by1towers:false,allowParkour:false,scafoldingBlocks:[]}));
const setup=(over={})=>{
 const log=[];const h=commandHandler({owner:'Pedro',mode:'basic',find:()=>({id:7}),follow:e=>log.push('seguir '+e.id),stop:()=>log.push('stop'),say:m=>log.push(m),status:()=> 'ok',ask:()=>{throw Error('no se debe llamar')},...over});
 return {log,h};
};
test('solo el dueño manda; puede seguir, detener y usar modo básico sin llamar IA',async()=>{
 const {h,log}=setup();await h.handle('Otro','!kael sigueme');await h.handle('Otro','!kael detente');a.deepEqual(log,[]);
 await h.handle('PEDRO','!kael sígueme');await h.handle('Pedro','!kael detente');
 a.deepEqual(log,['seguir 7','Te sigo.','stop','Me detuve.']);
 await h.handle('Pedro','!kael pregunta hola');a.match(log.at(-1),/Modo básico/);
});
test('si el jugador no es visible, el bot no se mueve',async()=>{
 const {h,log}=setup({find:()=>null});await h.handle('Pedro','!kael sigueme');a.equal(log[0],'stop');a.match(log[1],/No te veo/);
});
test('detente aborta una consulta y no aparece la respuesta tardía',async()=>{
 let finish,signal;const {h,log}=setup({mode:'ollama',ask:(_,s)=>{signal=s;return new Promise(resolve=>finish=resolve)}});
 const pending=h.handle('Pedro','!kael pregunta hola');await h.handle('Pedro','!kael detente');
 a.equal(signal.aborted,true);finish('tarde');await pending;a.deepEqual(log,['stop','Me detuve.']);
});
test('una respuesta de IA nunca se convierte en comandos del juego',async()=>{
 const {h,log}=setup({mode:'ollama',ask:async()=>'/kill @a'});
 await h.handle('Pedro','!kael pregunta hola');a.deepEqual(log,['/kill @a']);
 a.equal(formatChat(log[0]),'KAEL: /kill @a');
});
test('solicitud a Ollama solo a loopback y sin streaming',async()=>{
 const r=await askLocal('local','hola',undefined,async(url,opts)=>{
  a.equal(url,'http://127.0.0.1:11434/api/chat');a.equal(JSON.parse(opts.body).stream,false);a.equal(JSON.parse(opts.body).model,'local');
  return {ok:true,json:async()=>({message:{content:' hola\n David '}})};
 });a.equal(r,'hola David');
});
