# Portal de flujo de ventas — modelo 3

PHP y MariaDB de XAMPP. Cada condición contiene una sola configuración financiera; el catálogo y los cálculos usan esos mismos valores. Cada producto tiene una sola composición de unidades.

## Iniciar

Activa MySQL en XAMPP. Desde la raíz del proyecto:

```powershell
& C:\xampp\php\php.exe portal/bin/setup.php
& C:\xampp\php\php.exe -S 127.0.0.1:8080 -t portal/public
```

Abre http://127.0.0.1:8080/. Si el servidor ya está activo, no repitas el segundo comando. La aplicación es local; no incluye cuentas de usuario ni publicación en internet. Apache es opcional y debe servir exclusivamente `portal/public`.

## Modelo

| Tabla | Contenido |
|---|---|
| unit_types | Destinos y stock |
| products | Productos |
| product_units | Destinos y cantidades por producto |
| contract_conditions | Precio, enganche, financiamiento, tipo/valor/duración de RG |
| monthly_sales | Condición, mes, cantidad y tipo real/proyección |
| model_settings | Inicio, corte, horizonte, crecimiento global y revisión |
| projection_rates | Porcentaje de crecimiento por mes |
| saved_scenarios | Copias completas para restauración |
| schema_versions | Versión de esquema |

No existen `condition_months`, `product_months` ni `product_month_units`. La ausencia de captura se distingue de una captura con cero contratos. Se permiten seis decimales en proyecciones; las ventas históricas son enteras.

## Edición y guardado

Las condiciones sin ventas pueden editarse libremente. Las que tienen ventas requieren otra condición para ofrecer términos distintos. Para corregir un error en la misma condición, acepta la advertencia desde el tablero principal: se recalculan todos sus registros asociados. Renombrar no modifica términos. La composición de productos con ventas tiene la misma protección. La API valida estas reglas además de la interfaz.

Crear o editar productos, unidades y condiciones se guarda directamente en MariaDB. **Guardar versión** crea una copia explícita del tablero; **Guardar proyección** publica la simulación del playground. Los históricos se guardan directamente después del disclaimer. El playground no modifica históricos ni el inventario vigente. Un conflicto de revisión impide sobrescribir cambios de otra pestaña.

Los ocho conceptos se calculan desde condiciones y ventas. Cobranza y RG empiezan al mes siguiente; cada una dura su propio plazo. La RG porcentual es anual sobre el precio completo, dividida entre doce. Las copias de escenarios recuperan el modelo completo, no versiones del código.

## Instalación limpia autorizada

Se reinició la base con el esquema 3, sin ventas ni escenarios. Se conservan como catálogos iniciales Tulum (1,040), Playa (208), Solo Tulum y cinco condiciones editables. El respaldo anterior está en `storage/backups/before-reset-v3-*.json`.

`bin/reset-model.php --reset` respalda y reinicia exclusivamente la base configurada. Es una operación destructiva para sus datos activos; no se ejecuta durante el inicio normal. Los escenarios antiguos de formato 1 no se restauran sobre el modelo nuevo.

Inicio fijo: enero de 2025. El playground muestra por defecto la proyección hasta diciembre de 2050; el horizonte está centralizado en `scenario.js` para ampliarlo con facilidad. Corte histórico: noviembre de 2026. El cierre automático por fecha y el tope mensual siguen pendientes.

En producción, copia `config/database.local.example.php` como `config/database.local.php`, coloca las credenciales de DreamHost y conserva `allow_remote => true`. Ese archivo está excluido de Git. En local, la protección de acceso remoto permanece activa por defecto.

## Pruebas

Desde la raíz:

```powershell
node test-scenario.cjs
& C:\xampp\php\php.exe portal/tests/integration.php
```

La suite PHP crea y elimina una base temporal `flujo_ventas_test_*`. Verifica el esquema, guardado directo de RG, persistencia sin versión, condiciones vendidas, stock, cálculos, históricos, revisión, restauración y rollback. No escribe ventas en la base principal. La suite JavaScript comprueba edición, protección, proyección, aislamiento, guardado y plazos con DOM simulado.
