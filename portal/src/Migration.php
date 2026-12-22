<?php
declare(strict_types=1);
namespace Flujo;
use PDO;
final class Migration {
    public static function upgrade(PDO $db,string $backupDirectory): void {
        if((int)$db->query('SELECT MAX(version) FROM schema_versions')->fetchColumn()>=3)return;
        throw new \RuntimeException('El modelo cambió. Ejecuta bin/reset-model.php --reset para respaldar y reiniciar con el modelo 3.');
    }
}
