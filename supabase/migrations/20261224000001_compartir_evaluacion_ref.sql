ALTER TABLE evaluaciones_referencia
  ADD COLUMN compartida_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX idx_ev_ref_compartida ON evaluaciones_referencia(materia_id)
  WHERE compartida_at IS NOT NULL;
