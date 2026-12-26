#!/bin/sh
# Teste do módulo (contrato do meu-bot): linhas "ferramenta<TAB>nome<TAB>descrição" e, no fim, "teste=ok" ou "teste=erro <motivo>".
AQUI=$(cd "$(dirname "$0")" && pwd)
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
MODULO_DIR=${MODULO_DIR:-$HOME/.local/share/meu-bot/modulos/buffer}
. "$AQUI/config.sh"
printf 'ferramenta\tbuffer\tPágina para programar vídeos pelo Buffer em 127.0.0.1:%s\n' "$PORTA"
command -v node >/dev/null 2>&1 || { echo "teste=erro falta o Node (20 ou mais novo)"; exit 0; }
TOKEN=""
for f in "${MODULO_PAGINA_TOKEN:-}" "$MODULO_DIR/pagina.token"; do [ -n "$f" ] && [ -f "$f" ] && { TOKEN=$(cat "$f"); break; }; done
[ -n "$TOKEN" ] || { echo "teste=erro o módulo não está ligado nesta máquina (sem o token da página)"; exit 0; }
node -e '
fetch(`http://127.0.0.1:${process.argv[1]}/api/contas?fresco=1`, { headers: { authorization: `Bearer ${process.argv[2]}` }, signal: AbortSignal.timeout(60000) })
  .then(async r => { const j = await r.json(); console.log(!r.ok ? `teste=erro a página respondeu ${r.status}` : j.erro ? `teste=erro ${j.erro}` : j.contas.length ? "teste=ok" : "teste=erro nenhuma conta conectada no Buffer"); })
  .catch(() => console.log("teste=erro a página não respondeu (desligue e ligue o módulo)"));' "$PORTA" "$TOKEN"
