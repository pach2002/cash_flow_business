<?php
declare(strict_types=1);
require dirname(__DIR__).'/src/http.php';
header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: no-cache');
readfile(dirname(__DIR__,2).'/scenario.js');
