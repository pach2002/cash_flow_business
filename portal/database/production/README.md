# Instalación SQL de producción

Para instalar la versión inicial limpia, ejecuta los archivos en este orden:

1. `01_create_schema.sql`
2. `02_seed_initial_data.sql`

Para migrar la base local actual, crea una base de datos nueva, selecciónala y ejecuta únicamente `03_current_local_full.sql`. Ese archivo contiene la estructura y los datos actuales de `flujo_ventas`, incluyendo ventas, proyecciones y versiones guardadas. No ejecutes también los archivos 01 y 02.

Para actualizar una instalación existente con el campo de última mensualidad, ejecuta `04_add_final_payment.sql` dentro de la base de producción.

La instalación crea la base `flujo_ventas_produccion`, sus nueve tablas y los datos iniciales del modelo 3:

- 2 tipos de unidad: Tulum y Playa.
- 1 producto: Solo Tulum.
- 5 condiciones de contrato.
- 0 ventas.
- 0 versiones guardadas.

Los scripts no contienen `DROP`, `TRUNCATE` ni modificaciones destructivas. Si la base o alguna tabla ya existe, el primer archivo puede detenerse por seguridad; no sobrescribe datos. El volcado 03 debe importarse en una base nueva y vacía.
# Migración de ventas históricas decimales

Para actualizar una instalación existente, ejecuta `05_actual_sales_decimals.sql` en la base de datos del portal. Conserva todos los registros y permite hasta seis decimales en `monthly_sales.contracts`, tanto en `actual` como en `projection`.
