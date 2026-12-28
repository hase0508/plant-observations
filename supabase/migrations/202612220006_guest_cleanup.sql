-- Run as the migration owner. Never delete a converted account or a profile with data.
create extension if not exists pg_cron;
select cron.schedule('plant-guest-cleanup', '15 3 * * *', $job$
  delete from auth.users u
  where u.is_anonymous is true
    and u.created_at < now() - interval '30 days'
    and not exists (select 1 from public.profiles p where p.id = u.id);
  delete from public.rate_limits
  where scope like 'judge:%' and bucket_day < (now() at time zone 'utc')::date - 7;
$job$);
