-- ILLUSTRATIVE. Simplified rewrite of a pattern used in AccLyf Books, not the product's migration.
--
-- Idea: the application checks these rules, but the database checks them too, so a bug
-- or a hand-run SQL statement can't leave the books in a broken state.

CREATE TABLE entries (
  id           uuid PRIMARY KEY,
  business_id  uuid NOT NULL,
  posted_on    date NOT NULL
);

CREATE TABLE entry_lines (
  id          uuid PRIMARY KEY,
  entry_id    uuid NOT NULL REFERENCES entries(id),
  account_id  uuid NOT NULL,
  debit       bigint NOT NULL DEFAULT 0,   -- cents, never floats
  credit      bigint NOT NULL DEFAULT 0,
  -- one side only, and never negative
  CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0))
);

-- 1. Balanced at commit. DEFERRABLE INITIALLY DEFERRED lets a transaction insert the
--    lines one by one; the check runs once, when the transaction commits.
CREATE FUNCTION check_entry_balanced() RETURNS trigger AS $$
DECLARE
  dr bigint; cr bigint; n int;
BEGIN
  SELECT coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*)
    INTO dr, cr, n
    FROM entry_lines WHERE entry_id = NEW.entry_id;
  IF n < 2 OR dr <> cr THEN
    RAISE EXCEPTION 'entry % does not balance (debits %, credits %, lines %)', NEW.entry_id, dr, cr, n
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER entry_lines_balanced
  AFTER INSERT ON entry_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_entry_balanced();

-- 2. Append-only. Corrections are new reversing entries, never edits.
CREATE FUNCTION forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER entries_append_only      BEFORE UPDATE OR DELETE ON entries      FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER entry_lines_append_only  BEFORE UPDATE OR DELETE ON entry_lines  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- 3. A test then tries to break each rule with raw SQL and expects the database to refuse, e.g.:
--    BEGIN; INSERT an entry with one 100-cent debit and a 99-cent credit; COMMIT;  -> check_violation
