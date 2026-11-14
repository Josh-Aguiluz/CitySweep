-- Demo accounts for local development only.
-- Password for every account below: CitySweep123!
-- (bcrypt hash generated with 10 rounds — regenerate if you change the password)
INSERT INTO tbl_users (full_name, email, contact_number, password_hash, user_role) VALUES
 ('Princess Aguiluz',   'princess@gmail.com', '+63 917 638 2094', '$2b$10$rm8nGfjqli2QqT3iR1TGve/.D7VDHQa5TuofnGgHgenTqES7DG.Pu', 'citizen'),
 ('Marites Villanueva', 'dispatcher@citysweep.local', '+63 900 000 0001', '$2b$10$rm8nGfjqli2QqT3iR1TGve/.D7VDHQa5TuofnGgHgenTqES7DG.Pu', 'dispatcher'),
 ('Rolando Mercado',    'driver@citysweep.local',     '+63 900 000 0002', '$2b$10$rm8nGfjqli2QqT3iR1TGve/.D7VDHQa5TuofnGgHgenTqES7DG.Pu', 'driver'),
 ('System Admin',       'admin@citysweep.local',      '+63 900 000 0003', '$2b$10$rm8nGfjqli2QqT3iR1TGve/.D7VDHQa5TuofnGgHgenTqES7DG.Pu', 'admin');

-- Tip: run `npm run hash -- "CitySweep123!"` in /server and paste the output above.

-- ===== Demo waste reports =====
-- 7 sample reports from the demo citizen (princess@gmail.com), spread across Barangay Sapang Biabas
-- (OSM bounding box lat 15.190-15.210, lon 120.594-120.615). Locations, landmarks and descriptions are
-- made up for demos. Photos point at the web app sample images, so they only load while the web app
-- runs on http://localhost:3000. Statuses stop short of assigned/in_progress because those need a route.
-- Run this block once, after the demo accounts above exist (re-running it duplicates the reports).
INSERT INTO tbl_waste_reports
  (report_id, citizen_id, location_geometry, description, landmark, category,
   ai_severity_level, dispatcher_verified_severity, ai_confidence_score, status, submitted_at, updated_at)
SELECT v.report_id::uuid, c.user_id, ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326), v.description, v.landmark,
       v.category::report_category, v.ai::ai_severity, v.verified::severity_level, v.conf::numeric(3,2),
       v.status::report_status, NOW() - v.age, NOW() - v.updated_ago
FROM (VALUES
  ('5eed0001-0000-4000-8000-000000000001', 120.6031, 15.1992, 'Garbage bags piled beside the road since the last collection day.',
   'Main road, near the covered court', 'uncollected', 'unassessed', NULL, NULL, 'submitted',
   INTERVAL '2 hours', INTERVAL '2 hours'),
  ('5eed0001-0000-4000-8000-000000000002', 120.6089, 15.2031, 'Large dump of mixed household waste and broken furniture on an empty lot.',
   'Vacant lot beside the creek', 'illegal_dumping', 'high', 'high', 0.91, 'validated',
   INTERVAL '6 days', INTERVAL '5 days 20 hours'),
  ('5eed0001-0000-4000-8000-000000000003', 120.5987, 15.1958, 'Truck did not come on the scheduled day for our street.',
   'Interior street, Purok 3', 'missed_schedule', 'medium', NULL, 0.74, 'under_validation',
   INTERVAL '3 days', INTERVAL '2 days 22 hours'),
  ('5eed0001-0000-4000-8000-000000000004', 120.6102, 15.1975, 'Old appliances left outside a house.',
   'Near the barangay boundary road', 'other', 'low', 'low', 0.62, 'rejected',
   INTERVAL '9 days', INTERVAL '8 days 18 hours'),
  ('5eed0001-0000-4000-8000-000000000006', 120.6012, 15.2046, 'Overflowing community bin next to the market stalls.',
   'Beside the neighborhood market', 'uncollected', 'medium', 'medium', 0.81, 'resolved',
   INTERVAL '14 days', INTERVAL '12 days'),
  ('5eed0001-0000-4000-8000-000000000007', 120.6058, 15.1941, 'Collection skipped this week; bins are full and starting to smell.',
   'Subdivision entrance gate', 'missed_schedule', 'low', 'low', 0.69, 'validated',
   INTERVAL '1 day', INTERVAL '20 hours')
) AS v(report_id, lng, lat, description, landmark, category, ai, verified, conf, status, age, updated_ago)
CROSS JOIN (SELECT user_id FROM tbl_users WHERE email = 'princess@gmail.com') AS c;

-- Duplicate of the dump above, reported a day later from almost the same spot.
INSERT INTO tbl_waste_reports
  (report_id, citizen_id, location_geometry, description, landmark, category,
   ai_severity_level, dispatcher_verified_severity, ai_confidence_score, status, duplicate_of, submitted_at, updated_at)
SELECT '5eed0001-0000-4000-8000-000000000005'::uuid, c.user_id, ST_SetSRID(ST_MakePoint(120.6091, 15.2033), 4326),
       'Pile of trash and broken furniture dumped near the creek.', 'Vacant lot beside the creek',
       'illegal_dumping', 'high', 'high', 0.88, 'duplicate', '5eed0001-0000-4000-8000-000000000002'::uuid,
       NOW() - INTERVAL '5 days', NOW() - INTERVAL '4 days 22 hours'
FROM (SELECT user_id FROM tbl_users WHERE email = 'princess@gmail.com') AS c;

-- One photo per report (sample images shipped with the web app).
INSERT INTO tbl_report_photos (report_id, photo_url, uploaded_at)
SELECT p.report_id::uuid, 'http://localhost:3000/images/' || p.img, r.submitted_at
FROM (VALUES
  ('5eed0001-0000-4000-8000-000000000001', 'sample-uncollected.png'),
  ('5eed0001-0000-4000-8000-000000000002', 'sample-illegal-dumping.png'),
  ('5eed0001-0000-4000-8000-000000000003', 'sample-missed.png'),
  ('5eed0001-0000-4000-8000-000000000004', 'sample-uncollected.png'),
  ('5eed0001-0000-4000-8000-000000000005', 'sample-illegal-dumping.png'),
  ('5eed0001-0000-4000-8000-000000000006', 'sample-uncollected.png'),
  ('5eed0001-0000-4000-8000-000000000007', 'sample-missed.png')
) AS p(report_id, img)
JOIN tbl_waste_reports r ON r.report_id = p.report_id::uuid;

-- Status history: the first row is the citizen submission, later rows are dispatcher / driver changes.
INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by, changed_at)
SELECT h.report_id::uuid, h.old_status::report_status, h.new_status::report_status,
       CASE h.actor WHEN 'citizen' THEN cz.user_id WHEN 'dispatcher' THEN dp.user_id ELSE dr.user_id END,
       NOW() - h.ago
FROM (VALUES
  ('5eed0001-0000-4000-8000-000000000001', NULL,        'submitted',        'citizen',    INTERVAL '2 hours'),
  ('5eed0001-0000-4000-8000-000000000002', NULL,        'submitted',        'citizen',    INTERVAL '6 days'),
  ('5eed0001-0000-4000-8000-000000000002', 'submitted', 'validated',        'dispatcher', INTERVAL '5 days 20 hours'),
  ('5eed0001-0000-4000-8000-000000000003', NULL,        'submitted',        'citizen',    INTERVAL '3 days'),
  ('5eed0001-0000-4000-8000-000000000003', 'submitted', 'under_validation', 'dispatcher', INTERVAL '2 days 22 hours'),
  ('5eed0001-0000-4000-8000-000000000004', NULL,        'submitted',        'citizen',    INTERVAL '9 days'),
  ('5eed0001-0000-4000-8000-000000000004', 'submitted', 'rejected',         'dispatcher', INTERVAL '8 days 18 hours'),
  ('5eed0001-0000-4000-8000-000000000005', NULL,        'submitted',        'citizen',    INTERVAL '5 days'),
  ('5eed0001-0000-4000-8000-000000000005', 'submitted', 'duplicate',        'dispatcher', INTERVAL '4 days 22 hours'),
  ('5eed0001-0000-4000-8000-000000000006', NULL,        'submitted',        'citizen',    INTERVAL '14 days'),
  ('5eed0001-0000-4000-8000-000000000006', 'submitted', 'validated',        'dispatcher', INTERVAL '13 days 20 hours'),
  ('5eed0001-0000-4000-8000-000000000006', 'validated', 'resolved',         'driver',     INTERVAL '12 days'),
  ('5eed0001-0000-4000-8000-000000000007', NULL,        'submitted',        'citizen',    INTERVAL '1 day'),
  ('5eed0001-0000-4000-8000-000000000007', 'submitted', 'validated',        'dispatcher', INTERVAL '20 hours')
) AS h(report_id, old_status, new_status, actor, ago)
CROSS JOIN (SELECT user_id FROM tbl_users WHERE email = 'princess@gmail.com') AS cz
CROSS JOIN (SELECT user_id FROM tbl_users WHERE email = 'dispatcher@citysweep.local') AS dp
CROSS JOIN (SELECT user_id FROM tbl_users WHERE email = 'driver@citysweep.local') AS dr;
