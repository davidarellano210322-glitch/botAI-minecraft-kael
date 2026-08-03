// 📝 LOGGER DE KAEL — registra todo lo que el bot piensa, decide y hace.
// Escribe en dos lugares:
//   1. logs/kael-YYYY-MM-DD.log  → legible por humanos (también sale por consola)
//   2. logs/eventos.jsonl        → eventos estructurados (para análisis, una línea JSON por evento)
// Niveles: 0 = solo errores, 1 = normal, 2 = debug (todo, incluidas las respuestas crudas de la IA)
const fs = require('fs');
const path = require('path');
const config = require('../config');

const DIR_LOG = path.join(__dirname, '..', 'logs');
const ARCHIVO_JSONL = path.join(DIR_LOG, 'eventos.jsonl');

let nivelActual = config.LOG_NIVEL !== undefined ? config.LOG_NIVEL : 1;

function asegurarDir() {
  try { fs.mkdirSync(DIR_LOG, { recursive: true }); } catch (e) {}
}

function archivoDia() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return path.join(DIR_LOG, `kael-${y}-${m}-${dd}.log`);
}

function marcaTiempo() {
  const d = new Date();
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${h}:${m}:${s}.${ms}`;
}

// Núcleo: escribe una línea con categoría y nivel.
function log(categoria, texto, nivel = 1) {
  if (nivel > nivelActual) return;
  const linea = `[${marcaTiempo()}] [${String(categoria).toUpperCase()}] ${texto}`;
  console.log(linea);
  asegurarDir();
  try { fs.appendFileSync(archivoDia(), linea + '\n', 'utf8'); } catch (e) {}
}

// Atajos por nivel
function debug(categoria, texto) { log(categoria, texto, 2); }
function info(categoria, texto) { log(categoria, texto, 1); }
function error(categoria, texto) { log(categoria, texto, 0); }
function separador(titulo) {
  log('====', `──── ${titulo} ────`, 1);
}

// Evento estructurado para eventos.jsonl (una línea JSON por evento)
function logJSON(categoria, datos) {
  asegurarDir();
  try {
    // Misma hora local que el log legible, para correlacionar ambos archivos
    const cuando = `${marcaTiempo()} ${new Date().toLocaleDateString('es-ES')}`;
    const fila = JSON.stringify({ cuando, categoria, ...datos });
    fs.appendFileSync(ARCHIVO_JSONL, fila + '\n', 'utf8');
  } catch (e) {}
}

function setNivel(n) { nivelActual = n; }
function getNivel() { return nivelActual; }

module.exports = {
  log, debug, info, error, separador, logJSON,
  setNivel, getNivel,
  DIR_LOG, archivoDia
};
