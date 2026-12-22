<?php
declare(strict_types=1);
$config=require dirname(__DIR__,2).'/src/http.php';
header('Content-Type: application/json; charset=utf-8');
try{
    $repository=new \Flujo\Repository(\Flujo\Database::connect($config));
    $method=$_SERVER['REQUEST_METHOD'];
    if($method==='GET'){
        $action=$_GET['action']??'load';
        if($action==='scenarios')$result=['scenarios'=>$repository->scenarios()];
        elseif($action==='load'){$result=$repository->current();$result['model']=\Flujo\Model::client($result['model']);}
        elseif($action==='flows'){
            $months=\Flujo\Model::integer($_GET['months']??60,1,3600,'Horizonte');
            $result=['flows'=>\Flujo\Model::flows($repository->current()['model'],$months)];
        }else throw new DomainException('Consulta desconocida.');
    }elseif($method==='POST'){
        if(!hash_equals($_SESSION['csrf'],$_SERVER['HTTP_X_CSRF_TOKEN']??'')){http_response_code(403);echo json_encode(['error'=>'Sesión inválida. Recarga la página.']);exit;}
        if((int)($_SERVER['CONTENT_LENGTH']??0)>8000000)throw new DomainException('Solicitud demasiado grande.');
        $body=json_decode(file_get_contents('php://input'),true,512,JSON_THROW_ON_ERROR);
        $action=$body['action']??'save';
        if($action==='accept-history'){
            if(($body['accepted']??false)!==true)throw new DomainException('Debes aceptar la advertencia.');
            $_SESSION['history_accepted']=time();$result=['accepted'=>true];
        }elseif($action==='save'||$action==='restore'){
            $accepted=($body['acceptHistory']??false)===true && time()-($_SESSION['history_accepted']??0)<600;
            $revision=\Flujo\Model::integer($body['revision']??null,1,PHP_INT_MAX,'Revisión');
            $restoreId=$action==='restore'?\Flujo\Model::integer($body['scenarioId']??null,1,PHP_INT_MAX,'Escenario'):null;
            $mode=$action==='restore'?'restore':($body['mode']??'main');
            $createVersion=$action==='restore'||($body['createVersion']??true)===true;
            $result=$repository->save($body['model']??[],$revision,$mode,$accepted,$body['name']??($action==='restore'?'Restauración':'Guardar versión'),$restoreId,$createVersion);
            $result['model']=\Flujo\Model::client($result['model']);
        }else throw new DomainException('Operación desconocida.');
    }else{http_response_code(405);header('Allow: GET, POST');$result=['error'=>'Método no permitido.'];}
    echo json_encode($result,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
}catch(\Flujo\Conflict $e){http_response_code(409);echo json_encode(['error'=>$e->getMessage()]);}
catch(DomainException|JsonException|TypeError $e){http_response_code(422);echo json_encode(['error'=>$e instanceof TypeError?'Estructura de datos inválida.':$e->getMessage()]);}
catch(Throwable $e){error_log((string)$e);http_response_code(500);echo json_encode(['error'=>'No fue posible completar la operación. No se guardaron cambios parciales.']);}
