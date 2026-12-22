<?php
declare(strict_types=1);

$config = [
    'host' => getenv('FLUJO_DB_HOST') ?: '127.0.0.1',
    'port' => (int) (getenv('FLUJO_DB_PORT') ?: 3306),
    'database' => getenv('FLUJO_DB_NAME') ?: 'flujo_ventas',
    'username' => getenv('FLUJO_DB_USER') ?: 'root',
    'password' => getenv('FLUJO_DB_PASSWORD') !== false ? getenv('FLUJO_DB_PASSWORD') : '',
];
$local = __DIR__ . '/database.local.php';
if (is_file($local)) {
    $config = array_replace($config, require $local);
}
return $config;
