-- Only explicit English side hints belong in a shared copy. Missing or invalid
-- values add no JSON keys, keeping older snapshots and token reuse unchanged.
-- Replace the private functions in place to preserve signatures and grants.
create or replace function library_sharing.import_link(p_token text, p_subject_id text, p_expected_user uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  caller_id uuid := library_sharing.require_user(p_expected_user);
  destination_id text;
  copy_kind text;
  copied_id text;
  receipt_id text;
  copied_at timestamptz := statement_timestamp();
begin
  if library_sharing.valid_token(p_token) is distinct from true then return null; end if;

  -- Serialise imports for this account. The receipt and the complete copy
  -- commit together, so retries after a lost response return the existing ID.
  perform pg_advisory_xact_lock(hashtextextended(caller_id::text, 170812));

  select r.kind, r.copy_id into copy_kind, receipt_id
  from library_sharing.receipts r where (r.user_id, r.token) = (caller_id, p_token);
  if found then
    if copy_kind = 'folder' then
      select f.id, f.subject_id into copied_id, destination_id
      from public.folders f where (f.user_id, f.id) = (caller_id, receipt_id);
    else
      select s.id, s.subject_id into copied_id, destination_id
      from public.sets s where (s.user_id, s.id) = (caller_id, receipt_id);
    end if;
    return jsonb_build_object(
      'status', 'already_imported', 'kind', copy_kind, 'id', copied_id,
      'subjectId', destination_id, 'missing', copied_id is null
    );
  end if;

  if not exists (select 1 from library_sharing.links l where l.token = p_token) then return null; end if;

  if p_subject_id is null then
    select s.id into destination_id
    from public.subjects s where s.user_id = caller_id and s.data->>'name' = 'Geteilt mit dir'
    order by library_sharing.position(s.data) nulls last, s.id limit 1 for key share;
  else
    select s.id into destination_id from public.subjects s
    where (s.user_id, s.id) = (caller_id, p_subject_id) for key share;
    if not found then
      raise exception using errcode = '42501', message = 'Destination unavailable';
    end if;
  end if;

  -- Source rows, generated IDs and all content inserts share one statement
  -- snapshot. A concurrent source edit or deletion cannot give a partial tree.
  with
  source as materialized (
    select * from library_sharing.source(p_token)
  ),
  items as materialized (
    select i.*
    from source src
    cross join lateral library_sharing.items(src.owner_id, src.subject_id, src.set_id, src.folder_id) i
  ),
  new_subject as (
    select gen_random_uuid()::text as id,
      coalesce((
        select max(library_sharing.position(s.data)) from public.subjects s where s.user_id = caller_id
      ), -1) + 1 as position
    from source where destination_id is null
  ),
  written_subject as (
    insert into public.subjects (user_id, id, data)
    select caller_id, s.id, jsonb_build_object(
      'id', s.id, 'name', 'Geteilt mit dir', 'description', '', 'color', '#366FA8',
      'emoji', '📚', 'icon', '📚', 'position', s.position, 'createdAt', copied_at, 'updatedAt', copied_at
    )
    from new_subject s returning id
  ),
  destination(id) as (
    select destination_id where destination_id is not null
    union all
    select s.id from written_subject s
  ),
  folder_plan as materialized (
    select f.id as original_id, gen_random_uuid()::text as id, f.data, src.folder_id as root_id,
      f.data->>'parentId' as parent_id,
      row_number() over (
        partition by f.data->>'parentId' order by library_sharing.position(f.data) nulls last, f.id
      ) - 1 as position
    from source src
    cross join items i
    join public.folders f on (f.user_id, f.id) = (src.owner_id, i.folder_id)
  ),
  written_folders as (
    insert into public.folders (user_id, id, subject_id, data)
    select caller_id, f.id, d.id, jsonb_build_object(
      'id', f.id, 'name', coalesce(f.data->>'name', 'Ordner'), 'color', f.data->>'color',
      'subjectId', d.id, 'parentId', case when f.original_id <> f.root_id then parent.id end,
      'position', case when f.original_id = f.root_id then coalesce((
        select max(library_sharing.position(sibling.data))
        from public.folders sibling
        where (sibling.user_id, sibling.subject_id) = (caller_id, d.id)
          and nullif(sibling.data->>'parentId', '') is null
      ), -1) + 1 else f.position end,
      'createdAt', copied_at, 'updatedAt', copied_at
    )
    from folder_plan f cross join destination d
    left join folder_plan parent on parent.original_id = f.parent_id
    returning id
  ),
  set_plan as materialized (
    select s.id as original_id, gen_random_uuid()::text as id, s.folder_id, s.data,
      row_number() over (
        partition by s.folder_id order by library_sharing.position(s.data) nulls last, s.id
      ) - 1 as position
    from source src
    cross join items i
    join public.sets s on (s.user_id, s.id) = (src.owner_id, i.set_id)
  ),
  written_sets as (
    insert into public.sets (user_id, id, subject_id, folder_id, data)
    select caller_id, s.id, d.id, f.id, jsonb_build_object(
      'id', s.id, 'name', coalesce(s.data->>'name', 'Lernstapel'), 'description', coalesce(s.data->>'description', ''),
      'subjectId', d.id, 'folderId', f.id, 'cardThemeId', s.data->>'cardThemeId',
      'position', case when f.id is null then coalesce((
        select max(library_sharing.position(sibling.data))
        from public.sets sibling where (sibling.user_id, sibling.subject_id) = (caller_id, d.id)
          and sibling.folder_id is null
      ), -1) + 1 else s.position end,
      'createdAt', copied_at, 'updatedAt', copied_at
    ) || case when s.data->>'frenchSpeechSide' in ('front', 'back', 'off')
         then jsonb_build_object('frenchSpeechSide', s.data->'frenchSpeechSide')
         else '{}'::jsonb end
      || case when s.data->>'englishSpeechSide' in ('front', 'back')
         then jsonb_build_object('englishSpeechSide', s.data->'englishSpeechSide')
         else '{}'::jsonb end
    from set_plan s cross join destination d
    left join folder_plan mapped_folder on mapped_folder.original_id = s.folder_id
    left join written_folders f on f.id = mapped_folder.id
    returning id
  ),
  card_plan as (
    select gen_random_uuid()::text as id, s.id as set_id, c.data,
      row_number() over (partition by s.id order by (c.data->>'position')::integer nulls last, c.id) - 1 as position
    from source src
    cross join set_plan s
    join written_sets w on w.id = s.id
    join public.cards c on (c.user_id, c.set_id) = (src.owner_id, s.original_id)
  ),
  written_cards as (
    insert into public.cards (user_id, id, set_id, data)
    select caller_id, c.id, c.set_id, jsonb_build_object(
      'id', c.id, 'setId', c.set_id, 'front', coalesce(c.data->>'front', ''), 'back', coalesce(c.data->>'back', ''),
      'position', c.position, 'correctCount', 0, 'incorrectCount', 0, 'attemptCount', 0,
      'lastReviewedAt', null, 'nextReviewAt', null, 'createdAt', copied_at, 'updatedAt', copied_at
    ) || jsonb_strip_nulls(jsonb_build_object(
      'frontExampleSentence', c.data->>'frontExampleSentence', 'backExampleSentence', c.data->>'backExampleSentence',
      'englishSide', case when c.data->>'englishSide' in ('front', 'back') then c.data->'englishSide' end
    ))
    from card_plan c
  )
  select case when src.folder_id is not null then 'folder' else 'set' end,
    coalesce(f.id, s.id), d.id
  into copy_kind, copied_id, destination_id
  from source src cross join destination d
  left join folder_plan f on f.original_id = src.folder_id
  left join set_plan s on s.original_id = src.set_id;

  if not found then return null; end if;

  insert into library_sharing.receipts (user_id, token, kind, copy_id)
  values (caller_id, p_token, copy_kind, copied_id);
  return jsonb_build_object('status', 'imported', 'kind', copy_kind, 'id', copied_id, 'subjectId', destination_id);
end;
$$;

create or replace function exam_sharing.create_link(p_id text, p_expected_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := library_sharing.require_user(p_expected_user);
  payload jsonb;
  result_token text;
begin
  perform pg_advisory_xact_lock(hashtextextended(caller::text || ':' || coalesce(p_id,''), 170813));
  -- One MVCC statement reads both linked and physically contained materials.
  -- Referenced decks are copied, never moved or changed in the sender's library.
  with root as materialized (
    select f.*, s.data as subject_data from public.folders f
    join public.subjects s on (s.user_id,s.id)=(f.user_id,f.subject_id)
    where (f.user_id,f.id)=(caller,p_id) and f.data->>'kind'='exam'
  ), tree as materialized (
    select f.* from root r cross join lateral library_sharing.folder_tree(caller,r.subject_id,r.id) t
    join public.folders f on (f.user_id,f.id)=(caller,t.id)
  ), selected_sets as materialized (
    select s.* from root r join public.sets s on s.user_id=caller
    where (s.subject_id=r.subject_id and s.folder_id in (select id from tree))
      or s.id in (select jsonb_array_elements_text(case when jsonb_typeof(r.data->'examSetIds')='array' then r.data->'examSetIds' else '[]'::jsonb end))
  ), display_order as (
    -- The exam's manual order takes precedence, followed by its explicit links.
    select d.id,min(d.ord) as rank from root r
    cross join lateral jsonb_array_elements_text(
      (case when jsonb_typeof(r.data->'examSetOrder')='array' then r.data->'examSetOrder' else '[]'::jsonb end) ||
      (case when jsonb_typeof(r.data->'examSetIds')='array' then r.data->'examSetIds' else '[]'::jsonb end)
    ) with ordinality d(id,ord) group by d.id
  )
  select jsonb_build_object(
    'rootId',r.id,
    'subject',jsonb_build_object('name',nullif(btrim(r.subject_data->>'name'),''),
      'color',r.subject_data->>'color','emoji',coalesce(nullif(r.subject_data->>'emoji',''),r.subject_data->>'icon')),
    'exam',jsonb_build_object('name',coalesce(r.data->>'name','Test'),'examDate',r.data->>'examDate',
      'examNotes',coalesce(r.data->>'examNotes',''),'examLinks',case when jsonb_typeof(r.data->'examLinks')='array' then r.data->'examLinks' else '[]'::jsonb end),
    'folders',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'parentId',f.data->>'parentId','name',coalesce(f.data->>'name','Ordner'),'color',f.data->>'color','position',library_sharing.position(f.data)) order by f.id) from tree f),'[]'::jsonb),
    'sets',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'folderId',case when s.folder_id in (select id from tree) then s.folder_id else r.id end,
      'name',coalesce(s.data->>'name','Lernstapel'),'description',coalesce(s.data->>'description',''),'cardThemeId',s.data->>'cardThemeId','position',library_sharing.position(s.data),
      'frenchSpeechSide',s.data->>'frenchSpeechSide')
      || case when s.data->>'englishSpeechSide' in ('front','back') then jsonb_build_object('englishSpeechSide',s.data->'englishSpeechSide') else '{}'::jsonb end
      order by d.rank nulls last,library_sharing.position(s.data) nulls last,s.id) from selected_sets s left join display_order d on d.id=s.id),'[]'::jsonb),
    'cards',coalesce((select jsonb_agg(jsonb_build_object('setId',c.set_id,'front',coalesce(c.data->>'front',''),'back',coalesce(c.data->>'back',''),
      'frontExampleSentence',c.data->>'frontExampleSentence','backExampleSentence',c.data->>'backExampleSentence','position',library_sharing.position(c.data))
      || case when c.data->>'englishSide' in ('front','back') then jsonb_build_object('englishSide',c.data->'englishSide') else '{}'::jsonb end
      order by c.set_id,library_sharing.position(c.data) nulls last,c.id)
      from public.cards c where c.user_id=caller and c.set_id in (select id from selected_sets)),'[]'::jsonb)
  ) into payload from root r;
  if payload is null then raise exception using errcode='P0002',message='Test unavailable'; end if;
  if octet_length(payload::text)>26214400 then raise exception using errcode='22023',message='Test share exceeds 25 MiB'; end if;
  select token into result_token from exam_sharing.links
    where owner_id=caller and source_id=p_id and snapshot=payload order by created_at desc limit 1;
  if result_token is null then
    insert into exam_sharing.links(owner_id,source_id,snapshot) values(caller,p_id,payload) returning token into result_token;
  end if;
  return result_token;
end $$;

create or replace function exam_sharing.import_link(p_token text,p_subject_id text,p_expected_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := library_sharing.require_user(p_expected_user);
  payload jsonb;
  destination text;
  subject_name text;
  subject_emoji text;
  root_id text;
  existing_id text;
  folder_ids jsonb;
  set_ids jsonb;
  copied_at timestamptz := statement_timestamp();
begin
  if library_sharing.valid_token(p_token) is distinct from true then return null; end if;
  select snapshot into payload from exam_sharing.links where token=p_token;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text,170812));
  select f.id,f.subject_id into existing_id,destination from exam_sharing.receipts r
    join public.folders f on (f.user_id,f.id)=(caller,r.copy_id)
    where (r.user_id,r.token)=(caller,p_token);
  if found then return jsonb_build_object('status','already_imported','kind','exam','id',existing_id,'subjectId',destination); end if;
  -- A removed recipient copy may be restored from the still-valid snapshot.
  delete from exam_sharing.receipts where (user_id,token)=(caller,p_token);
  if p_subject_id is null then
    -- Older snapshots contain no source subject. Keep their established fallback.
    subject_name:=coalesce(nullif(payload->'subject'->>'name',''),'Geteilt mit dir');
    select id into destination from public.subjects
      where user_id=caller and lower(normalize(btrim(data->>'name')))=lower(normalize(subject_name))
      order by (data->>'name'=subject_name) desc,library_sharing.position(data) nulls last,id limit 1 for key share;
    if destination is null then
      destination:=gen_random_uuid()::text;
      subject_emoji:=coalesce(nullif(payload->'subject'->>'emoji',''),'📚');
      insert into public.subjects(user_id,id,data) values(caller,destination,jsonb_build_object(
        'id',destination,'name',subject_name,
        'color',case when payload->'subject'->>'color' ~ '^#[0-9A-Fa-f]{6}$' then payload->'subject'->>'color' else '#366FA8' end,
        'emoji',subject_emoji,'icon',subject_emoji,
        'position',coalesce((select max(library_sharing.position(data)) from public.subjects where user_id=caller),-1)+1,
        'createdAt',copied_at,'updatedAt',copied_at));
    end if;
  else
    select id into destination from public.subjects where (user_id,id)=(caller,p_subject_id) for key share;
    if not found then raise exception using errcode='42501',message='Destination unavailable'; end if;
  end if;
  select jsonb_object_agg(f->>'id',gen_random_uuid()::text) into folder_ids from jsonb_array_elements(payload->'folders') f;
  select coalesce(jsonb_object_agg(s->>'id',gen_random_uuid()::text),'{}'::jsonb) into set_ids from jsonb_array_elements(payload->'sets') s;
  root_id:=folder_ids->>(payload->>'rootId');
  insert into public.folders(user_id,id,subject_id,data)
    select caller,folder_ids->>(f->>'id'),destination,jsonb_build_object(
      'id',folder_ids->>(f->>'id'),'subjectId',destination,'name',f->>'name','color',f->>'color',
      'parentId',case when f->>'id'<>payload->>'rootId' then folder_ids->>(f->>'parentId') end,
      'position',case when f->>'id'=payload->>'rootId' then coalesce((select max(library_sharing.position(data)) from public.folders where user_id=caller and subject_id=destination and nullif(data->>'parentId','') is null),-1)+1 else coalesce((f->>'position')::numeric,0) end,
      'createdAt',copied_at,'updatedAt',copied_at)
      || case when f->>'id'=payload->>'rootId' then payload->'exam'||jsonb_build_object(
        'kind','exam','examSetIds','[]'::jsonb,
        'examSetOrder',coalesce((select jsonb_agg(set_ids->>(s->>'id') order by ord)
          from jsonb_array_elements(payload->'sets') with ordinality a(s,ord)),'[]'::jsonb)) else '{}'::jsonb end
    from jsonb_array_elements(payload->'folders') f;
  insert into public.sets(user_id,id,subject_id,folder_id,data)
    select caller,set_ids->>(s->>'id'),destination,folder_ids->>(s->>'folderId'),jsonb_build_object(
      'id',set_ids->>(s->>'id'),'subjectId',destination,'folderId',folder_ids->>(s->>'folderId'),'name',s->>'name','description',coalesce(s->>'description',''),
      'cardThemeId',s->>'cardThemeId','position',row_number() over(partition by s->>'folderId' order by library_sharing.position(s) nulls last,ord)-1,
      'createdAt',copied_at,'updatedAt',copied_at)
      || case when s->>'frenchSpeechSide' in ('front','back','off') then jsonb_build_object('frenchSpeechSide',s->>'frenchSpeechSide') else '{}'::jsonb end
      || case when s->>'englishSpeechSide' in ('front','back') then jsonb_build_object('englishSpeechSide',s->'englishSpeechSide') else '{}'::jsonb end
    from jsonb_array_elements(payload->'sets') with ordinality a(s,ord);
  insert into public.cards(user_id,id,set_id,data)
    select caller,id,set_id,jsonb_strip_nulls(c - 'setId' - 'position' - 'englishSide')||jsonb_build_object(
      'id',id,'setId',set_id,'position',position,'correctCount',0,'incorrectCount',0,'attemptCount',0,
      'lastReviewedAt',null,'nextReviewAt',null,'createdAt',copied_at,'updatedAt',copied_at)
      || case when c->>'englishSide' in ('front','back') then jsonb_build_object('englishSide',c->'englishSide') else '{}'::jsonb end
    from (select c,gen_random_uuid()::text id,set_ids->>(c->>'setId') set_id,
      row_number() over(partition by c->>'setId' order by ord)-1 position
      from jsonb_array_elements(payload->'cards') with ordinality a(c,ord)) copied;
  insert into exam_sharing.receipts(user_id,token,copy_id) values(caller,p_token,root_id);
  return jsonb_build_object('status','imported','kind','exam','id',root_id,'subjectId',destination);
end $$;
