BEGIN;
CREATE TABLE IF NOT EXISTS events (
  slug text PRIMARY KEY, title text NOT NULL, description text NOT NULL, event_date date NOT NULL,
  location text NOT NULL, category text NOT NULL, details text NOT NULL,
  status text NOT NULL CHECK (status IN ('Open', 'Closed')),
  topics text[] NOT NULL DEFAULT '{}', format text NOT NULL CHECK (format IN ('Online', 'In person', 'Hybrid')),
  level text NOT NULL CHECK (level IN ('Beginner', 'Intermediate', 'Advanced', 'All levels')),
  capacity integer NOT NULL CHECK (capacity > 0)
);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS registration_status text NOT NULL DEFAULT 'confirmed';
CREATE INDEX IF NOT EXISTS registrations_event_status_idx ON registrations (event_slug, registration_status);
INSERT INTO events (slug,title,description,event_date,location,category,details,status,topics,format,level,capacity) VALUES
('angular-workshop','Angular Workshop','Build a fast, accessible Angular application with a community of developers.','2027-03-20','São Paulo, Brazil','Workshop','Join a practical session on building and delivering Angular applications. We will explore rendering, accessibility, and the decisions behind a good user experience.','Open',ARRAY['Angular','accessibility'],'In person','Beginner',30),
('web-performance-meetup','Web Performance Meetup','An evening of practical conversations about making the web feel faster.','2027-04-15','Online','Meetup','Meet other developers and discuss how to measure loading experiences, investigate bottlenecks, and communicate performance tradeoffs.','Open',ARRAY['performance','web'],'Online','All levels',50),
('community-design-systems','Community Design Systems','Share ideas for creating consistent and inclusive interfaces.','2027-05-08','Curitiba, Brazil','Talks','A gathering for designers and developers interested in accessible components, shared language, and maintaining design systems over time.','Closed',ARRAY['design systems','accessibility'],'In person','All levels',40)
ON CONFLICT (slug) DO NOTHING;
COMMIT;
