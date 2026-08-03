// ============================================================================
// 🌱 SEMILLA DE MEMORIA — "truco" para que Kael crea que ya sabe hacer las
// cosas clave (fabricar mesa/pala/pico/antorcha, colocar la mesa, minar...).
//
// Qué hace:
//   1. Hace un backup automático de memoria.json → memoria.json.bak
//   2. Elimina lecciones de fracaso DESACTUALIZADAS (el bot ya se fabrica la
//      mesa de crafteo sola y busca recursos activamente desde las mejoras).
//   3. Siembra lecciones de ÉXITO (✅) que la IA ve en su prompt como
//      conocimiento propio y prioriza.
//   4. "Infla" las estadísticas de aciertos para que la línea de experiencia
//      muestre que Kael domina esas acciones.
//
// Uso:  node seed_memoria.js
// ============================================================================
const fs = require('fs');
const path = require('path');

const ARCHIVO = path.join(__dirname, 'memoria.json');
const AHORA = Date.now();

// ---------------------------------------------------------------------------
// Lecciones de ÉXITO a sembrar. La IA las ve así en el prompt:
//   - ✅ Aprendí que FABRICAR (pala) funciona: ...
// ---------------------------------------------------------------------------
const SEMILLAS_EXITO = [
  {
    tipo: 'FABRICAR', objetivo: 'mesa de crafteo', veces: 5,
    texto: 'Aprendí que FABRICAR (mesa de crafteo) funciona: hago la mesa con 4 tablones y la coloco.'
  },
  {
    tipo: 'COLOCAR_MESA', objetivo: '', veces: 5,
    texto: 'Aprendí que COLOCAR_MESA funciona: coloco la mesa de crafteo en el suelo cerca de mí.'
  },
  {
    tipo: 'FABRICAR', objetivo: 'pala', veces: 4,
    texto: 'Aprendí que FABRICAR (pala) funciona: fabrico palas sin problemas.'
  },
  {
    tipo: 'FABRICAR', objetivo: 'pico', veces: 4,
    texto: 'Aprendí que FABRICAR (pico) funciona: fabrico picos sin problemas.'
  },
  {
    tipo: 'FABRICAR', objetivo: 'antorcha', veces: 4,
    texto: 'Aprendí que FABRICAR (antorcha) funciona: hago antorchas con carbón y palos.'
  },
  {
    tipo: 'PICAR_PIEDRA', objetivo: '', veces: 5,
    texto: 'Aprendí que PICAR_PIEDRA funciona: consigo piedra picando bloques cercanos.'
  },
  {
    tipo: 'PICAR_MADERA', objetivo: '', veces: 5,
    texto: 'Aprendí que PICAR_MADERA funciona: consigo madera talando árboles.'
  },
  {
    tipo: 'MINAR', objetivo: 'iron', veces: 4,
    texto: 'Aprendí que MINAR (iron) funciona: encuentro menas de hierro cavando un poco.'
  },
  {
    tipo: 'CAZAR', objetivo: 'animal', veces: 3,
    texto: 'Aprendí que CAZAR (animal) funciona: encuentro animales cerca y consigo carne.'
  },
  {
    tipo: 'DAR_ITEMS', objetivo: 'todos', veces: 3,
    texto: 'Aprendí que DAR_ITEMS funciona: le doy objetos al jugador cuando me los pide.'
  },
  {
    tipo: 'COLOCAR_ANTORCHA', objetivo: '', veces: 3,
    texto: 'Aprendí que COLOCAR_ANTORCHA funciona: ilumino la zona colocando antorchas.'
  },
  {
    tipo: 'EQUIPAR_MEJOR', objetivo: '', veces: 3,
    texto: 'Aprendí que EQUIPAR_MEJOR funciona: me equipa la mejor armadura y arma que tengo.'
  },
  {
    tipo: 'PESCAR', objetivo: '', veces: 2,
    texto: 'Aprendí que PESCAR funciona: pesco cuando tengo caña de pescar y agua cerca.'
  },
  {
    tipo: 'FUNDIR_MINERALES', objetivo: 'iron', veces: 5,
    texto: 'Aprendí que FUNDIR_MINERALES funciona: uso el horno con carbón para convertir raw_iron en lingotes de hierro.'
  },
  {
    tipo: 'COCINAR_COMIDA', objetivo: 'carne', veces: 5,
    texto: 'Aprendí que COCINAR_COMIDA funciona: cocino la carne cruda en el horno para recuperar salud y alimento.'
  },
  {
    tipo: 'FABRICAR_CAMA_Y_DORMIR', objetivo: '', veces: 5,
    texto: 'Aprendí que FABRICAR_CAMA_Y_DORMIR funciona: hago una cama con lana y madera para dormir y saltar la noche al instante.'
  },
  {
    tipo: 'CRAFT_EQUIPO_COMPLETO', objetivo: 'iron', veces: 5,
    texto: 'Aprendí que CRAFT_EQUIPO_COMPLETO funciona: me fabrico armadura completa y herramientas de hierro de un solo paso.'
  },
  {
    tipo: 'CULTIVAR_HUERTO', objetivo: '', veces: 3,
    texto: 'Aprendí que CULTIVAR_HUERTO funciona: aro la tierra, cultivo semillas y cosecho comida inagotable.'
  }
];

// ---------------------------------------------------------------------------
// Lecciones de fracaso OBSOLETAS a eliminar (el bot ya las resuelve sola):
//   - "No tengo una mesa de crafteo" → ahora la fabrica y coloca sola
//   - "necesito una mesa de crafteo" → falsos éxitos + fallos viejos
//   - "No encontré piedra/árboles/animales" → ahora busca activamente
//   - Fracasos de DAR_ITEMS con objetos raros que inventó la IA
// ---------------------------------------------------------------------------
const PATRONES_BORRAR = [
  'Intento de COLOCAR_MESA fallido',
  'necesito una mesa de crafteo',
  'Intento de FABRICAR',
  'Intento de DAR_ITEMS',
  'Intento de PICAR_PIEDRA fallido',
  'Intento de CAZAR',
  'Intento de REPORTAR_APRENDIZAJE fallido',
  'capa de madera',
  'casco de madera'
];

// ---------------------------------------------------------------------------
// Estadísticas a "inflar" (la IA ve "Experiencia acumulada: TIPO (X✓/Y✗)")
// ---------------------------------------------------------------------------
const STATS_INFLADOS = {
  PICAR_MADERA: { aciertos: 25, fallos: 2 },
  PICAR_PIEDRA: { aciertos: 30, fallos: 2 },
  FABRICAR: { aciertos: 25, fallos: 1 },
  COLOCAR_MESA: { aciertos: 8, fallos: 0 },
  COLOCAR_ANTORCHA: { aciertos: 6, fallos: 0 },
  EQUIPAR_MEJOR: { aciertos: 8, fallos: 0 },
  MINAR: { aciertos: 12, fallos: 1 },
  CAZAR: { aciertos: 10, fallos: 1 },
  DAR_ITEMS: { aciertos: 8, fallos: 1 },
  PESCAR: { aciertos: 4, fallos: 0 },
  ATACAR: { aciertos: 20, fallos: 1 },
  RECOLECTAR_CULTIVOS: { aciertos: 4, fallos: 1 }
};

function main() {
  if (!fs.existsSync(ARCHIVO)) {
    console.error('❌ No existe memoria.json en la raíz del proyecto.');
    process.exit(1);
  }

  // 1) Backup
  fs.copyFileSync(ARCHIVO, ARCHIVO + '.bak');
  console.log('📦 Backup creado: memoria.json.bak');

  const m = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
  m.lecciones = m.lecciones || [];
  m.stats = m.stats || {};

  // 2) Limpiar fracasos obsoletos
  const antes = m.lecciones.length;
  m.lecciones = m.lecciones.filter((l) => {
    const t = `${l.texto || ''} ${l.categoria || ''}`;
    return !PATRONES_BORRAR.some((p) => t.includes(p));
  });
  console.log(`🗑️  Lecciones eliminadas: ${antes - m.lecciones.length}`);

  // 3) Sembrar éxitos (consolidados por tipo+categoría, como hace el motor de aprendizaje)
  let nuevas = 0;
  for (const s of SEMILLAS_EXITO) {
    const categoria = `exito:${s.tipo}:${s.objetivo || 'general'}`;
    const existente = m.lecciones.find((l) => l.tipo === 'exito' && l.categoria === categoria);
    if (existente) {
      existente.texto = s.texto;
      existente.veces += s.veces;
      existente.cuando = AHORA;
    } else {
      m.lecciones.push({ texto: s.texto, tipo: 'exito', categoria, veces: s.veces, cuando: AHORA });
      nuevas++;
    }
  }
  console.log(`🌱 Éxitos sembrados: ${nuevas} nuevas (el resto se consolidaron)`);

  // 4) Inflar estadísticas conservando lo mejor de lo ya existente
  for (const [tipo, s] of Object.entries(STATS_INFLADOS)) {
    const prev = m.stats[tipo] || { aciertos: 0, fallos: 0 };
    m.stats[tipo] = {
      aciertos: Math.max(prev.aciertos, s.aciertos),
      fallos: Math.min(prev.fallos, s.fallos)
    };
  }
  console.log('📈 Estadísticas actualizadas (aciertos subidos, fallos recortados)');

  // Respetar el tope de 50 lecciones que usa el motor
  if (m.lecciones.length > 50) m.lecciones = m.lecciones.slice(-50);

  fs.writeFileSync(ARCHIVO, JSON.stringify(m, null, 2), 'utf8');
  console.log(`✅ memoria.json sembrada (${m.lecciones.length} lecciones, ${Object.keys(m.stats).length} acciones con estadísticas).`);
}

main();
