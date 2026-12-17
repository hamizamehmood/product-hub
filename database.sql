-- Hemi's Store database (MySQL / MariaDB for local XAMPP).
-- For Vercel + Supabase (PostgreSQL), run supabase.sql instead!
CREATE DATABASE IF NOT EXISTS producthub_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE producthub_db;

DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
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

CREATE TABLE orders (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    order_number     VARCHAR(30)   NOT NULL UNIQUE,
    customer_name    VARCHAR(120)  NOT NULL,
    customer_phone   VARCHAR(40)   NOT NULL,
    customer_email   VARCHAR(150)  NOT NULL DEFAULT '',
    shipping_address VARCHAR(300)  NOT NULL,
    city             VARCHAR(80)   NOT NULL,
    payment_method   VARCHAR(60)   NOT NULL DEFAULT 'Cash on Delivery',
    notes            VARCHAR(300)  NOT NULL DEFAULT '',
    subtotal         DECIMAL(10,2) NOT NULL,
    shipping_fee     DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    total_amount     DECIMAL(10,2) NOT NULL,
    status           VARCHAR(30)   NOT NULL DEFAULT 'Pending',
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE order_items (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    order_id     INT           NOT NULL,
    product_id   INT           NULL,
    product_name VARCHAR(150)  NOT NULL,
    product_code VARCHAR(20)   NOT NULL DEFAULT '',
    unit_price   DECIMAL(10,2) NOT NULL,
    quantity     INT           NOT NULL,
    line_total   DECIMAL(10,2) NOT NULL,
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- Login: admin / admin123
INSERT INTO admins (username, password) VALUES ('admin', '$2y$10$k/Tx4ZplNKUd9V7.98LAs.4yS914u5.cCEiBWP3ePydxqT6U3WMty');

-- 10 Realistic Dummy Products
INSERT INTO products (name, brand, code, category, supplier, mfg_year, price, quantity, color, description) VALUES
('Wireless Headphones',          'Sonix',   'PR-1001', 'Electronics', 'City Traders',  2025, 4500.00, 12, 'Black',  'Over-ear wireless headphones with active noise isolation, plush cushions, and 35-hour battery life.'),
('Smart Watch',                  'Novatek', 'PR-1002', 'Electronics', 'Tech Supply',   2026, 6999.00,  8, 'Silver', 'AMOLED fitness smartwatch with heart-rate tracking, sleep insights, and instant phone alerts.'),
('Running Shoes',                'Stride',  'PR-1003', 'Footwear',    'Active Store',  2025, 5200.00,  5, 'Blue',   'Breathable knit running shoes with responsive foam cushioning built for daily miles.'),
('Leather Handbag',              'Meher',   'PR-1004', 'Fashion',     'Style House',   2025, 3800.00,  6, 'Brown',  'Structured pebbled leather handbag featuring brass hardware and three roomy compartments.'),
('Coffee Maker',                 'Brewly',  'PR-1005', 'Home',        'Home Mart',     2025, 8900.00,  7, 'Red',    'Compact crimson drip coffee maker with thermal glass carafe that brews four cups in minutes.'),
('Study Lamp',                   'Lumo',    'PR-1006', 'Home',        'Home Mart',     2025, 1500.00, 20, 'White',  'Minimalist articulated LED desk lamp with eye-care warm glow and three brightness levels.'),
('School Backpack',              'Trekko',  'PR-1007', 'Accessories', 'City Traders',  2026, 2400.00, 15, 'Green',  'Water-resistant forest green daily backpack with padded 15-inch laptop sleeve and front organizer.'),
('Face Wash',                    'Glowra',  'PR-1008', 'Beauty',      'Care Supplies', 2026,  650.00, 30, 'White',  'Gentle botanical gel facial cleanser formulated for refreshed, hydrated everyday skin.'),
('Portable Bluetooth Speaker',   'Sonix',   'PR-1009', 'Electronics', 'City Traders',  2026, 3450.00, 14, 'Black',  'Rich 360-degree stereo bass, splash-resistant fabric finish, and 18 hours of wireless playback.'),
('Polarized Aviator Sunglasses', 'Vero',    'PR-1010', 'Accessories', 'Style House',   2026, 2150.00, 18, 'Gold',   'UV400 polarized green lenses set in a featherlight brushed gold metal frame with protective case.');

-- 2 Realistic Sample Orders
INSERT INTO orders (order_number, customer_name, customer_phone, customer_email, shipping_address, city, payment_method, notes, subtotal, shipping_fee, total_amount, status) VALUES
('ORD-261215-1042', 'Ayesha Khan', '0321-4567890', 'ayesha.khan@example.com', 'House 18-B, Block K, Gulberg II', 'Lahore',  'Cash on Delivery',                     'Call before delivery', 11499.00, 0.00, 11499.00, 'Delivered'),
('ORD-261216-2089', 'Bilal Tariq', '0300-7654321', 'bilal.t@example.com',     'Flat 9, Clifton Block 4',         'Karachi', 'Bank Transfer / JazzCash / EasyPaisa', '',                      5600.00, 0.00,  5600.00, 'Confirmed');

INSERT INTO order_items (order_id, product_id, product_name, product_code, unit_price, quantity, line_total) VALUES
(1, 1, 'Wireless Headphones',          'PR-1001', 4500.00, 1, 4500.00),
(1, 2, 'Smart Watch',                  'PR-1002', 6999.00, 1, 6999.00),
(2, 9, 'Portable Bluetooth Speaker',   'PR-1009', 3450.00, 1, 3450.00),
(2,10, 'Polarized Aviator Sunglasses', 'PR-1010', 2150.00, 1, 2150.00);
