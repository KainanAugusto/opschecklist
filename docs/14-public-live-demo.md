# Demonstração pública com confirmação real

A rota `/portfolio/opschecklist/demo/` usa a fila Dexie do produto para persistir
respostas antes de enviá-las. O endpoint público `/portfolio/opschecklist/api/sync`
confirma e persiste respostas e conclusão em SQLite. A API privada NestJS do
produto e seus dados de clientes continuam separados.

## Fluxo e regras

1. O visitante recebe uma capability aleatória de 256 bits, mantida no IndexedDB.
2. Cada resposta é persistida localmente com UUID de idempotência e ordem da fila.
3. Com conexão, a fila envia as mutações ao servidor com timeout de 8 segundos.
   Uma falha preserva o trabalho; reconexão ou reenvio concilia a fila.
4. O servidor valida os três IDs de item, resultado/valor, tipo de mutação e UUID.
   Concluir exige três respostas; falhas continuam registradas e não são convertidas
   em conformidade. Uma execução concluída não aceita novas respostas.
5. Transação SQLite aplica os efeitos e registra IDs. Mesmo UUID e payload produz
   `replayed`; mesmo UUID com payload diferente produz `id_conflict`.
6. A UI só reconhece confirmações após validar o recibo Zod e os IDs do lote.
   O download JSON contém respostas, assinatura local e comprovante do servidor.

A assinatura textual permanece no aparelho. O servidor recebe apenas uma chave
constante de evidência local. Sessões são isoladas pelo hash SHA-256 da capability;
não existe endpoint de listagem pública. Reiniciar gera outra sessão. Respostas
inativas são removidas após 7 dias. Limites: 100 mutações por lote, 200 por sessão,
10 mil sessões, body de 32 KiB e rate limit Nginx de 30 pedidos/minuto/IP com burst12.

## Operação

Runtime Node24, HTTP e SQLite embutidos; sem dependências adicionais. O container
é nonroot, filesystem somente leitura exceto volume `data`, memória máxima80MiB,
restart automático, healthcheck e logs limitados. Bind HTTP somente em loopback;
Nginx publica apenas o prefixo da demonstração com HTTPS. O token de sessão é
Bearer, aceito apenas em origem própria; nunca deve ser registrado em logs.

Build na raiz: `docker build -f deploy/public-api/Dockerfile -t local/opschecklist-api:TAG .`.
Crie `data` com UID1000, configure `OPS_API_IMAGE` no Compose e suba
`docker compose -f compose.yaml up -d`. Instale a zona de rate limit no contexto
HTTP e o fragmento `nginx.conf` no server do portfólio, antes de testar/recarregar.
Exporte a UI via `node scripts/export-demo.mjs DIRETORIO`.

`deploy/public-api/backup.sh` faz backup online consistente, incluindo WAL,
verifica `PRAGMA integrity_check` em uma conexão independente e mantém arquivos
privados por sete dias em `/srv/backups/opschecklist`. É chamado pelo job diário
existente `backup-apps`. O volume é preservado durante releases. Os backups têm
retenção própria de sete dias; a assinatura textual não é enviada ao servidor.

## Validação

`node --test deploy/public-api/ledger.test.mjs` verifica completude, preservação
de falhas, isolamento de sessão, replay, conflito de UUID, limites e persistência.
Os testes Vitest da UI cobrem restauração offline, validação de assinatura,
reenvio e preservação da fila quando a rede falha. A entrega valida o fluxo
real no navegador e a persistência após reiniciar o container.
