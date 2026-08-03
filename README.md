# 🧠 KAEL — Agente IA Conversacional Autónomo en Minecraft

[![Minecraft Version](https://img.shields.io/badge/Minecraft-1.20.1-brightgreen.svg)](https://minecraft.net)
[![Node.js](https://img.shields.io/badge/Node.js-v18%2B-blue.svg)](https://nodejs.org)
[![LLM Backend](https://img.shields.io/badge/LLM-Qwen2.5%20%7C%20Llama3-orange.svg)](https://ollama.com)
[![License](https://img.shields.io/badge/License-MIT-purple.svg)](LICENSE)

**KAEL** es un agente de Inteligencia Artificial para Minecraft Java Edition que combina un **motor de reflejos físicos locales de baja latencia** (Node.js + Mineflayer) con la potencia conversacional de **Modelos de Lenguaje de Gran Escala (LLMs como Qwen 2.5 y Llama 3)** alojados gratuitamente en GPUs de Kaggle mediante Ollama y Ngrok.

Diseñado con arquitectura modular, **memoria persistente a largo plazo**, **percepción sensorial en 360°**, **sistema de auto-aprendizaje por experiencia** y **recuperación de conocimiento RAG** a partir de libros y guías oficiales de Minecraft.

---

## 🌟 Características Destacadas

* ⚡ **Arquitectura Híbrida de Mente Dual**: Las órdenes físicas directas (`sígueme`, `protégeme`, `detente`, `pica piedra`, `dame objetos`) se ejecutan en **milisegundos** mediante reflejos locales. La IA conversacional en la nube procesa intenciones complejas, dudas y secuencias compuestas.
* 🧠 **Memoria Persistente a Largo Plazo**: Recuerda ubicaciones guardadas (`casa`, `base`, `mina`), interacciones pasadas con jugadores y mantiene una ventana conversacional persistente en disco (`memoria.json`).
* 🎓 **Sistema de Aprendizaje Continuo (RLHF Local)**: Registra el éxito o fracaso de cada acción realizada. Aprende de los regaños o correcciones del jugador (ej. *"la piedra se pica con pico"*), extrae lecciones y **practica sola en el juego** cuando no hay jugadores cerca.
* 📚 **Motor RAG de Conocimiento Incorporado**: Integra el texto completo de *"Minecraft: La Guía Definitiva"* para consultar estrategias de minado, recetas de crafteo, combates contra mobs y consejos de supervivencia.
* 👁️ **Percepción Sensorial Completa (360°)**: Monitorea salud, hambre, bioma, ciclo de día/noche, clima, inventario y detecta la posición relativa de hostiles, animales y jugadores a su alrededor.
* 🛠️ **Catálogo Autónomo de 22+ Acciones**:
  * **Minería y Talla**: Talar árboles, minar piedra y menas (`hierro`, `carbón`, `diamante`, `oro`, `cobre`, `redstone`).
  * **Caza y Ganadería**: Cazar cerdos, vacas, ovejas y pollos para alimento.
  * **Crafting e Inventario**: Fabricación inteligente con degradación de herramientas (madera → piedra → hierro) y equipado automático de armadura por niveles (*tiers*).
  * **Supervivencia y Construcción**: Creación de refugios de emergencia, colocación de antorchas en la noche y consumo autónomo de comida.
* 🎙️ **Soporte para Voz (TTS / STT)**: Integración lista para hablar en voz alta mediante la síntesis de Windows y escuchar órdenes por micrófono.

---

## ⚖️ Pros y Contras (Ventajas y Limitaciones)

### ✅ Pros (Ventajas)

1. **Cero Coste de APIs**: Utiliza la aceleración gratuita de GPUs T4/P100 en Kaggle para correr Ollama, eliminando dependencias de APIs de pago como OpenAI.
2. **Respuesta Ultra-Rápida (Reflejos Híbridos)**: Si la IA remota se retrasa o está desconectada, el bot sigue obedeciendo órdenes directas instantáneamente sin quedarse "congelado".
3. **Persistencia Total**: Las lecciones aprendidas, correcciones del jugador y coordenadas de casas se conservan tras reiniciar el bot o la partida.
4. **Independencia Operativa**: Si le pides fabricar una herramienta, el bot tala madera, fabrica la mesa de trabajo, elabora palos y ensambla la herramienta sin requerir ayuda manual.
5. **Tolerancia a Fallos y Autoreconexión**: Reconexión automática con backoff progresivo si el jugador reabre la partida en LAN o el servidor experimenta microcortes.

### ⚠️ Contras (Limitaciones)

1. **Dependencia de Notebook en la Nube**: Para la parte de razonamiento conversacional y respuestas del LLM, se requiere mantener en ejecución el script de Python en Kaggle.
2. **Limitaciones Geométricas de Pathfinder**: En construcciones cerradas o laberintos muy complejos, la navegación mediante bloques puede requerir asistencia si no hay ruta clara.
3. **Cambio de Puerto LAN**: En partidas locales sin servidor dedicado (Singleplayer Abierto en LAN), el puerto de Minecraft cambia cada vez que se reabre el mundo y debe actualizarse en `config.js`.

---

## 📁 Estructura del Proyecto

```text
├── config.js               # Configuración centralizada (puerto, URL de IA, modos, timeouts)
├── index.js                # Orquestador principal, eventos Mineflayer y vida autónoma
├── kaggle_script.py        # Script para ejecutar en Kaggle (servidor Ollama + Ngrok + System Prompt)
├── guia_minecraft.json     # Base de datos procesada de la Guía Definitiva de Minecraft
├── memoria.json            # Base de datos persistente (recuerdos, lecciones y ubicaciones)
├── package.json            # Dependencias de Node.js
├── ver_log.js              # Herramienta CLI para inspección de logs y diagnósticos
└── src/
    ├── actions.js          # Catálogo físico de 22+ acciones autónomas (970+ líneas)
    ├── brain.js            # Cliente LLM con inyección de prompts, RAG y fallbacks
    ├── knowledge.js        # Motor RAG de búsqueda de conocimiento en la guía
    ├── learning.js         # Sistema de aprendizaje por experiencia y lecciones
    ├── logger.js           # Logger estructurado (JSONL y archivos diarios de texto)
    ├── memory.js           # Gestor de memoria a largo plazo y conversaciones
    ├── perception.js       # Sensorium y percepción del entorno en 360°
    ├── utils.js            # Utilidades generales, traductores de ítems y tiers
    └── voice.js            # Módulo de síntesis y reconocimiento de voz (TTS/STT)
```

---

## 🛠️ Requisitos Previos

* **Minecraft Java Edition** 1.20.1 (o compatible con Mineflayer).
* **Node.js** v18.0.0 o superior.
* Cuenta en [Kaggle](https://www.kaggle.com) (con verificación por SMS para usar GPU) y un token gratuito de [Ngrok](https://ngrok.com).

---

## 🚀 Guía de Instalación y Uso

### 1. Clonar el Repositorio e Instalar Dependencias

```bash
git clone https://github.com/TU_USUARIO/bot-minecraft-kael.git
cd bot-minecraft-kael
npm install
```

### 2. Configurar e Iniciar el Cerebro en Kaggle (GPU)

1. Crea un Notebook en Kaggle con acelerador **GPU T4 x2** activado.
2. Copia el contenido de [kaggle_script.py](kaggle_script.py) en una celda.
3. Coloca tu `NGROK_TOKEN` en el script y ejecuta la celda.
4. Al finalizar, Kaggle te entregará una URL pública de Ngrok (ejemplo: `https://abcd-123.ngrok-free.dev/v1`).

### 3. Configurar el Bot Local

Abre `config.js` y actualiza los parámetros principales:

```javascript
module.exports = {
  KAGGLE_URL: "https://TU-URL-DE-NGROK.ngrok-free.dev/v1", // URL de Kaggle
  PUERTO_LAN: 64546,                                        // Puerto de Abrir en LAN
  BOT_NAME: "Kael_AI",                                     // Nombre del bot en el juego
  CEREBRO_FIRST: false                                     // Modo híbrido recomendado
};
```

### 4. Lanzar el Bot

1. Abre tu mundo de Minecraft en **Abrir en LAN** y anota el puerto.
2. Ejecuta en tu terminal:

```bash
node index.js
```

`Kael_AI` entrará inmediatamente a tu mundo de Minecraft.

---

## 💬 Ejemplo de Comandos en el Juego

| Comando en Chat | Tipo de Respuesta | Descripción |
| :--- | :--- | :--- |
| `ven` / `sígueme` | Reflejo Instantáneo | El bot camina hacia ti y activa el seguimiento continuo. |
| `protégeme` | Reflejo Instantáneo | Activa el modo guardaespaldas y ataca a cualquier mob que se acerque a 10m. |
| `tráeme 2 de madera y arrójamela` | Secuencia Compuesta | Talará los 2 bloques, caminará a tus pies y te los entregará. |
| `caza cerdos y tráeme la carne` | Secuencia Compuesta | Buscará cerdos, los cazará y te entregará el alimento cosechado. |
| `guarda esta posición como mi casa` | Memoria | Registra tus coordenadas actuales en `memoria.json`. |
| `ve a mi casa` | Navegación | Viajará autónomamente a las coordenadas de la casa guardada. |
| `¿qué has aprendido hasta ahora?` | Aprendizaje | Reportará en el chat los aciertos, fallos y lecciones aprendidas. |
| `¿a qué altura se encuentra el carbón?` | RAG / Conocimiento | Consultará la Guía Definitiva y responderá con la estrategia oficial. |

---

## 📝 Inspección de Logs

Para analizar el comportamiento del bot en tiempo real o revisar eventos pasados:

```bash
# Ver las últimas 50 líneas de log de hoy
node ver_log.js

# Seguir el log en tiempo real
node ver_log.js --seguir

# Ver los últimos 10 eventos estructurados en JSONL
node ver_log.js --eventos 10
```

---

## 📜 Licencia

Este proyecto está bajo la Licencia [MIT](LICENSE). Libre para usar, modificar y distribuir.

---

<p align="center">
  Desarrollado con ❤️ para llevar la Inteligencia Artificial Autónoma a Minecraft.
</p>
