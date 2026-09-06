begin;
create extension if not exists pgtap with schema extensions;
select plan(6);
insert into auth.users (id,email,raw_user_meta_data) values ('40000000-0000-4000-8000-000000000001','travel@homebase.test','{"full_name":"Travel test"}');
select set_config('test.travel_household', (select household_id::text from public.household_members where user_id='40000000-0000-4000-8000-000000000001'),true);
insert into public.google_calendar_connections (id,user_id,provider_email,access_token_ciphertext,access_token_iv,refresh_token_ciphertext,refresh_token_iv,access_token_expires_at)
values ('40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','travel@homebase.test','test','test','test','test',now()+interval '1 hour');
insert into public.household_calendar_sources (household_id,calendar_id,connection_id,summary,access_role)
values (current_setting('test.travel_household')::uuid,'test-calendar','40000000-0000-4000-8000-000000000002','Test','owner');
insert into public.travel_plans (household_id,calendar_id,event_id,fingerprint,title,destination,starts_at,duration_seconds,leave_at,recipient_ids,valid_until)
values (current_setting('test.travel_household')::uuid,'test-calendar','event','version','School','School',now()+interval '30 minutes',1800,now()-interval '1 minute',array['40000000-0000-4000-8000-000000000001'::uuid],now()+interval '10 minutes');
insert into public.push_subscriptions (household_id,user_id,endpoint,p256dh_key,auth_key,leave_time)
values (current_setting('test.travel_household')::uuid,'40000000-0000-4000-8000-000000000001','https://push.homebase.test/travel','abcdefghijklmnopqrst','abcdefgh',true);
select public.enqueue_leave_notifications(current_setting('test.travel_household')::uuid);
select is((select count(*)::integer from public.push_notification_outbox where kind='leave_time'),0,'Household travel is opt-in');
update public.households set travel_enabled=true where id=current_setting('test.travel_household')::uuid;
select public.enqueue_leave_notifications(current_setting('test.travel_household')::uuid);
select public.enqueue_leave_notifications(current_setting('test.travel_household')::uuid);
select is((select count(*)::integer from public.push_notification_outbox where kind='leave_time'),1,'One notification per event start and recipient');
select ok(public.leave_message_is_current((select id from public.push_notification_outbox where kind='leave_time')),'Fresh due estimate is deliverable');
update public.travel_plans set verified_at=now()-interval '4 minutes';
select ok(not public.leave_message_is_current((select id from public.push_notification_outbox where kind='leave_time')),'Unverified estimates cannot notify');
delete from public.routes_daily_usage where day=(now() at time zone 'UTC')::date;
select ok(public.claim_routes_budget(1),'First route can claim the budget');
select ok(not public.claim_routes_budget(1),'Second route is blocked when budget is exhausted');
select * from finish();
rollback;
