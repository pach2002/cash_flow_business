<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||($argv[1]??'')!=='--reset')exit("Uso: php portal/bin/reset-model.php --reset\nReinicia solamente la base configurada, con respaldo previo.\n");
$config=require dirname(__DIR__).'/src/bootstrap.php';
$db=\Flujo\Database::connect($config);
$order=['monthly_record_units','monthly_record_terms','monthly_records','monthly_sales','condition_months','product_month_units','product_months','product_units','contract_conditions','products','unit_types','projection_rates','saved_scenarios','model_settings','schema_versions'];
$tables=$db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
if(array_diff($tables,$order))throw new RuntimeException('Hay tablas ajenas al proyecto; no se reinició la base.');
$backup=[];
foreach($tables as $t)$backup[$t]=['schema'=>$db->query("SHOW CREATE TABLE `$t`")->fetch(PDO::FETCH_NUM)[1],'rows'=>$db->query("SELECT * FROM `$t`")->fetchAll()];
$dir=dirname(__DIR__).'/storage/backups';
if(!is_dir($dir))mkdir($dir,0700,true);
$path=$dir.'/before-reset-v3-'.gmdate('Ymd-His').'.json';
if(file_put_contents($path,json_encode($backup,JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE))===false)throw new RuntimeException('No se pudo guardar el respaldo.');
foreach($order as $t)if(in_array($t,$tables,true))$db->exec("DROP TABLE `$t`");
$db->exec(file_get_contents(dirname(__DIR__).'/database/schema.sql'));
$db->exec(file_get_contents(dirname(__DIR__).'/database/seed.sql'));
echo "Modelo 3 instalado. Sin ventas ni escenarios; catálogos iniciales disponibles. Respaldo: $path\n";
