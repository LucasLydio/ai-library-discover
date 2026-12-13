-- Apply once as an explicit release step, before starting registration traffic.
CREATE TABLE registrations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_slug text NOT NULL,
  name varchar(100) NOT NULL,
  email varchar(254) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registrations_event_email_unique UNIQUE (event_slug, email)
);
