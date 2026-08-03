// 👀 Percepción: le da a la IA una "foto" del mundo que Kael ve.
const { resumenInventario, esDeNoche } = require('./utils');

// Conjuntos de bloques que interesan para el contexto
const BLOQUES_ARBOL = ['_log', '_stem', 'log'];
const BLOQUES_PIEDRA = ['stone', 'cobblestone', 'deepslate', 'granite', 'diorite', 'andesite', 'tuff'];
const BLOQUES_MENA = ['_ore'];

function obtenerEstadoMundo(G) {
  const bot = G.bot;
  const mcData = require('minecraft-data')(bot.version);
  const pos = bot.entity.position;
  const hostiles = [];
  const pasivos = [];
  const jugadores = [];

  for (const e of Object.values(bot.entities)) {
    if (!e.position || e === bot.entity) continue;
    const dist = Math.round(pos.distanceTo(e.position));
    if (e.type === 'player') {
      jugadores.push(`${e.username}@${dist}m`);
      continue;
    }
    if (e.type !== 'mob' || dist > 32) continue;
    if (e.kind === 'Hostile') hostiles.push(`${e.name}@${dist}m`);
    else pasivos.push(`${e.name}@${dist}m`);
  }

  const biomaId = bot.entity.biome;
  const bioma = biomaId != null && mcData.biomes[biomaId] ? mcData.biomes[biomaId].name : 'desconocido';

  // ---- INVENTARIO ANALIZADO (para que la IA sepa con qué cuenta) ----
  const items = bot.inventory.items();
  const tiene = (pred) => items.some(pred);
  const comida = [
    'porkchop', 'beef', 'chicken', 'mutton', 'rabbit', 'cod', 'salmon',
    'cooked_porkchop', 'cooked_beef', 'cooked_chicken', 'cooked_mutton',
    'cooked_cod', 'cooked_salmon', 'bread', 'apple', 'baked_potato',
    'carrot', 'golden_carrot', 'sweet_berries', 'melon_slice', 'potato'
  ];
  const herramientas = items.filter((i) => /_(pickaxe|axe|shovel|hoe|sword)$/.test(i.name));
  const mejorHerramienta = herramientas.length
    ? herramientas.map((i) => i.name).sort().pop() // aproximación simple
    : null;

  // ---- ENTORNO CERCANO (bloques a menos de 24m) ----
  const cuentaBloques = (filtros) => {
    try {
      const bloques = bot.findBlocks({ matching: (b) => filtros.some((f) => b.name.includes(f)), maxDistance: 24, count: 8 });
      return bloques.length;
    } catch (e) {
      return 0;
    }
  };
  const arbolesCerca = cuentaBloques(BLOQUES_ARBOL);
  const piedraCerca = cuentaBloques(BLOQUES_PIEDRA);
  const menasCerca = cuentaBloques(BLOQUES_MENA);
  const aguaCerca = cuentaBloques(['water']);
  let camaCerca = false;
  try {
    camaCerca = !!bot.findBlock({ matching: (b) => b.name.endsWith('bed'), maxDistance: 24 });
  } catch (e) {}

  // Hora y fase del día
  const t = bot.time.timeOfDay;
  const deNoche = esDeNoche(bot);
  // ticks que faltan para la noche (o para el día) para que la IA pueda prever
  let ticksParaNoche = null;
  if (!deNoche && t < 13000) ticksParaNoche = 13000 - t;
  const dimension = bot.game && bot.game.dimension ? String(bot.game.dimension).replace(/^minecraft:/, '') : 'overworld';

  return {
    salud: Math.round(bot.health),
    hambre: Math.round(bot.food),
    saturacion: Math.round(bot.saturation || 0),
    posicion: `X:${Math.floor(pos.x)} Y:${Math.floor(pos.y)} Z:${Math.floor(pos.z)}`,
    deNoche,
    hora: Math.floor(t),
    ticksParaNoche, // cuánto falta para que oscurezca (null si ya es de noche)
    dimension,
    clima: bot.isRaining ? 'lluvia' : 'despejado',
    bioma,
    hostiles: hostiles.slice(0, 6).join(', ') || 'ninguno',
    animales: pasivos.slice(0, 6).join(', ') || 'ninguno',
    jugadores: jugadores.slice(0, 4).join(', ') || 'ninguno',
    equipado: bot.heldItem ? bot.heldItem.displayName || bot.heldItem.name : 'nada',
    inventario: resumenInventario(bot),
    // Análisis extra: lo que la IA necesita saber de un vistazo
    tieneComida: tiene((i) => comida.some((n) => i.name.includes(n))),
    tieneHerramientas: herramientas.length > 0,
    mejorHerramienta,
    tieneArmadura: items.some((i) => /_(helmet|chestplate|leggings|boots)$/.test(i.name)),
    tieneCama: camaCerca,
    arbolesCerca,
    piedraCerca,
    menasCerca,
    aguaCerca,
    ocupacion: G.currentStatusText || 'Libre'
  };
}

module.exports = { obtenerEstadoMundo };
