module.exports = {
  // Reemplaza esta URL con la URL de Ngrok que te genera tu Notebook de Kaggle.
  // IMPORTANTE: si el notebook está apagado o la URL cambió, el bot sigue
  // funcionando al 100% con sus reflejos (órdenes directas). La IA solo se
  // usa para conversación y órdenes complejas/ambiguas.
  KAGGLE_URL: "https://smilingly-granny-womb.ngrok-free.dev/v1",

  // Puerto que te da Minecraft cuando le das a "Abrir en LAN"
  PUERTO_LAN: 64546,

  // Nombre del bot dentro del juego
  BOT_NAME: "Kael_AI",

  // Host local
  HOST: "localhost",

  // Modelo a usar en Ollama (creado con kaggle_script.py)
  MODEL_NAME: "minecraft-brain-qwen",

  // Modelo de respaldo si el personalizado no existe
  MODELO_FALLBACK: "qwen2.5:7b-instruct",

  // Tiempo máximo (ms) esperando la respuesta del cerebro.
  // 15s es suficiente: si la IA tarda más, el bot usa sus reflejos al instante.
  TIEMPO_MAX_LLM: 15000,

  // ¿El bot avisa por iniciativa propia (peligros, hambre, noche)?
  PROACTIVO: true,

  // ¿El bot vive su vida autónoma? Cuando está libre: caza si tiene hambre,
  // se fabrica herramientas, se construye un refugio al anochecer, se equipa
  // y defiende al jugador aunque no se lo pidan.
  AUTONOMO: true,

  // MODO DE CEREBRO:
  //   false (recomendado, MODO HÍBRIDO) = las órdenes directas y claras se
  //           ejecutan AL INSTANTE con reflejos, y la IA solo se usa para
  //           conversación y órdenes complejas/ambiguas. El bot obedece
  //           siempre, incluso si la IA remota está caída.
  //   true  (MODO CEREBRO-FIRST) = TODAS las órdenes y la conversación pasan
  //           por la IA primero. Solo úsalo si tu cerebro en Kaggle responde
  //           rápido y de forma fiable (si no, el bot parece "atascado").
  CEREBRO_FIRST: false,

  // APRENDIZAJE POR EXPERIENCIA: true = Kael registra el resultado de cada
  // acción (éxito/fracaso) en memoria.json, extrae lecciones y las usa en el
  // prompt para decidir mejor la próxima vez.
  APRENDIZAJE: true,

  // APRENDER JUNTOS: cuando hay un jugador conectado pero sin darle órdenes,
  // Kael aprovecha para practicar tareas y seguir aprendiendo (ritmo pausado).
  APRENDER_JUNTOS: true,

  // PREPARAR_NOCHE: cuando está por anochecer, Kael se adelanta (refugio/caza).
  PREPARAR_NOCHE: true,

  // ANTORCHAS_NOCHE: cuando es de noche, Kael coloca antorchas alrededor.
  ANTORCHAS_NOCHE: true,

  // Reconexión automática: si el bot es expulsado o el servidor se cae,
  // se vuelve a conectar solo (con espera progresiva).
  RECONECTAR: true,
  INTENTOS_RECONEXION: 10,

  // 📝 LOG / DIAGNÓSTICO:
  //   LOG_NIVEL: 0 = solo errores, 1 = normal (recomendado), 2 = debug (todo,
  //   incluidas las respuestas crudas de la IA y los intentos de excavación).
  // Todo se guarda en logs/kael-YYYY-MM-DD.log y logs/eventos.jsonl.
  // En el juego puedes decir: "muéstrame tu log", "modo debug" o "modo normal".
  LOG_NIVEL: 1,

  // 🎙️ VOZ (para "más adelante", ya está preparado):
  //   habilitada = true  → Kael HABLA en voz alta lo que escribe en el chat
  //                        (usa la voz de Windows, sin instalar nada).
  //   stt        = true  → además ESCUCHA tus órdenes por micrófono
  //                        (requiere el paquete de reconocimiento de voz de
  //                        Windows para español: Configuración > Hora e
  //                        idioma > Voz > instalar "Reconocimiento de voz").
  // También puedes activarlo/desactivarlo en el juego:
  //   "activa tu voz" / "cállate" / "escúchame" / "deja de escucharme"
  VOZ: {
    habilitada: false,
    tts: true,
    stt: false,
    idiomaSTT: 'es-ES'
  }
};
