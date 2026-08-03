// 🧠 Memoria a largo plazo de Kael.
// Guarda lugares recordados, datos del jugador e historial de conversación,
// y los persiste en disco (memoria.json) para que sobreviva entre sesiones.
const fs = require('fs');
const path = require('path');

const ARCHIVO_MEMORIA = path.join(__dirname, '..', 'memoria.json');
const MAX_HISTORIAL = 14;
const MAX_LECCIONES = 50;
const MAX_EXPERIENCIAS = 80;

class Memoria {
  constructor() {
    this.ubicaciones = {}; // nombre -> { x, y, z }
    this.datosJugador = { nombre: null, ultimaPosicion: null };
    this.historialChat = []; // [{ rol, texto }]
    this.lecciones = []; // [{ texto, tipo, veces, cuando }] (aprendizaje)
    this.experiencias = []; // [{ tipo, objetivo, exito, reporte, cuando }]
    this.stats = {}; // tipo -> { aciertos, fallos }
    this.nombreBot = 'Kael';
    this.cargar();
  }

  cargar() {
    try {
      const data = JSON.parse(fs.readFileSync(ARCHIVO_MEMORIA, 'utf8'));
      this.ubicaciones = data.ubicaciones || {};
      this.datosJugador = data.datosJugador || { nombre: null, ultimaPosicion: null };
      this.lecciones = data.lecciones || [];
      this.experiencias = data.experiencias || [];
      this.stats = data.stats || {};
    } catch (e) {
      // Primera ejecución: no hay memoria todavía
    }
  }

  guardar() {
    try {
      fs.writeFileSync(
        ARCHIVO_MEMORIA,
        JSON.stringify({
          ubicaciones: this.ubicaciones,
          datosJugador: this.datosJugador,
          lecciones: this.lecciones,
          experiencias: this.experiencias,
          stats: this.stats
        }, null, 2)
      );
    } catch (e) {
      console.error('⚠️ No pude guardar la memoria:', e.message);
    }
  }

  // ---- APRENDIZAJE ----

  // Consolida lecciones por categoría (ej. feedback por tipo o fracaso por
  // acción): si ya existe una lección de la misma categoría, actualiza el texto
  // al más reciente y suma veces.
  consolidarLeccion(texto, tipo, categoria) {
    const existente = this.lecciones.find((l) => l.tipo === tipo && l.categoria === categoria);
    if (existente) {
      existente.texto = texto;
      existente.veces++;
      existente.cuando = Date.now();
    } else {
      this.lecciones.push({ texto, tipo: tipo || 'general', categoria: categoria || 'general', veces: 1, cuando: Date.now() });
      if (this.lecciones.length > MAX_LECCIONES) this.lecciones.shift();
    }
    this.guardar();
  }

  obtenerLecciones(limite = 5) {
    // Prioridad: 1) feedback del jugador (lo que Kael debe respetar sí o sí),
    // 2) ÉXITOS (lo que le funciona: refuerza su confianza y le dice qué
    //    acciones priorizar), 3) fracasos (para no repetir errores).
    const prioridad = (l) =>
      l.tipo === 'feedback' ? 0 :
      l.tipo === 'exito' ? 1 : 2;
    const priorizadas = [...this.lecciones].sort((a, b) => {
      const pa = prioridad(a);
      const pb = prioridad(b);
      if (pa !== pb) return pa - pb;
      // Dentro del mismo tipo, las más repetidas primero (indican patrones),
      // y las más recientes después.
      if (b.veces !== a.veces) return b.veces - a.veces;
      return b.cuando - a.cuando;
    });
    return priorizadas.slice(0, limite);
  }

  // Registra una experiencia de acción (éxito/fracaso) y actualiza estadísticas.
  registrarExperiencia(exp) {
    this.experiencias.push(exp);
    if (this.experiencias.length > MAX_EXPERIENCIAS) this.experiencias.shift();
    const s = this.stats[exp.tipo] || { aciertos: 0, fallos: 0 };
    if (exp.exito) s.aciertos++;
    else s.fallos++;
    this.stats[exp.tipo] = s;
    this.guardar();
  }

  obtenerStats() {
    return this.stats;
  }

  guardarUbicacion(nombre, pos) {
    const clave = nombre.trim().toLowerCase();
    this.ubicaciones[clave] = {
      x: Math.floor(pos.x),
      y: Math.floor(pos.y),
      z: Math.floor(pos.z)
    };
    this.guardar();
    return clave;
  }

  obtenerUbicacion(nombre) {
    return this.ubicaciones[(nombre || '').trim().toLowerCase()];
  }

  listarUbicaciones() {
    return Object.entries(this.ubicaciones).map(([nombre, p]) => `${nombre} (${p.x},${p.y},${p.z})`);
  }

  recordarJugador(nombre, pos) {
    this.datosJugador.nombre = nombre;
    if (pos) {
      this.datosJugador.ultimaPosicion = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
    }
    this.guardar();
  }

  recordarMensaje(rol, texto) {
    this.historialChat.push({ rol, texto });
    if (this.historialChat.length > MAX_HISTORIAL) this.historialChat.shift();
  }

  obtenerHistorial() {
    return this.historialChat.slice(-6).map(
      (m) => `${m.rol === 'jugador' ? 'Jugador' : this.nombreBot}: ${m.texto}`
    );
  }
}

module.exports = new Memoria();
