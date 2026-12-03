-- Global catalog of conceptual scales (no institution scoping — shared across all tenants)
CREATE TABLE escalas_conceptuales (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      TEXT NOT NULL UNIQUE,
  descripcion TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE escala_conceptual_valores (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  escala_id UUID NOT NULL REFERENCES escalas_conceptuales(id) ON DELETE CASCADE,
  codigo    TEXT NOT NULL,
  label     TEXT NOT NULL,
  orden     INT NOT NULL,  -- 1 = best grade, higher = worse
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT escala_conceptual_valores_unique UNIQUE (escala_id, codigo),
  CONSTRAINT escala_conceptual_valores_orden  UNIQUE (escala_id, orden)
);

CREATE INDEX idx_ecv_escala ON escala_conceptual_valores(escala_id, orden);

-- Add conceptual scale config to institutions
ALTER TABLE instituciones
  ADD COLUMN escala_conceptual_id UUID REFERENCES escalas_conceptuales(id),
  ADD COLUMN concepto_aprobacion  TEXT;  -- minimum passing code from the scale

-- Seed first scale: E / MB / B / S
WITH nueva AS (
  INSERT INTO escalas_conceptuales (nombre, descripcion)
  VALUES ('E/MB/B/S', 'Excelente / Muy Bueno / Bueno / Satisfactorio')
  RETURNING id
)
INSERT INTO escala_conceptual_valores (escala_id, codigo, label, orden)
SELECT nueva.id, v.codigo, v.label, v.orden
FROM nueva, (VALUES
  ('E',  'Excelente',     1),
  ('MB', 'Muy Bueno',     2),
  ('B',  'Bueno',         3),
  ('S',  'Satisfactorio', 4)
) AS v(codigo, label, orden);
