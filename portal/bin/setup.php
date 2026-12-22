<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
$config = require dirname(__DIR__) . '/src/bootstrap.php';
require_once dirname(__DIR__) . '/src/Migration.php';
try {
    $server = \Flujo\Database::connect($config, false);
    $database = $config['database'];
    $server->exec("CREATE DATABASE IF NOT EXISTS `{$database}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo = \Flujo\Database::connect($config);
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    if ($tables !== []) {
        if (in_array('schema_versions', $tables, true) && (int) $pdo->query('SELECT MAX(version) FROM schema_versions')->fetchColumn() >= 1) {
            \Flujo\Migration::upgrade($pdo,dirname(__DIR__).'/storage/backups');
            echo "La base ya está instalada. No se modificaron los registros.\n";
            exit(0);
        }
        throw new RuntimeException('La base contiene tablas previas o una instalación incompleta. No se sobrescribió ninguna tabla.');
    }
    // MariaDB ejecuta DDL fuera de transacciones; no se intenta borrar una instalación parcial.
    $pdo->exec(file_get_contents(dirname(__DIR__) . '/database/schema.sql'));
    $pdo->beginTransaction();
    $pdo->exec(file_get_contents(dirname(__DIR__) . '/database/seed.sql'));
    $pdo->commit();
    \Flujo\Migration::upgrade($pdo,dirname(__DIR__).'/storage/backups');
    echo "Base flujo_ventas instalada: 2 destinos, 1 producto y 5 condiciones. Sin ventas cargadas.\n";
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, "No se pudo preparar la base: " . $error->getMessage() . "\n");
    exit(1);
}
