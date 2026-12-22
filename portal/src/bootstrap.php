<?php
declare(strict_types=1);

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/Model.php';
require_once __DIR__ . '/Repository.php';
date_default_timezone_set('America/Cancun');
return require dirname(__DIR__) . '/config/database.php';
