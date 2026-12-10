# Support tickets: contract between the tenant admin app and the Super Admin app

Tenant admins raise tickets in the Hi and Hello admin app. The Super Admin app lists them, answers them and closes them. Both apps use
the same four tables. There is no copy and no sync. Migrations: `t3a9c1e5b742` (additions to the admin tables) and `u4b0d2f6c853`
(`sa_support_tickets` becomes the Super Admin overlay). Code: `backend/app/modules/support/`.

## Who owns what

| Table | Written by | Read by |
|---|---|---|
| support_tickets | admin app (create, edit), Super Admin (status, priority, resolved_at) | both |
| support_ticket_comments | admin app (sender_type tenant), Super Admin (sender_type support) | both |
| support_ticket_attachments | admin app | both |
| support_ticket_events | both | both |
| sa_support_tickets | Super Admin only | Super Admin only |

`sa_support_tickets` holds what the tenant must never see: remarks (internal notes), the Super Admin assignee, the first response time.
The admin app's database user has no right on it. One row per ticket, made when the Super Admin first acts. Key: `support_ticket_id`.

## Rules for the admin app

1. Write `sender_type = 'tenant'` on every comment and `actor_type = 'tenant'` on every event. Both columns default to `tenant`, so
   existing code keeps working, but write them on purpose.
2. Always write `tenant_id` on a child row (comment, attachment, event). It must equal the ticket's `tenant_id`. The database refuses a
   mismatch (foreign key on `ticket_id, tenant_id`).
3. Never delete a ticket. Set `deleted_at`. The Super Admin and the lists skip a ticket that has it. Database users get no DELETE right
   on these tables (see `docs/db-grants.sql`).
4. Store each file in S3 under `voiceai-ticket-attachments/<tenant_id>/images/` (images) or `voiceai-ticket-attachments/<tenant_id>/files/`
   (doc, xlsx and other files) and save the full key in `storage_key`. Name: `<ticket display id>_image<n>.<ext>` or `_file<n>.<ext>`
   (example `HH-0004_image1.jpeg`). The number is one sequence per ticket and category. Take `SELECT ... FOR UPDATE` on the
   `support_tickets` row before picking it. The `<tenant_id>` in the key must equal the attachment row's own `tenant_id`.
   The Super Admin links a file only when both hold. It does not trust the key alone.
   The key no longer carries the original name. The name to show or download is the `filename` column. Write it on every row.
   Migration period: the old key `<tenant_id>_attachments/...` is still accepted until the backfill is done and the 7-day hold has ended.
   Then the Super Admin drops the old rule. [TO CONFIRM] the date with the admin app team.
5. Show a tenant only comments where `sender_type` is `tenant` or `support` and `is_internal_note` is false. Remarks are not in these
   tables and cannot leak from them.
6. Do not add other values to `status` or `priority` without telling the Super Admin team. The Super Admin sets:
   status `open`, `in-progress`, `waiting-on-client`, `resolved`, `closed`; priority `low`, `medium`, `high`, `urgent`. It shows any other
   word it finds as it is. [TO CONFIRM] CHECK constraints are not added yet, because the values the admin app writes are not confirmed.
7. Read `last_message_at` and `updated_at` to know that something new arrived. A message that is not an internal note sets
   `last_message_at` through a database trigger. `updated_at` is set by a trigger on every update.

## What the Super Admin app does

- Ticket id on screen: `HH-` plus `support_tickets.number`, at least four digits (number 1005 is HH-1005).
- Reply: inserts a comment with `sender_type = 'support'`, author = the Super Admin's email, and an event `replied`.
- Status or priority change: updates `support_tickets`, inserts an event (`status_changed`, `priority_changed`) with `actor_type =
  'support'`. `resolved_at` is set when the status becomes `resolved` or `closed` and cleared when the ticket is reopened.
- Remark: appended to `sa_support_tickets.remarks`.
- Files: a link that works for 15 minutes, made from `storage_key` exactly as stored. The download name comes from `filename`.
  The Super Admin only reads files. It needs `s3:GetObject` on `voiceai-ticket-attachments/*` (and on the old prefix during the migration).
  Tenant folders (`images/`, `files/`) are created by the admin side, not by the Super Admin.
- Every change is written to the audit log (never the message text or an S3 key).
- The tenant's own internal notes (`is_internal_note`) are not shown to the Super Admin.

## Not done yet

- Encryption of comment text and file keys. Today they are plain text in the database, as the admin app writes them. [TO CONFIRM] a decision.
- CHECK constraints on `status`, `priority`, `category`, `created_by_type` and the `storage_key` prefix (it must allow both key shapes until the old one is dropped).
- Notifications. Each side reads `last_message_at` and `updated_at`.
