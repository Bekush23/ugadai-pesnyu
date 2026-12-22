#!/bin/bash
# Тесты из терминала: ./tests/run.sh
cd "$(dirname "$0")/.."
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/run-cli.mjs
