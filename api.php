<?php
// Single API file: login, logout, and product CRUD. Every reply is JSON.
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

$action  = $_GET['action'] ?? '';
$isAdmin = !empty($_SESSION['admin']);

// Anything that changes data must be a POST sent by our own page
if (in_array($action, ['login', 'logout', 'create', 'update', 'delete'], true)) {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest')
        fail('Invalid request.', 405);
}
if (in_array($action, ['create', 'update', 'delete'], true) && !$isAdmin) {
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

        default:
            fail('Unknown action.', 404);
    }
} catch (PDOException $e) {
    if ($e->getCode() === '23000') fail('A product with this code already exists.', 409);
    fail('Database error.', 500);
}
