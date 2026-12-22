<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$config = require dirname(__DIR__, 2) . '/src/bootstrap.php';
try {
    $pdo = \Flujo\Database::connect($config);
    $version = (int) $pdo->query('SELECT MAX(version) FROM schema_versions')->fetchColumn();
    echo json_encode(['ok' => true, 'database' => 'connected', 'schemaVersion' => $version], JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    error_log($error->getMessage());
    http_response_code(503);
    echo json_encode(['ok' => false, 'message' => 'Base de datos no disponible o pendiente de instalación.'], JSON_THROW_ON_ERROR);
}
