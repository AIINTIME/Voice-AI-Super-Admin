# Support tickets: contract for the Hi and Hello (tenant) app

Tenant admins raise tickets in the Hi and Hello app. The Super Admin app lists and handles them. Both write the table
`sa_support_tickets`, so both must follow the rules below. The reference code is `backend/app/modules/support/store.py`
(`create_ticket`, `append_message`). Migration: `s2e8b4d6f071`.

## Table

| Column | Type | Rule |
|---|---|---|
| ticket_id | VARCHAR(20), primary key | Made by the database: HH-0001, HH-0002 ... Never set by the app. |
| tenant_id | UUID | Foreign key to tenants.id |
| title | VARCHAR(200) | Required |
| description | TEXT | Required |
| status | VARCHAR(32) | open (default), in-progress, resolved |
| priority | VARCHAR(16) | high, medium (default), low |
| date_created | TIMESTAMPTZ | Default now() |
| live_chat | JSONB, nullable | Array of messages, see below |
| attachment_details | JSONB, nullable | See below |
| remarks | TEXT, nullable | Written by the Super Admin only |

Database rights for the tenant app user: SELECT, INSERT, UPDATE on the table, and USAGE, SELECT on `sa_support_ticket_seq`.

## Raising a ticket

1. Check each file (see limits). Reject the ticket if any file fails. Nothing is stored for a rejected ticket.
2. `INSERT ... RETURNING ticket_id` (the database makes the id).
3. Upload each file to S3 under that id (layout below).
4. `UPDATE` the row with `attachment_details`.
5. Commit. If any step fails, roll back and delete the files already uploaded.

## S3

Bucket from `AWS_S3_BUCKET` (region us-east-1). Private. Server-side encryption on every upload.

```
<tenant_id>_attachments/images/HH-0023_image_1.png
<tenant_id>_attachments/files/HH-0023_file_1.pdf
```

The number counts the files of that kind on the ticket. The original extension is kept. A file is an image when its bytes
are PNG, JPEG, GIF or WebP.

Limits: 10 MB per file, 5 files per ticket. Allowed: png, jpg, jpeg, gif, webp, pdf, txt, csv, log, docx, xlsx, zip.
The first bytes must match the extension (text files must be UTF-8 with no NUL byte).

## Encryption

AES-256-GCM, 12-byte random nonce for every value. The master key is `PII_ENCRYPTION_MASTER_KEY` (base64 or URL-safe base64 of
32 bytes), the same value in both apps. `LLM_KEY_ENCRYPTION_KEY` is not used for tickets.

Each tenant has its own key: `HKDF-SHA256(master key, salt none, info = "hi-hello:pii:<tenant_id>")`, 32 bytes. `<tenant_id>` is the
lowercase hyphenated UUID text. Use `encrypt_for_tenant` and `decrypt_for_tenant` in `app/core/crypto.py`. Data of one tenant cannot
be opened with the key of another. The master key is never stored in the database or logged. Losing it makes stored keys and chats
unreadable, and rotating it needs a re-encryption step.

attachment_details:

```json
{"folder_name": "<tenant_id>_attachments",
 "files": [{"kind": "image", "file_name": "error.png", "content_type": "image/png", "size": 20480,
            "key_enc": "<base64 ciphertext of the S3 object key>", "nonce": "<base64>"}]}
```

Associated data for the key: `<ticket_id>:file:<kind>:<n>`, where n is the 1-based position among files of that kind.

live_chat, one element per message in order:

```json
{"seq": 1, "sender": "tenant", "at": "2026-12-02T10:15:00+00:00", "text_enc": "<base64>", "nonce": "<base64>"}
```

sender is `tenant` or `support`. Only the text is encrypted. Associated data: `<ticket_id>:chat:<seq>`. A message copied to
another ticket or position cannot be read.

Adding a message: `SELECT live_chat ... FOR UPDATE` on the ticket row, take seq = length + 1, encrypt, write the array back, commit.
The lock stops two writers from taking the same seq. A message is at most 4000 characters.

## What the Super Admin app does

Reads the list and detail, decrypts chat, makes 15-minute presigned download links from the decrypted S3 key, changes status
and priority, adds support chat messages and remarks. Every change is written to the audit log (no chat text, no S3 key).
