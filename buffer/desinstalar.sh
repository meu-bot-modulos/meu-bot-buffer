#!/bin/sh
# Desliga o módulo: para a página. O histórico (~/.local/share/meu-bot-buffer) fica, e o que já está no Buffer sai na hora marcada.
set -eu
AQUI=$(cd "$(dirname "$0")" && pwd)
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
: "${MODULO_DIR:?rode pelo meu-bot (página Módulos): falta MODULO_DIR}"
. "$AQUI/config.sh"
parar
echo "$ID=parado (o que já está programado no Buffer continua valendo)"
