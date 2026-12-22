ALTER TABLE model_settings
    ADD COLUMN timezone VARCHAR(64) NOT NULL DEFAULT 'America/Cancun',
    ADD COLUMN global_growth DECIMAL(12,6) NOT NULL DEFAULT 10,
    ADD COLUMN calculation_version VARCHAR(32) NOT NULL DEFAULT 'cashflow-1',
    ADD COLUMN next_entity_id BIGINT UNSIGNED NOT NULL DEFAULT 10;
ALTER TABLE contract_conditions ADD UNIQUE KEY condition_product (id, product_id);
CREATE TABLE product_months (
    product_id BIGINT UNSIGNED NOT NULL,
    month DATE NOT NULL,
    PRIMARY KEY(product_id, month),
    FOREIGN KEY(product_id) REFERENCES products(id),
    CHECK(DAY(month)=1 AND month>='2025-01-01')
) ENGINE=InnoDB;
CREATE TABLE product_month_units (
    product_id BIGINT UNSIGNED NOT NULL,
    month DATE NOT NULL,
    unit_type_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    PRIMARY KEY(product_id,month,unit_type_id),
    FOREIGN KEY(product_id,month) REFERENCES product_months(product_id,month),
    FOREIGN KEY(unit_type_id) REFERENCES unit_types(id),
    CHECK(quantity>0)
) ENGINE=InnoDB;
CREATE TABLE condition_months (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    condition_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    month DATE NOT NULL,
    price DECIMAL(18,2) NOT NULL,
    down_payment_percent DECIMAL(9,6) NOT NULL,
    financing_months SMALLINT UNSIGNED NOT NULL,
    rent_type ENUM('fixed','percent') NOT NULL,
    rent_value DECIMAL(18,6) NOT NULL,
    rent_months SMALLINT UNSIGNED NOT NULL,
    UNIQUE KEY condition_period(condition_id,month),
    KEY period_lookup(month),
    FOREIGN KEY(condition_id,product_id) REFERENCES contract_conditions(id,product_id),
    FOREIGN KEY(product_id,month) REFERENCES product_months(product_id,month),
    CHECK(price>0 AND down_payment_percent BETWEEN 0 AND 100),
    CHECK((down_payment_percent=100 AND financing_months=0) OR (down_payment_percent<100 AND financing_months BETWEEN 1 AND 48)),
    CHECK(rent_months>0 AND rent_value>=0 AND (rent_type='fixed' OR rent_value BETWEEN 5 AND 25))
) ENGINE=InnoDB;
CREATE TABLE monthly_sales (
    condition_month_id BIGINT UNSIGNED PRIMARY KEY,
    contracts DECIMAL(18,6) NOT NULL,
    record_kind ENUM('actual','projection') NOT NULL,
    FOREIGN KEY(condition_month_id) REFERENCES condition_months(id),
    CHECK(contracts>=0 AND (record_kind='projection' OR contracts=FLOOR(contracts)))
) ENGINE=InnoDB;
CREATE TABLE saved_scenarios (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    origin_id BIGINT UNSIGNED NULL,
    restored_from_id BIGINT UNSIGNED NULL,
    format_version INT UNSIGNED NOT NULL,
    calculation_version VARCHAR(32) NOT NULL,
    history_accepted_at DATETIME NULL,
    model_json JSON NOT NULL,
    FOREIGN KEY(origin_id) REFERENCES saved_scenarios(id),
    FOREIGN KEY(restored_from_id) REFERENCES saved_scenarios(id)
) ENGINE=InnoDB;
