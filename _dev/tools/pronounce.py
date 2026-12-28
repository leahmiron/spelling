"""Hebrew to pronunciation (IPA) for every word and sentence that has none yet. Usage: pronounce.py [processes]
Writes voice/ipa.json. Needs renikud-plus and its model: give the model file in RENIKUD."""
import sys
import time
from multiprocessing import Pool

from common import VOICE, load_words, read_json, setting, write_json

FILE = VOICE / 'ipa.json'


def start(model):
    global g2p
    import onnxruntime as ort
    session = ort.InferenceSession

    def one_thread(path, *a, **k):
        o = ort.SessionOptions()
        o.intra_op_num_threads = o.inter_op_num_threads = 1
        return session(path, sess_options=o, providers=['CPUExecutionProvider'])

    ort.InferenceSession = one_thread
    from renikud_onnx import G2P
    g2p = G2P(model, niqqud='use')


def one(text):
    return text, g2p.phonemize(text)


if __name__ == '__main__':
    done = read_json(FILE, {})
    texts = [t for w in load_words() for t in (w['word'], w['sentence'])]
    todo = [t for t in dict.fromkeys(texts) if t not in done]
    t0 = time.time()
    if todo:
        with Pool(int(sys.argv[1]) if len(sys.argv) > 1 else 4, start, (setting('RENIKUD'),)) as pool:
            for n, (text, say) in enumerate(pool.imap_unordered(one, todo, 4), 1):
                done[text] = say
                if n % 100 == 0:
                    write_json(FILE, done)
                    print(n, '/', len(todo), round(time.time() - t0), 's', flush=True)
    used = set(texts)
    write_json(FILE, {t: s for t, s in done.items() if t in used})
    print('done,', len(todo), 'new', round(time.time() - t0), 's')
