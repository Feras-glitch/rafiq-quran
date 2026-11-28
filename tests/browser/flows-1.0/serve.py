# Serves the 1.0 dist at / and the 0.46 dist at /old/ on one origin, so both versions open the same copied browser profiles.
import http.server, os, functools
NEW='/home/claude/rafiq/rafiq-quran-0.35-complete/work/development/dist'
TEST='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/a13/testroot'
OLD='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/old046/dist'
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p=path.split('?',1)[0].split('#',1)[0]
        if p.startswith('/__test__/') and os.path.exists(TEST+'/'+p[10:]): return TEST+'/'+p[10:]
        if p.startswith('/__test__/'): root,rest=NEW,p[10:]
        elif p.startswith('/old/'): root,rest=OLD,p[5:]
        else: root,rest=NEW,p.lstrip('/')
        return os.path.join(root,*[x for x in rest.split('/') if x not in ('','..')])
    def end_headers(self):
        self.send_header('Cache-Control','no-store'); super().end_headers()
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',8820),H).serve_forever()
