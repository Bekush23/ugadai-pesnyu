#!/bin/bash
# Запуск игры локально: двойной клик по этому файлу.
# ES-модули не работают при открытии index.html напрямую (file://),
# поэтому поднимаем маленький веб-сервер на этом компьютере.
cd "$(dirname "$0")"
PORT=8000
echo "Игра: http://localhost:$PORT  (чтобы остановить — закройте это окно или нажмите Ctrl+C)"
( sleep 1; open "http://localhost:$PORT" ) &
python3 -m http.server $PORT
