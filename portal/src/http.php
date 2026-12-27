<?php
declare(strict_types=1);
$config=require __DIR__.'/bootstrap.php';
if(!in_array($_SERVER['REMOTE_ADDR']??'',['127.0.0.1','::1'],true) && ($config['allow_remote']??false)!==true){
    http_response_code(403);exit('Este portal está habilitado solo para uso local.');
}
if(session_status()!==PHP_SESSION_ACTIVE){
    session_set_cookie_params(['httponly'=>true,'samesite'=>'Strict','secure'=>!empty($_SERVER['HTTPS'])]);
    session_start();
}

$allowedAccessLevels=['administrador','broker','project_manager'];
$isAuthenticated=($_SESSION['logged_in']??false)===true;
$accessLevel=$_SESSION['accesslevel']??null;
// Solo el servidor de desarrollo PHP, enlazado a loopback, permite pruebas sin login.
// No se concede una sesión de administrador ni se utilizan cabeceras del cliente.
$localDevelopment = PHP_SAPI === 'cli-server'
    && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
    && in_array($_SERVER['SERVER_NAME'] ?? '', ['127.0.0.1', '::1', '[::1]'], true);
if(!$localDevelopment && (!$isAuthenticated || !is_string($accessLevel) || !in_array($accessLevel,$allowedAccessLevels,true))){
    header('Cache-Control: no-store, private, max-age=0');
    header('Pragma: no-cache');
    header('Location: /admin/login/',true,302);
    exit;
}

$_SESSION['csrf']??=bin2hex(random_bytes(32));
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
return $config;
