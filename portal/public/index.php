<?php
declare(strict_types=1);
$config=require dirname(__DIR__).'/src/http.php';
try{
    $repository=new \Flujo\Repository(\Flujo\Database::connect($config));
    $current=$repository->current();
    $bootstrap=['model'=>\Flujo\Model::client($current['model']),'revision'=>$current['revision'],'csrf'=>$_SESSION['csrf']];
    $json=json_encode($bootstrap,JSON_THROW_ON_ERROR|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT);
    $html=file_get_contents(dirname(__DIR__,2).'/index.html');
    $html=preg_replace_callback('/<script>/',fn()=>'<script>window.PORTAL_BOOTSTRAP='.$json.';</script><script>',$html,1);
    $html=str_replace('id="saveScenario"','id="saveScenario" hidden',$html);
    $scenarioVersion=substr(hash_file('sha256',dirname(__DIR__,2).'/scenario.js'),0,12);
    $portalVersion=substr(hash_file('sha256',__DIR__.'/portal.js'),0,12);
    $html=str_replace('<script src="scenario.js"></script>','<script src="scenario.php?v='.$scenarioVersion.'"></script><script src="portal.js?v='.$portalVersion.'"></script>',$html);
    header('Content-Type: text/html; charset=utf-8');
    echo $html;
}catch(Throwable $e){
    error_log((string)$e);http_response_code(503);
    echo '<!doctype html><html lang="es"><meta charset="utf-8"><title>Conexión pendiente</title><h1>La base de datos no está disponible</h1><p>Activa MySQL en XAMPP y ejecuta portal/bin/setup.php.</p></html>';
}
