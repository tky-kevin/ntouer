"""Offline model smoke on synthetic images; not an NTOU accuracy benchmark."""
import base64
import io
import json
from pathlib import Path
import subprocess
import sys
import time
from PIL import Image, ImageDraw, ImageFont

font = ImageFont.load_default(size=36)
samples = ['AB12', '7392', 'KF57', 'NP83', '2468']
lines = []
for text in samples:
    image = Image.new('RGB', (140, 56), 'white')
    ImageDraw.Draw(image).text((10, 5), text, font=font, fill='black')
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    lines.append(json.dumps({'image': base64.b64encode(buffer.getvalue()).decode('ascii')}))
lines.append(json.dumps({'image': base64.b64encode(b'not an image').decode('ascii')}))
started = time.monotonic()
config = subprocess.run([sys.executable, '-I', '-u', str(Path(__file__).with_name('worker.py')), '--check-config'],
                        text=True, capture_output=True, timeout=45)
assert config.returncode == 0 and json.loads(config.stdout) == {'intra': 1, 'inter': 1, 'spinning': '0'}
process = subprocess.run([sys.executable, '-I', '-u', str(Path(__file__).with_name('worker.py'))],
                         input='\n'.join(lines) + '\n', text=True, capture_output=True, timeout=45)
try:
    results = [json.loads(line) for line in process.stdout.splitlines()]
    assert process.returncode == 0 and results[0] == {'ready': True}
    assert len(results) == len(samples) + 2
    matched = sum(result['code'] == expected for result, expected in zip(results[1:], samples))
    assert results[-1] == {'code': ''}
    print(json.dumps({'event': 'local_ocr_smoke', 'matched': matched, 'samples': len(samples),
                      'invalidImageRejected': True, 'boundedThreads': True,
                      'seconds': round(time.monotonic() - started, 2)}))
    sys.exit(0 if matched == len(samples) else 1)
except Exception:
    print('{"event":"local_ocr_smoke_failed"}')
    sys.exit(1)
