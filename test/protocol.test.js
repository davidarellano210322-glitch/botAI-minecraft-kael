'use strict';
const {test}=require('node:test');
const {once}=require('node:events');
const a=require('node:assert/strict');
const {createServer}=require('minecraft-protocol');
const login=require('minecraft-data')('1.20.1').loginPacket;
const {start}=require('../src/starter');
const owner='d3527a0b-bc03-45d5-a878-2aafdd8c8a43';
const other='1fdf210b-ee25-45b9-8a34-54514bd319bc';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(f)=>{
 for(let i=0;i<100;i++){if(f())return;await wait(25);}
 throw Error('La condición del servidor de prueba no se cumplió');
};
test('Minecraft 1.20.1: conecta, descarta a otro jugador y responde al dueño por chat', {timeout:12000}, async(t)=>{
 const server=createServer({host:'127.0.0.1',port:0,version:'1.20.1','online-mode':false});
 t.after(()=>server.close());
 await once(server,'listening');
 let remote, replies=[];
 server.once('playerJoin',client=>{
  remote=client;
  client.on('chat_message',p=>replies.push(p.message));
  client.write('login',{...login,entityId:client.id,enforceSecureChat:false});
  client.write('position',{x:0,y:64,z:0,yaw:0,pitch:0,flags:0,teleportId:1});
  client.write('update_health',{health:20,food:20,foodSaturation:5});
  client.write('player_info',{action:{add_player:true,update_listed:true},data:[
   {uuid:owner,player:{name:'Pedro',properties:[]},listed:true},
   {uuid:other,player:{name:'Otro',properties:[]},listed:true}
  ]});
 });
 const bot=start({host:'127.0.0.1',port:server.socketServer.address().port,auth:'offline',username:'Kael_AI',owner:'Pedro',mode:'basic'});
 t.after(()=>{if(!bot._client.ended)bot.quit();});
 await once(bot,'spawn');
 await until(()=>bot.players.Pedro?.uuid===owner);
 let index=0;
 const chat=(who,text,caption='Pedro')=>remote.write('player_chat',{
  senderUuid:who,index:index++,plainMessage:text,timestamp:BigInt(Date.now()),salt:0n,
  previousMessages:[],filterType:0,type:0,networkName:JSON.stringify({text:caption})
 });
 chat(other,'!kael estado');
 chat(owner,'!kael estado');
 await until(()=>replies.length>=1);
 a.equal(replies.length,1);
 a.match(replies[0],/^KAEL: Salud:/);
 chat(owner,'!kael detente');
 await until(()=>replies.length>=2);
 a.equal(replies[1],'KAEL: Me detuve.');
});
