// Utilidades compartidas por todos los módulos de Kael.

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Resumen legible del inventario: "12x Piedra, 4x Madera de roble"
function resumenInventario(bot) {
  const items = bot.inventory.items();
  if (!items.length) return 'vacío';
  const conteo = {};
  for (const item of items) {
    const nombre = item.displayName || item.name;
    conteo[nombre] = (conteo[nombre] || 0) + item.count;
  }
  return Object.entries(conteo)
    .map(([nombre, cantidad]) => `${cantidad}x ${nombre}`)
    .join(', ');
}

// ¿Es de noche? (13000 a 23000 ticks = noche completa)
function esDeNoche(bot) {
  const t = bot.time ? bot.time.timeOfDay : 0;
  return t > 13000 && t < 23000;
}

// Nivel de material de un item (netherite > diamante > hierro > ...)
function tierItem(nombre) {
  if (!nombre) return 0;
  if (nombre.includes('netherite')) return 5;
  if (nombre.includes('diamond')) return 4;
  if (nombre.includes('iron')) return 3;
  if (nombre.includes('stone')) return 2;
  if (nombre.includes('golden') || nombre.includes('gold_')) return 2;
  if (nombre.includes('chainmail')) return 1;
  if (nombre.includes('leather') || nombre.includes('wooden')) return 1;
  return 0;
}

module.exports = { esperar, resumenInventario, esDeNoche, tierItem };
