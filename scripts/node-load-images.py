"""Generate deterministic, synthetic CAPTCHA-like images; never school accuracy evidence."""
import base64
import io
import json
from PIL import Image, ImageDraw, ImageFont

samples = []
for size in [32, 36]:
    for offset in [5, 10]:
        for text in ['AB12', '7392', 'KF57', 'NP83', '2468']:
            image = Image.new('RGB', (140, 56), 'white')
            ImageDraw.Draw(image).text((offset, 5), text, font=ImageFont.load_default(size=size), fill='black')
            buffer = io.BytesIO()
            image.save(buffer, format='PNG')
            samples.append({'expected': text, 'image': base64.b64encode(buffer.getvalue()).decode('ascii')})
print(json.dumps(samples))
