create or replace function sumar_plantilla_a_curso(
  p_curso_id       uuid,
  p_plantilla_id   uuid,
  p_institucion_id uuid
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_materia_id uuid;
  v_max_orden  int;
  v_count      integer := 0;
begin
  if not exists (
    select 1 from dimension_plantillas
    where id = p_plantilla_id
      and institucion_id = p_institucion_id
      and deleted_at is null
  ) then
    raise exception 'plantilla_not_found';
  end if;

  for v_materia_id in
    select id from materias
    where curso_id = p_curso_id and deleted_at is null
  loop
    select coalesce(max(orden), 0) into v_max_orden
    from materias_dimensiones
    where materia_id = v_materia_id;

    insert into materias_dimensiones (materia_id, nombre, peso, orden)
    select
      v_materia_id,
      i.nombre,
      i.peso,
      v_max_orden + row_number() over (order by i.orden)
    from dimension_plantilla_items i
    where i.plantilla_id = p_plantilla_id
      and not exists (
        select 1 from materias_dimensiones d
        where d.materia_id = v_materia_id
          and lower(d.nombre) = lower(i.nombre)
      )
    order by i.orden;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
