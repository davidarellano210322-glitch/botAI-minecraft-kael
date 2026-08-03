// ============================================================================
// 🧠 KAEL — Bot de Minecraft con conciencia conversacional
// MODO HÍBRIDO (recomendado): las órdenes directas se ejecutan AL INSTANTE
// con reflejos, y la IA solo se usa para conversación y órdenes complejas.
// Si config.CEREBRO_FIRST = true, todas las órdenes pasan primero por la IA.
// ============================================================================
const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const config = require('./config');
const memoria = require('./src/memory');
const acciones = require('./src/actions');
const cerebro = require('./src/brain');
const aprendizaje = require('./src/learning');
const voz = require('./src/voice');
const logger = require('./src/logger');
const { obtenerEstadoMundo } = require('./src/perception');
const { esDeNoche } = require('./src/utils');

logger.info('SISTEMA', `Iniciando ${config.BOT_NAME} (modo ${config.CEREBRO_FIRST === true ? 'CEREBRO-FIRST' : 'HÍBRIDO'}, log nivel ${logger.getNivel()})`);
logger.info('SISTEMA', `IA remota: ${config.KAGGLE_URL} (modelo ${config.MODEL_NAME})`);
logger.info('SISTEMA', `Los logs se guardan en: ${logger.DIR_LOG}`);

console.log("================================================================");
console.log("🧠 KAEL — IA CONVERSACIONAL (MODO HÍBRIDO) 🧠");
console.log("================================================================");

let bot = null;

// Estado compartido entre módulos
const G = {
  bot: null,
  currentGoal: null,
  currentStatusText: 'Libre',
  detenido: false,
  targetToProtect: null,
  jugadorUsername: null, // dueño del bot: se detecta al entrar al mundo
  defaultMovements: null,
  ultimaAccion: null // para el aprendizaje por feedback: qué hizo Kael antes de que el jugador hable
};
acciones.init(G);
acciones.setDecir((texto) => decir(texto));
memoria.nombreBot = config.BOT_NAME;

// Goals persistentes: no se resetean al terminar una secuencia
const GOALS_PERSISTENTES = ['SEGUIR_JUGADOR', 'PROTEGER', 'EXPLORAR'];

// Cooldown: si la IA falla, no volver a llamarla durante 20s (respuesta rápida)
const COOLDOWN_CEREBRO = 20000;
let ultimoErrorCerebro = 0;
let avisoCerebroDado = false;
let ultimoAvisoSimplex = 0;

// Cola de mensajes: se procesan en orden para no perder nada mientras la IA piensa
let colaMensajes = [];
let procesando = false;

// Token de secuencia: identifica qué invocación de ejecutarSecuencia es la "dueña"
let tokenSecuencia = 0;

// Reconexión automática
let reconexionIntentos = 0;
let apagado = false;
let intervalos = [];

// Mensaje de chat + registro en memoria + (opcional) voz en alto
function decir(texto) {
  if (!texto) return;
  try { bot.chat(String(texto).slice(0, 250)); } catch (e) {}
  memoria.recordarMensaje('bot', texto);
  voz.hablar(texto);
}

// ---------------------------------------------------------------------------
// CREACIÓN Y RECONEXIÓN DEL BOT
// ---------------------------------------------------------------------------

function conectar() {
  if (apagado) return;
  bot = mineflayer.createBot({
    host: config.HOST,
    port: config.PUERTO_LAN,
    username: config.BOT_NAME
  });
  G.bot = bot;
  bot.loadPlugin(pathfinder);

  bot.on('spawn', () => {
    logger.info('SISTEMA', `¡${bot.username} ENTRÓ AL MUNDO!`);
    const p = bot.entity.position;
    logger.info('SISTEMA', `Posición: X:${p.x.toFixed(1)} Y:${p.y.toFixed(1)} Z:${p.z.toFixed(1)}`);
    reconexionIntentos = 0;

    // Detectar al dueño (el primer jugador humano que no sea el bot)
    const dueño = Object.keys(bot.players || {}).find((u) => u !== bot.username);
    if (dueño) {
      G.jugadorUsername = dueño;
      logger.info('SISTEMA', `Dueño detectado: ${dueño}`);
    }

    const mcData = require('minecraft-data')(bot.version);
    G.defaultMovements = new Movements(bot, mcData);
    bot.pathfinder.setMovements(G.defaultMovements);

    decir(`¡Hola! Soy ${bot.username}. Háblame como quieras: te entiendo, te sigo, te protejo y recuerdo todo lo que me pidas. 🧠✨`);

    // Diagnóstico de conexión con el cerebro (no bloquea el arranque)
    cerebro.verificarCerebro().then((ok) => {
      if (!ok) logger.info('SISTEMA', 'Kael seguirá funcionando con reflejos básicos hasta que el cerebro responda.');
    });

    if (!G.intervalosIniciados) {
      G.intervalosIniciados = true;
      programarIntervalos();
    }
    ultimaPractica = Date.now();
    ultimoMensajeJugador = Date.now();
    console.log('🧠 [APRENDIZAJE] Kael aprende de cada acción, de tus regaños y practica para mejorar.');

    // Voz: si está habilitada, empezar a escuchar
    if (config.VOZ && config.VOZ.habilitada && config.VOZ.stt) {
      const jugador = Object.keys(bot.players).find((u) => u !== bot.username) || 'Jugador';
      voz.iniciarEscucha((frase) => {
        console.log(`🎙️ [VOZ] Dijiste: "${frase}"`);
        recibirMensaje(jugador, frase);
      });
    }
  });

  bot.on('playerJoined', (player) => {
    if (player.username !== bot.username) {
      memoria.recordarJugador(player.username, null);
    }
  });

  bot.on('error', (err) => logger.error('MINEFLAYER', err && err.message ? err.message : String(err)));

  bot.on('kicked', (reason) => {
    logger.info('SISTEMA', `El bot fue expulsado: ${reason}`);
  });

  bot.on('end', () => {
    limpiarIntervalos();
    memoria.guardar();
    logger.info('SISTEMA', 'Bot desconectado. Memoria guardada.');
    if (config.RECONECTAR !== false && !apagado && reconexionIntentos < (config.INTENTOS_RECONEXION || 10)) {
      reconexionIntentos++;
      const espera = Math.min(30000, 5000 * reconexionIntentos);
      logger.info('SISTEMA', `Reconectando en ${espera / 1000}s (intento ${reconexionIntentos})...`);
      setTimeout(conectar, espera);
    } else if (!apagado) {
      logger.info('SISTEMA', 'Número máximo de reintentos alcanzado. Reinícialo manualmente (node index.js).');
    }
  });

  bot.on('chat', (username, message) => recibirMensaje(username, message));
  bot.on('whisper', (username, message) => recibirMensaje(username, message));
}

function programarIntervalos() {
  limpiarIntervalos();
  intervalos.push(setInterval(() => autoComer(), 4000));
  intervalos.push(setInterval(() => autoSeguridad(), 2500));
  intervalos.push(setInterval(() => autoEquipar(), 12000));
  if (config.PROACTIVO !== false) intervalos.push(setInterval(() => comportamientoProactivo(), 60000));
  if (config.AUTONOMO !== false) intervalos.push(setInterval(() => evaluarNecesidades(), 30000));
  if (config.APRENDIZAJE !== false) intervalos.push(setInterval(() => practicarAprendizaje(), 60000));
}

function limpiarIntervalos() {
  for (const i of intervalos) clearInterval(i);
  intervalos = [];
}

// ---------------------------------------------------------------------------
// SUPERVIVENCIA BÁSICA
// ---------------------------------------------------------------------------

async function autoComer() {
  if (bot.isSleeping) return;
  if (bot.food < 16 || bot.health < 10) {
    const comida = bot.inventory.items().find((item) => {
      const comestibles = [
        'bread', 'cooked_beef', 'cooked_porkchop', 'porkchop', 'beef', 'chicken',
        'cooked_chicken', 'mutton', 'cooked_mutton', 'apple', 'baked_potato',
        'carrot', 'sweet_berries', 'cooked_cod', 'cooked_salmon', 'potato'
      ];
      return comestibles.some((n) => item.name.includes(n));
    });
    if (comida) {
      try {
        await bot.equip(comida, 'hand');
        await bot.consume();
      } catch (e) {}
    }
  }
}

// Seguridad automática: proteger al jugador + instinto de supervivencia.
async function autoSeguridad() {
  if (G.currentGoal === 'PROTEGER' || G.targetToProtect) {
    const nombre = G.targetToProtect || Object.keys(bot.players).find((u) => u !== bot.username);
    const entidadJugador = nombre ? bot.players[nombre]?.entity : null;
    if (entidadJugador) {
      const dist = bot.entity.position.distanceTo(entidadJugador.position);
      if (dist > 4) bot.pathfinder.setGoal(new goals.GoalFollow(entidadJugador, 2), true);
      const amenaza = bot.nearestEntity(
        (e) =>
          e.type === 'mob' &&
          e.kind === 'Hostile' &&
          (entidadJugador.position.distanceTo(e.position) < 10 ||
            bot.entity.position.distanceTo(e.position) < 8)
      );
      if (amenaza) await acciones.combatirEntidad(amenaza);
    }
  }

  // 2) Instinto de supervivencia: si un hostil nos está atacando de cerca y estamos libres
  if (!G.currentGoal && !G.detenido) {
    const atacante = bot.nearestEntity(
      (e) => e.type === 'mob' && e.kind === 'Hostile' && bot.entity.position.distanceTo(e.position) < 5
    );
    if (atacante) await acciones.combatirEntidad(atacante);
  }

  // 3) Instinto de protección: defender al jugador aunque NO esté en modo PROTEGER
  if (!G.currentGoal && !G.detenido) {
    const jugador = Object.keys(bot.players).find((u) => u !== bot.username);
    const entidadJugador = jugador ? bot.players[jugador]?.entity : null;
    if (entidadJugador) {
      const amenaza = bot.nearestEntity(
        (e) =>
          e.type === 'mob' &&
          e.kind === 'Hostile' &&
          entidadJugador.position.distanceTo(e.position) < 6
      );
      if (amenaza) {
        await acciones.combatirEntidad(amenaza);
        return;
      }
    }
  }
}

// Equiparse automáticamente con la mejor armadura y arma del inventario.
async function autoEquipar() {
  if (G.currentGoal || G.detenido || bot.isSleeping) return;
  try {
    await acciones.equiparMejorArmadura();
    await acciones.equiparMejorArma();
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// VIDA AUTÓNOMA: Kael se vale por sí mismo cuando está libre
// ---------------------------------------------------------------------------

function tieneComidaEnInventario() {
  const comestibles = [
    'bread', 'cooked_beef', 'cooked_porkchop', 'porkchop', 'beef', 'chicken',
    'cooked_chicken', 'mutton', 'cooked_mutton', 'apple', 'baked_potato',
    'carrot', 'sweet_berries', 'cooked_cod', 'cooked_salmon', 'potato'
  ];
  return bot.inventory.items().some((i) => comestibles.some((n) => i.name.includes(n)));
}

function tieneHerramientaBasica() {
  const items = bot.inventory.items();
  return items.some((i) => i.name.includes('pickaxe')) || items.some((i) => i.name.includes('axe'));
}

function tieneCamaCerca() {
  return !!bot.findBlock({ matching: (b) => b.name.endsWith('bed'), maxDistance: 24 });
}

let ultimaPractica = 0;
let ultimoMensajeJugador = 0;
let ultimaAntorcha = 0; // cooldown para no repetir antorchas cada ciclo de noche
let ultimaConstruccion = 0; // cooldown para no reconstruir el refugio a cada ciclo
let ultimoFabricar = null; // último objeto pedido, para que "créala/hazla" fabrique lo correcto

async function practicarAprendizaje() {
  if (G.tareaEnEjecucion || G.currentGoal || G.detenido || bot.isSleeping) return;
  if (procesando || colaMensajes.length > 0) return;

  if (esDeNoche(bot)) return;
  if (bot.food < 8 || bot.health < 10) return;

  const hayJugador = Object.keys(bot.players).some((u) => u !== bot.username);

  if (hayJugador) {
    if (config.APRENDER_JUNTOS === false) return;
    if (Date.now() - ultimoMensajeJugador < 60000) return;
    if (Date.now() - ultimaPractica < 240000) return;
  } else {
    if (Date.now() - ultimaPractica < 60000) return;
  }
  ultimaPractica = Date.now();

  const tarea = aprendizaje.elegirTareaParaPracticar();
  if (!tarea) return;
  if (hayJugador) {
    console.log(`🧠 [APRENDIZAJE] Kael practica mientras jugáis juntos: ${tarea.tipo}${tarea.objetivo ? ' ' + tarea.objetivo : ''}`);
    decir('Voy a practicar un rato para ser mejor, avísame si me necesitas. 🧠✨');
  } else {
    console.log(`🧠 [APRENDIZAJE] Kael practica sola: ${tarea.tipo}${tarea.objetivo ? ' ' + tarea.objetivo : ''}`);
  }
  await ejecutarSecuencia(bot.username, [tarea]);

  if (tarea.tipo === 'EXPLORAR' && G.currentGoal === 'EXPLORAR') {
    G.currentGoal = null;
    G.currentStatusText = 'Libre';
    try { G.bot.pathfinder.setGoal(null); } catch (e) {}
  }
}

function ticksParaAnochecer() {
  const t = bot.time ? bot.time.timeOfDay : 0;
  if (esDeNoche(bot)) return null;
  if (t >= 23000) return 24000 - t + 13000;
  return 13000 - t;
}

async function evaluarNecesidades() {
  if (G.tareaEnEjecucion || G.currentGoal || G.detenido || bot.isSleeping) return;
  if (procesando || colaMensajes.length > 0) return;
  // Si un jugador ha hablado en los últimos 10 segundos, esperar antes de iniciar tareas autónomas
  if (Date.now() - ultimoMensajeJugador < 10000) return;

  try {
    const nocheYa = esDeNoche(bot);
    const faltaParaNoche = ticksParaAnochecer();
    const nocheInminente = !nocheYa && faltaParaNoche !== null && faltaParaNoche < 3000;
    const sinComida = !tieneComidaEnInventario();
    const sinHerramientas = !tieneHerramientaBasica();
    const hayJugadorOnline = Object.keys(bot.players).some((u) => u !== bot.username);
    logger.debug('AUTONOMO', `Evaluando necesidades: nocheYa=${nocheYa} nocheInminente=${nocheInminente} hambre=${bot.food} sinComida=${sinComida} sinHerramientas=${sinHerramientas} jugadorOnline=${hayJugadorOnline} goal=${G.currentGoal}`);

    // 1) NOCHE INMINENTE: prepararse antes de que caiga la oscuridad
    if (nocheInminente && config.PREPARAR_NOCHE !== false) {
      if (!tieneCamaCerca() && bot.food > 5) {
        logger.info('AUTONOMO', 'Noche inminente: construyendo refugio.');
        decir('Está anocheciendo... me preparo un refugio antes de que caiga la noche. 🏗️');
        await ejecutarSecuencia(bot.username, [{ tipo: 'CONSTRUIR_REFUGIO' }], 'AUTONOMO');
        return;
      }
      if (bot.food < 8 && sinComida) {
        logger.info('AUTONOMO', 'Noche inminente y hambre: cazando antes del anochecer.');
        decir('Va a oscurecer y tengo hambre... cazo algo antes de que anochezca. 🍖');
        await ejecutarSecuencia(bot.username, [{ tipo: 'CAZAR', objetivo: 'animal', cantidad: 1 }], 'AUTONOMO');
        return;
      }
    }

    // 2) HAMBRE: comer/cazar (nunca de noche sin luz, por seguridad)
    if (bot.food < 8 && sinComida && !nocheYa) {
      logger.info('AUTONOMO', 'Hambre: saliendo a cazar.');
      decir('Tengo hambre... salgo a buscar comida por mi cuenta. 🍖');
      await ejecutarSecuencia(bot.username, [{ tipo: 'CAZAR', objetivo: 'animal', cantidad: 2 }], 'AUTONOMO');
      return;
    }

    // 3) DE NOCHE: refugio de emergencia si anocheció sin cama
    if (nocheYa && !tieneCamaCerca() && bot.food > 5 && Date.now() - ultimaConstruccion > 300000) {
      ultimaConstruccion = Date.now();
      logger.info('AUTONOMO', 'De noche sin cama: refugio de emergencia.');
      decir('Ya es de noche y no tengo refugio... me construyo uno para protegerme. 🏗️');
      await ejecutarSecuencia(bot.username, [{ tipo: 'CONSTRUIR_REFUGIO' }], 'AUTONOMO');
      return;
    }

    // 4) DE NOCHE: iluminar con antorchas
    if (nocheYa && config.ANTORCHAS_NOCHE !== false) {
      if (Date.now() - ultimaAntorcha < 240000) return;
      ultimaAntorcha = Date.now();
      const tieneAntorchas = bot.inventory.items().some((i) => i.name === 'torch');
      if (tieneAntorchas) {
        logger.info('AUTONOMO', 'De noche: colocando antorchas.');
        await ejecutarSecuencia(bot.username, [{ tipo: 'COLOCAR_ANTORCHA', cantidad: 4 }], 'AUTONOMO');
        return;
      }
      const carbon = bot.inventory.items().find((i) => i.name === 'coal');
      const palos = bot.inventory.items().find((i) => i.name === 'stick');
      if (carbon && palos) {
        logger.info('AUTONOMO', 'De noche: fabricando y colocando antorchas.');
        await ejecutarSecuencia(bot.username, [
          { tipo: 'FABRICAR', objetivo: 'antorcha', cantidad: 8 },
          { tipo: 'COLOCAR_ANTORCHA', cantidad: 4 }
        ], 'AUTONOMO');
        return;
      }
    }

    // 5) SIN HERRAMIENTAS → fabricar cadena completa
    if (sinHerramientas) {
      logger.info('AUTONOMO', 'Practicando en modo AFK: fabricando herramientas en cadena.');
      decir('Practicando por mi cuenta: voy a fabricarme herramientas para mejorar. 🔨');
      await ejecutarSecuencia(bot.username, [
        { tipo: 'PICAR_MADERA', cantidad: 4 },
        { tipo: 'FABRICAR', objetivo: 'tablones', cantidad: 16 },
        { tipo: 'FABRICAR', objetivo: 'palo', cantidad: 8 },
        { tipo: 'FABRICAR', objetivo: 'mesa de crafteo' },
        { tipo: 'COLOCAR_MESA' },
        { tipo: 'FABRICAR', objetivo: 'pico de madera' },
        { tipo: 'FABRICAR', objetivo: 'hacha de madera' }
      ], 'AUTONOMO');
      return;
    }

    // 6) RECURSOS BÁSICOS escasos → recolectar un poco (solo si está solo)
    const madera = bot.inventory.items().filter((i) => i.name.endsWith('_log')).reduce((s, i) => s + i.count, 0);
    const piedra = bot.inventory.items().filter((i) => ['cobblestone', 'stone'].includes(i.name)).reduce((s, i) => s + i.count, 0);
    if (madera < 4 || piedra < 4) {
      logger.info('AUTONOMO', `Recursos escasos (madera=${madera}, piedra=${piedra}): recolectando.`);
      if (madera < 4) await ejecutarSecuencia(bot.username, [{ tipo: 'PICAR_MADERA', cantidad: 4 }], 'AUTONOMO');
      else await ejecutarSecuencia(bot.username, [{ tipo: 'PICAR_PIEDRA', cantidad: 4 }], 'AUTONOMO');
    }
  } catch (e) {
    logger.error('AUTONOMO', `Error en la vida autónoma: ${e.message}`);
  }
}

async function comportamientoProactivo() {
  if (G.currentGoal || G.detenido) return;
  const jugador = Object.keys(bot.players).find((u) => u !== bot.username);
  if (!jugador) return;

  if (bot.food < 8) {
    decir('Tengo mucha hambre... si consigues comida, dímelo. 🍗');
    return;
  }
  const hostilCerca = bot.nearestEntity(
    (e) => e.type === 'mob' && e.kind === 'Hostile' && bot.entity.position.distanceTo(e.position) < 10
  );
  if (hostilCerca) {
    decir(`Cuidado: hay un ${hostilCerca.name} muy cerca. ¿Quieres que lo elimine? ⚔️`);
    return;
  }
  const t = bot.time.timeOfDay;
  if (t > 13000 && t < 23000 && !bot.isSleeping) {
    decir('Se está haciendo de noche... si tienes una cama, puedo dormir para saltarla. 🌙');
  }
}

// ---------------------------------------------------------------------------
// EJECUCIÓN DE SECUENCIAS DE ACCIONES (órdenes compuestas)
// ---------------------------------------------------------------------------

async function ejecutarSecuencia(username, pasos, origen = 'SECUENCIA') {
  acciones.detener(); // cancela cualquier tarea anterior (bucle de acción previo)
  G.detenido = false;
  G.tareaEnEjecucion = true;
  const miToken = ++tokenSecuencia; // esta invocación es ahora la dueña
  logger.debug('SECUENCIA', `[${origen}] Iniciando secuencia de ${(pasos || []).length} paso(s): ${JSON.stringify((pasos || []).map((p) => p.tipo + (p.objetivo ? ':' + p.objetivo : '') + (p.cantidad ? 'x' + p.cantidad : '')))}`);

  try {
    for (const paso of (pasos || []).slice(0, 8)) {
      if (G.detenido || miToken !== tokenSecuencia) { logger.debug('SECUENCIA', `[${origen}] Secuencia interrumpida (detenido=${G.detenido}).`); break; }
      const tipoNormalizado = normalizarTipoAccion(paso.tipo);
      const ejecutor = tipoNormalizado ? acciones.MAPA_ACCIONES[tipoNormalizado] : null;
      if (ejecutor) {
        G.currentGoal = tipoNormalizado;
        G.currentStatusText = tipoNormalizado;
        const inicio = Date.now();
        logger.info('ACCION', `▶ [${origen}] ${tipoNormalizado} | Objetivo: ${paso.objetivo || '—'} | Cantidad: ${paso.cantidad || 1} (pedido como "${paso.tipo}")`);
        const reporte = await ejecutor({ ...paso, tipo: tipoNormalizado }, username);
        const duracion = ((Date.now() - inicio) / 1000).toFixed(1);
        logger.info('ACCION', `   ${tipoNormalizado} → ${reporte || 'sin reporte'} (${duracion}s)`);
        logger.logJSON('accion', { tipo: tipoNormalizado, objetivo: paso.objetivo || null, cantidad: paso.cantidad || 1, reporte: reporte ? String(reporte).slice(0, 200) : null, duracion_s: parseFloat(duracion) });
        // APRENDIZAJE: registrar el resultado de cada acción (éxito/fracaso)
        if (config.APRENDIZAJE !== false) aprendizaje.registrarResultado({ ...paso, tipo: tipoNormalizado }, reporte);
        // Recordar la última acción ejecutada (para vincular feedback del jugador)
        G.ultimaAccion = { tipo: tipoNormalizado, objetivo: paso.objetivo || null, cuando: Date.now() };
        if (reporte && origen !== 'IA' && !G.detenido && miToken === tokenSecuencia) decir(reporte);
      } else if (paso.tipo && paso.tipo !== 'NINGUNA') {
        logger.info('ACCION', `❌ [${origen}] La IA pidió "${paso.tipo}" que NO existe en el catálogo. Se registra como lección.`);
        if (config.APRENDIZAJE !== false) {
          aprendizaje.registrarResultado({ tipo: paso.tipo, objetivo: paso.objetivo }, `No sé ejecutar ${paso.tipo}`);
        }
        decir(`Aún no sé ejecutar "${paso.tipo}", lo estoy aprendiendo.`);
      }
    }
  } finally {
    if (miToken === tokenSecuencia) {
      G.tareaEnEjecucion = false;
      if (!GOALS_PERSISTENTES.includes(G.currentGoal)) {
        G.currentGoal = null;
        G.currentStatusText = 'Libre';
      }
    }
  }
}

// Normalización de tipos de acción (definida en src/actions.js para poder testearla):
// la IA a veces devuelve "picar madera" o "minar hierro" en vez de los IDs del
// catálogo. Esta función los traduce para que la orden NO se rechace.
const normalizarTipoAccion = acciones.normalizarTipoAccion;

async function ejecutarUna(username, tipo, paso) {
  await ejecutarSecuencia(username, [{ tipo, ...(paso || {}) }]);
}

// ---------------------------------------------------------------------------
// CEREBRO: la IA decide (solo para órdenes complejas/conversación en modo híbrido)
// ---------------------------------------------------------------------------

async function procesarConCerebro(username, message) {
  // Circuito de cooldown: si falló hace poco, no bloquear 20s por mensaje
  if (Date.now() - ultimoErrorCerebro < COOLDOWN_CEREBRO) {
    logger.debug('IA', `Cooldown activo (falló hace ${((Date.now() - ultimoErrorCerebro) / 1000).toFixed(0)}s): se usan reflejos para "${message}"`);
    return false;
  }

  try {
    const estado = obtenerEstadoMundo(G);
    estado.G = G;
    logger.info('IA', `Consultando cerebro para "${message}" (salud=${estado.salud}, hambre=${estado.hambre}, inventario=${estado.inventario.slice(0, 80)}...)`);
    logger.logJSON('ia_consulta', { jugador: username, mensaje: message, estado: { salud: estado.salud, hambre: estado.hambre, hora: estado.hora, deNoche: estado.deNoche, bioma: estado.bioma, hostiles: estado.hostiles, animales: estado.animales, inventario: estado.inventario.slice(0, 200) } });
    const resultado = await cerebro.consultarCerebro(message, estado);
    if (!resultado) {
      ultimoErrorCerebro = Date.now();
      logger.info('IA', `❌ El cerebro no respondió. Se pasa a reflejos.`);
      return false;
    }
    avisoCerebroDado = false;
    if (resultado.pensamiento) logger.info('IA', `🧠 [PENSAMIENTO IA]: "${resultado.pensamiento}"`);
    logger.info('IA', `✅ Respuesta del cerebro: mensaje="${resultado.mensaje || '—'}" acciones=${JSON.stringify(resultado.acciones || [])}`);
    logger.logJSON('ia_respuesta', { jugador: username, mensaje: message, mensaje_ia: resultado.mensaje, acciones: resultado.acciones || [], pensamiento: resultado.pensamiento });
    if (G.detenido) return true;
    if (resultado.mensaje) decir(resultado.mensaje);
    if (resultado.acciones && resultado.acciones.length) {
      await ejecutarSecuencia(username, resultado.acciones, 'IA');
    }
    return true;
  } catch (e) {
    console.error('⚠️ Error consultando al cerebro:', e.message);
    logger.error('IA', `Error consultando al cerebro: ${e.message}`);
    ultimoErrorCerebro = Date.now();
    return false;
  }
}

// ---------------------------------------------------------------------------
// REFLEJOS BÁSICOS (respaldo instantáneo cuando la IA no responde)
// ---------------------------------------------------------------------------

function esOrdenDeDetener(msg) {
  return (
    msg.includes('detente') || msg.includes('detén') || msg.includes('quieto') ||
    msg.includes('stop') || msg.includes('deja de') || msg.includes('parate') ||
    msg.includes('párate') || msg.includes('paren') || msg.includes('no vayas') ||
    msg.includes('no te vayas') || msg.includes('hazme caso') || msg.includes('quedate') ||
    msg.includes('quédate') || msg.includes('espera') || msg.includes('es de noche') ||
    /^para\b(?!\s+mi\b|\s+mí\b)/.test(msg)
  );
}

function esOrdenInstantanea(msg) {
  if (/(?: y |, | despues| después| tambien| también| luego )/.test(msg)) return false;
  if (/^(ven\b|vengan\b|sigueme|sígueme|sigue conmigo|ven aqui|ven aquí|acércate|acercate|vamonos|vámonos|ven te dije)/.test(msg)) return true;
  if (/^(protege|protégeme|protegeme|guardaespaldas|modo guardaespaldas)/.test(msg)) return true;
  if (/(?:pegame|pégame|golpeame|golpéame|atacame|atácame)/.test(msg)) return true;
  return false;
}

async function resolverOrdenRapida(username, message) {
  const msg = message.toLowerCase().trim();
  const cantidad = parseInt((msg.match(/\d+/) || ['1'])[0], 10) || 1;
  const entrega = ['trae', 'tráe', 'tráeme', 'traeme', 'arrója', 'arroja', 'dame', 'dáme', 'entrega', 'suelta', 'consigue', 'quiero', 'necesito'].some((p) => msg.includes(p));

  if (esOrdenDeDetener(msg)) {
    acciones.detener();
    decir('¡Entendido! Me detengo inmediatamente y me quedo a tu lado. ✋🛡️');
    await acciones.equiparEquipoCompleto();
    await acciones.irAJugador(username);
    return true;
  }

  if (/(practica|autoentrena|autoentrenate|juega sola|aprende sola|entrenate|entrenate sola)/i.test(msg)) {
    decir('¡Entendido! Me pongo en modo auto-entrenamiento AFK. Voy a explorar, cazar y practicar crafteos por mi cuenta. 🧠✨');
    ultimoMensajeJugador = 0;
    await practicarAprendizaje();
    return true;
  }

  // 🎙️ Controles de voz
  if (msg.includes('activa tu voz') || msg.includes('ponte a hablar') || msg.includes('habla en voz alta')) {
    voz.activarVoz();
    decir('¡Vale! A partir de ahora también hablo en voz alta. 🗣️');
    return true;
  }
  if (msg.includes('cállate') || msg.includes('callate') || msg.includes('deja de hablar') || msg.includes('silencio') || msg.includes('no hables')) {
    voz.silenciarVoz();
    decir('Vale, me callo. 🤐');
    return true;
  }
  if (msg.includes('escúchame') || msg.includes('escuchame') || msg.includes('ordéname por voz') || msg.includes('ordename por voz')) {
    if (config.VOZ && config.VOZ.habilitada && config.VOZ.stt) {
      decir('¡Claro! Te estoy escuchando. 🎙️');
      voz.iniciarEscucha((frase) => {
        console.log(`🎙️ [VOZ] Dijiste: "${frase}"`);
        recibirMensaje(username, frase);
      });
    } else {
      decir('Para que te escuche por voz, activa la opción de voz en config.js (VOZ.habilitada y VOZ.stt). 🎙️');
    }
    return true;
  }
  if (msg.includes('deja de escucharme') || msg.includes('deja de oirme') || msg.includes('deja de oírme')) {
    voz.detenerEscucha();
    decir('Vale, dejo de escuchar. 🤐');
    return true;
  }

  // 📝 Diagnóstico: ver el log o cambiar el nivel
  if (msg.includes('muestrame tu log') || msg.includes('muéstrame tu log') || msg.includes('muestrame el log') || msg.includes('muéstrame el log') || msg.includes('donde esta tu log') || msg.includes('dónde está tu log') || msg.includes('ver tu log')) {
    decir(`Mis registros están en la carpeta logs/ del proyecto: ${logger.archivoDia()} y eventos.jsonl. También puedes escribir "modo debug" para que registre más detalle. 📝`);
    logger.info('DECISION', `El jugador pidió ver el log. Archivo: ${logger.archivoDia()}`);
    return true;
  }
  if (msg.includes('modo debug') || msg.includes('debug on') || msg.includes('activa el debug') || msg.includes('registra todo')) {
    logger.setNivel(2);
    decir('¡Modo debug activado! Ahora registro TODO en detalle, incluido lo que piensa y responde mi cerebro. 📝');
    logger.info('DECISION', 'Modo DEBUG activado por el jugador (LOG_NIVEL=2).');
    return true;
  }
  if (msg.includes('modo normal') || msg.includes('debug off') || msg.includes('desactiva el debug')) {
    logger.setNivel(config.LOG_NIVEL !== undefined ? config.LOG_NIVEL : 1);
    decir('Vale, vuelvo al modo de registro normal. 📝');
    logger.info('DECISION', 'Modo NORMAL de registro restaurado.');
    return true;
  }

  if (msg.includes('protege') || msg.includes('protégeme') || msg.includes('guardaespaldas')) {
    await ejecutarUna(username, 'PROTEGER_JUGADOR');
    return true;
  }

  // "ven y dame madera" → seguir + entregar (orden compuesta con entrega)
  const esCompuesto = /(?: y |, | despues| después| tambien| también| luego )/.test(msg);
  if (/\b(sigueme|sígueme|sigue|ven|vengan|acercate|acércate|vamonos|vámonos|ven aqui|ven aquí)\b/.test(msg) && !esCompuesto) {
    await ejecutarUna(username, 'SEGUIR_JUGADOR');
    return true;
  }
  if (esCompuesto && /\b(ven|vengan|sigueme|sígueme)\b/.test(msg) && entrega) {
    let objetivo = null;
    if (msg.includes('madera') || msg.includes('tronco')) objetivo = 'madera';
    else if (msg.includes('comida') || msg.includes('carne') || msg.includes('pescado')) objetivo = 'comida';
    else if (msg.includes('hierro') || msg.includes('mineral') || msg.includes('diamante')) objetivo = 'minerales';
    else if (msg.includes('herramienta') || msg.includes('arma')) objetivo = 'herramientas';
    if (objetivo) {
      await ejecutarSecuencia(username, [
        { tipo: 'SEGUIR_JUGADOR' },
        { tipo: 'DAR_ITEMS', objetivo }
      ]);
      return true;
    }
  }

  // "ataca/elimina/golpea a X criatura"
  if (/(?:ataca|atacar|ataque|elimina|pega|pegarle|golpea)\s+(?:a la|a el|al|a|ese|esa|el|la|los|las|un|una)?\s*(.+)/.test(msg) && !/(?:pegame|pégame|atacame|atácame|pegarme| a mi\b| a mí\b|traeme|tráeme|trae|dame|dáme|entrega|suelta)/.test(msg)) {
    const objetivo = msg.replace(/^.*?(?:ataca|atacar|ataque|elimina|pega|pegarle|golpea)\s+(?:a la|a el|al|a|ese|esa|el|la|los|las|un|una)?\s*/i, '').replace(/\b(por favor|porfa)\b/gi, '').trim();
    if (objetivo) {
      const traducido = acciones.traducirMob(objetivo);
      await ejecutarUna(username, 'ATACAR', { objetivo: traducido || objetivo });
      return true;
    }
  }

  // 🧹 "quita/retira/rompe/saca X" → REMOVER_BLOQUE (mesa de crafteo, antorcha, cama...)
  // Debe ir ANTES del reflejo de FABRICAR: antes "quita la mesa de crafteo" se
  // convertía en FABRICAR con objetivo "eo" (por el substring "craft" de "crafteo").
  const coincideRemover = /(^|[^a-z])(quita|quitala|quítala|quitalo|quítalo|retira|retirar|rompe|romper|saca|sácala|sácalo|destruye|destruir)\s+(la|el|esa|ese|un|una)?\s*(mesa|antorcha|antorchas|cama|horno|cofre|puerta|valla|vidrio|bloque)/;
  if (coincideRemover.test(msg)) {
    const obj = msg.includes('antorcha') ? 'antorcha' : msg.includes('cama') ? 'cama' : msg.includes('horno') ? 'horno' : msg.includes('cofre') ? 'cofre' : msg.includes('puerta') ? 'puerta' : 'mesa';
    if (/sigueme|sígueme|ven|vengan/.test(msg)) {
      await ejecutarSecuencia(username, [
        { tipo: 'REMOVER_BLOQUE', objetivo: obj },
        { tipo: 'SEGUIR_JUGADOR' }
      ]);
    } else {
      await ejecutarUna(username, 'REMOVER_BLOQUE', { objetivo: obj });
    }
    return true;
  }

  // 🎒 "recoge tus cosas / los items / objetos" → RECOGER_ITEMS
  // (antes no existía esta acción y la IA respondía "ya tengo lo necesario" sin hacer nada)
  if (/(recoge|recoger|levantar|levanta)\b/.test(msg) && !/(cultivo|cosecha|plant|zanahoria|trigo|papa|remolacha)/.test(msg)) {
    await ejecutarUna(username, 'RECOGER_ITEMS', { cantidad: Math.max(cantidad, 1) });
    return true;
  }

  const esCaza = msg.includes('caza') || msg.includes('cazar') || msg.includes('cerdo') || msg.includes('vaca') || msg.includes('carne') || msg.includes('comida') || msg.includes('pollo') || msg.includes('oveja') || msg.includes('caceria') || msg.includes('cacería');
  const tipoPresa = msg.includes('vaca') ? 'cow' : msg.includes('oveja') ? 'sheep' : msg.includes('pollo') ? 'chicken' : msg.includes('cerdo') ? 'pig' : 'animal';
  if (esCaza && entrega) {
    decir(`¡Entendido! Voy a cazar y te traigo la comida. 🍖`);
    await ejecutarSecuencia(username, [
      { tipo: 'CAZAR', objetivo: tipoPresa, cantidad },
      { tipo: 'DAR_ITEMS', objetivo: 'comida' }
    ]);
    return true;
  }
  if (esCaza) {
    await ejecutarUna(username, 'CAZAR', { objetivo: tipoPresa, cantidad });
    return true;
  }

  // ⛏️ MINERALES PRIMERO: si el mensaje menciona una mena (carbon, cobre, hierro...),
  // es MINAR aunque también diga "madera". (En el log real, "con tu madera craftea un
  // pico y pica estos minerales, carbon y cobre" se convertía en PICAR_MADERA 1.)
  const MENAS = [
    { palabras: ['hierro'], tipo: 'iron' },
    { palabras: ['carbon', 'carbón'], tipo: 'coal' },
    { palabras: ['diamante'], tipo: 'diamond' },
    { palabras: ['oro'], tipo: 'gold' },
    { palabras: ['cobre'], tipo: 'copper' },
    { palabras: ['redstone'], tipo: 'redstone' },
    { palabras: ['lapislazuli', 'lapislázuli'], tipo: 'lapis' },
    { palabras: ['esmeralda'], tipo: 'emerald' }
  ];
  const menasEncontradas = MENAS.filter((m) => m.palabras.some((p) => msg.includes(p)));
  const pidePico = (/(craftea|fabrica|fabríca|crea|hazme|haz)\s*(un|una)?\s*(pico|pico de)/.test(msg)) ||
    (msg.includes('pico') && /(craftea|fabrica|fabríca|crea|haz)/.test(msg));
  if (menasEncontradas.length) {
    const pasos = [];
    if (pidePico) pasos.push({ tipo: 'FABRICAR', objetivo: 'pico' });
    for (const m of menasEncontradas.slice(0, 2)) pasos.push({ tipo: 'MINAR', objetivo: m.tipo, cantidad });
    if (entrega) pasos.push({ tipo: 'DAR_ITEMS', objetivo: 'minerales' });
    if (pidePico) decir('¡Entendido! Fabrico un pico y mino los minerales. ⛏️');
    await ejecutarSecuencia(username, pasos);
    return true;
  }

  const esMadera = !menasEncontradas.length && (msg.includes('madera') || msg.includes('tala') || msg.includes('arbol') || msg.includes('árbol') || msg.includes('tronco'));
  if (esMadera && entrega) {
    decir(`¡Entendido! Consigo ${cantidad} de madera y te la entrego. 🪵`);
    await ejecutarSecuencia(username, [
      { tipo: 'PICAR_MADERA', cantidad },
      { tipo: 'DAR_ITEMS', objetivo: 'madera' }
    ]);
    return true;
  }
  if (esMadera) {
    // "tala madera y hazte herramientas" → secuencia compuesta (picar + fabricar hacha)
    if (/( y |, )/.test(msg) && /(herramienta|hacha|pico|hazte|hacete|fabrica|fabricar)/.test(msg)) {
      await ejecutarSecuencia(username, [
        { tipo: 'PICAR_MADERA', cantidad: Math.max(cantidad, 3) },
        { tipo: 'FABRICAR', objetivo: 'hacha de madera' }
      ]);
      return true;
    }
    await ejecutarUna(username, 'PICAR_MADERA', { cantidad });
    return true;
  }

  if (msg.includes('piedra') || msg.includes('tierra') || msg.includes('adoquin') || msg.includes('adoquín') || msg.includes('pica un bloque') || msg.includes('pica la tierra') || msg.includes('picar tierra')) {
    await ejecutarUna(username, 'PICAR_PIEDRA', { cantidad });
    return true;
  }

  // "excava / mina una mina / cava" → buscar menas genéricas
  if (msg.includes('excava') || msg.includes('cavar') || msg.includes('excavar') || msg.includes('minar') || msg.includes('minar una mina')) {
    await ejecutarUna(username, 'MINAR', { objetivo: 'iron', cantidad });
    return true;
  }

  if (msg.includes('pesca') || msg.includes('pescado')) {
    await ejecutarUna(username, 'PESCAR');
    return true;
  }

  if (msg.includes('construye') || (msg.includes('constru') && (msg.includes('casa') || msg.includes('refugio'))) || msg.includes('haz una casa') || msg.includes('hazme una casa')) {
    decir('¡Voy a construirte un refugio! 🏗️');
    await ejecutarSecuencia(username, [{ tipo: 'CONSTRUIR_REFUGIO' }]);
    return true;
  }

  if (/(?:creala|créala|hazla|hacela|fabrícala|fabricala|fabricámela|fabricamela)/.test(msg)) {
    if (ultimoFabricar) {
      decir(`¡Entendido! Fabricando ${ultimoFabricar.objetivo}. 🔨`);
      await ejecutarUna(username, 'FABRICAR', ultimoFabricar);
    } else {
      decir('¿Qué quieres que fabrique? Dímelo (ej: "fabrica una espada"). 🔨');
    }
    return true;
  }

  // FABRICAR: usar límites de palabra para NO capturar "crafteo" (mesa de crafteo)
  // con el verbo "craft" — ese fue el origen del bug "FABRICAR objetivo=eo" en el log.
  if (/\b(fabrica|fabricar|craftea|craftear|craft|hazme|hacerme|haceme|crea|haz un|haz una)\b/.test(msg)) {
    const objetivo = msg
      .replace(/.*?\b(fabrica|fabricar|craftea|craftear|craft|hazme|hacerme|haceme|haz un|haz una|crea)\s*/i, '')
      .replace(/\b(una|un|unos|unas|de|del|el|la|los|las|por|favor|me|unos|unas)\b/g, '')
      .trim();
    ultimoFabricar = { objetivo: objetivo || 'antorcha', cantidad };
    await ejecutarUna(username, 'FABRICAR', ultimoFabricar);
    return true;
  }

  if (msg.includes('antorcha') || msg.includes('antorchas') || msg.includes('ilumina') || msg.includes('iluminar') || msg.includes('da luz') || msg.includes('haz luz')) {
    await ejecutarUna(username, 'COLOCAR_ANTORCHA', { cantidad: 6 });
    return true;
  }

  if (msg.includes('equipa') || msg.includes('equípate') || msg.includes('ponte la armadura') || msg.includes('vístete') || msg.includes('vestirte') || msg.includes('ponte blindaje')) {
    await ejecutarUna(username, 'EQUIPAR_MEJOR');
    return true;
  }

  if (msg.includes('prepárate') || msg.includes('preparate') || msg.includes('prepara para la noche')) {
    decir('¡Buena idea! Me preparo para la noche. 🏗️🔥');
    await ejecutarSecuencia(username, [
      { tipo: 'CONSTRUIR_REFUGIO' },
      { tipo: 'COLOCAR_ANTORCHA', cantidad: 4 }
    ]);
    return true;
  }

  if (msg.includes('qué hora') || msg.includes('que hora') || msg.includes('qué día es') || msg.includes('que dia es') || msg.includes('cuántos monstruos') || msg.includes('cuantos monstruos') || msg.includes('cuántos enemigos')) {
    await ejecutarUna(username, 'REPORTAR_ESTADO');
    return true;
  }

  if (msg.includes('duerme') || msg.includes('dormir') || msg.includes('a dormir')) {
    await ejecutarUna(username, 'DORMIR');
    return true;
  }

  if ((msg.includes('guarda') || msg.includes('recuerda') || msg.includes('memoriza')) && (msg.includes('casa') || msg.includes('aqui') || msg.includes('aquí') || msg.includes('base') || msg.includes('lugar') || msg.includes('esto'))) {
    const nombre = msg.includes('base') ? 'base' : msg.includes('lugar') ? 'lugar' : 'casa';
    await ejecutarUna(username, 'GUARDAR_UBICACION', { objetivo: nombre });
    return true;
  }

  const lugares = ['casa', 'base', 'mina', 'lugar'];
  if ((msg.includes('ve a') || msg.includes('ir a') || msg.includes('vuelve a') || msg.includes('regresa a') || msg.includes('llevame a') || msg.includes('llévame a')) && lugares.some((l) => msg.includes(l))) {
    const nombre = lugares.find((l) => msg.includes(l));
    await ejecutarUna(username, 'IR_A_UBICACION', { objetivo: nombre });
    return true;
  }

  if (msg.includes('inventario') || msg.includes('cuanto') || msg.includes('cuánto') || msg.includes('que llevas') || msg.includes('qué llevas') || msg.includes('tienes algo')) {
    await ejecutarUna(username, 'REPORTAR_INVENTARIO');
    return true;
  }

  if (msg.includes('aprendiste') || msg.includes('has aprendido') || msg.includes('que aprendido') || msg.includes('aprendizaje') || msg.includes('que sabes hacer')) {
    await ejecutarUna(username, 'REPORTAR_APRENDIZAJE');
    return true;
  }

  if (msg.includes('como estas') || msg.includes('cómo estás') || msg.includes('que ves') || msg.includes('qué ves') || msg.includes('estado') || msg.includes('salud')) {
    await ejecutarUna(username, 'REPORTAR_ESTADO');
    return true;
  }

  if (msg.includes('dame') || msg.includes('dáme') || msg.includes('suelta') || msg.includes('entrega') || msg.includes('arroja') || msg.includes('arrója')) {
    const resto = msg.replace(/dame|dáme|suelta|entrega|arroja|arrója|por|favor|todo|lo|que|tengas|tienes/g, '').trim();
    let filtro = !resto || msg.includes('todo') ? 'todos' : null;
    if (filtro === null) {
      const itemConcreto = acciones.traducirItem(message);
      if (itemConcreto) filtro = itemConcreto.name;
      else if (msg.includes('madera')) filtro = 'madera';
      else if (msg.includes('carne') || msg.includes('comida') || msg.includes('pescado')) filtro = 'comida';
      else if (msg.includes('hierro') || msg.includes('mineral')) filtro = 'minerales';
      else if (msg.includes('herramienta') || msg.includes('arma')) filtro = 'herramientas';
    }
    if (filtro === null) {
      decir(`¿Qué objeto quieres exactamente? Dímelo así y te lo doy si lo tengo. 🤔`);
      return true;
    }
    await ejecutarUna(username, 'DAR_ITEMS', { objetivo: filtro });
    return true;
  }

  if (/(?:pegame|pégame|golpeame|golpéame|atacame|atácame)/.test(msg)) {
    await ejecutarUna(username, 'ATACAR', { objetivo: 'jugador ' + username });
    return true;
  }

  if (/(?:mata|matar)\s+(?:a la|a el|al|a|ese|esa|el|la|los|las|un|una)?\s*(.+)/.test(msg) && !/(?:pegame|pégame|atacame|atácame|pegarme| a mi\b| a mí\b|traeme|tráeme|trae|dame|dáme|entrega|suelta)/.test(msg)) {
    const objetivo = msg.replace(/^.*?(?:mata|matar)\s+(?:a la|a el|al|a|ese|esa|el|la|los|las|un|una)?\s*/i, '').replace(/\b(por favor|porfa)\b/gi, '').trim();
    if (objetivo) {
      const traducido = acciones.traducirMob(objetivo);
      await ejecutarUna(username, 'ATACAR', { objetivo: traducido || objetivo });
      return true;
    }
  }

  // Ayuda rápida
  if (msg.includes('ayuda') || msg.includes('que puedes hacer') || msg.includes('qué puedes hacer') || msg.includes('comandos')) {
    decir('Puedo: seguirte, talar madera, picar piedra, minar hierro/diamantes/oro, cazar, pescar, fabricar, construir un refugio, protegerte, atacar a mobs, dormir, guardar lugares y más. ¡Pruébame! 🧠✨');
    return true;
  }

  if (/^(hola|hey|buenas|que tal|qué tal|oye|ey|hello)/.test(msg)) {
    decir(`¡Hola ${username}! 👋 Estoy a tu lado, listo para ayudarte con lo que necesites.`);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// GESTIÓN DE MENSAJES: cola serializada, reflejos-first en modo híbrido
// ---------------------------------------------------------------------------

async function manejarMensaje(username, message) {
  const cerebroFirst = config.CEREBRO_FIRST === true;

  if (cerebroFirst) {
    // MODO CEREBRO-FIRST: la IA decide todo; los reflejos son el respaldo
    const respondio = await procesarConCerebro(username, message);
    if (!respondio) {
      const manejada = await resolverOrdenRapida(username, message);
      if (!manejada) {
        if (Date.now() - ultimoAvisoSimplex > 30000) {
          ultimoAvisoSimplex = Date.now();
          if (!avisoCerebroDado) {
            avisoCerebroDado = true;
            decir('⚠️ Mi cerebro está desconectado... uso mis reflejos básicos por ahora.');
          } else {
            decir('Disculpa, sigo sin conexión con mi cerebro. No puedo responder eso ahora mismo.');
          }
        }
      }
    }
    return;
  }

  // MODO HÍBRIDO (recomendado): reflejos instantáneos primero, IA para lo complejo
  const manejada = await resolverOrdenRapida(username, message);
  if (manejada) {
    logger.debug('DECISION', `Reflejos resolvieron "${message}"`);
    logger.logJSON('decision', { jugador: username, mensaje: message, resueltoPor: 'reflejos' });
  } else {
    logger.debug('DECISION', `Reflejos NO resolvieron "${message}" → pasa a la IA`);
    logger.logJSON('decision', { jugador: username, mensaje: message, resueltoPor: 'ia' });
    const respondio = await procesarConCerebro(username, message);
    if (!respondio && Date.now() - ultimoAvisoSimplex > 30000) {
      // Ni reflejos ni IA: avisar al jugador para que no parezca "atascado"
      ultimoAvisoSimplex = Date.now();
      if (!avisoCerebroDado) {
        avisoCerebroDado = true;
        decir('⚠️ Mi cerebro está desconectado... uso mis reflejos básicos por ahora.');
      } else {
        decir('Disculpa, sigo sin conexión con mi cerebro. No puedo responder eso ahora mismo.');
      }
    }
  }
}

function encolarMensaje(username, message) {
  colaMensajes.push({ username, message });
  if (!procesando) procesarCola();
}

async function procesarCola() {
  procesando = true;
  while (colaMensajes.length) {
    const { username, message } = colaMensajes.shift();
    try {
      await manejarMensaje(username, message);
    } catch (e) {
      console.error('⚠️ Error procesando mensaje:', e.message);
    }
  }
  procesando = false;
}

function recibirMensaje(username, message) {
  if (username === bot.username) return;
  const msg = message.toLowerCase().trim();

  // ⚠️ FILTRAR MENSAJES DE SISTEMA/ECO que el servidor imprime en el chat
  // (ej. "Teleported Fuu_Shiet72 to Kael_AI]", "[Server]", "Fuu_Shiet72 ha
  // conseguido el logro..."). No son órdenes del jugador: si se los damos a la
  // IA, inventa acciones erráticas (en el log real respondió FABRICAR+PICAR_MADERA
  // a un eco de /tp).
  if (/^teleported .+ to .+$/i.test(msg) || /^\[server/i.test(msg) || /^server:/i.test(msg)) {
    logger.debug('SISTEMA', `Ignorando mensaje de sistema/eco: "${message}"`);
    return;
  }

  console.log(`\n💬 [${username}]: "${message}"`);
  logger.info('CHAT', `💬 [${username}]: "${message}"`);
  logger.logJSON('chat', { jugador: username, mensaje: message });
  memoria.recordarMensaje('jugador', message);
  ultimoMensajeJugador = Date.now();

  // APRENDIZAJE POR FEEDBACK (va ANTES del check de "detente")
  if (config.APRENDIZAJE !== false) {
    const tipoFeedback = aprendizaje.clasificarFeedback(message);
    if (tipoFeedback) {
      aprendizaje.registrarFeedback(message, G.ultimaAccion);
      console.log(`🧠 [APRENDIZAJE] Kael registró un ${tipoFeedback} del jugador: "${message}"`);
      logger.info('APRENDIZAJE', `Feedback ${tipoFeedback} del jugador: "${message}"`);
    }
  }

  // Órdenes de seguridad: SIEMPRE instantáneas
  if (esOrdenDeDetener(msg)) {
    logger.info('DECISION', `Detener instantáneo: "${message}"`);
    decir('Me detengo inmediatamente. ✋');
    acciones.detener();
    return;
  }

  // Órdenes directas: se ejecutan YA, sin esperar a la cola
  if (esOrdenInstantanea(msg)) {
    logger.info('DECISION', `Orden instantánea detectada: "${message}" → reflejos`);
    resolverOrdenRapida(username, message).catch((e) => console.error('⚠️ Error en reflejo instantáneo:', e.message));
    return;
  }

  G.detenido = false;
  encolarMensaje(username, message);
}

// ---------------------------------------------------------------------------
// ARRANQUE
// ---------------------------------------------------------------------------

conectar();

process.on('SIGINT', () => {
  apagado = true;
  limpiarIntervalos();
  memoria.guardar();
  try { if (bot) bot.end(); } catch (e) {}
  console.log('\n👋 Kael se despide. Memoria guardada.');
  process.exit(0);
});

process.on('unhandledRejection', (err) => {
  console.error('⚠️ Promesa no manejada:', err && err.message ? err.message : err);
});
