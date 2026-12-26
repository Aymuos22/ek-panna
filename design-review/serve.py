from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os
ROOT=Path(__file__).resolve().parent.parent
class Handler(SimpleHTTPRequestHandler):
 def translate_path(self,path):
  path=path.split('?')[0]
  if '..' in Path(path).parts: return str(ROOT/'design-review/not-found')
  if path.startswith('/design-review/'): return str(ROOT/path.lstrip('/'))
  if path.startswith('/fonts/'): return str(ROOT/'node_modules'/path.removeprefix('/fonts/'))
  if path.startswith('/reference/'): return str(ROOT/'out/design'/path.removeprefix('/reference/'))
  target=ROOT/'dist/client'/path.lstrip('/')
  return str(target if target.is_file() else ROOT/'dist/client/index.html')
 def log_message(self,*args): pass
ThreadingHTTPServer(('127.0.0.1',8766),Handler).serve_forever()
