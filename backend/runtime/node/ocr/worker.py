"""Private stdin/stdout worker. Receives captcha bytes only, never account data."""
import base64
import contextlib
import io
import json
import os
import re
import sys

# Suppress native library diagnostics too: upstream payloads must not reach logs.
os.dup2(os.open(os.devnull, os.O_WRONLY), 2)
with contextlib.redirect_stdout(io.StringIO()):
    import onnxruntime
    from ddddocr.core.ocr_engine import OCREngine
    from ddddocr.models.model_loader import ModelLoader
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 1024 * 1024

    # ddddocr 1.6.1's loader does not expose SessionOptions. Keep the override
    # inside this pinned runtime adapter; pool size owns parallelism, not each model.
    class BoundedLoader(ModelLoader):
        def load_model(self, model_path):
            options = onnxruntime.SessionOptions()
            options.intra_op_num_threads = 1
            options.inter_op_num_threads = 1
            options.add_session_config_entry('session.intra_op.allow_spinning', '0')
            options.add_session_config_entry('session.inter_op.allow_spinning', '0')
            return onnxruntime.InferenceSession(model_path, sess_options=options,
                                               providers=['CPUExecutionProvider'])

    class BoundedOcr(OCREngine):
        def initialize(self, **kwargs):
            self.model_loader = BoundedLoader(use_gpu=False)
            super().initialize(**kwargs)

    engine = BoundedOcr(use_gpu=False)

if '--check-config' in sys.argv:
    options = engine.session.get_session_options()
    print(json.dumps({'intra': options.intra_op_num_threads,
                      'inter': options.inter_op_num_threads,
                      'spinning': options.get_session_config_entry('session.intra_op.allow_spinning')}))
    sys.exit(0)

print('{"ready":true}', flush=True)
for line in sys.stdin.buffer:
    try:
        if len(line) > 350000:
            raise ValueError('input limit')
        image = base64.b64decode(json.loads(line)['image'], validate=True)
        if not 0 < len(image) <= 256 * 1024:
            raise ValueError('image limit')
        with Image.open(io.BytesIO(image)) as decoded:
            if decoded.format not in ('PNG', 'JPEG', 'GIF', 'BMP', 'WEBP'):
                raise ValueError('image format')
            if max(decoded.size) > 2048 or decoded.width * decoded.height > 1024 * 1024:
                raise ValueError('pixel limit')
            decoded.verify()
        with contextlib.redirect_stdout(io.StringIO()):
            result = engine.predict(image).strip().upper()
        print(json.dumps({'code': result if re.fullmatch('[A-Z0-9]{4}', result) else ''}), flush=True)
    except Exception:
        print('{"code":""}', flush=True)
