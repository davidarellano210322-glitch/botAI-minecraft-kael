# 🧠 KAEL — Autonomous Conversational AI Agent for Minecraft

<p align="center">
  <img src="https://img.shields.io/badge/Minecraft-1.20.1-brightgreen?style=for-the-badge&logo=minecraft&logoColor=white" alt="Minecraft 1.20.1" />
  <img src="https://img.shields.io/badge/Node.js-22%20%7C%2024-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/LLM-Ollama%20opcional-FF6F00?style=for-the-badge&logo=ollama&logoColor=white" alt="LLM Engine" />
  <img src="https://img.shields.io/badge/Architecture-Hybrid%20Reflex%20%2B%20LLM-blueviolet?style=for-the-badge" alt="Hybrid Architecture" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="MIT License" />
</p>

> **Versión actual: [KAEL v0.1.0](https://github.com/davidarellano210322-glitch/botAI-minecraft-kael/tree/v0.1.0).** Empieza en modo básico sin Kaggle, túneles ni claves. Puede seguirte, detenerse y mostrar su estado; Ollama local es opcional.

---

## 📌 Tabla de Contenidos

- [Inicio rápido](#inicio-rápido)
- [Visión General](#-visión-general)
- [Arquitectura del Sistema](#-arquitectura-del-sistema)
- [Funcionalidades Clave](#-funcionalidades-clave)
- [Análisis Técnico: Pros y Contras](#-análisis-técnico-pros-y-contras)
- [Estructura del Proyecto y Módulos](#-estructura-del-proyecto-y-módulos)
- [Requisitos Previos e Instalación](#-requisitos-previos-e-instalación)
- [Guía de Despliegue Paso a Paso](#-guía-de-despliegue-paso-a-paso)
- [Tabla de Comandos y Ejemplos de Chat](#-tabla-de-comandos-y-ejemplos-de-chat)
- [Sistema de Logs y Diagnóstico](#-sistema-de-logs-y-diagnóstico)
- [📜 Licencia](#-licencia)

---

## Inicio rápido

1. Usa **Minecraft Java 1.20.1** en un entorno privado y **Node.js 22 o 24**.
2. [Descarga el ZIP de v0.1.0](https://github.com/davidarellano210322-glitch/botAI-minecraft-kael/archive/refs/tags/v0.1.0.zip), descomprímelo y ejecuta `npm ci`.
3. Copia `.env.example` como `.env`, configura el puerto y tu nombre de jugador, y ejecuta `npm run check` y `npm start`.
4. Prueba en el chat: `!kael estado`, `!kael sigueme` y `!kael detente`.

[Guía completa: configuración, autenticación y Ollama local](docs/inicio-rapido.md)

---

## 👁️ Visión General

> Las secciones siguientes muestran la arquitectura y funciones del **prototipo original**. No describen lo que se habilita con `npm start` en la v0.1.0.

**KAEL** es un agente autónomo de Inteligencia Artificial para Minecraft Java Edition (v1.20.1) diseñado con una **arquitectura híbrida de mente dual**. El proyecto integra la velocidad de ejecución física en milisegundos a nivel local con el poder de razonamiento conversacional de modelos de lenguaje de última generación (**Qwen 2.5 7B** / **Llama 3 8B**) ejecutados en el prototipo con recursos GPU (Kaggle T4/P100).

A diferencia de los bots tradicionales basados únicamente en scripts rígidos, KAEL cuenta con:
- **Percepción sensorial en tiempo real (360°)**.
- **Memoria persistente a largo plazo**.
- **Auto-aprendizaje por experiencia y corrección humana**.
- **Base de conocimiento opcional** para agregar notas propias sobre Minecraft.

---

## 📐 Arquitectura del Sistema

El flujo de información combina la ejecución reactiva local con la inferencia distribuida en la nube:

```mermaid
flowchart TD
    subgraph MINECRAFT ["🎮 Cliente Minecraft Java Edition"]
        JUGADOR["Jugador (Chat / Comandos)"]
        ENTORNO["Mundo 3D (Bloques / Mobs / Clima)"]
    end

    subgraph LOCAL ["💻 Motor Local Node.js (Kael Core)"]
        MINEFLAYER["Mineflayer + Pathfinder (Ejecución Física)"]
        PERCEPCION["src/perception.js (Sensorium 360°)"]
        MEMORIA["src/memory.js (Persistencia JSON)"]
        LEARNING["src/learning.js (Auto-Aprendizaje)"]
        RAG["src/knowledge.js (Conocimiento opcional)"]
        REFLEJOS["index.js (Reflejos Instantáneos en ms)"]
    end

    subgraph CLOUD ["☁️ Servidor de IA Remoto (Kaggle GPU)"]
        OLLAMA["Ollama (Qwen 2.5 / Llama 3)"]
        NGROK["Túnel Ngrok (OpenAI-Compatible API)"]
    end

    JUGADOR -->|Chat / Orden| MINEFLAYER
    ENTORNO -->|Telemetría| PERCEPCION
    PERCEPCION --> REFLEJOS
    PERCEPCION --> RAG
    REFLEJOS -->|Órdenes Directas| MINEFLAYER
    REFLEJOS -->|Órdenes Complejas / Charla| OLLAMA
    RAG -->|Contexto Extraído| OLLAMA
    MEMORIA -->|Historial / Ubicaciones| OLLAMA
    LEARNING -->|Lecciones Aprendidas| OLLAMA
    OLLAMA -->|Respuesta JSON / Pipeline| REFLEJOS
    MINEFLAYER -->|Acciones en el Juego| ENTORNO
```

---

## 🚀 Funcionalidades Clave

### 1. ⚡ Ejecución Híbrida de Mente Dual
* **Reflejos Locales**: Respuestas en menos de **10ms** para órdenes físicas inmediatas (`ven`, `sígueme`, `protégeme`, `detente`, `dame objetos`, `pega`).
* **Razonamiento Remoto (LLM)**: Procesa intenciones compuestas (*ej: "caza cerdos y tráeme la carne"*), preguntas conversacionales y planificación multi-paso.

### 2. 🧠 Memoria Persistente a Largo Plazo (`memory.js`)
* Persistencia en disco (`memoria.json`) de coordenadas de interés (`casa`, `base`, `mina`).
* Historial conversacional flotante para mantener coherencia temática en charlas largas.
* Guarda el estado de la relación y las interacciones con cada jugador.

### 3. 🎓 Auto-Aprendizaje y Refuerzo (`learning.js`)
* **Feedback Humano**: Procesa regaños y correcciones (*ej: "no piques la casa"*, *"ataca siempre con espada"*) e inyecta las lecciones aprendidas en decisiones futuras.
* **Práctica Autónoma**: Cuando no hay jugadores en el mundo (o en pausas activas), KAEL practica tareas de recolección, crafteo o caza para ganar experiencia.

### 4. 📚 Motor RAG Incorporado (`knowledge.js`)
* El repositorio no incluye libros ni una base de conocimiento extraída de ellos. Sin un archivo opcional, KAEL usa el conocimiento base del modelo.
* El módulo puede buscar por palabras clave en un archivo local `guia_minecraft.json` con entradas `{"pagina": 1, "texto": "…"}`. Si lo agregas, usa solo notas propias o material que tengas permiso de utilizar y no lo subas si no puedes redistribuirlo. Como lectura externa, consulta [la ficha del libro en la editorial](https://www.planetadelibros.com/libro-minecraft-la-guia-definitiva/190625).

### 5. 🛠️ Catálogo Físico de 22+ Acciones Autónomas (`actions.js`)
* **Tala y Minería**: Talar árboles, minar piedra y menas (`hierro`, `carbón`, `diamante`, `oro`, `cobre`, `redstone`).
* **Crafting e Inventario**: Fabricación multinivel con degradación de herramientas (madera → piedra → hierro) y equipado automático por niveles (*tiers*) de armadura.
* **Supervivencia**: Refugios nocturnos de emergencia, colocación autónoma de antorchas e iluminación, consumo de alimentos.

---

## ⚖️ Análisis Técnico: Pros y Contras

| Aspecto | 🟢 Ventajas (Pros) | 🔴 Limitaciones (Contras) |
| :--- | :--- | :--- |
| **Costo Operativo** | **$0 / mes**. Utiliza GPUs T4/P100 de Kaggle con Ollama sin consumir APIs de pago. | Requiere mantener activa la sesión de Kaggle para la parte conversacional. |
| **Latencia** | Respuestas físicas instantáneas (<10ms) mediante la capa de reflejos locales. | La respuesta conversacional depende de la latencia del túnel Ngrok (1s - 3s). |
| **Navegación 3D** | Pathfinder automático con cálculo de costo de ruta y salto. | En estructuras irregulares o laberintos complejos la ruta puede quedar bloqueada. |
| **Resiliencia** | Si la IA remota cae, el bot sigue operando al 100% con reflejos autónomos. | El puerto LAN en Singleplayer cambia al reabrir la partida y debe actualizarse en config. |
| **Memoria** | Guardado automático en JSON que sobrevive a reinicios del bot. | Mantiene una ventana acotada de mensajes para no exceder el presupuesto de tokens. |

---

## 📂 Estructura del Proyecto y Módulos

```text
bot-minecraft-kael/
├── config.js               # Parámetros globales (URL de IA, puerto LAN, modos, timeouts)
├── index.js                # Orquestador del bot, eventos Mineflayer y vida autónoma
├── kaggle_script.py        # Servidor Ollama + Ngrok + System Prompt para Kaggle GPU
├── memoria.json            # Base de datos persistente de recuerdos y aprendizaje
├── ver_log.js              # CLI de diagnóstico e inspección de logs
└── src/
    ├── actions.js          # Catálogo físico de 22+ acciones (970+ líneas)
    ├── brain.js            # Cliente LLM, parseador JSON resiliente y fallbacks
    ├── knowledge.js        # Búsqueda opcional en notas locales
    ├── learning.js         # Motor de aprendizaje por experiencia y corrección
    ├── logger.js           # Logging estructurado en texto diario y JSONL
    ├── memory.js           # Gestor de memoria a largo plazo
    ├── perception.js       # Sensorium y telemetría del mundo en 360°
    ├── utils.js            # Calculadoras de tiers, traductores y utilidades
    └── voice.js            # Módulo de síntesis y reconocimiento de voz (TTS/STT)
```

---

## 🛠️ Requisitos Previos e Instalación

> Referencia del prototipo. Para instalar la versión actual, sigue el [inicio rápido](#inicio-rápido).

### Requisitos Básicos
* **Minecraft Java Edition** v1.20.1 (o servidor compatible con Mineflayer).
* **Node.js** 22 o 24 para el entorno actual del repositorio.
* El prototipo usaba **Kaggle** y **Ngrok**. No necesitas esos servicios para la versión actual.

### Pasos de Instalación

```bash
# 1. Clonar el repositorio
git clone https://github.com/davidarellano210322-glitch/botAI-minecraft-kael.git
cd botAI-minecraft-kael

# 2. Instalar dependencias
npm install
```

---

## 🚀 Guía de Despliegue Paso a Paso

> Configuración histórica del prototipo, no requerida por la versión actual.

### Paso 1: Configurar el Cerebro en Kaggle GPU
1. Abre un nuevo Notebook en Kaggle y activa el acelerador **GPU T4 x2**.
2. Copia y pega el contenido de [`kaggle_script.py`](kaggle_script.py) en una celda.
3. Inserta tu token de Ngrok en la variable `NGROK_TOKEN` y ejecuta la celda.
4. Una vez iniciado, copia la URL pública de Ngrok generada (ej: `https://xxxx.ngrok-free.dev/v1`).

### Paso 2: Configurar `config.js`
Edita el archivo `config.js` en la raíz del proyecto:

```javascript
module.exports = {
  KAGGLE_URL: "https://TU-URL-DE-NGROK.ngrok-free.dev/v1", // URL de Kaggle
  PUERTO_LAN: 64546,                                        // Puerto de Abrir en LAN
  BOT_NAME: "Kael_AI",                                     // Nombre del bot
  CEREBRO_FIRST: false                                     // Modo Híbrido recomendado
};
```

### Paso 3: Lanzar KAEL
Abre tu partida en Minecraft, selecciona **Abrir en LAN** y ejecuta:

```bash
node index.js
```

---

## 💬 Tabla de Comandos y Ejemplos de Chat

| Entrada en Chat | Tipo de Procesamiento | Comportamiento del Agente |
| :--- | :--- | :--- |
| `ven` / `sígueme` | Reflejo Instantáneo (<10ms) | Camina hacia el jugador y activa seguimiento continuo. |
| `protégeme` | Reflejo Instantáneo (<10ms) | Activa modo guardaespaldas y ataca cualquier mob amenazante a <10m. |
| `detente` / `quieto` | Reflejo Instantáneo (<10ms) | Cancela inmediatamente cualquier tarea, picado o ruta. |
| `tráeme 2 de madera y arrójamela` | Pipeline Compuesto | Talará los 2 bloques, caminará hacia el jugador y los entregará. |
| `caza cerdos y tráeme la carne` | Pipeline Compuesto | Cazará a la presa, recogerá los ítems y los llevará al jugador. |
| `guarda esta posición como mi casa` | Memoria Persistente | Almacena las coordenadas X, Y, Z exactas en `memoria.json`. |
| `ve a mi casa` | Navegación | Calcula la ruta y navega hasta la casa guardada. |
| `¿qué has aprendido?` | Aprendizaje | Reporta las lecciones acumuladas por experiencia o correcciones. |
| `¿a qué altura hay diamantes?` | Modelo conversacional | Responde con su conocimiento base o notas locales si están configuradas. Verifica que el dato corresponda a tu versión del juego. |

---

## 📝 Sistema de Logs y Diagnóstico

KAEL incluye un logger estructurado que guarda registros detallados en `logs/`. Puedes inspeccionar la actividad del bot desde la terminal:

```bash
# Ver las últimas 50 líneas del log diario
node ver_log.js

# Monitorear logs en tiempo real (modo follow)
node ver_log.js --seguir

# Inspeccionar los últimos 10 eventos JSONL estructurados
node ver_log.js --eventos 10
```

---

## 📜 Licencia

El código original de KAEL se distribuye bajo la [licencia MIT](LICENSE). Esta licencia no cubre material de terceros.
