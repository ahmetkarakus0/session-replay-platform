-- Up Migration
ALTER TABLE errors
  ADD COLUMN batch_seq int,
  ADD COLUMN batch_idx smallint;

CREATE UNIQUE INDEX errors_session_batch_dedupe
  ON errors (session_id, batch_seq, batch_idx)
  WHERE session_id IS NOT NULL;

-- Down Migration
DROP INDEX IF EXISTS errors_session_batch_dedupe;

ALTER TABLE errors
  DROP COLUMN IF EXISTS batch_seq,
  DROP COLUMN IF EXISTS batch_idx;
