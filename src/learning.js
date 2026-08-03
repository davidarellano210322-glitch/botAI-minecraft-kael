// 🧠 APRENDIZAJE POR EXPERIENCIA
// Kael registra cada acción ejecutada, detecta éxitos y fracasos, acumula
// estadísticas y extrae "lecciones" que se inyectan en el prompt del cerebro.
// Así, sin necesidad de re-entrenar el modelo, Kael "aprende sola": la IA
// recibe su propio historial de experiencias y decide mejor cada vez.
const memoria = require('./memory');

// Frases típicas de fracaso en los reportes de acciones
const FRASES_FRACASO = [
  'no encontr', 'no tengo', 'no pude', 'no sé', 'no veo', 'se me escapó',
  'no conseguí', 'no hay', 'no puedo', 'no recuerdo', 'busqué', 'fracas',
  'no existe'
];

// Tareas que Kael puede practicar cuando se queda solo en el mundo
const TAREAS_PRACTICA = [
  { tipo: 'PICAR_MADERA', cantidad: 2 },
  { tipo: 'PICAR_PIEDRA', cantidad: 2 },
  { tipo: 'MINAR', objetivo: 'coal', cantidad: 1 },
  { tipo: 'MINAR', objetivo: 'iron', cantidad: 1 },
  { tipo: 'CAZAR', objetivo: 'animal', cantidad: 1 },
  { tipo: 'EXPLORAR' }
];

// Registra el resultado de una acción: actualiza estadísticas y guarda una
// lección (de fracaso O de éxito) que el cerebro podrá leer más adelante.
// Las lecciones se CONSOLIDAN por acción (tipo+objetivo), así un mismo error
// repetido suma `veces` en una sola lección en lugar de duplicarse.
function registrarResultado(paso, reporte) {
  const tipo = paso.tipo || 'DESCONOCIDO';
  const objetivo = paso.objetivo || '';
  const texto = (reporte || '').trim();

  // Sin reporte (acción NINGUNA o interrumpida) no aporta una experiencia real
  if (!texto || tipo === 'NINGUNA') return;

  const exito = !FRASES_FRACASO.some((f) => texto.toLowerCase().includes(f));

  memoria.registrarExperiencia({
    tipo,
    objetivo,
    exito,
    reporte: texto.slice(0, 150),
    cuando: Date.now()
  });

  const sufijo = objetivo ? ` (${objetivo})` : '';
  const categoria = `${exito ? 'exito' : 'fracaso'}:${tipo}:${objetivo || 'general'}`;
  const leccion = exito
    ? `Aprendí que ${tipo}${sufijo} funciona: ${texto}`
    : `Intento de ${tipo}${sufijo} fallido: ${texto}`;

  // Consolidar: si ya hay una lección de la misma acción, actualiza el texto
  // al más reciente y suma `veces` (así el prompt muestra lo más actual y las
  // repeticiones no inundan la memoria).
  memoria.consolidarLeccion(leccion, exito ? 'exito' : tipo, categoria);
}

// Elige qué tarea practicar: primero la más fallada (para mejorar), si no
// cualquiera de las tareas de práctica.
function elegirTareaParaPracticar() {
  const stats = memoria.obtenerStats();
  const conDatos = TAREAS_PRACTICA.filter((t) => stats[t.tipo]);
  if (conDatos.length) {
    conDatos.sort((a, b) => (stats[b.tipo].fallos || 0) - (stats[a.tipo].fallos || 0));
    return conDatos[0];
  }
  return TAREAS_PRACTICA[Math.floor(Math.random() * TAREAS_PRACTICA.length)];
}

// ---------------------------------------------------------------------------
// APRENDIZAJE POR FEEDBACK DEL JUGADOR
// ---------------------------------------------------------------------------

// Normaliza el texto: minúsculas y sin acentos (para comparar frases con 'no te
// pedí' aunque el jugador escriba 'no te pedi' o viceversa).
const quitarAcentos = (s) =>
  (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Frases de REGAÑO. Solo se usan frases que apuntan directamente al bot
// ("no te pedí", "no debiste", "no hagas"...) para evitar falsos positivos
// como "no quise romperlo" (el jugador habla de sí mismo) o "está mal el clima".
const FRASES_REGARIO = [
  'no te pedi', 'no te pido', 'no te dije', 'no te he pedido',
  'no debiste', 'no debias', 'no hagas', 'no lo hagas', 'no vuelvas a',
  'deja de hacer', 'no me preguntaste', 'no me pediste', 'te dije que no',
  'por que hiciste', 'para que hiciste'
];

// Frases de CORRECCIÓN (enseñar al bot cómo hacerlo). Se excluyen frases
// neutrales o elogios: "la próxima semana", "recuerda que...", "así es como...",
// "¡así se hace!" (elogio, no corrección).
const FRASES_CORRECCION = [
  'deberias haber', 'deberias hacer', 'deberias hacerlo', 'deberias haberlo',
  'no deberias hacer', 'mejor hubieras', 'la proxima vez', 'hazlo asi',
  'tienes que aprender', 'aprende que', 'cuando te pida', 'cuando te diga'
];

// Verbos de acción: 'deberías' suelto solo cuenta como corrección si acompaña
// a un verbo de acción ("deberías traerme madera"), no a una sugerencia cariñosa
// ("deberías comer algo").
const VERBOS_ACCION = [
  'haber', 'haberme', 'haberlo', 'haberla', 'hacer', 'hacerlo', 'hacerla',
  'hacerme', 'traer', 'traerme', 'conseguir', 'conseguirme', 'buscar', 'cazar',
  'minar', 'construir', 'proteger', 'seguir', 'ayudar', 'ayudarme', 'dar',
  'darme', 'dejar', 'venir', 'ir', 'pescar', 'plantar', 'recoger', 'cortar',
  'talar', 'fabricar', 'equipar', 'defender', 'dormir', 'guardar', 'avisar'
];

// Clasifica el mensaje del jugador como feedback (regaño y/o corrección).
// Devuelve null si no es feedback. Las frases están normalizadas sin acentos.
function clasificarFeedback(mensaje) {
  const m = quitarAcentos(mensaje);
  const regano = FRASES_REGARIO.some((f) => m.includes(f));
  let correccion = FRASES_CORRECCION.some((f) => m.includes(f));
  // "deberías" suelto solo es corrección si acompaña un verbo de acción
  // (evita falsos positivos tipo "deberías comer algo")
  if (!correccion && m.includes('deberias') && VERBOS_ACCION.some((v) => m.includes(v))) {
    correccion = true;
  }
  if (regano && correccion) return 'regaño_correccion';
  if (regano) return 'regaño';
  if (correccion) return 'correccion';
  return null;
}

// Registra el feedback como lección consolidada, vinculándolo a la última acción
// de Kael SOLO si fue reciente (< 5 min), para que la IA entienda qué molestó.
function registrarFeedback(mensaje, ultimaAccion) {
  const tipo = clasificarFeedback(mensaje);
  if (!tipo) return null;

  const reciente =
    ultimaAccion && ultimaAccion.cuando && Date.now() - ultimaAccion.cuando < 5 * 60 * 1000;
  const accion = reciente
    ? ` (relacionado con la acción ${ultimaAccion.tipo}${ultimaAccion.objetivo ? ' ' + ultimaAccion.objetivo : ''})`
    : '';
  const leccion =
    tipo === 'regaño'
      ? `El jugador me regañó por lo que hice${accion}: "${mensaje}". La próxima vez no repito ese comportamiento.`
      : tipo === 'correccion'
        ? `El jugador me corrigió${accion}: "${mensaje}". La próxima vez hago lo que me dice.`
        : `El jugador me regañó y me corrigió${accion}: "${mensaje}". Aprendo de esto y cambio mi comportamiento.`;

  // Consolidar por tipo + acción relacionada (ej. "regaño:PICAR_MADERA"): los
  // regaños sobre temas distintos persisten ("ir aprendiendo"), y las variantes
  // del mismo tema solo incrementan el contador sin inundar la memoria.
  const accionTipo = reciente && ultimaAccion.tipo ? ultimaAccion.tipo : 'general';
  memoria.consolidarLeccion(leccion, 'feedback', `${tipo}:${accionTipo}`);
  return leccion;
}

// Bloque de texto con lo aprendido, para insertar en el prompt del cerebro.
// Mezcla estadísticas, éxitos y fracasos para que la IA sepa qué le funciona
// y qué le falla.
function contextoAprendizaje() {
  const stats = memoria.obtenerStats();
  const lecciones = memoria.obtenerLecciones(10);
  const lineas = [];
  const tareas = Object.entries(stats);
  if (tareas.length) {
    lineas.push('Experiencia acumulada: ' + tareas
      .map(([t, s]) => `${t} (${s.aciertos}✓/${s.fallos}✗)`)
      .join(', '));
  }
  for (const l of lecciones) {
    // Marcar éxitos y fracasos para que la IA distinga qué funciona de qué no
    const marca = l.tipo === 'exito' ? '✅' : l.tipo === 'feedback' ? '👤' : '❌';
    lineas.push(`- ${marca} ${l.texto}`);
  }
  return lineas.length ? lineas.join('\n') : 'Aún no tengo experiencias propias.';
}

module.exports = {
  registrarResultado,
  elegirTareaParaPracticar,
  contextoAprendizaje,
  clasificarFeedback,
  registrarFeedback
};
