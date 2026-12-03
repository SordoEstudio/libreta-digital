ALTER TABLE cursos
  ADD COLUMN escala_conceptual_id UUID REFERENCES escalas_conceptuales(id),
  ADD COLUMN concepto_aprobacion  TEXT;
