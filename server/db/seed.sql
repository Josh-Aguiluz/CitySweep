-- Demo accounts for local development only.
-- Password for every account below: CitySweep123!
-- (bcrypt hash generated with 10 rounds — regenerate if you change the password)
INSERT INTO tbl_users (full_name, email, contact_number, password_hash, user_role) VALUES
 ('Princess Aguiluz',   'princess@gmail.com', '+63 917 638 2094', '$2b$10$REPLACE_WITH_REAL_BCRYPT_HASH_FROM_npm_run_hash', 'citizen'),
 ('Marites Villanueva', 'dispatcher@citysweep.local', '+63 900 000 0001', '$2b$10$REPLACE_WITH_REAL_BCRYPT_HASH_FROM_npm_run_hash', 'dispatcher'),
 ('Rolando Mercado',    'driver@citysweep.local',     '+63 900 000 0002', '$2b$10$REPLACE_WITH_REAL_BCRYPT_HASH_FROM_npm_run_hash', 'driver'),
 ('System Admin',       'admin@citysweep.local',      '+63 900 000 0003', '$2b$10$REPLACE_WITH_REAL_BCRYPT_HASH_FROM_npm_run_hash', 'admin');

-- Tip: run `npm run hash -- "CitySweep123!"` in /server and paste the output above.
