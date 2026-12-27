-- Actualización no destructiva · Última mensualidad
-- Ejecutar una vez dentro de la base de producción flujo_ventas.
ALTER TABLE contract_conditions
    ADD COLUMN final_payment_amount DECIMAL(18,2) NOT NULL DEFAULT 0
    AFTER financing_months;

ALTER TABLE contract_conditions
    ADD CONSTRAINT condition_final_payment CHECK (
        final_payment_amount >= 0 AND
        (
            (down_payment_percent = 100 AND final_payment_amount = 0)
            OR final_payment_amount <= price * (1 - down_payment_percent / 100)
        )
    );

INSERT IGNORE INTO schema_versions (version) VALUES (4);
