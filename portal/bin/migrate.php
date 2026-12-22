<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
$config=require dirname(__DIR__).'/src/bootstrap.php';
require_once dirname(__DIR__).'/src/Migration.php';
try{
    \Flujo\Migration::upgrade(\Flujo\Database::connect($config),dirname(__DIR__).'/storage/backups');
    echo "Modelo relacional v3 disponible.\n";
}catch(Throwable $e){fwrite(STDERR,$e->getMessage()."\n");exit(1);}
