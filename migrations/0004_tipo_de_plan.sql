-- mensual (se cobra y puede suspenderse) | unico (venta de pago único) | propio (negocio propio)
ALTER TABLE clients ADD COLUMN plan TEXT NOT NULL DEFAULT 'mensual';
