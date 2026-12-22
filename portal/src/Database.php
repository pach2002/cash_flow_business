<?php
declare(strict_types=1);

namespace Flujo;

use PDO;
use InvalidArgumentException;

final class Database
{
    public static function connect(array $config, bool $selectDatabase = true): PDO
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/D', $config['database'])) {
            throw new InvalidArgumentException('Nombre de base de datos inválido.');
        }
        $dsn = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $config['host'], $config['port']);
        if ($selectDatabase) {
            $dsn .= ';dbname=' . $config['database'];
        }
        $pdo = new PDO($dsn, $config['username'], $config['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 3,
        ]);
        $pdo->exec("SET time_zone = '+00:00'");
        return $pdo;
    }
}
