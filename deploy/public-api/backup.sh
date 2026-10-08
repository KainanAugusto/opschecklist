#!/usr/bin/env bash
# Executar como root no host, após os dumps PostgreSQL de backup-apps.
set -Eeuo pipefail
umask 077
root=/srv/backups/opschecklist
install -d -m 0700 "$root"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
scratch="/tmp/opschecklist-$stamp.sqlite"
destination="$root/opschecklist-$stamp.sqlite"
cleanup() { docker exec opschecklist-api node -e 'require("node:fs").unlinkSync(process.argv[1])' "$scratch" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# SQLite online backup inclui transações WAL; copiar apenas o .sqlite seria incompleto.
docker exec opschecklist-api node --input-type=module -e '
  import {DatabaseSync, backup} from "node:sqlite";
  const source = new DatabaseSync("/data/opschecklist.sqlite", {readOnly:true});
  await backup(source, process.argv[1]);
  source.close();
  const restored = new DatabaseSync(process.argv[1], {readOnly:true});
  if (restored.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error("Invalid backup");
  restored.close();
' "$scratch"
docker exec opschecklist-api node -e 'process.stdout.write(require("node:fs").readFileSync(process.argv[1]))' "$scratch" > "$destination"
chmod 600 "$destination"
sha256sum "$destination" > "$destination.sha256"
# Somente os arquivos gerenciados por este script; nenhuma remoção no banco live.
find "$root" -maxdepth 1 -type f -name 'opschecklist-*.sqlite*' -mmin +10080 -delete
printf 'OpsChecklist backup consistente e integridade verificada: %s\n' "$destination"
