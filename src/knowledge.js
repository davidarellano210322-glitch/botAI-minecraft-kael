// 📚 MOTOR DE CONOCIMIENTO (RAG LOCAL DE LA GUÍA DEFINITIVA DE MINECRAFT)
// Carga `guia_minecraft.json` y busca fragmentos clave según la consulta del jugador
// o el estado del bot para inyectar en el prompt del LLM (Cerebro).
// Busca ignorando acentos, amplía la consulta con sinónimos y extrae los
// CONSEJO/NOTA de la guía como "guía rápida" que Kael siempre tiene a mano.

const fs = require('fs');
const path = require('path');

const ARCHIVO_GUIA = path.join(__dirname, '..', 'guia_minecraft.json');

// Quita acentos y pasa a minúsculas (para que "fabricar" matchee "fabricá",
// "craftear" en la guía, etc.) y separa en palabras.
const quitarAcentos = (s) =>
  (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Sinónimos habituales de los jugadores → vocabulario usado en la guía.
// Amplían la consulta para que una orden como "tala árboles" encuentre la
// página que habla de madera/troncos.
const SINONIMOS = {
  fabricar: ['fabricar', 'craftear', 'craft', 'crear', 'hacer', 'mesa'],
  craftear: ['fabricar', 'craftear', 'craft', 'crear', 'mesa'],
  madera: ['madera', 'arbol', 'arboles', 'tronco', 'troncos', 'talar', 'hacha'],
  talar: ['madera', 'arbol', 'arboles', 'tronco', 'troncos', 'hacha'],
  picar: ['minar', 'picar', 'excavar', 'cavar', 'pico', 'piedra'],
  minar: ['minar', 'picar', 'excavar', 'cavar', 'pico', 'mina'],
  piedra: ['piedra', 'roca', 'cobble', 'pico'],
  cazar: ['cazar', 'caza', 'carne', 'animal', 'animales'],
  comer: ['comer', 'comida', 'hambre', 'alimento', 'alimentarse', 'carne'],
  noche: ['noche', 'dormir', 'cama', 'oscuridad', 'monstruos', 'refugio', 'casa'],
  dormir: ['dormir', 'noche', 'cama', 'monstruos'],
  refugio: ['refugio', 'casa', 'construir', 'construccion', 'proteger', 'noche'],
  construir: ['construir', 'construccion', 'casa', 'refugio', 'edificar'],
  casa: ['casa', 'refugio', 'construir', 'noche'],
  atacar: ['atacar', 'pelear', 'luchar', 'combate', 'combatir', 'defender', 'espada'],
  defender: ['defender', 'proteger', 'atacar', 'combate', 'armadura'],
  monstruo: ['monstruo', 'monstruos', 'enemigo', 'enemigos', 'hostil', 'hostiles', 'noche'],
  enemigo: ['enemigo', 'enemigos', 'monstruos', 'hostil', 'hostiles'],
  curar: ['curar', 'curacion', 'salud', 'vida', 'comer', 'comida'],
  salud: ['salud', 'vida', 'curar', 'comer', 'comida'],
  herramienta: ['herramienta', 'herramientas', 'pico', 'hacha', 'pala', 'espada', 'fabricar'],
  inventario: ['inventario', 'objetos', 'guardar', 'almacenar', 'cofre']
};

// Normaliza el texto de una página para buscar (sin acentos).
const normalizarTexto = (t) => quitarAcentos(t);

class ConocimientoGuia {
  constructor() {
    this.paginas = [];
    this.consejos = [];
    this.cargar();
  }

  cargar() {
    try {
      if (fs.existsSync(ARCHIVO_GUIA)) {
        this.paginas = JSON.parse(fs.readFileSync(ARCHIVO_GUIA, 'utf8'));
        console.log(`📚 [CONOCIMIENTO] Guía Definitiva de Minecraft cargada con éxito (${this.paginas.length} páginas).`);
        this.extraerConsejos();
      } else {
        console.warn('⚠️ No se encontró guia_minecraft.json. El bot funcionará con conocimiento base.');
      }
    } catch (err) {
      console.error('⚠️ Error al cargar la guía definitiva:', err.message);
    }
  }

  // Extrae los CONSEJO/NOTA/PRECAUCIÓN de la guía como frases cortas y únicas.
  // Es la "guía rápida" que Kael siempre lleva en el prompt (aunque la búsqueda
  // puntual no encuentre nada, siempre tiene consejos útiles a mano).
  extraerConsejos() {
    const vistos = new Set();
    const consejos = [];
    const marcador = /\b(CONSEJO|NOTA|PRECAUCIÓN|ADVERTENCIA|TRUCO)\b/gi;
    for (const p of this.paginas) {
      // Saltar portada, copyright, índice e introducción (páginas 1-14): ruido
      if (p.pagina <= 14) continue;
      const texto = p.texto;
      marcador.lastIndex = 0; // reiniciar: el regex global no debe arrastrar estado entre páginas
      let m;
      while ((m = marcador.exec(texto)) !== null && consejos.length < 12) {
        const bloque = texto.slice(m.index + m[0].length).replace(/\s+/g, ' ').trim();
        const trozo = bloque.slice(0, 230);
        const corte = trozo.lastIndexOf('. ');
        const frase = (corte > 60 ? trozo.slice(0, corte + 1) : trozo).trim();
        // Descartar restos del índice y frases incompletas
        if (
          frase.length > 40 &&
          !/\b(Capítulo|CApíTULO|En conclusión|Trucos|índice|vista al contenido)\b/.test(frase) &&
          !vistos.has(frase.slice(0, 60))
        ) {
          vistos.add(frase.slice(0, 60));
          consejos.push(frase);
        }
      }
    }
    this.consejos = consejos
      .map((c) => c.replace(/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?=\s+[A-ZÁÉÍÓÚÑ])/, '').trim())
      .filter((c) => c.length > 40)
      .slice(0, 12);
  }

  // Amplía una consulta con sinónimos y formas singular/plural.
  expandirTerminos(consulta) {
    const q = quitarAcentos(consulta);
    const palabras = q
      .replace(/[^a-z0-9ñ\s]/gi, ' ')
      .split(/\s+/)
      .filter((p) => p.length > 3);
    const terminos = new Set();
    for (const p of palabras) {
      terminos.add(p);
      if (p.endsWith('es')) terminos.add(p.slice(0, -2)); // arboles -> arbol
      else if (p.endsWith('s')) terminos.add(p.slice(0, -1)); // arbols -> arbol
      if (SINONIMOS[p]) SINONIMOS[p].forEach((t) => terminos.add(t));
    }
    return [...terminos].filter(Boolean);
  }

  // Busca los fragmentos de la guía más relevantes para un tema o pregunta.
  buscarFragmentos(query, maxFragmentos = 3) {
    if (!this.paginas.length || !query) return [];

    const terminos = this.expandirTerminos(query);
    if (!terminos.length) return [];

    const resultados = this.paginas.map((page) => {
      const txt = normalizarTexto(page.texto);
      let puntaje = 0;
      for (const t of terminos) {
        const ocurrencias = (txt.match(new RegExp(t, 'g')) || []).length;
        // Las palabras más específicas (6+ letras) valen más que las cortas
        puntaje += ocurrencias * (t.length >= 6 ? 2 : 1);
      }
      return { pagina: page.pagina, texto: page.texto, puntaje };
    });

    resultados.sort((a, b) => b.puntaje - a.puntaje);
    return resultados.filter((r) => r.puntaje > 0).slice(0, maxFragmentos);
  }

  // Bloque de "guía rápida": consejos de la guía, siempre inyectado.
  obtenerGuiaRapida(max = 5) {
    if (!this.consejos.length) return '';
    const seleccion = this.consejos.slice(0, max);
    const lineas = seleccion.map((c) => `• ${c.trim()}`);
    return `[GUÍA RÁPIDA (consejos de la Guía Definitiva de Minecraft)]\n${lineas.join('\n')}`;
  }

  // Genera el bloque completo de conocimiento de la guía para el prompt del LLM:
  // fragmentos relevantes (buscados por el mensaje del jugador Y por el estado
  // del bot) + la guía rápida con consejos, que siempre se incluye.
  obtenerContextoGuia(mensajeJugador, estado) {
    if (!this.paginas.length) return '';

    let consulta = mensajeJugador || '';
    const e = estado || {};
    // Señales del estado: la guía se consulta también por lo que le pasa al bot
    if (e.deNoche) consulta += ' noche dormir cama monstruos refugio';
    if (e.salud < 10) consulta += ' salud curar comer comida';
    if (e.hambre < 8) consulta += ' comer comida hambre cazar';
    if (e.hostiles) consulta += ' atacar defender pelear monstruos';
    if (e.bioma) consulta += ' ' + e.bioma;

    const fragmentos = this.buscarFragmentos(consulta, 3);
    const bloques = [];
    if (fragmentos.length) {
      bloques.push('[CONOCIMIENTO DE LA GUÍA DEFINITIVA DE MINECRAFT]');
      bloques.push(
        fragmentos
          .map((f) => `• [Guía Pág. ${f.pagina}]: ${f.texto.replace(/\s+/g, ' ').trim().slice(0, 400)}...`)
          .join('\n')
      );
    }
    const rapida = this.obtenerGuiaRapida(4);
    if (rapida) bloques.push(rapida);
    return bloques.length ? '\n' + bloques.join('\n') + '\n' : '';
  }
}

module.exports = new ConocimientoGuia();
