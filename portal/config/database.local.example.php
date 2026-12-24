<?php
declare(strict_types=1);

// Copia este archivo como database.local.php en producción y reemplaza los valores.
// database.local.php no se versiona porque contiene credenciales.
return [
    'host' => 'hostname-mysql-de-dreamhost',
    'port' => 3306,
    'database' => 'flujo_ventas',
    'username' => 'usuario_mysql',
    'password' => 'contraseña_mysql',
    'allow_remote' => true,
];
