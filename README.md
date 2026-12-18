# KAEL · Compañero para Minecraft Java

Un bot en español para **Minecraft Java 1.20.1**. Puedes pedirle que te siga, se detenga o diga cómo está. En el modo básico no necesita IA, Kaggle, túneles ni claves.

## Prueba rápida

Necesitas Node.js 22 o 24, una instancia privada de Minecraft Java 1.20.1 y permiso de quien administra el mundo.

1. Descarga esta versión y descomprímela. Abre una terminal en la carpeta.
2. Ejecuta `npm ci`.
3. Copia `.env.example` a `.env`. En PowerShell: `Copy-Item .env.example .env`.
4. Escribe tu nombre del juego en `KAEL_OWNER` y el puerto de tu instancia en `KAEL_PORT`.
5. Comprueba los valores con `npm run check` y ejecuta `npm start`.
6. En el juego, prueba `!kael estado`, `!kael sigueme` y `!kael detente`.

### Elige dónde conectarlo

- **Laboratorio en tu PC:** el modo `offline` solo admite loopback. Necesitas un servidor de pruebas local que ya admita clientes sin autenticar. No desactives la autenticación de un servidor público ni expongas ese laboratorio a internet.
- **Mundo privado con cuentas verificadas:** usa `KAEL_AUTH=microsoft` y `KAEL_BOT_ACCOUNT` para identificar una cuenta separada que tenga acceso a Minecraft Java. Autorízala si tu servidor usa lista de acceso. Mineflayer pedirá iniciar sesión al ejecutar el bot por primera vez. No escribas la contraseña en `.env`. Si «Abrir en LAN» rechaza al invitado, usa una instancia privada con autenticación y una segunda cuenta. Minecraft Bedrock no se admite.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `!kael ayuda` | Lista los comandos. |
| `!kael estado` | Muestra salud y hambre del bot. |
| `!kael sigueme` | Sigue al jugador configurado si está cerca. |
| `!kael detente` | Cancela el movimiento y cualquier pregunta en curso. |
| `!kael pregunta <texto>` | Responde en el chat solo con Ollama activado. |

El modo de inicio no excava, construye ni ataca. Solo acepta comandos del nombre configurado. En servidores sin autenticación esa comprobación **no prueba la identidad**; por eso esta versión restringe ese modo al PC local.

## Ollama (opcional)

Con Ollama instalado y abierto en ese mismo equipo, descarga un modelo con `ollama pull qwen2.5:3b`, cambia `KAEL_MODE=ollama` en `.env` y reinicia KAEL. Prueba `!kael pregunta qué necesito para fabricar un pico`. También puedes configurar otro modelo ya instalado con `KAEL_MODEL`. La pregunta se envía únicamente a Ollama en el PC; las respuestas no ejecutan acciones. Si Ollama falla, los comandos básicos siguen funcionando.

## Pruebas y aportes

Ejecuta `npm test`. Si encuentras un problema, abre un issue con la versión de Node, la edición y versión del juego, el comando y el resultado esperado. No pegues contraseñas, códigos de acceso ni datos del servidor. El motor original de KAEL se conserva [como prototipo experimental](docs/experimental.md) y no es parte del modo de inicio.

## Licencia

El código original se distribuye con licencia [MIT](LICENSE). No incluye copias del libro de Minecraft ni una base extraída de él.
