<?php
// Single API file: login, logout, product CRUD, checkout, and order management. Every reply is JSON.
session_start(['cookie_httponly' => true, 'cookie_samesite' => 'Strict']);
header('Content-Type: application/json');
header('Cache-Control: no-store');
require 'db.php';

function reply($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}
function fail($message, $code = 400) {
    reply(['success' => false, 'message' => $message], $code);
}

// Ensures order tables exist even if database.sql was imported before the checkout feature was added
function ensureOrdersTables($pdo) {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS orders (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS order_items (
            id           INT AUTO_INCREMENT PRIMARY KEY,
            order_id     INT           NOT NULL,
            product_id   INT           NULL,
            product_name VARCHAR(150)  NOT NULL,
            product_code VARCHAR(20)   NOT NULL DEFAULT '',
            unit_price   DECIMAL(10,2) NOT NULL,
            quantity     INT           NOT NULL,
            line_total   DECIMAL(10,2) NOT NULL,
            CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
}

// Reads the 10 product fields from the request and validates them
function productFromRequest() {
    $labels = [
        'name' => 'Name', 'brand' => 'Brand', 'code' => 'Product code', 'category' => 'Category',
        'supplier' => 'Supplier', 'mfg_year' => 'Year', 'price' => 'Price',
        'quantity' => 'Quantity', 'color' => 'Colour', 'description' => 'Description',
    ];
    $max = ['name' => 150, 'brand' => 100, 'code' => 20, 'category' => 50,
            'supplier' => 100, 'color' => 30, 'description' => 500];
    $product = [];
    foreach ($labels as $key => $label) {
        $value = $_POST[$key] ?? '';
        $value = is_string($value) ? trim($value) : '';
        if ($value === '') fail("$label is required.");
        if (isset($max[$key]) && mb_strlen($value) > $max[$key]) fail("$label is too long.");
        $product[$key] = $value;
    }
    if (filter_var($product['mfg_year'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1000, 'max_range' => 2100]]) === false)
        fail('Year must be between 1000 and 2100.');
    if (filter_var($product['quantity'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 1000000]]) === false)
        fail('Quantity must be a whole number, 0 or more.');
    if (!is_numeric($product['price']) || $product['price'] < 0 || $product['price'] > 99999999)
        fail('Price must be a number, 0 or more.');
    return $product;
}

function findProduct($pdo, $id) {
    $stmt = $pdo->prepare('SELECT * FROM products WHERE id = ?');
    $stmt->execute([$id]);
    return $stmt->fetch();
}

function fetchOrderWithItems($pdo, $orderId) {
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE id = ?');
    $stmt->execute([$orderId]);
    $order = $stmt->fetch();
    if (!$order) return null;
    $itemStmt = $pdo->prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
    $itemStmt->execute([$orderId]);
    $order['items'] = $itemStmt->fetchAll();
    return $order;
}

$action  = $_GET['action'] ?? '';
$isAdmin = !empty($_SESSION['admin']);

// Anything that changes data must be a POST sent by our own page
if (in_array($action, ['login', 'logout', 'create', 'update', 'delete', 'checkout', 'order_status', 'delete_order'], true)) {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest')
        fail('Invalid request.', 405);
}
if (in_array($action, ['create', 'update', 'delete', 'orders', 'order_status', 'delete_order'], true) && !$isAdmin) {
    fail('Please log in as admin.', 401);
}

try {
    switch ($action) {
        case 'list':    // public: used by the landing page and the dashboard
            reply(['success' => true, 'data' => $pdo->query('SELECT * FROM products ORDER BY id DESC')->fetchAll()]);

        case 'check':
            reply(['success' => true, 'loggedIn' => $isAdmin]);

        case 'login':
            $stmt = $pdo->prepare('SELECT * FROM admins WHERE username = ?');
            $stmt->execute([(string)($_POST['username'] ?? '')]);
            $admin = $stmt->fetch();
            if (!$admin || !password_verify((string)($_POST['password'] ?? ''), $admin['password']))
                fail('Wrong username or password.', 401);
            session_regenerate_id(true);
            $_SESSION['admin'] = $admin['username'];
            reply(['success' => true]);

        case 'logout':
            $_SESSION = [];
            session_destroy();
            reply(['success' => true]);

        case 'create':
            $product = productFromRequest();
            $stmt = $pdo->prepare('INSERT INTO products (name, brand, code, category, supplier, mfg_year, price, quantity, color, description)
                                   VALUES (:name, :brand, :code, :category, :supplier, :mfg_year, :price, :quantity, :color, :description)');
            $stmt->execute($product);
            reply(['success' => true, 'product' => findProduct($pdo, $pdo->lastInsertId())]);

        case 'update':
            $id = (int)($_POST['id'] ?? 0);
            if (!findProduct($pdo, $id)) fail('Product not found.', 404);
            $product = productFromRequest();
            $stmt = $pdo->prepare('UPDATE products SET name = :name, brand = :brand, code = :code, category = :category,
                                   supplier = :supplier, mfg_year = :mfg_year, price = :price, quantity = :quantity,
                                   color = :color, description = :description WHERE id = :id');
            $stmt->execute($product + ['id' => $id]);
            reply(['success' => true, 'product' => findProduct($pdo, $id)]);

        case 'delete':
            $stmt = $pdo->prepare('DELETE FROM products WHERE id = ?');
            $stmt->execute([(int)($_POST['id'] ?? 0)]);
            if (!$stmt->rowCount()) fail('Product not found.', 404);
            reply(['success' => true]);

        // ---------- Checkout (public customer order placement) ----------
        case 'checkout':
            ensureOrdersTables($pdo);

            $name    = trim((string)($_POST['customer_name'] ?? ''));
            $phone   = trim((string)($_POST['customer_phone'] ?? ''));
            $email   = trim((string)($_POST['customer_email'] ?? ''));
            $address = trim((string)($_POST['shipping_address'] ?? ''));
            $city    = trim((string)($_POST['city'] ?? ''));
            $payment = trim((string)($_POST['payment_method'] ?? 'Cash on Delivery'));
            $notes   = trim((string)($_POST['notes'] ?? ''));
            $rawItems = $_POST['items'] ?? '';

            if ($name === '' || mb_strlen($name) > 120) fail('Please enter your full name.');
            if ($phone === '' || mb_strlen($phone) > 40) fail('Please enter a valid phone number.');
            if ($email !== '' && (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 150))
                fail('Please enter a valid email address.');
            if ($address === '' || mb_strlen($address) > 300) fail('Please enter your delivery address.');
            if ($city === '' || mb_strlen($city) > 80) fail('Please enter your city.');
            if (mb_strlen($notes) > 300) fail('Order note is too long.');

            $allowedPayments = ['Cash on Delivery', 'Bank Transfer / JazzCash / EasyPaisa', 'Credit / Debit Card'];
            if (!in_array($payment, $allowedPayments, true)) {
                $payment = 'Cash on Delivery';
            }

            $cartItems = is_string($rawItems) ? json_decode($rawItems, true) : $rawItems;
            if (!is_array($cartItems) || count($cartItems) === 0) {
                fail('Your cart is empty.');
            }

            // Combine duplicate product IDs safely
            $requested = [];
            foreach ($cartItems as $entry) {
                $pid = (int)($entry['id'] ?? 0);
                $qty = (int)($entry['quantity'] ?? 0);
                if ($pid <= 0 || $qty <= 0) fail('Invalid cart item.');
                $requested[$pid] = ($requested[$pid] ?? 0) + $qty;
            }

            $pdo->beginTransaction();
            try {
                $lineItems = [];
                $subtotal  = 0.0;

                $lockStmt   = $pdo->prepare('SELECT * FROM products WHERE id = ? FOR UPDATE');
                $updateStmt = $pdo->prepare('UPDATE products SET quantity = quantity - ? WHERE id = ?');

                foreach ($requested as $pid => $qty) {
                    $lockStmt->execute([$pid]);
                    $product = $lockStmt->fetch();
                    if (!$product) {
                        $pdo->rollBack();
                        fail('One of the products in your cart is no longer available.', 404);
                    }
                    if ((int)$product['quantity'] < $qty) {
                        $pdo->rollBack();
                        fail("Only {$product['quantity']} left in stock for {$product['name']}.", 409);
                    }

                    $unitPrice = (float)$product['price'];
                    $lineTotal = round($unitPrice * $qty, 2);
                    $subtotal += $lineTotal;

                    $lineItems[] = [
                        'product_id'   => $pid,
                        'product_name' => $product['name'],
                        'product_code' => $product['code'],
                        'unit_price'   => $unitPrice,
                        'quantity'     => $qty,
                        'line_total'   => $lineTotal,
                    ];

                    $updateStmt->execute([$qty, $pid]);
                }

                $subtotal    = round($subtotal, 2);
                $shippingFee = $subtotal >= 3000 ? 0.00 : 250.00;
                $totalAmount = round($subtotal + $shippingFee, 2);
                $orderNumber = 'ORD-' . date('ymd') . '-' . str_pad((string)random_int(1000, 9999), 4, '0', STR_PAD_LEFT);

                $orderStmt = $pdo->prepare('
                    INSERT INTO orders
                        (order_number, customer_name, customer_phone, customer_email, shipping_address, city, payment_method, notes, subtotal, shipping_fee, total_amount, status)
                    VALUES
                        (:order_number, :customer_name, :customer_phone, :customer_email, :shipping_address, :city, :payment_method, :notes, :subtotal, :shipping_fee, :total_amount, :status)
                ');
                $orderStmt->execute([
                    'order_number'     => $orderNumber,
                    'customer_name'    => $name,
                    'customer_phone'   => $phone,
                    'customer_email'   => $email,
                    'shipping_address' => $address,
                    'city'             => $city,
                    'payment_method'   => $payment,
                    'notes'            => $notes,
                    'subtotal'         => $subtotal,
                    'shipping_fee'     => $shippingFee,
                    'total_amount'     => $totalAmount,
                    'status'           => 'Pending',
                ]);
                $orderId = (int)$pdo->lastInsertId();

                $itemInsert = $pdo->prepare('
                    INSERT INTO order_items (order_id, product_id, product_name, product_code, unit_price, quantity, line_total)
                    VALUES (:order_id, :product_id, :product_name, :product_code, :unit_price, :quantity, :line_total)
                ');
                foreach ($lineItems as $li) {
                    $itemInsert->execute($li + ['order_id' => $orderId]);
                }

                $pdo->commit();
                reply(['success' => true, 'order' => fetchOrderWithItems($pdo, $orderId)]);
            } catch (Throwable $ex) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $ex;
            }

        // ---------- Admin Orders ----------
        case 'orders':
            ensureOrdersTables($pdo);
            $orders = $pdo->query('SELECT * FROM orders ORDER BY id DESC')->fetchAll();
            if ($orders) {
                $ids = array_column($orders, 'id');
                $placeholders = implode(',', array_fill(0, count($ids), '?'));
                $itemStmt = $pdo->prepare("SELECT * FROM order_items WHERE order_id IN ($placeholders) ORDER BY id ASC");
                $itemStmt->execute($ids);
                $itemsByOrder = [];
                foreach ($itemStmt->fetchAll() as $item) {
                    $itemsByOrder[$item['order_id']][] = $item;
                }
                foreach ($orders as &$ord) {
                    $ord['items'] = $itemsByOrder[$ord['id']] ?? [];
                }
                unset($ord);
            }
            reply(['success' => true, 'data' => $orders]);

        case 'order_status':
            ensureOrdersTables($pdo);
            $id     = (int)($_POST['id'] ?? 0);
            $status = trim((string)($_POST['status'] ?? ''));
            $allowedStatuses = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
            if (!in_array($status, $allowedStatuses, true)) fail('Invalid order status.');
            $stmt = $pdo->prepare('UPDATE orders SET status = ? WHERE id = ?');
            $stmt->execute([$status, $id]);
            $order = fetchOrderWithItems($pdo, $id);
            if (!$order) fail('Order not found.', 404);
            reply(['success' => true, 'order' => $order]);

        case 'delete_order':
            ensureOrdersTables($pdo);
            $stmt = $pdo->prepare('DELETE FROM orders WHERE id = ?');
            $stmt->execute([(int)($_POST['id'] ?? 0)]);
            if (!$stmt->rowCount()) fail('Order not found.', 404);
            reply(['success' => true]);

        default:
            fail('Unknown action.', 404);
    }
} catch (PDOException $e) {
    if ($e->getCode() === '23000') fail('A product with this code already exists.', 409);
    fail('Database error.', 500);
}
