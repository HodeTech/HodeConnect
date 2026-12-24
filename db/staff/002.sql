-- M4c-05. Freeze panel and sync, review current admins and take an owner backup first.
begin;
alter table staff.invitation drop constraint invitation_check,
 add constraint invitation_parties check (
   (target<>requester or (
     role in ('support','operations','finance','editor') and
     prior is not null and prior in ('support','operations','finance','editor') and
     role<>prior and expected>0 and status<>'approved'
   )) and (approver is null or (approver<>requester and approver<>target))
 );
-- Existing sessions must not inherit expanded administrator access. Old,
-- unaccepted admin grants must be issued again after a fresh review.
delete from staff.sessions;
delete from staff.challenge;
update staff.invitation set status='cancelled',revision=revision+1
 where role='admin' and status in ('approved','requested');
commit;
