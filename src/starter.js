'use strict';

function readConfig(env) {
  const required = (value, label) => {
    if (!value) throw new Error('Configura ' + label + ' en tu archivo .env.');
    return value;
  };
  const host = env.KAEL_HOST || '127.0.0.1';
  const rawPort = required(env.KAEL_PORT, 'KAEL_PORT');
  const port = Number(rawPort);
  if (!/^\d{1,5}$/.test(rawPort) || port < 1 || port > 65535) throw new Error('KAEL_PORT debe ser un puerto del 1 al 65535.');
  const owner = required(env.KAEL_OWNER, 'KAEL_OWNER');
  if (!/^[a-z0-9_]{3,16}$/i.test(owner)) throw new Error('KAEL_OWNER debe ser tu nombre de jugador (3 a 16 caracteres).');
  const auth = env.KAEL_AUTH || 'offline';
  if (!['offline','microsoft'].includes(auth)) throw new Error('KAEL_AUTH admite offline o microsoft.');
  if (auth === 'offline' && !['127.0.0.1','::1','localhost'].includes(host.toLowerCase())) {
    throw new Error('El modo offline solo se admite en tu propio PC. Para un servidor privado con cuentas verificadas, usa microsoft.');
  }
  const username = auth === 'microsoft' ? required(env.KAEL_BOT_ACCOUNT, 'KAEL_BOT_ACCOUNT') : (env.KAEL_BOT_NAME || 'Kael_AI');
  if (auth === 'offline' && (!/^[a-z0-9_]{3,16}$/i.test(username) || owner.toLowerCase() === username.toLowerCase())) {
    throw new Error('KAEL_BOT_NAME debe ser un nombre válido y distinto a KAEL_OWNER.');
  }
  const mode = env.KAEL_MODE || 'basic';
  if (!['basic','ollama'].includes(mode)) throw new Error('KAEL_MODE admite basic u ollama.');
  const model = env.KAEL_MODEL || 'qwen2.5:3b';
  if (!/^[a-z0-9][a-z0-9_.:/-]{0,99}$/i.test(model)) throw new Error('KAEL_MODEL no es un nombre válido.');
  return {host,port,owner,auth,username,mode,model};
}

function parseCommand(message) {
  if (message.length > 220) return null;
  const m = /^!kael\s+(\S+)(?:\s+(.+))?$/i.exec(message.trim());
  if (!m) return null;
  const verb=m[1].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (verb === 'pregunta') return m[2] ? {type:verb, text:m[2]} : {type:'ayuda'};
  return {type:!m[2] && ['sigueme','detente','estado','ayuda'].includes(verb) ? verb : 'ayuda'};
}

function safeMovements(m) {
  m.canDig=false;
  m.allow1by1towers=false;
  m.allowParkour=false;
  m.scafoldingBlocks=[];
  return m;
}

function commandHandler({owner,mode,find,follow,stop,say,status,ask}) {
  let pending=null;
  const cancel=()=>{const prev=pending;pending=null;prev?.abort();stop();};
  async function handle(username,message) {
    if (username.toLowerCase()!==owner.toLowerCase()) return;
    const cmd=parseCommand(message);
    if(!cmd)return;
    switch(cmd.type) {
      case 'detente': cancel(); say('Me detuve.'); return;
      case 'sigueme': {
        const target=find(username);
        if(!target){cancel();say('No te veo. Acércate y vuelve a pedírmelo.');return;}
        follow(target);say('Te sigo.');return;
      }
      case 'estado': say(status());return;
      case 'pregunta': {
        if(mode!=='ollama'){say('Modo básico: puedo seguirte y detenerme. Para conversar, activa Ollama.');return;}
        if(pending){say('Todavía estoy respondiendo. Usa !kael detente para cancelar.');return;}
        const req=new AbortController();pending=req;
        const timer=setTimeout(()=>req.abort(),12000);
        try {
          const answer=await ask(cmd.text,req.signal);
          if(pending===req)say(answer||'No recibí una respuesta de Ollama.');
        } catch {
          if(pending===req)say('Ollama no respondió. Los comandos básicos siguen disponibles.');
        } finally {clearTimeout(timer);if(pending===req)pending=null;}
        return;
      }
      default:say('Comandos: !kael sigueme, !kael detente, !kael estado, !kael pregunta <texto>.');
    }
  }
  return {handle,cancel};
}

async function askLocal(model,text,signal,fetcher=fetch) {
  const res=await fetcher('http://127.0.0.1:11434/api/chat',{
    method:'POST',signal,headers:{'content-type':'application/json'},
    body:JSON.stringify({model,stream:false,options:{num_predict:100},messages:[
      {role:'system',content:'Eres KAEL, compañero de Minecraft. Responde en español en una frase. No afirmes que ejecutaste acciones. Si la respuesta depende de la versión, dilo.'},
      {role:'user',content:text}
    ]})
  });
  if(!res.ok)throw new Error('Ollama HTTP '+res.status);
  return String((await res.json()).message?.content ?? '').replace(/\s+/g,' ').trim().slice(0,210);
}

const formatChat=msg=>'KAEL: '+String(msg).replace(/[\r\n\t]/g,' ').slice(0,210);

function start(config) {
  const mineflayer=require('mineflayer');
  const {pathfinder, Movements, goals}=require('mineflayer-pathfinder');
  const path=require('node:path');
  const opts={host:config.host,port:config.port,username:config.username,auth:config.auth,version:'1.20.1'};
  if(config.auth==='microsoft')opts.profilesFolder=path.resolve('.kael-auth');
  const bot=mineflayer.createBot(opts);
  bot.loadPlugin(pathfinder);
  const handler=commandHandler({
    ...config,
    find:name=>bot.players[name]?.entity,
    follow:entity=>bot.pathfinder.setGoal(new goals.GoalFollow(entity,2),true),
    stop:()=>{bot.pathfinder.setGoal(null);bot.clearControlStates();},
    status:()=> 'Salud: '+bot.health+'/20. Hambre: '+bot.food+'/20.',
    say:msg=>bot.chat(formatChat(msg)),
    ask:(question,signal)=>askLocal(config.model,question,signal)
  });
  let ready=false;
  bot.on('spawn',()=>{bot.pathfinder.setMovements(safeMovements(new Movements(bot)));ready=true;console.log('KAEL conectado. Modo '+config.mode+'. En el chat, usa !kael ayuda.');});
  bot.on('respawn',()=>{ready=false;handler.cancel();});
  bot.on('messagestr',(line,position,_component,sender)=>{
    if(!ready || position!=='chat' || !sender)return;
    const player=Object.values(bot.players).find(p=>p.uuid===sender);
    const text=/^<[^>]+> (.+)$/.exec(line)?.[1];
    if(player?.username && player.username!==bot.username && text)handler.handle(player.username,text).catch(()=>console.error('No se pudo ejecutar el comando.'));
  });
  bot.on('playerLeft',p=>{if(p.username?.toLowerCase()===config.owner.toLowerCase())handler.cancel();});
  bot.on('kicked',()=>console.error('El servidor desconectó a KAEL. Revisa su versión, lista de acceso y autenticación.'));
  bot.on('error',err=>console.error('No se pudo conectar:',err.code||err.message));
  bot.once('end',()=>{ready=false;handler.cancel();console.log('KAEL desconectado.');});
  process.once('SIGINT',()=>{handler.cancel();bot.quit();});
  return bot;
}

if(require.main===module){
  try {
    const fs=require('node:fs');
    if(fs.existsSync('.env'))process.loadEnvFile('.env');
    const config=readConfig(process.env);
    if(process.argv.includes('--check'))console.log('Configuración válida. Modo: '+config.mode+'; servidor: '+config.host+':'+config.port+'.');
    else start(config);
  } catch(e){console.error(e.message);process.exitCode=1;}
}

module.exports={readConfig,parseCommand,safeMovements,commandHandler,askLocal,formatChat,start};
