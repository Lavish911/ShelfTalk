"""Serve locally and open the demo without installing dependencies."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import webbrowser

os.chdir(Path(__file__).parent)
with ThreadingHTTPServer(('127.0.0.1', 0), SimpleHTTPRequestHandler) as server:
    url = f'http://127.0.0.1:{server.server_port}/?local'
    print(f'Open {url} in Chrome. Press Ctrl+C to stop.', flush=True)
    webbrowser.open(url)
    server.serve_forever()
