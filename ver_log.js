// 📝 VER LOG DE KAEL — herramienta para inspeccionar los registros del bot.
//
// Uso:
//   node ver_log.js              → últimas 50 líneas del log de hoy
//   node ver_log.js --ultimas N  → últimas N líneas
//   node ver_log.js --seguir     → ver en vivo (tail -f), Ctrl+C para salir
//   node ver_log.js --eventos N  → últimos N eventos estructurados (JSONL)
//   node ver_log.js --archivos   → lista todos los archivos de log
const fs = require('fs');
const path = require('path');
const { DIR_LOG, archivoDia } = require('./src/logger');

function listarArchivos() {
  if (!fs.existsSync(DIR_LOG)) return [];
  return fs.readdirSync(DIR_LOG)
    .filter((f) => f.startsWith('kael-') && f.endsWith('.log'))
    .sort()
    .reverse();
}

function ultimasLineas(archivo, n) {
  if (!fs.existsSync(archivo)) return [];
  const contenido = fs.readFileSync(archivo, 'utf8');
  const lineas = contenido.split('\n').filter((l) => l.trim());
  return lineas.slice(-n);
}

function seguir(archivo) {
  console.log(`📝 Siguiendo ${archivo} (Ctrl+C para salir)...\n`);
  let posicion = 0;
  const tick = () => {
    try {
      if (!fs.existsSync(archivo)) return;
      const stats = fs.statSync(archivo);
      if (stats.size < posicion) posicion = 0; // archivo rotado
      if (stats.size > posicion) {
        const fd = fs.openSync(archivo, 'r');
        const buffer = Buffer.alloc(stats.size - posicion);
        fs.readSync(fd, buffer, 0, buffer.length, posicion);
        fs.closeSync(fd);
        process.stdout.write(buffer.toString('utf8'));
        posicion = stats.size;
      }
    } catch (e) {}
  };
  tick();
  setInterval(tick, 1000);
}

function ultimosEventos(n) {
  const archivo = path.join(DIR_LOG, 'eventos.jsonl');
  if (!fs.existsSync(archivo)) {
    console.log('No existe logs/eventos.jsonl todavía. Ejecuta el bot primero.');
    return;
  }
  const lineas = fs.readFileSync(archivo, 'utf8').split('\n').filter((l) => l.trim());
  for (const linea of lineas.slice(-n)) {
    try {
      console.log(JSON.stringify(JSON.parse(linea)));
    } catch (e) {
      console.log(linea);
    }
  }
}

const args = process.argv.slice(2);
const flagUltimas = args.indexOf('--ultimas');
const flagEventos = args.indexOf('--eventos');
const flagSeguir = args.includes('--seguir');
const flagArchivos = args.includes('--archivos');

if (flagArchivos) {
  console.log('📁 Archivos de log:');
  for (const f of listarArchivos()) console.log('  ' + f);
  console.log('  eventos.jsonl');
  process.exit(0);
}

if (flagEventos !== -1) {
  const n = parseInt(args[flagEventos + 1], 10) || 10;
  ultimosEventos(n);
  process.exit(0);
}

const n = flagUltimas !== -1 ? parseInt(args[flagUltimas + 1], 10) || 50 : 50;
const archivo = archivoDia();
if (!fs.existsSync(archivo)) {
  console.log('No existe log para hoy todavía. Ejecuta el bot primero: node index.js');
  process.exit(0);
}

if (flagSeguir) {
  seguir(archivo);
} else {
  const lineas = ultimasLineas(archivo, n);
  console.log(`📝 Últimas ${lineas.length} líneas de ${archivo}:\n`);
  for (const l of lineas) console.log(l);
}
