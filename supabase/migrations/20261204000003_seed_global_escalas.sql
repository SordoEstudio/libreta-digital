-- Global scale template: Conceptual E/MB/B/S (used by Open Sky and similar institutions)
INSERT INTO escalas (id, nombre, activa, institucion_id)
VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'Conceptual E/MB/B/S', true, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO escala_valores (escala_id, codigo, label, orden, aprobado)
VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001', 'E',  'Excelente',    1, true),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'MB', 'Muy Bueno',    2, true),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'B',  'Bueno',        3, true),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'S',  'Satisfactorio',4, false)
ON CONFLICT DO NOTHING;
