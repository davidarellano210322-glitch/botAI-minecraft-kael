// 🎙️ VOZ DE KAEL — módulo preparado para "más adelante"
// - TTS: Kael habla en voz alta lo que escribe (usa la voz de Windows, sin instalar nada).
// - STT: Kael escucha tus órdenes por micrófono (usa el reconocimiento de voz de Windows).
// Todo está detrás de config.VOZ; si está desactivado, estas funciones no hacen nada.
const { exec } = require('child_process');
const config = require('../config');

let ttsActivo = !!(config.VOZ && config.VOZ.habilitada && config.VOZ.tts !== false);
let escuchando = false;
let callbackFrase = null;

// Ejecuta un script de PowerShell y devuelve su salida estándar (o null si falla).
function ejecutarPS(script, timeoutMs = 20000) {
  return new Promise((resolve) => {
    try {
      // -EncodedCommand evita problemas de comillas/acentos en la línea de comandos
      const encoded = Buffer.from(script, 'utf16le').toString('base64');
      exec(
        `powershell -NoProfile -NonInteractive -EncodedCommand ${encoded}`,
        { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
        (error, stdout) => resolve(error ? null : (stdout || '').trim())
      );
    } catch (e) {
      resolve(null);
    }
  });
}

// KAEL HABLA: sintetiza el texto con la voz de Windows (SAPI).
function hablar(texto) {
  if (!ttsActivo || !texto) return;
  // Quitar caracteres problemáticos para PowerShell y limitar longitud
  const limpio = String(texto).replace(/[^\w\sáéíóúñüÁÉÍÓÚÑÜ¿¡.,;:!?()'"-]/g, '').slice(0, 280);
  if (!limpio.trim()) return;
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.Rate = 0
$synth.Volume = 100
$synth.Speak('${limpio.replace(/'/g, "''")}')
$synth.Dispose()
`;
  ejecutarPS(script).catch(() => {});
}

function activarVoz() { ttsActivo = true; }
function silenciarVoz() { ttsActivo = false; }

// Escucha UNA frase por el micrófono (Windows). Devuelve el texto o null.
// Requiere el paquete de reconocimiento de voz de Windows para el idioma.
async function escucharUnaFrase() {
  const v = config.VOZ || {};
  if (!v.habilitada || v.stt !== true) return null;
  const idioma = v.idiomaSTT || 'es-ES';
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Speech
$culture = New-Object System.Globalization.CultureInfo('${idioma}')
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)
$engine.SetInputToDefaultAudioDevice()
$grammar = New-Object System.Speech.Recognition.DictationGrammar
$engine.LoadGrammar($grammar)
$result = $engine.Recognize([TimeSpan]::FromSeconds(7))
if ($result) { [Console]::Write($result.Text) }
$engine.Dispose()
`;
  return ejecutarPS(script, 15000);
}

// Bucle de escucha: cada frase reconocida se pasa a callbackFrase.
async function iniciarEscucha(cb) {
  if (escuchando) return;
  const v = config.VOZ || {};
  if (!v.habilitada || v.stt !== true) return;
  escuchando = true;
  callbackFrase = cb;
  console.log('🎙️ [VOZ] Kael está escuchando... (dí algo como "ven" o "pica madera")');
  while (escuchando) {
    const frase = await escucharUnaFrase();
    if (frase && escuchando && callbackFrase) {
      callbackFrase(frase);
    }
    // pequeña pausa para no saturar la CPU
    await new Promise((r) => setTimeout(r, 500));
  }
}

function detenerEscucha() {
  escuchando = false;
  callbackFrase = null;
}

module.exports = { hablar, activarVoz, silenciarVoz, iniciarEscucha, detenerEscucha };
