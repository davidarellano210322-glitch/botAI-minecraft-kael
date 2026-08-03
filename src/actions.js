// ⚡ CATÁLOGO DE ACCIONES DE KAEL
// Cada acción recibe (paso, username) y devuelve un reporte de texto (o null).
const { goals } = require('mineflayer-pathfinder');
const { Vec3 } = require('vec3');
const mcDataCache = require('minecraft-data');
const memoria = require('./memory');
const logger = require('./logger');
const { esperar, resumenInventario, esDeNoche, tierItem } = require('./utils');
const { obtenerEstadoMundo } = require('./perception');

let G = null; // estado compartido inyectado por index.js
let decir = (texto) => {}; // canal para mensajes informales (no reportes)

function init(estadoCompartido) {
  G = estadoCompartido;
}

function setDecir(fn) {
  decir = fn;
}

function mcData() {
  return mcDataCache(G.bot.version);
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

async function equiparMejorArma() {
  const bot = G.bot;
  const armas = bot.inventory
    .items()
    .filter((i) => i.name.includes('sword') || i.name.includes('axe'))
    .sort(
      (a, b) =>
        tierItem(b.name) * 10 + (b.name.includes('sword') ? 2 : 0) -
        (tierItem(a.name) * 10 + (a.name.includes('sword') ? 2 : 0))
    );
  if (armas[0]) {
    try { await bot.equip(armas[0], 'hand'); } catch (e) {}
  }
}

async function equiparMejorArmadura() {
  const bot = G.bot;
  const SLOTS = { head: 'helmet', torso: 'chestplate', legs: 'leggings', feet: 'boots' };
  for (const [slot, sufijo] of Object.entries(SLOTS)) {
    const mejor = bot.inventory
      .items()
      .filter((i) => i.name.endsWith('_' + sufijo))
      .sort((a, b) => tierItem(b.name) - tierItem(a.name))[0];
    if (mejor) {
      try { await bot.equip(mejor, slot); } catch (e) {}
    }
  }
}

async function equiparEquipoCompleto() {
  await equiparMejorArmadura();
  await equiparMejorArma();
  return '¡Equipado con lo mejor que llevo! 🛡️';
}

// Elige la herramienta adecuada según el bloque a picar.
async function equiparHerramientaPara(bloque) {
  const bot = G.bot;
  const n = bloque.name;
  let sufijo = null;
  if (n.includes('log') || n.includes('stem') || n.includes('wood')) sufijo = 'axe';
  else if (
    n.includes('ore') || n === 'stone' || n.includes('deepslate') ||
    n.includes('granite') || n.includes('diorite') || n.includes('andesite') ||
    n.includes('tuff')
  ) sufijo = 'pickaxe';
  if (!sufijo) return;
  const mejor = bot.inventory
    .items()
    .filter((i) => i.name.endsWith('_' + sufijo) || i.name === sufijo)
    .sort((a, b) => tierItem(b.name) - tierItem(a.name))[0];
  if (mejor) {
    try { await bot.equip(mejor, 'hand'); } catch (e) {}
  }
}

// Equipa la mejor herramienta de un tipo (pickaxe/axe/sword...) del inventario.
async function equiparHerramientaTipo(tipo) {
  const bot = G.bot;
  const mejor = bot.inventory
    .items()
    .filter((i) => i.name.endsWith('_' + tipo))
    .sort((a, b) => tierItem(b.name) - tierItem(a.name))[0];
  if (mejor) {
    try { await bot.equip(mejor, 'hand'); } catch (e) {}
  }
}

// Evita recursión infinita: mientras fabricamos una herramienta (que internamente
// tala madera), picarMadera no debe volver a intentar fabricar otra hacha.
let asegurandoHerramienta = false;

// Asegura tener una herramienta (pickaxe/axe). Si no hay ninguna, fabrica la
// mejor versión posible (madera → piedra → hierro) y la equipa.
async function asegurarHerramienta(tipo) { // 'pickaxe' | 'axe'
  if (asegurandoHerramienta) return false;
  const bot = G.bot;
  const tiene = bot.inventory.items().some((i) => i.name.includes('_' + tipo));
  if (tiene) {
    await equiparHerramientaTipo(tipo);
    return true;
  }
  asegurandoHerramienta = true;
  const goalPrevio = G.currentGoal;
  const nombre = tipo === 'pickaxe' ? 'pico' : 'hacha';
  try {
    decir(`No tengo ${nombre}... me fabrico uno. 🔨`);
    await fabricar(`${nombre} de madera`);
    const cobble = bot.inventory.items().some((i) => i.name === 'cobblestone' && i.count >= 3);
    if (cobble) await fabricar(`${nombre} de piedra`);
    if (tipo === 'pickaxe') {
      const hierro = bot.inventory.items().some((i) => i.name === 'iron_ingot' && i.count >= 2);
      if (hierro) await fabricar(`${nombre} de hierro`);
    }
  } catch (e) {}
  G.currentGoal = goalPrevio;
  asegurandoHerramienta = false;
  const ok = bot.inventory.items().some((i) => i.name.includes('_' + tipo));
  if (ok) await equiparHerramientaTipo(tipo);
  return ok;
}

// ⛏️ EXCAVACIÓN ROBUSTA: acercarse hasta quedar a <3 bloques, MIRAR al bloque
// y picarlo. El fallo más común del bot era intentar picar sin acercarse lo
// suficiente ni mirar al bloque (bot.dig lanza error y rompía todo el bucle).
async function cavarBloqueRobusto(bloque) {
  const bot = G.bot;
  if (!bloque) return false;
  try {
    await equiparHerramientaPara(bloque);
    const d = bot.entity.position.distanceTo(bloque.position);
    if (d > 3) {
      try {
        await bot.pathfinder.goto(new goals.GoalNear(bloque.position.x, bloque.position.y, bloque.position.z, 2));
      } catch (e) {
        logger.debug('PICAR', `Pathfinding hacia ${bloque.name}@${bloque.position} falló: ${e.message}`);
      }
    }
    if (G.detenido) return false;
    await bot.lookAt(bloque.position.offset(0.5, 0.5, 0.5), true);
    const actual = bot.blockAt(bloque.position);
    if (!actual || actual.name !== bloque.name) {
      logger.debug('PICAR', `${bloque.name}@${bloque.position} ya no está (ahora: ${actual ? actual.name : 'aire'})`);
      return false;
    }
    if (bot.targetDigBlock) { try { bot.stopDigging(); } catch (e) {} }
    await bot.dig(actual);
    await esperar(300);
    return true;
  } catch (e) {
    logger.debug('PICAR', `Falló excavar ${bloque.name}@${bloque.position}: ${e.message}`);
    return false;
  }
}

// Traducción de nombres de criaturas (español -> ID inglés de Minecraft).
// La IA recibe el objetivo en español ("chancho", "pollo", "zombi"...) pero
// las entidades se llaman en inglés (pig, chicken, zombie), así que sin esta
// tabla "ataca al chancho" nunca encontraba a la criatura aunque estuviera delante.
const TRADUCCIONES_MOB = {
  chancho: 'pig', cerdo: 'pig', puerco: 'pig', cochino: 'pig', cerdito: 'pig',
  lechon: 'pig',
  vaca: 'cow', vaquita: 'cow', ternero: 'cow', toro: 'cow',
  pollo: 'chicken', gallina: 'chicken', gallo: 'chicken', pollito: 'chicken',
  oveja: 'sheep', ovejita: 'sheep', carnero: 'sheep', cordero: 'sheep',
  conejo: 'rabbit', conejito: 'rabbit',
  lobo: 'wolf', perro: 'wolf', perrito: 'wolf',
  zombie: 'zombie', zombi: 'zombie', zombies: 'zombie', zombis: 'zombie',
  esqueleto: 'skeleton', esqueletos: 'skeleton',
  arana: 'spider', aranas: 'spider', 'arana de cueva': 'cave_spider', 'arana de mina': 'cave_spider',
  creeper: 'creeper', creepers: 'creeper',
  enderman: 'enderman', endermen: 'enderman',
  bruja: 'witch', brujas: 'witch',
  fantasma: 'phantom', fantasmas: 'phantom',
  slime: 'slime', limo: 'slime',
  golem: 'iron_golem', 'golem de hierro': 'iron_golem',
  aldeano: 'villager', aldeanos: 'villager',
  caballo: 'horse', caballos: 'horse',
  gato: 'cat', gatos: 'cat',
  murcielago: 'bat',
  pez: 'cod', peces: 'cod', salmon: 'salmon',
  pulpo: 'squid', pulpos: 'squid', calamar: 'squid',
  mooshroom: 'mooshroom', champinon: 'mooshroom',
  hoglin: 'hoglin', hoglinos: 'hoglin',
  piglin: 'piglin', piglinos: 'piglin',
  rana: 'frog', ranas: 'frog',
  zorro: 'fox', zorros: 'fox',
  panda: 'panda', pandas: 'panda',
  'oso polar': 'polar_bear', oso: 'polar_bear', osito: 'polar_bear',
  axolotl: 'axolotl', axolotes: 'axolotl',
  delfin: 'dolphin', delfines: 'dolphin',
  tortuga: 'turtle', tortugas: 'turtle',
  pinguino: 'penguin',
  abeja: 'bee', abejas: 'bee',
  'caballo esqueleto': 'skeleton_horse',
  devastador: 'ravager',
  invocador: 'evoker', evocador: 'evoker',
  vindicador: 'vindicator', vengador: 'vindicator',
  saqueador: 'pillager', saqueadores: 'pillager',
  guardia: 'guardian', guardian: 'guardian',
  ahogado: 'drowned', ahogados: 'drowned',
  blaze: 'blaze', llamarada: 'blaze',
  ghast: 'ghast',
  dragon: 'ender_dragon', 'dragon del end': 'ender_dragon'
};

// Mapa inverso inglés -> español (se construye una sola vez) para el mensaje
// de "qué criaturas veo cerca" cuando no se encuentra el objetivo.
const MOB_INVERSO = {};
for (const [es, en] of Object.entries(TRADUCCIONES_MOB)) {
  if (!MOB_INVERSO[en]) MOB_INVERSO[en] = es;
}

// Normaliza texto para comparar sin tildes ni mayúsculas. También quita
// puntuación pegada a las palabras ("zombie!", "zombie,") para que no rompa
// la búsqueda en el diccionario. Se conservan los guiones bajos: los IDs en
// inglés de Minecraft los usan ("zombie_villager", "cave_spider").
// Además limpia lo que la IA copia de la percepción: "iron_golem@29m|iron_golem@30m"
// (distancias @NNm y separadores |) que antes hacían fallar toda la búsqueda.
function normalizarMob(texto) {
  return (texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/@\d+m?/g, ' ')   // "@29m", "@30" → espacio
    .replace(/[|,;]/g, ' ')      // "a|b", "a,b" → espacio
    .replace(/\b\d+m?\b/g, ' ') // "29m", "30" sueltos → espacio
    .replace(/[^a-z0-9_\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Pasa una palabra en plural a su forma singular más probable (devuelve la
// palabra tal cual si no termina en 's', para poder singularizar frases enteras).
function singularizarMob(palabra) {
  if (!palabra) return palabra;
  if (palabra.endsWith('ces')) return palabra.slice(0, -3) + 'z'; // peces -> pez
  if (palabra.endsWith('es')) return palabra.slice(0, -2);        // dragones -> dragon
  if (palabra.endsWith('s')) return palabra.slice(0, -1);         // cerdos -> cerdo
  return palabra;
}

// Convierte el nombre que dijo el jugador/IA al ID inglés de la criatura.
function traducirMob(objetivo) {
  const norm = normalizarMob(objetivo).trim();
  if (!norm) return null;
  // 0) Si contiene un ID inglés con guion bajo ("iron_golem", "zombie_villager",
  //    "cave_spider") — la IA a veces lo copia de la percepción o el jugador lo
  //    escribe directo — usarlo tal cual.
  const tokenGuion = norm.split(/\s+/).find((w) => w.includes('_'));
  if (tokenGuion) return tokenGuion;
  // 1) Buscar primero el texto crudo (permite frases con 'de'/'del' como
  //    "arana de cueva", "golem de hierro", "dragon del end").
  if (TRADUCCIONES_MOB[norm]) return TRADUCCIONES_MOB[norm];
  // 1b) Con el plural resuelto en toda la frase ("aranas de cueva" -> "arana de cueva",
  //     "osos polares" -> "oso polar").
  const normSingular = norm.split(/\s+/).map(singularizarMob).join(' ');
  if (normSingular !== norm && TRADUCCIONES_MOB[normSingular]) return TRADUCCIONES_MOB[normSingular];
  // 2) Quitar artículos y palabras sueltas: "al chancho", "ese zombie", "la vaca"...
  //    (las alternativas largas van primero para no capturar "l" de "al")
  const palabras = norm.replace(/\b(a la|a el|al|a|el|la|los|las|unos|unas|un|una|ese|esa|esos|esas|aquel|aquella|estos|estas|este|esta|del|de|que|me|le|lo)\b/g, ' ').trim();
  if (TRADUCCIONES_MOB[palabras]) return TRADUCCIONES_MOB[palabras];
  // 3) Intentar por palabra (por si dice "ataca al zombie de la esquina")
  for (const w of palabras.split(/\s+/)) {
    if (TRADUCCIONES_MOB[w]) return TRADUCCIONES_MOB[w];
  }
  // 4) Lo mismo con cada palabra en singular ("cerdos" -> "cerdo", "vacas" -> "vaca")
  for (const w of palabras.split(/\s+/)) {
    const s = singularizarMob(w);
    if (s !== w && TRADUCCIONES_MOB[s]) return TRADUCCIONES_MOB[s];
  }
  // Fallback: devolver el objetivo tal cual (por si ya es inglés: "pig", "zombie")
  return norm || null;
}

function encontrarMob(objetivo) {
  const bot = G.bot;
  const norm = normalizarMob(objetivo).trim();
  const generico = ['hostil', 'monstruo', 'enemigo', 'monstruos', 'enemigos', 'hostiles', 'criatura', 'mob', 'bicho'];
  if (generico.includes(norm) || norm.split(/\s+/).some((w) => generico.includes(w))) {
    // "ataca al hostil" (o "ataca al monstruo de la esquina") -> cualquier
    // entidad hostil cercana
    return bot.nearestEntity((e) => e.position && e.type === 'mob' && e.kind === 'Hostile' && e !== bot.entity);
  }
  const idIngles = traducirMob(objetivo);
  if (!idIngles) return null;
  return bot.nearestEntity((e) => {
    if (!e.position || e === bot.entity || e.type !== 'mob') return false;
    const nombre = (e.name || '').toLowerCase();
    // Coincidencia exacta o por prefijo ("zombie" matchea "zombie_villager"),
    // pero evita falsos positivos ("pig" NO debe matchear "piglin").
    return nombre === idIngles || nombre.startsWith(idIngles + '_') || idIngles.startsWith(nombre + '_');
  });
}

// ---------------------------------------------------------------------------
// BÚSQUEDA ACTIVA: si no encuentra algo cerca, el bot explora para hallarlo
// ---------------------------------------------------------------------------

// Camina a puntos aleatorios cercanos revisando si aparece el bloque buscado.
async function buscarBloqueExplorando(matching, maxIntentos = 4) {
  const bot = G.bot;
  for (let i = 0; i < maxIntentos && !G.detenido; i++) {
    const encontrado = bot.findBlock({ matching, maxDistance: 48 });
    if (encontrado) return encontrado;
    const p = bot.entity.position;
    const angulo = Math.random() * Math.PI * 2;
    const radio = 15 + Math.random() * 25;
    const destino = new Vec3(p.x + Math.cos(angulo) * radio, p.y, p.z + Math.sin(angulo) * radio);
    try {
      await bot.pathfinder.goto(new goals.GoalNear(destino.x, destino.y, destino.z, 4));
    } catch (e) {}
    await esperar(300);
  }
  return bot.findBlock({ matching, maxDistance: 48 });
}

// Camina a puntos aleatorios buscando una entidad que cumpla el predicado.
// Radio amplio (hasta ~75m) y más intentos: los animales suelen estar lejos de
// donde el jugador construye, y sin esto CAZAR fallaba casi la mitad de las veces
// (10 de 21 intentos en la última sesión).
async function buscarEntidadExplorando(predicado, maxIntentos = 8) {
  const bot = G.bot;
  for (let i = 0; i < maxIntentos && !G.detenido; i++) {
    const encontrado = bot.nearestEntity(predicado);
    if (encontrado) return encontrado;
    const p = bot.entity.position;
    const angulo = Math.random() * Math.PI * 2;
    const radio = 25 + Math.random() * 50;
    const destino = new Vec3(p.x + Math.cos(angulo) * radio, p.y, p.z + Math.sin(angulo) * radio);
    try {
      await bot.pathfinder.goto(new goals.GoalNear(destino.x, destino.y, destino.z, 4));
    } catch (e) {}
    await esperar(400);
  }
  return bot.nearestEntity(predicado);
}

// Cava una ESCALERA de 1 bloque de ancho hacia abajo buscando menas.
// A diferencia del pozo 1x1 (que dejaba al bot atrapado sin poder subir),
// la escalera permite volver a salir. Cava en diagonal: un bloque al frente
// y el bloque debajo, y baja un escalón.
async function cavarEscaleraBuscando(ids, pasos = 20) {
  const bot = G.bot;
  for (let i = 0; i < pasos && !G.detenido; i++) {
    const mena = bot.findBlock({ matching: ids, maxDistance: 6 });
    if (mena) return mena;
    const p = bot.entity.position;
    const base = new Vec3(Math.floor(p.x) + 1, Math.floor(p.y), Math.floor(p.z));
    const frente = bot.blockAt(base);
    const bajo = bot.blockAt(base.offset(0, -1, 0));
    for (const bloque of [frente, bajo]) {
      if (!bloque || ['air', 'water', 'lava', 'flowing_water', 'flowing_lava', 'bedrock'].includes(bloque.name)) continue;
      await cavarBloqueRobusto(bloque);
    }
    const destino = new Vec3(base.x, base.y - 1, base.z);
    try {
      await bot.pathfinder.goto(new goals.GoalNear(destino.x, destino.y, destino.z, 0.5));
    } catch (e) {
      break;
    }
    await esperar(250);
  }
  return bot.findBlock({ matching: ids, maxDistance: 6 }) || null;
}

// Cava horizontalmente en dirección al bloque objetivo (si está enterrado).
async function cavarHaciaBloque(bloque) {
  const bot = G.bot;
  const p = bot.entity.position;
  const dx = Math.sign(bloque.position.x - p.x);
  const dz = Math.sign(bloque.position.z - p.z);
  for (let step = 1; step <= 6; step++) {
    if (G.detenido) return;
    const celda = bot.blockAt(new Vec3(p.x + dx * step, p.y, p.z + dz * step));
    if (!celda || ['air', 'water', 'lava', 'flowing_water', 'flowing_lava', 'bedrock'].includes(celda.name)) continue;
    await cavarBloqueRobusto(celda);
    await esperar(200);
  }
}

// Traducción de peticiones en español a IDs de items de Minecraft.
const TRADUCCIONES = {
  'espada de diamante': 'diamond_sword',
  'diamante': 'diamond',
  'diamantes': 'diamond',
  'lingote de hierro': 'iron_ingot',
  'lingotes de hierro': 'iron_ingot',
  'lingote de oro': 'gold_ingot',
  'lingotes de oro': 'gold_ingot',
  'carbon': 'coal',
  'carbón': 'coal',
  'hierro': 'iron_ingot',
  'oro': 'gold_ingot',
  'espada de hierro': 'iron_sword',
  'espada': 'iron_sword',
  'hacha de hierro': 'iron_axe',
  'hacha': 'iron_axe',
  'pico de hierro': 'iron_pickaxe',
  'pico': 'iron_pickaxe',
  'pala': 'iron_shovel',
  'azada': 'iron_hoe',
  'antorcha de redstone': 'redstone_torch',
  'antorcha': 'torch',
  'mesa de crafteo': 'crafting_table',
  'mesa': 'crafting_table',
  'horno': 'furnace',
  'cofre': 'chest',
  'cama': 'red_bed',
  'puerta de madera': 'oak_door',
  'puerta': 'oak_door',
  'vidrio': 'glass',
  'valla': 'oak_fence',
  'escaleras de madera': 'oak_stairs',
  'escalera': 'oak_stairs',
  'tablones de roble': 'oak_planks',
  'tablones': 'oak_planks',
  'palo': 'stick',
  'arco': 'bow',
  'flechas': 'arrow',
  'flecha': 'arrow',
  'escudo': 'shield',
  'pico de madera': 'wooden_pickaxe',
  'pico de piedra': 'stone_pickaxe',
  'hacha de madera': 'wooden_axe',
  'hacha de piedra': 'stone_axe',
  'espada de madera': 'wooden_sword',
  'espada de piedra': 'stone_sword'
};

function traducirItem(peticion) {
  const mcD = mcData();
  const limpia = (peticion || '').toLowerCase().trim();
  if (mcD.itemsByName[limpia]) return mcD.itemsByName[limpia];

  const claves = Object.keys(TRADUCCIONES).sort((a, b) => b.length - a.length);
  for (const clave of claves) {
    if (limpia.includes(clave)) return mcD.itemsByName[TRADUCCIONES[clave]] || null;
  }

  // Búsqueda difusa por displayName (ej: "espada de esmeralda" -> no existe, mejor no adivinar mal)
  const tokens = limpia.split(/\s+/).filter((t) => t.length > 3);
  const candidato = mcD.itemsArray.find((it) => {
    if (!it.displayName) return false;
    const dn = it.displayName.toLowerCase();
    return tokens.some((t) => dn.includes(t));
  });
  return candidato || null;
}

// Coloca un bloque en una posición (con referencia al bloque de abajo).
// Con reintento: si el jugador/bloqueo mueve al bot a mitad de colocación,
// se reintenta en vez de devolver false directamente.
async function colocarBloque(pos, item) {
  const bot = G.bot;
  for (let intento = 0; intento < 3 && !G.detenido; intento++) {
    try {
      const existente = bot.blockAt(pos);
      if (existente && existente.name !== 'air') return false;
      await bot.equip(item, 'hand');
      await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 2.5));
      await bot.lookAt(new Vec3(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5), true);
      const ref = bot.blockAt(new Vec3(pos.x, pos.y - 1, pos.z));
      if (!ref || ['air', 'water', 'lava', 'flowing_water', 'flowing_lava'].includes(ref.name)) return false;
      await bot.placeBlock(ref, new Vec3(0, 1, 0));
      return true;
    } catch (e) {
      await esperar(250);
    }
  }
  return false;
}

// Picar N bloques de un tipo (por nombre) y devolver cuántos se recogieron.
// Usa cavarBloqueRobusto: si un bloque falla, prueba con los siguientes en vez
// de romper el bucle (esto arregla el clásico "no pica los bloques que le pido").
async function picarBloques(nombreBloque, cantidad, dueno = null) {
  const bot = G.bot;
  const ids = [mcData().blocksByName[nombreBloque]?.id].filter(Boolean);
  if (!ids.length) return 0;
  const contar = () =>
    bot.inventory.items().filter((i) => i.name === nombreBloque).reduce((s, i) => s + i.count, 0);
  let antes = contar();
  let obtenidos = 0;
  while (obtenidos < cantidad && !G.detenido && (!dueno || G.currentGoal === dueno)) {
    let posiciones = bot.findBlocks({ matching: ids, maxDistance: 48, count: 4 });
    if (!posiciones.length) break;
    let picado = false;
    for (const pos of posiciones) {
      if (G.detenido) break;
      const bloque = bot.blockAt(pos);
      if (!bloque) continue;
      if (await cavarBloqueRobusto(bloque)) { picado = true; break; }
    }
    if (!picado) break;
    await esperar(400);
    const ahora = contar();
    if (ahora > antes) { obtenidos += ahora - antes; antes = ahora; }
    else obtenidos++; // el drop puede tardar en recogerse; contamos el picado igual
  }
  return obtenidos;
}

function detener() {
  G.detenido = true;
  G.currentGoal = null;
  G.currentStatusText = 'Libre';
  G.targetToProtect = null;
  try { G.bot.pathfinder.setGoal(null); } catch (e) {}
  try { if (G.bot.targetDigBlock) G.bot.stopDigging(); } catch (e) {}
  if (G.bot.isSleeping) {
    try { G.bot.wake(); } catch (e) {}
  }
}

function detenerConMensaje() {
  detener();
  return 'Me detengo. Estoy listo para lo que necesites. ✋';
}

// Combate contra una entidad concreta con saltos críticos y esquiva lateral.
async function combatirEntidad(entidad, maxTurnos = 60) {
  const bot = G.bot;
  if (G.currentGoal === 'DEFENDER') return; // ya hay un combate en curso
  const previo = G.currentGoal;
  G.currentGoal = 'DEFENDER';
  await equiparMejorArma();
  let turnos = 0;
  let sinAvance = 0; // si no conseguimos acercarnos, rendirse antes
  let direcccionStrafe = Math.random() > 0.5 ? 'left' : 'right';

  try {
    while (!G.detenido && G.currentGoal === 'DEFENDER' && bot.entities[entidad.id] && turnos < maxTurnos) {
      if (!entidad.position) break;
      const d = bot.entity.position.distanceTo(entidad.position);
      if (d > 2.5) {
        bot.setControlState('left', false);
        bot.setControlState('right', false);
        bot.pathfinder.setGoal(new goals.GoalFollow(entidad, 1.5), true);
        sinAvance++;
      } else {
        bot.pathfinder.setGoal(null);
        await bot.lookAt(entidad.position.offset(0, 0.5, 0), true);
        // MANOS INTELIGENTES: Salto Crítico (Jump-Crit) para causar 150% de daño
        if (bot.entity.onGround) {
          bot.setControlState('jump', true);
          await esperar(120);
          bot.setControlState('jump', false);
        }
        // Esquiva lateral (Strafing)
        bot.setControlState(direcccionStrafe, true);
        bot.attack(entidad);
        sinAvance = 0;
        if (turnos % 4 === 0) direcccionStrafe = direcccionStrafe === 'left' ? 'right' : 'left';
      }
      await esperar(300);
      turnos++;
      if (sinAvance > 20) break; // ~7s sin poder acercarnos
    }
  } finally {
    try {
      bot.setControlState('jump', false);
      bot.setControlState('left', false);
      bot.setControlState('right', false);
    } catch (e) {}
    if (G.currentGoal === 'DEFENDER') {
      G.currentGoal = previo;
      G.currentStatusText = previo === 'PROTEGER' ? `Protegiendo a ${G.targetToProtect}` : 'Libre';
    }
  }
}

// ---------------------------------------------------------------------------
// ACCIONES
// ---------------------------------------------------------------------------

async function seguirJugador(username) {
  detener();
  G.detenido = false; // no cancelar el resto de una secuencia compuesta
  G.currentGoal = 'SEGUIR_JUGADOR';
  G.currentStatusText = `Siguiendo a ${username}`;
  const entidad = G.bot.players[username]?.entity;
  if (entidad) {
    G.bot.pathfinder.setGoal(new goals.GoalFollow(entidad, 2), true);
    return '¡Voy contigo, no te suelto!';
  }
  G.currentGoal = null;
  G.currentStatusText = 'Libre';
  return 'No te veo cerca para seguirte.';
}

async function irAJugador(username) {
  const entidad = G.bot.players[username]?.entity;
  if (!entidad) return 'No te veo cerca ahora mismo.';
  await G.bot.pathfinder.goto(new goals.GoalFollow(entidad, 2));
  return '¡Llegué! Aquí estoy.';
}

async function moverseA(objetivo) {
  const bot = G.bot;
  let destino = null;
  if (typeof objetivo === 'string' && objetivo.includes(',')) {
    const [x, y, z] = objetivo.split(',').map(Number);
    if (![x, y, z].some(isNaN)) destino = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
  } else if (objetivo) {
    const lugar = memoria.obtenerUbicacion(objetivo);
    if (lugar) destino = new Vec3(lugar.x, lugar.y, lugar.z);
  }
  if (!destino) return 'No sé a dónde ir.';
  G.currentGoal = 'MOVERSE_A';
  try {
    await bot.pathfinder.goto(new goals.GoalBlock(destino.x, destino.y, destino.z));
  } catch (e) {}
  G.currentGoal = null;
  G.currentStatusText = 'Libre';
  return `Llegué a ${objetivo || `${destino.x},${destino.y},${destino.z}`}.`;
}

async function irAAgua() {
  const bot = G.bot;
  const agua = bot.findBlock({ matching: (b) => b.name === 'water' || b.name === 'flowing_water', maxDistance: 48 });
  if (!agua) return 'No veo agua o mar cerca a donde ir.';
  G.currentGoal = 'IR_A_AGUA';
  try {
    await bot.pathfinder.goto(new goals.GoalNear(agua.position.x, agua.position.y, agua.position.z, 1));
  } catch (e) {}
  G.currentGoal = null;
  G.currentStatusText = 'Libre';
  return '¡Llegué al agua!';
}

async function explorar() {
  detener();
  G.detenido = false; // no cancelar el resto de una secuencia compuesta
  G.currentGoal = 'EXPLORAR';
  G.currentStatusText = 'Explorando el mapa';
  const p = G.bot.entity.position;
  let dx = Math.round((Math.random() - 0.5) * 60);
  let dz = Math.round((Math.random() - 0.5) * 60);
  
  // Evitar dirigirse al agua/mar si hay tierra en la dirección opuesta
  const destinoBlock = G.bot.blockAt(p.offset(dx, 0, dz));
  if (destinoBlock && ['water', 'flowing_water'].includes(destinoBlock.name)) {
    dx = -dx;
    dz = -dz;
  }
  
  G.bot.pathfinder.setGoal(new goals.GoalNear(p.x + dx, p.y, p.z + dz, 3));
  return '¡A explorar en tierra firme! 🗺️';
}

async function picarMadera(cantidad = 4) {
  const bot = G.bot;
  if (esDeNoche(bot)) {
    return 'Es de noche y hay monstruos afuera. Me quedo a tu lado protegiéndote hasta que amanezca. 🌙⚔️';
  }
  G.currentGoal = 'PICAR_MADERA';
  await asegurarHerramienta('axe');
  const metaCantidad = (cantidad && cantidad > 1) ? cantidad : 4;
  let obtenidos = 0;
  const ids = mcData().blocksArray
    .filter((b) => b.name.endsWith('_log') || b.name.endsWith('_stem') || b.name === 'log')
    .map((b) => b.id);
  const contar = () =>
    bot.inventory.items().filter((i) => i.name.endsWith('_log') || i.name.endsWith('_stem')).reduce((s, i) => s + i.count, 0);
  let antes = contar();
  while (obtenidos < metaCantidad && !G.detenido && G.currentGoal === 'PICAR_MADERA') {
    G.currentStatusText = `Talando madera (${obtenidos}/${metaCantidad})`;
    let posiciones = bot.findBlocks({ matching: ids, maxDistance: 48, count: 12 });
    if (!posiciones.length) {
      decir('No hay árboles a la vista... voy a buscar un bosque. 🔍');
      const bloque = await buscarBloqueExplorando(ids, 4);
      posiciones = bloque ? [bloque.position] : [];
    }
    if (!posiciones.length) {
      logger.info('PICAR_MADERA', `Sin troncos a la vista (buscó en 48m y exploró). Obtenidos: ${obtenidos}/${metaCantidad}`);
      break;
    }
    // Ordenar por distancia y por altura Y (talar árboles de abajo hacia arriba)
    posiciones.sort((a, b) => {
      const distA = bot.entity.position.distanceTo(a);
      const distB = bot.entity.position.distanceTo(b);
      if (Math.abs(distA - distB) < 3) return a.y - b.y; // misma cercanía -> picar el más bajo primero
      return distA - distB;
    });

    let picado = false;
    for (const pos of posiciones) {
      if (G.detenido || obtenidos >= metaCantidad) break;
      const bloque = bot.blockAt(pos);
      if (!bloque || !ids.includes(bloque.type)) continue;
      if (await cavarBloqueRobusto(bloque)) {
        picado = true;
        await esperar(200);
        const ahora = contar();
        if (ahora > antes) { obtenidos += ahora - antes; antes = ahora; }
        else obtenidos++;
      }
    }
    if (!picado) {
      logger.info('PICAR_MADERA', `No pude picar ninguno de ${posiciones.length} tronco(s) candidato(s). Obtenidos: ${obtenidos}/${metaCantidad}`);
      break;
    }
  }
  logger.info('PICAR_MADERA', `Finalizado: ${obtenidos}/${metaCantidad} troncos (meta)`);
  if (G.currentGoal === 'PICAR_MADERA') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return obtenidos > 0
    ? `¡Listo! Conseguí ${obtenidos} de ${metaCantidad} bloques de madera. 🪵`
    : 'No encontré árboles cerca para talar.';
}

async function picarPiedra(cantidad = 4) {
  const bot = G.bot;
  G.currentGoal = 'PICAR_PIEDRA';
  await asegurarHerramienta('pickaxe');
  const metaCantidad = (cantidad && cantidad > 1) ? cantidad : 4;
  let obtenidos = 0;
  const ids = ['stone', 'cobblestone', 'cobbled_deepslate', 'deepslate', 'granite', 'diorite', 'andesite', 'tuff', 'dirt', 'grass_block']
    .map((n) => mcData().blocksByName[n]?.id)
    .filter(Boolean);
  const contar = () =>
    bot.inventory.items().filter((i) => ['cobblestone', 'cobbled_deepslate', 'dirt'].includes(i.name)).reduce((s, i) => s + i.count, 0);
  let antes = contar();
  while (obtenidos < metaCantidad && !G.detenido && G.currentGoal === 'PICAR_PIEDRA') {
    G.currentStatusText = `Picando piedra/tierra (${obtenidos}/${metaCantidad})`;
    let posiciones = bot.findBlocks({ matching: ids, maxDistance: 48, count: 12 });
    if (!posiciones.length) {
      decir('No hay piedra ni tierra a la vista... voy a buscar más. ⛏️');
      const bloque = await buscarBloqueExplorando(ids, 3);
      posiciones = bloque ? [bloque.position] : [];
    }
    if (!posiciones.length) {
      logger.info('PICAR_PIEDRA', `Sin bloques a la vista. Obtenidos: ${obtenidos}/${metaCantidad}`);
      break;
    }
    posiciones.sort((a, b) => bot.entity.position.distanceTo(a) - bot.entity.position.distanceTo(b));

    let picado = false;
    for (const pos of posiciones) {
      if (G.detenido || obtenidos >= metaCantidad) break;
      const bloque = bot.blockAt(pos);
      if (!bloque || !ids.includes(bloque.type)) continue;
      if (await cavarBloqueRobusto(bloque)) {
        picado = true;
        await esperar(200);
        const ahora = contar();
        if (ahora > antes) { obtenidos += ahora - antes; antes = ahora; }
        else obtenidos++;
      }
    }
    if (!picado) {
      logger.info('PICAR_PIEDRA', `No pude picar ninguno de ${posiciones.length} bloque(s) candidato(s). Obtenidos: ${obtenidos}/${metaCantidad}`);
      break;
    }
  }
  logger.info('PICAR_PIEDRA', `Finalizado: ${obtenidos}/${metaCantidad} bloques (meta)`);
  if (G.currentGoal === 'PICAR_PIEDRA') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return obtenidos > 0
    ? `¡Listo! Conseguí ${obtenidos} de ${metaCantidad} bloques de piedra/tierra. ⛏️`
    : 'No encontré bloques cerca para picar.';
}

async function minarMena(tipo = 'iron', cantidad = 1) {
  const bot = G.bot;
  const MAPA = {
    hierro: ['iron_ore', 'deepslate_iron_ore'],
    iron: ['iron_ore', 'deepslate_iron_ore'],
    carbon: ['coal_ore', 'deepslate_coal_ore'],
    coal: ['coal_ore', 'deepslate_coal_ore'],
    diamante: ['diamond_ore', 'deepslate_diamond_ore'],
    diamond: ['diamond_ore', 'deepslate_diamond_ore'],
    oro: ['gold_ore', 'deepslate_gold_ore', 'nether_gold_ore'],
    gold: ['gold_ore', 'deepslate_gold_ore', 'nether_gold_ore'],
    cobre: ['copper_ore', 'deepslate_copper_ore'],
    copper: ['copper_ore', 'deepslate_copper_ore'],
    redstone: ['redstone_ore', 'deepslate_redstone_ore'],
    lapislazuli: ['lapis_ore', 'deepslate_lapis_ore'],
    lapis: ['lapis_ore', 'deepslate_lapis_ore'],
    esmeralda: ['emerald_ore', 'deepslate_emerald_ore'],
    emerald: ['emerald_ore', 'deepslate_emerald_ore']
  };
  const nombres = MAPA[tipo.toLowerCase()] || MAPA[tipo];
  if (!nombres) return `No sé qué mena es "${tipo}".`;
  const ids = nombres.map((n) => mcData().blocksByName[n]?.id).filter(Boolean);
  if (!ids.length) return `No sé qué mena es "${tipo}".`;
  G.currentGoal = 'MINAR';
  await asegurarHerramienta('pickaxe');
  logger.info('MINAR', `Iniciando minado de ${tipo} (meta: ${cantidad}). Pico: ${bot.inventory.items().some((i) => i.name.includes('pickaxe')) ? 'sí' : 'NO'}`);
  const esProfunda = ['diamond', 'diamante', 'redstone', 'lapis', 'lapislazuli'].includes(tipo.toLowerCase());
  const DROPS = {
    iron: ['raw_iron', 'iron_ingot'],
    coal: ['coal'],
    diamond: ['diamond'],
    gold: ['raw_gold', 'gold_ingot', 'gold_nugget'],
    copper: ['raw_copper', 'copper_ingot'],
    redstone: ['redstone'],
    lapis: ['lapis_lazuli'],
    emerald: ['emerald']
  };
  const drops = DROPS[tipo.toLowerCase()] || [];
  const contar = () =>
    bot.inventory.items().filter((i) => drops.includes(i.name)).reduce((s, i) => s + i.count, 0);
  let antes = contar();
  let obtenidos = 0;
  let cavados = 0; // tope de intentos para no cavar eternamente
  while (obtenidos < cantidad && !G.detenido && G.currentGoal === 'MINAR' && cavados < 40) {
    G.currentStatusText = `Minando ${tipo} (${obtenidos}/${cantidad})`;
    let posiciones = bot.findBlocks({ matching: ids, maxDistance: 48, count: 3 });
    if (!posiciones.length) {
      logger.info('MINAR', `Sin ${tipo} visible en 48m. Cavando escalera (${esProfunda ? 30 : 20} pasos)...`);
      decir(`No veo ${tipo} por aquí... voy a cavar una escalera en busca de la mena. ⛏️`);
      const bloque = await cavarEscaleraBuscando(ids, esProfunda ? 30 : 20);
      if (bloque) {
        if (await cavarBloqueRobusto(bloque)) {
          await esperar(500);
          const ahora = contar();
          if (ahora > antes) { obtenidos += ahora - antes; antes = ahora; }
          else obtenidos++;
          continue;
        }
        await cavarHaciaBloque(bloque);
      } else {
        logger.info('MINAR', `Escalera terminó sin encontrar ${tipo}.`);
      }
      cavados++;
      continue;
    }
    let picado = false;
    for (const pos of posiciones) {
      if (G.detenido) break;
      const bloque = bot.blockAt(pos);
      if (!bloque) continue;
      if (await cavarBloqueRobusto(bloque)) { picado = true; break; }
      else { await cavarHaciaBloque(bloque); }
    }
    if (!picado) { logger.info('MINAR', `No pude picar ${posiciones.length} mena(s) candidata(s) de ${tipo}.`); cavados++; await esperar(300); continue; }
    await esperar(500);
    const ahora = contar();
    if (ahora > antes) { obtenidos += ahora - antes; antes = ahora; }
    else obtenidos++;
  }
  if (G.currentGoal === 'MINAR') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  logger.info('MINAR', `Finalizado: ${obtenidos}/${cantidad} de ${tipo} recogidos (${cavados} ciclos sin mena).`);
  return obtenidos > 0
    ? `¡Conseguí ${obtenidos} de ${cantidad} de ${tipo}! ⛏️`
    : `Busqué por los alrededores y cavé un poco, pero no encontré ${tipo} por ahora.`;
}

async function cazar(tipo = 'animal', cantidad = 1) {
  const bot = G.bot;
  G.currentGoal = 'CAZAR';
  const CARNES = ['porkchop', 'beef', 'chicken', 'mutton', 'rabbit', 'cod', 'salmon',
    'cooked_porkchop', 'cooked_beef', 'cooked_chicken', 'cooked_mutton', 'cooked_rabbit',
    'cooked_cod', 'cooked_salmon'];
  const contar = () => bot.inventory.items().filter((i) => CARNES.includes(i.name)).reduce((s, i) => s + i.count, 0);
  let antes = contar();
  let obtenidos = 0;

  const presaExacta = () =>
    bot.nearestEntity((e) => {
      if (!e.position || e.type !== 'mob') return false;
      const n = (e.name || '').toLowerCase();
      const t = tipo.toLowerCase();
      if (t === 'animal' || t === 'comida') return ['pig', 'cow', 'sheep', 'chicken', 'rabbit', 'mooshroom'].includes(n);
      if (['pig', 'cerdo'].includes(t)) return n.includes('pig') || n.includes('hoglin');
      if (['cow', 'vaca'].includes(t)) return n.includes('cow') || n.includes('mooshroom');
      if (['sheep', 'oveja'].includes(t)) return n.includes('sheep');
      if (['chicken', 'pollo', 'gallina'].includes(t)) return n.includes('chicken');
      if (['rabbit', 'conejo'].includes(t)) return n.includes('rabbit');
      return e.kind === 'Passive' || e.kind === 'Animal';
    });

  const presaCualquiera = () =>
    bot.nearestEntity((e) => {
      if (!e.position || e.type !== 'mob') return false;
      const n = (e.name || '').toLowerCase();
      return ['pig', 'cow', 'sheep', 'chicken', 'rabbit', 'mooshroom'].includes(n);
    });

  const presa = () => presaExacta() || presaCualquiera();

  await equiparMejorArma();
  let animal = presa();
  if (!animal) {
    decir('No veo animales cerca... salgo a buscarlos. 🔍');
    animal = await buscarEntidadExplorando(presa, 8);
  }
  let turnos = 0;
  while (animal && !G.detenido && G.currentGoal === 'CAZAR' && turnos < 300) {
    try {
      // Si la presa ya no existe (murió o desapareció): cuenta la carne recogida
      if (!bot.entities[animal.id]) {
        const ahora = contar();
        if (ahora > antes) { obtenidos += ahora - antes; antes = ahora; }
        animal = presa();
        if (!animal && !G.detenido && G.currentGoal === 'CAZAR') {
          decir('Busco más animales por los alrededores. 🔍');
          animal = await buscarEntidadExplorando(presa, 6);
        }
        continue;
      }
      const d = bot.entity.position.distanceTo(animal.position);
      if (d > 2.2) bot.pathfinder.setGoal(new goals.GoalFollow(animal, 1.5), true);
      else {
        await bot.lookAt(animal.position.offset(0, 0.5, 0), true);
        bot.attack(animal);
      }
      await esperar(300);
      turnos++;
    } catch (e) {
      break;
    }
  }
  if (G.currentGoal === 'CAZAR') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return obtenidos > 0
    ? `¡Cacé ${obtenidos} ${tipo}${obtenidos > 1 ? 's' : ''}! 🍖`
    : 'Busqué por todos lados pero no encontré animales para cazar.';
}

async function pescar() {
  const bot = G.bot;
  const cana = bot.inventory.items().find((i) => i.name.includes('fishing_rod'));
  if (!cana) return 'No tengo caña de pescar. ¿Me consigues una?';
  const agua = bot.findBlock({
    matching: (b) => b.name === 'water' || b.name === 'flowing_water',
    maxDistance: 20
  });
  if (!agua) return 'No veo agua cerca para pescar.';
  G.currentGoal = 'PESCAR';
  try {
    await bot.equip(cana, 'hand');
    await bot.pathfinder.goto(new goals.GoalNear(agua.position.x, agua.position.y, agua.position.z, 3));
    await bot.lookAt(new Vec3(agua.position.x + 0.5, agua.position.y + 0.5, agua.position.z + 0.5), true);
    // Timeout de seguridad: si el pez no pica en 40s, recogemos el anzuelo
    const pesca = bot.fish().catch(() => {});
    const timeout = esperar(40000).then(() => {
      try { bot.activateItem(); } catch (e) {}
    });
    await Promise.race([pesca, timeout]);
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
    return '¡Pesqué algo! 🎣';
  } catch (e) {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
    return 'Se me escapó el pez... lo intento de nuevo cuando quieras.';
  }
}

async function recolectarCultivos() {
  const bot = G.bot;
  G.currentGoal = 'RECOLECTAR_CULTIVOS';
  let cosechados = 0;
  const maduro = (b) => ['wheat', 'carrots', 'potatoes', 'beetroots'].includes(b.name) && b.metadata >= 7;
  while (cosechados < 8 && !G.detenido && G.currentGoal === 'RECOLECTAR_CULTIVOS') {
    const bloque = bot.findBlock({ matching: maduro, maxDistance: 24 });
    if (!bloque) break;
    try {
      await bot.pathfinder.goto(new goals.GoalBlock(bloque.position.x, bloque.position.y, bloque.position.z));
      if (G.detenido) break;
      await bot.dig(bloque);
      cosechados++;
      await esperar(150);
    } catch (e) {
      break;
    }
  }
  if (G.currentGoal === 'RECOLECTAR_CULTIVOS') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return cosechados > 0 ? `¡Coseché ${cosechados} cultivos! 🌾` : 'No veo cultivos maduros cerca.';
}

async function plantar() {
  const bot = G.bot;
  const semillas = bot.inventory.items().find((i) => i.name === 'wheat_seeds');
  if (!semillas) return 'No tengo semillas de trigo para plantar.';
  const tierras = bot.findBlocks({ matching: (b) => b.name === 'farmland', maxDistance: 16, count: 6 });
  let plantadas = 0;
  for (const p of tierras) {
    if (G.detenido) break;
    const arriba = bot.blockAt(new Vec3(p.x, p.y + 1, p.z));
    if (!arriba || arriba.name !== 'air') continue;
    try {
      await bot.equip(semillas, 'hand');
      await bot.pathfinder.goto(new goals.GoalNear(p.x, p.y, p.z, 3));
      await bot.lookAt(new Vec3(p.x + 0.5, p.y + 1.5, p.z + 0.5), true);
      await bot.placeBlock(arriba, new Vec3(0, -1, 0));
      plantadas++;
      await esperar(150);
    } catch (e) {
      continue;
    }
  }
  return plantadas > 0
    ? `¡Planté ${plantadas} semillas de trigo! 🌱`
    : 'No encontré tierra arada cerca para plantar.';
}

// 🎒 RECOGER OBJETOS DEL SUELO: camina hasta los items caídos (drops) y los
// recoge. Sin esta acción "recoge tus cosas" no hacía nada (la IA no tenía
// cómo ejecutarlo y se limitaba a responder).
async function recogerItems(cantidad = 10) {
  const bot = G.bot;
  G.currentGoal = 'RECOGER_ITEMS';
  const contar = () => bot.inventory.items().reduce((s, i) => s + i.count, 0);
  let antes = contar();
  let recogidos = 0;
  const itemsSuelo = () =>
    Object.values(bot.entities).filter((e) =>
      e.position && e !== bot.entity && e.type === 'object' &&
      (e.name === 'Item' || (e.entityType && String(e.entityType).toLowerCase().includes('item'))) &&
      bot.entity.position.distanceTo(e.position) < 24
    );
  let ultimoTarget = null; // guarda anti-atasco: si un item no se recoge, saltarlo
  for (let i = 0; i < Math.min(cantidad, 12) && !G.detenido; i++) {
    const items = itemsSuelo();
    if (!items.length) break;
    items.sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position));
    const item = items[0];
    try {
      await bot.pathfinder.goto(new goals.GoalNear(item.position.x, item.position.y, item.position.z, 1.5));
      await esperar(400);
      const ahora = contar();
      if (ahora > antes) { recogidos += ahora - antes; antes = ahora; ultimoTarget = null; }
      else if (ultimoTarget && ultimoTarget.distanceTo(item.position) < 1) {
        // Mismo item sin progreso: inalcanzable o atascado → saltar al siguiente
        ultimoTarget = null;
        continue;
      } else {
        ultimoTarget = item.position.clone();
      }
    } catch (e) {
      break;
    }
  }
  if (G.currentGoal === 'RECOGER_ITEMS') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return recogidos > 0
    ? `¡Recogí ${recogidos} objeto(s) del suelo! 🎒`
    : 'No vi objetos sueltos cerca para recoger.';
}

// 🧹 QUITAR/RETIRAR UN BLOQUE COLOCADO (mesa de crafteo, antorcha, cama...).
// Antes "quita la mesa de crafteo" se interpretaba como FABRICAR (bug del
// reflejo) y además no existía ninguna acción para romper bloques colocados.
const BLOQUES_REMOVER = {
  'mesa': 'crafting_table', 'mesa de crafteo': 'crafting_table', 'mesadecrafteo': 'crafting_table',
  'antorcha': 'torch', 'antorcha de redstone': 'redstone_torch',
  'cama': 'bed',
  'horno': 'furnace',
  'cofre': 'chest',
  'puerta': 'oak_door',
  'valla': 'oak_fence',
  'vidrio': 'glass'
};

async function removerBloque(objetivo = 'mesa') {
  const bot = G.bot;
  const clave = (objetivo || '').toLowerCase().trim();
  const nombre = BLOQUES_REMOVER[clave] || clave;
  let ids = [];
  const blockDef = mcData().blocksByName[nombre];
  if (blockDef) ids.push(blockDef.id);
  // Tablas: aceptar cualquier *_table si no es exacto
  if (!ids.length && (nombre.includes('table') || nombre.includes('mesa'))) {
    const t = mcData().blocksArray.find((b) => b.name.endsWith('_table'));
    if (t) ids.push(t.id);
  }
  // Camas: cualquier *_bed
  if (!ids.length && nombre.includes('bed')) {
    const t = mcData().blocksArray.find((b) => b.name.endsWith('_bed'));
    if (t) ids.push(t.id);
  }
  if (!ids.length) return `No sé qué bloque es "${objetivo}".`;
  G.currentGoal = 'REMOVER_BLOQUE';
  const bloque = bot.findBlock({ matching: ids, maxDistance: 10 });
  if (!bloque) {
    if (G.currentGoal === 'REMOVER_BLOQUE') { G.currentGoal = null; G.currentStatusText = 'Libre'; }
    return `No veo ${objetivo} cerca para quitar.`;
  }
  const ok = await cavarBloqueRobusto(bloque);
  if (G.currentGoal === 'REMOVER_BLOQUE') { G.currentGoal = null; G.currentStatusText = 'Libre'; }
  return ok ? `¡Quité ${objetivo}! 🧹` : `No pude quitar ${objetivo}.`;
}

// Tieres de herramientas para el fallback: si piden una espada de hierro y no
// hay hierro, Kael fabrica la mejor versión posible (piedra/madera) en su lugar.
const TIERES_HERRAMIENTA = ['wooden_', 'stone_', 'iron_', 'golden_', 'diamond_'];

// Asegura una mesa de crafteo cerca. Si no hay ninguna, Kael se la fabrica
// sola: troncos → tablones → mesa de crafteo → la coloca en el suelo.
async function asegurarMesaDeCrafteo() {
  const bot = G.bot;
  const mesaId = mcData().blocksByName.crafting_table?.id;
  let mesa = mesaId != null ? bot.findBlock({ matching: mesaId, maxDistance: 8 }) : null;
  if (mesa) return mesa;

  // 1) ¿Ya tengo una mesa en el inventario? Colocarla
  const mesaInv = bot.inventory.items().find((i) => i.name === 'crafting_table');
  if (mesaInv) {
    await colocarMesaDeCrafteo();
    return mesaId != null ? bot.findBlock({ matching: mesaId, maxDistance: 8 }) : null;
  }

  // 2) ¿Tengo 4 tablones? Fabricar la mesa directamente (receta 2x2)
  const recetaMesa = () => {
    const item = mcData().itemsByName.crafting_table;
    return item ? bot.recipesFor(item.id, null, 1, null)[0] : null;
  };
  const tablones = bot.inventory.items().filter((i) => i.name.endsWith('_planks')).reduce((s, i) => s + i.count, 0);
  if (tablones >= 4) {
    const r = recetaMesa();
    if (r) {
      try { await bot.craft(r, 1, null); } catch (e) {}
      await colocarMesaDeCrafteo();
      return mesaId != null ? bot.findBlock({ matching: mesaId, maxDistance: 8 }) : null;
    }
  }

  // 3) Sin tablones: talar madera, convertirla en tablones y luego en mesa
  await picarMadera(2);
  const tronco = bot.inventory.items().find((i) => i.name.endsWith('_log'));
  if (tronco) {
    const planksItem = mcData().itemsByName[tronco.name.replace('_log', '_planks')];
    if (planksItem) {
      const rPlanks = bot.recipesFor(planksItem.id, null, 1, null)[0];
      if (rPlanks) {
        try { await bot.craft(rPlanks, Math.min(2, tronco.count), null); } catch (e) {}
      }
    }
    const r = recetaMesa();
    if (r) {
      try { await bot.craft(r, 1, null); } catch (e) {}
      await colocarMesaDeCrafteo();
      return mesaId != null ? bot.findBlock({ matching: mesaId, maxDistance: 8 }) : null;
    }
  }
  return null;
}

// Asegura tener TABLONES y PALOS: convierte troncos → tablones → palos.
// Sin esto, Kael puede tener madera en el inventario pero no poder fabricar
// herramientas porque le faltan los ingredientes intermedios.
async function asegurarMaterialesBasicos() {
  const bot = G.bot;
  const mcD = mcData();
  const contar = (pred) => bot.inventory.items().filter(pred).reduce((s, i) => s + i.count, 0);

  // 1) Tablones: si hay troncos y pocos tablones
  let tablones = contar((i) => i.name.endsWith('_planks'));
  if (tablones < 8) {
    const tronco = bot.inventory.items().find((i) => i.name.endsWith('_log'));
    if (tronco) {
      const planksItem = mcD.itemsByName[tronco.name.replace('_log', '_planks')];
      const receta = planksItem ? bot.recipesFor(planksItem.id, null, 1, null)[0] : null;
      if (receta) {
        const veces = Math.min(tronco.count, Math.ceil((8 - tablones) / 4));
        try { await bot.craft(receta, Math.max(1, veces), null); } catch (e) {}
      }
    }
  }

  // 2) Palos: si hay tablones y pocos palos
  tablones = contar((i) => i.name.endsWith('_planks'));
  const palos = contar((i) => i.name === 'stick');
  if (palos < 8 && tablones >= 2) {
    const stickItem = mcD.itemsByName.stick;
    const receta = stickItem ? bot.recipesFor(stickItem.id, null, 1, null)[0] : null;
    if (receta) {
      const veces = Math.min(Math.floor(tablones / 2), Math.ceil((8 - palos) / 4));
      try { await bot.craft(receta, Math.max(1, veces), null); } catch (e) {}
    }
  }
}

async function fabricar(itemNombre, cantidad = 1) {
  const bot = G.bot;
  const item = traducirItem(itemNombre || 'antorcha');
  if (!item) return `No sé fabricar "${itemNombre}".`;
  // Convertir troncos → tablones → palos si hace falta (clave para herramientas)
  await asegurarMaterialesBasicos();
  let recetas = bot.recipesFor(item.id, null, 1, null);
  let mesa = null;
  if (!recetas.length) {
    // La receta necesita mesa: crearla si no hay (¡Kael se vale sola!)
    mesa = await asegurarMesaDeCrafteo();
    if (!mesa) return `Para fabricar ${item.displayName} necesito una mesa de crafteo y no pude crearla (¿me falta madera?).`;
    recetas = bot.recipesFor(item.id, null, 1, mesa);
  }

  // Sin materiales para lo pedido: si es una herramienta, intentar el tier inferior
  // (ej. espada de hierro sin hierro → de piedra o de madera).
  if (!recetas.length) {
    const base = item.name.replace(/^(wooden|stone|iron|golden|diamond)_/, '');
    if (TIERES_HERRAMIENTA.some((t) => item.name.startsWith(t))) {
      for (const tier of TIERES_HERRAMIENTA) {
        const candidato = mcData().itemsByName[tier + base];
        if (!candidato || candidato.id === item.id) continue;
        const rec = mesa ? bot.recipesFor(candidato.id, null, 1, mesa) : bot.recipesFor(candidato.id, null, 1, null);
        if (rec.length) {
          const porCrafteo = (rec[0].result && rec[0].result.count) || 1;
          await bot.craft(rec[0], Math.max(1, Math.ceil(cantidad / porCrafteo)), mesa);
          return `No tenía material para ${item.displayName}, así que fabriqué ${candidato.displayName}. 🔨`;
        }
      }
    }
    return `No tengo los materiales para fabricar ${item.displayName}.`;
  }

  try {
    const porCrafteo = (recetas[0].result && recetas[0].result.count) || 1;
    const veces = Math.max(1, Math.ceil(cantidad / porCrafteo));
    await bot.craft(recetas[0], veces, mesa);
    return `¡Fabricé ${item.displayName}${cantidad > 1 ? ' x' + cantidad : ''}! 🔨`;
  } catch (e) {
    return `No pude fabricar ${item.displayName}: ${e.message}`;
  }
}

// Coloca antorchas del inventario alrededor de la posición actual para
// iluminar la zona (útil de noche o en cuevas).
async function colocarAntorchas(maxTorchas = 6) {
  const bot = G.bot;
  const torchas = bot.inventory.items().filter((i) => i.name === 'torch');
  if (!torchas.length) return 'No tengo antorchas en el inventario.';
  G.currentGoal = 'COLOCAR_ANTORCHA';
  const pos = bot.entity.position;
  // Posiciones alrededor del jugador, evitando repetir las mismas
  const offsets = [
    new Vec3(2, 0, 0), new Vec3(-2, 0, 0), new Vec3(0, 0, 2), new Vec3(0, 0, -2),
    new Vec3(1, 0, 1), new Vec3(-1, 0, -1), new Vec3(1, 0, -1), new Vec3(-1, 0, 1)
  ];
  let usadas = 0;
  for (const off of offsets) {
    if (G.detenido || usadas >= maxTorchas) break;
    const destino = new Vec3(Math.floor(pos.x + off.x), Math.floor(pos.y), Math.floor(pos.z + off.z));
    const suelo = bot.blockAt(new Vec3(destino.x, destino.y - 1, destino.z));
    if (!suelo || ['air', 'water', 'lava', 'flowing_water', 'flowing_lava'].includes(suelo.name)) continue;
    if (await colocarBloque(destino, torchas[0])) usadas++;
  }
  if (G.currentGoal === 'COLOCAR_ANTORCHA') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return usadas > 0
    ? `¡Coloqué ${usadas} antorcha(s) para iluminar! 🔥`
    : 'No encontré un lugar para poner antorchas.';
}

// Coloca una mesa de crafteo del inventario en el suelo cercano.
async function colocarMesaDeCrafteo() {
  const bot = G.bot;
  const mesa = bot.inventory.items().find((i) => i.name === 'crafting_table');
  if (!mesa) return 'No tengo una mesa de crafteo en el inventario.';
  G.currentGoal = 'COLOCAR_MESA';
  const pos = bot.entity.position;
  // Probar varias posiciones alrededor hasta encontrar suelo sólido
  const offsets = [new Vec3(2, 0, 0), new Vec3(-2, 0, 0), new Vec3(0, 0, 2), new Vec3(0, 0, -2), new Vec3(1, 0, 1)];
  for (const off of offsets) {
    if (G.detenido) break;
    const destino = new Vec3(Math.floor(pos.x + off.x), Math.floor(pos.y), Math.floor(pos.z + off.z));
    if (await colocarBloque(destino, mesa)) {
      if (G.currentGoal === 'COLOCAR_MESA') {
        G.currentGoal = null;
        G.currentStatusText = 'Libre';
      }
      return '¡Coloqué la mesa de crafteo! Ahora puedo fabricar herramientas. 🔨';
    }
  }
  if (G.currentGoal === 'COLOCAR_MESA') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  return 'No encontré un lugar plano para poner la mesa de crafteo.';
}

async function atacar(objetivo = 'hostil') {
  const bot = G.bot;
  const obj = (objetivo || 'hostil').toLowerCase();
  // ⚠️ NUNCA atacar a jugadores (y mucho menos al dueño). La IA a veces
  // interpreta "ataca" + un nombre de jugador como objetivo; eso sería
  // errático y peligroso. Si el objetivo es un jugador, se rechaza.
  const esJugador = obj.includes('jugador') ||
    (G.jugadorUsername && obj.includes(G.jugadorUsername.toLowerCase())) ||
    Object.keys(bot.players || {}).some((u) => u !== bot.username && obj === u.toLowerCase());
  if (esJugador) {
    return 'No voy a atacar a un jugador. ¿Quieres que ataque a alguna criatura? 🛡️';
  }
  let entidad = null;
  entidad = encontrarMob(obj);
  if (!entidad) {
    // Ayudar al jugador: decir qué criaturas sí ve cerca (traducidas al español)
    const cercanos = [];
    for (const e of Object.values(bot.entities)) {
      if (e.type === 'mob' && e !== bot.entity && e.position &&
          bot.entity.position.distanceTo(e.position) < 16) {
        const nombreEs = MOB_INVERSO[e.name] || e.name;
        const n = cercanos.find((c) => c.nombre === nombreEs);
        if (n) n.cantidad++;
        else cercanos.push({ nombre: nombreEs, cantidad: 1 });
      }
    }
    const lista = cercanos.slice(0, 6).map((c) => `${c.nombre}${c.cantidad > 1 ? ' x' + c.cantidad : ''}`).join(', ');
    return lista
      ? `No encuentro "${objetivo}". Lo que veo cerca: ${lista}. ¿A cuál ataco?`
      : `No encuentro "${objetivo}" y no veo criaturas cerca.`;
  }
  await combatirEntidad(entidad);
  return bot.entities[entidad.id] ? 'Perdí de vista al objetivo.' : '¡Objetivo eliminado! ⚔️';
}

async function proteger(username) {
  G.targetToProtect = username;
  G.currentGoal = 'PROTEGER';
  G.currentStatusText = `Protegiendo a ${username}`;
  await equiparEquipoCompleto();
  return '🛡️ Modo guardaespaldas activado. ¡Nadie te tocará mientras yo esté aquí!';
}

function coincideFiltro(item, filtro) {
  const n = item.name;
  const f = (filtro || 'todos').toLowerCase();
  if (['todos', 'todo', 'todo lo', 'todo lo que tengas', 'objetos'].includes(f)) return true;
  if (['comida', 'carne', 'food', 'alimento'].includes(f)) {
    const comestibles = [
      'porkchop', 'beef', 'chicken', 'mutton', 'rabbit', 'cod', 'salmon',
      'cooked_porkchop', 'cooked_beef', 'cooked_chicken', 'cooked_mutton', 'cooked_rabbit',
      'cooked_cod', 'cooked_salmon', 'bread', 'apple', 'baked_potato', 'carrot',
      'golden_carrot', 'sweet_berries', 'glow_berries', 'melon_slice', 'potato',
      'beetroot', 'cookie', 'pumpkin_pie', 'cake'
    ];
    return comestibles.some((x) => n.includes(x));
  }
  if (['madera', 'wood', 'troncos', 'tronco', 'tablones'].includes(f)) return n.endsWith('_log') || n.endsWith('_planks') || n === 'log';
  if (['piedra', 'stone', 'cobblestone', 'adoquin', 'adoquín'].includes(f)) {
    return n.includes('cobblestone') || n.includes('stone') || n.includes('deepslate') || n.includes('granite') || n.includes('diorite') || n.includes('andesite');
  }
  if (['minerales', 'menas', 'ore', 'mineral', 'materiales'].includes(f)) {
    return n.endsWith('_ore') || n.includes('raw_') || n.includes('iron') || n.includes('gold') ||
      n.includes('diamond') || n.includes('coal') || n.includes('copper') || n.includes('cobblestone') || n.includes('stone');
  }
  if (['herramientas', 'tools', 'armas'].includes(f)) {
    return n.includes('_pickaxe') || n.includes('_axe') || n.includes('_sword') ||
      n.includes('_shovel') || n.includes('_hoe');
  }
  return n.includes(f.replace(/\s+/g, '_'));
}

async function darItems(username, filtro = 'todos') {
  const bot = G.bot;
  const items = bot.inventory.items().filter((i) => coincideFiltro(i, filtro));
  if (!items.length) return filtro === 'todos' ? 'No tengo objetos para darte.' : `No tengo ${filtro} que darte.`;
  const entidad = bot.players[username]?.entity;
  if (entidad) {
    try { await bot.pathfinder.goto(new goals.GoalFollow(entidad, 2)); } catch (e) {}
  }
  let soltados = 0;
  for (const item of items) {
    if (G.detenido) break;
    try {
      await bot.tossStack(item);
      soltados++;
      await esperar(200);
    } catch (e) {}
  }
  return `¡Aquí tienes! Te solté ${soltados} objeto(s). 🎁`;
}

async function guardarUbicacion(nombre = 'casa') {
  const clave = memoria.guardarUbicacion(nombre, G.bot.entity.position);
  return `Guardé "${clave}" en mi memoria. Lo recordaré siempre. 🧠`;
}

async function irAUbicacion(nombre = 'casa') {
  const lugar = memoria.obtenerUbicacion(nombre);
  if (!lugar) return `No recuerdo ningún lugar llamado "${nombre}".`;
  G.currentGoal = 'IR_A_UBICACION';
  try {
    await G.bot.pathfinder.goto(new goals.GoalBlock(lugar.x, lugar.y, lugar.z));
  } catch (e) {}
  G.currentGoal = null;
  G.currentStatusText = 'Libre';
  return `¡Llegué a ${nombre}!`;
}

function reportarEstado() {
  const e = obtenerEstadoMundo(G);
  return `Estado: ❤️ ${e.salud}/20 | 🍗 ${e.hambre}/20 | ${e.deNoche ? '🌙 noche' : '☀️ día'} (hora ${e.hora}) | bioma: ${e.bioma} | ${e.clima} | hostiles cerca: ${e.hostiles}.`;
}

function reportarInventario() {
  return `Llevo encima: ${resumenInventario(G.bot)}.`;
}

function reportarAprendizaje() {
  const stats = memoria.obtenerStats();
  const lecciones = memoria.obtenerLecciones(3);
  const partes = Object.entries(stats).map(([t, s]) => `${t}: ${s.aciertos}✓ ${s.fallos}✗`);
  const resumen = partes.length ? partes.join(' | ') : 'todavía no he practicado lo suficiente';
  const ultimas = lecciones.length ? lecciones.map((l) => l.texto).join(' | ') : 'ninguna lección todavía';
  return `Lo que he aprendido: ${ultimas}. Mi experiencia: ${resumen}. 🧠`;
}

async function dormir() {
  const bot = G.bot;
  if (bot.isSleeping) return 'Ya estoy durmiendo. 😴';
  const t = bot.time.timeOfDay;
  if (t > 23458 || (t < 12542 && !bot.isRaining)) return 'Todavía es de día; no puedo dormir.';
  const cama = bot.findBlock({ matching: (b) => b.name.endsWith('bed'), maxDistance: 24 });
  if (!cama) return 'No veo una cama cerca para dormir.';
  try {
    await bot.pathfinder.goto(new goals.GoalNear(cama.position.x, cama.position.y, cama.position.z, 2));
    await bot.sleep(cama);
    return '¡Buenas noches! 😴';
  } catch (e) {
    return 'No pude dormir (¿hay monstruos cerca?).';
  }
}

// ---- CONSTRUCCIÓN DE REFUGIO ----------------------------------------------

// Reúne material de construcción (piedra > tablones > tierra).
async function asegurarMaterial(necesario) {
  const bot = G.bot;
  const candidatos = [
    'cobblestone', 'stone', 'cobbled_deepslate', 'deepslate',
    'oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks',
    'acacia_planks', 'dark_oak_planks', 'mangrove_planks', 'cherry_planks', 'dirt'
  ];
  let material = bot.inventory.items().filter((i) => candidatos.includes(i.name)).sort((a, b) => b.count - a.count)[0];
  let disponible = material ? material.count : 0;
  if (disponible >= necesario) return material;

  // 1) Minar piedra
  const hayPiedra = bot.findBlock({ matching: mcData().blocksByName.stone?.id, maxDistance: 48 });
  if (hayPiedra) {
    decir('Consiguiendo piedra para construir... ⛏️');
    await picarPiedra(necesario - disponible);
    const cobble = bot.inventory.items().filter((i) => i.name === 'cobblestone').sort((a, b) => b.count - a.count)[0];
    if (cobble && cobble.count >= necesario) return cobble;
    disponible = (cobble?.count || 0) + disponible;
  }

  // 2) Fabricar tablones
  const tablones = bot.inventory.items().filter((i) => i.name.endsWith('_planks')).sort((a, b) => b.count - a.count)[0];
  if (tablones && tablones.count >= necesario) return tablones;
  const tronco = bot.inventory.items().find((i) => i.name.endsWith('_log'));
  if (tronco) {
    decir('Fabricando tablones de madera... 🪵');
    const planksItem = mcData().itemsByName[tronco.name.replace('_log', '_planks')];
    if (planksItem) {
      const receta = bot.recipesFor(planksItem.id, null, 1, null)[0];
      if (receta) {
        const veces = Math.min(Math.ceil((necesario - disponible) / 4), tronco.count);
        try { await bot.craft(receta, Math.max(1, veces), null); } catch (e) {}
      }
    }
    const tablones2 = bot.inventory.items().filter((i) => i.name.endsWith('_planks')).sort((a, b) => b.count - a.count)[0];
    if (tablones2 && tablones2.count >= necesario) return tablones2;
    disponible = (tablones2?.count || 0) + disponible;
  }

  // 3) Tierra como último recurso
  const tierraBloque = bot.findBlock({ matching: mcData().blocksByName.dirt?.id, maxDistance: 24 });
  if (tierraBloque) {
    decir('Usaré tierra... ¡mejor que nada!');
    await picarBloques('dirt', necesario - disponible, 'CONSTRUIR');
    const tierra = bot.inventory.items().filter((i) => i.name === 'dirt').sort((a, b) => b.count - a.count)[0];
    if (tierra && tierra.count >= necesario) return tierra;
  }

  // Devolver lo mejor que haya (o nada si es muy poco)
  const mejor = bot.inventory.items().filter((i) => candidatos.includes(i.name)).sort((a, b) => b.count - a.count)[0];
  return mejor && mejor.count >= 16 ? mejor : null;
}

async function construirRefugio() {
  const bot = G.bot;
  const pos = bot.entity.position;
  const base = new Vec3(Math.floor(pos.x) + 4, Math.floor(pos.y) - 1, Math.floor(pos.z) + 4);
  const DIM = 4;
  const ALTO_MAX = 3;
  const totalNecesario = DIM * DIM + (DIM * 4 - 4) * ALTO_MAX - 4 + DIM * DIM; // piso + paredes(sin puerta) + techo

  G.currentGoal = 'CONSTRUIR';
  G.currentStatusText = 'Consiguiendo material...';
  const material = await asegurarMaterial(totalNecesario);
  if (!material) {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
    return 'No conseguí material suficiente para construir. 😔';
  }

  decir('¡Manos a la obra! 🏗️ Construyendo refugio...');
  G.currentGoal = 'CONSTRUIR';
  G.currentStatusText = 'Construyendo refugio';
  const disponibles = material.count;
  let usados = 0;

  const colocar = async (dx, dy, dz) => {
    if (G.detenido || G.currentGoal !== 'CONSTRUIR' || usados >= disponibles) return false;
    const ok = await colocarBloque(base.offset(dx, dy, dz), material);
    if (ok) usados++;
    await esperar(90);
    return ok;
  };

  // Piso
  for (let dx = 0; dx < DIM; dx++) {
    for (let dz = 0; dz < DIM; dz++) await colocar(dx, 0, dz);
  }

  // Paredes con puerta de 2 bloques en el lado sur (dz = DIM-1)
  let alto = 0;
  for (let dy = 1; dy <= ALTO_MAX; dy++) {
    let nivelCompleto = true;
    for (let dx = 0; dx < DIM; dx++) {
      for (let dz = 0; dz < DIM; dz++) {
        const borde = dx === 0 || dz === 0 || dx === DIM - 1 || dz === DIM - 1;
        if (!borde) continue;
        if (dz === DIM - 1 && dy <= 2 && (dx === 1 || dx === 2)) continue; // puerta
        const ok = await colocar(dx, dy, dz);
        if (!ok) nivelCompleto = false;
      }
    }
    if (!nivelCompleto) break;
    alto = dy;
  }

  // Techo
  for (let dx = 0; dx < DIM; dx++) {
    for (let dz = 0; dz < DIM; dz++) await colocar(dx, alto + 1, dz);
  }

  if (G.currentGoal === 'CONSTRUIR') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
  }
  memoria.guardarUbicacion('casa', base.offset(2, 1, 2));
  return '¡Refugio construido! 🏠 Lo guardé como "casa" en mi memoria.';
}

// ---------------------------------------------------------------------------
// KAEL 2.0: NUEVAS ACCIONES DE FUNDICIÓN, COCINA Y DORMIR
// ---------------------------------------------------------------------------

async function fundirMinerales(objetivo = 'iron') {
  const bot = G.bot;
  const mineralCrudo = bot.inventory.items().find((i) => i.name.includes('raw_') || i.name.includes('iron_ore') || i.name.includes('gold_ore'));
  if (!mineralCrudo) return 'No tengo minerales crudos (hierro o oro) para fundir.';
  const combustible = bot.inventory.items().find((i) => i.name === 'coal' || i.name === 'charcoal' || i.name.endsWith('_planks') || i.name.endsWith('_log'));
  if (!combustible) return 'No tengo combustible (carbón o madera) para usar en el horno.';
  
  let horno = bot.findBlock({ matching: (b) => b.name === 'furnace', maxDistance: 8 });
  if (!horno) {
    const piedra = bot.inventory.items().find((i) => i.name === 'cobblestone');
    if (!piedra || piedra.count < 8) return 'Necesito 8 bloques de adoquín (cobblestone) para fabricar un horno.';
    const rHorno = bot.recipesFor(mcData().blocksByName.furnace.id, null, 1, null)[0];
    if (rHorno) {
      try { await bot.craft(rHorno, 1, null); } catch (e) {}
      await colocarBloque(bot.entity.position.offset(1, 0, 0), bot.inventory.items().find((i) => i.name === 'furnace'));
      horno = bot.findBlock({ matching: (b) => b.name === 'furnace', maxDistance: 8 });
    }
  }
  if (!horno) return 'No pude colocar o encontrar un horno cerca.';
  try {
    await bot.pathfinder.goto(new goals.GoalBlock(horno.position.x, horno.position.y, horno.position.z));
    const furnace = await bot.openFurnace(horno);
    await furnace.putInput(mineralCrudo.type, null, Math.min(mineralCrudo.count, 8));
    await furnace.putFuel(combustible.type, null, Math.min(combustible.count, 4));
    decir('🔥 Fundiendo minerales en el horno...');
    await esperar(8000);
    await furnace.takeOutput();
    furnace.close();
    return '¡Fundición completada! Lingotes listos en mi inventario. 🧱';
  } catch (e) {
    return 'Ocurrió un problema durante la fundición en el horno.';
  }
}

async function cocinarComida() {
  const bot = G.bot;
  const carneCruda = bot.inventory.items().find((i) => ['porkchop', 'beef', 'chicken', 'mutton', 'rabbit', 'cod', 'salmon', 'potato'].includes(i.name));
  if (!carneCruda) return 'No tengo carne cruda o papas para cocinar.';
  const combustible = bot.inventory.items().find((i) => i.name === 'coal' || i.name === 'charcoal' || i.name.endsWith('_planks') || i.name.endsWith('_log'));
  if (!combustible) return 'No tengo carbón o madera para usar como combustible.';
  
  let horno = bot.findBlock({ matching: (b) => b.name === 'furnace', maxDistance: 8 });
  if (!horno) {
    const piedra = bot.inventory.items().find((i) => i.name === 'cobblestone');
    if (!piedra || piedra.count < 8) return 'Necesito 8 de adoquín para fabricar un horno de cocina.';
    const rHorno = bot.recipesFor(mcData().blocksByName.furnace.id, null, 1, null)[0];
    if (rHorno) {
      try { await bot.craft(rHorno, 1, null); } catch (e) {}
      await colocarBloque(bot.entity.position.offset(1, 0, 0), bot.inventory.items().find((i) => i.name === 'furnace'));
      horno = bot.findBlock({ matching: (b) => b.name === 'furnace', maxDistance: 8 });
    }
  }
  if (!horno) return 'No encontré un horno cerca para cocinar.';
  try {
    await bot.pathfinder.goto(new goals.GoalBlock(horno.position.x, horno.position.y, horno.position.z));
    const furnace = await bot.openFurnace(horno);
    await furnace.putInput(carneCruda.type, null, Math.min(carneCruda.count, 8));
    await furnace.putFuel(combustible.type, null, Math.min(combustible.count, 4));
    decir('🍖 Cocinando alimento en el horno...');
    await esperar(8000);
    await furnace.takeOutput();
    furnace.close();
    return '¡Comida cocinada lista! 🍳 Saludable y nutritiva.';
  } catch (e) {
    return 'Ocurrió un problema al intentar cocinar.';
  }
}

async function fabricarCamaYDormir() {
  const bot = G.bot;
  let camaInv = bot.inventory.items().find((i) => i.name.endsWith('_bed'));
  if (!camaInv) {
    const lana = bot.inventory.items().filter((i) => i.name.endsWith('_wool')).reduce((s, i) => s + i.count, 0);
    if (lana < 3) {
      decir('Buscando ovejas para conseguir lana para la cama... 🐑');
      await cazar('sheep', 3);
      camaInv = bot.inventory.items().find((i) => i.name.endsWith('_bed'));
    }
  }
  return await dormir();
}

// ---------------------------------------------------------------------------
// MAPA DE ACCIONES (IDs que usa la IA)
// ---------------------------------------------------------------------------

const MAPA_ACCIONES = {
  'SEGUIR_JUGADOR': (paso, username) => seguirJugador(username),
  'IR_A_JUGADOR': (paso, username) => irAJugador(username),
  'IR_A_AGUA': () => irAAgua(),
  'MOVERSE_A': (paso) => moverseA(paso.objetivo || paso.destino),
  'EXPLORAR': () => explorar(),
  'DETENERSE': () => detenerConMensaje(),
  'PICAR_MADERA': (paso) => picarMadera(paso.cantidad || 1),
  'PICAR_PIEDRA': (paso) => picarPiedra(paso.cantidad || 1),
  'MINAR': (paso) => minarMena(paso.objetivo || 'iron', paso.cantidad || 1),
  'CAZAR': (paso) => cazar(paso.objetivo || 'animal', paso.cantidad || 1),
  'PESCAR': () => pescar(),
  'RECOLECTAR_CULTIVOS': () => recolectarCultivos(),
  'PLANTAR': () => plantar(),
  'RECOGER_ITEMS': (paso) => recogerItems(paso.cantidad || 10),
  'REMOVER_BLOQUE': (paso) => removerBloque(paso.objetivo || 'mesa'),
  'EQUIPAR_MEJOR': () => equiparEquipoCompleto(),
  'FABRICAR': (paso) => fabricar(paso.objetivo || paso.item || 'antorcha', paso.cantidad || 1),
  'COLOCAR_MESA': () => colocarMesaDeCrafteo(),
  'ATACAR': (paso) => atacar(paso.objetivo || 'hostil'),
  'PROTEGER_JUGADOR': (paso, username) => proteger(username),
  'DAR_ITEMS': (paso, username) => darItems(username, paso.objetivo || 'todos'),
  'GUARDAR_UBICACION': (paso) => guardarUbicacion(paso.objetivo || 'casa'),
  'IR_A_UBICACION': (paso) => irAUbicacion(paso.objetivo || 'casa'),
  'REPORTAR_ESTADO': () => reportarEstado(),
  'REPORTAR_INVENTARIO': () => reportarInventario(),
  'REPORTAR_APRENDIZAJE': () => reportarAprendizaje(),
  'DORMIR': () => dormir(),
  'FUNDIR_MINERALES': (paso) => fundirMinerales(paso.objetivo || 'iron'),
  'COCINAR_COMIDA': () => cocinarComida(),
  'FABRICAR_CAMA_Y_DORMIR': () => fabricarCamaYDormir(),
  'CRAFT_EQUIPO_COMPLETO': () => equiparEquipoCompleto(),
  'CULTIVAR_HUERTO': () => recolectarCultivos(),
  'CONSTRUIR_REFUGIO': () => construirRefugio(),
  'COLOCAR_ANTORCHA': (paso) => colocarAntorchas(paso.cantidad || 6),
  'NINGUNA': () => null
};

// ---------------------------------------------------------------------------
// NORMALIZACIÓN DE TIPOS DE ACCIÓN
// La IA (Qwen) a veces devuelve el tipo con minúsculas, guiones o frases en
// español ("picar madera", "minar hierro", "cazar un cerdo"). Sin esta
// normalización, esas órdenes se rechazaban como "no sé ejecutar X", lo que
// hacía que el bot pareciera errático. Aquí se traducen a los IDs del catálogo.
// ---------------------------------------------------------------------------

const SINONIMOS_ACCION = {
  picarmadera: 'PICAR_MADERA', picararbol: 'PICAR_MADERA', picararboles: 'PICAR_MADERA',
  talar: 'PICAR_MADERA', cortarmadera: 'PICAR_MADERA', conseguirleña: 'PICAR_MADERA',
  picarpiedra: 'PICAR_PIEDRA', picar: 'PICAR_PIEDRA', piedra: 'PICAR_PIEDRA', picartierra: 'PICAR_PIEDRA', tierra: 'PICAR_PIEDRA',
  minar: 'MINAR', minamena: 'MINAR', mena: 'MINAR', minas: 'MINAR', mine: 'MINAR', excavar: 'MINAR', cavar: 'MINAR',
  cazaanimal: 'CAZAR', cazaranimal: 'CAZAR', cazarpresa: 'CAZAR',
  pescar: 'PESCAR', pesca: 'PESCAR',
  seguir: 'SEGUIR_JUGADOR', seguirjugador: 'SEGUIR_JUGADOR', sigueme: 'SEGUIR_JUGADOR', venir: 'SEGUIR_JUGADOR', ven: 'SEGUIR_JUGADOR',
  irjugador: 'IR_A_JUGADOR', ir: 'IR_A_JUGADOR', acercate: 'IR_A_JUGADOR', acercarse: 'IR_A_JUGADOR', iraljugador: 'IR_A_JUGADOR',
  iragua: 'IR_A_AGUA', iralagua: 'IR_A_AGUA', vealagua: 'IR_A_AGUA', metetealagua: 'IR_A_AGUA', agua: 'IR_A_AGUA', playa: 'IR_A_AGUA', mar: 'IR_A_AGUA', rio: 'IR_A_AGUA',
  proteger: 'PROTEGER_JUGADOR', protegerjugador: 'PROTEGER_JUGADOR', guardaespaldas: 'PROTEGER_JUGADOR',
  atacar: 'ATACAR', ataque: 'ATACAR', atacamob: 'ATACAR', pelear: 'ATACAR', matar: 'ATACAR', eliminar: 'ATACAR', golpear: 'ATACAR',
  fabricar: 'FABRICAR', fabrica: 'FABRICAR', craftear: 'FABRICAR', craft: 'FABRICAR', crear: 'FABRICAR', crearobjeto: 'FABRICAR',
  colocarmesa: 'COLOCAR_MESA', colocarmesadecrafteo: 'COLOCAR_MESA', colocar: 'COLOCAR_MESA',
  equipar: 'EQUIPAR_MEJOR', equiparme: 'EQUIPAR_MEJOR', equiparmejor: 'EQUIPAR_MEJOR', equipararmadura: 'EQUIPAR_MEJOR',
  dar: 'DAR_ITEMS', daritems: 'DAR_ITEMS', entregar: 'DAR_ITEMS', entregaitems: 'DAR_ITEMS', soltar: 'DAR_ITEMS', soltaritems: 'DAR_ITEMS', tiraritems: 'DAR_ITEMS',
  guardarubicacion: 'GUARDAR_UBICACION', guardar: 'GUARDAR_UBICACION', recordar: 'GUARDAR_UBICACION', memorizar: 'GUARDAR_UBICACION',
  irubicacion: 'IR_A_UBICACION', iralugar: 'IR_A_UBICACION', volveralugar: 'IR_A_UBICACION', iralcasa: 'IR_A_UBICACION',
  explorar: 'EXPLORAR', explorarmapa: 'EXPLORAR',
  dormir: 'DORMIR', dormirse: 'DORMIR', fabricarcama: 'FABRICAR_CAMA_Y_DORMIR', camaydormir: 'FABRICAR_CAMA_Y_DORMIR',
  fundir: 'FUNDIR_MINERALES', fundirhierro: 'FUNDIR_MINERALES', derretir: 'FUNDIR_MINERALES', usarhorno: 'FUNDIR_MINERALES',
  cocinar: 'COCINAR_COMIDA', cocinarcarne: 'COCINAR_COMIDA', cocinarcomida: 'COCINAR_COMIDA', asar: 'COCINAR_COMIDA', asarcarne: 'COCINAR_COMIDA',
  equipototal: 'CRAFT_EQUIPO_COMPLETO', craftearequipo: 'CRAFT_EQUIPO_COMPLETO', armaduracompleta: 'CRAFT_EQUIPO_COMPLETO',
  huerto: 'CULTIVAR_HUERTO', sembrarhuerto: 'CULTIVAR_HUERTO',
  construir: 'CONSTRUIR_REFUGIO', construirrefugio: 'CONSTRUIR_REFUGIO', construircasa: 'CONSTRUIR_REFUGIO', construirunacasa: 'CONSTRUIR_REFUGIO', hacerrefugio: 'CONSTRUIR_REFUGIO',
  colocartorcha: 'COLOCAR_ANTORCHA', colocartorchas: 'COLOCAR_ANTORCHA', iluminar: 'COLOCAR_ANTORCHA', ponerantorcha: 'COLOCAR_ANTORCHA',
  reportarestado: 'REPORTAR_ESTADO', reportarinventario: 'REPORTAR_INVENTARIO', reportaraprendizaje: 'REPORTAR_APRENDIZAJE',
  plantarcultivos: 'PLANTAR', plantar: 'PLANTAR', sembrar: 'PLANTAR',
  recolectar: 'RECOLECTAR_CULTIVOS', recolectarcultivos: 'RECOLECTAR_CULTIVOS', cosechar: 'RECOLECTAR_CULTIVOS',
  recoger: 'RECOGER_ITEMS', recogeritems: 'RECOGER_ITEMS', recogerobjetos: 'RECOGER_ITEMS', recogercosas: 'RECOGER_ITEMS', levantar: 'RECOGER_ITEMS',
  quitar: 'REMOVER_BLOQUE', quitarbloque: 'REMOVER_BLOQUE', remover: 'REMOVER_BLOQUE', romper: 'REMOVER_BLOQUE', quitarmesa: 'REMOVER_BLOQUE', rompermesa: 'REMOVER_BLOQUE', retirar: 'REMOVER_BLOQUE', destruir: 'REMOVER_BLOQUE',
  moverse: 'MOVERSE_A', moversea: 'MOVERSE_A', ircoordenadas: 'MOVERSE_A',
  detener: 'DETENERSE', detenerse: 'DETENERSE', parar: 'DETENERSE', parate: 'DETENERSE',
  ninguna: 'NINGUNA', nada: 'NINGUNA'
};

// Convierte lo que la IA puso en "tipo" a un ID válido del catálogo (o null).
// Orden de prioridad: 1) ID exacto, 2) ID normalizado, 3) sinónimo exacto,
// 4) frases con verbo/sustantivo clave (lo más fiable), y 5) último recurso:
// si la frase contiene un sinónimo. La detección por frases va ANTES del
// "contains" para evitar falsos positivos tipo "seguir al jugador" → "ir".
function normalizarTipoAccion(tipo) {
  if (!tipo) return null;
  const t = String(tipo).trim();
  // 1) Ya es un ID válido ("PICAR_MADERA")
  if (MAPA_ACCIONES[t]) return t;
  // 2) Normalizado a mayúsculas/solo [A-Z0-9_] ("picar_madera" → "PICAR_MADERA")
  const limpio = t.toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (MAPA_ACCIONES[limpio]) return limpio;
  // 3) Sinónimo exacto sin espacios/símbolos ("picarmadera")
  const clave = t.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (SINONIMOS_ACCION[clave]) return SINONIMOS_ACCION[clave];
  // 4) Frase con verbo/sustantivo clave (orden importa: específico primero).
  // Helper: (^|\s)palabra\w* → matchea la palabra al inicio o tras un espacio
  // y tolera plurales/sufijos ("antorcha", "antorchas", "minar", "mineral") y
  // acentos, sin falsos positivos tipo "guardar" no siendo "dar".
  const f = t.toLowerCase();
  const q = (palabras) => new RegExp('(^|\\s)(' + palabras.join('|') + ')\\w*').test(f);
  if (q(['madera', 'arbol', 'árbol', 'tronco', 'talar', 'leña'])) return 'PICAR_MADERA';
  if (q(['piedra', 'adoquin', 'cobblestone'])) return 'PICAR_PIEDRA';
  if (q(['hierro', 'diamante', 'oro', 'carbon', 'carbón', 'cobre', 'redstone', 'lapis', 'esmeralda', 'mena', 'mineral', 'excavar', 'cavar', 'mina'])) return 'MINAR';
  // CAZAR SOLO para animales de granja. Sin "caza/cazar/animal" genéricos:
  // así "cazar al zombie/creeper" cae en ATACAR (abajo), no en CAZAR, que
  // solo sabe cazar animales de granja (pig/cow/sheep/chicken/rabbit).
  if (q(['cerdo', 'vaca', 'oveja', 'pollo', 'conejo', 'carne'])) return 'CAZAR';
  // Mobs hostiles en la frase → ATACAR ("cazar al zombie", "caza un creeper")
  if (q(['zombie', 'zombi', 'creeper', 'esqueleto', 'arana', 'araña', 'enderman', 'bruja', 'fantasma', 'slime', 'hostil', 'monstruo', 'enemigo', 'piglin', 'ahogado', 'blaze', 'ghast'])) return 'ATACAR';
  if (q(['pesca', 'pescado', 'pez'])) return 'PESCAR';
  if (q(['dormir', 'cama'])) return 'DORMIR';
  if (q(['proteger', 'protege', 'protégeme', 'guardaespaldas'])) return 'PROTEGER_JUGADOR';
  if (q(['atacar', 'ataque', 'ataca', 'matar', 'eliminar', 'pelear', 'golpear'])) return 'ATACAR';
  if (q(['guarda', 'guardar', 'recuerda', 'memoriza', 'ubicacion'])) return 'GUARDAR_UBICACION';
  // "seguir al jugador" → seguir; "ir al jugador" → ir a jugador
  if (q(['seguir', 'sigueme', 'venir', 'ven'])) return 'SEGUIR_JUGADOR';
  if (q(['jugador']) && q(['ir', 'venir', 'acercar'])) return 'IR_A_JUGADOR';
  if (q(['ir a', 'ir al', 've a', 'vuelve a', 'regresa a', 'llevame', 'llévame'])) return 'IR_A_UBICACION';
  // IMPORTANTE: "quitar/romper" debe detectarse ANTES que "mesa de crafteo" →
  // COLOCAR_MESA, o "quita la mesa de crafteo" caería en COLOCAR_MESA en vez
  // de REMOVER_BLOQUE (bug real del log).
  if (q(['quitar', 'quita', 'remover', 'retirar', 'romper', 'rompe', 'destruir', 'destruye'])) return 'REMOVER_BLOQUE';
  if (q(['recoger', 'recoge', 'levantar', 'recogida', 'recoge los items', 'recoge las cosas'])) return 'RECOGER_ITEMS';
  // IMPORTANTE: "mesa de crafteo" debe detectarse como COLOCAR_MESA ANTES de
  // "fabricar", o "colocar la mesa de crafteo" caería en FABRICAR por la
  // subcadena "craft" dentro de "crafteo".
  if (q(['mesa de crafteo', 'colocar mesa', 'poner mesa', 'colocarmesa'])) return 'COLOCAR_MESA';
  if (q(['estado', 'salud', 'vida'])) return 'REPORTAR_ESTADO';
  if (q(['aprendizaje', 'aprender'])) return 'REPORTAR_APRENDIZAJE';
  if (q(['antorcha', 'iluminar', 'luz'])) return 'COLOCAR_ANTORCHA';
  if (q(['dar', 'entregar', 'soltar', 'tirar'])) return 'DAR_ITEMS';
  if (q(['detener', 'parar', 'stop'])) return 'DETENERSE';
  if (q(['moverse', 'moverme', 'coordenadas'])) return 'MOVERSE_A';
  // 5) Último recurso: la frase contiene un sinónimo COMPUESTO (≥6 letras,
  //     ej. "cazarpresa", "colocarmesadecrafteo"). Los genéricos cortos
  //     ("cazar", "dar", "ir", "ven") NO deben matchear por subcadena o
  //     "cazaralzombie" y "guardar" darían falsos positivos (CAZAR/DAR_ITEMS).
  const clavesOrdenadas = Object.keys(SINONIMOS_ACCION).filter((k) => k.length >= 6).sort((a, b) => b.length - a.length);
  for (const k of clavesOrdenadas) {
    if (clave.includes(k)) return SINONIMOS_ACCION[k];
  }
  return null;
}

module.exports = {
  init,
  setDecir,
  detener,
  traducirItem,
  traducirMob,
  MAPA_ACCIONES,
  normalizarTipoAccion,
  combatirEntidad,
  equiparMejorArma,
  equiparMejorArmadura
};
