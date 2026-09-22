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
    import ddddocr
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 1024 * 1024
    engine = ddddocr.DdddOcr(show_ad=False, use_gpu=False)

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
            result = engine.classification(image).strip().upper()
        print(json.dumps({'code': result if re.fullmatch('[A-Z0-9]{4}', result) else ''}), flush=True)
    except Exception:
        print('{"code":""}', flush=True)
