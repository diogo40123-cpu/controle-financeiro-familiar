-- E-mails de acesso
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'E1 vê os e-mails dos 2 adultos da própria família' t, count(*) = 2 and count(email) = 2 from public.emails_da_familia();
select 'E2 não lista dependentes' t, not exists (select 1 from public.emails_da_familia() e join members m on m.id = e.member_id where m.role = 'dependente');
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
select 'E3 outra família não vê esses e-mails' t, not exists (select 1 from public.emails_da_familia() e where e.member_id in (select id from members where household_id <> app.my_household_id()));
reset role;
set role anon;
select public.emails_da_familia();   -- ERRO esperado
reset role;
