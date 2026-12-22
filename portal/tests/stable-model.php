<?php
declare(strict_types=1);
$config=require dirname(__DIR__).'/src/bootstrap.php';
use Flujo\Database;
use Flujo\Model;
use Flujo\Repository;
$name='flujo_ventas_test_'.gmdate('YmdHis').'_'.bin2hex(random_bytes(3));$passed=0;
function check(bool $ok,string $label):void{global $passed;if(!$ok)throw new RuntimeException($label);$passed++;echo "OK: $label\n";}
function rejects(callable $fn,string $label):void{try{$fn();}catch(DomainException|Flujo\Conflict $e){check(true,$label);return;}throw new RuntimeException('No rechazó: '.$label);}
$server=Database::connect($config,false);$server->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
try{
 $config['database']=$name;$db=Database::connect($config);
 $db->exec(file_get_contents(dirname(__DIR__).'/database/schema.sql'));
 $db->exec(file_get_contents(dirname(__DIR__).'/database/seed.sql'));
 $repo=new Repository($db);$initial=$repo->current();$m=$initial['model'];$r=$initial['revision'];
 check(count($db->query('SHOW TABLES')->fetchAll())===9,'Nueve tablas; sin copias mensuales de términos ni composición');
 check(count($m['products'][0]['conditions'])===5,'Cinco condiciones iniciales sin ventas');
 $m['products'][0]['conditions'][0]['rgMonths']=24;
 $saved=$repo->save($m,$r,'main',false,'RG 24');$m=$saved['model'];$r=$saved['revision'];$snapshot=$saved['scenarioId'];
 check((int)$db->query('SELECT rent_months FROM contract_conditions WHERE id=1')->fetchColumn()===24,'RG 24 guardada directamente en la condición');
 check($repo->current()['model']['products'][0]['conditions'][0]['rgMonths']===24,'Recarga conserva RG 24');
 check((int)$db->query('SELECT COUNT(*) FROM monthly_sales')->fetchColumn()===0,'Editar condición no crea filas mensuales');
 $bad=$m;$bad['products'][0]['conditions'][0]['monthTerms'][23]=Model::terms($bad['products'][0]['conditions'][0]);
 rejects(fn()=>$repo->save($bad,$r,'main',false,'Inválido'),'Rechaza configuración mensual antigua');
 $m['products'][0]['conditions'][0]['sales'][23]=2.5;
 $saved=$repo->save($m,$r,'projection',false,'Venta futura');$m=$saved['model'];$r=$saved['revision'];
 check((int)$db->query('SELECT COUNT(*) FROM monthly_sales')->fetchColumn()===1,'Una fila por venta mensual capturada');
 $bad=$m;$bad['products'][0]['conditions'][0]['rgMonths']=36;
 rejects(fn()=>$repo->save($bad,$r,'main',false,'Cambio'),'Protege condición con ventas');
 rejects(fn()=>$repo->save($bad,$r,'projection',true,'Cambio'),'Playground no corrige términos de condición vendida');
 $bad['products'][0]['conditions'][0]['sales']=[];
 rejects(fn()=>$repo->save($bad,$r,'main',false,'Cambio'),'Borrar ventas en la solicitud no evita protección');
 $bad=$m;$bad['products'][0]['composition'][0]['quantity']=2;
 rejects(fn()=>$repo->save($bad,$r,'main',false,'Composición'),'Protege composición de producto vendido');
 $m['products'][0]['conditions'][0]['name']='Nombre corregido';
 $saved=$repo->save($m,$r,'main',false,'Nombre');$m=$saved['model'];$r=$saved['revision'];
 check($m['products'][0]['conditions'][0]['name']==='Nombre corregido','Renombrar no cambia términos');
 $new=$m['products'][0]['conditions'][0];$new['id']=$m['nextIds']++;$new['name']='RG 36 independiente';$new['rgMonths']=36;$new['sales']=[23=>1];$m['products'][0]['conditions'][]=$new;
 $saved=$repo->save($m,$r,'projection',false,'Nueva condición');$m=$saved['model'];$r=$saved['revision'];
 check($m['products'][0]['conditions'][0]['rgMonths']===24 && count($m['products'][0]['conditions'])===6,'Nueva condición conserva la anterior');
 $f=Model::flows($m,80);
 check($f['rg'][23]===0.0 && $f['rg'][24]===15750.0,'RG comienza al mes siguiente y suma condiciones');
 check($f['rg'][47]===15750.0 && $f['rg'][48]===4500.0 && $f['rg'][60]===0.0,'RG vence por duración de cada condición');
 check($f['real'][23]===1312500.0 && abs($f['collection'][24]-76562.5)<0.001,'Precio, enganches y cobranza conservan fórmulas');
 check(abs($f['final'][24]-($f['collection'][24]-$f['rg'][24]))<0.001,'Flujo final descuenta RG');
 $bad=$m;$bad['units'][0]['stock']=1;
 rejects(fn()=>$repo->save($bad,$r,'main',false,'Stock'),'Stock compartido validado');
 $bad=$m;$bad['products'][0]['conditions'][0]['sales'][22]=1.5;
 rejects(fn()=>$repo->save($bad,$r,'main',true,'Real'),'Históricos enteros');
 $bad=$m;$bad['products'][0]['conditions'][0]['sales'][22]=1;
 rejects(fn()=>$repo->save($bad,$r,'main',false,'Real'),'Históricos requieren aviso');
 $saved=$repo->save($bad,$r,'main',true,'Histórico');$m=$saved['model'];$r=$saved['revision'];
 $m['products'][0]['conditions'][0]['rgMonths']=18;
 $saved=$repo->save($m,$r,'main',true,'Corrección');$m=$saved['model'];$r=$saved['revision'];
 check($m['products'][0]['conditions'][0]['rgMonths']===18,'Corrección explícita actualiza condición completa');
 rejects(fn()=>$repo->save($m,$r-1,'main',true,'Vieja'),'Conflicto entre revisiones');
 rejects(fn()=>$repo->save([],$r,'restore',false,'Restauración',$snapshot),'Restaurar históricos requiere aviso');
 $saved=$repo->save([],$r,'restore',true,'Restauración',$snapshot);$m=$saved['model'];$r=$saved['revision'];
 check($m['products'][0]['conditions'][0]['rgMonths']===24 && !$m['products'][0]['conditions'][0]['sales'],'Restauración completa del nuevo modelo');
 $db->exec("CREATE TRIGGER fail_test BEFORE INSERT ON contract_conditions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test rollback'");
 $before=$repo->current();$copies=count($repo->scenarios());
 try{$repo->save($m,$r,'main',false,'Fallo');throw new RuntimeException('No falló SQL');}catch(PDOException $e){}
 check($repo->current()===$before && count($repo->scenarios())===$copies,'Fallo SQL revierte datos, revisión y copias');
 $db->exec('DROP TRIGGER fail_test');
 echo "TOTAL: $passed pruebas correctas.\n";
 file_put_contents(dirname(__DIR__).'/storage/test-report-v3.json',json_encode(['passed'=>$passed,'at'=>gmdate(DATE_ATOM)]));
}finally{$db=null;$repo=null;$server->exec("DROP DATABASE `$name`");}
