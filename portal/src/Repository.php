<?php
declare(strict_types=1);
namespace Flujo;
use PDO;

final class Conflict extends \RuntimeException {}
final class Repository
{
    public function __construct(private PDO $db) {}
    private function rows(string $table): array { return $this->db->query("SELECT * FROM $table")->fetchAll(); }
    private function insert(string $table, array $values): void
    {
        $columns=implode(',',array_map(fn($c)=>"`$c`",array_keys($values)));
        $statement=$this->db->prepare("INSERT INTO $table ($columns) VALUES (".implode(',',array_fill(0,count($values),'?')).')');
        $statement->execute(array_values($values));
    }
    private static function fromTerms(array $row): array
    {
        return ['price'=>(float)$row['price'],'down'=>(float)$row['down_payment_percent'],'terms'=>(int)$row['financing_months'],'finalPayment'=>(float)($row['final_payment_amount']??0),'rgType'=>$row['rent_type'],'rgValue'=>(float)$row['rent_value'],'rgMonths'=>(int)$row['rent_months']];
    }
    private static function toTerms(array $t): array
    {
        return ['price'=>$t['price'],'down_payment_percent'=>$t['down'],'financing_months'=>$t['terms'],'final_payment_amount'=>$t['finalPayment'],'rent_type'=>$t['rgType'],'rent_value'=>$t['rgValue'],'rent_months'=>$t['rgMonths']];
    }
    public function load(): array
    {
        $s=$this->rows('model_settings')[0];
        $calendarCutoff=max(0,Model::index((new \DateTimeImmutable('first day of this month'))->modify('-1 month')->format('Y-m-01')));
        $model=['start'=>'2025-01','cutoff'=>max(Model::index($s['historical_through']),$calendarCutoff),'monthCount'=>max(Model::index($s['projection_through'])+1,$calendarCutoff+2),'nextIds'=>(int)$s['next_entity_id'],'units'=>[],'products'=>[],'forecastSettings'=>['rate'=>(float)$s['global_growth'],'monthlyRates'=>[]]];
        foreach($this->rows('unit_types') as $u)$model['units'][]=['id'=>(int)$u['id'],'name'=>$u['name'],'stock'=>(int)$u['stock']];
        $products=[];$conditions=[];
        foreach($this->rows('products') as $p)$products[$p['id']]=['id'=>(int)$p['id'],'name'=>$p['name'],'composition'=>[],'monthComposition'=>[],'conditions'=>[]];
        foreach($this->rows('product_units') as $r)$products[$r['product_id']]['composition'][]=['unitId'=>(int)$r['unit_type_id'],'quantity'=>(int)$r['quantity']];
        foreach($this->rows('contract_conditions') as $c)$conditions[$c['id']]=['id'=>(int)$c['id'],'name'=>$c['name'],'productId'=>(int)$c['product_id']]+self::fromTerms($c)+['sales'=>[],'monthTerms'=>[]];
        foreach($this->rows('monthly_sales') as $r)$conditions[$r['condition_id']]['sales'][Model::index($r['sale_month'])]=(float)$r['contracts'];
        foreach($conditions as $c){$pid=$c['productId'];unset($c['productId']);$products[$pid]['conditions'][]=$c;}
        $model['products']=array_values($products);
        foreach($this->rows('projection_rates') as $r)if(Model::index($r['projection_month'])>$model['cutoff'])$model['forecastSettings']['monthlyRates'][Model::index($r['projection_month'])]=(float)$r['growth_percent'];
        return ['model'=>Model::normalize($model),'revision'=>(int)$s['revision']];
    }
    public function current(): array
    {
        $this->db->beginTransaction();
        try{$result=$this->load();$this->db->commit();return $result;}
        catch(\Throwable $e){$this->db->rollBack();throw $e;}
    }
    private function write(array $model): void
    {
        // All rows are replaced under one model-settings lock and one transaction.
        // Archive rows are independent and never deleted.
        foreach(['monthly_sales','product_units','contract_conditions','products','unit_types','projection_rates'] as $table)$this->db->exec("DELETE FROM $table");
        foreach($model['units'] as $u)$this->insert('unit_types',['id'=>$u['id'],'name'=>$u['name'],'stock'=>$u['stock']]);
        foreach($model['products'] as $p){
            $this->insert('products',['id'=>$p['id'],'name'=>$p['name']]);
            foreach($p['composition'] as $part)$this->insert('product_units',['product_id'=>$p['id'],'unit_type_id'=>$part['unitId'],'quantity'=>$part['quantity']]);
            foreach($p['conditions'] as $c){
                $this->insert('contract_conditions',['id'=>$c['id'],'product_id'=>$p['id'],'name'=>$c['name']]+self::toTerms($c));
                foreach($c['sales'] as $m=>$n)if($n!==null)$this->insert('monthly_sales',['condition_id'=>$c['id'],'sale_month'=>Model::month((int)$m),'contracts'=>$n,'record_kind'=>$m<=$model['cutoff']?'actual':'projection']);
            }
        }
        foreach($model['forecastSettings']['monthlyRates'] as $m=>$rate)$this->insert('projection_rates',['projection_month'=>Model::month((int)$m),'growth_percent'=>$rate]);
        $this->db->prepare('UPDATE model_settings SET historical_through=?,projection_through=?,global_growth=?,next_entity_id=?,revision=revision+1 WHERE id=1')->execute([Model::month($model['cutoff']),Model::month($model['monthCount']-1),$model['forecastSettings']['rate'],$model['nextIds']]);
    }
    private function archive(array $model,string $name,?int $origin,?int $restored,bool $accepted): int
    {
        $this->insert('saved_scenarios',['name'=>$name,'origin_id'=>$origin,'restored_from_id'=>$restored,'format_version'=>Model::FORMAT,'calculation_version'=>Model::CALCULATION,'history_accepted_at'=>$accepted?gmdate('Y-m-d H:i:s'):null,'model_json'=>json_encode(Model::client($model),JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
        return (int)$this->db->lastInsertId();
    }
    public function save(array $input,int $expectedRevision,string $mode,bool $historyAccepted,string $name,?int $restoreId=null,bool $createVersion=true): array
    {
        if(!in_array($mode,['main','projection','restore'],true))Model::fail('Operación inválida.');
        $name=Model::name($name,120);
        if($createVersion && !str_starts_with($name,'[USUARIO] '))Model::fail('La versión requiere una descripción.');
        $this->db->beginTransaction();
        try{
            $revision=(int)$this->db->query('SELECT revision FROM model_settings WHERE id=1 FOR UPDATE')->fetchColumn();
            if($revision!==$expectedRevision)throw new Conflict('El servidor tiene cambios más recientes. Revisa las versiones o vuelve a abrir el tablero antes de guardar.');
            $before=$this->load()['model'];
            if($mode==='restore'){
                $statement=$this->db->prepare('SELECT * FROM saved_scenarios WHERE id=?');
                $statement->execute([$restoreId]);$snapshot=$statement->fetch();
                if(!$snapshot || (int)$snapshot['format_version']!==Model::FORMAT || $snapshot['calculation_version']!==Model::CALCULATION)Model::fail('Copia inexistente o incompatible.');
                $input=json_decode($snapshot['model_json'],true,512,JSON_THROW_ON_ERROR);
            }
            $after=Model::normalize($input);
            if($after['cutoff']!==$before['cutoff'])Model::fail('La fecha histórica cambió. Recarga el tablero antes de guardar.');
            if($mode!=='restore')Model::validateEdits($before,$after,$mode,$historyAccepted);
            $historicalChange=Model::history($before)!=Model::history($after);
            if($historicalChange && ($mode==='projection' || !$historyAccepted))Model::fail('Los históricos cambiaron. Debes aceptar la advertencia antes de corregirlos o restaurarlos.');
            if($mode==='projection' && $before['units']!=$after['units'])Model::fail('La proyección debe usar el inventario vigente.');
            $origin=$createVersion?$this->db->query('SELECT MAX(id) FROM saved_scenarios')->fetchColumn():null;
            $backup=$createVersion?$this->archive($before,'[TÉCNICO] Estado anterior a '.mb_substr($name,10,80),$origin?(int)$origin:null,null,false):null;
            $this->write($after);
            $id=$createVersion?$this->archive($after,$name,$backup,$restoreId,$historyAccepted):null;
            $result=$this->load();$result['scenarioId']=$id;
            $this->db->commit();return $result;
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    public function scenarios(): array
    {
        return $this->db->query("SELECT id,name,created_at,origin_id,restored_from_id,history_accepted_at FROM saved_scenarios WHERE name NOT LIKE '[TÉCNICO]%' AND name NOT LIKE 'Estado anterior a %' ORDER BY id DESC")->fetchAll();
    }
}
