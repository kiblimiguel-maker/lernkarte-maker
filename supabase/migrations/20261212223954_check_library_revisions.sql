-- Existing clients send only the location. Updated clients also supply the
-- last raw JSON read from PostgreSQL, including legacy rows before normalisation.
-- Preserve the RPC signature, invoker rights and batch-level rollback.
create or replace function public.save_library_organisation_rows(p_table text, p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  row_count_expected integer;
  row_count_actual integer;
  location_columns text;
  stored_location text;
begin
  if owner_id is null then
    raise exception using errcode = '42501', message = 'A signed-in account is required.';
  end if;

  if p_table is null or p_table not in ('subjects', 'folders', 'sets')
     or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Invalid library edit payload.';
  end if;

  if exists (
    select from jsonb_array_elements(p_rows) as edit
    where edit->'row' ? 'user_id' and edit->'row'->>'user_id' is distinct from owner_id::text
  ) then
    raise exception using errcode = '42501', message = 'Account changed.';
  end if;
  row_count_expected := jsonb_array_length(p_rows);
  if row_count_expected = 0 then return; end if;
  if row_count_expected > 500 or exists (
    select from jsonb_array_elements(p_rows) as edit
    where jsonb_typeof(edit->'row'->'id') is distinct from 'string'
       or edit->'row'->>'id' = ''
       or jsonb_typeof(edit->'row'->'data') is distinct from 'object'
       or edit->'row'->'data'->'id' is distinct from edit->'row'->'id'
       or edit->'expected'->'id' is distinct from edit->'row'->'id'
  ) or exists (
    select from jsonb_array_elements(p_rows) as edit
    group by edit->'row'->>'id' having count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'Invalid library edit rows.';
  end if;

  case p_table
    when 'subjects' then
      location_columns := '';
      stored_location := '';
    when 'folders' then
      location_columns := ', subject_id = edit->''row''->>''subject_id''';
      stored_location := ', ''subjectId'', item.subject_id, ''parentId'',
        case when jsonb_typeof(item.data->''parentId'') = ''string'' then nullif(item.data->>''parentId'', '''') end';
    when 'sets' then
      location_columns := ', subject_id = edit->''row''->>''subject_id'', folder_id = edit->''row''->>''folder_id''';
      stored_location := ', ''subjectId'', item.subject_id, ''folderId'', nullif(item.folder_id, '''')';
  end case;

  perform pg_advisory_xact_lock(hashtextextended('wortwerk:organise:' || owner_id::text, 0));
  execute format(
    'update public.%I as item
     set data = edit->''row''->''data''%s
     from jsonb_array_elements($1) as edit
     where item.user_id = $2 and item.id = edit->''row''->>''id''
       and (not (edit ? ''expected_data'') or item.data = edit->''expected_data'')
       and jsonb_build_object(''id'', item.id, ''position'', item.data->''position''%s) = edit->''expected''',
    p_table, location_columns, stored_location
  ) using p_rows, owner_id;
  get diagnostics row_count_actual = row_count;

  if row_count_actual <> row_count_expected then
    raise exception using errcode = '40001', message = 'The library entry changed. Reload the library before trying again.';
  end if;
end;
$$;

revoke all on function public.save_library_organisation_rows(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_library_organisation_rows(text, jsonb) to authenticated;
