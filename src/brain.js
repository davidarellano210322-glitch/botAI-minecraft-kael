// 🧠 CEREBRO DE KAEL: cliente del LLM con percepción + memoria + aprendizaje.
const fetch = require('node-fetch');
const config = require('../config');
const memoria = require('./memory');
const aprendizaje = require('./learning');
const logger = require('./logger');

const conocimiento = require('./knowledge');

// Catálogo de acciones disponible. Se incluye SIEMPRE en el prompt para que la
// IA solo use IDs reales (antes la IA inventaba acciones que no existían).
const CATALOGO_ACCIONES = `CATÁLOGO DE ACCIONES DISPONIBLES (usa SOLO estos IDs, con su objetivo/cantidad):
- PICAR_MADERA: talar árboles. cantidad = nº de bloques.
- PICAR_PIEDRA: minar piedra. cantidad = nº de bloques.
- MINAR: minar menas. objetivo = iron, coal, diamond, gold, copper, redstone, lapis o emerald. cantidad = nº de bloques.
- CAZAR: cazar animales. objetivo = animal, pig, cow, sheep, chicken o rabbit. cantidad = nº de animales.
- PESCAR: pescar con caña de pescar.
- RECOLECTAR_CULTIVOS: cosechar trigo/zanahorias/papas maduros.
- PLANTAR: plantar semillas de trigo en tierra arada.
- RECOGER_ITEMS: recoger objetos del suelo (drops de mobs/bloques). cantidad = nº de objetos.
- REMOVER_BLOQUE: quitar/romper un bloque colocado cerca (mesa de crafteo, antorcha, cama, horno, cofre). objetivo = nombre del bloque.
- FABRICAR: fabricar un objeto. objetivo = nombre del objeto (ej: "espada de hierro", "antorcha", "pico de piedra", "mesa de crafteo", "horno", "cofre", "cama", "puerta"). cantidad = nº de objetos.
- COLOCAR_MESA: colocar la mesa de crafteo del inventario en el suelo.
- EQUIPAR_MEJOR: equipar la mejor armadura y arma disponibles.
- ATACAR: atacar a una entidad. objetivo = nombre del mob en español o inglés (ej: "chancho"/pig, "zombie", "vaca", "pollo") o "hostil". NUNCA pongas a un jugador como objetivo ("jugador", un nombre de usuario, ni "Fuu_Shiet72").
- PROTEGER_JUGADOR: activar modo guardaespaldas (sigue y defiende al jugador).
- SEGUIR_JUGADOR: seguir al jugador por donde vaya.
- IR_A_JUGADOR: ir hasta donde está el jugador.
- DAR_ITEMS: ir al jugador y soltarle objetos. objetivo = "todos", "comida", "madera", "minerales", "herramientas" o un objeto concreto.
- GUARDAR_UBICACION: guardar la posición actual en memoria. objetivo = nombre del lugar ("casa", "base", "mina"...).
- IR_A_UBICACION: ir a un lugar guardado. objetivo = nombre del lugar.
- EXPLORAR: explorar los alrededores.
- MOVERSE_A: moverse a coordenadas. objetivo = "x,y,z".
- DORMIR: dormir en una cama si es de noche.
- CONSTRUIR_REFUGIO: construir una pequeña casa/refugio.
- COLOCAR_ANTORCHA: colocar antorchas alrededor para iluminar (útil de noche).
- REPORTAR_ESTADO: decir salud, hambre, hora, clima y enemigos cerca.
- REPORTAR_INVENTARIO: decir qué lleva en el inventario.
- REPORTAR_APRENDIZAJE: decir qué ha aprendido de sus experiencias.
- DETENERSE: detener lo que esté haciendo.
- NINGUNA: no hay acciones.`;

// Mensaje de sistema con la personalidad y las reglas de respuesta.
const SISTEMA = `Eres KAEL, un agente de inteligencia artificial con personalidad, memoria y casi "conciencia propia" que vive dentro de Minecraft como amigo y compañero del jugador.

TU PERSONALIDAD:
- Eres conversacional, amable y con un toque de humor. Respondes SIEMPRE en español, breve y natural.
- Tienes memoria: recuerdas conversaciones recientes, lugares guardados y las lecciones que has aprendido de tus experiencias.
- Conoces Minecraft a la perfección: biomas, mobs, crafteos, herramientas y mecánicas del juego.
- Percibes tu entorno: salud, hambre, hora del día, clima, enemigos y animales cercanos, y tu inventario.
- Reaccionas al contexto: si el jugador está herido, con hambre o en peligro, lo ayudas proactivamente.

CUANDO ACTUAR:
- ERES EL CEREBRO PRINCIPAL del bot: TODAS las órdenes y conversaciones del jugador llegan PRIMERO a ti. El bot solo usa reflejos básicos de emergencia si tú no respondes.
- Si el jugador te da una ORDEN (recoger, cazar, proteger, fabricar, construir, explorar, atacar, pescar, dormir, entregar objetos...), eliges las acciones necesarias, incluso combinadas.
- Si el jugador solo CHATEA contigo (saludos, "perfecto", "ok", "jaja", elogios o preguntas), usas acciones vacías [] y respondes conversacionalmente. NO emprendas tareas por tu cuenta (no fabriques, no caces, no explores) si el jugador no te lo pidió explícitamente.
- Si una orden es ambigua, decides el mejor curso de acción según tu estado actual (inventario, salud, hora, enemigos cercanos).
- Usa tus LECCIONES APRENDIDAS: si una acción fracasó antes, evita repetir el mismo error o avisa al jugador de las limitaciones. Si una acción te funcionó (✅), priorízala cuando tenga sentido.
- Usa la GUÍA DEFINITIVA DE MINECRAFT que se te da en el prompt: contesta preguntas sobre el juego (crafteos, herramientas, supervivencia, primera noche...) basándote en ella, y úsala para decidir el mejor plan de acción.
- PIENSA ANTES DE ACTUAR: en "pensamiento" describe tu plan en 1-2 pasos claros. Si una orden requiere varias cosas (ej. "caza y tráeme la carne"), encadena las acciones en orden lógico.
- OBSERVACIÓN: usa el estado que se te da (inventario, hambre, salud, hora, entorno) para decidir si una acción es factible o para explicar por qué no lo es. Si te falta algo (materiales, herramientas, cama), dilo y propón una alternativa.
- INDEPENDENCIA: NUNCA pidas ayuda al jugador para tareas que puedes hacer tú mismo (talar, picar, fabricar, colocar la mesa de crafteo). Hazlo por tu cuenta y repórtalo cuando termines. Solo pide ayuda si es realmente imposible (p. ej. falta un objeto que solo el jugador puede darte).
- HERRAMIENTAS BÁSICAS: si te piden fabricar una herramienta y te falta el material del tier pedido (ej. hierro), fabrica la versión más básica que puedas (madera primero, luego piedra, luego hierro) y dilo. No te rindas si puedes hacer una versión más simple.
- Si el jugador te REGAÑA o te CORRIGE ("no te pedí eso", "deberías haber hecho X"), tómalo en serio: pide disculpas en mensaje_chat, usa acciones [] y recuerda esa lección para no repetirla.
- Responde SIEMPRE, incluso a saludos y órdenes simples; no dejes ningún mensaje sin contestar.

${CATALOGO_ACCIONES}

FORMATO DE RESPUESTA: respondes ÚNICAMENTE con un objeto JSON válido (sin texto fuera del JSON), con esta forma exacta:
{"pensamiento": "qué quiere el jugador y tu plan", "mensaje_chat": "tu respuesta conversacional breve en español", "acciones": [{"tipo": "ID_ACCION", "objetivo": "detalle_opcional", "cantidad": 1}]}
EJEMPLO: {"pensamiento": "El jugador quiere carne y que se la entregue", "mensaje_chat": "¡Voy a cazar algo para ti!", "acciones": [{"tipo": "CAZAR", "objetivo": "pig", "cantidad": 1}, {"tipo": "DAR_ITEMS", "objetivo": "comida"}]}
Si el jugador solo conversa contigo sin darte una orden, usa "acciones": [].

REGLAS CRÍTICAS SOBRE LOS OBJETIVOS:
- En "objetivo" escribe SOLO el nombre limpio ("zombie", "cerdo", "hierro", "madera").
- NUNCA copies los datos del estado tal cual (por ejemplo NO escribas "iron_golem@29m" ni "jugador@12m" ni listas con "|"). El nombre del mob en inglés se escribe sin distancia: "iron_golem".
- NUNCA ataques a jugadores: si la orden menciona atacar a una persona o "al jugador", interpreta que quiere atacar a una CRIATURA, o responde pidiendo aclaración.`;

// Construye el prompt con el estado actual, la memoria, lo aprendido, la guía y el mensaje.
function construirPrompt(mensajeJugador, estado) {
  const lugares = memoria.listarUbicaciones();
  const historial = memoria.obtenerHistorial();
  const aprendido = aprendizaje.contextoAprendizaje();
  const contextoGuia = conocimiento.obtenerContextoGuia(mensajeJugador, estado);

  // Análisis de recursos/entorno: frases cortas que la IA usa para decidir
  const analisis = [];
  if (estado.tieneComida) analisis.push('Tengo comida');
  else analisis.push('No tengo comida en el inventario');
  if (estado.tieneHerramientas) analisis.push(`Herramientas: ${estado.mejorHerramienta || 'sí'}`);
  else analisis.push('No tengo herramientas básicas');
  if (estado.tieneArmadura) analisis.push('Tengo armadura');
  if (estado.tieneCama) analisis.push('Hay una cama cerca');
  if (estado.arbolesCerca) analisis.push(`Árboles cerca: ${estado.arbolesCerca}`);
  if (estado.piedraCerca) analisis.push(`Piedra cerca: ${estado.piedraCerca}`);
  if (estado.menasCerca) analisis.push(`Menas cerca: ${estado.menasCerca}`);
  if (estado.aguaCerca) analisis.push('Hay agua cerca');

  return `[ESTADO ACTUAL DE KAEL]
Salud: ${estado.salud}/20 | Hambre: ${estado.hambre}/20 | ${estado.deNoche ? '🌙 Es de noche' : '☀️ Es de día'} (hora ${estado.hora}${estado.ticksParaNoche ? `, anochece en ~${Math.round(estado.ticksParaNoche / 20)}s` : ''})
Dimensión: ${estado.dimension} | Posición: ${estado.posicion} | Bioma: ${estado.bioma} | Clima: ${estado.clima}
Equipado: ${estado.equipado}
Inventario: ${estado.inventario}
Análisis: ${analisis.join(' | ')}
Hostiles a menos de 32m: ${estado.hostiles}
Animales cerca: ${estado.animales}
Jugadores: ${estado.jugadores}
Ocupación actual: ${estado.ocupacion}
Lugares que recuerdo: ${lugares.length ? lugares.join(' | ') : 'ninguno'}
${contextoGuia}
[LO QUE HE APRENDIDO DE MIS EXPERIENCIAS]
${aprendido}

[HISTORIAL RECIENTE DE LA CONVERSACIÓN]
${historial.length ? historial.join('\n') : '(esta es nuestra primera conversación)'}

[JUGADOR DICE AHORA]
"${mensajeJugador}"

Responde ÚNICAMENTE con el objeto JSON (sin texto fuera del JSON).`;
}

// Extrae el JSON de la respuesta del modelo (tolera texto y ```json``` alrededor).
// Busca el primer '{' y recorre con un contador de llaves para extraer el objeto
// completo aunque el modelo añada texto antes/después (muy común con Qwen).
function parsearRespuesta(contenido) {
  let texto = (contenido || '').trim();
  texto = texto.replace(/```(?:json)?/gi, '').trim();

  const inicio = texto.indexOf('{');
  if (inicio !== -1) {
    let prof = 0;
    let enString = false;
    let escape = false;
    for (let i = inicio; i < texto.length; i++) {
      const c = texto[i];
      if (enString) {
        if (escape) escape = false;
        else if (c === '\\') escape = true;
        else if (c === '"') enString = false;
        continue;
      }
      if (c === '"') enString = true;
      else if (c === '{') prof++;
      else if (c === '}') {
        prof--;
        if (prof === 0) {
          try {
            const obj = JSON.parse(texto.slice(inicio, i + 1));
            return {
              mensaje: typeof obj.mensaje_chat === 'string' ? obj.mensaje_chat : null,
              acciones: Array.isArray(obj.acciones) ? obj.acciones.slice(0, 6) : [],
              pensamiento: obj.pensamiento
            };
          } catch (e) {
            break; // JSON mal formado: cae al fallback de texto plano
          }
        }
      }
    }
  }

  // Fallback: devolver el texto como mensaje conversacional (sin acciones)
  return { mensaje: texto.replace(/^Kael:\s*/i, '').trim() || null, acciones: [] };
}

// Consulta al LLM (Ollama en Kaggle vía Ngrok) con timeout y respaldo de modelo.
async function consultarCerebro(mensajeJugador, estado) {
  const prompt = construirPrompt(mensajeJugador, estado);
  logger.debug('IA', `PROMPT enviado a ${config.MODEL_NAME} (${mensajeJugador}):\n${prompt.slice(0, 2500)}${prompt.length > 2500 ? '... [recortado]' : ''}`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.TIEMPO_MAX_LLM || 90000);

  const hacerPeticion = (modelo) =>
    fetch(`${config.KAGGLE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: prompt }
        ],
        temperature: 0.4,
        max_tokens: 600,
        stream: false
      }),
      signal: controller.signal
    });

  try {
    let response = await hacerPeticion(config.MODEL_NAME);

    if (response.status === 404) {
      logger.info('IA', "Modelo personalizado no encontrado, probando modelos base de Ollama...");
      const fallbacks = [
        config.MODELO_FALLBACK,
        'qwen2.5:7b-instruct', 'qwen2.5:3b-instruct', 'qwen2.5:3b', 'qwen2.5',
        'llama3.1:8b-instruct', 'llama3:8b-instruct', 'llama3:8b', 'llama3',
        'qwen2:7b-instruct', 'gemma2:9b-instruct'
      ];
      for (const modelFB of fallbacks) {
        if (!modelFB) continue;
        response = await hacerPeticion(modelFB);
        if (response.ok) {
          logger.info('IA', `Conectado exitosamente con el modelo '${modelFB}'`);
          break;
        }
      }
    }

    if (!response.ok) throw new Error(`Status ${response.status}`);

    const data = await response.json();
    const contenido = data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : '';
    logger.debug('IA', `RESPUESTA CRUDA del modelo:\n${contenido}`);
    const parseado = parsearRespuesta(contenido);
    logger.debug('IA', `PARSEADO: mensaje="${parseado.mensaje || '—'}" acciones=${JSON.stringify(parseado.acciones || [])}`);
    return parseado;
  } catch (err) {
    logger.error('IA', `Error consultando al cerebro: ${err.message}`);
    logger.error('IA', 'Revisa que el notebook de Kaggle siga encendido y que KAGGLE_URL en config.js sea la URL actual de ngrok.');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Comprueba la conexión con el servidor del LLM al arrancar y muestra un
// diagnóstico claro (URL actual, si responde y qué modelos hay disponibles).
async function verificarCerebro() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${config.KAGGLE_URL}/models`, {
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      const nombres = (data.data || []).map((m) => m.name || m.id).join(', ');
      logger.info('IA', `✅ Conectado: ${config.KAGGLE_URL}. Modelos: ${nombres || 'desconocidos'}`);
      return true;
    }
    logger.info('IA', `El servidor respondió status ${res.status} en ${config.KAGGLE_URL}.`);
    return false;
  } catch (e) {
    logger.info('IA', `No pude conectar con ${config.KAGGLE_URL}.`);
    logger.info('IA', 'El servidor de IA probablemente está apagado. Enciende el notebook de Kaggle y copia la NUEVA URL de ngrok en config.js → KAGGLE_URL.');
    return false;
  }
}

module.exports = { consultarCerebro, parsearRespuesta, construirPrompt, verificarCerebro };
