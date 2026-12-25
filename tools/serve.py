#!/usr/bin/env python3
"""Локальный запуск игры: python3 tools/serve.py [порт]

Обычный `python3 -m http.server` не годится: браузер запоминает файлы, и после обновления
новая страница получает старые скрипты — игра открывается, но ничего не нажимается.
Здесь скрипты и стили отдаются по адресу с номером версии (как на сайте, см. build-site.sh),
а запоминать файлы браузеру запрещено.
"""
import http.server
import os
import re
import socket
import sys
import threading
import time
import webbrowser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def version():
    """Меняется, когда меняется любой скрипт или стиль."""
    files = [os.path.join(ROOT, "style.css")]
    for folder, _, names in os.walk(os.path.join(ROOT, "js")):
        files += [os.path.join(folder, n) for n in names if n.endswith(".js")]
    return "%x" % max(os.stat(f).st_mtime_ns for f in files)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        if self.path.split("?")[0] not in ("/", "/index.html"):
            return super().do_GET()
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            html = f.read()
        v = version()
        html = html.replace('src="js/main.js"', f'src="js-{v}/main.js"')
        html = html.replace('href="style.css"', f'href="style-{v}.css"')
        body = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def translate_path(self, path):
        path = re.sub(r"^/js-[0-9a-f]+/", "/js/", path)
        return super().translate_path(re.sub(r"^/style-[0-9a-f]+\.css", "/style.css", path))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    args = [a for a in sys.argv[1:] if a != "--no-open"]
    port = int(args[0]) if args else 8000
    # ?v=… — чтобы браузер не показал и саму страницу из памяти
    url = f"http://localhost:{port}/?v={int(time.time())}"
    show = (lambda: None) if "--no-open" in sys.argv else (lambda: webbrowser.open(url))
    with socket.socket() as s:
        s.settimeout(1)
        busy = s.connect_ex(("127.0.0.1", port)) == 0
    if busy:
        print(f"Порт {port} уже занят: скорее всего, игра уже запущена в другом окне. Открываю её.")
        show()
        return
    server = http.server.ThreadingHTTPServer(("", port), Handler)
    print(f"Игра: {url}\nНе закрывайте это окно, пока играете. Остановить — Ctrl+C.", flush=True)
    threading.Timer(0.5, show).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
