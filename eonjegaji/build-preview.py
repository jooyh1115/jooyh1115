# 서버 없이 도는 단일 HTML 미리보기(데모 모드)를 만든다: python3 build-preview.py
import re, pathlib
root = pathlib.Path(__file__).parent
s = (root / 'public/index.html').read_text()
core = (root / 'public/core.js').read_text()
s = re.sub(r'<!doctype html>\s*<html[^>]*>\s*<head>', '', s)
s = s.replace('</head>\n<body>', '').replace('</body>\n</html>', '')
s = re.sub(r'<link rel="(stylesheet|manifest|icon|apple-touch-icon)"[^>]*>\n?', '', s)
s = s.replace('<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>\n', '')
s = re.sub(r'<script src="core\.js[^"]*"></script>', lambda m: '<script>\n' + core + '\n</script>', s)
pass
(root / 'preview.html').write_text(s)
print('preview.html', len(s))
