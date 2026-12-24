-- Datos iniciales de producción · ejecutar después de 01_create_schema.sql
USE flujo_ventas_produccion;

INSERT INTO model_settings (id, start_month, historical_through, projection_through)
VALUES (1, '2025-01-01', '2026-11-01', '2027-12-01');

INSERT INTO unit_types (id, name, stock)
VALUES (1, 'Tulum', 1040), (2, 'Playa', 208);

INSERT INTO products (id, name)
VALUES (1, 'Solo Tulum');

INSERT INTO product_units (product_id, unit_type_id, quantity)
VALUES (1, 1, 1);

INSERT INTO contract_conditions
    (product_id, name, price, down_payment_percent, financing_months, rent_type, rent_value, rent_months)
VALUES
    (1, 'Condición 1', 375000, 30, 12, 'fixed', 4500, 12),
    (1, 'Condición 2', 375000, 30, 24, 'fixed', 4500, 24),
    (1, 'Condición 3', 375000, 60, 12, 'fixed', 4500, 12),
    (1, 'Condición 4', 375000, 60, 24, 'fixed', 4500, 24),
    (1, 'Condición 5', 375000, 100, 0, 'fixed', 4500, 12);

INSERT INTO schema_versions (version) VALUES (3);
