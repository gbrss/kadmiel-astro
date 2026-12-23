-- Día de cobro del plan mensual (0 = se toma de la fecha de vencimiento).
ALTER TABLE clients ADD COLUMN billing_day INTEGER NOT NULL DEFAULT 0;
