-- Run AFTER creating the shared unit user in Supabase Dashboard >
-- Authentication > Users > "Add user". Replace the email below.
-- Only accounts listed in public.authorised_users can see any data.

insert into public.authorised_users (user_id, label, role)
select id, 'OT Unit shared account', 'unit'
from auth.users
where email = 'REPLACE-WITH-UNIT-EMAIL@example.com'
on conflict (user_id) do nothing;

-- Check:
select au.user_id, u.email, au.role from public.authorised_users au join auth.users u on u.id = au.user_id;

-- To REVOKE access (e.g. after a password leak, before rotating it):
-- delete from public.authorised_users where user_id = (select id from auth.users where email = '...');
