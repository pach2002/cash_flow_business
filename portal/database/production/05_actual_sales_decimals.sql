ALTER TABLE monthly_sales DROP CONSTRAINT CONSTRAINT_2;
ALTER TABLE monthly_sales ADD CONSTRAINT contracts_non_negative CHECK (contracts >= 0);
