"""Evens out the volume of recordings without encoding them again.
An MP3 frame has a "global gain" number, and one step of it is 1.5 dB. A recording whose speech is louder or quieter
than TARGET moves by whole steps, but never so far that it clips. Doing it twice changes nothing."""
import subprocess

import numpy as np

TARGET, STEP, TOP = -17.2, 1.505, -0.6          # dB
RATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]


def measure(path):
    """The loudness of the speech itself, without the quiet stretches, and the peak. Both in dB."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32)
    size = 480
    n = len(x) // size
    level = np.sqrt((x[:n * size].reshape(n, size) ** 2).mean(1)) + 1e-9
    speech = level[level > level.max() * .1]
    return 20 * np.log10(np.sqrt((speech ** 2).mean())), 20 * np.log10(np.abs(x).max() + 1e-9)


def shift(data, steps):
    """Adds `steps` to the global gain of every frame. Only for what record.py makes: MPEG-2 layer III, mono, no CRC."""
    b, i = bytearray(data), 0
    if b[:3] == b'ID3':
        i = 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9])
    while i + 13 <= len(b):
        if b[i] != 0xFF or b[i + 1] & 0xFE != 0xF2 or b[i + 3] >> 6 != 3:
            raise ValueError(f'unexpected MP3 frame at {i}')
        hz = [22050, 24000, 16000][b[i + 2] >> 2 & 3]
        size = 72 * RATES[b[i + 2] >> 4] * 1000 // hz + (b[i + 2] >> 1 & 1)
        if b[i + 13:i + 17] not in (b'Info', b'Xing'):               # the first frame only describes the file
            bit = (i + 4) * 8 + 30                                   # where the 8 bits of the gain start
            at, low = bit // 8, 8 - bit % 8
            pair = int.from_bytes(b[at:at + 2], 'big')
            gain = pair >> low & 255
            new = min(255, max(0, gain + steps)) if gain else 0
            b[at:at + 2] = (pair & ~(255 << low) | new << low).to_bytes(2, 'big')
        i += size
    return bytes(b)


def even_out(path):
    loud, peak = measure(path)
    steps = round((TARGET - loud) / STEP)
    while steps > 0 and peak + steps * STEP > TOP:
        steps -= 1
    if steps:
        part = path.with_suffix('.part')
        part.write_bytes(shift(path.read_bytes(), steps))
        part.replace(path)
    return loud + steps * STEP
