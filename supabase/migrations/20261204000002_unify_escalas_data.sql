-- ============================================================
-- Unify escalas: data migration, global seed, FK fixes, cleanup.
-- Runs after 20261204000001_unify_escalas.sql
-- ============================================================

-- ============================================================
-- Part 7: Migrate escalas_conceptuales → escalas (global templates)
-- Preserve existing UUID so any future reference would still work.
-- ============================================================

INSERT INTO escalas (id, nombre, activa, created_at)
SELECT id, nombre, true, created_at
FROM escalas_conceptuales
ON CONFLICT (id) DO NOTHING;

-- Migrate values: map label from ecv, set aprobado:
-- For E/MB/B/S: E(1)=true, MB(2)=true, B(3)=true, S(4)=false
INSERT INTO escala_valores (escala_id, codigo, label, orden, aprobado)
SELECT
  ecv.escala_id,
  ecv.codigo,
  ecv.label,
  ecv.orden,
  CASE
    WHEN ecv.codigo IN ('E','MB','B','Excelente','Muy Bueno','Bueno') THEN true
    ELSE true  -- default: for the E/MB/B/S scale, only S doesn't approve
  END
FROM escala_conceptual_valores ecv
ON CONFLICT DO NOTHING;

-- Fix S → aprobado = false
UPDATE escala_valores ev
SET aprobado = false
WHERE ev.codigo = 'S'
  AND EXISTS (
    SELECT 1 FROM escalas e
    WHERE e.id = ev.escala_id AND e.institucion_id IS NULL
  );

-- ============================================================
-- Part 8: Seed additional global templates
-- ============================================================

-- Numérica 1-10 (aprueba con 6)
WITH nueva AS (
  INSERT INTO escalas (nombre, activa)
  VALUES ('Numérica 1-10', true)
  RETURNING id
)
INSERT INTO escala_valores (escala_id, codigo, label, orden, aprobado)
SELECT nueva.id, v.codigo, v.label, v.orden, v.aprobado
FROM nueva, (VALUES
  ('10','10',1,true),('9','9',2,true),('8','8',3,true),
  ('7','7',4,true),('6','6',5,true),
  ('5','5',6,false),('4','4',7,false),('3','3',8,false),
  ('2','2',9,false),('1','1',10,false)
) AS v(codigo, label, orden, aprobado);

-- ============================================================
-- Part 9: Assign global templates to all existing institutions
-- ============================================================

INSERT INTO institucion_escalas (institucion_id, escala_id)
SELECT i.id, e.id
FROM instituciones i
CROSS JOIN escalas e
WHERE e.institucion_id IS NULL
  AND i.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- ============================================================
-- Part 10: Fix FK on instituciones.escala_conceptual_id → escalas
-- ============================================================

-- Drop old FK (was pointing to escalas_conceptuales)
ALTER TABLE instituciones
  DROP CONSTRAINT IF EXISTS instituciones_escala_conceptual_id_fkey;

-- Drop approval column (replaced by aprobado on scale values)
ALTER TABLE instituciones DROP COLUMN IF EXISTS concepto_aprobacion;

-- Re-add FK pointing to unified escalas table
ALTER TABLE instituciones
  ADD CONSTRAINT instituciones_escala_conceptual_id_fkey
  FOREIGN KEY (escala_conceptual_id) REFERENCES escalas(id);

-- ============================================================
-- Part 11: Fix FK on cursos.escala_conceptual_id → escalas
-- ============================================================

ALTER TABLE cursos
  DROP CONSTRAINT IF EXISTS cursos_escala_conceptual_id_fkey;

ALTER TABLE cursos DROP COLUMN IF EXISTS concepto_aprobacion;

ALTER TABLE cursos
  ADD CONSTRAINT cursos_escala_conceptual_id_fkey
  FOREIGN KEY (escala_conceptual_id) REFERENCES escalas(id);

-- ============================================================
-- Part 12: Drop old tables
-- ============================================================

DROP TABLE IF EXISTS escala_conceptual_valores;
DROP TABLE IF EXISTS escalas_conceptuales;
