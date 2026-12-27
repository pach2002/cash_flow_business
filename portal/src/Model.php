<?php
declare(strict_types=1);
namespace Flujo;

final class Model
{
    public const FORMAT = 3;
    public const CALCULATION = 'cashflow-2-final-payment';
    public static function fail(string $message): never { throw new \DomainException($message); }
    public static function integer(mixed $value, int $min, int $max, string $label): int
    {
        if (!is_numeric($value) || !is_finite((float)$value) || floor((float)$value) != $value || $value < $min || $value > $max) self::fail("$label inválido.");
        return (int)$value;
    }
    public static function decimal(mixed $value, float $min, float $max, int $scale, string $label): float
    {
        if (!is_numeric($value) || !is_finite((float)$value) || $value < $min || $value > $max || abs((float)$value-round((float)$value,$scale)) > 0.00000001) self::fail("$label inválido.");
        return round((float)$value,$scale);
    }
    public static function name(mixed $value, int $max = 80): string
    {
        if (!is_string($value) || trim($value)==='' || mb_strlen(trim($value))>$max) self::fail('Nombre vacío o demasiado largo.');
        return trim($value);
    }
    public static function month(int $index): string { return (new \DateTimeImmutable('2025-01-01'))->modify("+$index months")->format('Y-m-01'); }
    public static function index(string $date): int { return ((int)substr($date,0,4)-2025)*12+(int)substr($date,5,2)-1; }
    public static function terms(array $c): array
    {
        $type = $c['rgType'] ?? '';
        if (!in_array($type,['fixed','percent'],true)) self::fail('Tipo de renta inválido.');
        $t = [
            'price'=>self::decimal($c['price']??null,0.01,1e10,2,'Precio'),
            'down'=>self::decimal($c['down']??null,0,100,6,'Enganche'),
            'terms'=>self::integer($c['terms']??null,0,48,'Financiamiento'),
            'finalPayment'=>self::decimal($c['finalPayment']??0,0,1e10,2,'Última mensualidad'),
            'rgType'=>$type,
            'rgValue'=>self::decimal($c['rgValue']??null,$type==='percent'?5:0,$type==='percent'?25:1e10,6,'Renta'),
            'rgMonths'=>self::integer($c['rgMonths']??null,1,1200,'Duración de renta'),
        ];
        if (($t['down']==100 && $t['terms']!==0) || ($t['down']<100 && $t['terms']===0)) self::fail('El plazo no corresponde al enganche.');
        $financed=$t['price']*(1-$t['down']/100);
        if(($t['down']===100.0 && $t['finalPayment']>0) || $t['finalPayment']>$financed) self::fail('La última mensualidad debe ser cero con enganche del 100% y no puede superar el saldo financiado.');
        return $t;
    }
    public static function composition(array $parts, array $units): array
    {
        if (!$parts) self::fail('El producto necesita unidades.');
        $seen=[]; $out=[];
        foreach ($parts as $part) {
            $id=self::integer($part['unitId']??null,1,9007199254740991,'Unidad');
            if (!isset($units[$id]) || isset($seen[$id])) self::fail('Unidad desconocida o duplicada.');
            $seen[$id]=true;
            $out[]=['unitId'=>$id,'quantity'=>self::integer($part['quantity']??null,1,100000000,'Cantidad por contrato')];
        }
        usort($out,fn($a,$b)=>$a['unitId']<=>$b['unitId']);
        return $out;
    }
    public static function normalize(array $input): array
    {
        if (($input['start']??'')!=='2025-01') self::fail('El inicio es enero de 2025.');
        $cutoff=self::integer($input['cutoff']??null,0,2398,'Corte histórico');
        $end=self::integer($input['monthCount']??null,$cutoff+2,2400,'Horizonte');
        $out=['start'=>'2025-01','cutoff'=>$cutoff,'monthCount'=>$end,'nextIds'=>1,'units'=>[],'products'=>[]];
        $ids=[];$names=[];$max=0;
        foreach ($input['units']??[] as $u) {
            $id=self::integer($u['id']??null,1,9007199254740991,'ID unidad'); $name=self::name($u['name']??null);
            if (isset($ids[$id]) || isset($names[mb_strtolower($name)])) self::fail('Unidad duplicada.');
            $ids[$id]=true;$names[mb_strtolower($name)]=true;$max=max($max,$id);
            $out['units'][]=['id'=>$id,'name'=>$name,'stock'=>self::integer($u['stock']??null,0,100000000,'Stock')];
        }
        if (!$ids) self::fail('Debe existir al menos un tipo de unidad.');
        $pids=[];$cids=[];
        foreach ($input['products']??[] as $p) {
            $pid=self::integer($p['id']??null,1,9007199254740991,'ID producto');
            if(isset($pids[$pid]))self::fail('Producto duplicado.');
            $pids[$pid]=true;$max=max($max,$pid);
            $product=['id'=>$pid,'name'=>self::name($p['name']??null),'composition'=>self::composition($p['composition']??[],$ids),'monthComposition'=>[],'conditions'=>[]];
            if(!empty($p['monthComposition']))self::fail('La composición pertenece al producto, no al mes.');
            foreach ($p['conditions']??[] as $c) {
                $cid=self::integer($c['id']??null,1,9007199254740991,'ID condición');
                if(isset($cids[$cid]))self::fail('Condición duplicada.');
                $cids[$cid]=true;$max=max($max,$cid);
                $condition=['id'=>$cid,'name'=>self::name($c['name']??null)]+self::terms($c)+['sales'=>[],'monthTerms'=>[]];
                if(!is_array($c['sales']??null) || count($c['sales'])>2400)self::fail('Registros mensuales inválidos.');
                foreach ($c['sales'] as $m=>$count) {
                    $m=self::integer($m,0,2399,'Mes');
                    // Null is an uncaptured month; zero is an explicitly recorded value.
                    $condition['sales'][$m]=$count===null?null:self::decimal($count,0,1e8,$m<=$cutoff?0:6,'Contratos');
                    if($count>0)$out['monthCount']=max($out['monthCount'],$m+1);
                }
                if($condition['sales']) {
                    $last=max(array_keys($condition['sales']));
                    $condition['sales']=array_replace(array_fill(0,$last+1,null),$condition['sales']);
                }
                if(!empty($c['monthTerms']))self::fail('Los términos pertenecen a la condición, no al mes.');
                ksort($condition['monthTerms']);
                $product['conditions'][]=$condition;
            }
            ksort($product['monthComposition']);
            $out['products'][]=$product;
        }
        usort($out['units'],fn($a,$b)=>$a['id']<=>$b['id']);
        usort($out['products'],fn($a,$b)=>$a['id']<=>$b['id']);
        foreach($out['products'] as &$p)usort($p['conditions'],fn($a,$b)=>$a['id']<=>$b['id']);unset($p);
        $out['nextIds']=max($max+1,self::integer($input['nextIds']??($max+1),1,9007199254740991,'Secuencia'));
        $settings=$input['forecastSettings']??['rate'=>10,'monthlyRates'=>[]];
        $out['forecastSettings']=['rate'=>self::decimal($settings['rate']??10,-100,10000,6,'Crecimiento'),'monthlyRates'=>[]];
        foreach($settings['monthlyRates']??[] as $m=>$rate) {
            $m=self::integer($m,$cutoff+1,2399,'Mes proyectado');
            $out['forecastSettings']['monthlyRates'][$m]=self::decimal($rate,-100,10000,6,'Crecimiento');
        }
        ksort($out['forecastSettings']['monthlyRates']);
        self::validateStock($out);
        return $out;
    }
    public static function validateEdits(array $before,array $after,string $mode,bool $accepted): void
    {
        $products=[];$conditions=[];
        foreach($after['products'] as $p){$products[$p['id']]=$p;foreach($p['conditions'] as $c)$conditions[$c['id']]=[$p['id'],$c];}
        foreach($before['products'] as $p){
            $used=false;
            foreach($p['conditions'] as $c){
                if(!array_filter($c['sales'],fn($n)=>$n>0))continue;
                $used=true;$new=$conditions[$c['id']]??null;
                if(!$new || $new[0]!==$p['id'] || self::terms($new[1])!==self::terms($c)){
                    if($mode!=='main'||!$accepted)self::fail('La condición tiene ventas. Crea otra condición o acepta la advertencia para corregir los registros asociados.');
                }
            }
            if($used && (!isset($products[$p['id']]) || $products[$p['id']]['composition']!==$p['composition'])){
                if($mode!=='main'||!$accepted)self::fail('El producto tiene ventas. Crea otro producto o acepta la advertencia de corrección.');
            }
        }
    }
    public static function validateStock(array $model): void
    {
        $used=[];
        foreach($model['units'] as $u)$used[$u['id']]='0';
        foreach($model['products'] as $p)foreach($p['conditions'] as $c)foreach($c['sales'] as $m=>$count) {
            if(!$count)continue;
            foreach($p['monthComposition'][$m]??$p['composition'] as $part) {
                $id=$part['unitId'];
                $used[$id]=bcadd($used[$id],bcmul(sprintf('%.6F',$count),(string)$part['quantity'],6),6);
            }
        }
        foreach($model['units'] as $u) if(bccomp($used[$u['id']],(string)$u['stock'],6)>0) self::fail("Stock insuficiente de {$u['name']}: se requieren {$used[$u['id']]} y hay {$u['stock']}.");
    }
    public static function history(array $model): array
    {
        $rows=[];
        foreach($model['products'] as $p)foreach($p['conditions'] as $c)foreach($c['sales'] as $m=>$count) {
            if($m>$model['cutoff'] || !$count)continue;
            $rows[$c['id'].':'.$m]=['product'=>$p['id'],'contracts'=>$count,'terms'=>$c['monthTerms'][$m]??self::terms($c),'units'=>$p['monthComposition'][$m]??$p['composition']];
        }
        ksort($rows);return $rows;
    }
    public static function flows(array $model, int $months): array
    {
        $keys=['sales','real','down','financed','collection','rg','cash','final'];
        $out=array_fill_keys($keys,array_fill(0,$months,0.0));
        foreach($model['products'] as $p)foreach($p['conditions'] as $c)foreach($c['sales'] as $m=>$count) {
            if(!$count || $m>=$months)continue;
            $t=$c['monthTerms'][$m]??self::terms($c);
            $real=$count*$t['price'];$down=$real*$t['down']/100;
            $out['sales'][$m]+=$count;$out['real'][$m]+=$real;$out['down'][$m]+=$down;$out['financed'][$m]+=$real-$down;
            $financed=$real-$down;
            if($t['terms']>0){
                $regular=($financed-$count*$t['finalPayment'])/$t['terms'];
                for($i=$m+1;$i<min($months,$m+$t['terms']+1);$i++)$out['collection'][$i]+=$regular;
            }
            if($t['finalPayment']>0 && $m+$t['terms']+1<$months)$out['collection'][$m+$t['terms']+1]+=$count*$t['finalPayment'];
            for($i=$m+1;$i<min($months,$m+$t['rgMonths']+1);$i++)$out['rg'][$i]+=$count*($t['rgType']==='fixed'?$t['rgValue']:$t['price']*$t['rgValue']/100/12);
        }
        for($i=0;$i<$months;$i++){$out['cash'][$i]=$out['down'][$i]+$out['collection'][$i];$out['final'][$i]=$out['cash'][$i]-$out['rg'][$i];}
        return $out;
    }
    public static function client(array $model): array
    {
        foreach($model['products'] as &$p){
            $p['monthComposition']=(object)$p['monthComposition'];
            foreach($p['conditions'] as &$c)$c['monthTerms']=(object)$c['monthTerms'];unset($c);
        }unset($p);
        $model['forecastSettings']['monthlyRates']=(object)$model['forecastSettings']['monthlyRates'];
        return $model;
    }
}
