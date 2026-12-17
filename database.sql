-- Hemi's Store database (MySQL / MariaDB). Import this file in phpMyAdmin.
CREATE DATABASE IF NOT EXISTS producthub_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE producthub_db;

DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS admins;

CREATE TABLE admins (
    id       INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50)  NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL          -- stored as a hash, never plain text
);

-- The 10 fields of a product (id is added automatically)
CREATE TABLE products (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(150)  NOT NULL,
    brand       VARCHAR(100)  NOT NULL,
    code        VARCHAR(20)   NOT NULL UNIQUE,
    category    VARCHAR(50)   NOT NULL,
    supplier    VARCHAR(100)  NOT NULL,
    mfg_year    INT           NOT NULL,
    price       DECIMAL(10,2) NOT NULL,
    quantity    INT           NOT NULL,
    color       VARCHAR(30)   NOT NULL,
    description VARCHAR(500)  NOT NULL
);

-- Login: admin / admin123
INSERT INTO admins (username, password) VALUES ('admin', '$2y$10$k/Tx4ZplNKUd9V7.98LAs.4yS914u5.cCEiBWP3ePydxqT6U3WMty');

INSERT INTO products (name, brand, code, category, supplier, mfg_year, price, quantity, color, description) VALUES
('Wireless Headphones', 'Sonix',   'PR-1001', 'Electronics', 'City Traders',  2025, 4500.00, 12, 'Black', 'Soft ear cushions and long battery life.'),
('Smart Watch',         'Novatek', 'PR-1002', 'Electronics', 'Tech Supply',   2026, 6999.00,  8, 'Silver','Tracks steps, sleep and notifications.'),
('Running Shoes',       'Stride',  'PR-1003', 'Footwear',    'Active Store',  2025, 5200.00,  5, 'Blue',  'Light shoes for daily running.'),
('Leather Handbag',     'Meher',   'PR-1004', 'Fashion',     'Style House',   2024, 3800.00,  0, 'Brown', 'Roomy bag with three compartments.'),
('Coffee Maker',        'Brewly',  'PR-1005', 'Home',        'Home Mart',     2025, 8900.00,  7, 'Red',   'Makes four cups in a few minutes.'),
('Study Lamp',          'Lumo',    'PR-1006', 'Home',        'Home Mart',     2024, 1500.00, 20, 'White', 'Adjustable lamp with three light levels.'),
('School Backpack',     'Trekko',  'PR-1007', 'Accessories', 'City Traders',  2026, 2400.00, 15, 'Green', 'Water resistant with a laptop pocket.'),
('Face Wash',           'Glowra',  'PR-1008', 'Beauty',      'Care Supplies', 2026,  650.00, 30, 'White', 'Gentle cleanser for everyday use.');
