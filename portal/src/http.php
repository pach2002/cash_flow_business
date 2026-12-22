<?php
declare(strict_types=1);
$config=require __DIR__.'/bootstrap.php';
if(!in_array($_SERVER['REMOTE_ADDR']??'',['127.0.0.1','::1'],true)){
    http_response_code(403);exit('Este portal está habilitado solo para uso local.');
}
session_set_cookie_params(['httponly'=>true,'samesite'=>'Strict','secure'=>!empty($_SERVER['HTTPS'])]);
session_start();
$_SESSION['csrf']??=bin2hex(random_bytes(32));
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
return $config;
