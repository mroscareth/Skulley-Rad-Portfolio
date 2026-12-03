"""El lema del imperio con la voz de M.A.D.R.E. (Kokoro, af_heart, como gen_en.py): "Long live the Etherean
Empire!", la contraseña de la terminal de la Cintiq que se revela al picar "The Ethereans" en el About
(Oscar, 2026-12-02). Sale a public/voz/madre/kokoro-heart/lema-ethereans.mp3; el sitio la pasa por la cadena
robot de su voz (lib/lemaEthereans.js). Si se rehace, subir su huella en LEMA_URL.

Correr desde la raíz del repo (el entorno de gen_en.py; necesita ffmpeg en el PATH):
    kokoro-env/Scripts/python scripts/voz-madre/gen_lema.py
"""
import os

import numpy as np
import soundfile as sf
from kokoro import KPipeline

from lineas import SALIDA, a_mp3, voz_en

VOZ = 'af_heart'
SR = 24000
# "Etherean" con sus fonemas en línea de Kokoro (/ɪθˈɪɹiən/): sin ellos lo dice como "ether-ín"
TEXTO = 'Long live the [Etherean](/ɪθˈɪɹiən/) Empire!'
VELOCIDAD = 0.88

tub = KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M')
rs = list(tub(TEXTO, voice=VOZ, speed=VELOCIDAD))
audio = np.concatenate([np.asarray(r.audio) for r in rs])
ini, fin = voz_en(audio, SR)
audio = audio[max(0, ini - int(SR * 0.04)):min(len(audio), fin + int(SR * 0.12))]
carpeta = os.path.join(SALIDA, 'kokoro-heart')
os.makedirs(carpeta, exist_ok=True)
wav = os.path.join(carpeta, 'lema-ethereans.wav')
sf.write(wav, audio, SR)
a_mp3(wav, wav[:-4] + '.mp3')
print('lema', round(len(audio) / SR, 2), 's', [t.text for t in rs[0].tokens])
