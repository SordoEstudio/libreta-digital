CREATE TABLE conducta_boletin (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alumno_id   UUID NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  periodo_id  UUID NOT NULL REFERENCES periodos(id) ON DELETE CASCADE,
  valor       TEXT NOT NULL CHECK (char_length(valor) <= 100),
  autor_id    UUID REFERENCES personas(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(alumno_id, periodo_id)
);

CREATE INDEX conducta_boletin_alumno_idx  ON conducta_boletin(alumno_id);
CREATE INDEX conducta_boletin_periodo_idx ON conducta_boletin(periodo_id);

ALTER TABLE conducta_boletin ENABLE ROW LEVEL SECURITY;

-- Admin: full access
CREATE POLICY "conducta_admin" ON conducta_boletin FOR ALL TO authenticated
  USING (EXISTS(
    SELECT 1 FROM alumnos a
    JOIN memberships m ON m.institucion_id = a.institucion_id
    WHERE a.id = conducta_boletin.alumno_id
      AND m.persona_id = get_persona_id()
      AND m.rol IN ('admin', 'superadmin')
  ))
  WITH CHECK (EXISTS(
    SELECT 1 FROM alumnos a
    JOIN memberships m ON m.institucion_id = a.institucion_id
    WHERE a.id = conducta_boletin.alumno_id
      AND m.persona_id = get_persona_id()
      AND m.rol IN ('admin', 'superadmin')
  ));

-- Docente: read + write for alumnos in their active courses
CREATE POLICY "conducta_docente" ON conducta_boletin FOR ALL TO authenticated
  USING (EXISTS(
    SELECT 1 FROM alumno_inscripciones ai
    JOIN materia_docentes md ON md.materia_id IN (
      SELECT id FROM materias WHERE curso_id = ai.curso_id AND deleted_at IS NULL
    )
    WHERE ai.alumno_id = conducta_boletin.alumno_id
      AND ai.activo = TRUE AND ai.deleted_at IS NULL
      AND md.persona_id = get_persona_id()
  ))
  WITH CHECK (EXISTS(
    SELECT 1 FROM alumno_inscripciones ai
    JOIN materia_docentes md ON md.materia_id IN (
      SELECT id FROM materias WHERE curso_id = ai.curso_id AND deleted_at IS NULL
    )
    WHERE ai.alumno_id = conducta_boletin.alumno_id
      AND ai.activo = TRUE AND ai.deleted_at IS NULL
      AND md.persona_id = get_persona_id()
  ));

-- Responsable: read only
CREATE POLICY "conducta_responsable_read" ON conducta_boletin FOR SELECT TO authenticated
  USING (EXISTS(
    SELECT 1 FROM alumno_responsables ar
    WHERE ar.alumno_id = conducta_boletin.alumno_id
      AND ar.persona_id = get_persona_id()
  ));

-- Alumno: read only their own
CREATE POLICY "conducta_alumno_read" ON conducta_boletin FOR SELECT TO authenticated
  USING (EXISTS(
    SELECT 1 FROM alumnos a
    WHERE a.id = conducta_boletin.alumno_id
      AND a.persona_id = get_persona_id()
  ));
