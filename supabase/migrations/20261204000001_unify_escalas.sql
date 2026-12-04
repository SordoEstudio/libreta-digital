-- ============================================================
-- Unify escalas: single table, aprobado boolean per value,
-- global templates with NULL institucion_id, assignment table.
-- Drops escalas_conceptuales + escala_conceptual_valores.
-- ============================================================

-- ============================================================
-- Part 1: escalas table — make institucion_id nullable
-- ============================================================

ALTER TABLE escalas ALTER COLUMN institucion_id DROP NOT NULL;

-- ============================================================
-- Part 2: Seed discrete values for existing numeric escalas
-- (must happen BEFORE we drop tipo/min_valor/max_valor)
-- ============================================================

INSERT INTO escala_valores (escala_id, codigo, orden)
SELECT e.id, v.codigo, v.orden
FROM escalas e
CROSS JOIN (VALUES
  ('10',1),('9',2),('8',3),('7',4),('6',5),
  ('5',6),('4',7),('3',8),('2',9),('1',10)
) AS v(codigo, orden)
WHERE e.institucion_id IS NOT NULL   -- only institution-owned (the numeric ones)
  AND NOT EXISTS (
    SELECT 1 FROM escala_valores ev WHERE ev.escala_id = e.id
  );

-- ============================================================
-- Part 3: Drop tipo/min_valor/max_valor from escalas
-- (drop CHECK constraints first)
-- ============================================================

ALTER TABLE escalas
  DROP CONSTRAINT IF EXISTS escalas_tipo_check,
  DROP CONSTRAINT IF EXISTS escalas_numerica_check;

ALTER TABLE escalas
  DROP COLUMN IF EXISTS tipo,
  DROP COLUMN IF EXISTS min_valor,
  DROP COLUMN IF EXISTS max_valor;

-- ============================================================
-- Part 4: Extend escala_valores: add label + aprobado
-- ============================================================

ALTER TABLE escala_valores
  ADD COLUMN IF NOT EXISTS label    TEXT,
  ADD COLUMN IF NOT EXISTS aprobado BOOLEAN;

-- For 1-10 numeric scales: 10,9,8,7,6 (orden 1-5) approve; 5,4,3,2,1 (orden 6-10) don't
UPDATE escala_valores ev
SET label    = ev.codigo,
    aprobado = (ev.orden <= 5)
WHERE EXISTS (
  SELECT 1 FROM escalas e
  WHERE e.id = ev.escala_id AND e.institucion_id IS NOT NULL
)
AND ev.label IS NULL;

-- Make non-nullable now all rows filled
ALTER TABLE escala_valores
  ALTER COLUMN label    SET NOT NULL,
  ALTER COLUMN aprobado SET NOT NULL;

-- Drop legacy descripcion
ALTER TABLE escala_valores DROP COLUMN IF EXISTS descripcion;

-- ============================================================
-- Part 5: Create institucion_escalas assignment table
-- ============================================================

CREATE TABLE IF NOT EXISTS institucion_escalas (
  institucion_id UUID NOT NULL REFERENCES instituciones(id) ON DELETE CASCADE,
  escala_id      UUID NOT NULL REFERENCES escalas(id)      ON DELETE CASCADE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (institucion_id, escala_id)
);

ALTER TABLE institucion_escalas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "institucion_escalas_read" ON institucion_escalas
  FOR SELECT USING (
    is_superadmin()
    OR has_any_role(institucion_id, ARRAY['admin','docente','responsable','alumno'])
  );

CREATE POLICY "institucion_escalas_write" ON institucion_escalas
  FOR ALL USING (is_superadmin());

-- ============================================================
-- Part 6: Update RLS on escalas and escala_valores
-- to handle global templates (institucion_id IS NULL)
-- ============================================================

-- escalas: drop old policies, replace with global-aware ones
DROP POLICY IF EXISTS "escalas_tenant" ON escalas;
DROP POLICY IF EXISTS "escalas_alumno" ON escalas;

-- READ: institution member sees own scales + global templates
CREATE POLICY "escalas_read" ON escalas FOR SELECT USING (
  is_superadmin()
  OR (institucion_id IS NOT NULL AND has_any_role(
      institucion_id, ARRAY['admin','docente','responsable','alumno']
  ))
  OR (institucion_id IS NULL AND EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.persona_id = auth.uid() AND m.activo = true
      LIMIT 1
  ))
);

-- WRITE: superadmin for global; admin for institution-owned
CREATE POLICY "escalas_write" ON escalas FOR ALL USING (
  is_superadmin()
  OR (institucion_id IS NOT NULL AND has_any_role(institucion_id, ARRAY['admin']))
);

-- escala_valores: drop old policies, replace with global-aware ones
DROP POLICY IF EXISTS "escala_valores_tenant" ON escala_valores;
DROP POLICY IF EXISTS "escala_valores_alumno" ON escala_valores;

-- READ
CREATE POLICY "escala_valores_read" ON escala_valores FOR SELECT USING (
  is_superadmin()
  OR EXISTS (
    SELECT 1 FROM escalas e
    WHERE e.id = escala_valores.escala_id
      AND (
        (e.institucion_id IS NOT NULL AND has_any_role(
          e.institucion_id, ARRAY['admin','docente','responsable','alumno']
        ))
        OR (e.institucion_id IS NULL AND EXISTS (
          SELECT 1 FROM memberships m
          WHERE m.persona_id = auth.uid() AND m.activo = true
          LIMIT 1
        ))
      )
  )
);

-- WRITE
CREATE POLICY "escala_valores_write" ON escala_valores FOR ALL USING (
  is_superadmin()
  OR EXISTS (
    SELECT 1 FROM escalas e
    WHERE e.id = escala_valores.escala_id
      AND (
        (e.institucion_id IS NOT NULL AND has_any_role(e.institucion_id, ARRAY['admin']))
      )
  )
);
