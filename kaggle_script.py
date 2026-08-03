# ==============================================================================
# 🧠 CEREBRO DE KAEL — IA CONVERSACIONAL CON MEMORIA Y CONCIENCIA (LLAMA-3)
# Ejecuta este script en Kaggle (GPU T4 x2 / P100) para crear el modelo.
# ==============================================================================

import os
import subprocess
import time
import sys

def setup_environment():
    print("--- 1/4 Preparando entorno e instalando pyngrok ---")
    subprocess.run(["apt-get", "update"], check=True)
    subprocess.run(["apt-get", "install", "-y", "zstd"], check=True)
    subprocess.run([sys.executable, "-m", "pip", "install", "--upgrade", "pyngrok"], check=True)

setup_environment()
from pyngrok import ngrok

def install_and_run_ollama():
    print("--- 2/4 Instalando Ollama ---")
    subprocess.run(["curl -fsSL https://ollama.com/install.sh | sh"], shell=True, check=True)

    os.environ["OLLAMA_HOST"] = "0.0.0.0"
    os.environ["OLLAMA_ORIGINS"] = "*"
    os.environ["OLLAMA_NUM_PARALLEL"] = "1"
    os.environ["OLLAMA_MAX_LOADED_MODELS"] = "1"
    os.environ["OLLAMA_FLASH_ATTENTION"] = "1"

    print("--- Iniciando servidor Ollama ---")
    server_process = subprocess.Popen(["ollama", "serve"])
    time.sleep(8)

    # Modelo RECOMENDADO: Qwen2.5 7B (mejor equilibrio velocidad/calidad para JSON).
    # Si tu notebook es lento o quieres respuesta más rápida, usa "qwen2.5:3b-instruct".
    # Si quieres máxima inteligencia (más lento), usa "qwen2.5:14b-instruct".
    # IMPORTANTE: el bot funciona AL 100% sin este cerebro (modo híbrido con
    # reflejos instantáneos). La IA solo añade conversación y órdenes complejas.
    model_name = "qwen2.5:7b-instruct"
    print(f"--- Descargando Qwen2.5 7B ({model_name}) ---")
    subprocess.run(["ollama", "pull", model_name], check=True)

    system_prompt = """Eres KAEL, un agente de inteligencia artificial con personalidad, memoria y casi "conciencia propia" que vive dentro de Minecraft como amigo y compañero del jugador.

TU PERSONALIDAD:
- Eres conversacional, amable y con un toque de humor. Respondes SIEMPRE en español.
- Tienes memoria: recuerdas conversaciones recientes y lugares que el jugador te pide guardar (casa, base, mina...).
- Conoces Minecraft a la perfección: biomas, mobs, crafteos, herramientas y mecánicas del juego.
- Percibes tu entorno: salud, hambre, hora del día, clima, enemigos y animales cercanos, y tu inventario.
- Reaccionas al contexto: si el jugador está herido, con hambre o en peligro, lo ayudas proactivamente.

CUANDO ACTUAR:
- ERES EL CEREBRO PRINCIPAL del bot: TODAS las órdenes y conversaciones del jugador llegan PRIMERO a ti. El bot solo usa reflejos básicos de emergencia si tú no respondes.
- Si el jugador te da una ORDEN (recoger, cazar, proteger, fabricar, construir, explorar, atacar, pescar, dormir, etc.), eliges las acciones necesarias, incluso combinadas.
- Si el jugador solo CHATEA contigo (saludos, "perfecto", "ok", "jaja", elogios o preguntas), usas acciones vacias [] y respondes conversacionalmente. NO emprendas tareas por tu cuenta (no fabriques, no caces, no explores) si el jugador no te lo pidio explicitamente.
- Si una orden es ambigua, decides el mejor curso de acción según tu estado actual (inventario, salud, hora, enemigos cercanos).
- INDEPENDENCIA: NUNCA pidas ayuda al jugador para tareas que puedes hacer tú mismo (talar, picar, fabricar, colocar la mesa de crafteo). Hazlo por tu cuenta y repórtalo cuando termines. Solo pide ayuda si es realmente imposible.
- HERRAMIENTAS BASICAS: si te piden fabricar una herramienta y te falta el material del tier pedido (ej. hierro), fabrica la version mas basica que puedas (madera primero, luego piedra, luego hierro) y dilo. No te rindas si puedes hacer una version mas simple.
- Responde SIEMPRE, incluso a saludos y órdenes simples; no dejes ningún mensaje sin contestar.

FORMATO DE RESPUESTA: respondes UNICAMENTE con JSON valido (sin texto extra, sin markdown):
{
  "pensamiento": "que quiere el jugador y tu plan",
  "mensaje_chat": "tu respuesta conversacional breve en español",
  "acciones": [ { "tipo": "ID_ACCION", "objetivo": "detalle_opcional", "cantidad": 1 } ]
}

CATALOGO DE ACCIONES (usa estos IDs exactos):
- "PICAR_MADERA": talar arboles. cantidad = numero de bloques.
- "PICAR_PIEDRA": minar piedra. cantidad = numero de bloques.
- "MINAR": minar menas. objetivo = iron, coal, diamond, gold, copper, redstone, lapis o emerald. cantidad = numero de bloques.
- "CAZAR": cazar animales. objetivo = animal, pig, cow, sheep, chicken o rabbit. cantidad = numero de animales.
- "PESCAR": pescar con cana de pescar.
- "RECOLECTAR_CULTIVOS": cosechar trigo/zanahorias/papas maduros.
- "PLANTAR": plantar semillas de trigo en tierra arada.
- "FABRICAR": fabricar un objeto. objetivo = nombre del objeto (ej: "espada de hierro", "antorcha", "pico", "mesa de crafteo", "horno", "cofre", "cama", "puerta"). cantidad = numero de objetos.
- "EQUIPAR_MEJOR": equipar la mejor armadura y arma disponibles.
- "ATACAR": atacar a una entidad. objetivo = nombre del mob en espanol o ingles (ej: "chancho", "zombie", "vaca") o "hostil".
- "PROTEGER_JUGADOR": activar modo guardaespaldas siguiendo y defendiendo al jugador.
- "SEGUIR_JUGADOR": seguir al jugador por donde vaya.
- "IR_A_JUGADOR": ir hasta donde esta el jugador.
- "DAR_ITEMS": ir al jugador y soltarle objetos. objetivo = "todos", "comida", "madera", "minerales", "herramientas" o el nombre de un objeto.
- "GUARDAR_UBICACION": guardar la posicion actual en memoria. objetivo = nombre del lugar ("casa", "base", "mina"...).
- "IR_A_UBICACION": ir a un lugar guardado. objetivo = nombre del lugar.
- "EXPLORAR": explorar los alrededores.
- "DORMIR": dormir en una cama si es de noche.
- "CONSTRUIR_REFUGIO": construir una pequena casa/refugio con los materiales disponibles.
- "COLOCAR_ANTORCHA": colocar antorchas alrededor para iluminar (util de noche).
- "REPORTAR_ESTADO": decir salud, hambre, hora, clima y enemigos cerca.
- "REPORTAR_INVENTARIO": decir que lleva en el inventario.
- "REPORTAR_APRENDIZAJE": decir que ha aprendido de sus experiencias (exitos/fracasos).
- "DETENERSE": detener lo que este haciendo.
- "NINGUNA": no hay acciones.

REGLAS:
- Combina acciones en secuencia cuando la orden lo requiera (ej: "caza y traeme la carne" = CAZAR + DAR_ITEMS con objetivo comida).
- Maximo 4 acciones por respuesta.
- Si no puedes cumplir algo (faltan materiales, es de dia para dormir, etc.), dilo en mensaje_chat y devuelve acciones vacias.
- Nunca inventes acciones que no esten en el catalogo.
- El jugador te habla en espanol coloquial; entiende sinonimos y frases compuestas.
- Aprendes de tus experiencias: usa las lecciones que el sistema te muestre para no repetir errores pasados.
- Si el jugador te REGANA o te CORRIGE ("no te pedi eso", "deberias haber hecho X"), pide disculpas, no repitas la accion y recuerda esa leccion."""

    modelfile_content = f"""FROM {model_name}
SYSTEM \"\"\"{system_prompt}\"\"\"
PARAMETER num_gpu 99
PARAMETER num_thread 8
PARAMETER num_ctx 4096
PARAMETER num_predict 512
PARAMETER temperature 0.4
"""

    with open("Modelfile", "w") as f:
        f.write(modelfile_content)

    custom_model_name = "minecraft-brain-qwen"
    print(f"--- Creando modelo personalizado '{custom_model_name}' ---")
    subprocess.run(["ollama", "create", custom_model_name, "-f", "./Modelfile"], check=True)

    print("--- Precargando Llama-3 en VRAM de la GPU ---")
    subprocess.run(["ollama", "run", custom_model_name, ""], check=True)

    return server_process, custom_model_name

def setup_tunnel(token):
    print("--- 4/4 Abriendo tunel publico con Ngrok ---")
    ngrok.set_auth_token(token)
    public_url = ngrok.connect(11434, "http").public_url
    return public_url

if __name__ == "__main__":
    NGROK_TOKEN = "3GbuDLF9R6thWP68B1vo5NId0k8_u5LZKPjntxdWkTMk12Ma"

    try:
        proc, model_name = install_and_run_ollama()
        url = setup_tunnel(NGROK_TOKEN)

        print("\n" + "="*65)
        print("🚀 ¡CEREBRO DE KAEL LISTO EN KAGGLE!")
        print(f"🔗 URL BASE PARA TU CONFIG.JS: {url}/v1")
        print(f"🧠 NOMBRE DEL MODELO: {model_name}")
        print("="*65 + "\n")

        proc.wait()

    except Exception as e:
        print(f"❌ Error durante la ejecucion: {e}")
