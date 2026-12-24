-- Fix cap_wait status mismatch if 0006 was run with an older constraint.
alter table public.email_queue_batches drop constraint if exists email_queue_batches_status_check;
alter table public.email_queue_batches add constraint email_queue_batches_status_check
  check (status in ('queued','sending','paused','stopped','done','cap_wait'));
