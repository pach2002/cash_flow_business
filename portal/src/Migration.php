<?php
declare(strict_types=1);
namespace Flujo;
use PDO;
final class Migration {
    public static function upgrade(PDO $db,string $backupDirectory): void {
        $columns=$db->query("SHOW COLUMNS FROM contract_conditions LIKE 'final_payment_amount'")->fetch();
        if(!$columns){
            $db->exec('ALTER TABLE contract_conditions ADD COLUMN final_payment_amount DECIMAL(18,2) NOT NULL DEFAULT 0 AFTER financing_months');
            $db->exec("ALTER TABLE contract_conditions ADD CONSTRAINT condition_final_payment CHECK (final_payment_amount >= 0 AND ((down_payment_percent = 100 AND final_payment_amount = 0) OR final_payment_amount <= price * (1 - down_payment_percent / 100)))");
        }
        $db->exec('INSERT IGNORE INTO schema_versions (version) VALUES (4)');
    }
}
