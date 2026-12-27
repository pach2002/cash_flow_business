-- Versión 3. Sin cierre automático de meses ni tope de ventas mensual.
CREATE TABLE schema_versions (
    version INT UNSIGNED PRIMARY KEY,
    installed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE model_settings (
    id TINYINT UNSIGNED PRIMARY KEY,
    start_month DATE NOT NULL,
    historical_through DATE NOT NULL,
    projection_through DATE NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'America/Cancun',
    global_growth DECIMAL(12,6) NOT NULL DEFAULT 10,
    calculation_version VARCHAR(32) NOT NULL DEFAULT 'cashflow-1',
    next_entity_id BIGINT UNSIGNED NOT NULL DEFAULT 10,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT settings_singleton CHECK (id = 1),
    CONSTRAINT fixed_model_start CHECK (start_month = '2025-01-01'),
    CONSTRAINT settings_months CHECK (
        DAY(historical_through) = 1 AND DAY(projection_through) = 1
        AND historical_through >= start_month AND projection_through > historical_through
    )
) ENGINE=InnoDB;

CREATE TABLE unit_types (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    stock BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE products (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE product_units (
    product_id BIGINT UNSIGNED NOT NULL,
    unit_type_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    PRIMARY KEY (product_id, unit_type_id),
    FOREIGN KEY (product_id) REFERENCES products(id),
    FOREIGN KEY (unit_type_id) REFERENCES unit_types(id),
    CONSTRAINT positive_product_quantity CHECK (quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE contract_conditions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    product_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(80) NOT NULL,
    price DECIMAL(18,2) NOT NULL,
    down_payment_percent DECIMAL(9,6) NOT NULL,
    financing_months SMALLINT UNSIGNED NOT NULL,
    final_payment_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
    rent_type ENUM('fixed', 'percent') NOT NULL,
    rent_value DECIMAL(18,6) NOT NULL,
    rent_months SMALLINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(id),
    CONSTRAINT condition_price CHECK (price > 0),
    CONSTRAINT condition_down_payment CHECK (down_payment_percent BETWEEN 0 AND 100),
    CONSTRAINT condition_financing CHECK (
        (down_payment_percent = 100 AND financing_months = 0)
        OR (down_payment_percent < 100 AND financing_months BETWEEN 1 AND 48)
    ),
    CONSTRAINT condition_final_payment CHECK (
        final_payment_amount >= 0 AND
        ((down_payment_percent = 100 AND final_payment_amount = 0)
         OR final_payment_amount <= price * (1 - down_payment_percent / 100))
    ),
    CONSTRAINT condition_rent CHECK (
        rent_months > 0 AND rent_value >= 0 AND
        (rent_type = 'fixed' OR rent_value BETWEEN 5 AND 25)
    )
) ENGINE=InnoDB;

CREATE TABLE monthly_sales (
    condition_id BIGINT UNSIGNED NOT NULL,
    sale_month DATE NOT NULL,
    contracts DECIMAL(18,6) NOT NULL,
    record_kind ENUM('actual','projection') NOT NULL,
    PRIMARY KEY(condition_id,sale_month),
    FOREIGN KEY(condition_id) REFERENCES contract_conditions(id),
    CHECK(DAY(sale_month)=1 AND sale_month>='2025-01-01'),
    CHECK(contracts>=0 AND (record_kind='projection' OR contracts=FLOOR(contracts)))
) ENGINE=InnoDB;

CREATE TABLE projection_rates (
    projection_month DATE PRIMARY KEY,
    growth_percent DECIMAL(12,6) NOT NULL,
    CONSTRAINT rate_month CHECK (DAY(projection_month) = 1 AND projection_month >= '2025-01-01'),
    CONSTRAINT valid_growth CHECK (growth_percent BETWEEN -100 AND 10000)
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
